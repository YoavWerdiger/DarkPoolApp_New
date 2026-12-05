/**
 * Optimistic portfolio for a member of Congress whose trade replay came out empty (former members whose
 * trades predate the price history, members who only reported sales, bonds / private funds…).
 *
 * Source: Quiver `congress_stock_holdings?bioguide_id=` — the member's current holdings in USD (from the
 * annual / periodic financial disclosures), cached in dark_pool_uw_snapshots (`quiver_congress_holdings`)
 * the same way the profile screen caches it.
 *
 * Shares are estimated as USD ÷ the latest close, and the chart is a backcast: those shares × each day's
 * close — daily for the recent window, weekly before (sparsifyValueSeries). It shows how today's
 * portfolio moved, not a reconstruction of past trades; snapshots are marked
 * accuracy = 'quiver_holdings_backcast'.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.94.1';
import {
  type PortfolioHoldingMetric,
  type ValuePoint,
  periodReturn,
  priceOnOrBefore,
  sparsifyValueSeries,
  ytdReturn,
} from './congressPortfolio.ts';
import {
  fetchQuiverCongressStockHoldings,
  isQuiverSyncStampFresh,
  looksLikeCompleteBioguideHoldings,
  parseQuiverUsd,
  QUIVER_HOLDINGS_CACHE_KEY,
  resolveQuiverApiKey,
  type QuiverCongressStockHolding,
  type QuiverHoldingsCachePayload,
} from './quiverQuant.ts';
import { loadSnapshotStale, saveSnapshot } from './uwDbCache.ts';

/**
 * The member's current holdings from the shared cache. When the member isn't in it, ONE request fetches
 * every member's holdings (`congress_stock_holdings` without a filter) and fills the cache — at most once
 * a day, and not while Quiver is throttling us. Per-member requests hit Quiver's rate limit (429, ~40 min
 * lockouts) when the queue recomputes many politicians.
 */
type BulkStamp = { all_synced_at?: string; all_throttled_until?: string };

export async function loadQuiverHoldingsForBioguide(
  // deno-lint-ignore no-explicit-any
  supabase: SupabaseClient<any>,
  bioguideId: string,
): Promise<QuiverCongressStockHolding[]> {
  const bg = bioguideId.trim().toUpperCase();
  if (!/^[A-Z]\d{6}$/.test(bg)) return [];
  const stale = await loadSnapshotStale<QuiverHoldingsCachePayload & BulkStamp>(supabase, QUIVER_HOLDINGS_CACHE_KEY).catch(() => null);
  const prev = stale?.payload ?? null;
  const existing = Array.isArray(prev?.by_bioguide?.[bg]) ? prev!.by_bioguide[bg] : [];
  if (existing.length || isQuiverSyncStampFresh(prev?.bioguides_synced?.[bg]) || looksLikeCompleteBioguideHoldings(existing)) {
    return existing;
  }
  const now = Date.now();
  const lastAll = prev?.all_synced_at ? Date.parse(prev.all_synced_at) : 0;
  const throttledUntil = prev?.all_throttled_until ? Date.parse(prev.all_throttled_until) : 0;
  if (now - lastAll < 24 * 3600_000 || now < throttledUntil) return existing;

  const key = resolveQuiverApiKey();
  if (!key) return existing;
  let rows: QuiverCongressStockHolding[] = [];
  try {
    rows = await fetchQuiverCongressStockHoldings(key, {});
  } catch (e) {
    const msg = String(e);
    const wait = Number(/available in (\d+) seconds/.exec(msg)?.[1] ?? 3600);
    console.warn('quiver holdings bulk failed', msg.slice(0, 160));
    const latest = (await loadSnapshotStale<QuiverHoldingsCachePayload & BulkStamp>(supabase, QUIVER_HOLDINGS_CACHE_KEY).catch(() => null))?.payload ?? prev;
    if (latest) {
      await saveSnapshot(supabase, QUIVER_HOLDINGS_CACHE_KEY, {
        ...latest,
        all_throttled_until: new Date(now + wait * 1000).toISOString(),
      }).catch(() => {});
    }
    return existing;
  }
  const grouped: Record<string, QuiverCongressStockHolding[]> = {};
  for (const r of rows) {
    const id = String(r.BioGuideID ?? '').trim().toUpperCase();
    if (!/^[A-Z]\d{6}$/.test(id)) continue;
    (grouped[id] ??= []).push(r);
  }
  const stamp = new Date(now).toISOString();
  // Re-read right before writing — the profile function writes the same cache row
  const latest = (await loadSnapshotStale<QuiverHoldingsCachePayload & BulkStamp>(supabase, QUIVER_HOLDINGS_CACHE_KEY).catch(() => null))?.payload ?? prev;
  const stamps: Record<string, string> = { ...(latest?.bioguides_synced ?? {}) };
  for (const id of Object.keys(grouped)) stamps[id] = stamp;
  await saveSnapshot(supabase, QUIVER_HOLDINGS_CACHE_KEY, {
    by_bioguide: { ...(latest?.by_bioguide ?? {}), ...grouped },
    synced_at: stamp,
    tickers_synced: latest?.tickers_synced,
    bioguides_synced: stamps,
    all_synced_at: stamp,
  });
  console.log(`quiver holdings bulk: ${rows.length} rows, ${Object.keys(grouped).length} members`);
  return grouped[bg] ?? [];
}

