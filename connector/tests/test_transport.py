from __future__ import annotations

import io
import json
import unittest
import urllib.error

from tradskuy_connector.errors import AuthorizationError, TransportError, ValidationError
from tradskuy_connector.transport import ApiTransport


class FakeResponse:
    def __init__(self, status: int, payload: dict | str):
        self.status = status
        self._body = payload if isinstance(payload, str) else json.dumps(payload)

    def read(self):
        return self._body.encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def http_error(status: int, body: dict, headers: dict | None = None):
    return urllib.error.HTTPError(
        "https://api.example.test/api/connector/sync/batch",
        status,
        "error",
        headers or {},
        io.BytesIO(json.dumps(body).encode("utf-8")),
    )


class TransportTests(unittest.TestCase):
    def make(self, outcomes, sleeps=None):
        recorded = {"requests": [], "sleeps": sleeps if sleeps is not None else []}

        def opener(request, timeout=None):
            recorded["requests"].append((request.get_method(), request.full_url, dict(request.header_items()), timeout))
            outcome = outcomes.pop(0)
            if isinstance(outcome, Exception):
                raise outcome
            status, payload = outcome[0], outcome[1]
            headers = outcome[2] if len(outcome) > 2 else {}
            if status >= 400:
                raise urllib.error.HTTPError(
                    request.full_url,
                    status,
                    "error",
                    headers,
                    io.BytesIO(payload.encode("utf-8") if isinstance(payload, str) else json.dumps(payload).encode("utf-8")),
                )
            return FakeResponse(status, payload)

        transport = ApiTransport(
            "https://api.example.test",
            "secret-token",
            timeout_seconds=10,
            max_retries=2,
            retry_base_seconds=0.01,
            sleep=recorded["sleeps"].append,
            opener=opener,
        )
        return transport, recorded

    def test_post_success_sets_auth_header_and_json(self):
        transport, recorded = self.make([(200, {"ok": True})])
        result = transport.post("/api/connector/sync/batch", {"batchId": "b1"})
        self.assertEqual(result, {"ok": True})
        method, url, headers, timeout = recorded["requests"][0]
        self.assertEqual(method, "POST")
        self.assertEqual(url, "https://api.example.test/api/connector/sync/batch")
        self.assertEqual(headers.get("Authorization"), "Bearer secret-token")
        self.assertEqual(headers.get("Content-type"), "application/json")
        self.assertEqual(timeout, 10)

    def test_retries_transient_5xx_then_succeeds(self):
        sleeps = []
        transport, recorded = self.make(
            [(503, {"error": {"code": "INGESTION_FAILED", "message": "try later", "retryable": True}}), (200, {"ok": True})],
            sleeps,
        )
        self.assertEqual(transport.post("/api/connector/sync/batch", {}), {"ok": True})
        self.assertEqual(len(recorded["requests"]), 2)
        self.assertEqual(len(sleeps), 1)
        self.assertLess(sleeps[0], 1.0)

    def test_does_not_retry_auth_or_validation_errors(self):
        transport, recorded = self.make([(401, {"error": {"code": "UNAUTHENTICATED", "message": "bad token"}})])
        with self.assertRaises(AuthorizationError) as ctx:
            transport.post("/api/connector/sync/batch", {})
        self.assertEqual(ctx.exception.status, 401)
        self.assertEqual(len(recorded["requests"]), 1)

        transport, recorded = self.make([(400, {"error": {"code": "VALIDATION_ERROR", "message": "invalid"}})])
        with self.assertRaises(ValidationError):
            transport.post("/api/connector/sync/batch", {})
        self.assertEqual(len(recorded["requests"]), 1)

    def test_retries_429_honoring_retry_after(self):
        sleeps = []
        transport, recorded = self.make(
            [
                (429, {"error": {"code": "AI_RATE_LIMITED", "message": "slow down", "retryable": True}}, {"Retry-After": "0"}),
                (200, {"ok": True}),
            ],
            sleeps,
        )
        transport.post("/api/connector/sync/batch", {})
        self.assertEqual(len(recorded["requests"]), 2)
        self.assertEqual(len(sleeps), 1)

    def test_network_error_exhausts_retries(self):
        sleeps = []
        transport, recorded = self.make(
            [
                urllib.error.URLError("connection refused"),
                urllib.error.URLError("connection refused"),
                urllib.error.URLError("connection refused"),
            ],
            sleeps,
        )
        with self.assertRaises(TransportError) as ctx:
            transport.post("/api/connector/sync/batch", {})
        self.assertTrue(ctx.exception.retryable)
        self.assertEqual(len(recorded["requests"]), 3)
        self.assertEqual(len(sleeps), 2)

    def test_get_request_without_body(self):
        transport, recorded = self.make([(200, {"requests": []})])
        self.assertEqual(transport.get("/api/connector/sync/requests", {"a": "b"}), {"requests": []})
        method, url, headers, timeout = recorded["requests"][0]
        self.assertEqual(method, "GET")
        self.assertEqual(url, "https://api.example.test/api/connector/sync/requests?a=b")
        self.assertNotIn("Content-type", headers)
        self.assertIn("Authorization", headers)


if __name__ == "__main__":
    unittest.main()
