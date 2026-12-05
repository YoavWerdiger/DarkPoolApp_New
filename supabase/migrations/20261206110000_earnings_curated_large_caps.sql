-- Large caps ($10B+) always show; the 1M-share volume rule hid high-priced names (AZO $50B, CASY $26B, TOL $13B)
create or replace view public.earnings_calendar_curated as
SELECT e.id,
    e.code,
    e.report_date,
    e.date,
    e.before_after_market,
    e.currency,
    e.actual,
    e.estimate,
    e.difference,
    e.percent,
    e.source,
    e.created_at,
    e.updated_at,
    e.revenue_estimate_avg,
    e.revenue_estimate_low,
    e.revenue_estimate_high,
    e.revenue_estimate_year_ago,
    e.revenue_estimate_analysts_count,
    e.revenue_estimate_growth,
    e.revenue_actual,
    e.revenue_yoy,
    e.period,
    e.period_year,
    e.date_confirmed,
    e."time",
    e.eps_prior,
    e.eps_surprise,
    e.eps_surprise_percent,
    e.revenue_surprise,
    e.revenue_surprise_percent,
    e.importance,
    e.notes,
    e.exchange,
    e.company_name,
    e.benzinga_updated,
    e.report_time,
    e.quarter,
    e.earnings_date_time,
    e.is_date_confirmed,
    e.revenue_prior,
    e.market_cap,
    e.external_id,
    e.asset_name,
    e.ticker,
    e.eps_estimate,
    e.revenue_estimate,
    e.symbol,
    e.sk,
    e.earnings_date,
    e.earnings_time,
    e.eps,
    e.eps_estimate_raw,
    e.revenue,
    e.revenue_estimate_raw,
    e.api_source,
    e.results_push_sent_at,
    e.reminder_push_sent_at
   FROM (earnings_calendar e
     LEFT JOIN stock_market_caps c ON ((c.symbol = earnings_cap_symbol(e.ticker, e.code))))
  WHERE ((COALESCE(NULLIF(c.market_cap, (0)::numeric), e.market_cap, (0)::numeric) >= (2000000000)::numeric) AND ((COALESCE(c.avg_volume, (0)::numeric) >= (1000000)::numeric) OR (COALESCE(NULLIF(c.market_cap, (0)::numeric), e.market_cap, (0)::numeric) >= (10000000000)::numeric)));

-- Same rule in the purge: it deleted every upcoming report under 1M shares/day — AZO, CASY and TOL were
-- added by the Unusual Whales schedule sync and deleted seconds later. $10B+ is never purged.
create or replace function public.purge_small_cap_earnings()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare n integer;
begin
  delete from public.earnings_calendar e
  using public.stock_market_caps c
  where c.symbol = public.earnings_cap_symbol(e.ticker, e.code)
    and (
      (c.market_cap > 0 and c.market_cap < 2000000000)
      or (c.avg_volume is not null and c.avg_volume < 1000000
          and coalesce(nullif(c.market_cap, 0), e.market_cap, 0) < 10000000000)
    )
    and e.report_date >= current_date
    and e.actual is null;
  get diagnostics n = row_count;
  return n;
end; $$;

-- Refill what was purged
select public.invoke_daily_earnings_sync_v2();
