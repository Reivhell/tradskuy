-- Optimize RLS auth checks with initplans and cover foreign keys used by cascades/lookups.

alter policy account_events_owner_all on public.account_events
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy account_snapshots_owner_all on public.account_snapshots
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy accounts_owner_all on public.accounts
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy ai_reports_owner_all on public.ai_reports
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy connector_tokens_owner_select on public.connector_tokens
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy deals_owner_all on public.deals
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy journal_tag_links_owner_all on public.journal_tag_links
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.journals j where j.id = journal_id and j.user_id = (select auth.uid()))
    and exists (select 1 from public.journal_tags t where t.id = tag_id and t.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.journals j where j.id = journal_id and j.user_id = (select auth.uid()))
    and exists (select 1 from public.journal_tags t where t.id = tag_id and t.user_id = (select auth.uid()))
  );

alter policy journal_tags_owner_all on public.journal_tags
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy journals_owner_all on public.journals
  using (user_id = (select auth.uid()) and exists (select 1 from public.positions p where p.id = position_id and p.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.positions p where p.id = position_id and p.user_id = (select auth.uid())));

alter policy orders_owner_all on public.orders
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy position_deals_owner_all on public.position_deals
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.positions p where p.id = position_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.deals d where d.id = deal_id and d.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.positions p where p.id = position_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.deals d where d.id = deal_id and d.user_id = (select auth.uid()))
  );

alter policy positions_owner_all on public.positions
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy profiles_owner_insert on public.profiles
  with check (id = (select auth.uid()));

alter policy profiles_owner_select on public.profiles
  using (id = (select auth.uid()));

alter policy profiles_owner_update on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy sync_batches_owner_all on public.sync_batches
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy sync_cursors_owner_all on public.sync_cursors
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy sync_requests_owner_all on public.sync_requests
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

alter policy sync_runs_owner_all on public.sync_runs
  using (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = (select auth.uid())));

create index account_events_user_id_idx on public.account_events(user_id);
create index account_snapshots_user_id_idx on public.account_snapshots(user_id);
create index deals_user_id_idx on public.deals(user_id);
create index journal_tag_links_user_id_idx on public.journal_tag_links(user_id);
create index orders_user_id_idx on public.orders(user_id);
create index position_deals_user_id_idx on public.position_deals(user_id);
create index sync_batches_user_id_idx on public.sync_batches(user_id);
create index sync_batches_sync_run_id_idx on public.sync_batches(sync_run_id);
create index sync_cursors_user_id_idx on public.sync_cursors(user_id);
create index sync_requests_user_id_idx on public.sync_requests(user_id);
create index sync_runs_account_id_idx on public.sync_runs(account_id);
