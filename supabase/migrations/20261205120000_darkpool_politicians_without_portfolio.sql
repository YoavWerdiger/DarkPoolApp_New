-- Politicians whose portfolio came out empty (no priced holdings, no chart): mostly former members
-- whose trades predate the price history, or members who only reported sales. The explore grid hides
-- them — the point of a profile is the full portfolio with its chart. They come back on their own once
-- a recomputed snapshot has holdings or a chart (e.g. from annual disclosure holdings).
create or replace function public.dark_pool_politicians_without_portfolio()
returns setof text
language sql
stable
security definer
set search_path to 'public'
as $$
  select s.person_id
  from public.dark_pool_person_portfolio_snapshots s
  where s.kind = 'politician'
    and jsonb_array_length(coalesce(s.holdings, '[]'::jsonb)) = 0
    and jsonb_array_length(coalesce(s.series, '[]'::jsonb)) < 2;
$$;

revoke all on function public.dark_pool_politicians_without_portfolio() from public;
grant execute on function public.dark_pool_politicians_without_portfolio() to anon, authenticated;
