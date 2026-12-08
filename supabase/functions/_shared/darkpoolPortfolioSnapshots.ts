/**
 * Snapshots ממומשים לפרופילי Dark Pool — קריאה/כתיבה ל-dark_pool_person_portfolio_snapshots
 * + cache מחירים market_daily_prices.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.94.1';
import {
  fetchYahooDaily,
  type CongressPortfolioMetrics,
} from './congressPortfolio.ts';

export type SnapshotKind = 'politician' | 'insider' | 'fund_manager';

export interface PortfolioSnapshotRow {
  person_id: string;
  kind: SnapshotKind;
  series: unknown;
  holdings: unknown;
  period_returns: unknown;
  portfolio_value: number | null;
  total_return_pct: number | null;
  metrics: unknown;
  profile_meta: Record<string, unknown>;
  source_meta: Record<string, unknown>;
  computed_at: string;
}

/**
 * פרופילים מאוצרים — materialize תיק מתוזמן בלבד (לא פיד).
 * חייב להישאר מסונכרן עם screens/DarkPool/utils/curatedExploreProfiles.ts
 * ו־CURATED_CONGRESS_BIOGUIDES / CURATED_EXECUTIVE_UW_IDS ב־quiverQuant.ts
 */
export const CURATED_MATERIALIZE_TARGETS: Array<{
  id: string;
  kind: SnapshotKind;
  ticker?: string;
}> = [
  { id: '888dc73f-f1eb-485a-a241-80657aaaaff9', kind: 'politician' },
  { id: 'P000197', kind: 'politician' },
  { id: 'C001114', kind: 'politician' },
  { id: 'M000355', kind: 'politician' },
  { id: 'G000583', kind: 'politician' },
  { id: 'C001098', kind: 'politician' },
  { id: 'M001218', kind: 'politician' },
  { id: 'B001236', kind: 'politician' },
  { id: 'M001217', kind: 'politician' },
  { id: 'S000168', kind: 'politician' },
  { id: 'T000278', kind: 'politician' },
  { id: 'G000596', kind: 'politician' },
  { id: 'W000802', kind: 'politician' },
  { id: 'D000032', kind: 'politician' },
  { id: 'M001190', kind: 'politician' },
  { id: 'M001243', kind: 'politician' },
  { id: '1067983', kind: 'fund_manager' },
  { id: '1697748', kind: 'fund_manager' },
  { id: '1336528', kind: 'fund_manager' },
  { id: '1350694', kind: 'fund_manager' },
  { id: '1656456', kind: 'fund_manager' },
  { id: '1536411', kind: 'fund_manager' },
  { id: '1040273', kind: 'fund_manager' },
  { id: '921669', kind: 'fund_manager' },
  { id: '1029160', kind: 'fund_manager' },
  { id: '1167483', kind: 'fund_manager' },
  { id: '1061768', kind: 'fund_manager' },
  { id: '1166559', kind: 'fund_manager' },
  { id: '1105497', kind: 'fund_manager' },
  { id: '1997453', kind: 'fund_manager' },
  { id: '1345471', kind: 'fund_manager' },
  { id: '1135730', kind: 'fund_manager' },
  { id: '1747057', kind: 'fund_manager' },
  { id: '1647251', kind: 'fund_manager' },
  { id: '1767640', kind: 'fund_manager' },
  { id: '1103804', kind: 'fund_manager' },
  // חברות ציבוריות שמגישות 13F — kind fund_manager (entity_type='company' ב-dark_pool_fund_managers);
  // מסונכרן עם SEC_13F_FUNDS ב-sync-fund-13f-sec
  { id: '1045810', kind: 'fund_manager' },
  { id: '1652044', kind: 'fund_manager' },
  { id: '1065521', kind: 'fund_manager' },
  { id: '1543151', kind: 'fund_manager' },
  { id: '1018724', kind: 'fund_manager' },
  { id: '1094517', kind: 'fund_manager' },
  { id: '882095', kind: 'fund_manager' },
  { id: '2488', kind: 'fund_manager' },
  { id: '200406', kind: 'fund_manager' },
  { id: '1110646', kind: 'fund_manager' },
  { id: '104169', kind: 'fund_manager' },
  { id: '50863', kind: 'fund_manager' },
  { id: '310158', kind: 'fund_manager' },
  { id: '1121404', kind: 'fund_manager' },
  { id: '1577552', kind: 'fund_manager' },
  { id: '40545', kind: 'fund_manager' },
  { id: '858877', kind: 'fund_manager' },
  { id: '872589', kind: 'fund_manager' },
  { id: '78003', kind: 'fund_manager' },
  // QA 11.3 — מסונכרן עם התוספות ב-SEC_13F_FUNDS
  { id: '1069183', kind: 'fund_manager' },
  { id: '6201', kind: 'fund_manager' },
  { id: '27904', kind: 'fund_manager' },
  { id: '100517', kind: 'fund_manager' },
  { id: '93410', kind: 'fund_manager' },
  { id: '313807', kind: 'fund_manager' },
  { id: '1090012', kind: 'fund_manager' },
  { id: '64803', kind: 'fund_manager' },
  { id: '1131399', kind: 'fund_manager' },
  { id: '920760', kind: 'fund_manager' },
  { id: '873303', kind: 'fund_manager' },
  { id: '104889', kind: 'fund_manager' },
  { id: '783412', kind: 'fund_manager' },
  { id: '2045724', kind: 'fund_manager' },
  { id: '1791786', kind: 'fund_manager' },
  { id: '1061165', kind: 'fund_manager' },
  { id: '1709323', kind: 'fund_manager' },
  { id: '1418814', kind: 'fund_manager' },
  { id: '1541617', kind: 'fund_manager' },
  { id: '1358706', kind: 'fund_manager' },
  { id: '1112520', kind: 'fund_manager' },
  { id: '1602189', kind: 'fund_manager' },
  { id: '1798849', kind: 'fund_manager' },
  { id: '1569205', kind: 'fund_manager' },
  { id: '1387322', kind: 'fund_manager' },
  { id: 'NVDA:Jensen Huang', kind: 'insider', ticker: 'NVDA' },
  { id: 'AAPL:Tim Cook', kind: 'insider', ticker: 'AAPL' },
  { id: 'META:Mark Zuckerberg', kind: 'insider', ticker: 'META' },
  { id: 'MSFT:Satya Nadella', kind: 'insider', ticker: 'MSFT' },
  { id: 'GOOGL:Sundar Pichai', kind: 'insider', ticker: 'GOOGL' },
  { id: 'TSLA:Elon Musk', kind: 'insider', ticker: 'TSLA' },
  { id: 'JPM:Jamie Dimon', kind: 'insider', ticker: 'JPM' },
  { id: 'AMD:Lisa Su', kind: 'insider', ticker: 'AMD' },
  { id: 'AMZN:Andy Jassy', kind: 'insider', ticker: 'AMZN' },
  { id: 'PLTR:Alex Karp', kind: 'insider', ticker: 'PLTR' },
  { id: 'AMZN:Jeff Bezos', kind: 'insider', ticker: 'AMZN' },
  { id: 'PLTR:Peter Thiel', kind: 'insider', ticker: 'PLTR' },
];

