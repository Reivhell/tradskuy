from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from tradskuy_connector.normalize import (
    decimal_string,
    normalize_deal,
    normalize_open_position,
    normalize_order,
    normalize_snapshot,
    sanitize_raw,
    to_utc_iso,
)

FIXTURE = Path(__file__).parent / "fixtures" / "sample_mt5_records.json"


class NormalizeTests(unittest.TestCase):
    def setUp(self):
        self.fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))

    def test_decimal_precision_and_trimming(self):
        self.assertEqual(decimal_string("0.50000000"), "0.5")
        self.assertEqual(decimal_string(1.234567891), "1.23456789")
        self.assertEqual(decimal_string(-0.0), "0")
        self.assertIsNone(decimal_string(None))
        with self.assertRaises(ValueError):
            decimal_string("not-a-number")

    def test_timestamp_normalization(self):
        self.assertEqual(to_utc_iso(0), "1970-01-01T00:00:00.000Z")
        self.assertEqual(to_utc_iso(1796000400), "2026-11-30T01:00:00.000Z")
        self.assertEqual(to_utc_iso(1796000400123), "2026-11-30T01:00:00.123Z")
        self.assertEqual(to_utc_iso(datetime(2026, 1, 2, 3, 4, 5)), "2026-01-02T03:04:05.000Z")
        self.assertEqual(to_utc_iso("2026-01-02T03:04:05Z"), "2026-01-02T03:04:05.000Z")

    def test_normalize_deal_and_sanitize_raw(self):
        raw = self.fixture["deals"][0]
        deal = normalize_deal(raw)
        self.assertEqual(deal["sourceTicket"], "5001")
        self.assertEqual(deal["positionIdentifier"], "3001")
        self.assertEqual(deal["orderTicket"], "4001")
        self.assertEqual(deal["dealType"], "BUY")
        self.assertEqual(deal["entryType"], "IN")
        self.assertEqual(deal["volume"], "0.5")
        self.assertEqual(deal["price"], "2000.25")
        self.assertEqual(deal["commission"], "-3.5")
        self.assertEqual(deal["currency"], "USD")
        self.assertNotIn("comment", deal["rawPayload"])
        self.assertNotIn("external_id", deal["rawPayload"])
        self.assertEqual(deal["rawPayload"]["ticket"], 5001)

    def test_balance_deal_has_no_position(self):
        deal = normalize_deal(self.fixture["deals"][3])
        self.assertEqual(deal["dealType"], "BALANCE")
        self.assertIsNone(deal["positionIdentifier"])
        self.assertEqual(deal["profit"], "500")

    def test_inout_and_unknown_enum(self):
        raw = {**self.fixture["deals"][1], "entry": 2, "type": 1}
        deal = normalize_deal(raw)
        self.assertEqual(deal["entryType"], "INOUT")
        self.assertEqual(deal["dealType"], "SELL")
        with self.assertRaises(ValueError):
            normalize_deal({**raw, "entry": 99})

    def test_snapshot(self):
        snap = normalize_snapshot(self.fixture["account"], captured_at=datetime(2026, 12, 24, tzinfo=timezone.utc))
        self.assertEqual(snap["capturedAtUtc"], "2026-12-24T00:00:00.000Z")
        self.assertEqual(snap["balance"], "1250.5")
        self.assertEqual(snap["equity"], "1270.25")
        self.assertEqual(snap["freeMargin"], "1220.25")
        self.assertEqual(snap["floatingPnl"], "19.75")
        self.assertEqual(snap["currency"], "USD")

    def test_open_position(self):
        position = normalize_open_position(self.fixture["open_positions"][0])
        self.assertEqual(position["side"], "SELL")
        self.assertEqual(position["symbol"], "EURUSD")
        self.assertEqual(position["priceOpen"], "1.1")
        self.assertEqual(position["priceCurrent"], "1.095")
        self.assertNotIn("comment", position)

    def test_order(self):
        order = normalize_order(self.fixture["orders"][0])
        self.assertEqual(order["orderType"], "BUY")
        self.assertEqual(order["state"], "FILLED")
        self.assertEqual(order["positionIdentifier"], "3001")
        self.assertTrue(order["timeSetupUtc"].endswith("Z"))
        self.assertTrue(order["timeDoneUtc"].endswith("Z"))
        self.assertNotIn("comment", order["rawPayload"])

    def test_sanitize_drops_credentials(self):
        cleaned = sanitize_raw({"login": 1, "name": "x", "company": "y", "password": "p", "investor": "i", "symbol": "XAUUSD"})
        self.assertEqual(cleaned, {"symbol": "XAUUSD"})


if __name__ == "__main__":
    unittest.main()
