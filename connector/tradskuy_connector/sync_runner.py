"""Bounded, retry-safe MT5 sync runner.

The runner reads from an MT5Client (read-only), normalizes records, sends
bounded batches to the Tradskuy API, and advances the local cursor only after
the API has finalized the sync run successfully.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

from .config import ConnectorConfig
from .errors import ConnectorError, HistoryReadError, TransportError
from .normalize import normalize_deal, normalize_open_position, normalize_order, normalize_snapshot
from .transport import ApiTransport

SYNC_NAMESPACE = uuid.UUID("4f9c6c1e-6a2c-4b7e-9f4f-0e7c3c1a8b11")


def parse_utc(value: str) -> datetime:
    text = value.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def _epoch(dt: datetime) -> int:
    return int(dt.timestamp())


def deterministic_uuid(*parts: str) -> str:
    return str(uuid.uuid5(SYNC_NAMESPACE, ":".join(parts)))


def masked_account(account_key: str) -> str:
    return "acct_" + hashlib.sha256(account_key.encode("utf-8")).hexdigest()[:10]


def log_event(event: str, level: str = "info", **fields: Any) -> None:
    record = {"ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "level": level, "event": event, **fields}
    print(json.dumps(record, sort_keys=True, default=str), file=sys.stderr, flush=True)


@dataclass
class SyncRange:
    mode: str  # INITIAL | INCREMENTAL | BACKFILL
    from_dt: datetime
    to_dt: datetime


@dataclass
class _Window:
    from_dt: datetime
    to_dt: datetime
    deals: list[dict[str, Any]]
    orders: list[dict[str, Any]]


@dataclass
class SyncOutcome:
    sync_run_id: str
    mode: str
    from_utc: str
    to_utc: str
    batches: int
    received: int
    inserted: int
    updated: int
    ignored: int


class StateStore:
    def __init__(self, state_dir: str, account_key: str):
        safe = re.sub(r"[^A-Za-z0-9_.-]", "_", account_key)[:40] or "account"
        self.path = Path(state_dir) / f"{safe}-{hashlib.sha256(account_key.encode()).hexdigest()[:8]}.json"

    def load(self) -> dict[str, Any]:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except FileNotFoundError:
            return {}
        except (OSError, ValueError):
            log_event("state_read_failed", "warn", path=str(self.path))
            return {}

    def save(self, data: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2, sort_keys=True), encoding="utf-8")
        os.replace(tmp, self.path)


def resolve_sync_range(
    config: ConnectorConfig,
    state: dict[str, Any],
    now: datetime,
    *,
    mode: str | None = None,
    from_value: str | None = None,
    to_value: str | None = None,
) -> SyncRange:
    now = now.astimezone(timezone.utc)
    if mode == "backfill" or (from_value and to_value):
        if not (from_value and to_value):
            raise ConnectorError("backfill requires both from and to values")
        from_dt, to_dt = parse_utc(from_value), parse_utc(to_value)
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", to_value.strip()):
            to_dt = to_dt + timedelta(days=1)
        if to_dt <= from_dt:
            raise ConnectorError("backfill range must have to after from")
        return SyncRange("BACKFILL", from_dt, to_dt)

    cursor = state.get("last_successful_to_utc")
    if isinstance(cursor, str) and cursor:
        try:
            from_dt = parse_utc(cursor) - timedelta(seconds=config.overlap_seconds)
            if from_dt >= now:
                from_dt = now - timedelta(seconds=config.overlap_seconds)
            return SyncRange("INCREMENTAL", from_dt, now)
        except ValueError:
            log_event("state_cursor_invalid", "warn")
    from_dt = now - timedelta(days=config.lookback_days)
    return SyncRange("INITIAL", from_dt, now)


def _ticket_key(value: Any) -> tuple[int, Any]:
    text = str(value)
    try:
        return (0, int(text))
    except ValueError:
        return (1, text)


def _sort_normalized(items: list[dict[str, Any]], time_key: str, ticket_key: str = "sourceTicket") -> list[dict[str, Any]]:
    return sorted(items, key=lambda item: (item.get(time_key) or "", _ticket_key(item.get(ticket_key, ""))))


def _fetch_window(
    client: Any,
    window: _Window,
    config: ConnectorConfig,
    seen_deals: set[str],
    seen_orders: set[str],
    depth: int = 0,
) -> list[_Window]:
    start_dt, end_dt = window.from_dt, window.to_dt
    start_epoch, end_epoch = _epoch(start_dt), _epoch(end_dt)
    raw_deals = client.history_deals(start_epoch, end_epoch)
    raw_orders = client.history_orders(start_epoch, end_epoch)
    if not isinstance(raw_deals, list) or not isinstance(raw_orders, list):
        raise HistoryReadError("MT5 history read returned an unexpected value")

    local_seen_deals: set[str] = set()
    deals: list[dict[str, Any]] = []
    for raw in raw_deals:
        normalized = normalize_deal(raw)
        ticket = normalized["sourceTicket"]
        if ticket in seen_deals or ticket in local_seen_deals:
            continue
        local_seen_deals.add(ticket)
        deals.append(normalized)
    local_seen_orders: set[str] = set()
    orders: list[dict[str, Any]] = []
    for raw in raw_orders:
        normalized = normalize_order(raw)
        ticket = normalized["sourceTicket"]
        if ticket in seen_orders or ticket in local_seen_orders:
            continue
        local_seen_orders.add(ticket)
        orders.append(normalized)

    if len(deals) <= config.max_deals_per_batch and len(orders) <= config.max_orders_per_batch:
        seen_deals.update(local_seen_deals)
        seen_orders.update(local_seen_orders)
        return [_Window(start_dt, end_dt, _sort_normalized(deals, "timeUtc"), _sort_normalized(orders, "timeSetupUtc"))]

    span = end_dt - start_dt
    if span.total_seconds() > 2 and depth < 24:
        mid = start_dt + span / 2
        left = _fetch_window(client, _Window(start_dt, mid, [], []), config, seen_deals, seen_orders, depth + 1)
        right = _fetch_window(client, _Window(mid, end_dt, [], []), config, seen_deals, seen_orders, depth + 1)
        return left + right

    # Sub-second overflow (pathological): split returned arrays into chunks.
    seen_deals.update(local_seen_deals)
    seen_orders.update(local_seen_orders)
    deals = _sort_normalized(deals, "timeUtc")
    orders = _sort_normalized(orders, "timeSetupUtc")
    deal_chunks = [deals[i : i + config.max_deals_per_batch] for i in range(0, len(deals), config.max_deals_per_batch)] or [[]]
    order_chunks = [orders[i : i + config.max_orders_per_batch] for i in range(0, len(orders), config.max_orders_per_batch)] or [[]]
    result: list[_Window] = []
    for index in range(max(len(deal_chunks), len(order_chunks))):
        result.append(
            _Window(
                start_dt,
                end_dt,
                deal_chunks[index] if index < len(deal_chunks) else [],
                order_chunks[index] if index < len(order_chunks) else [],
            )
        )
    return result


def _collect_windows(client: Any, sync_range: SyncRange, config: ConnectorConfig) -> list[_Window]:
    windows: list[_Window] = []
    seen_deals: set[str] = set()
    seen_orders: set[str] = set()
    cursor = sync_range.from_dt
    step = timedelta(seconds=config.page_window_seconds)
    while cursor < sync_range.to_dt:
        window_end = min(cursor + step, sync_range.to_dt)
        windows.extend(_fetch_window(client, _Window(cursor, window_end, [], []), config, seen_deals, seen_orders))
        cursor = window_end
    return windows


def _merge_windows(windows: list[_Window], config: ConnectorConfig) -> list[_Window]:
    merged: list[_Window] = []
    for window in windows:
        if (
            merged
            and len(merged[-1].deals) + len(window.deals) <= config.max_deals_per_batch
            and len(merged[-1].orders) + len(window.orders) <= config.max_orders_per_batch
        ):
            current = merged[-1]
            current.to_dt = window.to_dt
            current.deals.extend(window.deals)
            current.orders.extend(window.orders)
        else:
            merged.append(_Window(window.from_dt, window.to_dt, list(window.deals), list(window.orders)))
    return merged


def _chunks(items: list[Any], size: int) -> list[list[Any]]:
    return [items[i : i + size] for i in range(0, len(items), size)] or [[]]


def build_batches(
    config: ConnectorConfig,
    client: Any,
    sync_range: SyncRange,
    sync_run_id: str,
) -> list[dict[str, Any]]:
    account_raw = client.account_info()
    snapshot = normalize_snapshot(account_raw, captured_at=datetime.now(timezone.utc))
    open_positions = [normalize_open_position(raw) for raw in client.open_positions()]
    active_orders = [normalize_order(raw) for raw in client.active_orders()]
    active_orders = _sort_normalized(active_orders, "timeSetupUtc")

    windows = _merge_windows(_collect_windows(client, sync_range, config), config)
    batches: list[dict[str, Any]] = []

    overall_range = {"fromUtc": format_utc(sync_range.from_dt), "toUtc": format_utc(sync_range.to_dt)}

    def make_payload(index: int, batch_range: dict[str, str], deals: list[dict[str, Any]], orders: list[dict[str, Any]], positions: list[dict[str, Any]], with_snapshot: bool) -> dict[str, Any]:
        return {
            "syncRunId": sync_run_id,
            "batchId": f"{sync_run_id}:{index:04d}",
            "accountExternalKey": config.account_external_key,
            "range": batch_range,
            "cursorCandidate": None,
            "syncMode": sync_range.mode,
            "accountSnapshot": snapshot if with_snapshot else None,
            "orders": orders,
            "deals": deals,
            "openPositions": positions,
        }

    snapshot_attached = False
    for window in windows:
        batch_range = {"fromUtc": format_utc(window.from_dt), "toUtc": format_utc(window.to_dt)}
        batches.append(
            make_payload(len(batches), batch_range, window.deals, window.orders, [], not snapshot_attached)
        )
        snapshot_attached = True

    order_chunks = _chunks(active_orders, config.max_orders_per_batch) if active_orders else [[]]
    position_chunks = _chunks(open_positions, 500) if open_positions else [[]]
    state_batches: list[tuple[list[dict[str, Any]], list[dict[str, Any]]]] = []
    max_parts = max(len(order_chunks), len(position_chunks))
    for part in range(max_parts):
        part_orders = order_chunks[part] if part < len(order_chunks) else []
        part_positions = position_chunks[part] if part < len(position_chunks) else []
        state_batches.append((part_orders, part_positions))

    for index, (part_orders, part_positions) in enumerate(state_batches):
        if not part_orders and not part_positions and batches and index > 0:
            continue
        if not part_orders and not part_positions and batches:
            # State already captured by snapshot; no active positions/orders to report.
            continue
        batches.append(
            make_payload(len(batches), overall_range, [], part_orders, part_positions, not snapshot_attached)
        )
        snapshot_attached = True

    if not snapshot_attached:
        batches.append(make_payload(len(batches), overall_range, [], [], [], True))

    return batches


def run_sync(
    config: ConnectorConfig,
    client: Any,
    transport: ApiTransport,
    *,
    now: datetime | None = None,
    mode: str | None = None,
    from_value: str | None = None,
    to_value: str | None = None,
    complete_cursor: bool = True,
    pause: Callable[[float], None] = time.sleep,
) -> SyncOutcome:
    now = now or datetime.now(timezone.utc)
    store = StateStore(config.state_dir, config.account_external_key)
    state = store.load()
    sync_range = resolve_sync_range(config, state, now, mode=mode, from_value=from_value, to_value=to_value)
    sync_run_id = deterministic_uuid(
        "tradskuy-sync",
        config.account_external_key,
        sync_range.mode,
        format_utc(sync_range.from_dt),
        format_utc(sync_range.to_dt),
    )

    try:
        client.connect()
    except Exception as error:
        raise ConnectorError(f"MT5 connection failed: {error}") from error

    log_event(
        "sync_started",
        account=masked_account(config.account_external_key),
        syncRunId=sync_run_id,
        mode=sync_range.mode,
        fromUtc=format_utc(sync_range.from_dt),
        toUtc=format_utc(sync_range.to_dt),
    )
    totals = {"received": 0, "inserted": 0, "updated": 0, "ignored": 0, "rejected": 0}
    batches_sent = 0
    try:
        batches = build_batches(config, client, sync_range, sync_run_id)
    except Exception as error:
        try:
            transport.post(
                "/api/connector/sync/complete",
                {
                    "syncRunId": sync_run_id,
                    "status": "FAILED",
                    "errorSummary": f"MT5 read failed: {type(error).__name__}: {error}"[:3900],
                },
            )
        except Exception:
            log_event("sync_failed_complete_not_sent", "warn", syncRunId=sync_run_id)
        raise

    try:
        for batch in batches:
            result = transport.post("/api/connector/sync/batch", batch)
            batches_sent += 1
            for key in totals:
                value = result.get(key, 0)
                if isinstance(value, int):
                    totals[key] += value
            log_event(
                "batch_sent",
                account=masked_account(config.account_external_key),
                syncRunId=sync_run_id,
                batchId=batch["batchId"],
                deals=len(batch["deals"]),
                orders=len(batch["orders"]),
                inserted=result.get("inserted", 0),
                updated=result.get("updated", 0),
            )
            if config.request_pause_seconds > 0:
                pause(config.request_pause_seconds)

        final_cursor = format_utc(sync_range.to_dt) if complete_cursor else None
        transport.post(
            "/api/connector/sync/complete",
            {
                "syncRunId": sync_run_id,
                "status": "COMPLETED",
                "finalCursor": final_cursor,
                "receivedCount": totals["received"],
                "insertedCount": totals["inserted"],
                "updatedCount": totals["updated"],
                "ignoredCount": totals["ignored"],
                "errorCount": totals["rejected"],
            },
        )
    except Exception as error:
        try:
            transport.post(
                "/api/connector/sync/complete",
                {
                    "syncRunId": sync_run_id,
                    "status": "FAILED",
                    "errorSummary": f"{type(error).__name__}: {error}"[:3900],
                },
            )
        except Exception:
            log_event("sync_failed_complete_not_sent", "warn", syncRunId=sync_run_id)
        raise

    if complete_cursor and sync_range.mode != "BACKFILL":
        new_state = dict(state)
        new_state["last_successful_to_utc"] = format_utc(sync_range.to_dt)
        new_state["last_sync_run_id"] = sync_run_id
        new_state["last_success_mode"] = sync_range.mode
        store.save(new_state)

    log_event(
        "sync_completed",
        account=masked_account(config.account_external_key),
        syncRunId=sync_run_id,
        mode=sync_range.mode,
        batches=batches_sent,
        **totals,
    )
    return SyncOutcome(
        sync_run_id=sync_run_id,
        mode=sync_range.mode,
        from_utc=format_utc(sync_range.from_dt),
        to_utc=format_utc(sync_range.to_dt),
        batches=batches_sent,
        received=totals["received"],
        inserted=totals["inserted"],
        updated=totals["updated"],
        ignored=totals["ignored"],
    )


def resolve_queued_backfills(config: ConnectorConfig, transport: ApiTransport) -> list[dict[str, Any]]:
    response = transport.get("/api/connector/sync/requests")
    requests = response.get("requests")
    if not isinstance(requests, list):
        raise TransportError("Tradskuy API returned an invalid backfill request list")
    return [item for item in requests if isinstance(item, dict) and item.get("id")]


def run_backfill_queue(config: ConnectorConfig, client: Any, transport: ApiTransport, **kwargs: Any) -> list[SyncOutcome]:
    outcomes: list[SyncOutcome] = []
    for request in resolve_queued_backfills(config, transport):
        outcome = run_sync(
            config,
            client,
            transport,
            mode="backfill",
            from_value=str(request["rangeFromUtc"]),
            to_value=str(request["rangeToUtc"]),
            complete_cursor=False,
            **kwargs,
        )
        transport.post(f"/api/connector/sync/requests/{request['id']}/complete", {})
        outcomes.append(outcome)
    return outcomes
