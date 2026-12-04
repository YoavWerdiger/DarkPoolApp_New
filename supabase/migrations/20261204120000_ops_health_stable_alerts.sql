-- The hourly health check pushed «תקלה בשרת» almost every hour. Two reasons:
-- 1. The fingerprint (dedupe key) included the raw error text, and pg_net's timeout text carries
--    millisecond figures («Timeout of 5000 ms reached. Total time: 5001.17 ms …») — so every hour
--    looked like a new problem and the 6-hour dedupe never matched.
-- 2. A few pg_net client timeouts an hour are noise: several cron invokers call functions with
--    pg_net's default 5 s limit (or the DNS lookup stalls), while the function itself keeps running.
-- Now: errors are grouped by kind (not text), sporadic timeouts don't alert, and the same kind of
-- problem pushes at most once every 12 hours.

create or replace function public.ops_check_health(p_window interval default interval '65 minutes')
returns bigint
language plpgsql
security definer
set search_path to 'public', 'cron', 'net'
as $$
declare
  v_cron jsonb;
  v_http jsonb;
  v_lines text[] := array[]::text[];
  v_fingerprint text;
  v_summary text;
  v_alert_id bigint;
  v_stale_hours numeric;
begin
  -- Failed cron runs (SQL error inside the job)
  select coalesce(jsonb_agg(jsonb_build_object('job', jobname, 'fails', fails, 'error', err) order by fails desc), '[]'::jsonb)
    into v_cron
  from (
    select j.jobname, count(*) as fails, left(max(d.return_message), 160) as err
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where d.status = 'failed' and d.start_time > now() - p_window
    group by j.jobname
  ) c;

  -- HTTP calls from cron to Edge Functions that failed, grouped by kind
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'count', n, 'sample', sample) order by n desc), '[]'::jsonb)
    into v_http
  from (
    select kind, count(*) as n, left(min(err), 160) as sample
    from (
      select
        case
          when timed_out or status_code is null then 'timeout'
          when status_code = 546 then 'resources'
          when status_code = 401 then 'auth'
          when coalesce(content::text, '') ilike '%statement timeout%' then 'db_timeout'
          else 'http_' || status_code::text
        end as kind,
        regexp_replace(coalesce(
          substring(content::text from '"(?:error|message)"\s*:\s*"([^"]{1,200})'),
          content::text, error_msg, ''), '\s+', ' ', 'g') as err
      from net._http_response
      where created > now() - p_window
        and (status_code >= 400 or timed_out)
    ) r
    group by kind
  ) h
  -- A handful of client timeouts an hour is noise (see header); alert only when it piles up
  where kind <> 'timeout' or n >= 10;

  -- Featured DarkPool portfolios that fell behind (the refresh queue keeps them under a day old)
  if to_regprocedure('public.darkpool_portfolio_queue_stats()') is not null then
    select coalesce(oldest_featured_hours, 0) into v_stale_hours from public.darkpool_portfolio_queue_stats();
  end if;

  if jsonb_array_length(v_cron) = 0 and jsonb_array_length(v_http) = 0 and coalesce(v_stale_hours, 0) <= 26 then
    return null;
  end if;

  -- Hebrew (the push renders RTL): technical names inside LRI…PDI so iOS keeps the word order
  select v_lines || coalesce(array_agg(format('ג׳וב נכשל: %s%s%s ×%s', chr(8294), e->>'job', chr(8297), e->>'fails')), array[]::text[])
    into v_lines from jsonb_array_elements(v_cron) e;
  select v_lines || coalesce(array_agg(format('%s ×%s',
      case e->>'kind'
        when 'db_timeout' then 'שאילתה במסד חרגה מהזמן'
        when 'auth' then 'ספק חיצוני דחה את ההרשאה'
        when 'resources' then 'לפונקציה נגמרו המשאבים'
        when 'timeout' then 'פונקציות לא הגיבו בזמן'
        else 'שגיאת שרת ' || chr(8294) || replace(e->>'kind', 'http_', '') || chr(8297)
      end,
      e->>'count')), array[]::text[])
    into v_lines from jsonb_array_elements(v_http) e;

  if coalesce(v_stale_hours, 0) > 26 then
    v_lines := v_lines || format('תיקים מומלצים לא עודכנו %s שעות', round(v_stale_hours));
  end if;

  -- Fingerprint = which jobs / which kinds, never counts or error text
  select md5(coalesce(string_agg(k, '|' order by k), ''))
    into v_fingerprint
  from (
    select 'cron:' || (e->>'job') as k from jsonb_array_elements(v_cron) e
    union all
    select 'http:' || (e->>'kind') from jsonb_array_elements(v_http) e
    union all
    select 'portfolios:stale' where coalesce(v_stale_hours, 0) > 26
  ) f;

  if exists (
    select 1 from public.ops_alerts
    where fingerprint = v_fingerprint and created_at > now() - interval '12 hours'
  ) then
    return null;
  end if;

  v_summary := array_to_string(v_lines[1:4], E'\n');

  insert into public.ops_alerts (fingerprint, summary, details)
  values (v_fingerprint, v_summary, jsonb_build_object('cron', v_cron, 'http', v_http, 'window', p_window::text))
  returning id into v_alert_id;

  insert into public.pending_notifications (user_id, title, body, data, notification_type)
  select u.id,
         'תקלה בשרת',
         left(v_summary, 220),
         jsonb_build_object('type', 'ops_alert', 'alert_id', v_alert_id),
         'ops_alert'
  from public.users u
  where lower(coalesce(u.subscription_role, '')) in ('admin', 'super_admin');

  return v_alert_id;
end;
$$;

revoke all on function public.ops_check_health(interval) from public, anon, authenticated;
