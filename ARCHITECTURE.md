# Tradskuy — Technical Architecture

## 1. Architecture decision

Use a lightweight, static-first frontend with a serverless TypeScript API and a managed PostgreSQL database.

| Layer | Decision | Reason |
|---|---|---|
| Frontend | Vite + React + TypeScript | Fast development and optimized static output |
| CSS | Tailwind CSS v4 | Utility styling compiled at build time |
| UI primitives | Selective shadcn/ui + Radix primitives where useful | Avoid a large visual framework while retaining accessible controls |
| Icons | Lucide React | Consistent, small icon set |
| Routing | React Router | Simple client-side routes for a Vite SPA |
| API | Vercel Functions, Bun + TypeScript | Same language as frontend; no separate server to maintain; Bun runtime via `bunVersion` |
| Database | Supabase PostgreSQL | Managed relational database with migrations and RLS |
| Authentication | Supabase Auth | Google OAuth + email/password; JWT identity integrated with database authorization |
| MT5 connector | Python + MetaTrader5 package on Windows | The MT5 Python integration communicates with a local terminal |
| AI | OpenRouter through backend | Provider secret stays server-side; model selection can change |

Do not introduce Next.js, NestJS, a separate Express server, Hono, Prisma, Drizzle, Redis, a message broker, Docker, or a chart library in the MVP unless a specific measured requirement justifies it.

## 2. Runtime topology

### Cloud

- Vercel serves the Vite static build.
- Vercel Functions expose the private application API and connector ingestion endpoints.
- Supabase provides Postgres and Auth.
- OpenRouter is called server-to-server from Vercel Functions.

### Windows connector

- A Python process runs on the user's Windows machine.
- It connects to an already installed/running MT5 terminal.
- It reads account state, open positions, active orders, historical orders, and historical deals.
- It normalizes and sends batches to the Tradskuy API over HTTPS.
- It never exposes any trade execution method.
- It can run manually first, then as a Windows Task Scheduler job after stable operation is proven.

The application dashboard remains accessible from the cloud while Windows is offline. New MT5 data is not synchronized while the connector or its MT5 terminal is offline.

## 3. Data flow

1. User signs in through Supabase Auth.
2. Browser obtains a user-scoped session and calls the Tradskuy API.
3. Vercel API verifies the user JWT and applies ownership checks.
4. Windows connector authenticates with a dedicated connector token, not with the user's browser token.
5. Connector fetches a bounded date range and sends a batch with a stable batch ID and source tickets.
6. API validates the connector identity, validates payload shape, normalizes source fields, and writes source records using unique constraints/upserts.
7. Reconciliation rebuilds affected position lifecycles from their deals.
8. Backend recomputes affected aggregates and sync status.
9. Browser reads data through authenticated endpoints or through a user-scoped Supabase client protected by RLS.
10. On explicit user action, API builds a minimal AI context and calls OpenRouter.

## 4. Authentication and trust boundaries

### Browser

- May contain the Supabase publishable/anon key and public project URL.
- Must never contain Supabase secret/service-role keys, OpenRouter keys, connector secrets, or broker passwords.
- All exposed database tables must have RLS enabled.

### Application API

- Verify Supabase user JWTs for user-facing routes.
- Use a server-side Supabase secret key only in server environment variables when administrative ingestion is needed.
- Validate ownership before every privileged database action; a server secret bypasses RLS and therefore requires explicit authorization checks.
- Validate all inputs with schemas before writing to the database.

### Connector

- Use a dedicated random connector token, stored hashed on the server and stored in the Windows machine's protected local configuration.
- Allow token rotation/revocation.
- Scope token to a specific user and permitted account profile(s).
- Do not include Supabase secret keys in the connector.
- Do not upload broker passwords or credentials to Tradskuy.

### MT5

- Use investor/read-only access where supported.
- Read source objects only.
- Prohibit `order_send`, order modification, close-position, or equivalent execution commands in connector code.

## 5. Suggested code organization

```text
api/
  index.ts                 # One API entrypoint; routes by pathname
  lib/
    auth.ts
    connector-auth.ts
    db.ts
    errors.ts
    validation.ts
    metrics.ts
    reconciliation.ts
    openrouter.ts

src/
  app/
    App.tsx
    router.tsx
  components/
    layout/
    data-display/
    forms/
    feedback/
  features/
    dashboard/
    calendar/
    trades/
    journal/
    insights/
    settings/
  lib/
    api-client.ts
    supabase-browser.ts
    format.ts
    timezone.ts
  styles/
    index.css
    tokens.css

connector/
  tradskuy_connector/
    mt5_client.py
    normalize.py
    transport.py
    sync_runner.py
    config.py
  tests/

supabase/
  migrations/
  tests/
```

Keep the Vercel API as one or a small number of route handlers rather than producing a function for every tiny endpoint. Keep route modules and shared services outside the function entrypoint.

## 6. API deployment model

Use Bun/TypeScript Vercel Functions configured with `bunVersion: "1.x"` in `vercel.json`. A single `/api/index.ts` handler routes related endpoints by URL and method using the Node-compatible request/response signature supported by the Bun runtime. Keep functions short and bounded. For history imports, use small batches and a resumable cursor; do not attempt an unbounded full-history import in one invocation.

Local tooling and builds also run through Bun (`bun.lock` is the only JavaScript lockfile; `package.json` scripts invoke tools with `bun --bun`).

The Windows connector owns scheduling and retries. Vercel does not need to host a permanent MT5 polling worker.

## 7. Environment variables

### Vercel server-only

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (or the current Supabase server-side secret key name used by the project)
- `OPENROUTER_API_KEY`
- `OPENROUTER_DEFAULT_MODEL`
- `CONNECTOR_TOKEN_PEPPER` or another server-only token validation secret

### Vite public

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_API_BASE_URL` only if not using same-origin `/api`

Never prefix a secret with `VITE_`; Vite exposes prefixed values to browser code at build time.

### Windows connector local configuration

- MT5 terminal path or terminal selection;
- account alias/profile identifier;
- connector token;
- API base URL;
- sync range/cursor configuration.

Do not store the broker's main trading password in this file. Prefer using the logged-in MT5 terminal with read-only credentials.

## 8. Deployment regions and latency

Select a Vercel Function region close to the Supabase database region. Confirm the actual Supabase project region and use the matching/nearest supported Vercel region. Avoid routing data through a distant default region unnecessarily.

## 9. Free-tier and operational constraints

Free-tier quotas are not a design guarantee. Implement:

- bounded import batches;
- pagination for trade history;
- incremental sync cursors;
- backoff for rate limits and transient network failures;
- AI request quotas and graceful model-unavailable states;
- user-visible sync status;
- database export/backup process;
- a manual resync by date range.

Do not use serverless functions for infinite polling or long-lived MT5 connectivity.

## 10. Architecture decision gates

- Do not proceed past Phase 0 until investor/read-only MT5 access exposes the required history.
- Do not add a dedicated backend server unless measured limits make Vercel Functions unsuitable.
- Do not add ORM/query-builder dependencies unless SQL volume or maintainability demonstrably requires one.
- Do not add charts to the MVP.
- Do not move broker credentials into cloud storage.