/** Priced holdings → snapshot fields (holdings, backcast series, period returns), or null */
export function backcastPortfolioFromHoldings(
  rows: QuiverCongressStockHolding[],
  pricesByTicker: Map<string, Map<string, number>>,
) {
  const today = new Date().toISOString().slice(0, 10);
  const positions: Array<{ ticker: string; qty: number; usd: number; px: number }> = [];
  for (const r of rows) {
    const ticker = String(r.Ticker ?? '').replace(/^\$/, '').trim().toUpperCase();
    const usd = parseQuiverUsd(r.CurrentHolding);
    if (!ticker || ticker.length > 5 || usd == null || !(usd > 0)) continue;
    const map = pricesByTicker.get(ticker);
    const px = map ? priceOnOrBefore(map, today) : null;
    if (!px || !(px > 0)) continue;
    positions.push({ ticker, qty: usd / px, usd, px });
  }
  if (!positions.length) return null;

  // Every trading day any held ticker has a close
  const days = new Set<string>();
  for (const p of positions) for (const d of pricesByTicker.get(p.ticker)!.keys()) if (d <= today) days.add(d);
  const fullSeries: ValuePoint[] = [];
  for (const d of Array.from(days).sort()) {
    let value = 0;
    let priced = 0;
    for (const p of positions) {
      const px = priceOnOrBefore(pricesByTicker.get(p.ticker)!, d);
      if (px && px > 0) {
        value += p.qty * px;
        priced++;
      }
    }
    // Only days where every holding already traded (no jumps when a newer listing starts)
    if (priced === positions.length && value > 0) fullSeries.push({ date: d, value });
  }
  if (fullSeries.length < 2) return null;

  const total = positions.reduce((s, p) => s + p.qty * p.px, 0);
  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const holdings: PortfolioHoldingMetric[] = positions
    .sort((a, b) => b.usd - a.usd)
    .map((p) => {
      const pxYearAgo = priceOnOrBefore(pricesByTicker.get(p.ticker)!, yearAgo);
      return {
        ticker: p.ticker,
        qty: p.qty,
        cost_usd: p.qty * (pxYearAgo ?? p.px),
        current_price: p.px,
        market_value: p.qty * p.px,
        allocation_pct: Math.round(((p.qty * p.px) / total) * 10000) / 100,
        // Change over the last year — the disclosure has no purchase price
        return_pct: pxYearAgo ? Math.round(((p.px - pxYearAgo) / pxYearAgo) * 10000) / 100 : 0,
        first_added_date: null,
        basis_reliable: false,
        qty_disclosed: false,
        entry_price: null,
      };
    });

  const series = sparsifyValueSeries(fullSeries, 7);
  const oneYear = periodReturn(fullSeries, 365);
  return {
    series,
    holdings,
    period_returns: {
      '1D': periodReturn(fullSeries, 1),
      '1W': periodReturn(fullSeries, 7),
      '1M': periodReturn(fullSeries, 30),
      '3M': periodReturn(fullSeries, 90),
      YTD: ytdReturn(fullSeries),
      '1Y': oneYear,
      '5Y': periodReturn(fullSeries, 365 * 5),
    },
    portfolio_value: Math.round(total * 100) / 100,
    total_return_pct: oneYear,
    metrics: null,
  };
}
