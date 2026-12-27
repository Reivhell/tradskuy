# Tradskuy

Private, read-only trading journal for MetaTrader 5 accounts. Tradskuy imports trading history, reconstructs positions (including partial closes), computes performance deterministically in the backend, and lets the user record entry reasons, setup tags, and evaluations. AI review is optional and never the source of trading facts.

Tradskuy never places, modifies, closes, or cancels orders.

## Stack

- Frontend: Vite + React + TypeScript + Tailwind CSS v4
- API: Vercel Functions on the Bun runtime (`api/index.ts`, single pathname router) with `decimal.js` and `zod`
- Database and auth: Supabase Postgres + Supabase Auth (Google OAuth and email/password) + Row Level Security
- MT5 connector: Python run on Windows with the installed MT5 terminal, read-only
- AI: OpenRouter, called only on user request

## Repository layout

```text
tradskuy/
├── api/
│   ├── index.ts              # all API routes
│   └── lib/                  # money, time, metrics, calendar, ingestion, auth, OpenRouter
├── src/
│   ├── components/           # AppShell, shared UI states
│   ├── lib/                  # supabase, api client, auth, types, time/format helpers
│   ├── pages/                # Auth, Dashboard, Calendar, Trades, Trade Detail, Insights, Settings
│   └── styles/               # Tailwind entry and design tokens
├── connector/
│   ├── tradskuy_connector/   # read-only MT5 sync runner and CLI
│   ├── diagnostics/          # Phase 0A Windows probe
│   └── tests/                # connector unit + read-only audit tests
├── supabase/
│   ├── migrations/           # initial schema, RLS policies, triggers
│   └── tests/                # pgTAP RLS tests
├── tests/                    # Vitest API + frontend helper/UI tests
├── design/                   # verified reference design system, palette, typography
├── SUPABASE_SETUP.md         # step-by-step Supabase database + Google OAuth setup
├── PRODUCT.md
├── DESIGN.md
└── vercel.json
```

## Quick start

Prerequisites: Bun 1.3+ (tested with 1.3.14). Python 3.10+ only for the connector. A Supabase project and a deployed API (or a local Vercel dev server) are required for authenticated features.

```bash
bun install
cp .env.example .env
# fill Supabase browser values and server-only values
bun run dev
```

Browser-visible env vars live in `.env.local` for Vite:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_API_BASE_URL` (optional; defaults to same-origin `/api`)

Server-only Vercel env vars:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (legacy alias `SUPABASE_SERVICE_ROLE_KEY` accepted)
- `CONNECTOR_TOKEN_PEPPER`
- `OPENROUTER_API_KEY` (optional until AI Insights is used)
- `OPENROUTER_DEFAULT_MODEL`
- `OPENROUTER_ALLOWED_MODELS`

Never put server secrets in `VITE_*` variables.

### Scripts

| Script | Action |
|---|---|
| `bun run dev` | Vite dev server (Bun runtime) |
| `bun run build` | Production frontend build to `dist/` |
| `bun run preview` | Preview the built frontend |
| `bun run typecheck` | TypeScript check |
| `bun run lint` | ESLint |
| `bun run test` | Vitest API + frontend tests |
| `bun run test:api` | API tests only |
| `bun run test:connector` | Python connector unit tests |

Use `bun run test` (not `bun test`, which starts Bun's built-in test runner). Dependencies are locked in `bun.lock`; `package-lock.json` is not used.

## Supabase setup

Full step-by-step guide, including Google Cloud OAuth, Supabase redirect URLs, ready-to-import SQL, and backup/restore commands: [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md).

1. Create the Supabase project.
2. Apply all files in [`supabase/migrations/`](supabase/migrations) in order (`0001_initial_schema.sql`, `0002_harden_browser_grants.sql`, `0003_optimize_rls_and_fk_indexes.sql`) via the SQL Editor or `psql`. They create all tables, RLS policies, the `handle_new_user` trigger that bootstraps a profile and default tags for OAuth or email users, least-privilege browser grants, and optimized policy/index definitions.
3. Enable **Authentication → Providers → Google** with a Google Cloud OAuth Web Client. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Add `http://localhost:5173/**` and your production origin to Supabase **URL Configuration → Redirect URLs**, and set the Site URL to your production app URL.
5. Sign in once with the owner Google account, then disable new user signups (or restrict them with an Auth Hook) for this private MVP.
6. Run `supabase/tests/rls_test.sql` with pgTAP after schema changes. The 20-assertion suite passed against the linked Supabase project on 2026-12-27; it uses throwaway users inside a rolled-back transaction.
7. Configure backups/exports per the Supabase plan. The app also exposes a JSON export in Settings.

