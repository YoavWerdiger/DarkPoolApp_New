// materialize-darkpool-portfolios
// Precompute chart series + holdings entry/return → dark_pool_person_portfolio_snapshots
// Yahoo batch once per unique ticker (market_daily_prices). No Form4 live.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { isServiceCaller, serviceOnlyDenied } from '../_shared/serviceOnly.ts';
import {
  congressDbRowToUwTrade,
  createServiceSupabase,
  loadCongressTradesForPoliticianFromDb,
  loadInsiderBuysFromDb,
} from '../_shared/uwDbCache.ts';
import {
  mapInsiderTradeToCongressInput,
  metricsFromCongressTrades,
  priceOnOrBefore,
  periodReturn,
  ytdReturn,
  twrPeriodReturnPct,
  sparsifyValueSeries,
  type ValuePoint,
  type CongressTradeInput,
} from '../_shared/congressPortfolio.ts';
import {
  metricsFromTrumpCongressInputs,
  TRUMP_DARKPOOL_PERSON_ID,
} from '../_shared/trumpPortfolio.ts';
import {
  CURATED_ID_SET,
  CURATED_MATERIALIZE_TARGETS,
  ensureYahooPriceMaps,
  metricsToSnapshotFields,
  upsertPortfolioSnapshot,
  type SnapshotKind,
} from '../_shared/darkpoolPortfolioSnapshots.ts';
import type { UwCongressTrade } from '../_shared/unusualWhales.ts';
import { backcastPortfolioFromHoldings, loadQuiverHoldingsForBioguide } from '../_shared/quiverHoldingsPortfolio.ts';
import { isOutlierTotal, loadAllFundHoldingRows, preferSecRows } from '../_shared/fundHoldingsRows.ts';
import {
  buildInsiderOwnershipMetrics,
  dominantInsiderCik,
  heldOwnershipTickers,
  loadInsiderOwnershipPoints,
  type InsiderOwnershipPoint,
} from '../_shared/insiderOwnershipPortfolio.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Target {
  id: string;
  kind: SnapshotKind;
  ticker?: string;
}

