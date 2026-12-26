from __future__ import annotations

import copy
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from tradskuy_connector.config import ConnectorConfig
from tradskuy_connector.errors import TransportError
from tradskuy_connector.sync_runner import (
    StateStore,
    run_backfill_queue,
    run_sync,
)

FIXTURE = Path(__file__).parent / "fixtures" / "sample_mt5_records.json"


def config_for(state_dir: str, **overrides) -> ConnectorConfig:
    base = dict(
        api_base_url="https://api.example.test",
        account_external_key="acct-1",
        token="secret-token",
        lookback_days=1,
        overlap_seconds=120,
        page_window_seconds=86400,
        max_deals_per_batch=1500,
        max_orders_per_batch=400,
        request_timeout_seconds=30,
        state_dir=state_dir,
        batch_retries=2,
        retry_base_seconds=0.01,
        request_pause_seconds=0,
    )
    base.update(overrides)
    return ConnectorConfig(**base)


class FakeMT5Client:
    def __init__(self, fixture: dict | None = None):
        self.fixture = fixture or json.loads(FIXTURE.read_text(encoding="utf-8"))
        self.deals = self.fixture["deals"]
        self.orders = self.fixture["orders"]
        self.positions = self.fixture["open_positions"]
        self.active = [
            {
                "ticket": 4999,
                "position_id": 0,
                "time_setup": 1796000500,
                "type": 4,
                "state": 1,
                "symbol": "XAUUSD",
                "volume_initial": 0.1,
                "volume_current": 0.1,
                "price_open": 1950.0,
                "sl": 1940.0,
                "tp": 1970.0,
            }
        ]
        self.connected = False
        self.calls: list[tuple] = []
        self.connect_error: Exception | None = None

    def connect(self):
        self.calls.append(("connect",))
        if self.connect_error:
            raise self.connect_error
        self.connected = True

    def disconnect(self):
        self.connected = False

    def account_info(self):
        return self.fixture["account"]

    def open_positions(self):
        return self.positions

    def active_orders(self):
        return self.active

    def history_deals(self, date_from, date_to):
        self.calls.append(("history_deals", date_from, date_to))
        return [d for d in self.deals if date_from <= d["time"] < date_to]

    def history_orders(self, date_from, date_to):
        self.calls.append(("history_orders", date_from, date_to))
        return [o for o in self.orders if date_from <= o["time_setup"] < date_to]


class FakeTransport:
    def __init__(self):
        self.calls: list[tuple[str, str, dict | None]] = []
        self.fail_batch_on: int | None = None
        self.batch_attempts = 0
        self.queued: list[dict] = []

    def post(self, path: str, payload: dict):
        self.calls.append(("POST", path, copy.deepcopy(payload)))
        if path == "/api/connector/sync/batch":
            self.batch_attempts += 1
            if self.fail_batch_on is not None and self.batch_attempts == self.fail_batch_on:
                raise TransportError("simulated failure", retryable=True)
            return {
                "batchId": payload["batchId"],
                "syncRunId": payload["syncRunId"],
                "status": "COMPLETED",
                "received": len(payload["deals"]) + len(payload["orders"]) + len(payload["openPositions"]),
                "inserted": len(payload["deals"]),
                "updated": len(payload["orders"]),
                "ignored": 0,
                "rejected": 0,
                "positionsReconciled": 1,
            }
        if path == "/api/connector/sync/complete":
            return {"syncRunId": payload["syncRunId"], "status": payload["status"]}
        if path.endswith("/complete"):
            return {"ok": True}
        raise AssertionError(f"unexpected POST {path}")

    def get(self, path: str, query=None):
        self.calls.append(("GET", path, None))
        if path == "/api/connector/sync/requests":
            return {"requests": self.queued}
        raise AssertionError(f"unexpected GET {path}")

    def batch_payloads(self):
        return [payload for method, path, payload in self.calls if path == "/api/connector/sync/batch"]

    def complete_payloads(self):
        return [payload for method, path, payload in self.calls if path == "/api/connector/sync/complete"]


class SyncRunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.config = config_for(self.tmp.name)

    def test_initial_sync_builds_bounded_batches_and_advances_state(self):
        client = FakeMT5Client()
        transport = FakeTransport()
        now = datetime(2026, 12, 1, tzinfo=timezone.utc)
        outcome = run_sync(self.config, client, transport, now=now)
        self.assertEqual(outcome.mode, "INITIAL")
        self.assertEqual(outcome.to_utc, "2026-12-01T00:00:00.000Z")
        payloads = transport.batch_payloads()
        self.assertGreaterEqual(len(payloads), 1)
        all_deals = [d for payload in payloads for d in payload["deals"]]
        all_orders = [o for payload in payloads for o in payload["orders"]]
        self.assertEqual(sorted(d["sourceTicket"] for d in all_deals), ["5001", "5002", "5003", "5004"])
        self.assertIn("4999", [o["sourceTicket"] for o in all_orders])
        self.assertTrue(any(payload["openPositions"] for payload in payloads))
        self.assertEqual(sum(1 for payload in payloads if payload["accountSnapshot"]), 1)
        self.assertTrue(all("comment" not in d["rawPayload"] for d in all_deals))

        complete = transport.complete_payloads()[-1]
        self.assertEqual(complete["status"], "COMPLETED")
        self.assertEqual(complete["finalCursor"], "2026-12-01T00:00:00.000Z")
        self.assertEqual(complete["receivedCount"], outcome.received)
        state = StateStore(self.tmp.name, "acct-1").load()
        self.assertEqual(state["last_successful_to_utc"], "2026-12-01T00:00:00.000Z")

    def test_retry_identity_is_stable_for_same_range(self):
        now = datetime(2026, 12, 1, tzinfo=timezone.utc)
        transport1 = FakeTransport()
        run_sync(self.config, FakeMT5Client(), transport1, now=now, mode="backfill", from_value="2026-11-30T00:00:00Z", to_value="2026-12-01T00:00:00Z")
        transport2 = FakeTransport()
        run_sync(self.config, FakeMT5Client(), transport2, now=now, mode="backfill", from_value="2026-11-30T00:00:00Z", to_value="2026-12-01T00:00:00Z")
        p1, p2 = transport1.batch_payloads(), transport2.batch_payloads()
        self.assertEqual([p["syncRunId"] for p in p1], [p["syncRunId"] for p in p2])
        self.assertEqual([p["batchId"] for p in p1], [p["batchId"] for p in p2])
        self.assertEqual([p["deals"] for p in p1], [p["deals"] for p in p2])
        self.assertEqual([p["orders"] for p in p1], [p["orders"] for p in p2])
        self.assertEqual([p["openPositions"] for p in p1], [p["openPositions"] for p in p2])

    def test_failed_batch_reports_failure_and_does_not_advance_cursor(self):
        transport = FakeTransport()
        transport.fail_batch_on = 1
        with self.assertRaises(TransportError):
            run_sync(self.config, FakeMT5Client(), transport, now=datetime(2026, 12, 1, tzinfo=timezone.utc))
        complete = transport.complete_payloads()[-1]
        self.assertEqual(complete["status"], "FAILED")
        self.assertIn("simulated failure", complete["errorSummary"])
        self.assertEqual(StateStore(self.tmp.name, "acct-1").load(), {})

    def test_incremental_sync_uses_overlap_cursor(self):
        StateStore(self.tmp.name, "acct-1").save({"last_successful_to_utc": "2026-11-30T12:00:00.000Z"})
        client = FakeMT5Client()
        transport = FakeTransport()
        outcome = run_sync(self.config, client, transport, now=datetime(2026, 12, 1, tzinfo=timezone.utc))
        self.assertEqual(outcome.mode, "INCREMENTAL")
        self.assertEqual(outcome.from_utc, "2026-11-30T11:58:00.000Z")
        self.assertEqual(outcome.to_utc, "2026-12-01T00:00:00.000Z")
        complete = transport.complete_payloads()[-1]
        self.assertEqual(complete["finalCursor"], "2026-12-01T00:00:00.000Z")

    def test_oversized_windows_split_deterministically(self):
        raw_template = json.loads(FIXTURE.read_text(encoding="utf-8"))["deals"][0]
        deals = []
        for index in range(7):
            deal = dict(raw_template)
            deal["ticket"] = 7000 + index
            deal["position_id"] = 8000 + index
            deal["time"] = 1796000400 + index * 5
            deals.append(deal)
        fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
        fixture["deals"] = deals
        fixture["orders"] = []
        fixture["open_positions"] = []
        small = config_for(self.tmp.name, max_deals_per_batch=2, page_window_seconds=60)
        transport = FakeTransport()
        run_sync(
            small,
            FakeMT5Client(fixture),
            transport,
            mode="backfill",
            from_value="2026-11-30T00:00:00Z",
            to_value="2026-11-30T02:00:00Z",
            complete_cursor=False,
        )
        payloads = transport.batch_payloads()
        tickets = [d["sourceTicket"] for payload in payloads for d in payload["deals"]]
        self.assertEqual(sorted(tickets), sorted(str(7000 + i) for i in range(7)))
        self.assertEqual(len(tickets), len(set(tickets)))
        self.assertTrue(all(len(payload["deals"]) <= 2 for payload in payloads))

    def test_backfill_queue_preserves_incremental_cursor(self):
        StateStore(self.tmp.name, "acct-1").save({"last_successful_to_utc": "2026-11-25T00:00:00.000Z"})
        client = FakeMT5Client()
        transport = FakeTransport()
        transport.queued = [
            {
                "id": "req-1",
                "rangeFromUtc": "2026-11-01T00:00:00.000Z",
                "rangeToUtc": "2026-11-02T00:00:00.000Z",
            }
        ]
        outcomes = run_backfill_queue(self.config, client, transport)
        self.assertEqual(len(outcomes), 1)
        self.assertEqual(outcomes[0].mode, "BACKFILL")
        complete = transport.complete_payloads()[-1]
        self.assertEqual(complete["status"], "COMPLETED")
        self.assertIsNone(complete["finalCursor"])
        self.assertIn(("POST", "/api/connector/sync/requests/req-1/complete", {}), transport.calls)
        state = StateStore(self.tmp.name, "acct-1").load()
        self.assertEqual(state["last_successful_to_utc"], "2026-11-25T00:00:00.000Z")
        self.assertNotIn("last_sync_run_id", state)

    def test_connect_error_is_wrapped(self):
        client = FakeMT5Client()
        client.connect_error = RuntimeError("terminal offline")
        transport = FakeTransport()
        with self.assertRaises(Exception) as ctx:
            run_sync(self.config, client, transport, now=datetime(2026, 12, 1, tzinfo=timezone.utc))
        self.assertIn("MT5 connection failed", str(ctx.exception))
        self.assertEqual(transport.calls, [])


if __name__ == "__main__":
    unittest.main()
