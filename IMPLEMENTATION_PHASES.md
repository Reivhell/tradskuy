# Tradskuy — Step-by-Step Implementation Phases

Follow these phases in order. Each phase ends with a gate. Do not build the full UI before proving that the intended MT5 account exposes usable read-only history.

## Phase 0 — Feasibility and visual-reference capture

**Goal:** remove the two largest unknowns before committing to the full build: MT5 data access and the visual direction.

### 0A. MT5 proof of connection

1. Install/update the official MetaTrader 5 desktop terminal on the Windows machine.
2. Log in to the target account with investor/read-only access, not the main trading password.
3. Confirm terminal connection and account identity from the terminal.
4. Install a supported Python version and the MetaTrader5 Python package.
5. Write a tiny diagnostic script that initializes the installed terminal and reads `account_info()`.
6. Read open positions with `positions_get()` and active orders with `orders_get()`.
7. Read a known closed-history date range with `history_orders_get()` and `history_deals_get()`.
8. Confirm that fields needed for position reconstruction are present: ticket, position identifier, entry/exit classification, symbol, side/type, volume, price, timestamp, profit, commission, swap, and fee where supplied.
9. Compare a small sample against MT5 History/Account Statement. Include at least one multi-deal position and one partial close if possible.
10. Save redacted sample payloads as connector fixtures. Remove logins and any private identifiers that are not needed for tests.
11. Repeat using every intended account type/server. Do not assume one account's history behavior proves another's.

### 0B. Visual-reference capture

1. Open the exact Impeccable URL supplied in `DESIGN_SYSTEM.md` in a normal browser.
2. Capture screenshots at 1440px desktop and 390px mobile widths, if the page supports both.
3. Record colors, typography, spacing, radii, borders, navigation, card/table treatment, and interaction states.
4. Save the visual findings in `DESIGN.md` and update `DESIGN_SYSTEM.md`.
5. Build no full page until the product owner accepts the visual extraction.

### Deliverables

- MT5 diagnostic output and sanitized fixture set;
- an account compatibility note;
- a go/no-go decision for the selected MT5 access path;
- a verified visual reference record.

### Gate

**GO** only when target investor/read-only access returns the history fields needed for correct trade reconstruction and a visual reference has been inspected. If MT5 data is incomplete, stop and investigate before building analytics. If the gallery page cannot be opened by the implementer, request a screenshot rather than fabricating a visual specification.

## Phase 1 — Repository and frontend foundation

**Goal:** establish a clean, fast Vite application with the approved design system.

1. Create a Git repository named `tradskuy`.
2. Create a Vite React TypeScript project.
3. Add Tailwind CSS v4 using the official Vite plugin.
4. Add React Router.
5. Add Lucide React.
6. Add Supabase JS client.
7. Add a small validation library for API inputs if needed; keep dependencies minimal.
8. Add shadcn/ui primitives only when required by real screens.
9. Establish `src/app`, `src/components`, `src/features`, `src/lib`, and `src/styles` folders.
10. Create `PRODUCT.md` and `DESIGN.md` from the approved product and visual direction.
11. Implement application shell, navigation, typography, color tokens, buttons, inputs, tables, statuses, and responsive containers.
12. Implement login/recovery screens and protected route behavior.
13. Add route placeholders for all six destinations, but do not populate them with fake product metrics.
14. Confirm `bun run build` produces the Vite `dist` output and preview deployment works on Vercel.
15. Add lint/typecheck/build scripts and a basic component smoke test.

### Deliverables

- working frontend shell;
- verified visual tokens and responsive primitives;
- authentication route structure;
- successful Vercel preview deployment.

### Gate

No major console errors, no page overflow at defined breakpoints, and visual shell accepted against the reference.

## Phase 2 — Supabase project, schema, and access control

**Goal:** create the data foundation before syncing live records.

1. Create a Supabase project in a region close to the intended Vercel Function region.
2. Configure Supabase Auth for a private single-owner app; disable public signup unless explicitly needed.
3. Create SQL migrations for profiles, accounts, snapshots, orders, deals, positions, journals, tags, sync runs, cursors, connector tokens, account events, and AI reports.
4. Add unique constraints for source tickets and position identifiers.
5. Add indexes required by known list/filter queries.
6. Enable RLS on every exposed table.
7. Add per-table policies based on `auth.uid()` and ownership.
8. Add RLS tests for both allowed owner access and denied unrelated-user access.
9. Configure frontend with only Supabase URL and publishable key.
10. Configure Vercel server-side Supabase secret key as a secret environment variable.
11. Test login, logout, expired session, route guard, and account ownership.
12. Seed only structural reference data, not fake trading performance.

