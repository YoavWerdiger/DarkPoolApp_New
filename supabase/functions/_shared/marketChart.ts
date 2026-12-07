/**
 * היסטוריית מחירים מ-Unusual Whales (`/api/stock/{ticker}/ohlc/{candle}`) בפורמט התשובה של Yahoo v8 chart —
 * כדי שקוד הפענוח הקיים (שנכתב ל-Yahoo) ימשיך לעבוד בלי שינוי. EODHD בוטל (12.2026).
 *
 * fetchChartYahooShape(symbol, range, interval) → Response עם { chart: { result: [ { meta, timestamp, indicators } ] } }
 * fetchYahooCompatible(url) — מקבל URL בסגנון query1.finance.yahoo.com/v8/finance/chart/SYM?range=..&interval=..
 *
 * Secret: UNUSUAL_WHALES_API_KEY.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { uwHeaders } from './unusualWhales.ts';

const UW = 'https://api.unusualwhales.com/api/stock';

const DAY = 86_400_000;

function rangeStart(range: string, now: number): number | null {
  const m: Record<string, number> = {
    '1d': 1, '5d': 7, '1mo': 31, '3mo': 92, '6mo': 183, '1y': 366, '2y': 731, '5y': 1827, '10y': 3653,
  };
  if (range === 'max') return null;
  if (range === 'ytd') return Date.UTC(new Date(now).getUTCFullYear(), 0, 1);
  return now - (m[range] ?? 31) * DAY;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Bar = { t: number; o: number | null; h: number | null; l: number | null; c: number | null; v: number | null };

/** UW quota / rate headers from the last call — passed through so usage can be read from any response */
let lastUwQuota: Record<string, string> = {};

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** UW ticker — BRK.B → BRK.B (as listed); indices / FX / crypto aren't covered by UW */
function toUwTicker(symbol: string): string | null {
  const s = symbol.trim().toUpperCase();
  if (s.startsWith('^') || s.endsWith('=X') || /-USD$/.test(s)) return null;
  if (/\.[A-Z]{2,4}$/.test(s) && !/\.(A|B)$/.test(s)) return null; // foreign exchange suffix (TEVA.TA)
  return s;
}

async function uwCandles(ticker: string, candle: string, limit: number, timeframe?: string, endDate?: string, timeoutMs = 9000): Promise<Bar[]> {
  const key = (Deno.env.get('UNUSUAL_WHALES_API_KEY') ?? '').trim();
  if (!key) throw new Error('UNUSUAL_WHALES_API_KEY missing');
  const tf = (timeframe ? `&timeframe=${encodeURIComponent(timeframe)}` : '') + (endDate ? `&end_date=${endDate}` : '');
  const url = `${UW}/${encodeURIComponent(ticker)}/ohlc/${candle}?limit=${Math.min(2500, Math.max(1, limit))}${tf}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: uwHeaders(key), signal: ctrl.signal });
    const quota: Record<string, string> = {};
    r.headers.forEach((v, k) => {
      if (/^x-(uw|ratelimit|rate-limit|request)/i.test(k) || /limit|remaining|req-count/i.test(k)) quota[k] = v;
    });
    if (Object.keys(quota).length) lastUwQuota = quota;
    if (!r.ok) throw new Error(`UW ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const json = await r.json();
    const rows: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];
    const intraday = candle !== '1d';
    const bars: Bar[] = [];
    for (const row of rows) {
      // Regular session only — UW also returns pre / post-market candles (daily too: a daily «close»
      // from the pre-market row sat near the open)
      if (row?.market_time && row.market_time !== 'r') continue;
      const when = row?.start_time ?? row?.date ?? row?.timestamp ?? row?.time;
      let t: number;
      if (typeof when === 'number') t = when > 1e12 ? Math.floor(when / 1000) : when;
      else if (typeof when === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(when)) t = Math.floor(Date.parse(`${when}T14:30:00Z`) / 1000);
      else t = Math.floor(Date.parse(String(when)) / 1000);
      if (!Number.isFinite(t)) continue;
      // Daily candles: pin to 14:30 UTC (≈ the open) so the date stays right in Israel and ET
      if (!intraday) t = Math.floor(Date.parse(`${new Date(t * 1000).toISOString().slice(0, 10)}T14:30:00Z`) / 1000);
      const c = num(row?.close);
      if (c == null || c <= 0) continue;
      bars.push({ t, o: num(row?.open), h: num(row?.high), l: num(row?.low), c, v: num(row?.volume ?? row?.total_volume) });
    }
    bars.sort((x, y) => x.t - y.t);
    // de-dup same timestamp (UW can repeat the live candle)
    return bars.filter((b, k) => k === 0 || b.t !== bars[k - 1].t);
  } finally {
    clearTimeout(timer);
  }
}

