import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { isServiceCaller, serviceOnlyDenied } from '../_shared/serviceOnly.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.94.1'
import {
  addCalendarDays,
  purgeStaleEstimateRowsNearConfirmed,
} from '../_shared/earnings-utils.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface EarningsEntry {
  company_name: string;
  eps_actual?: string | number | null;
  eps_estimate?: string | number | null;
  quarter?: string | null;
  report_date: string;
  report_time?: string | null;
  revenue_actual?: string | number | null;
  revenue_estimate?: string | number | null;
  ticker: string;
  /** benzinga = השלמה בלבד: ממלא דוח שעוד אין לו תוצאה, לא דורס ערך קיים (מונע פוש כפול) */
  source?: 'parse' | 'finnhub' | 'benzinga' | 'uw';
}

function parseNumber(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return val;
  
  let str = val.toString().trim().toUpperCase();
  let multiplier = 1;
  
  if (str.endsWith('B')) {
    multiplier = 1_000_000_000;
    str = str.slice(0, -1);
  } else if (str.endsWith('M')) {
    multiplier = 1_000_000;
    str = str.slice(0, -1);
  } else if (str.endsWith('K')) {
    multiplier = 1_000;
    str = str.slice(0, -1);
  }
  
  str = str.replace(/[$,]/g, '');
  const num = parseFloat(str);
  
  if (isNaN(num)) return null;
  return num * multiplier;
}

function parseReportTime(reportTime: string | null | undefined): string | null {
  if (!reportTime) return null;
  
  const time = reportTime.toLowerCase();
  if (time.includes('before') || time.includes('pre-market')) {
    return 'BeforeMarket';
  }
  if (time.includes('after') || time.includes('post-market') || time.includes('after market close')) {
    return 'AfterMarket';
  }
  return null;
}

/**
 * חלונות דיווח לפי שעון ניו יורק:
 * - BMO: 05:00–10:30 ET — כל דקה (רוב הדיווחים 06:00–08:30, מאחרים עד אחרי הפתיחה)
 * - AMC: 16:00–21:00 ET — כל דקה (רוב הדיווחים 16:01–16:30, מאוחרים עד ~20:00)
 * - sweep: 10:30–16:00 ו-21:00–23:00 ET — כל 15 דק׳, כדי שדיווח שנפל מחוץ לחלון לא יחכה ללילה
 */
function isWithinEarningsReleaseWindow(etHour: number, etMinute: number): {
  inWindow: boolean;
  windowName: 'bmo' | 'amc' | 'sweep' | null;
} {
  const mins = etHour * 60 + etMinute;
  if (mins >= 5 * 60 && mins < 10 * 60 + 30) return { inWindow: true, windowName: 'bmo' };
  if (mins >= 16 * 60 && mins < 21 * 60) return { inWindow: true, windowName: 'amc' };
  const sweepHours = (mins >= 10 * 60 + 30 && mins < 16 * 60) || (mins >= 21 * 60 && mins < 23 * 60);
  if (sweepHours && etMinute % 15 === 0) return { inWindow: true, windowName: 'sweep' };
  return { inWindow: false, windowName: null };
}

