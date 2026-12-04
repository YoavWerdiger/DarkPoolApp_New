-- Economic calendar actuals from the official sources (Benzinga's key expired, there is no renewal).
--
-- The schedule (date / time / previous) is already in economic_events. What was missing is the actual
-- value at release time. It now comes straight from the agencies that publish it:
--   • BLS API — jobs report, CPI, PPI, import/export prices, JOLTS: updated the second the release
--     goes out (8:30 ET = 15:30 Israel), so the result lands within ~15–30 s.
--   • FRED — everything else that is in FRED (claims, retail sales, PCE, GDP, housing…), minutes to an
--     hour after release. FRED vintages (realtime_start) prove a value was published that day.
--
-- economic_official_series maps a calendar title to its series and how to turn it into the calendar's
-- number. The cron runs every 15 s but only calls the Edge Function inside a release window of a
-- mapped event that still has no actual — outside those minutes there is no HTTP call at all.

create table if not exists public.economic_official_series (
  title text primary key,                 -- economic_events.title (US events)
  source text not null check (source in ('bls', 'fred')),
  series_id text not null,
  -- level: the value · level_x1000: value × 1000 (BLS thousands → units) · diff_x1000: change vs the
  -- previous period × 1000 (payrolls) · mom: % change vs previous period · yoy: % change vs a year ago
  calc text not null check (calc in ('level', 'level_x1000', 'diff_x1000', 'mom', 'yoy')),
  decimals integer not null default 1,
  -- BLS: the reference period is this many months before the release month (jobs/CPI 1, JOLTS 2)
  lag_months integer not null default 1,
  enabled boolean not null default true
);

alter table public.economic_official_series enable row level security;
revoke all on public.economic_official_series from anon, authenticated;

insert into public.economic_official_series (title, source, series_id, calc, decimals, lag_months) values
  -- Employment situation (BLS, first Friday)
  ('Nonfarm Payrolls',                     'bls',  'CES0000000001',  'diff_x1000', 0, 1),
  ('Private Nonfarm Payrolls',             'bls',  'CES0500000001',  'diff_x1000', 0, 1),
  ('Unemployment Rate',                    'bls',  'LNS14000000',    'level',      1, 1),
  ('U6 Unemployment Rate',                 'bls',  'LNS13327709',    'level',      1, 1),
  ('Labor Force Participation Rate',       'bls',  'LNS11300000',    'level',      1, 1),
  ('Average Hourly Earnings (MoM)',        'bls',  'CES0500000003',  'mom',        1, 1),
  ('Average Hourly Earnings (YoY)',        'bls',  'CES0500000003',  'yoy',        1, 1),
  -- CPI (MoM on seasonally adjusted, YoY on not adjusted — as BLS headlines them)
  ('CPI (MoM)',                            'bls',  'CUSR0000SA0',    'mom',        1, 1),
  ('CPI (YoY)',                            'bls',  'CUUR0000SA0',    'yoy',        1, 1),
  ('Core CPI (MoM)',                       'bls',  'CUSR0000SA0L1E', 'mom',        1, 1),
  ('Core CPI (YoY)',                       'bls',  'CUUR0000SA0L1E', 'yoy',        1, 1),
  -- PPI final demand
  ('PPI (MoM)',                            'bls',  'WPSFD4',         'mom',        1, 1),
  ('PPI (YoY)',                            'bls',  'WPUFD4',         'yoy',        1, 1),
  ('Core PPI (MoM)',                       'bls',  'WPSFD49104',     'mom',        1, 1),
  ('PPI ex. Food/Energy/Transport (MoM)',  'bls',  'WPSFD49116',     'mom',        1, 1),
  ('PPI ex. Food/Energy/Transport (YoY)',  'bls',  'WPUFD49116',     'yoy',        1, 1),
  ('Import Price Index (MoM)',             'bls',  'EIUIR',          'mom',        1, 1),
  ('Export Price Index (MoM)',             'bls',  'EIUIQ',          'mom',        1, 1),
  ('JOLTS Job Openings',                   'bls',  'JTS000000000000000JOL', 'level_x1000', 0, 2),
  -- FRED
  ('Initial Jobless Claims',               'fred', 'ICSA',           'level',      0, 0),
  ('Retail Sales (MoM)',                   'fred', 'RSAFS',          'mom',        1, 0),
  ('Retail Sales ex Autos (MoM)',          'fred', 'RSFSXMV',        'mom',        1, 0),
  ('PCE Price index (MoM)',                'fred', 'PCEPI',          'mom',        1, 0),
  ('PCE Price index (YoY)',                'fred', 'PCEPI',          'yoy',        1, 0),
  ('Core PCE - Price Index (MoM)',         'fred', 'PCEPILFE',       'mom',        1, 0),
  ('Core PCE - Price Index (YoY)',         'fred', 'PCEPILFE',       'yoy',        1, 0),
  ('Personal Income (MoM)',                'fred', 'PI',             'mom',        1, 0),
  ('Personal Spending (MoM)',              'fred', 'PCE',            'mom',        1, 0),
  ('GDP (QoQ)',                            'fred', 'A191RL1Q225SBEA','level',      1, 0),
  ('GDP (QoQ) - Prelim',                   'fred', 'A191RL1Q225SBEA','level',      1, 0),
  ('Industrial Production (YoY)',          'fred', 'INDPRO',         'yoy',        1, 0),
  ('Housing Starts Change (MoM)',          'fred', 'HOUST',          'level_x1000',0, 0),
  ('Building Permits',                     'fred', 'PERMIT',         'level_x1000',0, 0),
  ('Durable Goods Orders (MoM)',           'fred', 'DGORDER',        'mom',        1, 0),
  ('Construction Spending (MoM)',          'fred', 'TTLCONS',        'mom',        1, 0),
  ('Factory Orders (MoM)',                 'fred', 'AMTMNO',         'mom',        1, 0),
  ('Business Inventories (MoM)',           'fred', 'BUSINV',         'mom',        1, 0),
  ('Michigan Consumer Sentiment',          'fred', 'UMCSENT',        'level',      1, 0)
on conflict (title) do update set
  source = excluded.source, series_id = excluded.series_id, calc = excluded.calc,
  decimals = excluded.decimals, lag_months = excluded.lag_months;

-- Cron gate: a mapped US event that should have been released in the last 45 minutes (BLS) / 3 hours
-- (FRED lags) and still has no actual. Only then the Edge Function is called.
create or replace function public.invoke_economic_official_results_if_due()
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions', 'vault'
as $$
declare
  v_due boolean;
  v_url text;
  v_key text;
  v_req bigint;
begin
  select exists (
    select 1
    from public.economic_events e
    join public.economic_official_series m on m.title = e.title and m.enabled
    where e.country in ('USA', 'US')
      and e.date between current_date - 1 and current_date
      and e.time ~ '^\d{1,2}:\d{2}$'
      and coalesce(e.actual, '') = ''
      and (e.date + e.time::time) at time zone 'Asia/Jerusalem'
          between now() - case when m.source = 'bls' then interval '45 minutes' else interval '3 hours' end
              and now() + interval '5 seconds'
  ) into v_due;

  if not v_due then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'SUPABASE_URL' limit 1;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'SUPABASE_SERVICE_ROLE_KEY' limit 1;
  if v_url is null or v_key is null then
    return null;
  end if;

  select net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/economic-official-results',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{"mode":"live"}'::jsonb,
    timeout_milliseconds := 20000
  ) into v_req;
  return v_req;
end;
$$;

revoke all on function public.invoke_economic_official_results_if_due() from public, anon, authenticated;

-- Every 15 seconds (pg_cron ≥ 1.5); the gate keeps it free outside release windows
do $$
begin
  perform cron.unschedule('economic-official-results') where exists (select 1 from cron.job where jobname = 'economic-official-results');
  perform cron.schedule('economic-official-results', '15 seconds', 'select public.invoke_economic_official_results_if_due()');
end $$;
