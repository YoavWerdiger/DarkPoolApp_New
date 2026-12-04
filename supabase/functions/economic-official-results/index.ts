/**
 * Economic calendar actuals from the official sources (BLS / FRED), replacing Benzinga.
 *
 * Called by the cron gate `invoke_economic_official_results_if_due()` every 15 s, only inside the
 * release window of a mapped event (see migration 20261204140000). Mapping: economic_official_series.
 *
 * Correctness:
 *  • BLS — the value of the reference period the release is about (release month − lag_months).
 *    If BLS doesn't have that period yet, nothing is written; the next poll tries again.
 *  • FRED — the vintage as of the release date (ALFRED realtime_start/end = that date). The value
 *    counts only if it was first published that day (observation realtime_start === release date),
 *    so an old observation is never written as today's result, and a backfill gets the first print.
 *  • A row is only written while its actual is still empty (no overwrite, safe with overlapping runs),
 *    and only one row per event when the calendar holds duplicates (one push, not one per copy).
 *    Writing the actual fires the existing push trigger (only for yesterday / today).
 *
 * Body: { mode: 'live' } (default) or { mode: 'backfill', from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }.
 * Secrets: BLS_API_KEY (optional, 500 requests/day; without it BLS v1 = 25/day), FRED_API_KEY.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.94.1';
import { isServiceCaller, serviceOnlyDenied } from '../_shared/serviceOnly.ts';

type Calc = 'level' | 'level_x1000' | 'diff_x1000' | 'mom' | 'yoy';
type Spec = {
  title: string;
  source: 'bls' | 'fred';
  series_id: string;
  calc: Calc;
  decimals: number;
  lag_months: number;
};
type EventRow = { id: string; title: string; date: string; time: string; actual: string | null; previous: string | null };
/** One observation: period key 'YYYY-MM' (monthly) or full date, oldest → newest */
type Obs = { key: string; value: number };

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

/** Release instant of an event (date + HH:MM are Israel time) */
function releaseAt(e: EventRow): number {
  // Asia/Jerusalem offset for that date (+02:00 winter / +03:00 summer)
  const probe = new Date(`${e.date}T12:00:00Z`);
  const il = new Date(probe.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const offsetMin = Math.round((il.getTime() - probe.getTime()) / 60000);
  const [h, m] = e.time.split(':').map(Number);
  return Date.UTC(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10), h, m) - offsetMin * 60000;
}

/** 'YYYY-MM' of the month `lag` months before the event's month */
function referenceMonth(date: string, lag: number): string {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1 - lag, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function format(v: number, decimals: number): string {
  return decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals);
}

/** Value for the observation at index i (needs earlier observations for diff / mom / yoy) */
function compute(obs: Obs[], i: number, calc: Calc, periodsPerYear: number): number | null {
  const cur = obs[i]?.value;
  if (cur == null || !Number.isFinite(cur)) return null;
  const prev = obs[i - 1]?.value;
  switch (calc) {
    case 'level':
      return cur;
    case 'level_x1000':
      return cur * 1000;
    case 'diff_x1000':
      return prev == null ? null : (cur - prev) * 1000;
    case 'mom':
      return prev == null || prev === 0 ? null : (cur / prev - 1) * 100;
    case 'yoy': {
      const yearAgo = obs[i - periodsPerYear]?.value;
      return yearAgo == null || yearAgo === 0 ? null : (cur / yearAgo - 1) * 100;
    }
  }
}

