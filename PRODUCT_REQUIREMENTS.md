# Product Requirements Document — Tradskuy

**Document status:** Implementation baseline  
**Product:** Tradskuy  
**Product category:** Private trading journal and performance review  
**Primary data source:** MetaTrader 5 (read-only)  
**Timezone for display and reporting:** Asia/Makassar (WITA)

## 1. Product overview

Tradskuy is a private web application for recording, reviewing, and understanding the user's trading activity. It imports factual trading data from MT5, calculates trading performance deterministically, and gives the user a place to record entry reasons, setup labels, and post-trade evaluations. AI is an optional analysis feature, not the product's identity and not the source of trading facts.

The user should not need to manually type trade history. After initial configuration, the Windows connector reads MT5 history and synchronizes it to the private cloud application. The user only adds information that cannot be inferred from broker records: the reason for entry, the selected setup, the execution context, and the evaluation.

## 2. Problem statement

MT5 provides execution and account records but does not provide a complete personal journaling workflow. The user needs one place to:

- combine multiple MT5 accounts;
- see accurate realized PnL and current account snapshots;
- review each completed position as one coherent trading cycle, including partial closes;
- understand daily results through a calendar;
- connect each position to a manually written reason and setup tags;
- identify recurring strengths and mistakes without allowing AI to invent missing context.

## 3. Goals

1. Import MT5 account and history data without requiring manual trade entry.
2. Reconstruct orders, deals, and position lifecycles correctly, including partial close and multi-deal positions.
3. Keep imported broker facts separate from editable journal content.
4. Calculate net realized PnL, win rate, profit factor, trade count, and drawdown using backend logic.
5. Show daily realized PnL in a WITA calendar, with pair names and drill-down to trades.
6. Support more than one MT5 account under the same private user.
7. Offer optional AI reviews using actual metrics and only the journal content selected for analysis.
8. Provide a polished, mobile-friendly interface without unnecessary charts or heavy frontend dependencies.

## 4. Non-goals

The MVP must not:

- place, modify, cancel, or close broker orders;
- store the user's main trading password or Exness Personal Area password;
- act as a signal provider or recommend live trade entries;
- generate fake or simulated trade records in production;
- infer entry reasons, setup tags, emotions, or execution intent when the user has not supplied them;
- use AI to calculate authoritative PnL or overwrite MT5 source records;
- include an equity curve, candlestick chart, charting package, or decorative mini-chart;
- include social feeds, copy trading, public profiles, team workspaces, or subscription billing in the MVP.

## 5. Users and access model

### Primary user

One private owner who manages one or more MT5 accounts. Every business record belongs to that owner. Account profiles may have aliases such as “Exness Main” or “Cent Account”, but the login identifier should be masked in normal UI views.

### Authentication

- Use Supabase Auth with Google OAuth and email/password recovery.
- Disable public self-registration for the private MVP unless the owner later approves it (after the owner Google account has signed in once).
- Protect every application route behind authentication except the login and recovery routes.
- Apply Row Level Security to every exposed table.
- A signed-in user may only access their own accounts, trades, journals, reports, and settings.

## 6. Core navigation and screens

The application has six main destinations. Desktop may use a left sidebar. Mobile navigation may use a compact bottom bar and a secondary menu, provided every destination remains reachable without excessive taps.

### 6.1 Dashboard

Purpose: answer “How is my trading performing?” at a glance.

Required content:

- selected account scope: all accounts or one account;
- period selector: today, this week, this month, a custom date range;
- Net PnL Today / selected period;
- Win Rate;
- Total Trades;
- Profit Factor;
- optional Max Drawdown metric when enough equity or closed-trade history exists;
- Account Snapshot: Balance, Equity, Floating PnL, snapshot timestamp;
- Recent Trades list with symbol, side, close time, journal status, and net PnL;
- sync status and last successful sync time.

Do not display an equity curve or any chart. Use well-composed statistic blocks, concise labels, and a recent-trades table/list to create visual hierarchy.

### 6.2 Calendar

Purpose: show when results occurred and allow the user to inspect each trading day.

Requirements:

- monthly calendar using Monday-first week layout;
- each day shows realized net PnL and, where space allows, trade count;
- profit/loss/flat/empty states must be visually distinct and accessible without relying on color alone;
- selecting a date reveals total realized PnL, trade count, symbols/pairs, and its closed positions;
- calendar PnL is based on the close time of positions, converted to WITA;
- month navigation must not change the underlying stored UTC timestamps.

### 6.3 Trades

Purpose: provide an accurate, filterable history of reconstructed positions.

Requirements:

- one row/card per position lifecycle, not one row per deal;
- filters: account, symbol, BUY/SELL, date range, win/loss/breakeven, journal status, setup tag;
- sort by close time, net PnL, symbol, and duration;
- display symbol, side, open time, close time, volume, status, net realized PnL, and journal status;
- selecting a position opens Trade Detail;
- clearly distinguish open positions (floating result) from closed positions (realized result);
- no chart or order execution control.

### 6.4 Trade Detail and Journal

Purpose: connect broker execution facts to the user's own reasoning.

Imported and read-only fields:

- account and symbol;
- side;
- position identifier;
- first entry and final close time;
- average entry and exit price (only where calculations are defined and enough data exists);
- total volume and closed volume;
- gross profit, commission, swap, fee, and net realized PnL;
- duration;
- execution timeline with entries, partial closes, and final close;
- raw deal references for traceability.

User-editable fields:

