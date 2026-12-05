-- Paid provider calls (Parse / earningshub: 1,000 credits a month). The earnings functions count this
-- month's calls before calling (hard stop at 900) and space them out (live results ≥10 min apart,
-- schedule sync ≥11 h apart). Before, Parse was called every few minutes and the December quota was
-- gone by the 3rd.
create table if not exists public.provider_call_log (
  id bigint generated always as identity primary key,
  provider text not null,
  purpose text,
  called_at timestamptz not null default now()
);

create index if not exists provider_call_log_provider_called_idx
  on public.provider_call_log (provider, called_at desc);

alter table public.provider_call_log enable row level security;
revoke all on public.provider_call_log from anon, authenticated;

-- Quick look: select provider, purpose, count(*) from provider_call_log
--   where called_at >= date_trunc('month', now()) group by 1, 2;
