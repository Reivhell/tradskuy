"""Phase 0A read-only MT5 probe.

Run on the Windows machine with MetaTrader 5 installed and a read-only account
logged in. This script only reads terminal/account/history data and writes
sanitized fixtures. It contains no trade execution calls.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path


ACCOUNT_DROP = {"login", "name", "company"}
RECORD_DROP = {"comment", "external_id", "password", "investor", "master"}


def _to_dict(value):
    if hasattr(value, "_asdict"):
        return dict(value._asdict())
    if isinstance(value, dict):
        return value
    return dict(value)


def sanitize_account(raw):
    row = _to_dict(raw)
    for key in ACCOUNT_DROP:
        row.pop(key, None)
    return row


def sanitize_record(raw):
    row = _to_dict(raw)
    for key in RECORD_DROP:
        row.pop(key, None)
    return row


def summarize_deals(deals):
    by_position = defaultdict(list)
    for deal in deals:
        if deal.get("position_id") is not None:
            by_position[deal["position_id"]].append(deal)

    entries = {0, 2}  # DEAL_ENTRY_IN, DEAL_ENTRY_INOUT
    exits = {1, 2, 3}  # DEAL_ENTRY_OUT, INOUT, OUT_BY
    multi_entry = 0
    multi_exit = 0
    for items in by_position.values():
        if sum(1 for d in items if d.get("entry") in entries) > 1:
            multi_entry += 1
        if sum(1 for d in items if d.get("entry") in exits) > 1:
            multi_exit += 1

    return {
        "deal_count": len(deals),
        "positions_with_deals": len(by_position),
        "positions_with_multiple_entries": multi_entry,
        "positions_with_multiple_exits": multi_exit,
        "entry_counts": {str(k): v for k, v in Counter(d.get("entry") for d in deals).items()},
        "type_counts": {str(k): v for k, v in Counter(d.get("type") for d in deals).items()},
    }


def field_coverage(records, required):
    missing = defaultdict(int)
    for record in records:
        for field in required:
            if record.get(field) is None:
                missing[field] += 1
    return {field: missing[field] for field in required if missing[field]}


DEAL_REQUIRED = [
    "ticket", "order", "time", "type", "entry", "position_id",
    "volume", "price", "profit", "commission", "swap", "fee", "symbol",
]
ORDER_REQUIRED = [
    "ticket", "position_id", "time_setup", "type", "state",
    "volume_initial", "price_open", "symbol",
]
POSITION_REQUIRED = [
    "ticket", "time", "type", "volume", "price_open", "price_current", "symbol", "profit", "swap",
]


def parse_utc(value):
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")


def self_test():
    account = sanitize_account({"login": 12345, "name": "Owner", "balance": 100.0, "server": "Example"})
    assert "login" not in account and "name" not in account
    assert account["balance"] == 100.0 and account["server"] == "Example"

    deal = sanitize_record({"ticket": 7, "comment": "private note", "external_id": "abc", "profit": 1.5})
    assert deal == {"ticket": 7, "profit": 1.5}

    summary = summarize_deals([
        {"position_id": 1, "entry": 0},
        {"position_id": 1, "entry": 0},
        {"position_id": 1, "entry": 1},
        {"position_id": 1, "entry": 1},
    ])
    assert summary["positions_with_multiple_entries"] == 1
    assert summary["positions_with_multiple_exits"] == 1
    print("self-test ok")


def run_probe(args):
    try:
        import MetaTrader5 as mt5
    except ImportError as exc:
        raise SystemExit("MetaTrader5 package not installed. Run: pip install MetaTrader5") from exc

    date_from = parse_utc(args.date_from)
    date_to = parse_utc(args.date_to)
    if date_to <= date_from:
        raise SystemExit("--to must be later than --from")

    initialized = mt5.initialize(args.terminal_path) if args.terminal_path else mt5.initialize()
    if not initialized:
        raise SystemExit(f"MT5 initialize failed: {mt5.last_error()}")

    try:
        info = mt5.account_info()
        if info is None:
            raise SystemExit(f"MT5 account_info failed: {mt5.last_error()}")

        positions = mt5.positions_get() or ()
        orders = mt5.orders_get() or ()
        history_orders = mt5.history_orders_get(date_from, date_to) or ()
        deals = mt5.history_deals_get(date_from, date_to) or ()

        account = sanitize_account(info)
        safe_positions = [sanitize_record(p) for p in positions]
        safe_orders = [sanitize_record(o) for o in orders]
        safe_history_orders = [sanitize_record(o) for o in history_orders]
        safe_deals = [sanitize_record(d) for d in deals]

        out = Path(args.output)
        write_json(out / "account_info.json", account)
        write_json(out / "open_positions.json", safe_positions)
        write_json(out / "active_orders.json", safe_orders)
        write_json(out / "history_orders.json", safe_history_orders)
        write_json(out / "history_deals.json", safe_deals)

        summary = {
            "capturedAtUtc": datetime.now(timezone.utc).isoformat(),
            "range": {"fromUtc": date_from.isoformat(), "toUtc": date_to.isoformat()},
            "counts": {
                "open_positions": len(safe_positions),
                "active_orders": len(safe_orders),
                "history_orders": len(safe_history_orders),
                "history_deals": len(safe_deals),
            },
            "account": {
                "currency": account.get("currency"),
                "server": account.get("server"),
                "trade_allowed": account.get("trade_allowed"),
                "trade_expert": account.get("trade_expert"),
                "balance": account.get("balance"),
                "equity": account.get("equity"),
                "profit": account.get("profit"),
            },
            "fieldCoverage": {
                "open_positions_missing": field_coverage(safe_positions, POSITION_REQUIRED),
                "active_orders_missing": field_coverage(safe_orders, ORDER_REQUIRED),
                "history_orders_missing": field_coverage(safe_history_orders, ORDER_REQUIRED),
                "deals_missing": field_coverage(safe_deals, DEAL_REQUIRED),
            },
            "dealSummary": summarize_deals(safe_deals),
        }
        write_json(out / "summary.json", summary)
        print(json.dumps(summary, indent=2))
        print(f"Sanitized fixtures written to {out.resolve()}")
    finally:
        mt5.shutdown()


def main():
    parser = argparse.ArgumentParser(description="Read-only MT5 Phase 0 diagnostic probe")
    parser.add_argument("--from", dest="date_from", default=(datetime.now(timezone.utc) - timedelta(days=7)).isoformat())
    parser.add_argument("--to", dest="date_to", default=datetime.now(timezone.utc).isoformat())
    parser.add_argument("--terminal-path", default=None, help="Optional path to terminal64.exe")
    parser.add_argument("--output", default="phase0-fixtures", help="Directory for sanitized fixtures")
    parser.add_argument("--self-test", action="store_true", help="Run sanitizer/summary checks without MT5")
    args = parser.parse_args()

    if args.self_test:
        self_test()
        return
    run_probe(args)


if __name__ == "__main__":
    main()