serve(async (req) => {
  // רק cron/טריגרים (מפתח service)
  if (req.method !== 'OPTIONS' && !isServiceCaller(req)) return serviceOnlyDenied();
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  let body: {
    mode?: string;
    ids?: Array<{ id: string; kind: string; ticker?: string }>;
    force_refresh_prices?: boolean;
    max_targets?: number;
    target_offset?: number;
  } = {};
  try {
    if (req.method === 'POST') body = await req.json();
  } catch {
    /* empty */
  }

  const mode = String(body.mode ?? 'hot').toLowerCase();
  const supabase = createServiceSupabase();

  try {
    const targets =
      body.ids?.length
        ? body.ids
            .map((x) => ({
              id: String(x.id).trim(),
              kind: (x.kind === 'insider'
                ? 'insider'
                : x.kind === 'fund_manager'
                  ? 'fund_manager'
                  : 'politician') as SnapshotKind,
              ticker: x.ticker,
            }))
            .filter((t) => t.id)
        : await resolveTargets(supabase, mode, body);

    if (!targets.length) {
      return json({ ok: true, mode, targets: 0, materialized: 0 });
    }

    // --- Collect tickers for batch Yahoo ---
    const tickerHints = new Set<string>();
    const congressInputs = new Map<string, CongressTradeInput[]>();
    const insiderInputs = new Map<string, CongressTradeInput[]>();
    // יתרות מדווחות מ-SEC EDGAR (sync-insider-ownership) — מקור השווי לאינסיידרים
    const insiderOwnership = new Map<string, { cik: string; points: InsiderOwnershipPoint[] }>();
    const fundCiks: string[] = [];

    for (const t of targets) {
      if (t.kind === 'politician') {
        const rows = await loadCongressTradesForPoliticianFromDb(
          supabase,
          t.id,
          500
        ).catch(() => []);
        const inputs = rows.map((r) => {
          const uw = congressDbRowToUwTrade(r) as UwCongressTrade;
          return {
            ticker: String(uw.ticker ?? r.ticker ?? '').toUpperCase(),
            txn_type: r.transaction_type,
            amounts: r.amount_label ?? undefined,
            transaction_date: r.transaction_date,
            filed_at_date: r.filed_at?.slice(0, 10),
            // קונגרס: לא ממציאים shares — רק אם יש בדיווח
            shares: r.shares != null && r.shares > 0 ? r.shares : null,
            disclosed_price: r.price != null && r.price > 0 ? r.price : null,
            shares_disclosed: r.shares != null && r.shares > 0,
          } satisfies CongressTradeInput;
        });
        congressInputs.set(t.id, inputs);
        for (const i of inputs) {
          const sym = String(i.ticker ?? '').toUpperCase();
          if (sym && sym.length <= 5) tickerHints.add(sym);
        }
      } else if (t.kind === 'insider') {
        const parts = t.id.split(':');
        const ticker = (t.ticker || parts[0] || '').toUpperCase();
        const nameKey = parts.slice(1).join(':').trim() || t.id;
        const rows = await loadInsiderBuysFromDb(supabase, {
          ticker: ticker || undefined,
          insiderName: nameKey,
          personId: t.id,
          limit: 400,
        }).catch(() => []);
        const inputs = dedupeInputs(
          rows.map((r) =>
            mapInsiderTradeToCongressInput({
              ticker: r.ticker,
              transaction_type: r.transaction_type,
              shares: r.shares,
              price: r.price,
              value: r.value,
              transaction_date: r.transaction_date,
              filed_at: r.filed_at,
            })
          )
        );
        insiderInputs.set(t.id, inputs);
        for (const i of inputs) {
          const sym = String(i.ticker ?? '').toUpperCase();
          if (sym && sym.length <= 5) tickerHints.add(sym);
        }
        const cik = dominantInsiderCik(rows);
        if (cik) {
          const points = await loadInsiderOwnershipPoints(supabase, cik).catch(() => []);
          const held = heldOwnershipTickers(points);
          if (held.length) {
            const heldSet = new Set(held);
            // רק טיקרים שעדיין מוחזקים — מחירים ל-5 שנים לכל טיקר כבדים בזיכרון
            insiderOwnership.set(t.id, { cik, points: points.filter((p) => heldSet.has(p.ticker)) });
            for (const tk of held) if (tk.length <= 5) tickerHints.add(tk);
          }
        }
      } else if (t.kind === 'fund_manager') {
        // At most FUNDS_PER_RUN funds per request (each loads price history for its top holdings);
        // the rest stay due and come back on the next queue run
        if (fundCiks.length < FUNDS_PER_RUN) fundCiks.push(t.id);
      }
    }

    // Fund holdings tickers
    // Only the latest filing of each fund (its current holdings). Before: every filing of every fund in
    // one query capped at 2,000 rows (PostgREST returns ≤1,000), so funds with long histories lost most of
    // their current tickers here → those holdings had no price, no current value and no return.
    for (const cik of fundCiks) {
      const { data: last } = await supabase
        .from('dark_pool_fund_holdings')
        .select('filing_date')
        .eq('fund_cik', cik)
        .order('filing_date', { ascending: false })
        .limit(1);
      const filingDate = last?.[0]?.filing_date;
      if (!filingDate) continue;
      // Every filing that sets holdings inside the daily window (see FUND_DAILY_DAYS) needs prices
      const windowStart = new Date(Date.now() - (FUND_DAILY_DAYS + 100) * 86400000).toISOString().slice(0, 10);
      // The largest FUND_DAILY_TOP holdings of each filing in the window (13F filings are quarter-end
      // dates). Big banks hold 6,000+ tickers — pricing all of them would exhaust the worker; the
      // rest keep their reported value in the daily line.
      const from = windowStart < String(filingDate) ? windowStart : String(filingDate);
      const quarterEnds: string[] = [];
      for (let q = 0; q < 8; q++) {
        const base = new Date(`${String(filingDate).slice(0, 10)}T00:00:00Z`);
        const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - 3 * q + 1, 0));
        const iso = d.toISOString().slice(0, 10);
        if (iso < from) break;
        quarterEnds.push(iso);
      }
      for (const qd of quarterEnds) {
        const { data: fundRows } = await supabase
          .from('dark_pool_fund_holdings')
          .select('ticker')
          .eq('fund_cik', cik)
          .eq('filing_date', qd)
          .order('value_usd', { ascending: false })
          .limit(FUND_DAILY_TOP);
        for (const r of fundRows ?? []) {
          const sym = String(r.ticker ?? '').toUpperCase();
          if (sym && sym.length <= 5) tickerHints.add(sym);
        }
      }
    }

    const yahooConcurrency = Math.min(
      4,
      Math.max(2, Number(Deno.env.get('MATERIALIZE_YAHOO_CONCURRENCY') || '3'))
    );
    const yahooTickers = Array.from(tickerHints);
    const yahooCap = Math.min(
      120,
      Math.max(20, Number(Deno.env.get('MATERIALIZE_MAX_YAHOO_TICKERS') || '56'))
    );
    // Every ticker is read from the price cache; only fetches from the provider are capped per run
    // (the rest come from the cache now and are refreshed on a later run). Before, the ticker list itself
    // was cut at the cap, so holdings past it were valued without any price.
    const capFetch = mode === 'hot' || mode === 'politicians' || mode === 'queue';
    const pricesByTicker = await ensureYahooPriceMaps(
      supabase,
      yahooTickers,
      {
        forceRefresh: !!body.force_refresh_prices,
        concurrency: yahooConcurrency,
        maxFetch: capFetch ? yahooCap : undefined,
      }
    );

    let ok = 0;
    let fail = 0;
    const errors: string[] = [];

    for (const t of targets) {
      try {
        if (t.kind === 'politician') {
          const inputs = congressInputs.get(t.id) ?? [];
          if (!inputs.length) {
            // No trades on file — the disclosed holdings may still give a portfolio
            const disclosed = await loadQuiverHoldingsForBioguide(supabase, t.id).catch(() => []);
            let backcast = null as ReturnType<typeof backcastPortfolioFromHoldings>;
            if (disclosed.length) {
              const tickers = disclosed
                .map((h) => String(h.Ticker ?? '').replace(/^\$/, '').trim().toUpperCase())
                .filter((x) => x && x.length <= 5)
                .slice(0, 30);
              const px = await ensureYahooPriceMaps(supabase, tickers, { concurrency: yahooConcurrency, maxFetch: 30 });
              backcast = backcastPortfolioFromHoldings(disclosed, px);
            }
            await upsertPortfolioSnapshot(supabase, {
              person_id: t.id,
              kind: 'politician',
              ...(backcast ?? { series: [], holdings: [], period_returns: {} }),
              source_meta: backcast ? { mode, accuracy: 'quiver_holdings_backcast' } : { reason: 'no_trades', mode },
            });
            ok++;
            continue;
          }
          const isTrump = t.id === TRUMP_DARKPOOL_PERSON_ID;
          // טראמפ מחושב ב-materialize-trump-portfolio (כל העסקאות, טווחים, ~1,000 טיקרים) —
          // כאן הוא היה מקבל 500 עסקאות ו-56 טיקרים ודורס את התוצאה המלאה
          if (isTrump) {
            ok++;
            continue;
          }
          const metrics = isTrump
            ? metricsFromTrumpCongressInputs(inputs, pricesByTicker)
            : await metricsFromCongressTrades(inputs, {
                maxTickers: 40,
                pricesByTicker,
              });
          let fields = metrics
            ? metricsToSnapshotFields(metrics)
            : {
                series: [],
                holdings: [],
                period_returns: {},
                portfolio_value: null,
                total_return_pct: null,
                metrics: null,
              };
          let accuracy = isTrump ? 'trump_notional_mtm' : 'congress_yahoo_first_added';
          // Optimistic fallback: the trade replay left no holdings / chart → current holdings from the
          // disclosures (Quiver), backcast on daily closes
          if (!fields.holdings.length || fields.series.length < 2) {
            const disclosed = await loadQuiverHoldingsForBioguide(supabase, t.id).catch(() => []);
            if (disclosed.length) {
              const tickers = disclosed
                .map((h) => String(h.Ticker ?? '').replace(/^\$/, '').trim().toUpperCase())
                .filter((x) => x && x.length <= 5)
                .slice(0, 30);
              const px = await ensureYahooPriceMaps(supabase, tickers, { concurrency: yahooConcurrency, maxFetch: 30 });
              for (const [k, v] of px) if (!pricesByTicker.has(k)) pricesByTicker.set(k, v);
              const backcast = backcastPortfolioFromHoldings(disclosed, pricesByTicker);
              if (backcast) {
                fields = backcast as unknown as typeof fields;
                accuracy = 'quiver_holdings_backcast';
              }
            }
          }
          await upsertPortfolioSnapshot(supabase, {
            person_id: t.id,
            kind: 'politician',
            ...fields,
            profile_meta: { trade_count: inputs.length, engine: isTrump ? 'trump' : 'congress' },
            source_meta: {
              mode,
              accuracy,
              yahoo_tickers: Array.from(pricesByTicker.keys()).length,
            },
          });
          ok++;
        } else if (t.kind === 'insider') {
          const inputs = insiderInputs.get(t.id) ?? [];
          if (!inputs.length) {
            await upsertPortfolioSnapshot(supabase, {
              person_id: t.id,
              kind: 'insider',
              series: [],
              holdings: [],
              period_returns: {},
              source_meta: { reason: 'no_trades', mode },
            });
            ok++;
            continue;
          }
          const tradeMetrics = await metricsFromCongressTrades(inputs, {
            maxTickers: 20,
            pricesByTicker,
          });
          const own = insiderOwnership.get(t.id);
          const ownMetrics = own
            ? buildInsiderOwnershipMetrics(own.points, pricesByTicker, tradeMetrics)
            : null;
          const metrics = ownMetrics ?? tradeMetrics;
          const fields = metrics
            ? metricsToSnapshotFields(metrics)
            : {
                series: [],
                holdings: [],
                period_returns: {},
                portfolio_value: null,
                total_return_pct: null,
                metrics: null,
              };
          await upsertPortfolioSnapshot(supabase, {
            person_id: t.id,
            kind: 'insider',
            ...fields,
            profile_meta: { trade_count: inputs.length },
            source_meta: ownMetrics
              ? {
                  mode,
                  accuracy: 'sec_edgar_reported_holdings',
                  ownership_cik: own!.cik,
                  ownership_as_of: ownMetrics.ownership_as_of,
                  trade_source: 'dark_pool_insider_buys',
                }
              : {
                  mode,
                  accuracy: 'form4_db_disclosed_when_basis_reliable',
                  trade_source: 'dark_pool_insider_buys',
                },
          });
          ok++;
        } else if (t.kind === 'fund_manager') {
          // Over this run's fund cap — its prices weren't loaded; the queue brings it back next run
          if (!fundCiks.includes(t.id)) continue;
          await materializeFund(supabase, t.id, pricesByTicker, mode);
          ok++;
        }
      } catch (e) {
        fail++;
        errors.push(`${t.kind}:${t.id}: ${(e as Error).message}`);
        console.error('materialize failed', t, e);
      }
    }

    return json({
      ok: true,
      mode,
      targets: targets.length,
      materialized: ok,
      failed: fail,
      yahoo_tickers: pricesByTicker.size,
      errors: errors.slice(0, 20),
    });
  } catch (e) {
    console.error('materialize-darkpool-portfolios', e);
    return json({ error: (e as Error).message }, 500);
  }
});