serve(async (req) => {
  // רק cron (מפתח service)
  if (req.method !== 'OPTIONS' && !isServiceCaller(req)) return serviceOnlyDenied();
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    console.log('🔄 Starting Live Earnings Results Update...')

    const now = new Date();
    const etTimeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).format(now);
    const [etHourRaw, etMinute] = etTimeStr.split(':').map(Number);
    const etHour = etHourRaw % 24;
    const { inWindow, windowName } = isWithinEarningsReleaseWindow(etHour, etMinute);
    // שם קודם בלוגים/תשובה
    const israelTimeStr = `${etTimeStr} ET`;

    // אין דיווחים בסופ״ש — לא לקרוא ל-Parse ולהחזיר 500
    const etWeekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
    }).format(now)
    const isWeekend = etWeekday === 'Sat' || etWeekday === 'Sun'

    if (!inWindow || isWeekend) {
      console.log(
        `⏰ Skipping live update (Israel ${israelTimeStr}, ET ${etWeekday}, inWindow=${inWindow}).`,
      )
      return new Response(
        JSON.stringify({
          success: true,
          message: isWeekend
            ? 'Weekend - update skipped'
            : 'Outside earnings release windows - update skipped',
          current_time_israel: israelTimeStr,
          et_weekday: etWeekday,
          release_windows: {
            bmo: '05:00-10:30 ET (every minute)',
            amc: '16:00-21:00 ET (every minute)',
            sweep: '10:30-16:00, 21:00-23:00 ET (every 15 min)',
          },
          updated_count: 0
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`✅ Within earnings release window (time: ${israelTimeStr} Israel time - ${windowName} window)`)

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    // תואם ל-daily-earnings-sync-v2 — לפעמים רק PARSE_BOT_API_KEY מוגדר ב-secrets
    const earningsApiKey = Deno.env.get('EARNINGS_API_KEY') || Deno.env.get('PARSE_BOT_API_KEY')
    const finnhubApiKey = Deno.env.get('FINNHUB_API_KEY')
    const benzingaApiKey = Deno.env.get('BENZINGA_API_KEY')
    
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase configuration')
    }
    
    if (!earningsApiKey && !finnhubApiKey && !benzingaApiKey) {
      throw new Error('Missing EARNINGS_API_KEY / FINNHUB_API_KEY / BENZINGA_API_KEY')
    }
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
    const uwKey = (Deno.env.get('UNUSUAL_WHALES_API_KEY') ?? '').trim()

    // 0) Gate — only spend requests while a report of today still lacks its EPS or revenue
    const { data: pendingRows } = await supabase
      .from('earnings_calendar')
      .select('ticker, code, actual, revenue_actual')
      .eq('report_date', todayIso)
      .or('actual.is.null,revenue_actual.is.null')
      .limit(500)
    const pendingTickers = new Set(
      (pendingRows ?? []).map((r: { ticker: string | null; code: string | null }) =>
        String(r.ticker || String(r.code ?? '').replace(/\.US$/i, '')).toUpperCase(),
      ),
    )
    if (!pendingTickers.size && windowName !== 'sweep') {
      console.log('✅ Nothing pending today — no provider calls')
      return new Response(
        JSON.stringify({ success: true, message: 'No pending reports today', updated_count: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    console.log(`📡 Fetching today's actuals for ${pendingTickers.size} pending (UW → Finnhub → Parse budgeted)...`)

    let filteredEntries: EarningsEntry[] = []
    let sourceUsed = 'none'
    const bySource: Record<string, EarningsEntry[]> = { uw: [], benzinga: [], finnhub: [], parse: [] }

    // 1) Unusual Whales — premarket / afterhours lists for today: EPS actual + estimate, close to release
    if (uwKey) {
      for (const session of ['premarket', 'afterhours'] as const) {
        try {
          const r = await fetch(`https://api.unusualwhales.com/api/earnings/${session}?date=${todayIso}`, {
            headers: { Authorization: `Bearer ${uwKey}`, Accept: 'application/json' },
          })
          const j = await r.json().catch(() => null) as { data?: Array<Record<string, unknown>> } | null
          if (!r.ok) {
            console.warn(`UW ${session} HTTP ${r.status}`)
            continue
          }
          for (const e of j?.data ?? []) {
            if (parseNumber(e.actual_eps as string) == null) continue
            bySource.uw.push({
              ticker: String(e.symbol ?? '').toUpperCase(),
              company_name: String(e.full_name ?? ''),
              eps_actual: e.actual_eps as string,
              eps_estimate: (e.street_mean_est as string) ?? null,
              report_date: String(e.report_date ?? todayIso).slice(0, 10),
              report_time: session === 'premarket' ? 'bmo' : 'amc',
              revenue_actual: null,
              revenue_estimate: null,
              source: 'uw',
            })
          }
        } catch (uwErr) {
          console.warn(`UW ${session} failed:`, uwErr instanceof Error ? uwErr.message : String(uwErr))
        }
      }
      console.log(`✅ UW: ${bySource.uw.length} entries with EPS`)
    }

    // 2) Benzinga — EPS and revenue, close to release (one retry: a fresh key sometimes answers 401)
    const bzKey = (benzingaApiKey ?? '').trim()
    if (bzKey) {
      const bzUrl =
        `https://api.benzinga.com/api/v2.1/calendar/earnings?token=${bzKey}` +
        `&parameters[date_from]=${todayIso}&parameters[date_to]=${todayIso}&pagesize=1000`
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await fetch(bzUrl, { headers: { accept: 'application/json' } })
          if (r.status === 401 && attempt === 0) {
            await r.body?.cancel()
            await new Promise((res) => setTimeout(res, 1500))
            continue
          }
          if (!r.ok) {
            console.warn(`Benzinga HTTP ${r.status}`)
            break
          }
          const j = await r.json() as { earnings?: Array<Record<string, unknown>> }
          bySource.benzinga = (j.earnings ?? [])
            .filter((e) => parseNumber(e.eps as string) != null || parseNumber(e.revenue as string) != null)
            .map((e) => ({
              ticker: String(e.ticker ?? '').toUpperCase(),
              company_name: String(e.name ?? ''),
              eps_actual: e.eps as string,
              eps_estimate: (e.eps_est as string) || null,
              revenue_actual: e.revenue as string,
              revenue_estimate: (e.revenue_est as string) || null,
              report_date: String(e.date ?? todayIso).slice(0, 10),
              report_time: String(e.time ?? '') < '12:00:00' ? 'bmo' : 'amc',
              quarter: e.period ? String(e.period) : null,
              source: 'benzinga' as const,
            }))
          console.log(`✅ Benzinga: ${bySource.benzinga.length} entries`)
          break
        } catch (bzErr) {
          console.warn('Benzinga failed:', bzErr instanceof Error ? bzErr.message : String(bzErr))
          break
        }
      }
    }

    // 3) Finnhub (free tier) — revenue, and EPS where UW / Benzinga have none
    if (finnhubApiKey) {
      try {
        const fhResp = await fetch(
          `https://finnhub.io/api/v1/calendar/earnings?from=${todayIso}&to=${todayIso}&token=${finnhubApiKey}`
        )
        const fhText = await fhResp.text()
        if (fhResp.ok) {
          const fhData = JSON.parse(fhText) as { earningsCalendar?: Array<Record<string, unknown>> }
          bySource.finnhub = (fhData.earningsCalendar ?? [])
            .filter((e) => parseNumber(e.epsActual as number) != null || parseNumber(e.revenueActual as number) != null)
            .map((e) => ({
              ticker: String(e.symbol ?? '').toUpperCase(),
              company_name: '',
              eps_actual: e.epsActual as number,
              eps_estimate: e.epsEstimate as number,
              revenue_actual: e.revenueActual as number,
              revenue_estimate: e.revenueEstimate as number,
              report_date: String(e.date ?? todayIso),
              report_time: String(e.hour ?? ''),
              quarter: e.quarter != null ? `Q${e.quarter}` : null,
              source: 'finnhub' as const,
            }))
          console.log(`✅ Finnhub: ${bySource.finnhub.length} entries`)
        } else {
          console.warn(`Finnhub HTTP ${fhResp.status}: ${fhText.slice(0, 200)}`)
        }
      } catch (fhErr) {
        console.warn('Finnhub failed:', fhErr instanceof Error ? fhErr.message : String(fhErr))
      }
    }

    // What is still missing after the free sources (pending tickers without EPS or without revenue)
    const haveEps = new Set([...bySource.uw, ...bySource.benzinga, ...bySource.finnhub].filter((e) => parseNumber(e.eps_actual) != null).map((e) => e.ticker))
    const haveRev = new Set([...bySource.benzinga, ...bySource.finnhub].filter((e) => parseNumber(e.revenue_actual) != null).map((e) => e.ticker))
    const stillMissing = Array.from(pendingTickers).filter((t) => !haveEps.has(t) || !haveRev.has(t))

    // 4) Parse (1,000 credits / month) — only for what's still missing, ≥10 min apart, ≤900 a month.
    //    Calls are logged in provider_call_log; without that table, at most every 30 minutes.
    let runParse = false
    // Off by default — the monthly quota froze the calendar; UW / Benzinga / Finnhub cover results.
    // Set the PARSE_ENABLED=true secret to bring the budgeted fallback back.
    const parseEnabled = (Deno.env.get('PARSE_ENABLED') ?? '').toLowerCase() === 'true'
    if (parseEnabled && earningsApiKey && windowName !== 'sweep' && stillMissing.length) {
      const monthStart = `${todayIso.slice(0, 7)}-01T00:00:00Z`
      const { count, error: cntErr } = await supabase
        .from('provider_call_log')
        .select('id', { count: 'exact', head: true })
        .eq('provider', 'parse')
        .gte('called_at', monthStart)
      if (cntErr) {
        runParse = etMinute % 30 === 0
      } else {
        const { data: lastCall } = await supabase
          .from('provider_call_log')
          .select('called_at')
          .eq('provider', 'parse')
          .order('called_at', { ascending: false })
          .limit(1)
        const lastAt = lastCall?.[0]?.called_at ? Date.parse(lastCall[0].called_at) : 0
        runParse = (count ?? 0) < 900 && Date.now() - lastAt >= 10 * 60_000
        if ((count ?? 0) >= 900) console.warn(`Parse monthly budget reached (${count}) — skipping`)
      }
    }
    if (runParse) {
      await supabase.from('provider_call_log').insert({ provider: 'parse', purpose: 'live_actuals' }).then(() => {}, () => {})
      try {
        const updateUrl = 'https://api.parse.bot/scraper/19f29e4b-4d7f-4a6e-9fd5-61a2a712543d/update_actuals_for_today'
        const resp = await fetch(updateUrl, { headers: { 'X-API-Key': earningsApiKey!, Accept: 'application/json' } })
        const rawBody = await resp.text()
        if (!resp.ok) throw new Error(`Parse ${resp.status}: ${rawBody.slice(0, 200)}`)
        const parsedBody = JSON.parse(rawBody) as unknown
        const obj = (parsedBody ?? {}) as Record<string, unknown>
        if (!Array.isArray(parsedBody) && obj.error) throw new Error(`Parse API error: ${String(obj.error)}`)
        const list = Array.isArray(parsedBody)
          ? parsedBody
          : [obj.data, obj.entries, obj.results].find((x) => Array.isArray(x)) as unknown[] ?? []
        bySource.parse = (list as EarningsEntry[]).map((e) => ({ ...e, ticker: String(e.ticker ?? '').toUpperCase(), source: 'parse' as const }))
        console.log(`✅ Parse: ${bySource.parse.length} entries (missing before: ${stillMissing.length})`)
      } catch (parseErr) {
        console.warn('⚠️ Parse failed:', parseErr instanceof Error ? parseErr.message.slice(0, 250) : String(parseErr))
      }
    }

    // One entry per ticker: EPS from Parse → UW → Benzinga → Finnhub, revenue from Parse → Benzinga → Finnhub
    const merged = new Map<string, EarningsEntry>()
    for (const src of ['finnhub', 'benzinga', 'uw', 'parse'] as const) {
      for (const e of bySource[src]) {
        if (!e.ticker) continue
        const cur = merged.get(e.ticker)
        if (!cur) {
          merged.set(e.ticker, { ...e })
          continue
        }
        if (parseNumber(e.eps_actual) != null) {
          cur.eps_actual = e.eps_actual
          if (e.eps_estimate != null) cur.eps_estimate = e.eps_estimate
          cur.source = e.source
        }
        if (parseNumber(e.revenue_actual) != null) {
          cur.revenue_actual = e.revenue_actual
          if (e.revenue_estimate != null) cur.revenue_estimate = e.revenue_estimate
        }
        if (e.company_name) cur.company_name = e.company_name
        if (e.report_time) cur.report_time = e.report_time
      }
    }
    filteredEntries = Array.from(merged.values())
    sourceUsed = ['uw', 'benzinga', 'finnhub', 'parse'].filter((k) => bySource[k].length).join('+') || 'none'

    if (filteredEntries.length === 0 && sourceUsed === 'none') {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No actuals yet from UW / Finnhub / Parse',
          updated_count: 0,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    console.log(`✅ Fetched ${filteredEntries.length} entries with actuals for today (source=${sourceUsed})`)

    if (filteredEntries.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'No earnings entries with actuals found',
          updated_count: 0,
          source: sourceUsed,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('💾 Updating database with actual results...')
    let updatedCount = 0
    let errorCount = 0
    const confirmedForPurge: Array<{ ticker: string; code: string; reportDate: string }> = []

    for (const entry of filteredEntries) {
      try {
        const ticker = entry.ticker.toUpperCase()
        const code = `${ticker}.US`
        const reportDate = entry.report_date

        const epsActual = parseNumber(entry.eps_actual)
        const epsEstimate = parseNumber(entry.eps_estimate)
        const revenueActual = parseNumber(entry.revenue_actual)
        const revenueEstimate = parseNumber(entry.revenue_estimate)
        const beforeAfterMarket = parseReportTime(entry.report_time)

        let epsSurprise = null
        let epsSurprisePercent = null
        if (epsActual !== null && epsEstimate !== null && epsEstimate !== 0) {
          epsSurprise = epsActual - epsEstimate
          epsSurprisePercent = ((epsActual - epsEstimate) / Math.abs(epsEstimate)) * 100
        }

        let revenueSurprise = null
        let revenueSurprisePercent = null
        if (revenueActual !== null && revenueEstimate !== null && revenueEstimate !== 0) {
          revenueSurprise = revenueActual - revenueEstimate
          revenueSurprisePercent = ((revenueActual - revenueEstimate) / Math.abs(revenueEstimate)) * 100
        }

        const { data: existingRecords, error: searchError } = await supabase
          .from('earnings_calendar')
          .select('id, ticker, code, report_date, actual, revenue_actual')
          .eq('report_date', reportDate)
          .or(`ticker.eq.${ticker},code.eq.${code}`)
          .limit(1)

        if (searchError) {
          console.error(`❌ Error searching for ${code} (${reportDate}):`, searchError)
          errorCount++
        } else {

        const existing = existingRecords && existingRecords.length > 0 ? existingRecords[0] : null

        if (existing) {
          const updateData: Record<string, unknown> = {}
          const prevActual = existing.actual == null ? null : Number(existing.actual)
          const prevRevenue = existing.revenue_actual == null ? null : Number(existing.revenue_actual)

          // Benzinga = השלמה: לא דורס תוצאה קיימת ממקור אחר (הבדלי עיגול → פוש כפול)
          const fillOnly = entry.source === 'benzinga'
          // רק שינוי אמיתי ב-actual — מפעיל את טריגר ה-push
          if (epsActual !== null && prevActual !== epsActual && !(fillOnly && prevActual !== null)) {
            updateData.actual = epsActual
            if (epsEstimate !== null) {
              updateData.estimate = epsEstimate
            }
            if (epsSurprise !== null) {
              updateData.difference = epsSurprise
            }
            if (epsSurprisePercent !== null) {
              updateData.percent = epsSurprisePercent
            }
          }

          if (revenueActual !== null && prevRevenue !== revenueActual && !(fillOnly && prevRevenue !== null)) {
            updateData.revenue_actual = revenueActual
            if (revenueEstimate !== null) {
              updateData.revenue_estimate_avg = revenueEstimate
              updateData.revenue_estimate = revenueEstimate
            }
            if (revenueSurprise !== null) {
              updateData.revenue_surprise = revenueSurprise
            }
            if (revenueSurprisePercent !== null) {
              updateData.revenue_surprise_percent = revenueSurprisePercent
            }
          }

          if (beforeAfterMarket) {
            updateData.before_after_market = beforeAfterMarket
          }
          if (entry.company_name) {
            updateData.company_name = entry.company_name
            updateData.asset_name = entry.company_name
          }
          if (entry.quarter) {
            updateData.quarter = entry.quarter
          }

          // אין שינוי EPS/Revenue — לא לכתוב (מונע רעש בלי push חדש)
          if (updateData.actual === undefined && updateData.revenue_actual === undefined) {
            // עדיין לנקות אומדנים ישנים ליד דיווח שכבר יש לו actual
            if (prevActual !== null || prevRevenue !== null) {
              confirmedForPurge.push({ ticker, code, reportDate })
            }
            continue
          }

          updateData.updated_at = new Date().toISOString()

          const { error: updateError } = await supabase
            .from('earnings_calendar')
            .update(updateData)
            .eq('id', existing.id)

          if (updateError) {
            console.error(`❌ Error updating ${code} (${reportDate}):`, updateError)
            errorCount++
          } else {
            console.log(`✅ Updated ${code} (${reportDate})`)
            updatedCount++
            confirmedForPurge.push({ ticker, code, reportDate })
          }
        } else if (entry.source === 'benzinga') {
          // השלמה בלבד — לא ממפים/יוצרים שורות מ-Benzinga (רק ממלאים שורה קיימת של היום)
          continue
        } else {
          // נסיון שני: רשומת אומדן בתאריך קרוב (המקור שינה תאריך / תאריך מאושר אחר)
          const { data: nearbyRows, error: nearbyError } = await supabase
            .from('earnings_calendar')
            .select('id, ticker, code, report_date, actual, revenue_actual')
            .or(`ticker.eq.${ticker},code.eq.${code}`)
            .gte('report_date', addCalendarDays(reportDate, -7))
            .lte('report_date', addCalendarDays(reportDate, 7))
            .order('report_date', { ascending: true })
            .limit(5)

          if (nearbyError) {
            console.error(`❌ Nearby search for ${code}:`, nearbyError)
            errorCount++
          } else if (nearbyRows && nearbyRows.length > 0) {
            // העדף שורה בלי actual, אחרת הראשונה
            const target =
              nearbyRows.find((r) => r.actual == null && r.revenue_actual == null) ?? nearbyRows[0]
            console.log(
              `↩️ Remapping ${code} actual from API date ${reportDate} → DB ${target.report_date}`,
            )

            const remapData: Record<string, unknown> = {
              actual: epsActual,
              updated_at: new Date().toISOString(),
            }
            if (epsEstimate !== null) remapData.estimate = epsEstimate
            if (epsSurprise !== null) remapData.difference = epsSurprise
            if (epsSurprisePercent !== null) remapData.percent = epsSurprisePercent
            if (revenueActual !== null) remapData.revenue_actual = revenueActual
            if (revenueEstimate !== null) {
              remapData.revenue_estimate_avg = revenueEstimate
              remapData.revenue_estimate = revenueEstimate
            }
            if (revenueSurprise !== null) remapData.revenue_surprise = revenueSurprise
            if (revenueSurprisePercent !== null) {
              remapData.revenue_surprise_percent = revenueSurprisePercent
            }
            if (beforeAfterMarket) remapData.before_after_market = beforeAfterMarket
            if (entry.company_name) {
              remapData.company_name = entry.company_name
              remapData.asset_name = entry.company_name
            }
            if (entry.quarter) remapData.quarter = entry.quarter

            // אם תאריך ה-API שונה ואין התנגשות — הזז את report_date לתאריך האמיתי
            if (String(target.report_date) !== reportDate) {
              const { data: conflict } = await supabase
                .from('earnings_calendar')
                .select('id')
                .eq('ticker', ticker)
                .eq('report_date', reportDate)
                .maybeSingle()
              if (!conflict) {
                remapData.report_date = reportDate
                remapData.date = reportDate
              }
            }

            if (epsActual === null && revenueActual === null) {
              console.log(`⚠️ No actuals to write for nearby ${code} — skipping`)
            } else {
              const { error: remapError } = await supabase
                .from('earnings_calendar')
                .update(remapData)
                .eq('id', target.id)
              if (remapError) {
                console.error(`❌ Remap update ${code}:`, remapError)
                errorCount++
              } else {
                updatedCount++
                confirmedForPurge.push({
                  ticker,
                  code,
                  reportDate: String(remapData.report_date ?? target.report_date),
                })
              }
            }
          } else if (epsActual !== null) {
            // Not in our calendar (the schedule sync missed it) — add it with its result, so it shows
            const { error: insErr } = await supabase.from('earnings_calendar').insert({
              code,
              ticker,
              report_date: reportDate,
              date: reportDate,
              company_name: entry.company_name || null,
              asset_name: entry.company_name || null,
              before_after_market: beforeAfterMarket,
              actual: epsActual,
              estimate: epsEstimate,
              difference: epsSurprise,
              percent: epsSurprisePercent,
              revenue_actual: revenueActual,
              revenue_estimate: revenueEstimate,
              api_source: entry.source === 'uw' ? 'unusualwhales.com' : entry.source === 'parse' ? 'earningshub.com' : 'finnhub.com',
            })
            if (insErr) {
              console.warn(`⚠️ Insert ${code} (${reportDate}) failed:`, insErr.message)
            } else {
              console.log(`➕ Added ${code} (${reportDate}) from ${entry.source}`)
              updatedCount++
            }
          } else {
            console.log(`⚠️ No existing record found for ${code} (${reportDate}) - skipping`)
          }
        }
        }
      } catch (error) {
        console.error(`❌ Error processing entry ${entry.ticker}:`, error)
        errorCount++
      }
    }

    let staleDeleted = 0
    if (confirmedForPurge.length > 0) {
      const purge = await purgeStaleEstimateRowsNearConfirmed(supabase, confirmedForPurge)
      staleDeleted = purge.deleted
    }

    console.log(
      `✅ Update completed: ${updatedCount} updated, ${errorCount} errors, stale_deleted=${staleDeleted}`,
    )

    // אחרי כתיבת actual: sweep + flush מיידי (בנוסף לטריגר per-row) — מקרב לזמן האמת
    if (updatedCount > 0) {
      try {
        const notifyRes = await fetch(
          `${supabaseUrl}/functions/v1/earnings-results-notifications`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${supabaseServiceKey}`,
            },
            body: '{}',
          },
        )
        if (!notifyRes.ok) {
          console.warn('⚠️ earnings-results-notifications sweep failed:', notifyRes.status)
        }
      } catch (e) {
        console.warn('⚠️ Failed to invoke earnings-results-notifications:', e)
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Earnings results updated successfully',
        updated_count: updatedCount,
        error_count: errorCount,
        stale_estimate_deleted: staleDeleted,
        total_entries: filteredEntries.length,
        window: windowName,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('❌ Error in update-earnings-results-live:', error)
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        details: error instanceof Error ? error.stack : String(error)
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})
