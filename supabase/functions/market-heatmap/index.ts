// מפת חום חיה: תמונת מצב של 500 המניות הגדולות בארה״ב מה-screener של UW (בזמן אמת).
// נשמרת ב-market_heatmap_snapshot ומתרעננת לכל היותר פעם בדקה — ורק כשמישהו צופה (אין cron).
import { createClient } from 'npm:@supabase/supabase-js@2.94.1'
import { uwHeaders } from '../_shared/unusualWhales.ts'

const MAX_AGE_MS = 55_000
const TOP_N = 500
/** second share class of a company already on the map (one company, one tile) */
const DUAL_CLASS = new Set(['GOOG', 'BRK.A', 'FOX', 'NWS', 'UHAL.B', 'LEN.B', 'HEI.A', 'BF.A', 'ZG', 'LBRDA', 'BIO.B'])

type Row = { t: string; n: string; s: string; m: number; p: number; c: number; i?: string; v?: string }

/** Nasdaq-100 members (reviewed each December — update this list then) */
const NDX = ('AAPL MSFT NVDA AMZN GOOGL META AVGO TSLA COST NFLX ASML AMD PLTR TMUS CSCO AZN LIN INTU PEP ISRG BKNG TXN QCOM ' +
  'AMGN ADBE AMAT SHOP HON GILD MU PANW ADP LRCX CMCSA KLAC APP INTC MELI ADI VRTX CRWD SBUX MSTR CEG DASH ORLY CTAS MAR ' +
  'PDD ABNB SNPS CDNS MDLZ FTNT REGN ADSK CSX PYPL WDAY MNST ROP AXON AEP NXPI CHTR PCAR FAST TRI IDXX ARM ZS PAYX KDP ' +
  'DDOG CPRT TEAM EA ROST BKR CCEP XEL EXC TTWO VRSK FANG CTSH GEHC KHC ODFL LULU CSGP DXCM ON BIIB CDW GFS TTD MCHP WBD MDB').split(' ')

/** stablecoins would be giant grey tiles that never move — left off the crypto map */
const STABLE = new Set(['usdt', 'usdc', 'dai', 'usde', 'fdusd', 'tusd', 'usdd', 'pyusd', 'usds', 'busd', 'usd1', 'rlusd', 'usdtb', 'bsc-usd', 'susde', 'usdf', 'usdg'])

async function fetchCrypto(): Promise<{ rows: Row[]; quoteTime: number | null }> {
  const res = await fetch(
    'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=120&page=1&price_change_percentage=24h',
    { headers: { Accept: 'application/json', 'User-Agent': 'DarkPool/1.0' } },
  )
  if (!res.ok) throw new Error(`coingecko HTTP ${res.status}`)
  const list: any[] = await res.json()
  const rows: Row[] = []
  let quoteTime: number | null = null
  for (const c of list) {
    const sym = String(c?.symbol ?? '').toLowerCase()
    if (!/^[a-z0-9]{2,10}$/.test(sym) || STABLE.has(sym) || /usd|eur/.test(sym) && Math.abs(Number(c?.price_change_percentage_24h ?? 0)) < 0.5) continue
    // wrapped / staked copies of a coin already on the map
    if (/^(w|st|we|cb|ws|jito|r)?(btc|eth|sol)$/.test(sym) && !['btc', 'eth', 'sol'].includes(sym)) continue
    const m = num(c?.market_cap)
    const p = num(c?.current_price)
    const ch = num(c?.price_change_percentage_24h)
    if (!m || !p || ch == null) continue
    const t = sym.toUpperCase()
    const at = Date.parse(c?.last_updated ?? '')
    if (Number.isFinite(at) && (!quoteTime || at > quoteTime)) quoteTime = at
    rows.push({ t, n: String(c?.name ?? t), s: 'Crypto', m, p, c: Math.round(ch * 100) / 100, i: c?.image, v: `CRYPTO:${t}USD` })
    if (rows.length >= 100) break
  }
  return { rows, quoteTime }
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : null
}

