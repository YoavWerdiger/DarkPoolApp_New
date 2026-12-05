import { fetchYahooCompatible } from './marketChart.ts';
/**
 * Reconstruction של תיק פוליטיקאי מעסקאות STIR (UW) + מחירי Yahoo.
 * positions-only — ללא cash flow מדויק (כמו Insider Wave).
 */

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart';

export interface CongressTradeInput {
  ticker?: string;
  symbol?: string;
  txn_type?: string;
  amounts?: string;
  transaction_date?: string;
  filed_at_date?: string;
  /**
   * מניות מדיווח אמיתי (Form 4 / insider) — לא הערכה מטווח STOCK Act.
   * רק עם shares_disclosed=true נחשבות אמינות ל־avg/return.
   */
  shares?: number | null;
  disclosed_price?: number | null;
  /** true רק כש־shares הגיעו מדיווח מדויק, לא מ־range/$ ÷ Yahoo */
  shares_disclosed?: boolean;
}

export interface NormalizedCongressTx {
  date: string;
  ticker: string;
  side: 'buy' | 'sell';
  amountUsd: number;
  price: number;
  qty: number;
  /** qty הומצא מטווח $ + מחיר שוק — avg=cost/qty מעגלי ולא אמין */
  qtyEstimated: boolean;
  /** מחיר/שווי מדיווח (Form4) — לא מילוי Yahoo; נדרש ל־basis_reliable */
  priceDisclosed: boolean;
}

export interface PortfolioHoldingMetric {
  ticker: string;
  qty: number;
  cost_usd: number;
  current_price: number;
  market_value: number;
  allocation_pct: number;
  return_pct: number;
  /** תאריך קנייה ראשון בפוזיציה הפתוחה הנוכחית (YYYY-MM-DD) */
  first_added_date?: string | null;
  /**
   * true רק כשכל הכמות הפתוחה מבוססת על מניות מדווחות + מחיר/שווי מדווח.
   * בלי זה — «מחיר כניסה» = Yahoo ב־first_added_date (לא cost/qty מעגלי).
   */
  basis_reliable?: boolean;
  /** true כשה־qty ממניות מדווחות (Form4) — גם בלי מחיר Form4 */
  qty_disclosed?: boolean;
  /**
   * מחיר כניסה מוצר:
   * - basis_reliable: cost/qty (מניות מדווחות)
   * - אחרת: מחיר שוק ב־first_added_date (Yahoo)
   */
  entry_price?: number | null;
}

export interface ValuePoint {
  date: string;
  value: number;
  /**
   * קנייה (+) / מכירה (−) ביום — ל־TWR.
   * בלי זה first→last סופר הכנסת הון כ«תשואה» (מאות/אלפי %).
   */
  external_flow?: number;
}

export interface CongressPortfolioMetrics {
  /** שווי משוער מטווחי STOCK Act (טראמפ) — portfolio_value הוא האמצע */
  value_range?: { low: number; high: number; estimated: true };
  portfolio_value: number;
  total_cost: number;
  total_return_usd: number;
  total_return_pct: number;
  series: ValuePoint[];
  /**
   * false כשאין מספיק דיווחים / טווח קצר מדי — ה-UI צריך להסתיר או לפשט את הגרף.
   */
  chart_reliable?: boolean;
  holdings: PortfolioHoldingMetric[];
  period_returns: Record<string, number | null>;
  win_rate: number | null;
  avg_delay_days: number | null;
  trade_count: number;
  risk?: {
    volatility_pct: number | null;
    sharpe: number | null;
    sortino: number | null;
    max_drawdown_pct: number | null;
    period_days: number;
  };
  concentration?: {
    hhi: number;
    top3_pct: number;
    unique_tickers: number;
  };
  score?: {
    total: number;
    components: {
      return: number;
      win_rate: number;
      sharpe: number;
      diversification: number;
      activity: number;
    };
  };
}

/**
 * Quiver לעיתים שומר רק את רצפת טווח STOCK Act כמספר בודד (1001.0, 15001.0…).
 * לפרש כ־$ מדויק = תיק זעיר מול פיד עשיר; ממפים לאמצע הטווח הרשמי.
 */
const STOCK_ACT_FLOOR_MID: Record<number, number> = {
  1001: 8_000, // $1,001–$15,000
  15001: 32_500, // $15,001–$50,000
  50001: 75_000, // $50,001–$100,000
  100001: 175_000, // $100,001–$250,000
  250001: 375_000, // $250,001–$500,000
  500001: 750_000, // $500,001–$1,000,000
  1000001: 3_000_000, // $1,000,001–$5,000,000
  5000001: 12_500_000, // $5,000,001–$25,000,000
  25000001: 37_500_000, // $25,000,001–$50,000,000
  50000001: 75_000_000, // Over $50,000,000 (open-ended → conservative mid)
};

/** סף — מעל זה תשואת תקופה נחשבת לא אמינה לתצוגה (הון חדש / שחזור שבור) */
export const MAX_DISPLAYABLE_PERIOD_RETURN_PCT = 250;

