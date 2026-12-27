-- Tradskuy initial schema, ownership policies, and connector-safe tables.
create extension if not exists pgcrypto;

-- ---------- shared helpers ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  default_ai_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- accounts ----------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  alias text not null check (char_length(alias) between 1 and 80),
  broker text,
  server text,
  login_masked text,
  source_login bigint,
  currency text not null check (char_length(currency) = 3),
  platform text not null default 'MT5',
  is_enabled boolean not null default true,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index accounts_user_id_idx on public.accounts(user_id);
create unique index accounts_user_server_login_idx
  on public.accounts(user_id, coalesce(server, ''), source_login)
  where source_login is not null;

-- ---------- account snapshots ----------
create table public.account_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  captured_at_utc timestamptz not null,
  currency text not null,
  balance numeric(20, 8) not null default 0,
  equity numeric(20, 8) not null default 0,
  margin numeric(20, 8) not null default 0,
  free_margin numeric(20, 8) not null default 0,
  floating_pnl numeric(20, 8) not null default 0,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index account_snapshots_account_captured_idx
  on public.account_snapshots(account_id, captured_at_utc desc);

-- ---------- orders ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  source_ticket bigint not null,
  position_identifier bigint,
  order_type text,
  state text,
  symbol text,
  volume_initial numeric(20, 8),
  volume_current numeric(20, 8),
  price_open numeric(20, 8),
  sl numeric(20, 8),
  tp numeric(20, 8),
  time_setup_utc timestamptz,
  time_done_utc timestamptz,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, source_ticket)
);

create index orders_account_position_idx on public.orders(account_id, position_identifier);

-- ---------- deals ----------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  source_ticket bigint not null,
  position_identifier bigint,
  order_ticket bigint,
  time_utc timestamptz not null,
  symbol text,
  deal_type text,
  entry_type text,
  volume numeric(20, 8),
  price numeric(20, 8),
  profit numeric(20, 8) not null default 0,
  commission numeric(20, 8) not null default 0,
  swap numeric(20, 8) not null default 0,
  fee numeric(20, 8) not null default 0,
  currency text,
  comment text,
  external_id text,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, source_ticket)
);

create index deals_account_position_time_idx
  on public.deals(account_id, position_identifier, time_utc);

-- ---------- positions ----------
create table public.positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  source_position_id bigint not null,
  symbol text not null,
  side text not null check (side in ('BUY', 'SELL')),
  opened_at_utc timestamptz not null,
  closed_at_utc timestamptz,
  status text not null check (status in ('OPEN', 'CLOSED', 'UNKNOWN')),
  initial_volume numeric(20, 8),
  closed_volume numeric(20, 8) not null default 0,
  remaining_volume numeric(20, 8) not null default 0,
  average_entry_price numeric(20, 8),
  average_exit_price numeric(20, 8),
  gross_profit numeric(20, 8) not null default 0,
  commission numeric(20, 8) not null default 0,
  swap numeric(20, 8) not null default 0,
  fee numeric(20, 8) not null default 0,
  net_realized_pnl numeric(20, 8) not null default 0,
  currency text,
  duration_seconds bigint,
  source_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, source_position_id)
);

create index positions_user_account_closed_idx
  on public.positions(user_id, account_id, closed_at_utc desc);
create index positions_account_status_closed_idx
  on public.positions(account_id, status, closed_at_utc desc);
create index positions_closed_at_idx on public.positions(closed_at_utc);

-- ---------- position_deals ----------
create table public.position_deals (
  position_id uuid not null references public.positions(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (position_id, deal_id)
);

create index position_deals_deal_idx on public.position_deals(deal_id);

-- ---------- journals ----------
create table public.journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  position_id uuid not null unique references public.positions(id) on delete restrict,
  entry_reason text,
  evaluation text,
  session_label text,
  mistake_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index journals_user_id_idx on public.journals(user_id);

-- ---------- journal tags ----------
create table public.journal_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  normalized_name text not null check (char_length(normalized_name) between 1 and 50),
  category text,
  is_suggested boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, normalized_name)
);

create index journal_tags_user_idx on public.journal_tags(user_id);

