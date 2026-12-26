# Tradskuy — API Contract

This document describes the proposed API surface. Names may be adjusted during implementation, but authorization, payload semantics, and data ownership must remain equivalent.

## 1. Conventions

- Base path: `/api`.
- JSON request and response bodies unless noted.
- All timestamps sent over the API are ISO 8601 UTC timestamps.
- Currency values use decimal strings or safe numeric serialization; never rely on JavaScript binary floating-point for persisted financial arithmetic.
- Validate every payload with a schema before database writes.
- Return stable error shapes.
- Paginate lists; do not return all history in one response.

Suggested error shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request payload is invalid.",
    "details": []
  }
}
```

## 2. Authentication

### User-facing endpoints

Require a valid Supabase Auth access token. The backend must resolve the user ID from the verified token, not from a client-submitted `user_id` field.

### Connector endpoints

Require a dedicated connector token in an authorization header. Resolve the token to an enabled connector identity and account scope. Do not accept a user ID or account ID as proof of ownership without validating it against the token.

## 3. Endpoint map

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Basic service health; no secrets |
| GET | `/api/me` | Current authenticated profile |
| GET | `/api/accounts` | List the user's account profiles |
| POST | `/api/accounts` | Create an account profile/alias |
| PATCH | `/api/accounts/:id` | Update alias or enabled state |
| POST | `/api/accounts/:id/connector-token` | Create/rotate connector token (shown once) |
| DELETE | `/api/accounts/:id/connector-token` | Revoke connector token |
| GET | `/api/dashboard/summary` | KPI and account snapshot summary |
| GET | `/api/calendar` | Month/day calendar aggregates |
| GET | `/api/trades` | Paginated reconstructed positions |
| GET | `/api/trades/:id` | Position and execution timeline detail |
| GET | `/api/trades/:id/journal` | Load journal for a position |
| PUT | `/api/trades/:id/journal` | Create/update journal and tags |
| GET | `/api/insights/reports` | List saved AI reviews |
| POST | `/api/insights/reports` | Generate an AI review on explicit request |
| GET | `/api/insights/reports/:id` | Read saved report |
| GET | `/api/sync/status` | Account sync health and recent runs |
| POST | `/api/sync/backfill` | Request an explicit historical backfill instruction |
| POST | `/api/connector/sync/batch` | Ingest one bounded MT5 batch |
| POST | `/api/connector/sync/complete` | Mark a sync attempt complete/finalize cursor |

## 4. Dashboard summary

`GET /api/dashboard/summary?accountId=...&from=...&to=...`

Response should include:

- scope and normalized date range;
- net realized PnL;
- win rate and counts (wins/losses/breakeven);
- total closed trades;
- profit factor;
- optional max drawdown with calculation label;
- account snapshots for selected accounts;
- recent positions, paginated or capped;
- sync state/last successful sync.

Do not include chart series. The dashboard has no chart.

## 5. Calendar

`GET /api/calendar?month=YYYY-MM&accountId=...`

Return one aggregate per WITA date:

```json
{
  "month": "2026-12",
  "timezone": "Asia/Makassar",
  "days": [
    {
      "date": "2026-12-24",
      "netPnl": "42.80",
      "tradeCount": 3,
      "symbols": ["XAUUSD", "BTCUSD"]
    }
  ]
}
```

A date detail request may use `GET /api/calendar?date=YYYY-MM-DD&accountId=...` or a dedicated endpoint. It must return the position records contributing to that date's total.

## 6. Trades list

`GET /api/trades?accountId=...&symbol=...&side=...&status=...&journalStatus=...&tag=...&from=...&to=...&sort=closedAt&cursor=...&limit=25`

Requirements:

- cursor pagination preferred for larger histories;
- stable sorting with a tie-breaker;
- server-enforced ownership;
- filters operate on reconstructed positions and journal data;
- do not expose raw payloads to the list view.

## 7. Trade detail

`GET /api/trades/:id`

Return:

- normalized position summary;
- individual execution events ordered chronologically;
- financial components separately;
- source ticket references where useful;
- journal status and editable journal data.

Do not include credentials or full raw connector payload unless a protected diagnostic workflow explicitly requires it.

## 8. Journal update

`PUT /api/trades/:id/journal`

Example request:

```json
{
  "entryReason": "H4 bearish bias; price returned to a supply area with OB and OCL confluence.",
  "evaluation": "Entry followed the planned risk. Partial close was taken at the first objective.",
  "sessionLabel": "London",
  "tags": ["MSNR", "OCL", "OB"]
}
```

Rules:

- The position must belong to the authenticated user.
- Tags must be created/linked under the same user.
- Updating journal content must not update deals, orders, positions, or MT5 cursors.
- Return the saved journal and normalized tags.

## 9. Connector batch ingestion

`POST /api/connector/sync/batch`

Header: `Authorization: Bearer <connector-token>`

Recommended batch payload:

```json
{
  "syncRunId": "uuid",
  "batchId": "stable-id-for-retry",
  "accountExternalKey": "configured-account-key",
  "range": {
    "fromUtc": "2026-12-01T00:00:00Z",
    "toUtc": "2026-12-24T00:00:00Z"
  },
  "cursorCandidate": "opaque-source-cursor",
  "accountSnapshot": {
    "capturedAtUtc": "2026-12-24T01:00:00Z",
    "currency": "USD",
    "balance": "1248.60",
    "equity": "1273.20",
    "margin": "0.00",
    "freeMargin": "1273.20",
    "floatingPnl": "24.60"
  },
  "orders": [],
  "deals": [],
  "openPositions": []
}
```

Rules:

- enforce a maximum request size;
- allow a batch retry with the same `batchId`;
- source uniqueness constraints are the final deduplication guarantee;
- validate connector token scope against `accountExternalKey`;
- use a transaction or resumable batch state for all-or-nothing cursor advancement;
- preserve raw source payloads after validation;
- respond with received, inserted, updated, ignored, and rejected counts;
- do not let an incomplete batch advance the sync cursor.

## 10. Connector completion

`POST /api/connector/sync/complete`

The connector calls this only after all expected batches have succeeded. It includes the sync run ID, final cursor, and final status. On failure, the API records the error and leaves the last known-good cursor unchanged.

## 11. AI review generation

`POST /api/insights/reports`

Request includes period, account scope, symbol scope, setup tags, and optional user-selected notes. Backend behavior:

1. Verify user ownership and input period.
2. Query deterministic aggregates.
3. Query only journal fields necessary for the selected review.
4. Build a minimal prompt with data coverage metadata.
5. Call the selected allowed OpenRouter model.
6. Validate the structured response.
7. Store the report and usage/status metadata.
8. Return the saved report.

AI must not calculate the source metrics; it explains backend-supplied metrics. Missing reason fields must be marked missing, not generated.

## 12. Rate limiting and operational behavior

- Apply per-user rate limits to AI generation and expensive backfills.
- Bound connector batch sizes and import durations.
- Retry only transient network/provider errors, with exponential backoff and jitter.
- Do not retry validation or authorization failures.
- Return an explicit retryable state when an AI model is unavailable or quota is reached.