/** BLS: all series in one request → monthly observations per series */
async function fetchBls(seriesIds: string[]): Promise<Map<string, Obs[]>> {
  const out = new Map<string, Obs[]>();
  if (!seriesIds.length) return out;
  const key = (Deno.env.get('BLS_API_KEY') ?? '').trim();
  const year = new Date().getUTCFullYear();
  const body: Record<string, unknown> = { seriesid: seriesIds, startyear: String(year - 2), endyear: String(year) };
  if (key) body.registrationkey = key;
  const res = await fetch(`https://api.bls.gov/publicAPI/${key ? 'v2' : 'v1'}/timeseries/data/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => null);
  if (!j || j.status !== 'REQUEST_SUCCEEDED') {
    console.warn('BLS', res.status, j?.status, (j?.message ?? []).join('; ').slice(0, 200));
    return out;
  }
  for (const s of j.Results?.series ?? []) {
    const obs: Obs[] = (s.data ?? [])
      .filter((d: { period: string }) => /^M(0[1-9]|1[0-2])$/.test(d.period))
      .map((d: { year: string; period: string; value: string }) => ({
        key: `${d.year}-${d.period.slice(1)}`,
        value: Number(d.value),
      }))
      .filter((o: Obs) => Number.isFinite(o.value))
      .sort((a: Obs, b: Obs) => (a.key < b.key ? -1 : 1));
    out.set(String(s.seriesID), obs);
  }
  return out;
}

/** FRED: the series as it was known on `asOf` (vintage), plus when its latest value was first published */
async function fetchFredVintage(
  seriesId: string,
  asOf: string,
): Promise<{ obs: Obs[]; latestPublished: string | null; periodsPerYear: number } | null> {
  const key = (Deno.env.get('FRED_API_KEY') ?? '').trim();
  if (!key) return null;
  const base = 'https://api.stlouisfed.org/fred';
  const info = await fetch(`${base}/series?series_id=${seriesId}&api_key=${key}&file_type=json`)
    .then((r) => r.json())
    .catch(() => null);
  const freq = String(info?.seriess?.[0]?.frequency_short ?? 'M');
  const periodsPerYear = freq === 'Q' ? 4 : freq === 'W' ? 52 : freq === 'A' ? 1 : 12;
  const url =
    `${base}/series/observations?series_id=${seriesId}&api_key=${key}&file_type=json` +
    `&realtime_start=${asOf}&realtime_end=${asOf}&sort_order=desc&limit=${periodsPerYear + 2}`;
  const j = await fetch(url).then((r) => r.json()).catch(() => null);
  const raw = (j?.observations ?? []) as { date: string; value: string; realtime_start: string }[];
  if (!raw.length) return null;
  const obs = raw
    .map((o) => ({ key: o.date, value: Number(o.value), published: o.realtime_start }))
    .filter((o) => Number.isFinite(o.value))
    .reverse();
  return {
    obs: obs.map(({ key, value }) => ({ key, value })),
    latestPublished: obs.length ? obs[obs.length - 1].published : null,
    periodsPerYear,
  };
}

Deno.serve(async (req) => {
  if (!isServiceCaller(req)) return serviceOnlyDenied();
  let body: { mode?: string; from?: string; to?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* empty */
  }
  const mode = body.mode === 'backfill' ? 'backfill' : 'live';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: specRows, error: specErr } = await supabase
    .from('economic_official_series')
    .select('title, source, series_id, calc, decimals, lag_months')
    .eq('enabled', true);
  if (specErr) return json({ ok: false, error: specErr.message }, 500);
  const specs = new Map<string, Spec>((specRows ?? []).map((s: Spec) => [s.title, s]));

  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const from = mode === 'backfill' ? body.from ?? today : new Date(now - 86400000).toISOString().slice(0, 10);
  const to = mode === 'backfill' ? body.to ?? today : today;

  const { data: evRows, error: evErr } = await supabase
    .from('economic_events')
    .select('id, title, date, time, actual, previous')
    .in('country', ['USA', 'US'])
    .in('title', Array.from(specs.keys()))
    .gte('date', from)
    .lte('date', to)
    .or('actual.is.null,actual.eq.');
  if (evErr) return json({ ok: false, error: evErr.message }, 500);

  // Due: released already; live = within the window (BLS 45 min, FRED 3 h)
  const due = (evRows ?? []).filter((e: EventRow) => {
    if (!/^\d{1,2}:\d{2}$/.test(e.time ?? '')) return false;
    const at = releaseAt(e);
    if (at > now + 5000) return false;
    if (mode === 'backfill') return true;
    const spec = specs.get(e.title)!;
    return now - at <= (spec.source === 'bls' ? 45 : 180) * 60000;
  }) as EventRow[];

  // The calendar has some events stored twice (same title + date). Write one row per event — the one
  // with «previous» filled, else the first — so the push trigger fires once, not per duplicate.
  // Skip the event entirely if any of its rows already has an actual.
  const filled = new Set(
    (await supabase
      .from('economic_events')
      .select('title, date')
      .in('country', ['USA', 'US'])
      .in('title', Array.from(new Set(due.map((e) => e.title))))
      .gte('date', from)
      .lte('date', to)
      .not('actual', 'is', null)
      .neq('actual', '')).data?.map((r: { title: string; date: string }) => `${r.title}|${r.date}`) ?? [],
  );
  const oneRow = new Map<string, EventRow>();
  for (const e of due) {
    const k = `${e.title}|${e.date}`;
    if (filled.has(k)) continue;
    const cur = oneRow.get(k);
    if (!cur || (!cur.previous && e.previous)) oneRow.set(k, e);
  }
  due.splice(0, due.length, ...oneRow.values());
  if (!due.length) return json({ ok: true, mode, due: 0, written: 0 });

  // FRED lags minutes–hours: in live mode poll it once a minute, not every 15 s
  const pollFred = mode === 'backfill' || new Date().getUTCSeconds() < 15;

  const blsIds = Array.from(
    new Set(due.map((e) => specs.get(e.title)!).filter((s) => s.source === 'bls').map((s) => s.series_id)),
  );
  const bls = await fetchBls(blsIds);
  const fredCache = new Map<string, Awaited<ReturnType<typeof fetchFredVintage>>>();

  const written: string[] = [];
  const pending: string[] = [];
  for (const e of due) {
    const spec = specs.get(e.title)!;
    let value: number | null = null;
    // The release before this one — fills «previous» when the calendar row has none
    let prevValue: number | null = null;

    if (spec.source === 'bls') {
      const obs = bls.get(spec.series_id) ?? [];
      const i = obs.findIndex((o) => o.key === referenceMonth(e.date, spec.lag_months));
      if (i >= 0) {
        value = compute(obs, i, spec.calc, 12);
        prevValue = compute(obs, i - 1, spec.calc, 12);
      }
    } else if (pollFred) {
      const ck = `${spec.series_id}@${e.date}`;
      if (!fredCache.has(ck)) fredCache.set(ck, await fetchFredVintage(spec.series_id, e.date));
      const v = fredCache.get(ck);
      // Only a value first published on the release date counts
      if (v && v.latestPublished === e.date && v.obs.length) {
        value = compute(v.obs, v.obs.length - 1, spec.calc, v.periodsPerYear);
        prevValue = compute(v.obs, v.obs.length - 2, spec.calc, v.periodsPerYear);
      }
    }

    if (value == null || !Number.isFinite(value)) {
      pending.push(e.title);
      continue;
    }
    const actual = format(value, spec.decimals);
    const patch: Record<string, string> = { actual };
    if (!e.previous && prevValue != null && Number.isFinite(prevValue)) {
      patch.previous = format(prevValue, spec.decimals);
    }
    const { data: upd, error } = await supabase
      .from('economic_events')
      .update(patch)
      .eq('id', e.id)
      .or('actual.is.null,actual.eq.')
      .select('id');
    if (error) {
      console.error('update', e.title, e.date, error.message);
      continue;
    }
    if (upd?.length) {
      written.push(`${e.date} ${e.title} = ${actual}`);
      console.log(`✅ ${e.date} ${e.time} ${e.title} = ${actual} (${spec.source}:${spec.series_id})`);
    }
  }

  return json({ ok: true, mode, due: due.length, written: written.length, results: written, pending });
});