- entry reason (free text);
- setup tags (multiple selectable tags, user can add custom tags);
- session/context (optional controlled values, configurable later);
- evaluation (free text);
- mistake/discipline tags (optional, user-controlled);
- attachments/screenshots are deferred unless explicitly approved for a later phase.

Journal writes must never modify imported deal/order records. Re-sync must not erase, reset, or silently replace journal content.

### 6.5 AI Insights

Purpose: produce a review of actual recorded performance.

Requirements:

- user chooses period, account scope, symbol scope, and setup scope;
- user explicitly presses Generate Review;
- backend creates an analysis payload from validated aggregates and selected journal data;
- report sections: What Worked, What to Review, Data Quality, and Suggested Reflection;
- missing entry reasons are called out as missing data and excluded from setup-quality conclusions;
- user can select the model from supported OpenRouter models, with a safe default configurable in Settings;
- store period, model ID, prompt/version, created time, usage metadata when available, and generated report;
- quota/model failure must not break the rest of the app;
- AI output is advisory narrative only.

### 6.6 Settings

Required areas:

- account profiles and aliases;
- connector pairing/token status;
- MT5 broker/server/login metadata (mask login where appropriate);
- sync frequency/status and last sync result;
- AI provider configuration and model selection;
- timezone display fixed to WITA for MVP;
- data export and backup instructions;
- sign out and account recovery.

Secrets must never be displayed again in full after creation. Provide rotate/revoke flows for connector tokens and AI credentials.

## 7. Data integrity rules

### 7.1 Source-of-truth hierarchy

1. MT5 account, order, and deal data are the factual trading source.
2. Tradskuy backend normalization and reconciliation produce position lifecycles and deterministic metrics.
3. Journal fields are user-authored content.
4. AI reports are derived advisory content and never become source facts.

### 7.2 PnL

For a closed position, net realized PnL is the sum of the available deal fields:

`net_realized_pnl = profit + commission + swap + fee`

Normalize absent fee components to zero only when the source field is absent, and preserve the original payload for audit. Do not count deposits, withdrawals, credits, or balance corrections as trade PnL. Keep them as account balance events if they are imported.

### 7.3 Position reconstruction

- Group deals by account and MT5 position identifier.
- Support initial entry, additional entries, partial exits, final exit, and broker-specific close events.
- A partially closed position remains open until its remaining volume reaches zero according to source events.
- The final closed position aggregates all realized components from its relevant deals.
- Never assume one order equals one position or one deal equals one trade.
- Keep a deal-level execution timeline for audit and display.

### 7.4 Idempotent synchronization

- Source uniqueness: account + deal ticket for deals; account + order ticket for orders.
- Repeated imports must upsert or ignore the same source records, not duplicate them.
- Synchronization must be safe to retry after timeout or network failure.
- Journal rows are stored independently from source facts and must survive re-import and reconciliation.
- Every sync attempt writes a sync log with range, counts, status, and errors.

### 7.5 Time handling

- Store source timestamps as UTC.
- Display all user-facing dates/times in `Asia/Makassar` (WITA).
- Calendar daily aggregation is by the WITA local date of the position's closing time.
- Do not store already-converted local timestamps as the canonical source value.

## 8. Integration scope

### MT5

Use the official MetaTrader 5 Python package connected to an installed and running MT5 terminal on Windows. The connector reads account information, open positions, active orders, history orders, and history deals. Login must use read-only/investor access where the broker supports it. Never expose trade execution functions.

The connector should initially synchronize accounts sequentially. Parallel terminal support is deferred until single-terminal connectivity and history coverage are proven.

The supplied blueprint notes that Exness Trading API is not eligible for Standard MetaTrader accounts; therefore it is not the assumed MVP path. The MT5 terminal connector remains the proposed path, subject to the mandatory proof-of-connection phase.

### OpenRouter

AI requests originate from the backend only. Keep provider keys server-side. Use model IDs that can be changed without deploying the frontend. Free model availability and quotas can change; handle unavailable models and rate limits gracefully.

## 9. Product quality attributes

- **Privacy:** private by default, no public user directory.
- **Security:** RLS, server-side secrets, read-only connector, least privilege.
- **Accuracy:** deterministic financial calculations, auditable source records.
- **Reliability:** retryable sync, deduplication, sync logs, no journal loss.
- **Usability:** responsive mobile and desktop layouts, clear empty/error/loading states.
- **Performance:** avoid unnecessary dependencies and chart libraries; paginate long trade lists; index common filters.
- **Maintainability:** TypeScript for frontend/API, Python isolated to connector, SQL migrations checked into source control.

## 10. MVP success criteria

The MVP is accepted only when:

1. MT5 read-only connectivity is proven for the intended Exness MT5 account(s).
2. Required closed history can be fetched over a known date range.
3. Re-importing the same range produces no duplicates.
4. Partial closes are grouped into the correct position lifecycle.
5. Sample net PnL matches the corresponding MT5 statement within a documented rounding tolerance.
6. Calendar totals match closed-position totals grouped by WITA close date.
7. Journal fields survive repeated full and incremental syncs.
8. Account filters prevent data leakage between account profiles and users.
9. AI reviews use computed metrics and supplied journal notes only.
10. No broker order execution capability exists in the application or connector.
11. The main workflows work on both phone and desktop widths.
12. The dashboard contains no chart.

## 11. Deferred items

- screenshot/attachment storage per position;
- richer risk analytics and strategy performance breakdowns beyond the baseline metrics;
- advanced session attribution;
- broker-specific connectors beyond MT5;
- MCP integration;
- multiple Windows terminal processes in parallel;
- public multi-user SaaS onboarding;
- automated backups beyond the provider's available tools and a user-triggered export.
