-- התראת תקלה בשרת בעברית: הגוף של הפוש היה באנגלית וההיפוך RTL ב-iOS ערבב את סדר המילים.
-- הפרטים הטכניים (שגיאה מלאה) נשארים ב-ops_alerts.details.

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
begin
  -- ריצות cron שנכשלו (שגיאת SQL בתוך הג'וב)
  select coalesce(jsonb_agg(jsonb_build_object('job', jobname, 'fails', fails, 'error', err) order by fails desc), '[]'::jsonb)
    into v_cron
  from (
    select j.jobname, count(*) as fails, left(max(d.return_message), 160) as err
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where d.status = 'failed' and d.start_time > now() - p_window
    group by j.jobname
  ) c;

  -- קריאות HTTP מה-cron ל-Edge Functions שחזרו עם שגיאה / timeout
  select coalesce(jsonb_agg(jsonb_build_object('status', status, 'count', n, 'error', err) order by n desc), '[]'::jsonb)
    into v_http
  from (
    select coalesce(status_code::text, 'timeout') as status,
           count(*) as n,
           -- מתוך {"error":"..."} רק הטקסט; אחרת תחילת התשובה
           left(regexp_replace(coalesce(
             substring(content::text from '"(?:error|message)"\s*:\s*"([^"]{1,200})'),
             content::text, error_msg, ''), '\s+', ' ', 'g'), 160) as err
    from net._http_response
    where created > now() - p_window
      and (status_code >= 400 or timed_out)
    group by 1, 3
  ) h;

  if jsonb_array_length(v_cron) = 0 and jsonb_array_length(v_http) = 0 then
    return null;
  end if;

  -- בעברית (הפוש מוצג RTL): מונחים טכניים בתוך LRI…PDI כדי ש-iOS לא יהפוך את סדר המילים
  select v_lines || coalesce(array_agg(format('ג׳וב נכשל: %s%s%s ×%s', chr(8294), e->>'job', chr(8297), e->>'fails')), array[]::text[])
    into v_lines from jsonb_array_elements(v_cron) e;
  select v_lines || coalesce(array_agg(format('%s ×%s',
      case
        when e->>'error' ilike '%statement timeout%' then 'שאילתה במסד חרגה מהזמן'
        when e->>'status' = '401' or e->>'error' ilike '%401%' then 'ספק חיצוני דחה את ההרשאה'
        when e->>'status' = '546' or e->>'error' ilike '%resource%' then 'לפונקציה נגמרו המשאבים'
        when e->>'status' = 'timeout' then 'פונקציה לא הגיבה בזמן'
        else 'שגיאת שרת ' || chr(8294) || (e->>'status') || chr(8297)
      end,
      e->>'count')), array[]::text[])
    into v_lines from jsonb_array_elements(v_http) e;

  -- טביעה בלי ספירות — אותה תקלה שחוזרת כל שעה לא שולחת פוש חדש
  select md5(coalesce(string_agg(k, '|' order by k), ''))
    into v_fingerprint
  from (
    select 'cron:' || (e->>'job') as k from jsonb_array_elements(v_cron) e
    union all
    select 'http:' || (e->>'status') || ':' || left(e->>'error', 60) from jsonb_array_elements(v_http) e
  ) f;

  if exists (
    select 1 from public.ops_alerts
    where fingerprint = v_fingerprint and created_at > now() - interval '6 hours'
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
