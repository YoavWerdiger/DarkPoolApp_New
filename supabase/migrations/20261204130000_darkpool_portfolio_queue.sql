-- One refresh queue for every DarkPool portfolio (politicians, funds, insiders / companies).
--
-- Before: the curated list was refreshed in fixed slices by position (offset 0…66). When the fund list
-- grew, the insiders at the end of the list (Jensen Huang, Tim Cook…) fell outside every slice and
-- stopped updating; featured insiders outside the curated list were never refreshed (empty charts);
-- politicians had their own rolling queue.
--
-- Now one queue decides what is due, for all kinds, and the cron only calls the Edge Function when
-- something is due — no HTTP call, no worker, no provider request when everything is fresh.
--
-- A portfolio is due when:
--   • it was never computed, or
--   • its source data changed since it was last sent — a fingerprint of the data itself (trade count +
--     latest filing date / latest 13F), not a sync timestamp: the trade sync re-touches ~7,000 unchanged
--     rows an hour, so «synced after computed» would recompute portfolios for nothing, or
--   • it has holdings and was computed before the last market close (its value moves with prices).
--   Portfolios without holdings and without new data are not recomputed every day — nothing would change.
-- Order: featured first, then the oldest computed. A portfolio just sent is not resent for 30 minutes, so one that
-- keeps failing can't block the queue.

create table if not exists public.darkpool_portfolio_queue_attempts (
  person_id text not null,
  kind text not null,
  attempted_at timestamptz not null default now(),
  -- fingerprint of the source data when it was last sent (see darkpool_portfolio_queue)
  data_sig text,
  primary key (person_id, kind)
);

alter table public.darkpool_portfolio_queue_attempts enable row level security;
revoke all on public.darkpool_portfolio_queue_attempts from anon, authenticated;

-- The last US close the daily prices already include: weekdays 22:30 UTC (after 16:00 ET in both
-- summer and winter time, plus time for the end-of-day prices to land).
create or replace function public.darkpool_last_close()
returns timestamptz
language sql
stable
set search_path to 'public'
as $$
  select max(d + time '22:30') at time zone 'UTC'
  from generate_series((now() at time zone 'UTC')::date - 7, (now() at time zone 'UTC')::date, interval '1 day') g(d)
  where extract(isodow from d) < 6
    and (d + time '22:30') <= (now() at time zone 'UTC');
$$;

create or replace function public.darkpool_portfolio_queue(p_limit integer default 8)
returns table(person_id text, kind text, ticker text, reason text, sig text)
language sql
stable
security definer
set search_path to 'public'
as $$
  with
  close_ts as (select public.darkpool_last_close() as ts),
  featured as (
    select f.person_id::text as person_id, f.kind::text as kind, f.ticker::text as ticker
    from public.dark_pool_featured_profiles f
    where f.person_id is not null and f.kind in ('politician', 'insider', 'fund_manager')
  ),
  universe as (
    -- every politician with trades
    select t.politician_id::text as person_id, 'politician'::text as kind, null::text as ticker,
           count(*)::text || ':' || coalesce(max(t.filed_at)::text, '') as sig
    from public.dark_pool_congress_trades t
    where t.politician_id is not null
    group by t.politician_id
    union all
    -- every fund; changes with a new 13F filing
    select m.cik::text, 'fund_manager', null, coalesce(max(m.last_filing_date)::text, '')
    from public.dark_pool_fund_managers m
    where m.cik is not null
    group by m.cik
    union all
    -- insiders / companies that have a portfolio (opened at least once, curated or featured);
    -- the thousands of others are computed when someone opens them
    select i.person_id, 'insider', i.ticker,
           (select count(*)::text || ':' || coalesce(max(b.filed_at)::text, '')
              from public.dark_pool_insider_buys b
             where b.ticker = upper(split_part(i.person_id, ':', 1)) -- tickers are stored upper-case; keeps idx_dpi_ticker_date
               and b.insider_name = substr(i.person_id, length(split_part(i.person_id, ':', 1)) + 2))
    from (
      -- one row per insider (a featured one also has a snapshot — keep the featured ticker)
      select x.person_id, max(x.ticker) as ticker
      from (
        select s.person_id, null::text as ticker
        from public.dark_pool_person_portfolio_snapshots s
        where s.kind = 'insider'
        union all
        select f.person_id, f.ticker from featured f where f.kind = 'insider'
      ) x
      group by x.person_id
    ) i
  ),
  scored as (
    select u.person_id, u.kind, coalesce(u.ticker, fe.ticker) as ticker, u.sig,
           (fe.person_id is not null) as is_featured,
           s.computed_at, a.attempted_at,
           case
             when s.person_id is null then 'new'
             -- first time through the queue: everything is recomputed once (this is also the one-off fill)
             when a.person_id is null then 'initial'
             when a.data_sig is distinct from u.sig then 'new_data'
             when jsonb_array_length(coalesce(s.holdings, '[]'::jsonb)) > 0
                  and s.computed_at < (select ts from close_ts) then 'prices'
           end as reason
    from universe u
    left join public.dark_pool_person_portfolio_snapshots s
      on s.person_id = u.person_id and s.kind = u.kind
    left join featured fe
      on fe.person_id = u.person_id and fe.kind = u.kind
    left join public.darkpool_portfolio_queue_attempts a
      on a.person_id = u.person_id and a.kind = u.kind
  )
  select sc.person_id, sc.kind, sc.ticker, sc.reason, sc.sig
  from scored sc
  where sc.reason is not null
    and (sc.attempted_at is null or sc.attempted_at < now() - interval '30 minutes')
  order by sc.is_featured desc, sc.computed_at asc nulls first
  limit greatest(1, least(p_limit, 20));