### Deliverables

- versioned SQL migrations;
- RLS policies and automated policy tests;
- working authentication;
- empty but usable account/settings surfaces.

### Gate

RLS tests pass. A second test identity cannot read or mutate the first identity's data. No privileged Supabase key is visible in the frontend bundle.

## Phase 3 — MT5 Windows connector

**Goal:** create a safe, retryable importer without any trade execution capability.

1. Create a separate Python project under `connector/`.
2. Keep MT5 terminal access code isolated in `mt5_client.py`.
3. Implement connection initialization and shutdown with clear error handling.
4. Implement read functions for account info, positions, active orders, history orders, and history deals.
5. Normalize timestamps, numeric precision, enums, symbols, and entry/exit values.
6. Preserve a raw source payload alongside normalized fields.
7. Implement date-range backfill with bounded pages/batches.
8. Implement an incremental cursor with a small overlap window to catch delayed updates.
9. Generate stable sync run IDs and batch IDs so retry is safe.
10. Add local config loading and a safe secret-storage approach for the connector token.
11. Add structured logs with masked account identifiers. Do not log secrets or full credentials.
12. Add explicit connection, history, timeout, rate, and authorization errors.
13. Add tests using Phase 0 sanitized fixtures.
14. Audit the connector source to confirm no order placement, modification, or close method exists.
15. Run manually before creating a Windows Task Scheduler job.

### Deliverables

- install/run instructions for Windows;
- connector configuration template;
- sample sanitized sync batch;
- automated tests for normalization and retry identity;
- evidence that connector is read-only.

### Gate

Connector can repeatedly fetch the same historical range without changing its normalized output or exposing credentials. No trade execution method is present.

## Phase 4 — Backend ingestion and reconciliation

**Goal:** receive MT5 batches, deduplicate them, and reconstruct positions accurately.

1. Create the Vercel API entrypoint and shared route modules.
2. Add user JWT verification for application routes.
3. Add connector token authentication for ingestion routes.
4. Hash connector tokens at rest; scope each token to an owner and permitted account(s).
5. Validate batch payloads and enforce request-size limits.
6. Upsert deals by `(account_id, source_ticket)`.
7. Upsert orders by `(account_id, source_ticket)`.
8. Store account snapshots and non-trading balance events separately.
9. Reconcile all touched position identifiers using the complete known deal set.
10. Support additional entry, partial close, final close, `INOUT`, and `OUT_BY` behavior found in real fixtures.
11. Keep journals isolated from the reconciliation transaction.
12. Advance the sync cursor only after all batch writes/reconciliation succeed.
13. Record sync-run counts and errors.
14. Add retry-safe completion and backfill flows.
15. Compare the reconstructed output with MT5 statement samples.

### Deliverables

- ingestion API;
- connector-token lifecycle;
- deduplicated source tables;
- reconciled position table;
- detailed sync logs;
- statement comparison report.

### Gate

Repeated sync does not add duplicates; a failed batch does not advance the cursor; partial close reconstruction matches the MT5 sample; journal rows are unchanged after re-sync.

## Phase 5 — Deterministic analytics and dashboard

**Goal:** compute the metrics and account snapshots that every view depends on.

1. Implement one shared backend metrics module.
2. Define closed-trade inclusion rules and breakeven policy.
3. Implement net realized PnL from profit, commission, swap, and fee.
4. Exclude deposit/withdrawal/credit/balance correction events from trade PnL.
5. Implement win/loss/breakeven counts, win rate, profit factor, and net PnL.
6. Implement drawdown only with a clearly documented data series; show unavailable when source data is insufficient.
7. Implement WITA conversion for grouping and display.
8. Build Dashboard using statistics and recent trades only. Do not add a chart.
9. Add account-scope and date-range filters.
10. Add account snapshot freshness and sync state.
11. Verify totals against hand-calculated fixtures and an MT5 statement sample.

### Deliverables

