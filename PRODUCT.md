# Tradskuy — Product Overview

**Tradskuy** is a private, read-only trading journal for MT5 accounts. It combines factual trading history imported from MT5 with user-written journal notes, deterministic performance metrics, and optional AI reviews.

## Principles

- Read-only: no order placement, modification, closing, or cancellation anywhere in the app or connector.
- Imported facts and user journal are stored separately; re-sync never erases journal notes.
- All timestamps are stored in UTC and displayed/aggregated in `Asia/Makassar` (WITA).
- Metrics are computed deterministically on the backend using decimal-safe arithmetic; AI never computes or invents trading facts.
- Never silently sum different currencies. Mixed-currency ranges report per-currency results or refuse combined totals.
- Multi-account data is owner-scoped; every exposed table has Row Level Security.
- No charts, equity curve, sparklines, or decorative mini-charts in the MVP.

## Destinations

Authenticated routes (Google/email login and password recovery are the only public auth screens):

1. **Dashboard** — period/account scope, net realized PnL, win rate, total trades, profit factor, drawdown availability, balance/equity/floating snapshots, recent trades, sync status. Mixed currencies shown per currency.
2. **Calendar** — WITA month grid (Monday-first), daily PnL, trade counts, symbols; day detail with positions. Mixed-currency days/months hide combined PnL and explain why.
3. **Trades** — filterable (account, symbol, side, result, journal status, tag, date), sortable, cursor-paginated list with open/closed distinction.
4. **Trade Detail + Journal** — imported position facts, financial components, executions timeline, and editable journal fields (session, setup/tags, custom tags, entry reason, evaluation, mistakes).
5. **AI Insights** — choose period/accounts/symbols/tags/journal inclusion/model; generate an OpenRouter review from backend-supplied metrics; store report history; handle failures and mixed-currency blocks gracefully.
6. **Settings** — profile/default model, trading accounts, connector tokens (one-time display, rotate, revoke), sync status and backfill queue, JSON export, password recovery, sign out.

## Data and AI

- Imported entities: accounts, positions, executions/deals, snapshots, sync runs, sync requests.
- User entities: journals, tags, profile, connector tokens, AI reports.
- Connector authentication uses a hashed token scoped to one account; browser sessions cannot use connector tokens.
- AI requests send only the selected period/scope metrics, selected open journal fields when requested, and no credentials or connector tokens. Responses are schema-validated and stored as failed reports when invalid.
- Rate limit: 10 AI reviews per hour per user.

## Non-goals

- Trade execution or broker automation
- Charts, equity curves, or sparklines
- Public registration, teams, social features, paid subscriptions
- Storing broker passwords or raw unsanitized MT5 payloads

## Implementation status

Implemented in this repository: frontend, API, Supabase migration + RLS policies/pgTAP tests, Windows connector, unit tests, and design documentation.

Not yet proven in this environment: Phase 0A real MT5 connection on Windows, live deployment on Vercel/Supabase/OpenRouter, RLS SQL execution against Postgres, local screenshots and product-owner visual acceptance. See `README.md` and `QUALITY_AND_ACCEPTANCE.md`.