## Deploy to Vercel

1. Import the repository into Vercel (commit `bun.lock`).
2. Install command: `bun install --frozen-lockfile`; build command: `bun run build`; output directory: `dist` (also configured in `vercel.json`).
3. `api/index.ts` is the single function entrypoint; `vercel.json` sets `bunVersion: "1.x"` so Functions run on Bun, routes `/api/*` to the handler, and routes non-API paths to the SPA.
4. Add the server-only environment variables separately for Production, Preview, and Development.
5. Deploy a preview, verify `/api/health` and auth/API connectivity, then follow `DEPLOYMENT_RUNBOOK.md` before production. The Vercel Bun runtime is in Beta; see the runbook for runtime caveats.

## Windows connector

Read `connector/README.md` for configuration, token storage, scheduling, initial sync, backfill, and queue behavior.

- Run `python connector/diagnostics/probe_mt5.py` on a Windows machine with MT5 to prove read-only history access (Phase 0A). This proof has not been executed in the current environment.
- Connector tokens are created in Settings and shown once; store them in `TRADSKUY_CONNECTOR_TOKEN` or a restricted `token_file`.
- Re-sync is idempotent and never overwrites journal entries.

## Backup and export

- Settings → Export downloads the user's accounts, positions, executions, journals, sync runs, and AI reports as JSON.
- Journal notes live in separate tables from imported facts and are preserved across re-sync.
- Keep Supabase plan-appropriate backups enabled; verify restore behavior on the selected plan.

## Documentation

- `PRODUCT.md` — product scope, destinations, non-goals, status
- `DESIGN.md` — implemented visual system and reference deviations
- `PRODUCT_REQUIREMENTS.md` — product requirements baseline
- `ARCHITECTURE.md`, `DATA_MODEL.md`, `API_CONTRACT.md` — technical contracts
- `AI_AND_PRIVACY_POLICY.md` — AI data handling
- `QUALITY_AND_ACCEPTANCE.md` — quality plan and release checklist
- `README.md` — implemented app, setup, scripts, honest blockers
- `SUPABASE_SETUP.md` — database import, Google OAuth, redirect URLs, backup/export
- `DEPLOYMENT_RUNBOOK.md` — deployment and operations
- `IMPLEMENTATION_PHASES.md` — phase plan and completion reporting
- `design/DESIGN-SYSTEM.md`, `design/COLOR-PALETTE.md`, `design/TYPOGRAPHY.md` — verified reference design system
- `connector/README.md` — Windows connector guide

## Known outstanding items

- Phase 0A real MT5 read-only proof requires Windows + MT5 terminal + investor/read-only credentials.
- Live Supabase/Vercel/OpenRouter setup, Google OAuth login, and RLS SQL execution were not run in the local environment; follow `SUPABASE_SETUP.md` to configure them.
- Local visual screenshots at 360/390/768/1280/1440 and product-owner visual acceptance are pending.
- The later phases' completion reports must be read with these blockers recorded; do not treat the app as production-ready until the release checklist in `QUALITY_AND_ACCEPTANCE.md` passes.
# tradskuy
# tradskuy
