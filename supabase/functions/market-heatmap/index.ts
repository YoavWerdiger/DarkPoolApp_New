// מפת חום חיה: תמונת מצב של 500 המניות הגדולות בארה״ב מה-screener של UW (בזמן אמת).
// נשמרת ב-market_heatmap_snapshot ומתרעננת לכל היותר פעם בדקה — ורק כשמישהו צופה (אין cron).
import { createClient } from 'npm:@supabase/supabase-js@2.94.1'
import { uwHeaders } from '../_shared/unusualWhales.ts'

const MAX_AGE_MS = 55_000
const TOP_N = 500
/** second share class of a company already on the map (one company, one tile) */
const DUAL_CLASS = new Set(['GOOG', 'BRK.A', 'FOX', 'NWS', 'UHAL.B', 'LEN.B', 'HEI.A', 'BF.A', 'ZG', 'LBRDA', 'BIO.B'])

type Row = { t: string; n: string; s: string; m: number; p: number; c: number }

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : null
}

async function fetchFromUw(): Promise<{ rows: Row[]; quoteTime: number | null }> {
  const key = Deno.env.get('UNUSUAL_WHALES_API_KEY') ?? ''
  const url = 'https://api.unusualwhales.com/api/screener/stocks?order=marketcap&order_direction=desc&limit=700'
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
  const universe = 'us_top500'
  // the app sends the asOf it already has — an unchanged map (nights, weekends) answers in a few bytes
  let since: number | null = null
  try { since = Number((await req.json())?.since) || null } catch { /* no body */ }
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
      const { rows, quoteTime } = await fetchFromUw()
      if (rows.length < 50) throw new Error(`only ${rows.length} rows`)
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