export const CURATED_ID_SET = new Set(
  CURATED_MATERIALIZE_TARGETS.map((t) => t.id)
);

/** שעות עד שה-snapshot נחשב טרי (serve ללא Yahoo) */
export function snapshotFreshHours(): number {
  return Math.min(
    168,
    Math.max(1, Number(Deno.env.get('PORTFOLIO_SNAPSHOT_FRESH_HOURS') || '24'))
  );
}

export function isSnapshotFresh(
  computedAt: string | null | undefined,
  freshHours = snapshotFreshHours()
): boolean {
  if (!computedAt) return false;
  const t = Date.parse(computedAt);
  if (!Number.isFinite(t)) return false;
  return Date.now() - t < freshHours * 3600_000;
}

export async function loadPortfolioSnapshot(
  supabase: SupabaseClient,
  personId: string,
  kind: SnapshotKind
): Promise<PortfolioSnapshotRow | null> {
  const { data, error } = await supabase
    .from('dark_pool_person_portfolio_snapshots')
    .select(
      'person_id, kind, series, holdings, period_returns, portfolio_value, total_return_pct, metrics, profile_meta, source_meta, computed_at'
    )
    .eq('person_id', personId)
    .eq('kind', kind)
    .maybeSingle();
  if (error) throw error;
  return (data as PortfolioSnapshotRow | null) ?? null;
}