- tested metrics service;
- dashboard KPI blocks;
- account snapshot area;
- recent trade list;
- sync status display.

### Gate

Dashboard totals match statement-derived expected values within documented precision. All pages use the same metrics service and definitions.

## Phase 6 — Calendar, Trades, and Journal

**Goal:** complete the daily review workflow.

1. Implement calendar month navigation with Monday-first layout.
2. Aggregate closed positions by WITA close date.
3. Display daily PnL, trade count, and symbols.
4. Make a selected date open its matching positions.
5. Implement paginated Trades list with account, symbol, side, result, tag, and journal-status filters.
6. Implement Trade Detail with normalized position values and execution timeline.
7. Implement journal entry reason and evaluation forms.
8. Implement setup tags and user-created tags.
9. Display imported fields as read-only and journal fields as editable.
10. Protect journals from sync reconciliation.
11. Implement empty, missing-journal, loading, and save-error states.
12. Test on phone and desktop widths.

### Deliverables

- functional calendar;
- searchable/filterable trades history;
- trade detail and execution timeline;
- manual journal and tag editing.

### Gate

Calendar sum equals the sum of positions shown for that date. Trades list and detail are consistent. Journal persists after a full historical re-sync.

## Phase 7 — AI Insights and OpenRouter

**Goal:** add useful, evidence-grounded review without compromising data integrity or privacy.

1. Add server-only OpenRouter configuration.
2. Add an allowlist/configuration for model IDs and a default model.
3. Add a review request form with period, account, symbol, and setup filters.
4. Create a backend analysis context from deterministic metrics.
5. Include journal reasons/evaluations only where supplied and selected.
6. Include coverage metadata, such as number of trades with missing reason.
7. Define a structured output schema for review sections.
8. Validate model output before saving.
9. Store report, model ID, prompt version, period, and usage metadata.
10. Add rate-limit and quota handling.
11. Add a clear message when no valid journal data exists.
12. Confirm AI cannot update source trades, metrics, journal fields, or sync cursor.

### Deliverables

- OpenRouter adapter;
- saved AI reports;
- report history;
- quota/model unavailable states;
- privacy-reviewed prompt construction.

### Gate

AI report numbers match backend metrics. The report does not invent reasons for trades with missing journals. Provider failure does not break Dashboard, Calendar, Trades, or Journal.

## Phase 8 — Security, quality, and launch

**Goal:** harden the product and launch the private deployment.

1. Run end-to-end tests for login, account setup, connector token, sync, dashboard, calendar, trades, journal, and AI review.
2. Run RLS policy tests for every exposed table.
3. Test cross-user access denial.
4. Scan frontend build output for exposed server secrets.
5. Verify connector token rotation/revocation.
6. Verify no execution endpoint/function exists.
7. Test initial import, incremental import, overlapping history, retries, timeout, duplicate batches, and backfill.
8. Test WITA boundary cases around UTC date rollover.
9. Test negative/positive/zero PnL and accounts with different currencies.
10. Add export path and documented database backup procedure.
11. Configure production and preview environment variables separately.
12. Deploy to Vercel and verify Supabase region proximity.
13. Configure Windows Task Scheduler only after manual connector operation is stable.
14. Run a real account acceptance checklist with a limited date range before importing all history.
15. Record known limitations and recovery steps.

### Deliverables

- production deployment;
- connector install/run guide;
- tested backup/export process;
- acceptance report;
- incident/recovery notes.

### Gate

All MVP success criteria in `PRODUCT_REQUIREMENTS.md` and `QUALITY_AND_ACCEPTANCE.md` pass. Do not call the product production-ready while partial-close accuracy, ownership isolation, or journal persistence is unverified.

## Suggested build order summary

| Order | Phase | Depends on |
|---:|---|---|
| 0 | Feasibility + visual capture | User's MT5 access and style reference |
| 1 | Frontend foundation | Phase 0 visual direction |
| 2 | Supabase schema + RLS | Phase 0 data findings |
| 3 | Windows connector | Phase 0 MT5 proof |
| 4 | Ingestion + reconciliation | Phases 2 and 3 |
| 5 | Metrics + Dashboard | Phase 4 |
| 6 | Calendar + Trades + Journal | Phases 4 and 5 |
| 7 | AI Insights | Phases 5 and 6 |
| 8 | Hardening + launch | All previous phases |
