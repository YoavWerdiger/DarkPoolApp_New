-- The app reads daily closes straight from the shared cache (one query for a whole basket) instead of
-- calling market-chart once per ticker. Read-only for signed-in users; writes stay with the server.
grant select on table public.market_daily_prices to authenticated;

drop policy if exists market_daily_prices_read on public.market_daily_prices;
create policy market_daily_prices_read
  on public.market_daily_prices
  for select
  to authenticated
  using (true);
