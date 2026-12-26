# Tradskuy — Data Model and Calculation Rules

This is the logical data model. Implement it as versioned SQL migrations. Use UUID primary keys for application entities and preserve MT5 ticket/identifier values as `BIGINT` where possible. Keep source payloads for traceability without making the raw JSON the only usable representation.

## 1. Entity overview

| Entity | Purpose | Important relationship |
|---|---|---|
| `profiles` | Private user profile/preferences | One per Supabase Auth user |
| `accounts` | MT5 account profiles | Belongs to one user |
| `account_snapshots` | Balance, equity, margin, free margin, floating PnL at sync time | Belongs to an account |
| `orders` | MT5 trading instructions | Unique by account + source order ticket |
| `deals` | MT5 execution/balance events | Unique by account + source deal ticket |
| `positions` | Reconstructed position lifecycle | Unique by account + MT5 position identifier |
| `position_deals` | Explicit deal-to-position association if needed | Links positions and deals |
| `journals` | User-authored reason, setup, evaluation | One current journal per position (or versioned if history is desired) |
| `journal_tags` | User-defined or seeded tag catalog | Owned by a user |
| `journal_tag_links` | Many-to-many journal/tag links | Belongs to a journal |
| `sync_runs` | Connector sync attempt metadata | Belongs to account/user |
| `sync_cursors` | Incremental history cursor and checkpoints | Belongs to account |
| `connector_tokens` | Hashed token metadata and scope | Belongs to user; scope to account(s) |
| `ai_reports` | Saved AI reviews | Belongs to user and period/account scope |
| `account_events` | Deposits, withdrawals, credits, balance corrections if imported | Belongs to account; excluded from trade PnL |

## 2. Recommended columns

### `accounts`

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL REFERENCES auth.users`
- `alias TEXT NOT NULL`
- `broker TEXT`
- `server TEXT`
- `login_masked TEXT`
- `source_login BIGINT` (server-only access; avoid exposing where unnecessary)
- `currency TEXT NOT NULL`
- `platform TEXT NOT NULL DEFAULT 'MT5'`
- `is_enabled BOOLEAN NOT NULL DEFAULT true`
- `last_sync_at TIMESTAMPTZ`
- `created_at`, `updated_at TIMESTAMPTZ`

Unique scope should prevent accidental duplicate profiles for the same user/server/login combination, while still allowing intentional aliases where the product owner decides.

### `deals`

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL`
- `account_id UUID NOT NULL REFERENCES accounts`
- `source_ticket BIGINT NOT NULL`
- `position_identifier BIGINT`
- `order_ticket BIGINT`
- `time_utc TIMESTAMPTZ NOT NULL`
- `symbol TEXT`
- `deal_type TEXT`
- `entry_type TEXT` (IN, OUT, INOUT, OUT_BY, or normalized equivalent)
- `volume NUMERIC`
- `price NUMERIC`
- `profit NUMERIC NOT NULL DEFAULT 0`
- `commission NUMERIC NOT NULL DEFAULT 0`
- `swap NUMERIC NOT NULL DEFAULT 0`
- `fee NUMERIC NOT NULL DEFAULT 0`
- `currency TEXT`
- `comment TEXT`
- `external_id TEXT`
- `raw_payload JSONB NOT NULL`
- `created_at`, `updated_at TIMESTAMPTZ`

Unique constraint: `(account_id, source_ticket)`.

### `orders`

Store the source order ticket, position identifier where present, setup/order type, symbol, requested volume, prices, SL/TP if provided by MT5, state, source timestamps, and `raw_payload JSONB`.

Unique constraint: `(account_id, source_ticket)`.

### `positions`

The row represents the reconstructed lifecycle, not one deal.

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL`
- `account_id UUID NOT NULL REFERENCES accounts`
- `source_position_id BIGINT NOT NULL`
- `symbol TEXT NOT NULL`
- `side TEXT NOT NULL CHECK (side IN ('BUY','SELL'))`
- `opened_at_utc TIMESTAMPTZ NOT NULL`
- `closed_at_utc TIMESTAMPTZ`
- `status TEXT NOT NULL CHECK (status IN ('OPEN','CLOSED','UNKNOWN'))`
- `initial_volume NUMERIC`
- `closed_volume NUMERIC`
- `remaining_volume NUMERIC`
- `average_entry_price NUMERIC`
- `average_exit_price NUMERIC`
- `gross_profit NUMERIC NOT NULL DEFAULT 0`
- `commission NUMERIC NOT NULL DEFAULT 0`
- `swap NUMERIC NOT NULL DEFAULT 0`
- `fee NUMERIC NOT NULL DEFAULT 0`
- `net_realized_pnl NUMERIC NOT NULL DEFAULT 0`
- `currency TEXT`
- `duration_seconds BIGINT`
- `source_updated_at TIMESTAMPTZ`
- `created_at`, `updated_at TIMESTAMPTZ`

Unique constraint: `(account_id, source_position_id)`.

Only closed positions contribute to realized-PnL calendar and closed-trade performance metrics. Open positions may show floating PnL only when the current account/position snapshot is available.

### `journals`

- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL`
- `position_id UUID NOT NULL REFERENCES positions`
- `entry_reason TEXT`
- `evaluation TEXT`
- `session_label TEXT`
- `mistake_notes TEXT`
- `created_at`, `updated_at TIMESTAMPTZ`

