import i18n from '../../lib/i18n';
import { fundDisplayName } from '../../screens/DarkPool/utils/knownInvestorPortraits';
/**
 * מדפי גילוי ממקורות אמת — COUNT עסקאות, 13F last_value_usd, featured.created_at.
 * בלי שווי תיק מטווחי STOCK Act ובלי תשואת ALL משוחזרת.
 */

import { supabase } from '../../lib/supabase';
import { knownPortraitForInvestor } from '../../screens/DarkPool/utils/knownInvestorPortraits';
import {
  formatReported13fValueHe,
  formatTradeCountHe,
} from '../../screens/DarkPool/utils/exploreDisplay';
import type { ExplorePerson } from './uwExploreService';
import {
  filterCuratedExplorePeople,
  isCuratedExploreId,
  isTrustedPortraitUrl,
  listCuratedInsiderExplorePeople,
} from '../../screens/DarkPool/utils/curatedExploreProfiles';

const CONGRESS_PHOTO = 'https://unitedstates.github.io/images/congress/225x275';

export type DatedExplorePerson = ExplorePerson & {
  last_filed_at?: string;
};

export interface ExploreDiscoveryExtras {
  most_active: ExplorePerson[];
  recently_active_insiders: DatedExplorePerson[];
  fund_books: ExplorePerson[];
  /** חברות ציבוריות שמגישות 13F (NVIDIA, Alphabet...) — אחזקות אסטרטגיות */
  company_books: ExplorePerson[];
  new_profiles: ExplorePerson[];
  executives: ExplorePerson[];
}

export const EMPTY_EXPLORE_DISCOVERY: ExploreDiscoveryExtras = {
  most_active: [],
  recently_active_insiders: [],
  fund_books: [],
  company_books: [],
  new_profiles: [],
  executives: [],
};

function congressPhoto(id: string, image: string | null | undefined): string | null {
  if (image?.trim()) return image.trim();
  if (/^[A-Z]\d{6}$/.test(id)) return `${CONGRESS_PHOTO}/${id}.jpg`;
  return knownPortraitForInvestor({ personId: id, name: '' });
}

function formatInsiderName(raw: string): string {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return raw;
  const last = parts[0];
  const rest = parts.slice(1).join(' ');
  return `${rest} ${last}`.trim();
}

async function listMostActivePoliticians(limit: number): Promise<ExplorePerson[]> {
  // ספירה בשרת על כל הטבלה (קודם: מדגם לא ממוין של 1000 שורות + רק רשימה מאוצרת → ~15 מתוך 241)
  const { data, error } = await supabase.rpc('darkpool_politicians_activity', {
    p_limit: Math.max(limit * 3, 60),
  });
  if (error) throw error;

  const people = ((data ?? []) as Array<{
    politician_id: string;
    politician_name: string;
    politician_image_url: string | null;
    trades_12m: number;
  }>)
    .filter((p) => p.politician_id && p.politician_name && Number(p.trades_12m) > 0)
    .map((p) => {
      const count = Number(p.trades_12m);
      const metric = formatTradeCountHe(count);
      return {
        id: String(p.politician_id),
        name: String(p.politician_name),
        subtitle: metric ?? i18n.t('auto.services__darkpool__exploreDiscoveryService.s1'),
        image_url: congressPhoto(String(p.politician_id), p.politician_image_url),
        kind: 'politician' as const,
        activity_score: count,
        metric: metric ?? undefined,
      };
    });

  // המאוצרים קודם (תמונות/מטא בדוקים), ואחריהם כל השאר לפי פעילות בשנה האחרונה
  const curated = filterCuratedExplorePeople(people);
  const curatedIds = new Set(curated.map((p) => p.id));
  const rest = people.filter((p) => !curatedIds.has(p.id));
  return [...curated, ...rest].slice(0, limit);
}

