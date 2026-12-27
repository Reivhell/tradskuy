-- Tradskuy RLS verification tests.
-- Run against a migrated Supabase/Postgres database with pgTAP available, or
-- execute the assertions as superuser while switching role/claim context.
-- These tests DO NOT seed fake trades; they use throwaway auth users and
-- clean up at the end.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(20);

-- Create two throwaway users. In Supabase local/staging, auth.users insert is allowed for admin roles.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', crypt('pw', gen_salt('bf')), now(), '{"provider":"google","providers":["google"]}', '{"full_name":"A Google User"}', now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-b@example.test', crypt('pw', gen_salt('bf')), now(), '{"provider":"google","providers":["google"]}', '{"name":"B Google User"}', now(), now())
on conflict (id) do nothing;

insert into public.accounts (id, user_id, alias, currency)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'A main', 'USD'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'B main', 'USD')
on conflict (id) do nothing;

insert into public.deals (id, user_id, account_id, source_ticket, position_identifier, time_utc, symbol, deal_type, entry_type, volume, price, profit)
values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1, 10, now(), 'XAUUSD', 'BUY', 'IN', 1, 2000, 0),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 1, 10, now(), 'EURUSD', 'SELL', 'IN', 1, 1.1, 0)
on conflict (id) do nothing;

insert into public.positions (id, user_id, account_id, source_position_id, symbol, side, opened_at_utc, status, net_realized_pnl)
values
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 10, 'XAUUSD', 'BUY', now(), 'OPEN', 0),
  ('99999999-9999-4999-8999-999999999999', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 10, 'EURUSD', 'SELL', now(), 'OPEN', 0)
on conflict (id) do nothing;

insert into public.journals (id, user_id, position_id, entry_reason)
values
  ('12121212-1212-4121-8121-121212121212', '11111111-1111-4111-8111-111111111111', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'A note'),
  ('34343434-3434-4343-8343-343434343434', '22222222-2222-4222-8222-222222222222', '99999999-9999-4999-8999-999999999999', 'B note')
on conflict (position_id) do nothing;

-- Auth trigger bootstraps profiles from Google metadata and seeds suggested tags.
select is((select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111'), 'A Google User', 'profile bootstrap uses Google full_name metadata');
select is((select display_name from public.profiles where id = '22222222-2222-4222-8222-222222222222'), 'B Google User', 'profile bootstrap uses Google name metadata');
select is((select count(*) from public.journal_tags where user_id = '11111111-1111-4111-8111-111111111111'), 8::bigint, 'profile bootstrap seeds A suggested tags');
select is((select count(*) from public.journal_tags where user_id = '22222222-2222-4222-8222-222222222222'), 8::bigint, 'profile bootstrap seeds B suggested tags');

-- Every exposed table must have RLS enabled.
select ok(
  (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in (
     'profiles','accounts','account_snapshots','orders','deals','positions','position_deals',
     'journals','journal_tags','journal_tag_links','sync_runs','sync_batches','sync_cursors',
     'sync_requests','connector_tokens','account_events','ai_reports'
   )),
  'all exposed public tables have RLS enabled'
);
select is((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity), 0::bigint, 'no public table lacks RLS');

-- Anonymous access denied on core tables.
set local role anon;
select throws_ok('select count(*) from public.accounts', '42501', null, 'anon cannot read accounts');
select throws_ok('select count(*) from public.deals', '42501', null, 'anon cannot read deals');
select throws_ok('select count(*) from public.journals', '42501', null, 'anon cannot read journals');
reset role;

-- User A context.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

select is((select count(*) from public.accounts), 1::bigint, 'A sees only own account');
select is((select count(*) from public.deals), 1::bigint, 'A sees only own deal');
select is((select count(*) from public.positions), 1::bigint, 'A sees only own position');
select is((select count(*) from public.journals), 1::bigint, 'A sees only own journal');
select is((select alias from public.accounts limit 1), 'A main', 'A sees own alias');

-- User A cannot read hidden source_login or connector token hash via browser role.
select throws_ok('select source_login from public.accounts', '42501', null, 'browser role cannot read source_login');
select throws_ok('select token_hash from public.connector_tokens', '42501', null, 'browser role cannot read token_hash');

-- Cross-user writes are blocked.
select throws_ok(
  $$ insert into public.accounts (user_id, alias, currency) values ('22222222-2222-4222-8222-222222222222', 'spoof', 'USD') $$,
  '42501', null, 'A cannot create account for B'
);
select throws_ok(
  $$ insert into public.journals (user_id, position_id, entry_reason) values ('11111111-1111-4111-8111-111111111111', '99999999-9999-4999-8999-999999999999', 'cross') $$,
  '42501', null, 'A cannot journal on B position'
);
update public.journals set entry_reason = 'hacked' where user_id = '22222222-2222-4222-8222-222222222222';
select is((select count(*) from public.journals where user_id = '22222222-2222-4222-8222-222222222222'), 0::bigint, 'A cannot see B journals');

reset role;

select set_config('request.jwt.claims', '', true);
select is((select entry_reason from public.journals where id = '34343434-3434-4343-8343-343434343434'), 'B note', 'A cannot update B journal');

-- Cleanup fixture rows and users.
reset role;
delete from auth.users where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');

select * from finish();
rollback;