export async function upsertPortfolioSnapshot(
  supabase: SupabaseClient,
  row: {
    person_id: string;
    kind: SnapshotKind;
    series: unknown;
    holdings: unknown;
    period_returns: unknown;
    portfolio_value?: number | null;
    total_return_pct?: number | null;
    metrics?: unknown;
    profile_meta?: Record<string, unknown>;
    source_meta?: Record<string, unknown>;
  }
): Promise<void> {
  const payload = {
    person_id: row.person_id,
    kind: row.kind,
    series: row.series ?? [],
    holdings: row.holdings ?? [],
    period_returns: row.period_returns ?? {},
    portfolio_value: row.portfolio_value ?? null,
    total_return_pct: row.total_return_pct ?? null,
    metrics: row.metrics ?? null,
    profile_meta: row.profile_meta ?? {},
    source_meta: {
      ...(row.source_meta ?? {}),
      written_at: new Date().toISOString(),
    },
    computed_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from('dark_pool_person_portfolio_snapshots')
    .upsert(payload, { onConflict: 'person_id,kind' });
  if (error) throw error;
}

export function seriesMapFromJson(series: unknown): Map<string, number> {
  const out = new Map<string, number>();
  if (!series || typeof series !== 'object') return out;
  for (const [k, v] of Object.entries(series as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) out.set(k.slice(0, 10), n);
  }
  return out;
}

export function seriesMapToJson(map: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of map.entries()) out[k] = v;
  return out;
}

const PRICE_CACHE_MAX_AGE_MS = 6 * 3600_000;

/** טוען מחירים מ-DB; מחזיר רק טיקרים עם cache טרי */
export async function loadCachedPriceMaps(
  supabase: SupabaseClient,
  tickers: string[],
  maxAgeMs = PRICE_CACHE_MAX_AGE_MS,
  /** קאש ישן מ-maxAgeMs — נאסף כאן (גיבוי כשאין משיכה טרייה בריצה הזו) */
  staleOut?: Map<string, Map<string, number>>
): Promise<Map<string, Map<string, number>>> {
  const unique = Array.from(
    new Set(tickers.map((t) => t.toUpperCase().trim()).filter(Boolean))
  );
  const out = new Map<string, Map<string, number>>();
  if (!unique.length) return out;

  // בצ'אנקים: PostgREST מחזיר עד 1,000 שורות לבקשה — עם ~1,100 טיקרים (טראמפ) נפלו
  // ~100 טיקרים אקראיים בכל ריצה ונספרו כבלי מחיר
  const cutoff = Date.now() - maxAgeMs;
  // 40 ולא 150: כל שורה היא סדרה של שנים (~13KB דחוס) — 150 בבקשה עברו את statement_timeout (8s)
  // של PostgREST בכל ריצה של טראמפ (כל 20 דק׳), והטיקרים שנפלו נמשכו מחדש מהספק (WORKER_RESOURCE_LIMIT).
  const CHUNK = 40;
  const loadChunk = async (
    tickersChunk: string[],
  ): Promise<{ ticker: string; series: unknown; fetched_at: string | null }[]> => {
    const { data, error } = await supabase
      .from('market_daily_prices')
      .select('ticker, series, fetched_at')
      .in('ticker', tickersChunk);
    if (!error) return (data ?? []) as { ticker: string; series: unknown; fetched_at: string | null }[];
    console.warn('loadCachedPriceMaps', tickersChunk.length, error.message);
    // timeout בצ'אנק — מנסים שוב בחצאים במקום לוותר על כל הטיקרים בו
    if (tickersChunk.length <= 5) return [];
    const mid = Math.ceil(tickersChunk.length / 2);
    return [...(await loadChunk(tickersChunk.slice(0, mid))), ...(await loadChunk(tickersChunk.slice(mid)))];
  };
  for (let i = 0; i < unique.length; i += CHUNK) {
    const data = await loadChunk(unique.slice(i, i + CHUNK));
    for (const row of data) {
      const map = seriesMapFromJson(row.series);
      if (!map.size) continue;
      const sym = String(row.ticker).toUpperCase();
      const fetched = Date.parse(String(row.fetched_at ?? ''));
      if (Number.isFinite(fetched) && fetched >= cutoff) out.set(sym, map);
      else staleOut?.set(sym, map);
    }
  }
  return out;
}

