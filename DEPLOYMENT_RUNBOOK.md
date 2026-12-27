# Tradskuy — Deployment and Operations Runbook

## 1. Required services

- Git hosting repository;
- Vercel project connected to the repository;
- Supabase project;
- OpenRouter API key if AI Insights is enabled;
- Windows machine with MT5 terminal installed for synchronization.

## 2. Local development

Prerequisites:

- Bun 1.3+ (tested with 1.3.14);
- Python version compatible with the MetaTrader5 package;
- MT5 desktop terminal on Windows for connector development and tests.

Frontend/API:

```bash
bun install --frozen-lockfile
bun run dev
```

Production build check:

```bash
bun run typecheck
bun run lint
bun run test
bun run build
```

Scripts are defined in `package.json` and run tools with `bun --bun`. Dependencies are locked in `bun.lock`; do not introduce a `package-lock.json`.

Connector:

```powershell
cd connector
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m tradskuy_connector.sync_runner --once
```

Use a dedicated `requirements.txt` and pin tested versions after Phase 0.

## 3. Supabase setup

1. Create the project in the nearest practical region to the intended Vercel Functions region.
2. Apply `supabase/migrations/0001_initial_schema.sql`, `0002_harden_browser_grants.sql`, and `0003_optimize_rls_and_fk_indexes.sql` in order in the SQL Editor or with `psql` (already applied to the linked project via Supabase MCP).
3. Configure private authentication: enable Google OAuth in Supabase with a Google Cloud Web Client, set the authorized redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback`, and add the app origins to Supabase Redirect URLs. See `SUPABASE_SETUP.md`.
4. Sign in once with the owner Google account, then disable new user signups or restrict them with an Auth Hook.
5. Run RLS tests (`supabase/tests/rls_test.sql`, 20 assertions; passed against the linked project on 2026-12-27).
6. Create a non-production test user and confirm that a second identity cannot access the first user's data.
7. Configure production backups/export according to the selected Supabase plan and the user's risk tolerance.

Do not assume a free plan provides every backup/point-in-time recovery capability required for the user's data. Verify current plan behavior and keep a separate export path.

## 4. Vercel setup

1. Import the repository into Vercel with `bun.lock` committed.
2. Select the Vite framework preset if prompted.
3. Confirm install command: `bun install --frozen-lockfile` and build command: `bun run build` (configured in `vercel.json`; match them in Project Settings if the dashboard overrides them).
4. Confirm output directory: `dist`.
5. Confirm `bunVersion: "1.x"` in `vercel.json` is active so Vercel Functions run on Bun instead of Node.js. Do not add `engines.node` to `package.json`; it takes precedence over `bunVersion`.
6. Configure Vercel Functions region close to the Supabase project.
7. Add environment variables separately for Production, Preview, and Development.
8. Keep all server secrets unprefixed and server-only.
9. Deploy a preview and test authentication/API connectivity, including `/api/health`.
10. Promote to production only after the release checklist passes.

The Vercel Bun runtime is in Beta. It does not provide automatic source maps, bytecode caching, or request metrics for `node:http`/`node:https`; verify function logs and behavior on the preview deployment. Only `"1.x"` and `"1.4.x"` are valid `bunVersion` values; this project uses `"1.x"` (Bun 1.3.x).

Expected environment variables are listed in `ARCHITECTURE.md`. Vite `VITE_` variables are public and must contain no secret.

## 5. Connector setup on Windows

1. Install MT5 terminal and log in with read-only/investor credentials.
2. Verify terminal path and account identity.
3. Install the connector in a dedicated folder.
4. Configure API URL and connector token in a protected local configuration file or Windows credential storage.
5. Run a one-time sync and inspect sync logs.
6. Compare the imported result against MT5.
7. Enable incremental polling only after the one-time sync is correct.
8. Add a Windows Task Scheduler task after manual runs are stable.
9. Use a reasonable interval and bounded lookback; do not run multiple overlapping jobs for the same terminal/account.
10. If the terminal is offline, preserve previously imported data and show disconnected status.

## 6. Sync operations

### Normal incremental sync

- fetch after the last good cursor with a small overlap;
- send bounded batches;
- retry transient errors with backoff;
- deduplicate by source ticket;
- reconcile affected positions;
- update the cursor only after successful completion.

### Historical backfill

- request a date range;
- split into bounded batches;
- persist progress after each successful batch;
- allow restart from the last confirmed point;
- verify totals before marking the backfill complete.

### Recovery after connector failure

1. Check the Windows connector log.
2. Check MT5 terminal connection and read-only login.
3. Check API response code and Vercel function logs.
4. Confirm whether the last batch committed before retrying.
5. Retry using the same batch ID where applicable.
6. Verify that the cursor did not advance past missing data.
7. Reconcile affected positions and compare the statement sample.

## 7. Secrets and rotation

- Rotate connector tokens if the Windows machine is lost or the token may be exposed.
- Revoke unused connector tokens.
- Rotate OpenRouter keys if exposed.
- Never paste secrets into source control, issue descriptions, AI prompts, screenshots, or frontend code.
- Remove secrets from logs before sharing diagnostics.

## 8. Monitoring

Monitor:

- last successful sync per account;
- connector disconnected duration;
- failed batch count;
- imported/updated/ignored deal counts;
- reconciliation errors;
- Vercel function errors/timeouts;
- Supabase database usage and storage;
- OpenRouter request failures/quotas.

A healthy UI should continue to display previously synced data if MT5 or OpenRouter is unavailable.

## 9. Launch order

1. Preview deployment with no real account data.
2. RLS and access tests.
3. Limited date-range real MT5 sync.
4. Statement reconciliation.
5. Journal persistence test through re-sync.
6. Enable full history backfill.
7. Enable scheduled connector sync.
8. Enable AI Insights after privacy review.