export function parseCongressAmount(raw?: string | null): number {
  if (!raw) return 0;
  // «1500 shares» בלי $ — לא טווח STOCK Act; אל תפרש כ־USD
  if (/share/i.test(raw) && !/\$|usd|dollar/i.test(raw)) return 0;
  const nums =
    raw.match(/[\d,]+(?:\.\d+)?/g)?.map((s) => Math.round(parseFloat(s.replace(/,/g, '')))).filter((n) => n > 0) ??
    [];
  if (!nums.length) return 0;
  if (nums.length === 1) {
    const n = nums[0];
    if (STOCK_ACT_FLOOR_MID[n] != null) return STOCK_ACT_FLOOR_MID[n];
    return n;
  }
  return Math.round((nums[0] + nums[nums.length - 1]) / 2);
}

/**
 * דילול סדרה יומית צפופה → נקודות מסחר + דגימה לפי maxGapDays.
 * מונע עקומת «שוק רציף» מזויפת מדיווחי STOCK Act דלילים.
 * The last `denseDays` stay daily: the value there is the held quantity × that day's close (real data),
 * and the app's 1W / 1M / 3M / 1Y views need it — weekly points left a week with 1–2 points.
 * Older history keeps the weekly sampling (5Y / All views sample weekly anyway).
 */
export function sparsifyValueSeries(
  series: ValuePoint[],
  maxGapDays = 7,
  denseDays = 400
): ValuePoint[] {
  if (series.length <= 3) return series;
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
  const out: ValuePoint[] = [];
  let lastKept: string | null = null;
  const denseFrom = new Date(Date.now() - denseDays * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const isEdge = i === 0 || i === sorted.length - 1;
    const hasFlow = (p.external_flow ?? 0) !== 0;
    const gapDays =
      lastKept != null
        ? (Date.parse(p.date) - Date.parse(lastKept)) / 86400000
        : Infinity;
    if (isEdge || hasFlow || p.date >= denseFrom || gapDays >= maxGapDays) {
      out.push({ ...p });
      lastKept = p.date;
    }
  }
  return out;
}

/** האם שחזור הגרף אמין מספיק לתצוגה (לא hockey-stick מ־2 דיווחים) */
export function isChartSeriesReliable(
  series: ValuePoint[],
  tradeCount: number
): boolean {
  if (tradeCount < 3) return false;
  if (series.length < 2) return false;
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
  const spanDays =
    (Date.parse(sorted[sorted.length - 1].date) - Date.parse(sorted[0].date)) /
    86400000;
  if (!(spanDays >= 21)) return false;
  const vals = sorted.map((p) => p.value).filter((v) => v > 0);
  if (vals.length < 2) return false;
  return true;
}

/** TWR על סדרה עם external_flow — לא מבלבל הכנסת הון עם תשואה */
export function twrPeriodReturnPct(series: ValuePoint[]): number | null {
  if (series.length < 2) return null;
  const hasFlow = series.some((p) => (p.external_flow ?? 0) !== 0);
  if (hasFlow) {
    let cumulative = 1;
    for (let i = 1; i < series.length; i++) {
      const prev = series[i - 1].value;
      const curr = series[i].value;
      const flow = series[i].external_flow ?? 0;
      const denom = prev + flow;
      if (denom > 1e-9 && curr >= 0) cumulative *= curr / denom;
    }
    const pct = (cumulative - 1) * 100;
    if (!Number.isFinite(pct)) return null;
    if (Math.abs(pct) > MAX_DISPLAYABLE_PERIOD_RETURN_PCT) return null;
    return Math.round(pct * 100) / 100;
  }
  const first = series[0].value;
  const last = series[series.length - 1].value;
  if (!(first > 0)) return null;
  const pct = ((last - first) / first) * 100;
  if (!Number.isFinite(pct)) return null;
  if (Math.abs(pct) > MAX_DISPLAYABLE_PERIOD_RETURN_PCT) return null;
  return Math.round(pct * 100) / 100;
}

export function sanitizePeriodReturnPct(pct: number | null | undefined): number | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  if (Math.abs(pct) > MAX_DISPLAYABLE_PERIOD_RETURN_PCT) return null;
  return Math.round(pct * 100) / 100;
}

export function parseTxnSide(txn?: string): 'buy' | 'sell' | null {
  const t = (txn || '').toLowerCase();
  if (t.includes('sell') || t.includes('sale') || t === 's') return 'sell';
  if (t.includes('buy') || t.includes('purchase') || t === 'p') return 'buy';
  return null;
}

export function priceOnOrBefore(
  priceMap: Map<string, number>,
  date: string
): number | null {
  const d = date.slice(0, 10);
  if (priceMap.has(d)) return priceMap.get(d)!;
  let best: string | null = null;
  for (const k of priceMap.keys()) {
    if (k <= d && (!best || k > best)) best = k;
  }
  return best ? priceMap.get(best)! : null;
}