async function fetchFromUw(tickers?: string[]): Promise<{ rows: Row[]; quoteTime: number | null }> {
  const key = Deno.env.get('UNUSUAL_WHALES_API_KEY') ?? ''
  const url = tickers
    ? `https://api.unusualwhales.com/api/screener/stocks?ticker=${tickers.join(',')}&order=marketcap&order_direction=desc&limit=500`
    : 'https://api.unusualwhales.com/api/screener/stocks?order=marketcap&order_direction=desc&limit=700'
  const res = await fetch(url, { headers: uwHeaders(key) })
  if (!res.ok) throw new Error(`uw screener HTTP ${res.status}`)
  const j = await res.json()
  const raw: any[] = Array.isArray(j?.data) ? j.data : []
  let quoteTime: number | null = null
  const rows: Row[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    if (rows.length >= TOP_N) break
    if (r?.is_index) continue
    const issue = String(r?.issue_type ?? '').toLowerCase()
    if (issue && !issue.includes('common') && !issue.includes('adr')) continue
    const t = String(r?.ticker ?? '').toUpperCase()
    const m = num(r?.marketcap)
    const p = num(r?.close)
    const prev = num(r?.prev_close)
    if (!t || !m || !p || !prev || seen.has(t) || DUAL_CLASS.has(t)) continue
    // one company, one tile (GOOGL / GOOG)
    const name = String(r?.full_name ?? t)
    const nameKey = name.toLowerCase().replace(/\b(class [a-c]|inc\.?|corp\.?|common stock)\b/g, '').trim()
    if (seen.has(`n:${nameKey}`)) continue
    seen.add(t)
    seen.add(`n:${nameKey}`)
    const qt = num(r?.quote_time)
    if (qt && (!quoteTime || qt > quoteTime)) quoteTime = qt
    rows.push({ t, n: name, s: String(r?.sector ?? 'Other') || 'Other', m, p, c: Math.round((p / prev - 1) * 10000) / 100 })
  }
  return { rows, quoteTime }
}

Deno.serve(async (req) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Content-Type': 'application/json',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: any = {}
  try { body = await req.json() } catch { /* no body */ }
  const universe = ['us_top500', 'ndx', 'crypto'].includes(body?.universe) ? body.universe : 'us_top500'
  // the app sends the asOf it already has — an unchanged map (nights, weekends) answers in a few bytes
  const since: number | null = Number(body?.since) || null
  const reply = (data: any) =>
    new Response(JSON.stringify(since && data?.asOf === since ? { same: true, asOf: since } : data), { headers: cors })
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  try {
    const { data: snap } = await sb.from('market_heatmap_snapshot').select('data, fetched_at').eq('universe', universe).maybeSingle()
    const age = snap ? Date.now() - new Date(snap.fetched_at).getTime() : Infinity
    if (snap && age < MAX_AGE_MS) return reply(snap.data)

    // claim the refresh so parallel viewers don't all hit UW
    if (snap) {
      const { data: claimed } = await sb
        .from('market_heatmap_snapshot')
        .update({ fetched_at: new Date().toISOString() })
        .eq('universe', universe)
        .eq('fetched_at', snap.fetched_at)
        .select('universe')
      if (!claimed?.length) return reply(snap.data)
    }
    try {
      const { rows, quoteTime } =
        universe === 'crypto' ? await fetchCrypto() : await fetchFromUw(universe === 'ndx' ? NDX : undefined)
      if (rows.length < 40) throw new Error(`only ${rows.length} rows`)
      const payload = { asOf: quoteTime ?? Date.now(), rows }
      await sb.from('market_heatmap_snapshot').upsert({ universe, data: payload, fetched_at: new Date().toISOString() })
      return reply(payload)
    } catch (e) {
      console.error('[market-heatmap]', e)
      if (snap) return reply(snap.data)
      throw e
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors })
  }
})
