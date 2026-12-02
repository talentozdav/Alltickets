-- Private server-only persistence metadata table.
-- Do not grant anon or authenticated access. RLS remains enabled without policies.
create table if not exists public.marketplace_state (
  state_key text primary key check (state_key = 'primary'),
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.marketplace_state enable row level security;
revoke all on table public.marketplace_state from public, anon, authenticated;
grant all on table public.marketplace_state to service_role;

comment on table public.marketplace_state is
  'Private server-only durable snapshot for AllTickets. Never expose through client Data API.';
