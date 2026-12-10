-- live heatmap: one compact snapshot per universe, refreshed lazily by the market-heatmap function (≤1 UW call/min)
create table if not exists public.market_heatmap_snapshot (
  universe text primary key,
  data jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.market_heatmap_snapshot enable row level security;
-- read only through the function (service role); no client policies
