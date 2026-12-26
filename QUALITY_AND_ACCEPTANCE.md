# Tradskuy — Quality Plan and Acceptance Tests

## 1. Financial correctness tests

Create deterministic fixture sets containing:

- one simple BUY position with one entry and one exit;
- one simple SELL position;
- multiple entries into the same position;
- one position with two or more partial closes and a final close;
- a position with commission and swap;
- a position with a fee field;
- a breakeven result;
- a position with a negative result;
- a balance deposit/withdrawal event;
- an open position with a floating result;
- an `INOUT` or `OUT_BY` case if present in the target account history.

For every fixture, assert:

1. the number of reconstructed positions;
2. side and symbol;
3. first open and final close time;
4. initial, closed, and remaining volume;
5. deal-to-position membership;
6. each financial component;
7. final net realized PnL;
8. open/closed status;
9. calendar close date after WITA conversion.

Use decimal-safe arithmetic in the backend and compare the results against the source statement with an explicitly documented precision tolerance.

## 2. Idempotency tests

- Import a batch once, then import it again: no extra source rows or positions.
- Retry a batch after a simulated timeout: same outcome as one successful delivery.
- Import overlapping ranges: no duplicates.
- Import a late-arriving deal for an existing position: position is reconciled correctly.
- Fail a batch halfway through: the cursor remains at the last known-good point.
- Complete a backfill after incremental sync: no duplicates and no lost history.
- Re-import after a journal is saved: journal fields remain unchanged.

## 3. Ownership and security tests

- Unauthenticated users cannot load private routes or data.
- User A can read/update User A's account, positions, and journals.
- User B cannot read/update/delete User A's data by guessing UUIDs.
- A connector token scoped to Account A cannot ingest into Account B.
- Revoked connector token is rejected.
- A connector token cannot call user-facing endpoints as a browser session.
- No API endpoint accepts trade execution instructions.
- Browser bundle contains no Supabase secret key, OpenRouter key, connector token, or broker password.
- Raw payloads and error logs do not expose credentials.

## 4. RLS tests

For every table exposed through Supabase APIs:

- enable RLS;
- test SELECT allow/deny;
- test INSERT allow/deny;
- test UPDATE allow/deny;
- test DELETE allow/deny;
- ensure policy is explicitly scoped to `authenticated` unless public access is intentional;
- ensure child rows cannot be accessed through an unowned parent;
- run SQL policy tests in CI or before release.

## 5. Timezone tests

Create test records around UTC-to-WITA day boundaries. Assert that:

- stored timestamp remains UTC;
- displayed local time is WITA;
- a close just before/after WITA midnight is assigned to the correct calendar day;
- monthly filter boundaries include/exclude the intended local dates;
- browser local timezone does not change server calendar aggregation.

## 6. Metric tests

- win-rate denominator policy is consistent, including breakeven handling;
- profit factor is `—` when no losing trades exist;
- zero trades show an empty state, not `NaN` or infinity;
- deposits and withdrawals never contribute to trade PnL;
- floating PnL is not added to realized PnL;
- multi-account aggregation only combines compatible values/currencies; do not silently sum unlike currencies;
- unavailable drawdown data displays as unavailable rather than a fabricated zero.

## 7. AI safety and grounding tests

- generated report references only metrics returned by the backend context;
- missing entry reasons remain missing;
- AI does not generate new setup tags or mutate journal data;
- provider response is schema-validated;
- invalid model output is handled as a failed report, not stored as a valid review;
- provider quota/rate limit leaves all non-AI app features working;
- only selected period/account/journal context is sent;
- credentials and connector tokens are never included in prompts.

## 8. UX and responsive tests

Test at 360px, 390px, 768px, 1280px, and 1440px widths.

- no horizontal overflow;
- navigation is accessible;
- all forms can be completed on mobile;
- calendar dates remain tappable;
- trade list remains readable and filters usable;
- PnL values do not clip;
- modal/dialog actions remain visible above the mobile keyboard;
- loading, empty, failure, and disconnected states are present;
- keyboard focus is visible;
- status meaning is not conveyed by color alone.

## 9. Release checklist

- [ ] MT5 read-only connection proven for each target account.
- [ ] Closed-history sample reconciles against MT5.
- [ ] Partial close test passes.
- [ ] Net PnL test passes with profit, commission, swap, and fee.
- [ ] Balance events excluded from trade PnL.
- [ ] WITA calendar boundary tests pass.
- [ ] Re-import creates no duplicates.
- [ ] Journal survives re-sync.
- [ ] RLS and cross-user denial tests pass.
- [ ] Connector scope and revocation tests pass.
- [ ] No trading execution code or route exists.
- [ ] No secrets in frontend bundle.
- [ ] AI grounding and quota handling tests pass.
- [ ] No chart appears in the UI or dependencies.
- [ ] Responsive checks pass.
- [ ] Backup/export procedure tested.
- [ ] Production and preview secrets separated.
