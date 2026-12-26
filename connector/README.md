# Tradskuy Windows MT5 Connector

Read-only connector that runs on the Windows machine where the MetaTrader 5
terminal is installed and logged in with investor/read-only access.

It never places, modifies, closes, or cancels orders or positions. The package
is audited by `connector/tests/test_readonly_audit.py`.

## Prerequisites

- Windows 10/11 with MetaTrader 5 installed and logged in.
- Python 3.10+ (tested here with the standard library only; MetaTrader5 wheel
  requires Windows).
- The terminal's algorithmic trading permission does **not** need to be enabled
  for read-only history access, but test on the target terminal per Phase 0A.
- A Tradskuy account profile and its one-time connector token.

## Setup

1. Copy `config.example.json` beside the connector or to a protected folder.
2. Create the account in Tradskuy Settings and copy its **account profile UUID**
   into `account_external_key`.
3. Create a connector token in Tradskuy Settings. Store it in one of:
   - environment variable `TRADSKUY_CONNECTOR_TOKEN` (recommended), or
   - a `token_file` with restricted permissions (`chmod 600` on POSIX; use a
     protected Windows user folder/ACL), or
   - fallback `connector_token` in config (discouraged, emits a warning).
4. Install dependencies on Windows:

   ```powershell
   py -3.11 -m pip install -r connector\requirements.txt
   ```

5. Validate config without opening MT5 or calling the API:

   ```powershell
   $env:TRADSKUY_CONNECTOR_TOKEN = "tsk_..."
   python -m tradskuy_connector check-config --config connector\config.json
   ```

Never store the broker trading password in this config.

## Running

From the `connector/` directory:

```powershell
# Initial or incremental sync based on local state and server cursor
python -m tradskuy_connector run --config config.json

# Explicit historical range (backfill) — does not move incremental cursor
python -m tradskuy_connector run --config config.json --from 2026-12-01 --to 2026-12-24

# Process backfill requests queued from Tradskuy Settings
python -m tradskuy_connector backfill-queue --config config.json
```

Run manually first and compare dashboard values with the MT5 statement. Only
after stable operation, register a Windows Task Scheduler job that runs
`python -m tradskuy_connector run --config ...` with the token available in the
task environment. Task Scheduler frequency controls the actual sync cadence.

## Safety and operational behavior

- Only `mt5.initialize`, `mt5.shutdown`, account/position/order reads, and
  history reads are wrapped in `tradskuy_connector/mt5_client.py`.
- `syncRunId` is deterministic from account, mode, and UTC range; `batchId` is
  deterministic per batch, so retrying an identical range is idempotent.
- Batches are bounded (`max_deals_per_batch`, `max_orders_per_batch`) and
  oversized time windows are split deterministically.
- Incremental syncs use a local `last_successful_to_utc` cursor with
  `overlap_seconds` overlap to catch delayed updates.
- The local cursor advances only after the API finalizes a successful sync run.
  Backfill ranges leave the incremental cursor untouched.
- Network retries apply only to transient failures (429, 5xx, connection
  errors) with exponential backoff and jitter. 401/403/400/404/409 are never retried.
- Raw payloads drop `comment`, `external_id`, login/name/company and credential
  fields before upload. Structured JSON logs mask the account key.
- No broker password or Supabase secret is read, stored, or transmitted.

## Source layout

```text
tradskuy_connector/
  mt5_client.py    # isolated read-only MT5 wrapper
  normalize.py     # enum/time/decimal normalization + raw sanitization
  transport.py     # HTTPS API client with bounded retries
  sync_runner.py   # range resolution, batch building, cursor/state
  config.py        # config + protected token loading
  cli.py           # command line commands
tests/
  fixtures/sample_mt5_records.json  # sanitized sample records
```

## Phase 0A gate

Real MT5 proof still requires the Windows machine and investor account. Before
trusting automated sync, run `python diagnostics\probe_mt5.py` there, review the
sanitized fixture summary, confirm the required closed history is exposed, and
have the product owner sign off. This repository does not claim that gate passed.