export async function fetchYahooDaily(
  symbol: string,
  range: '1mo' | '3mo' | '6mo' | '1y' | '5y' | 'max' = '5y'
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `${YAHOO_BASE}/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
    const res = await fetchYahooCompatible(url); // EODHD (פריט 17)
    if (!res.ok) return out;
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    if (!result?.timestamp) return out;
    const closes =
      result.indicators?.adjclose?.[0]?.adjclose ||
      result.indicators?.quote?.[0]?.close;
    for (let i = 0; i < result.timestamp.length; i++) {
      const c = closes?.[i];
      if (c == null || !Number.isFinite(c) || c <= 0) continue;
      const d = new Date(result.timestamp[i] * 1000).toISOString().slice(0, 10);
      out.set(d, c);
    }
    // מחיר שוק אחרון מ-meta (לא רק סגירה יומית אחרונה) — לסימון אחזקות עדכני יותר
    const live = Number(result.meta?.regularMarketPrice);
    if (Number.isFinite(live) && live > 0) {
      const asOfSec = Number(result.meta?.regularMarketTime);
      const asOf =
        Number.isFinite(asOfSec) && asOfSec > 0
          ? new Date(asOfSec * 1000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
      out.set(asOf, live);
    }
  } catch {
    /* Yahoo לעיתים חסום מ-Edge — ממשיכים עם notional */
  } finally {
    clearTimeout(timer);
  }
  return out;
}

/** ממלא מחירים יומיים (forward-fill) בין תאריך התחלה לסוף */
function forwardFillDailyPrices(
  raw: Map<string, number>,
  startDate: string,
  endDate: string
): Map<string, number> {
  const out = new Map<string, number>();
  let last: number | null = null;
  const d = new Date(`${startDate.slice(0, 10)}T12:00:00Z`);
  const end = new Date(`${endDate.slice(0, 10)}T12:00:00Z`);
  while (d <= end) {
    const key = d.toISOString().slice(0, 10);
    if (raw.has(key)) last = raw.get(key)!;
    if (last != null) out.set(key, last);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/**
 * מוסיף מחירי עסקה כ-fallback כש-Yahoo ריק.
 * רק מחירים אמיתיים מדיווח (לא qty מוערך) — אחרת דורסים Yahoo ב־1 / mid מעוגל.
 */
function mergeTradePricesIntoMap(
  ticker: string,
  txs: NormalizedCongressTx[],
  priceMap: Map<string, number>
): Map<string, number> {
  const merged = new Map(priceMap);
  for (const t of txs) {
    if (t.ticker !== ticker || t.price <= 0) continue;
    if (t.qtyEstimated) continue;
    if (!priceMap.has(t.date.slice(0, 10))) {
      merged.set(t.date.slice(0, 10), t.price);
    }
  }
  return merged;
}

function prepareFilledPricesByTicker(
  txs: NormalizedCongressTx[],
  pricesByTicker: Map<string, Map<string, number>>
): Map<string, Map<string, number>> {
  if (!txs.length) return new Map();
  const startDate = txs[0].date.slice(0, 10);
  const endDate = new Date().toISOString().slice(0, 10);
  const tickers = Array.from(new Set(txs.map((t) => t.ticker)));
  const out = new Map<string, Map<string, number>>();

  for (const sym of tickers) {
    const raw = pricesByTicker.get(sym) ?? new Map();
    const withTrades = mergeTradePricesIntoMap(sym, txs, raw);
    out.set(sym, forwardFillDailyPrices(withTrades, startDate, endDate));
  }
  return out;
}

export function normalizeCongressTrades(
  trades: CongressTradeInput[],
  pricesByTicker: Map<string, Map<string, number>>
): NormalizedCongressTx[] {
  const out: NormalizedCongressTx[] = [];
  for (const t of trades) {
    const ticker = String(t.ticker ?? t.symbol ?? '').toUpperCase().trim();
    const side = parseTxnSide(t.txn_type);
    const date = String(t.transaction_date ?? t.filed_at_date ?? '').slice(0, 10);
    if (!ticker || !side || !date) continue;
    if (ticker.length > 5 || ticker === '—') continue;

    const rangeAmountUsd = parseCongressAmount(t.amounts);
    const disclosedShares =
      t.shares_disclosed === true && Number(t.shares) > 0 ? Math.abs(Number(t.shares)) : 0;
    const disclosedPx =
      Number(t.disclosed_price) > 0 ? Number(t.disclosed_price) : 0;

    const priceMap = pricesByTicker.get(ticker) ?? new Map();
    let marketPx = priceOnOrBefore(priceMap, date);
    if (!marketPx && t.filed_at_date) {
      marketPx = priceOnOrBefore(priceMap, String(t.filed_at_date).slice(0, 10));
    }

    let amountUsd = rangeAmountUsd;
    let px: number;
    let qty: number;
    let qtyEstimated: boolean;
    let priceDisclosed: boolean;

    if (disclosedShares > 0) {
      // Form 4 / insider — qty אמיתי. מחיר ממוצע אמין רק עם מחיר/שווי מדווח.
      if (disclosedPx > 0) {
        px = disclosedPx;
        if (!(amountUsd >= 100)) amountUsd = disclosedShares * px;
        priceDisclosed = true;
      } else if (amountUsd >= 100) {
        px = amountUsd / disclosedShares;
        priceDisclosed = true;
      } else if (marketPx && marketPx > 0) {
        // יש מניות, אין מחיר Form4 — MTM עם Yahoo; כניסה מוצר = Yahoo@first_added
        px = marketPx;
        amountUsd = disclosedShares * px;
        priceDisclosed = false;
      } else {
        continue;
      }
      if (!(px > 0)) continue;
      qty = disclosedShares;
      qtyEstimated = false;
    } else {
      // STOCK Act / טווח $ — qty מוערך מ־mid÷מחיר שוק.
      // לעולם לא px=1: זה יוצר qty=$ ואז כש־Yahoo מופיע → שווי מתפוצץ (qty*$price).
      if (!(amountUsd >= 100)) continue;
      if (!(marketPx && marketPx > 0)) continue;
      px = marketPx;
      qty = amountUsd / px;
      qtyEstimated = true;
      priceDisclosed = false;
    }

    if (!Number.isFinite(qty) || qty <= 0) continue;

    out.push({
      date,
      ticker,
      side,
      amountUsd,
      price: px,
      qty,
      qtyEstimated,
      priceDisclosed,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** סדרת שווי משוערת ממצטבר עסקאות — כשאין מחירי Yahoo */
function buildNotionalSeries(txs: NormalizedCongressTx[]): ValuePoint[] {
  if (!txs.length) return [];
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const pos = new Map<string, number>();
  const series: ValuePoint[] = [];
  for (const t of sorted) {
    const cur = pos.get(t.ticker) ?? 0;
    if (t.side === 'buy') pos.set(t.ticker, cur + t.amountUsd);
    else pos.set(t.ticker, Math.max(0, cur - t.amountUsd));
    let value = 0;
    for (const v of pos.values()) value += v;
    if (value > 0) {
      const last = series[series.length - 1];
      if (last && last.date === t.date) last.value = value;
      else series.push({ date: t.date, value });
    }
  }
  // נקודת סיום «היום» כדי שהגרף לא ייעצר בעסקה האחרונה
  if (series.length >= 1) {
    const today = new Date().toISOString().slice(0, 10);
    const last = series[series.length - 1];
    if (last.date < today) series.push({ date: today, value: last.value });
  }
  return series;
}

type ReplayPos = {
  qty: number;
  cost: number;
  first_added_date: string | null;
  /** false אם אין מחיר/שווי מדווח לכל הכמות (טווח $ או Form4 בלי מחיר) */
  basisReliable: boolean;
  /** false אם חלק מהכמות מטווח $ מוערך */
  qtyDisclosed: boolean;
};

function replayPositions(txs: NormalizedCongressTx[]): Map<string, ReplayPos> {
  const pos = new Map<string, ReplayPos>();
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    const cur = pos.get(t.ticker) ?? {
      qty: 0,
      cost: 0,
      first_added_date: null,
      basisReliable: true,
      qtyDisclosed: true,
    };
    const day = t.date.slice(0, 10);
    if (t.side === 'buy') {
      if (cur.qty <= 0) {
        cur.first_added_date = day;
        cur.basisReliable = !t.qtyEstimated && t.priceDisclosed;
        cur.qtyDisclosed = !t.qtyEstimated;
      } else {
        if (t.qtyEstimated || !t.priceDisclosed) cur.basisReliable = false;
        if (t.qtyEstimated) cur.qtyDisclosed = false;
      }
      cur.qty += t.qty;
      cur.cost += t.amountUsd;
    } else {
      if (cur.qty <= 0) continue;
      const sellQty = Math.min(cur.qty, t.qty);
      const avg = cur.cost / cur.qty;
      cur.qty -= sellQty;
      cur.cost -= avg * sellQty;
      if (cur.qty < 1e-8) {
        cur.qty = 0;
        cur.cost = 0;
        cur.first_added_date = null;
        cur.basisReliable = true;
        cur.qtyDisclosed = true;
      }
    }
    pos.set(t.ticker, cur);
  }
  return pos;
}

function buildDailySeries(
  txs: NormalizedCongressTx[],
  pricesByTicker: Map<string, Map<string, number>>
): ValuePoint[] {
  if (!txs.length) return [];

  const sortedTxs = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const startDate = sortedTxs[0].date.slice(0, 10);
  const endDate = new Date().toISOString().slice(0, 10);
  const filledPrices = prepareFilledPricesByTicker(sortedTxs, pricesByTicker);

  const dateSet = new Set<string>();
  for (const m of filledPrices.values()) {
    for (const d of m.keys()) {
      if (d >= startDate && d <= endDate) dateSet.add(d);
    }
  }
  const dates = Array.from(dateSet).sort();
  if (dates.length < 2) return [];

  let txIdx = 0;
  const positions = new Map<string, { qty: number; cost: number }>();
  const series: ValuePoint[] = [];

  for (const day of dates) {
    let dayFlow = 0;
    while (txIdx < sortedTxs.length && sortedTxs[txIdx].date.slice(0, 10) <= day) {
      const t = sortedTxs[txIdx];
      const cur = positions.get(t.ticker) ?? { qty: 0, cost: 0 };
      if (t.side === 'buy') {
        cur.qty += t.qty;
        cur.cost += t.amountUsd;
        // הכנסת הון לתיק — לא תשואה
        dayFlow += t.amountUsd;
      } else if (cur.qty > 0) {
        const sellQty = Math.min(cur.qty, t.qty);
        const avg = cur.cost / cur.qty;
        const sellNotional = sellQty * t.price;
        cur.qty -= sellQty;
        cur.cost -= avg * sellQty;
        // יציאת הון — מונע «תשואה שלילית» מלאכותית ממכירה
        dayFlow -= sellNotional > 0 ? sellNotional : avg * sellQty;
        if (cur.qty < 1e-8) {
          cur.qty = 0;
          cur.cost = 0;
        }
      }
      positions.set(t.ticker, cur);
      txIdx++;
    }

    let value = 0;
    let hasPosition = false;
    for (const [sym, p] of positions) {
      if (p.qty <= 0) continue;
      hasPosition = true;
      const px = filledPrices.get(sym)?.get(day);
      if (px != null && px > 0) value += p.qty * px;
    }
    if (hasPosition && value > 0) {
      series.push({
        date: day,
        value,
        ...(dayFlow !== 0 ? { external_flow: dayFlow } : {}),
      });
    }
  }
  return series;
}

export function periodReturn(series: ValuePoint[], days: number): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1];
  const cutoff = new Date(last.date);
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  const startIdx = series.findIndex((p) => p.date >= cutoffIso);
  if (startIdx < 0) return null;
  return twrPeriodReturnPct(series.slice(startIdx));
}

export function ytdReturn(series: ValuePoint[]): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1];
  const yearStart = `${last.date.slice(0, 4)}-01-01`;
  const startIdx = series.findIndex((p) => p.date >= yearStart);
  if (startIdx < 0) return null;
  return twrPeriodReturnPct(series.slice(startIdx));
}

function computeWinRate(txs: NormalizedCongressTx[]): number | null {
  const sells = txs.filter((t) => t.side === 'sell');
  if (!sells.length) return null;
  let wins = 0;
  const costBasis = new Map<string, { qty: number; avg: number }>();
  for (const t of txs) {
    if (t.side === 'buy') {
      const c = costBasis.get(t.ticker) ?? { qty: 0, avg: 0 };
      const totalCost = c.avg * c.qty + t.amountUsd;
      c.qty += t.qty;
      c.avg = c.qty > 0 ? totalCost / c.qty : 0;
      costBasis.set(t.ticker, c);
    } else {
      const c = costBasis.get(t.ticker);
      if (!c || c.qty <= 0) continue;
      const proceeds = t.amountUsd;
      const cost = c.avg * Math.min(c.qty, t.qty);
      if (proceeds > cost) wins++;
      const sold = Math.min(c.qty, t.qty);
      c.qty -= sold;
      if (c.qty <= 0) costBasis.delete(t.ticker);
    }
  }
  return Math.round((wins / sells.length) * 1000) / 10;
}

export function computeAvgDelay(trades: CongressTradeInput[]): number | null {
  const delays: number[] = [];
  for (const t of trades) {
    const tx = String(t.transaction_date ?? '').slice(0, 10);
    const filed = String(t.filed_at_date ?? '').slice(0, 10);
    if (!tx || !filed) continue;
    const a = Date.parse(tx);
    const b = Date.parse(filed);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    delays.push(Math.max(0, Math.round((b - a) / 86400000)));
  }
  if (!delays.length) return null;
  return Math.round(delays.reduce((s, d) => s + d, 0) / delays.length);
}

const TRADING_DAYS = 252;
const RF = 0.04;

function mean(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1));
}

export function computeSeriesRisk(series: ValuePoint[]) {
  if (series.length < 2) {
    return {
      volatility_pct: null,
      sharpe: null,
      sortino: null,
      max_drawdown_pct: null,
      period_days: 0,
    };
  }
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
  const returns: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1].value;
    const curr = sorted[i].value;
    if (prev > 0) returns.push((curr - prev) / prev);
  }
  const rfDaily = RF / TRADING_DAYS;
  const excess = returns.map((r) => r - rfDaily);
  const sd = stdDev(excess);
  const sharpe =
    returns.length >= 2 && sd > 0
      ? Math.round(((mean(excess) / sd) * Math.sqrt(TRADING_DAYS)) * 100) / 100
      : null;
  const vol =
    returns.length >= 2
      ? Math.round(stdDev(returns) * Math.sqrt(TRADING_DAYS) * 10000) / 100
      : null;
  const downside = excess.filter((r) => r < 0);
  const downsideStd =
    downside.length >= 2
      ? Math.sqrt(downside.reduce((s, r) => s + r * r, 0) / downside.length)
      : 0;
  const sortino =
    returns.length >= 2 && downsideStd > 0
      ? Math.round(((mean(excess) / downsideStd) * Math.sqrt(TRADING_DAYS)) * 100) / 100
      : null;

  let peak = sorted[0].value;
  let maxDd = 0;
  for (const p of sorted) {
    if (p.value > peak) peak = p.value;
    if (peak > 0) maxDd = Math.max(maxDd, (peak - p.value) / peak);
  }

  const periodDays = Math.max(
    0,
    Math.round(
      (Date.parse(sorted[sorted.length - 1].date) - Date.parse(sorted[0].date)) / 86400000
    )
  );

  return {
    volatility_pct: vol,
    sharpe,
    sortino,
    max_drawdown_pct: Math.round(maxDd * 10000) / 100,
    period_days: periodDays,
  };
}

export function computeConcentration(holdings: PortfolioHoldingMetric[]) {
  if (!holdings.length) return { hhi: 0, top3_pct: 0, unique_tickers: 0 };
  const hhi = holdings.reduce((s, h) => {
    const w = h.allocation_pct / 100;
    return s + w * w;
  }, 0);
  const top3 = holdings.slice(0, 3).reduce((s, h) => s + h.allocation_pct, 0);
  return {
    hhi: Math.round(hhi * 1000) / 1000,
    top3_pct: Math.round(top3 * 10) / 10,
    unique_tickers: holdings.length,
  };
}

export function computeProfileScore(input: {
  totalReturnPct: number;
  winRate: number | null;
  sharpe: number | null;
  hhi: number;
  tradeCount: number;
}) {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const ret = clamp(100 / (1 + Math.exp(-1.2 * (input.totalReturnPct / 30 - 0.5))));
  const win = input.winRate != null ? clamp(input.winRate) : 50;
  const sh = input.sharpe != null ? clamp(50 + input.sharpe * 12) : 50;
  const div = clamp((1 - input.hhi) * 100);
  const act = clamp(Math.min(100, (input.tradeCount / 20) * 100));
  const total = clamp(ret * 0.3 + win * 0.25 + sh * 0.2 + div * 0.15 + act * 0.1);
  return {
    total,
    components: { return: ret, win_rate: win, sharpe: sh, diversification: div, activity: act },
  };
}

/**
 * A sale proves the stock was held. When the reports start with a sale (bought before the data begins
 * — common for members who mostly disclose sales), the replay had nothing to sell from and dropped it,
 * so the whole portfolio came out empty. Add an inferred opening buy of the missing quantity on the
 * data's first day, at that day's price (or the sale price), so the holding counts from the start of the
 * data until it's sold. Estimated — never a reliable cost basis.
 */
export function withInferredOpenings(
  txs: NormalizedCongressTx[],
  pricesByTicker: Map<string, Map<string, number>>,
): NormalizedCongressTx[] {
  if (!txs.length) return txs;
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const start = sorted[0].date.slice(0, 10);
  const held = new Map<string, number>();
  const deficit = new Map<string, { qty: number; salePx: number }>();
  for (const t of sorted) {
    const cur = held.get(t.ticker) ?? 0;
    if (t.side === 'buy') {
      held.set(t.ticker, cur + t.qty);
    } else {
      const missing = t.qty - cur;
      if (missing > 1e-8) {
        const d = deficit.get(t.ticker) ?? { qty: 0, salePx: t.price };
        d.qty += missing;
        deficit.set(t.ticker, d);
      }
      held.set(t.ticker, Math.max(0, cur - t.qty));
    }
  }
  if (!deficit.size) return txs;
  const openings: NormalizedCongressTx[] = [];
  for (const [ticker, d] of deficit) {
    const px = priceOnOrBefore(pricesByTicker.get(ticker) ?? new Map(), start) || d.salePx;
    if (!(px > 0)) continue;
    openings.push({
      date: start,
      ticker,
      side: 'buy',
      amountUsd: d.qty * px,
      price: px,
      qty: d.qty,
      qtyEstimated: true,
      priceDisclosed: false,
    });
  }
  // Openings first on the start day, so a same-day sale finds them
  return [...openings, ...sorted];
}

export function buildCongressPortfolioMetrics(
  rawTxs: NormalizedCongressTx[],
  pricesByTicker: Map<string, Map<string, number>>,
  rawTrades: CongressTradeInput[] = []
): CongressPortfolioMetrics {
  const txs = withInferredOpenings(rawTxs, pricesByTicker);
  // סדרה יומית מלאה ל־TWR / סיכון; לגרף — דילול כנה (שבועי + ימי מסחר)
  const fullSeries = buildDailySeries(txs, pricesByTicker);
  const series = sparsifyValueSeries(fullSeries, 7);
  const chartReliable = isChartSeriesReliable(series, txs.length);
  const positions = replayPositions(txs);

  const holdings: PortfolioHoldingMetric[] = [];
  let totalValue = 0;
  let totalCost = 0;

  for (const [ticker, p] of positions) {
    if (p.qty <= 0) continue;
    const priceMap = pricesByTicker.get(ticker);
    const lastDate = priceMap
      ? Array.from(priceMap.keys()).sort().pop()
      : undefined;
    const currentPrice =
      (lastDate && priceMap?.get(lastDate)) ||
      priceOnOrBefore(priceMap ?? new Map(), new Date().toISOString().slice(0, 10)) ||
      0;
    if (currentPrice <= 0) continue;
    const marketValue = p.qty * currentPrice;
    totalValue += marketValue;
    totalCost += p.cost;

    const basisReliable = p.basisReliable === true;
    let entryPrice: number | null = null;
    let returnPct: number | null = null;

    if (basisReliable && p.qty > 0 && p.cost > 0) {
      // Form 4 / מניות מדווחות — מחיר מדווח עדיף על Yahoo-at-date
      entryPrice = p.cost / p.qty;
      returnPct = Math.round(((marketValue - p.cost) / p.cost) * 10000) / 100;
    } else if (p.first_added_date) {
      // STOCK Act / טווח $ — מחיר כניסה = מחיר שוק בתאריך הקנייה הראשון
      // בלי return_pct: עליית מחיר מניה ≠ תשואת פוזיציה כש־qty מוערך מטווח
      const atEntry = priceOnOrBefore(priceMap ?? new Map(), p.first_added_date);
      if (atEntry != null && atEntry > 0) {
        entryPrice = atEntry;
        returnPct = null;
      }
    }

    holdings.push({
      ticker,
      qty: p.qty,
      cost_usd: p.cost,
      current_price: currentPrice,
      market_value: marketValue,
      allocation_pct: 0,
      return_pct: returnPct ?? 0,
      first_added_date: p.first_added_date,
      basis_reliable: basisReliable,
      qty_disclosed: p.qtyDisclosed === true,
      entry_price: entryPrice != null ? Math.round(entryPrice * 10000) / 10000 : null,
    });
  }

  holdings.sort((a, b) => b.market_value - a.market_value);
  for (const h of holdings) {
    h.allocation_pct =
      totalValue > 0 ? Math.round((h.market_value / totalValue) * 1000) / 10 : 0;
  }

  const totalReturnUsd = totalValue - totalCost;
  // cost-basis על mid-range — עדיין הערכה; מסתירים אם מופרך (>250%)
  const rawTotalReturnPct = totalCost > 0 ? (totalReturnUsd / totalCost) * 100 : 0;
  const totalReturnPct = sanitizePeriodReturnPct(rawTotalReturnPct) ?? 0;

  // ALL = TWR על סדרה מלאה (לא first→last — שסופר הון חדש כתשואה → אלפי %)
  const allReturn = twrPeriodReturnPct(fullSeries);

  const winRate = computeWinRate(txs);
  const risk = computeSeriesRisk(fullSeries);
  const concentration = computeConcentration(holdings);
  const score = computeProfileScore({
    totalReturnPct,
    winRate,
    sharpe: risk.sharpe,
    hhi: concentration.hhi,
    tradeCount: txs.length,
  });

  return {
    portfolio_value: Math.round(totalValue * 100) / 100,
    total_cost: Math.round(totalCost * 100) / 100,
    total_return_usd: Math.round(totalReturnUsd * 100) / 100,
    total_return_pct: totalReturnPct,
    series,
    chart_reliable: chartReliable,
    holdings,
    period_returns: {
      '1D': periodReturn(fullSeries, 1),
      '1W': periodReturn(fullSeries, 7),
      '1M': periodReturn(fullSeries, 30),
      '3M': periodReturn(fullSeries, 90),
      YTD: ytdReturn(fullSeries),
      '1Y': periodReturn(fullSeries, 365),
      '5Y': periodReturn(fullSeries, 365 * 5),
      ALL: allReturn,
    },
    win_rate: winRate,
    avg_delay_days: computeAvgDelay(rawTrades),
    trade_count: txs.length,
    risk,
    concentration,
    score,
  };
}

export function mapInsiderTradeToCongressInput(t: {
  ticker?: string;
  transaction_type?: string;
  transaction_code?: string;
  shares?: number | string;
  price?: number | string;
  value?: number | string;
  amount?: number | string;
  transaction_date?: string;
  filed_at?: string;
  filing_date?: string;
}): CongressTradeInput {
  const code = String(t.transaction_type ?? t.transaction_code ?? 'P').toUpperCase();
  const shares = Math.abs(Number(t.shares ?? t.amount) || 0);
  const price = Number(t.price) || 0;
  const valueUsd = Number(t.value) || (shares > 0 && price > 0 ? shares * price : 0);
  const amountLabel =
    valueUsd >= 100
      ? `$${Math.round(valueUsd).toLocaleString('en-US')}`
      : shares > 0 && price > 0
        ? `$${Math.round(shares * price).toLocaleString('en-US')}`
        : shares > 0
          ? `${Math.round(shares)} shares`
          : undefined;

  // Form 4: P/A/M add, S/F/G/D subtract. לא ממפים F/G לקנייה.
  const isSell =
    code === 'S' ||
    code === 'F' ||
    code === 'G' ||
    code === 'D' ||
    code.includes('SELL');

  return {
    ticker: t.ticker,
    txn_type: isSell ? 'sell' : 'buy',
    amounts: amountLabel,
    transaction_date: String(
      t.transaction_date ?? t.filed_at ?? t.filing_date ?? ''
    ).slice(0, 10),
    filed_at_date: String(t.filed_at ?? t.filing_date ?? t.transaction_date ?? '').slice(
      0,
      10
    ),
    // Form 4 / insider — מניות מדווחות; מחיר ממוצע אמין רק עם מחיר מדווח
    shares: shares > 0 ? shares : null,
    disclosed_price: price > 0 ? price : null,
    shares_disclosed: shares > 0,
  };
}

export async function metricsFromCongressTrades(
  trades: CongressTradeInput[],
  opts: {
    maxTickers?: number;
    /** מחירים מוכנים (materialize batch) — מדלג על Yahoo לטיקרים שכבר קיימים */
    pricesByTicker?: Map<string, Map<string, number>>;
  } = {}
): Promise<CongressPortfolioMetrics | null> {
  const tickers = Array.from(
    new Set(
      trades
        .map((t) => String(t.ticker ?? t.symbol ?? '').toUpperCase().trim())
        .filter((t) => t && t.length <= 5 && t !== '—')
    )
  ).slice(0, opts.maxTickers ?? 25);

  if (!tickers.length) return null;

  // שליפה מקבילית — Yahoo לעיתים נחסם מ-Edge; לא חוסמים את כל החישוב
  // אם הועבר pricesByTicker (materialize) — משלימים רק טיקרים חסרים
  const pricesByTicker = new Map<string, Map<string, number>>(
    opts.pricesByTicker ?? []
  );
  const missing = tickers.filter((sym) => {
    const m = pricesByTicker.get(sym);
    return !m || m.size === 0;
  });
  if (missing.length) {
    const settled = await Promise.all(
      missing.map(async (sym) => {
        const map = await fetchYahooDaily(sym, '5y');
        return [sym, map] as const;
      })
    );
    for (const [sym, map] of settled) pricesByTicker.set(sym, map);
  }

  const normalized = normalizeCongressTrades(trades, pricesByTicker);
  if (!normalized.length) return null;

  let metrics = buildCongressPortfolioMetrics(normalized, pricesByTicker, trades);

  // אם אין סדרת מחירים (Yahoo ריק) — בונים גרף משוער מ-notional של העסקאות.
  // גם טווחי STOCK Act מקבלים סדרת שחזור (אלגוריתם) — לא 1:1 MTM; basis_reliable=false לאחזקות.
  if (!metrics.series || metrics.series.length < 2) {
    const notional = buildNotionalSeries(normalized);
    if (notional.length >= 2) {
      const lastVal = notional[notional.length - 1].value;
      const firstVal = notional[0].value;
      const allRet =
        firstVal > 0 ? ((lastVal - firstVal) / firstVal) * 100 : metrics.total_return_pct;
      metrics = {
        ...metrics,
        portfolio_value: Math.round(lastVal * 100) / 100,
        series: notional,
        period_returns: {
          ...metrics.period_returns,
          '1W': periodReturn(notional, 7),
          '1M': periodReturn(notional, 30),
          '3M': periodReturn(notional, 90),
          YTD: ytdReturn(notional),
          '1Y': periodReturn(notional, 365),
          '5Y': periodReturn(notional, 365 * 5),
          ALL: Math.round(allRet * 100) / 100,
        },
      };
      if (!metrics.holdings.length) {
        const byTicker = new Map<string, number>();
        for (const t of normalized) {
          const cur = byTicker.get(t.ticker) ?? 0;
          byTicker.set(
            t.ticker,
            t.side === 'buy' ? cur + t.amountUsd : Math.max(0, cur - t.amountUsd)
          );
        }
        const total = Array.from(byTicker.values()).reduce((s, v) => s + v, 0);
        metrics.holdings = Array.from(byTicker.entries())
          .filter(([, v]) => v > 0)
          .sort((a, b) => b[1] - a[1])
          .map(([ticker, market_value]) => {
            const firstBuy = normalized.find(
              (t) => t.ticker === ticker && t.side === 'buy'
            );
            const firstAdded = firstBuy?.date.slice(0, 10) ?? null;
            const priceMap = pricesByTicker.get(ticker);
            const entryAt =
              firstAdded && priceMap
                ? priceOnOrBefore(priceMap, firstAdded)
                : null;
            const lastDate = priceMap
              ? Array.from(priceMap.keys()).sort().pop()
              : undefined;
            const current =
              (lastDate && priceMap?.get(lastDate)) ||
              (entryAt != null && entryAt > 0 ? entryAt : 0);
            const entry_price =
              entryAt != null && entryAt > 0
                ? Math.round(entryAt * 10000) / 10000
                : null;
            const return_pct =
              entry_price != null && current > 0
                ? Math.round(((current - entry_price) / entry_price) * 10000) / 100
                : 0;
            return {
              ticker,
              qty: market_value,
              cost_usd: market_value,
              current_price: current > 0 ? current : 1,
              market_value,
              allocation_pct:
                total > 0 ? Math.round((market_value / total) * 1000) / 10 : 0,
              return_pct,
              first_added_date: firstAdded,
              basis_reliable: false,
              qty_disclosed: false,
              entry_price,
            };
          });
      }
    }
  }

  return metrics;
}