/**
 * יעדי materialize = רשימה מאוצרת בלבד.
 * פיד העסקאות נשאר גלובלי; לא materialize כל מי שמופיע בפיד.
 * body.ids עדיין מאפשר override ידני (debug / backfill).
 */
async function resolveTargets(
  supabase: ReturnType<typeof createServiceSupabase>,
  mode: string,
  body: { max_targets?: number; target_offset?: number } = {}
): Promise<Target[]> {
  const byKey = new Map<string, Target>();
  const add = (t: Target) => {
    if (!t.id) return;
    byKey.set(`${t.kind}:${t.id}`, t);
  };

  // סבב מתגלגל: כל הפוליטיקאים עם עסקאות (לא רק הרשימה המאוצרת) — הישנים ביותר קודם
  if (String(mode).toLowerCase() === 'politicians') {
    const limit = Math.min(20, Math.max(1, Number(body.max_targets) || 6));
    const { data, error } = await supabase.rpc('darkpool_stale_politicians', { p_limit: limit });
    if (error) throw error;
    return (data ?? []).map((r: { politician_id: string }) => ({
      id: String(r.politician_id),
      kind: 'politician' as SnapshotKind,
    }));
  }

  for (const c of CURATED_MATERIALIZE_TARGETS) add(c);

  // featured מ-DB — רק אם ברשימה המאוצרת (טיקר/מטא מעודכן)
  const { data: featured } = await supabase
    .from('dark_pool_featured_profiles')
    .select('person_id, kind, ticker')
    .order('sort_order', { ascending: true })
    .limit(80);
  for (const f of featured ?? []) {
    const id = String(f.person_id ?? '').trim();
    if (!CURATED_ID_SET.has(id)) continue;
    const kind = String(f.kind ?? '') as SnapshotKind;
    if (kind !== 'politician' && kind !== 'insider' && kind !== 'fund_manager') {
      continue;
    }
    add({
      id,
      kind,
      ticker: f.ticker ? String(f.ticker) : undefined,
    });
  }

  const all = Array.from(byKey.values());
  const hotCap = Math.min(
    20,
    Math.max(1, Number(Deno.env.get('MATERIALIZE_HOT_MAX_TARGETS') || '6'))
  );
  if (String(mode).toLowerCase() !== 'hot') return all;
  const offset = Math.max(0, Number(body.target_offset) || 0);
  const max =
    body.max_targets != null && Number.isFinite(body.max_targets)
      ? Math.max(1, Number(body.max_targets))
      : hotCap;
  return all.slice(offset, offset + max);
}