$$;

revoke all on function public.darkpool_portfolio_queue(integer) from public, anon, authenticated;

-- Cron entry point: takes the due batch and calls the Edge Function with exactly those ids.
-- Nothing due → returns null without any HTTP call.
create or replace function public.invoke_materialize_portfolio_queue(p_batch integer default 8)
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions', 'vault'
as $$
declare
  v_url text;
  v_key text;
  v_ids jsonb;
  v_req bigint;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', q.person_id, 'kind', q.kind, 'ticker', q.ticker, 'sig', q.sig)), '[]'::jsonb)
    into v_ids
  from public.darkpool_portfolio_queue(p_batch) q;

  if jsonb_array_length(v_ids) = 0 then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'SUPABASE_URL' limit 1;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'SUPABASE_SERVICE_ROLE_KEY' limit 1;
  if v_url is null or v_key is null then
    return null;
  end if;

  insert into public.darkpool_portfolio_queue_attempts (person_id, kind, attempted_at, data_sig)
  select e->>'id', e->>'kind', now(), e->>'sig' from jsonb_array_elements(v_ids) e
  on conflict (person_id, kind) do update set attempted_at = excluded.attempted_at, data_sig = excluded.data_sig;

  select net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/materialize-darkpool-portfolios',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_build_object('mode', 'queue', 'ids', v_ids),
    timeout_milliseconds := 150000
  ) into v_req;
  return v_req;
end;
$$;

revoke all on function public.invoke_materialize_portfolio_queue(integer) from public, anon, authenticated;

-- How far behind the queue is (for the health check and for a quick look)
create or replace function public.darkpool_portfolio_queue_stats()
returns table(due integer, due_featured integer, oldest_featured_hours numeric)
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    (select count(*)::int from public.darkpool_portfolio_queue(20) q) as due, -- capped sample
    (select count(*)::int
       from public.dark_pool_featured_profiles f
       join public.dark_pool_person_portfolio_snapshots s on s.person_id = f.person_id and s.kind = f.kind
      where s.computed_at < now() - interval '24 hours'
        and jsonb_array_length(coalesce(s.holdings, '[]'::jsonb)) > 0) as due_featured,
    (select round(extract(epoch from now() - min(s.computed_at)) / 3600, 1)
       from public.dark_pool_featured_profiles f
       join public.dark_pool_person_portfolio_snapshots s on s.person_id = f.person_id and s.kind = f.kind
      -- only portfolios with holdings — an empty one is not recomputed daily on purpose
      where jsonb_array_length(coalesce(s.holdings, '[]'::jsonb)) > 0) as oldest_featured_hours;
$$;

revoke all on function public.darkpool_portfolio_queue_stats() from public, anon, authenticated;

-- Cron: the queue every 2 minutes replaces the position slices and the politicians-only queue.
-- (materialize-trump-portfolio keeps its own job.)
do $$
declare j text;
begin
  foreach j in array array[
    'materialize-politicians-rolling',
    'materialize-darkpool-portfolios-daily',
    'materialize-darkpool-portfolios-hot',
    'materialize-darkpool-portfolios-hot-b',
    'materialize-darkpool-portfolios-hot-c',
    'materialize-darkpool-portfolios-hot-d',
    'materialize-darkpool-portfolios-hot-e',
    'materialize-darkpool-portfolios-hot-f',
    'materialize-darkpool-portfolios-hot-g'
  ] loop
    perform cron.unschedule(j) where exists (select 1 from cron.job where jobname = j);
  end loop;
  perform cron.unschedule('materialize-portfolio-queue') where exists (select 1 from cron.job where jobname = 'materialize-portfolio-queue');
  perform cron.schedule('materialize-portfolio-queue', '*/2 * * * *', 'select public.invoke_materialize_portfolio_queue(8)');
end $$;
