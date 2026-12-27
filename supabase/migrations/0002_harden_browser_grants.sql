-- Supabase default privileges grant ALL on new public tables to anon/authenticated.
-- Replace those broad grants with explicit least-privilege browser grants.

revoke all on public.profiles, public.accounts, public.account_snapshots, public.orders, public.deals,
  public.positions, public.position_deals, public.journals, public.journal_tags, public.journal_tag_links,
  public.sync_runs, public.sync_batches, public.sync_cursors, public.sync_requests,
  public.connector_tokens, public.account_events, public.ai_reports from anon, authenticated;

grant select, insert, update, delete on public.account_snapshots, public.orders, public.deals,
  public.positions, public.position_deals, public.journals, public.journal_tags, public.journal_tag_links,
  public.sync_runs, public.sync_batches, public.sync_cursors, public.sync_requests,
  public.account_events, public.ai_reports to authenticated;

-- Profiles: no browser delete; deletion cascades from auth.users.
grant select, insert, update on public.profiles to authenticated;

-- source_login is intentionally not readable or writable by browser roles.
grant select (id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at)
  on public.accounts to authenticated;
grant insert (id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled)
  on public.accounts to authenticated;
grant update (alias, broker, server, login_masked, currency, platform, is_enabled)
  on public.accounts to authenticated;
grant delete on public.accounts to authenticated;

-- connector tokens are managed only through the server API; never expose token_hash.
grant select (id, user_id, account_id, token_prefix, label, is_active, last_used_at, revoked_at, created_at)
  on public.connector_tokens to authenticated;

-- Platform event-trigger helper must not be callable through the Data API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
