import {
  readDailyClosesFromDisk,
  writeDailyClosesToDisk,
} from '../../../lib/dailyClosesDiskCache';
import { getHistoricalPrices } from '../../../services/portfolios/portfolioPriceFeed';
import { supabase } from '../../../services/supabase';
import type { CongressBasketPricePoint } from './investorHoldings';

export const MAX_BASKET_TICKERS = 40;
const CHUNK = 4;
/** Shared server cache (market_daily_prices) is trusted for a day — the server refreshes it every 6h */
const DB_FRESH_MS = 24 * 60 * 60 * 1000;

/**
 * Daily closes for a whole basket in one query from the shared cache — no edge-function call per ticker.
 * Returns only tickers whose row is fresh and covers the range; the rest are fetched as before.
 */
async function readDailyClosesFromDb(
  symbols: string[],
  range: '1y' | '5y'
): Promise<Record<string, CongressBasketPricePoint[]>> {
  const out: Record<string, CongressBasketPricePoint[]> = {};
  if (!symbols.length) return out;
  try {
    const { data, error } = await supabase
      .from('market_daily_prices')
      .select('ticker, series, fetched_at')
      .in('ticker', symbols);
    if (error || !data) return out;
    const needFrom = Date.now() - (range === '5y' ? 4.8 : 0.95) * 365 * 86_400_000;
    for (const row of data as { ticker: string; series: Record<string, number> | null; fetched_at: string | null }[]) {
      const fetched = Date.parse(String(row.fetched_at ?? ''));
      if (!row.series || !Number.isFinite(fetched) || Date.now() - fetched > DB_FRESH_MS) continue;
      const points = Object.entries(row.series)
        .map(([date, close]) => ({ date: date.slice(0, 10), close: Number(close), open: null }))
        .filter((p) => Number.isFinite(p.close) && p.close > 0)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      if (points.length < 2 || Date.parse(points[0].date) > needFrom) continue;
      const cut = range === '1y' ? new Date(Date.now() - 366 * 86_400_000).toISOString().slice(0, 10) : '';
      out[String(row.ticker).toUpperCase()] = cut ? points.filter((p) => p.date >= cut) : points;
    }
  } catch {
    /* fall back to market-chart */
  }
  return out;
}

/**
 * מחירי close יומיים — Yahoo `getHistoricalPrices` (chart v8).
 * אין ב-repo נתיב UW `/stock/{ticker}/historical-prices`; candles של UW הם intraday.
 * לא midpoint של STOCK Act. בלי פיצול מומצא — ה-helper מחזיר raw close.
 * Yahoo `max` יורד ל-1mo/3mo — רק 1y/5y + interval=1d.
 */
export async function fetchDailyClosesForTickers(
  tickers: string[],
  range: '1y' | '5y' = '5y'
): Promise<Record<string, CongressBasketPricePoint[]>> {
  const unique = Array.from(
    new Set(
      tickers
        .map((t) => t.toUpperCase().trim())
        .filter((t) => t.length > 0 && t.length <= 8)
    )
  ).slice(0, MAX_BASKET_TICKERS);

  const out: Record<string, CongressBasketPricePoint[]> = {};
  const needFetch: string[] = [];
  await Promise.all(
    unique.map(async (sym) => {
      const cached = await readDailyClosesFromDisk(sym, range);
      if (cached) {
        out[sym] = cached;
      } else {
        needFetch.push(sym);
      }
    })
  );

  // One query for everything not on disk — only what the shared cache lacks goes to market-chart
  const fromDb = await readDailyClosesFromDb(needFetch, range);
  for (const [sym, points] of Object.entries(fromDb)) {
    out[sym] = points;
    void writeDailyClosesToDisk(sym, range, points);
  }
  const stillMissing = needFetch.filter((sym) => !fromDb[sym]);

  for (let i = 0; i < stillMissing.length; i += CHUNK) {
    const chunk = stillMissing.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map(async (sym) => {
        const points = await getHistoricalPrices(sym, range, { interval: '1d' });
        const mapped = points.map((p) => ({
          date: p.date.slice(0, 10),
          close: p.close,
          open: p.open != null && p.open > 0 ? p.open : null,
        }));
        out[sym] = mapped;
        void writeDailyClosesToDisk(sym, range, mapped);
      })
    );
  }
  return out;
}