async function listRecentlyActiveInsiders(
  limit: number
): Promise<DatedExplorePerson[]> {
  const { data, error } = await supabase
    .from('dark_pool_insider_buys')
    .select('insider_name, insider_logo_url, ticker, filed_at, company_name, insider_role')
    .order('filed_at', { ascending: false })
    .limit(500);

  if (error) throw error;

  const seen = new Set<string>();
  const out: DatedExplorePerson[] = [];
  for (const row of data ?? []) {
    const ticker = String(row.ticker ?? '').toUpperCase();
    const rawName = String(row.insider_name ?? '').trim();
    if (!ticker || !rawName) continue;
    const id = `${ticker}:${rawName}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = formatInsiderName(rawName);
    const image =
      (row.insider_logo_url ? String(row.insider_logo_url) : null) ||
      knownPortraitForInvestor({ personId: id, name });
    out.push({
      id,
      name,
      subtitle: [row.insider_role, row.company_name, ticker].filter(Boolean).join(' · '),
      image_url: image,
      kind: 'insider',
      ticker,
      last_filed_at: String(row.filed_at ?? ''),
    });
    if (out.length >= limit) break;
  }
  return filterCuratedExplorePeople(out);
}

async function listReportedFundBooks(limit: number): Promise<ExplorePerson[]> {
  const { data, error } = await supabase
    .from('dark_pool_fund_managers')
    // '*' ולא entity_type מפורש — עובד גם לפני/אחרי המיגרציה; חברות (13F) מסוננות כאן ויש להן מדף משלהן
    .select('*')
    .not('last_value_usd', 'is', null)
    .gt('last_value_usd', 0)
    .order('last_value_usd', { ascending: false })
    .limit(limit + 32);

  if (error) throw error;

  return (data ?? [])
    .filter((row) => row.entity_type !== 'company')
    .slice(0, limit)
    .map((row) => {
      const cik = String(row.cik ?? '').trim();
      const fundName = String(row.name ?? '').trim();
      const manager = row.manager_name ? String(row.manager_name).trim() : '';
      const value = Number(row.last_value_usd);
      const metric = formatReported13fValueHe(value);
      if (!cik || !metric) return null;
      const name = fundDisplayName(cik, manager || fundName || cik);
      return {
        id: cik,
        name,
        subtitle: manager && fundName && manager !== fundName ? fundName : i18n.t('auto.services__darkpool__exploreDiscoveryService.s2'),
        image_url:
          (row.image_url ? String(row.image_url) : null) ||
          knownPortraitForInvestor({ personId: cik, name }),
        kind: 'fund_manager' as const,
        entity_type: 'fund' as const,
        metric,
        portfolio_value: value,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p != null);
}

/** רק מובילות ה-S&P שמגישות 13F, בסדר שווי שוק (בערך) — Mag 7 קודם. חברות אחרות במסד לא מוצגות */
const COMPANY_SIZE_ORDER = [
  // ברקשייר — תיק של וורן באפט, מוצג במשקיעים ולא בחברות
  // טכנולוגיה קודם (שמגישות 13F): Mag 7 שמגישות, ואחריהן ענקיות טק נוספות
  'NVDA', 'GOOGL', 'AMZN', 'AMD', 'INTC', 'CSCO', 'UBER', 'SFTBY', 'BABA', 'NTES', 'QCOM', 'JPM', 'WMT', 'JNJ', 'BAC', 'CVX', 'MRK', 'GE', 'WFC', 'MS', 'AXP', 'GS', 'BLK', 'C', 'PFE', 'GILD', 'REGN', 'AIG', 'MET', 'TRV', 'ALL', 'PRU', 'AFL', 'CVS', 'MKL', 'L', 'CINF', 'FRFHF', 'WRB', 'AFG',
];

/** חברות ציבוריות שמגישות 13F — לפי גודל החברה (COMPANY_SIZE_ORDER); אווטאר = לוגו הטיקר */
async function listCompanyBooks(limit: number): Promise<ExplorePerson[]> {
  const { data, error } = await supabase
    .from('dark_pool_fund_managers')
    .select('cik, name, manager_name, ticker, last_value_usd, last_filing_date')
    .eq('entity_type', 'company')
    // חברה שהפסיקה להגיש (הגשה אחרונה לפני יותר משנה) — לא מציגים תיק ישן
    .gte('last_filing_date', new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
    .not('last_value_usd', 'is', null)
    .gt('last_value_usd', 0)
    .order('last_value_usd', { ascending: false })
    .limit(limit);

  if (error) throw error;

  // סדר לפי גודל החברה (Mag 7 קודם) — לא לפי שווי ה-13F: אצל בנקים/מנהלי נכסים הוא כולל
  // טריליונים של נכסי לקוחות ודחף אותם מעל אנבידיה. חברות שלא ברשימה — אחריהן, לפי שווי.
  const rank = (t: string) => {
    const i = COMPANY_SIZE_ORDER.indexOf(t);
    return i === -1 ? COMPANY_SIZE_ORDER.length : i;
  };
  const rows = [...(data ?? [])]
    .filter((r) => COMPANY_SIZE_ORDER.includes(String(r.ticker ?? '').toUpperCase()))
    .sort((a, b) => {
    const ta = String(a.ticker ?? '').toUpperCase();
    const tb = String(b.ticker ?? '').toUpperCase();
    return rank(ta) - rank(tb) || Number(b.last_value_usd) - Number(a.last_value_usd);
  });

  const out: ExplorePerson[] = [];
  for (const row of rows) {
    const cik = String(row.cik ?? '').trim();
    const ticker = row.ticker ? String(row.ticker).trim().toUpperCase() : '';
    // חברה: השם הרשמי כפי שמוגדר (Amazon.com, Inc. / NVIDIA Corp) — לא הכינוי הקצר
    const name = fundDisplayName(cik, String((ticker ? row.name : row.manager_name) || row.manager_name || row.name || '').trim());
    const value = Number(row.last_value_usd);
    const metric = formatReported13fValueHe(value);
    if (!cik || !name || !metric) continue;
    out.push({
      id: cik,
      name,
      // בלי «חברה ציבורית · TICKER» — השם הרשמי מספיק
      subtitle: '',
      // חברה: לוגו החברה (logoTicker), לא דיוקן
      image_url: null,
      kind: 'fund_manager',
      entity_type: 'company',
      ticker: ticker || undefined,
      metric,
      portfolio_value: value,
    });
  }
  return out;
}

/** «חברה ציבורית · NVDA» */
export function companySubtitleHe(ticker: string | null | undefined): string {
  const t = ticker?.trim().toUpperCase();
  return t ? i18n.t('auto.services__darkpool__exploreDiscoveryService.s3', { v0: t }) : i18n.t('auto.services__darkpool__exploreDiscoveryService.s4');
}

async function listRecentlyAddedFeatured(limit: number): Promise<ExplorePerson[]> {
  const { data, error } = await supabase
    .from('dark_pool_featured_profiles')
    .select('name, subtitle, image_url, person_id, kind, ticker, created_at')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;

  return (data ?? [])
    .map((row) => {
      const id = String(row.person_id ?? '').trim();
      const name = String(row.name ?? '').trim();
      const kind = row.kind as ExplorePerson['kind'];
      if (!id || !name) return null;
      if (kind !== 'politician' && kind !== 'insider' && kind !== 'fund_manager') {
        return null;
      }
      if (!isCuratedExploreId(id)) return null;
      const image =
        (row.image_url && isTrustedPortraitUrl(String(row.image_url))
          ? String(row.image_url)
          : null) || knownPortraitForInvestor({ personId: id, name });
      return {
        id,
        name,
        subtitle: String(row.subtitle ?? '').trim(),
        image_url: image,
        kind,
        ticker: row.ticker ? String(row.ticker) : undefined,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p != null);
}

async function listExploreExecutives(limit: number): Promise<ExplorePerson[]> {
  return listCuratedInsiderExplorePeople().slice(0, limit);
}

export async function fetchExploreDiscoveryExtras(
  limit = 24
): Promise<ExploreDiscoveryExtras> {
  const [most_active, recently_active_insiders, fund_books, new_profiles, executives, company_books] =
    await Promise.all([
      listMostActivePoliticians(limit).catch(() => []),
      listRecentlyActiveInsiders(limit).catch(() => []),
      listReportedFundBooks(limit).catch(() => []),
      listRecentlyAddedFeatured(limit).catch(() => []),
      listExploreExecutives(limit).catch(() => []),
      // כל החברות הציבוריות (כמה עשרות) — לא חותכים לגבול הקרוסלות האחרות
      listCompanyBooks(Math.max(limit, 100)).catch(() => []),
    ]);

  return {
    most_active,
    recently_active_insiders,
    fund_books,
    company_books,
    new_profiles,
    executives,
  };
}
