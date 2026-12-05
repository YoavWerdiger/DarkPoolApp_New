-- Economic results: Benzinga polled every 15 s (was every minute) inside a release window — the reports
-- only Benzinga carries (ISM, Michigan, ADP, PMI, oil…) land within seconds of Benzinga posting them.
-- Outside windows: one call every 15 minutes (not four). BLS / FRED keep their own 15 s job; whichever
-- source has the result first fills it (all writers are fill-only → one push).
create or replace function public.invoke_benzinga_results_if_due()
returns bigint
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_due boolean;
begin
  select exists (
    select 1
      from public.economic_events e
     where e.date between current_date - 1 and current_date
       and e.time ~ '^\d{1,2}:\d{2}$'
       and coalesce(e.actual, '') = ''
       and (e.date + e.time::time) at time zone 'Asia/Jerusalem'
           between now() - interval '45 minutes' and now() + interval '5 seconds'
  ) into v_due;

  if v_due or (extract(minute from now())::int % 15 = 0 and extract(second from now()) < 15) then
    return public.invoke_benzinga_update_results_live();
  end if;
  return null;
end;
$$;

select cron.alter_job(jobid, schedule := '15 seconds')
from cron.job where jobname = 'benzinga-update-results-live';
