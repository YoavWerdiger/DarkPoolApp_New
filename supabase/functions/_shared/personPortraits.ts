/**
 * רזולוציית תמונות פרופיל — congress / Wikipedia / known (SEC mode, בלי UW).
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.94.1';
import { CURATED_CEO_PORTRAIT_BY_PERSON_ID } from './executivePortraitUrls.ts';

export type PortraitKind = 'politician' | 'insider' | 'fund_manager';
export type PortraitSource = 'congress' | 'wikipedia' | 'known' | 'manual' | 'none';

export interface PortraitRow {
  person_id: string;
  kind: PortraitKind;
  display_name: string | null;
  ticker: string | null;
  image_url: string | null;
  source: PortraitSource | null;
  lookup_name: string | null;
  fail_count: number;
  last_error: string | null;
  resolved_at: string | null;
}

export interface ResolvePortraitInput {
  personId: string;
  kind: PortraitKind;
  displayName?: string | null;
  ticker?: string | null;
}

export interface ResolvePortraitResult {
  image_url: string | null;
  source: PortraitSource;
  lookup_name: string | null;
  last_error?: string | null;
}

const CONGRESS_PHOTO = 'https://unitedstates.github.io/images/congress/225x275';
const BIOGUIDE_RE = /^[A-Z]\d{6}$/;
const WIKI = 'https://upload.wikimedia.org/wikipedia/commons';

const KNOWN_BY_ID: Record<string, string> = {
  ...CURATED_CEO_PORTRAIT_BY_PERSON_ID,
  G000583: `${CONGRESS_PHOTO}/G000583.jpg`,
  P000197: `${CONGRESS_PHOTO}/P000197.jpg`,
  C001114: `${CONGRESS_PHOTO}/C001114.jpg`,
  M000355: `${CONGRESS_PHOTO}/M000355.jpg`,
  C001098: `${CONGRESS_PHOTO}/C001098.jpg`,
  M001218: `${CONGRESS_PHOTO}/M001218.jpg`,
  B001236: `${CONGRESS_PHOTO}/B001236.jpg`,
  M001217: `${CONGRESS_PHOTO}/M001217.jpg`,
  S000168: `${CONGRESS_PHOTO}/S000168.jpg`,
  T000278: `${CONGRESS_PHOTO}/T000278.jpg`,
  G000596: `${CONGRESS_PHOTO}/G000596.jpg`,
  K000389: `${CONGRESS_PHOTO}/K000389.jpg`,
  M001157: `${CONGRESS_PHOTO}/M001157.jpg`,
  W000802: `${CONGRESS_PHOTO}/W000802.jpg`,
  D000032: `${CONGRESS_PHOTO}/D000032.jpg`,
  M001190: `${CONGRESS_PHOTO}/M001190.jpg`,
  M001243: `${CONGRESS_PHOTO}/M001243.jpg`,
  '888dc73f-f1eb-485a-a241-80657aaaaff9': `${WIKI}/5/56/Donald_Trump_official_portrait.jpg`,
  '1697748': `${WIKI}/4/44/Cathie_Wood_ARK_Invest_Photo.jpg`,
  '1336528': `${WIKI}/d/d8/Bill_Ackman_%2826410186110%29_%28cropped%29.jpg`,
};

const KNOWN_BY_NAME: Record<string, string> = {
  'cathie wood': KNOWN_BY_ID['1697748'],
  'bill ackman': KNOWN_BY_ID['1336528'],
  'nancy pelosi': KNOWN_BY_ID.P000197,
  'john curtis': KNOWN_BY_ID.C001114,
  'mitch mcconnell': KNOWN_BY_ID.M000355,
  'josh gottheimer': KNOWN_BY_ID.G000583,
  'ted cruz': KNOWN_BY_ID.C001098,
  'rich mccormick': KNOWN_BY_ID.M001218,
  'john boozman': KNOWN_BY_ID.B001236,
  'jared moskowitz': KNOWN_BY_ID.M001217,
  'maria elvira salazar': KNOWN_BY_ID.S000168,
  'tommy tuberville': KNOWN_BY_ID.T000278,
  'marjorie taylor greene': KNOWN_BY_ID.G000596,
  'ro khanna': KNOWN_BY_ID.K000389,
  'michael mccaul': KNOWN_BY_ID.M001157,
  'michael t. mccaul': KNOWN_BY_ID.M001157,
  'sheldon whitehouse': KNOWN_BY_ID.W000802,
  'byron donalds': KNOWN_BY_ID.D000032,
  'markwayne mullin': KNOWN_BY_ID.M001190,
  'donald trump': KNOWN_BY_ID['888dc73f-f1eb-485a-a241-80657aaaaff9'],
  'donald j trump': KNOWN_BY_ID['888dc73f-f1eb-485a-a241-80657aaaaff9'],
  'jensen huang': KNOWN_BY_ID['NVDA:Jensen Huang'],
  'tim cook': KNOWN_BY_ID['AAPL:Tim Cook'],
  'mark zuckerberg': KNOWN_BY_ID['META:Mark Zuckerberg'],
  'satya nadella': KNOWN_BY_ID['MSFT:Satya Nadella'],
  'sundar pichai': KNOWN_BY_ID['GOOGL:Sundar Pichai'],
  'elon musk': KNOWN_BY_ID['TSLA:Elon Musk'],
  'jamie dimon': KNOWN_BY_ID['JPM:Jamie Dimon'],
  'lisa su': KNOWN_BY_ID['AMD:Lisa Su'],
  'andy jassy': KNOWN_BY_ID['AMZN:Andy Jassy'],
  'alex karp': KNOWN_BY_ID['PLTR:Alex Karp'],
  'jeff bezos': KNOWN_BY_ID['AMZN:Jeff Bezos'],
  'peter thiel': KNOWN_BY_ID['PLTR:Peter Thiel'],
  'david mccormick': KNOWN_BY_ID.M001243,
  'david h. mccormick': KNOWN_BY_ID.M001243,
};

const WIKI_DELAY_MS = 320;

function wikiUserAgent(): string {
  return (
    Deno.env.get('WIKIMEDIA_USER_AGENT')?.trim() ||
    'DarkPoolApp/1.0 (portrait-sync; contact@darkpool.app)'
  );
}

export function congressPhotoUrl(bioguideId: string | null | undefined): string | null {
  const id = bioguideId?.trim().toUpperCase();
  if (!id || !BIOGUIDE_RE.test(id)) return null;
  return `${CONGRESS_PHOTO}/${id}.jpg`;
}

/** SEC Form 4 ALL CAPS: "MUSK ELON" → "Elon Musk". לא הופך שמות שכבר בפורמט First Last. */
export function formatInsiderDisplayName(raw: string): string {
  const trimmed = raw.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return trimmed;
  const secLike = parts.every((p) => p === p.toUpperCase() && /[A-Z]/.test(p));
  if (!secLike) return trimmed;
  const last = parts[0];
  const given = parts.slice(1);
  const titleCase = (s: string) =>
    s.length <= 1
      ? s.toUpperCase()
      : `${s.charAt(0).toUpperCase()}${s.slice(1).toLowerCase()}`;
  return `${given.map(titleCase).join(' ')} ${titleCase(last)}`.trim();
}