// Daily closes are shared with the server materializer through market_daily_prices (date → close)
const DAILY_CACHE_MS = 6 * 3_600_000;
function db() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

async function dailyBars(ticker: string): Promise<Bar[]> {
  const client = db();
  if (client) {
    const { data } = await client.from('market_daily_prices').select('series, fetched_at').eq('ticker', ticker).maybeSingle();
    const fetched = Date.parse(String(data?.fetched_at ?? ''));
    if (data?.series && Number.isFinite(fetched) && Date.now() - fetched < DAILY_CACHE_MS) {
      const cached = Object.entries(data.series as Record<string, number>)
        .map(([d, c]) => ({ t: Math.floor(Date.parse(`${d}T14:30:00Z`) / 1000), o: null, h: null, l: null, c: Number(c), v: null }))
        .filter((b) => Number.isFinite(b.t) && Number.isFinite(b.c) && b.c > 0)
        .sort((x, y) => x.t - y.t);
      // the cache must reach back ~5 years (a 1-year row would cut every long chart short)
      const coversFiveYears = cached.length > 1 && cached[0].t * 1000 < Date.now() - 4.8 * 365 * DAY;
      if (coversFiveYears) return cached;
    }
  }
  // UW returns pre / regular / post rows per day (≈3 per session) and caps a page at 2,500 rows —
  // page back by end_date until ~5 years are covered
  let bars = await uwCandles(ticker, '1d', 2500, '5Y');
  const fiveYearsAgo = Date.now() - 5 * 365 * DAY;
  for (let page = 0; page < 3 && bars.length && bars[0].t * 1000 > fiveYearsAgo; page++) {
    const before = new Date((bars[0].t - 86_400) * 1000).toISOString().slice(0, 10);
    const older = await uwCandles(ticker, '1d', 2500, '5Y', before).catch(() => [] as Bar[]);
    const fresh = older.filter((b) => b.t < bars[0].t);
    if (!fresh.length) break;
    bars = [...fresh, ...bars];
  }
  if (client && bars.length > 1) {
    const series: Record<string, number> = {};
    for (const b of bars) series[new Date(b.t * 1000).toISOString().slice(0, 10)] = b.c as number;
    await client
      .from('market_daily_prices')
      .upsert({ ticker, series, price_range: '5y', fetched_at: new Date().toISOString() }, { onConflict: 'ticker' });
  }
  return bars;
}