/** סל Quiver הנוכחי — 5y יומי כדי ש-1M/1Y/5Y ייחתכו מאותה סדרה צפופה. */
export async function fetchCongressBasketDailyCloses(
  tickers: string[]
): Promise<Record<string, CongressBasketPricePoint[]>> {
  return fetchDailyClosesForTickers(tickers, '5y');
}

/** טיקרי Form 4 — 5y כדי לכסות היסטוריית דיווחים. */
export async function fetchForm4DailyCloses(
  tickers: string[]
): Promise<Record<string, CongressBasketPricePoint[]>> {
  return fetchDailyClosesForTickers(tickers, '5y');
}

/**
 * ברים תוך-יומיים לפי טווח הגרף — כמה שיותר סנאפשוטים בלי להעמיס:
 * 1D = 5 דקות של היום, 1W = 15 דקות של 5 ימים, 1M = שעה של חודש.
 * שאר הטווחים — רק היום ב-5 דקות (הזנב החי); ההיסטוריה שלהם יומית ממילא.
 * נשלף רק לטווח שנבחר (react-query לפי המפתח) — בחירת 1W/1M היא שמוסיפה את הקריאות שלה.
 */
export type IntradaySpec = { range: '1d' | '5d' | '1mo'; interval: '2m' | '5m' | '15m' | '30m' | '1h' };
export function intradaySpecForPeriod(period: string): IntradaySpec {
  // יותר סנאפשוטים בשבועי/חודשי (חלוקה אחידה וחלקה יותר): 1W ≈ 975 (2 דק׳), 1M ≈ 570 (15 דק׳)
  if (period === '1W') return { range: '5d', interval: '2m' };
  if (period === '1M') return { range: '1mo', interval: '15m' };
  return { range: '1d', interval: '5m' };
}

export async function fetchIntradayCloses(
  tickers: string[],
  spec: IntradaySpec
): Promise<Record<string, { date: string; close: number }[]>> {
  const unique = Array.from(
    new Set(
      tickers
        .map((t) => t.toUpperCase().trim())
        .filter((t) => t.length > 0 && t.length <= 8)
    )
  ).slice(0, MAX_BASKET_TICKERS);
  const out: Record<string, { date: string; close: number }[]> = {};
  for (let i = 0; i < unique.length; i += CHUNK) {
    const chunk = unique.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map(async (sym) => {
        const points = await getHistoricalPrices(sym, spec.range, { interval: spec.interval });
        out[sym] = points
          .filter((p) => p.close > 0 && /T\d{2}:/.test(p.date))
          .map((p) => ({ date: p.date, close: p.close }));
      })
    );
  }
  return out;
}

/** ברי שעה של היום — סנאפשוט לסשן, לא סגירה יומית אחת. */
export async function fetchSessionHourlyCloses(
  tickers: string[]
): Promise<Record<string, { date: string; close: number }[]>> {
  const unique = Array.from(
    new Set(
      tickers
        .map((t) => t.toUpperCase().trim())
        .filter((t) => t.length > 0 && t.length <= 8)
    )
  ).slice(0, MAX_BASKET_TICKERS);
  const out: Record<string, { date: string; close: number }[]> = {};
  for (let i = 0; i < unique.length; i += CHUNK) {
    const chunk = unique.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map(async (sym) => {
        // 5 דקות — ~78 סנאפשוטים בסשן (שעתי נתן ~7 נקודות בלבד ב-1D)
        const points = await getHistoricalPrices(sym, '1d', { interval: '5m' });
        out[sym] = points
          .filter((p) => p.close > 0 && /T\d{2}:/.test(p.date))
          .map((p) => ({ date: p.date, close: p.close }));
      })
    );
  }
  return out;
}

/** 13F — 5y כדי לסמן לשוק בין רבעונים כמו אצל קתי ווד. */
export async function fetch13FDailyCloses(
  tickers: string[]
): Promise<Record<string, CongressBasketPricePoint[]>> {
  return fetchDailyClosesForTickers(tickers, '5y');
}