Unique constraint: `(position_id)` for one current journal per position in MVP. Journal content must be logically and physically separate from broker source rows.

### `journal_tags` and `journal_tag_links`

Tags should have `user_id`, `name`, `normalized_name`, optional `category`, and `created_at`. Use a many-to-many link table. Seed suggestions such as MSNR, ICT, OB, OCL, FVG, BB, Supply, Demand only as optional starting tags; users must be able to rename/add their own. Do not force a fixed trading methodology taxonomy.

### `sync_runs`

Include `id`, `user_id`, `account_id`, `started_at`, `finished_at`, `status`, `sync_mode` (initial/incremental/backfill), `range_from_utc`, `range_to_utc`, counts for received/inserted/updated/ignored/errors, `last_cursor`, and a concise `error_summary`.

### `ai_reports`

Include `id`, `user_id`, account scope, requested period, filter JSON, model ID, prompt version, report JSON/text, data coverage metadata, token/usage metadata where returned, status, and timestamps. Do not store provider keys or credential data.

## 3. Raw source preservation

For every order/deal record, preserve the source ticket and a normalized subset plus raw payload. This allows later reconciliation when MT5 fields or mapping logic are corrected. Never use raw payload values to render arbitrary HTML.

## 4. Reconciliation algorithm

1. Fetch deals for an account/date range with a small overlap before the saved cursor. The overlap protects against late-arriving history updates.
2. Validate and normalize the deal fields.
3. Upsert deals by `(account_id, source_ticket)`.
4. Upsert orders by `(account_id, source_ticket)`.
5. Identify all position identifiers touched by the batch.
6. Load the complete known set of deals for those position identifiers (not just the current batch).
7. Sort deals by source timestamp and stable ticket ordering.
8. Reconstruct direction, entries, partial exits, cumulative closed volume, remaining volume, average prices, and realized cost/profit components.
9. Upsert affected position rows by `(account_id, source_position_id)`.
10. Do not modify journals when position rows are recomputed.
11. Recompute affected daily aggregates or compute them on read with indexed queries.
12. Advance the cursor only after all writes succeed. Persist the sync run and errors.

The algorithm must explicitly handle broker-specific `INOUT` and `OUT_BY` cases. Do not assume that all accounts use identical event sequences. Phase 0 and fixtures must capture the actual MT5 behavior for the target account.

## 5. PnL calculations

### Per deal

`deal_net_pnl = profit + commission + swap + fee`

### Per closed position

`position_net_realized_pnl = SUM(deal_net_pnl for all deals assigned to that position lifecycle)`

Preserve each component separately for detail views and audit. Currency is inherited from the account/deal according to the source. Do not convert currencies in MVP unless the user explicitly requests a normalized base currency.

### Performance metrics

- `total_trades`: count of closed positions in the requested scope.
- `winning_trades`: closed positions with net realized PnL greater than zero.
- `losing_trades`: closed positions with net realized PnL less than zero.
- `breakeven_trades`: closed positions with net realized PnL equal to zero within the chosen stored precision.
- `win_rate`: winning trades divided by all closed trades, or clearly document an alternative if excluding breakeven. Use one consistent policy across every screen.
- `profit_factor`: sum of positive net position results divided by the absolute sum of negative net position results. Show `—` when there are no losses / denominator is zero rather than displaying infinity.
- `net_pnl`: sum of net realized PnL for closed positions in scope.
- `max_drawdown`: only calculate from a documented equity sequence or a documented cumulative realized-PnL series. Label which convention is used. Do not imply it is account-equity drawdown if the source series is unavailable.

All metrics are calculated by backend/database logic, never by the AI model.

## 6. Calendar aggregation

- Convert each closed position's `closed_at_utc` to `Asia/Makassar`.
- Group by resulting local date, account scope, and optionally symbol.
- Sum `net_realized_pnl` for every closed position closed on that WITA date.
- Return trade count and distinct symbols.
- Calendar selection must drill into the same position IDs used by the Trades screen.

## 7. Indexing

At minimum, consider indexes for:

- `accounts(user_id)`;
- `deals(account_id, source_ticket)` unique;
- `deals(account_id, position_identifier, time_utc)`;
- `orders(account_id, source_ticket)` unique;
- `positions(user_id, account_id, closed_at_utc)`;
- `positions(account_id, source_position_id)` unique;
- `journals(user_id, position_id)` unique;
- `sync_runs(user_id, account_id, started_at DESC)`;
- `ai_reports(user_id, created_at DESC)`.

Confirm indexes with actual query plans rather than indexing every column.

## 8. RLS policy principle

Every user-owned table must have RLS enabled and policies scoped to `auth.uid() = user_id`. Child entities must not be exposed through a parent row without verifying ownership. Connector ingestion should use a server-side privileged path only after validating the connector token's user/account scope. Test positive and negative access for every table.

## 9. Data retention and deletion

- Provide an export before destructive account/data deletion.
- Removing an account should not silently orphan journal data; define whether the user archives or deletes the account and its history.
- If deleting a position due to a corrected source import, retain the journal or move it through an explicit reconciliation policy. Never cascade-delete user-authored notes accidentally.
- Keep sync logs long enough to troubleshoot import failures, subject to a reasonable retention setting.
