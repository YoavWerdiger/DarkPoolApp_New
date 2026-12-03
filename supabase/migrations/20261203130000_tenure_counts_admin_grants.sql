-- Tenure (days in the community as Premium) counted only subscriptions with a payment source
-- (CardCom / App Store / Google Play). Most Premium members in production got Premium from an admin
-- grant (source_transaction_id is null), so they showed no tenure and no rank.
-- Count every non-free subscription period, from its start until now / cancellation / expiry.

create or replace function public.paid_tenure_days_computed(p_user_ids uuid[])
returns table(user_id uuid, paid_days integer)
language sql
stable
security definer
set search_path to 'public'
as $function$
  with iv as (
    select s.user_id,
           s.starts_at as st,
           least(s.expires_at, coalesce(s.cancelled_at, 'infinity'::timestamptz), now()) as en
    from public.user_subscriptions s
    where s.user_id = any(p_user_ids)
      and s.plan_id <> 'free'
      and s.starts_at is not null
      and s.expires_at is not null
  ),
  valid as (
    select * from iv where en > st
  ),
  marked as (
    select v.*,
           case
             when v.st <= max(v.en) over (
               partition by v.user_id order by v.st, v.en
               rows between unbounded preceding and 1 preceding
             ) then 0
             else 1
           end as is_new
    from valid v
  ),
  grouped as (
    select m.*, sum(m.is_new) over (partition by m.user_id order by m.st, m.en) as g
    from marked m
  ),
  merged as (
    select g.user_id, min(g.st) as st, max(g.en) as en
    from grouped g
    group by g.user_id, g.g
  )
  select m.user_id, floor(sum(extract(epoch from (m.en - m.st))) / 86400)::int
  from merged m
  group by m.user_id;
$function$;