export function insiderPersonId(ticker: string, insiderName: string): string {
  return `${ticker.toUpperCase()}:${insiderName.trim()}`;
}

export function isEntityInsiderName(name: string | null | undefined): boolean {
  if (!name?.trim()) return false;
  return /\b(INC|LLC|LP|L\.P\.|LTD|CORP|CO\.|TRUST|FUND|MANAGEMENT|PARTNERS|CAPITAL|VENTURES|HOLDINGS)\b/i.test(
    name
  );
}

export function knownPortraitUrl(
  personId?: string | null,
  displayName?: string | null
): string | null {
  const id = personId?.trim();
  if (id && KNOWN_BY_ID[id]) return KNOWN_BY_ID[id];

  const nameKey = displayName?.trim().toLowerCase();
  if (nameKey && KNOWN_BY_NAME[nameKey]) return KNOWN_BY_NAME[nameKey];

  if (id && nameKey) {
    if (nameKey.includes('ackman') || id === '1336528') {
      return KNOWN_BY_NAME['bill ackman'];
    }
  }

  return null;
}

function titleCaseWords(s: string): string {
  return s
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function wikiTitleFromName(name: string): string {
  return titleCaseWords(name).replace(/ /g, '_');
}

async function fetchWikipediaSummary(title: string): Promise<{ image: string | null; error?: string }> {
  const encoded = encodeURIComponent(title.replace(/ /g, '_'));
  try {
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': wikiUserAgent(),
      },
    });
    if (res.status === 404) return { image: null };
    if (!res.ok) return { image: null, error: `wikipedia ${res.status}` };
    const data = await res.json();
    const image =
      (typeof data.originalimage?.source === 'string' ? data.originalimage.source : null) ||
      (typeof data.thumbnail?.source === 'string' ? data.thumbnail.source : null);
    return { image };
  } catch (e) {
    return { image: null, error: (e as Error).message };
  }
}