create table public.journal_tag_links (
  journal_id uuid not null references public.journals(id) on delete cascade,
  tag_id uuid not null references public.journal_tags(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (journal_id, tag_id)
);

create index journal_tag_links_tag_idx on public.journal_tag_links(tag_id);

-- ---------- sync ----------
create table public.sync_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'RUNNING' check (status in ('RUNNING', 'COMPLETED', 'FAILED', 'PARTIAL')),
  sync_mode text not null default 'INCREMENTAL' check (sync_mode in ('INITIAL', 'INCREMENTAL', 'BACKFILL')),
  range_from_utc timestamptz,
  range_to_utc timestamptz,
  received_count integer not null default 0,
  inserted_count integer not null default 0,
  updated_count integer not null default 0,
  ignored_count integer not null default 0,
  error_count integer not null default 0,
  last_cursor text,
  error_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index sync_runs_user_account_started_idx
  on public.sync_runs(user_id, account_id, started_at desc);

create table public.sync_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  sync_run_id uuid not null references public.sync_runs(id) on delete cascade,
  batch_id text not null,
  status text not null default 'RUNNING' check (status in ('RUNNING', 'COMPLETED', 'FAILED')),
  result jsonb not null default '{}'::jsonb,
  error_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, batch_id)
);

create table public.sync_cursors (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cursor text,
  last_successful_sync_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.sync_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  range_from_utc timestamptz not null,
  range_to_utc timestamptz not null,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'CLAIMED', 'DONE', 'CANCELLED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index sync_requests_account_status_idx on public.sync_requests(account_id, status, created_at);

-- ---------- connector tokens ----------
create table public.connector_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  token_prefix text not null,
  token_hash text not null unique,
  label text,
  is_active boolean not null default true,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index connector_tokens_one_active_per_account_idx
  on public.connector_tokens(account_id) where is_active;

create index connector_tokens_user_idx on public.connector_tokens(user_id);

-- ---------- account events ----------
create table public.account_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  source_ticket bigint not null,
  event_type text not null,
  amount numeric(20, 8) not null default 0,
  time_utc timestamptz not null,
  currency text,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (account_id, source_ticket)
);

create index account_events_account_time_idx on public.account_events(account_id, time_utc desc);

-- ---------- AI reports ----------
create table public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_ids uuid[] not null default '{}',
  period_from date not null,
  period_to date not null,
  filters jsonb not null default '{}'::jsonb,
  model_id text not null,
  prompt_version text not null,
  report jsonb,
  coverage jsonb not null default '{}'::jsonb,
  usage jsonb not null default '{}'::jsonb,
  status text not null check (status in ('COMPLETED', 'FAILED')),
  error_message text,
  created_at timestamptz not null default now()
);

create index ai_reports_user_created_idx on public.ai_reports(user_id, created_at desc);

-- ---------- updated_at triggers ----------
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger accounts_updated_at before update on public.accounts for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();
create trigger deals_updated_at before update on public.deals for each row execute function public.set_updated_at();
create trigger positions_updated_at before update on public.positions for each row execute function public.set_updated_at();
create trigger journals_updated_at before update on public.journals for each row execute function public.set_updated_at();
create trigger sync_runs_updated_at before update on public.sync_runs for each row execute function public.set_updated_at();
create trigger sync_batches_updated_at before update on public.sync_batches for each row execute function public.set_updated_at();
create trigger sync_cursors_updated_at before update on public.sync_cursors for each row execute function public.set_updated_at();
create trigger sync_requests_updated_at before update on public.sync_requests for each row execute function public.set_updated_at();

-- ---------- ownership enforcement for links ----------
create or replace function public.enforce_journal_link_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.journals j
    where j.id = new.journal_id and j.user_id = new.user_id
  ) then
    raise exception 'journal_tag_links journal does not belong to user';
  end if;
  if not exists (
    select 1 from public.journal_tags t
    where t.id = new.tag_id and t.user_id = new.user_id
  ) then
    raise exception 'journal_tag_links tag does not belong to user';
  end if;
  return new;
end;
$$;

create trigger journal_tag_links_ownership
  before insert or update on public.journal_tag_links
  for each row execute function public.enforce_journal_link_ownership();