export async function fetchChartYahooShape(symbol: string, range = '1mo', interval = '1d'): Promise<Response> {
  const ticker = toUwTicker(symbol);
  if (!ticker) return new Response(JSON.stringify({ error: 'symbol not supported' }), { status: 404 });
  const now = Date.now();
  const intraday = /^(1m|2m|5m|15m|30m|60m|90m|1h)$/.test(interval);
  let bars: Bar[] = [];
  let chartPreviousClose: number | null = null;
  let daily: Bar[] = [];

  try {
    const start = rangeStart(range, now);
    if (intraday) {
      let candle = interval === '1m' || interval === '2m' ? '1m' : interval === '60m' || interval === '90m' || interval === '1h' ? '1h' : interval;
      // A page holds 2,500 candles incl. extended hours: 1m covers only ~2.5 days — a week would fall back to
      // one point a day for its first days. 5m covers the whole week (~390 regular-session points).
      if (candle === '1m' && range !== '1d') candle = '5m';
      // regular session ≈ 390 1m / 78 5m / 26 15m / 13 30m / 7 1h candles a day — plus the extended hours UW returns
      const perDay: Record<string, number> = { '1m': 960, '5m': 192, '15m': 64, '30m': 32, '1h': 16 };
      const days = range === '1d' ? 1 : range === '5d' ? 5 : 23;
      const [all, d] = await Promise.all([uwCandles(ticker, candle, (perDay[candle] ?? 192) * days), dailyBars(ticker).catch(() => [])]);
      daily = d;
      if (range === '1d' && all.length) {
        // the last session only
        const lastDay = new Date(all[all.length - 1].t * 1000).toISOString().slice(0, 10);
        bars = all.filter((b) => new Date(b.t * 1000).toISOString().slice(0, 10) === lastDay);
      } else {
        const startSec = Math.floor((start ?? now - 7 * DAY) / 1000);
        bars = all.filter((b) => b.t >= startSec);
      }
      const firstDay = bars.length ? new Date(bars[0].t * 1000).toISOString().slice(0, 10) : null;
      const prior = firstDay ? daily.filter((b) => new Date(b.t * 1000).toISOString().slice(0, 10) < firstDay) : [];
      chartPreviousClose = prior.length ? prior[prior.length - 1].c : null;
    } else {
      daily = await dailyBars(ticker);
      let all = daily;
      if (interval === '1wk' || interval === '1mo') {
        // weekly / monthly: last close of each bucket
        const key = (t: number) => {
          const d = new Date(t * 1000);
          if (interval === '1mo') return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
          const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
          return monday.toISOString().slice(0, 10);
        };
        const buckets = new Map<string, Bar>();
        for (const b of all) buckets.set(key(b.t), b);
        all = Array.from(buckets.values());
      }
      if (start != null) {
        const startSec = Math.floor(start / 1000);
        const before = all.filter((b) => b.t < startSec);
        chartPreviousClose = before.length ? before[before.length - 1].c : null;
        bars = all.filter((b) => b.t >= startSec);
      } else {
        bars = all;
      }
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 502 });
  }

  const last = bars[bars.length - 1];
  const lastDaily = daily[daily.length - 1];
  const prevDaily = daily[daily.length - 2];
  const meta = {
    currency: 'USD',
    symbol,
    regularMarketPrice: last?.c ?? lastDaily?.c ?? null,
    regularMarketTime: last?.t ?? null,
    previousClose: prevDaily?.c ?? null,
    chartPreviousClose: chartPreviousClose ?? bars[0]?.c ?? null,
    regularMarketOpen: lastDaily?.o ?? null,
    regularMarketDayHigh: lastDaily?.h ?? null,
    regularMarketDayLow: lastDaily?.l ?? null,
    regularMarketVolume: lastDaily?.v ?? null,
    fiftyTwoWeekHigh: null,
    fiftyTwoWeekLow: null,
    marketCap: null,
    dataSource: 'unusualwhales',
  };
  const body = {
    chart: {
      result: [
        {
          meta,
          timestamp: bars.map((b) => b.t),
          indicators: {
            quote: [{ open: bars.map((b) => b.o), high: bars.map((b) => b.h), low: bars.map((b) => b.l), close: bars.map((b) => b.c), volume: bars.map((b) => b.v) }],
            adjclose: [{ adjclose: bars.map((b) => b.c) }],
          },
        },
      ],
      error: null,
    },
  };
  const quotaHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(lastUwQuota)) quotaHeaders[`x-dp-${k}`] = v;
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', ...quotaHeaders } });
}

/** מקבל URL בסגנון Yahoo chart ומחזיר תשובה בפורמט Yahoo מ-Unusual Whales */
export function fetchYahooCompatible(url: string): Promise<Response> {
  const u = new URL(url);
  const symbol = decodeURIComponent(u.pathname.split('/').pop() ?? '');
  return fetchChartYahooShape(symbol, u.searchParams.get('range') ?? '1mo', u.searchParams.get('interval') ?? '1d');
}