async function searchWikipediaTitle(name: string): Promise<string | null> {
  const q = encodeURIComponent(name.trim());
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&origin=*&srlimit=3`,
      { headers: { 'User-Agent': wikiUserAgent(), Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const hits = data.query?.search as Array<{ title?: string }> | undefined;
    if (!hits?.length) return null;
    const normalized = name.trim().toLowerCase();
    const exact = hits.find((h) => h.title?.trim().toLowerCase() === normalized);
    return (exact ?? hits[0])?.title ?? null;
  } catch {
    return null;
  }
}

export async function fetchWikipediaPortrait(displayName: string): Promise<ResolvePortraitResult> {
  const lookup = displayName.trim();
  if (!lookup || lookup.length < 2) {
    return { image_url: null, source: 'none', lookup_name: lookup, last_error: 'empty name' };
  }

  const directTitle = wikiTitleFromName(lookup);
  let result = await fetchWikipediaSummary(directTitle);
  if (result.image) {
    return { image_url: result.image, source: 'wikipedia', lookup_name: lookup };
  }

  await delay(WIKI_DELAY_MS);

  const searched = await searchWikipediaTitle(lookup);
  if (searched && searched.replace(/_/g, ' ').toLowerCase() !== lookup.toLowerCase()) {
    result = await fetchWikipediaSummary(searched.replace(/ /g, '_'));
    if (result.image) {
      return { image_url: result.image, source: 'wikipedia', lookup_name: lookup };
    }
  }

  return {
    image_url: null,
    source: 'none',
    lookup_name: lookup,
    last_error: result.error ?? 'not found',
  };
}

export async function resolvePortrait(input: ResolvePortraitInput): Promise<ResolvePortraitResult> {
  const personId = input.personId.trim();
  const displayName = input.displayName?.trim() || null;
  const ticker = input.ticker?.trim().toUpperCase() || null;

  const known = knownPortraitUrl(personId, displayName);
  if (known) {
    return { image_url: known, source: 'known', lookup_name: displayName };
  }

  if (input.kind === 'politician') {
    const congress = congressPhotoUrl(personId);
    if (congress) {
      return { image_url: congress, source: 'congress', lookup_name: displayName };
    }
    if (displayName) {
      return await fetchWikipediaPortrait(displayName);
    }
    return { image_url: null, source: 'none', lookup_name: displayName, last_error: 'no name' };
  }

  if (input.kind === 'insider') {
    if (displayName && isEntityInsiderName(displayName)) {
      return {
        image_url: null,
        source: 'none',
        lookup_name: displayName,
        last_error: 'entity name',
      };
    }
    const lookup = displayName ? formatInsiderDisplayName(displayName) : null;
    if (lookup) {
      const wiki = await fetchWikipediaPortrait(lookup);
      if (wiki.image_url) return wiki;
      return { ...wiki, lookup_name: lookup };
    }
    return { image_url: null, source: 'none', lookup_name: displayName, last_error: 'no name' };
  }

  return { image_url: null, source: 'none', lookup_name: displayName, last_error: 'unsupported kind' };
}

export async function loadPortraitFromDb(
  supabase: SupabaseClient,
  personId: string
): Promise<string | null> {
  const { data } = await supabase
    .from('dark_pool_person_portraits')
    .select('image_url')
    .eq('person_id', personId)
    .maybeSingle();
  const url = data?.image_url;
  return typeof url === 'string' && url.trim() ? url.trim() : null;
}

export async function upsertPortrait(
  supabase: SupabaseClient,
  row: {
    person_id: string;
    kind: PortraitKind;
    display_name?: string | null;
    ticker?: string | null;
    image_url: string | null;
    source: PortraitSource;
    lookup_name?: string | null;
    last_error?: string | null;
    fail_count?: number;
  }
): Promise<void> {
  const now = new Date().toISOString();
  const failInc = row.image_url ? 0 : (row.fail_count ?? 0) + 1;

  await supabase.from('dark_pool_person_portraits').upsert(
    {
      person_id: row.person_id,
      kind: row.kind,
      display_name: row.display_name ?? null,
      ticker: row.ticker ?? null,
      image_url: row.image_url,
      source: row.source,
      lookup_name: row.lookup_name ?? null,
      last_error: row.image_url ? null : row.last_error ?? null,
      fail_count: row.image_url ? 0 : failInc,
      resolved_at: now,
    },
    { onConflict: 'person_id' }
  );
}

export async function propagatePortraitsToTrades(supabase: SupabaseClient): Promise<{
  insiders_updated: number;
  politicians_updated: number;
}> {
  let insiders_updated = 0;
  let politicians_updated = 0;

  const { data: insiderPortraits } = await supabase
    .from('dark_pool_person_portraits')
    .select('person_id, image_url, ticker, display_name')
    .eq('kind', 'insider')
    .not('image_url', 'is', null)
    .limit(500);

  for (const p of insiderPortraits ?? []) {
    const personId = String(p.person_id);
    const colon = personId.indexOf(':');
    if (colon <= 0) continue;
    const ticker = personId.slice(0, colon);
    const insiderName = personId.slice(colon + 1);
    const image = String(p.image_url);
    const { data, error } = await supabase
      .from('dark_pool_insider_buys')
      .update({ insider_logo_url: image })
      .eq('ticker', ticker)
      .eq('insider_name', insiderName)
      .is('insider_logo_url', null)
      .select('id');
    insiders_updated += data?.length ?? 0;
  }

  const { data: polPortraits } = await supabase
    .from('dark_pool_person_portraits')
    .select('person_id, image_url')
    .eq('kind', 'politician')
    .not('image_url', 'is', null)
    .limit(500);

  for (const p of polPortraits ?? []) {
    const { data } = await supabase
      .from('dark_pool_congress_trades')
      .update({ politician_image_url: String(p.image_url) })
      .eq('politician_id', String(p.person_id))
      .is('politician_image_url', null)
      .select('id');
    politicians_updated += data?.length ?? 0;
  }

  return { insiders_updated, politicians_updated };
}

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function shouldRetryPortrait(row: PortraitRow | null, force: boolean): boolean {
  if (force) return true;
  if (!row) return true;
  if (row.image_url) return false;
  if (row.fail_count >= 5) return false;
  if (!row.resolved_at) return true;
  const ageMs = Date.now() - new Date(row.resolved_at).getTime();
  const retryDays = row.fail_count >= 2 ? 30 : 7;
  return ageMs > retryDays * 24 * 60 * 60 * 1000;
}