/** חברה ציבורית (13F) — «חברה ציבורית · NVDA»; קרן — שם הקרן */
function fundSubtitle(fund: { name?: unknown; entity_type?: unknown; ticker?: unknown }): string {
  if (fund.entity_type === 'company') {
    const t = String(fund.ticker ?? '').trim().toUpperCase();
    return t ? `חברה ציבורית · ${t}` : 'חברה ציבורית';
  }
  return String(fund.name || '13F');
}


/** Daily points for funds / companies over the last FUND_DAILY_DAYS (13F is quarterly) */
const FUND_DAILY_DAYS = 400;
const FUNDS_PER_RUN = 2;
/** Holdings per filing priced daily (by value); the rest move with them. 150 × 8 funds per batch ran
 * the worker out of memory (WORKER_RESOURCE_LIMIT) — 50 still covers most of the value. */
const FUND_DAILY_TOP = 50;

/**
 * Between two 13F filings the holdings are the last filing's: value(d) = Σ shares × close(d) for the
 * priced holdings (the largest FUND_DAILY_TOP), and the rest moves with them (see below).
 * Older history stays one point per filing.
 */
function withDailyFundValues(
  quarterly: Array<{ date: string; value: number }>,
  rows: Array<{ filing_date: string | null; ticker: string | null; value_usd: number | null; shares: number | null }>,
  pricesByTicker: Map<string, Map<string, number>>,
): ValuePoint[] {
  if (!quarterly.length) return quarterly;
  const valid = new Set(quarterly.map((p) => p.date));
  const today = new Date().toISOString().slice(0, 10);
  const windowStart = new Date(Date.now() - FUND_DAILY_DAYS * 86400000).toISOString().slice(0, 10);

  // Holdings per filing (only filings kept in the quarterly series — outliers are bad data)
  const byFiling = new Map<string, Array<{ ticker: string; shares: number | null; value: number }>>();
  for (const r of rows) {
    const d = String(r.filing_date ?? '').slice(0, 10);
    if (!valid.has(d)) continue;
    const list = byFiling.get(d) ?? [];
    list.push({
      ticker: String(r.ticker ?? '').toUpperCase(),
      shares: r.shares != null && Number(r.shares) > 0 ? Number(r.shares) : null,
      value: Number(r.value_usd) || 0,
    });
    byFiling.set(d, list);
  }
  const filings = Array.from(byFiling.keys()).sort();
  // The filing in effect on the window's first day may be older than the window
  const effectiveFrom = filings.filter((d) => d <= windowStart).pop() ?? filings[0];
  if (!effectiveFrom) return quarterly;

  // Trading days: every date that has a close for any held ticker
  const daySet = new Set<string>();
  for (const f of filings) {
    if (f < effectiveFrom) continue;
    for (const h of byFiling.get(f)!) {
      const m = pricesByTicker.get(h.ticker);
      if (!m) continue;
      for (const d of m.keys()) if (d >= windowStart && d <= today) daySet.add(d);
    }
  }
  const days = Array.from(daySet).sort();
  if (!days.length) return quarterly;

  // Per filing: the priced part's value at the filing date (base) and the unpriced remainder. The
  // remainder (small holdings of 6,000-ticker banks) moves with the priced part's daily change, so the
  // line isn't damped by a frozen 30–40%.
  const closeOnOrBefore = (m: Map<string, number> | undefined, d: string): number | null => {
    if (!m) return null;
    let best: string | null = null;
    for (const k of m.keys()) if (k <= d && (best == null || k > best)) best = k;
    return best != null ? m.get(best) ?? null : null;
  };
  const filingBase = new Map<string, { pricedBase: number; residual: number }>();
  for (const f of filings) {
    let pricedBase = 0;
    let residual = 0;
    for (const h of byFiling.get(f)!) {
      const px = h.shares != null ? closeOnOrBefore(pricesByTicker.get(h.ticker), f) : null;
      if (px != null && px > 0) pricedBase += h.shares! * px;
      else residual += h.value;
    }
    filingBase.set(f, { pricedBase, residual });
  }

  /** Value of one filing's holdings on day d (priced part at d's close, remainder moving with it) */
  const filingValueOn = (filing: string, d: string): number => {
    const { pricedBase, residual } = filingBase.get(filing)!;
    let priced = 0;
    let unpricedToday = 0;
    for (const h of byFiling.get(filing)!) {
      const basePx = h.shares != null ? closeOnOrBefore(pricesByTicker.get(h.ticker), filing) : null;
      if (basePx == null || !(basePx > 0)) continue; // part of the residual
      const px = pricesByTicker.get(h.ticker)?.get(d);
      // a priced holding without today's close keeps its filing-date value
      if (px != null && px > 0) priced += h.shares! * px;
      else unpricedToday += h.shares! * basePx;
    }
    const pricedNow = priced + unpricedToday;
    const scale = pricedBase > 0 ? pricedNow / pricedBase : 1;
    return pricedNow + residual * scale;
  };

  // Like the insider engine: a new filing changes the holdings (money in / out), not the return —
  // the jump on the switch day is an external_flow, so period returns stay time-weighted
  const daily: ValuePoint[] = [];
  let fi = filings.indexOf(effectiveFrom);
  for (const d of days) {
    const prevFi = fi;
    while (fi + 1 < filings.length && filings[fi + 1] <= d) fi++;
    if (filings[fi] > d) continue;
    const total = filingValueOn(filings[fi], d);
    if (!(total > 0)) continue;
    let flow = 0;
    if (fi !== prevFi && daily.length) {
      const before = filingValueOn(filings[prevFi], d);
      if (before > 0) flow = total - before;
    }
    daily.push({
      date: d,
      value: Math.round(total * 100) / 100,
      ...(Math.abs(flow) > 0.01 ? { external_flow: Math.round(flow * 100) / 100 } : {}),
    });
  }
  if (!daily.length) return quarterly;
  return [...quarterly.filter((p) => p.date < daily[0].date), ...daily];
}
async function materializeFund(
  supabase: ReturnType<typeof createServiceSupabase>,
  cik: string,
  pricesByTicker: Map<string, Map<string, number>>,
  mode: string
) {
  const { data: fund } = await supabase
    .from('dark_pool_fund_managers')
    .select(
      'cik, name, manager_name, image_url, last_filing_date, last_value_usd, holdings_count, entity_type, ticker'
    )
    .eq('cik', cik)
    .maybeSingle();
  if (!fund) {
    throw new Error(`fund ${cik} not found`);
  }

  const filingDate = fund.last_filing_date
    ? String(fund.last_filing_date).slice(0, 10)
    : null;

  const historyRows = preferSecRows(
    await loadAllFundHoldingRows<{
      filing_date: string | null;
      ticker: string | null;
      value_usd: number | null;
      issuer_name: string | null;
      shares: number | null;
      allocation_pct: number | null;
      source: string | null;
    }>(supabase, cik, 'filing_date, ticker, value_usd, issuer_name, shares, allocation_pct, source')
  );

  const totalsByDate = new Map<string, number>();
  const firstSeenByTicker = new Map<string, string>();
  for (const row of historyRows ?? []) {
    const d = String(row.filing_date ?? '').slice(0, 10);
    const ticker = String(row.ticker ?? '').toUpperCase();
    const v = Number(row.value_usd) || 0;
    if (d && v > 0) totalsByDate.set(d, (totalsByDate.get(d) ?? 0) + v);
    if (d && ticker) {
      const prev = firstSeenByTicker.get(ticker);
      if (!prev || d < prev) firstSeenByTicker.set(ticker, d);
    }
  }

  const allTotals = Array.from(totalsByDate.values());
  const quarterly = Array.from(totalsByDate.entries())
    // תקופה עם סכום חריג = שגיאת נתונים (Berkshire 2022-09-30 ‏$879B) — מתעלמים
    .filter(([, total]) => !isOutlierTotal(total, allTotals))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, value]) => ({ date, value: Math.round(value * 100) / 100 }));
  const value_series = withDailyFundValues(quarterly, historyRows ?? [], pricesByTicker);

  let holdings: Array<Record<string, unknown>> = [];
  if (filingDate) {
    const latest = (historyRows ?? []).filter(
      (r) => String(r.filing_date ?? '').slice(0, 10) === filingDate
    );
    latest.sort((a, b) => (Number(b.value_usd) || 0) - (Number(a.value_usd) || 0));
    holdings = latest.slice(0, 40).map((r) => {
      const ticker = String(r.ticker).toUpperCase();
      const firstAdded =
        firstSeenByTicker.get(ticker) ?? filingDate;
      const map = pricesByTicker.get(ticker);
      let entry: number | null = null;
      let current: number | null = null;
      if (map && map.size) {
        entry = firstAdded ? priceOnOrBefore(map, firstAdded) : null;
        let bestDate = '';
        for (const [d, p] of map.entries()) {
          if (!Number.isFinite(p) || !(p > 0)) continue;
          if (d >= bestDate) {
            bestDate = d;
            current = p;
          }
        }
      }
      const entry_price =
        entry != null && entry > 0 ? Math.round(entry * 10000) / 10000 : null;
      const current_price =
        current != null && current > 0
          ? Math.round(current * 10000) / 10000
          : null;
      const return_pct =
        entry_price != null && current_price != null
          ? Math.round(((current_price - entry_price) / entry_price) * 10000) / 100
          : null;
      return {
        ticker,
        issuer_name: r.issuer_name ? String(r.issuer_name) : null,
        shares: r.shares != null ? Number(r.shares) : null,
        value_usd: r.value_usd != null ? Number(r.value_usd) : null,
        allocation_pct:
          r.allocation_pct != null ? Number(r.allocation_pct) : null,
        first_added_date: firstAdded,
        entry_price,
        current_price,
        return_pct,
      };
    });
  }

  // Returns are time-weighted over the flows (a new filing's added money isn't a gain)
  const period_returns = buildPeriodReturns(value_series);
  const last = value_series[value_series.length - 1]?.value ?? 0;
  const total_return_pct = twrPeriodReturnPct(value_series);

  await upsertPortfolioSnapshot(supabase, {
    person_id: cik,
    kind: 'fund_manager',
    series: sparsifyValueSeries(value_series, 7),
    holdings,
    period_returns,
    portfolio_value: fund.last_value_usd != null ? Number(fund.last_value_usd) : last || null,
    total_return_pct,
    profile_meta: {
      name: String(fund.manager_name || fund.name || 'קרן'),
      subtitle: fundSubtitle(fund),
      image_url: fund.image_url ? String(fund.image_url) : null,
      holdings_count: Number(fund.holdings_count) || holdings.length,
      filing_date: filingDate,
      entity_type: fund.entity_type === 'company' ? 'company' : 'fund',
      ticker: fund.ticker ? String(fund.ticker) : null,
    },
    source_meta: {
      mode,
      accuracy: '13f_yahoo_at_first_added',
    },
  });
}

function buildPeriodReturns(series: ValuePoint[]): Record<string, number | null> {
  if (series.length < 2) {
    return { '1M': null, '3M': null, YTD: null, '1Y': null, '5Y': null, ALL: null };
  }
  // TWR (external_flow-aware) — same as insiders / members of Congress
  return {
    '1M': periodReturn(series, 30),
    '3M': periodReturn(series, 90),
    YTD: ytdReturn(series),
    '1Y': periodReturn(series, 365),
    '5Y': periodReturn(series, 365 * 5),
    ALL: twrPeriodReturnPct(series),
  };
}

function dedupeInputs(inputs: CongressTradeInput[]): CongressTradeInput[] {
  const seen = new Set<string>();
  const out: CongressTradeInput[] = [];
  for (const row of inputs) {
    const key = `${row.ticker}:${row.transaction_date}:${row.txn_type}:${row.amounts ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