-- ---------- profile bootstrap and suggested tags ----------
create or replace function public.seed_default_tags(p_user_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.journal_tags (user_id, name, normalized_name, is_suggested)
  values
    (p_user_id, 'MSNR', 'msnr', true),
    (p_user_id, 'ICT', 'ict', true),
    (p_user_id, 'OB', 'ob', true),
    (p_user_id, 'OCL', 'ocl', true),
    (p_user_id, 'FVG', 'fvg', true),
    (p_user_id, 'BB', 'bb', true),
    (p_user_id, 'Supply', 'supply', true),
    (p_user_id, 'Demand', 'demand', true)
  on conflict (user_id, normalized_name) do nothing;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  )
  on conflict (id) do nothing;
  perform public.seed_default_tags(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

select public.seed_default_tags(id) from public.profiles;

-- ---------- grants ----------
revoke all on public.profiles, public.accounts, public.account_snapshots, public.orders, public.deals,
  public.positions, public.position_deals, public.journals, public.journal_tags, public.journal_tag_links,
  public.sync_runs, public.sync_batches, public.sync_cursors, public.sync_requests,
  public.connector_tokens, public.account_events, public.ai_reports from anon;

grant select, insert, update, delete on public.profiles, public.account_snapshots, public.orders, public.deals,
  public.positions, public.position_deals, public.journals, public.journal_tags, public.journal_tag_links,
  public.sync_runs, public.sync_batches, public.sync_cursors, public.sync_requests,
  public.account_events, public.ai_reports to authenticated;

revoke all on public.profiles from authenticated;
grant select, insert, update on public.profiles to authenticated;

-- source_login is intentionally not readable or writable by browser roles.
revoke all on public.accounts from authenticated;
grant select (id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at)
  on public.accounts to authenticated;
grant insert (id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled)
  on public.accounts to authenticated;
grant update (alias, broker, server, login_masked, currency, platform, is_enabled)
  on public.accounts to authenticated;
grant delete on public.accounts to authenticated;

-- connector tokens are managed only through the server API; never expose token_hash.
revoke all on public.connector_tokens from authenticated;
grant select (id, user_id, account_id, token_prefix, label, is_active, last_used_at, revoked_at, created_at)
  on public.connector_tokens to authenticated;

grant all on public.profiles, public.accounts, public.account_snapshots, public.orders, public.deals,
  public.positions, public.position_deals, public.journals, public.journal_tags, public.journal_tag_links,
  public.sync_runs, public.sync_batches, public.sync_cursors, public.sync_requests,
  public.connector_tokens, public.account_events, public.ai_reports to service_role;

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.account_snapshots enable row level security;
alter table public.orders enable row level security;
alter table public.deals enable row level security;
alter table public.positions enable row level security;
alter table public.position_deals enable row level security;
alter table public.journals enable row level security;
alter table public.journal_tags enable row level security;
alter table public.journal_tag_links enable row level security;
alter table public.sync_runs enable row level security;
alter table public.sync_batches enable row level security;
alter table public.sync_cursors enable row level security;
alter table public.sync_requests enable row level security;
alter table public.connector_tokens enable row level security;
alter table public.account_events enable row level security;
alter table public.ai_reports enable row level security;

-- profiles
create policy profiles_owner_select on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_owner_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy profiles_owner_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- accounts
create policy accounts_owner_all on public.accounts for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- account-scoped tables with parent ownership verification
create policy account_snapshots_owner_all on public.account_snapshots for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy orders_owner_all on public.orders for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy deals_owner_all on public.deals for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy positions_owner_all on public.positions for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy account_events_owner_all on public.account_events for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy position_deals_owner_all on public.position_deals for all to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.positions p where p.id = position_id and p.user_id = auth.uid())
    and exists (select 1 from public.deals d where d.id = deal_id and d.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.positions p where p.id = position_id and p.user_id = auth.uid())
    and exists (select 1 from public.deals d where d.id = deal_id and d.user_id = auth.uid())
  );

create policy journals_owner_all on public.journals for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.positions p where p.id = position_id and p.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.positions p where p.id = position_id and p.user_id = auth.uid()));

create policy journal_tags_owner_all on public.journal_tags for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy journal_tag_links_owner_all on public.journal_tag_links for all to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.journals j where j.id = journal_id and j.user_id = auth.uid())
    and exists (select 1 from public.journal_tags t where t.id = tag_id and t.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.journals j where j.id = journal_id and j.user_id = auth.uid())
    and exists (select 1 from public.journal_tags t where t.id = tag_id and t.user_id = auth.uid())
  );

create policy sync_runs_owner_all on public.sync_runs for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy sync_batches_owner_all on public.sync_batches for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy sync_cursors_owner_all on public.sync_cursors for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy sync_requests_owner_all on public.sync_requests for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy connector_tokens_owner_select on public.connector_tokens for select to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()));

create policy ai_reports_owner_all on public.ai_reports for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Internal trigger/helper functions must not be callable through the Data API.
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.enforce_journal_link_ownership() from public, anon, authenticated;
revoke execute on function public.seed_default_tags(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