export async function persistPriceMaps(
  supabase: SupabaseClient,
  prices: Map<string, Map<string, number>>,
  range = '5y'
): Promise<number> {
  const rows = Array.from(prices.entries())
    .filter(([, m]) => m.size > 0)
    .map(([ticker, map]) => ({
      ticker,
      series: seriesMapToJson(map),
      price_range: range,
      fetched_at: new Date().toISOString(),
    }));
  if (!rows.length) return 0;
  // upsert בבאצ'ים
  let written = 0;
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40);
    const { error } = await supabase
      .from('market_daily_prices')
      .upsert(chunk, { onConflict: 'ticker' });
    if (error) console.warn('persistPriceMaps', error.message);
    else written += chunk.length;
  }
  return written;
}

/**
 * Batch Yahoo: cache DB קודם, אחר כך fetch לטיקרים חסרים/ישנים, שמירה ל-DB.
 */
export async function ensureYahooPriceMaps(
  supabase: SupabaseClient,
  tickers: string[],
  /** maxFetch — כמה טיקרים חסרים למשוך מ-Yahoo בריצה אחת (השאר מהקאש / בריצה הבאה) */
  opts: { forceRefresh?: boolean; concurrency?: number; maxFetch?: number } = {}
): Promise<Map<string, Map<string, number>>> {
  const unique = Array.from(
    new Set(tickers.map((t) => t.toUpperCase().trim()).filter((t) => t.length <= 5))
  );
  const out = new Map<string, Map<string, number>>();
  if (!unique.length) return out;

  const stale = new Map<string, Map<string, number>>();
  if (!opts.forceRefresh) {
    const cached = await loadCachedPriceMaps(supabase, unique, PRICE_CACHE_MAX_AGE_MS, stale);
    for (const [k, v] of cached) out.set(k, v);
  }

  // בלי שום מחיר קודם, אחר כך ישנים (לרענון) — סדר הטיקרים מהקורא = עדיפות
  const allMissing = [
    ...unique.filter((t) => !out.has(t) && !stale.has(t)),
    ...unique.filter((t) => !out.has(t) && stale.has(t)),
  ];
  const missing =
    opts.maxFetch != null ? allMissing.slice(0, Math.max(0, opts.maxFetch)) : allMissing;
  const concurrency = Math.min(6, Math.max(2, opts.concurrency ?? 4));
  const fetched = new Map<string, Map<string, number>>();

  for (let i = 0; i < missing.length; i += concurrency) {
    const batch = missing.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (sym) => {
        const map = await fetchYahooDaily(sym, '5y');
        return [sym, map] as const;
      })
    );
    for (const [sym, map] of settled) {
      if (map.size) {
        out.set(sym, map);
        fetched.set(sym, map);
      } else {
        out.set(sym, out.get(sym) ?? new Map());
      }
    }
  }
  // לא נמשך/נכשל — מחיר ישן עדיף על «בלי מחיר» (שווי לפי עלות)
  for (const [sym, map] of stale) {
    if (!out.get(sym)?.size) out.set(sym, map);
  }

  if (fetched.size) {
    await persistPriceMaps(supabase, fetched).catch((e) =>
      console.warn('persistPriceMaps failed', e)
    );
  }
  return out;
}

export function metricsToSnapshotFields(metrics: CongressPortfolioMetrics) {
  return {
    series: metrics.series ?? [],
    holdings: metrics.holdings ?? [],
    period_returns: metrics.period_returns ?? {},
    portfolio_value: metrics.portfolio_value ?? null,
    total_return_pct: metrics.total_return_pct ?? null,
    metrics,
  };
}
