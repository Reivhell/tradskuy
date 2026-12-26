"""HTTP transport to the Tradskuy API with bounded retry and backoff."""

from __future__ import annotations

import json
import random
import time
import urllib.error
import urllib.request
from typing import Any, Callable

from .errors import AuthorizationError, TransportError, ValidationError


class ApiTransport:
    def __init__(
        self,
        api_base_url: str,
        token: str,
        *,
        timeout_seconds: int = 30,
        max_retries: int = 4,
        retry_base_seconds: float = 1.5,
        sleep: Callable[[float], None] = time.sleep,
        opener: Callable[..., Any] | None = None,
    ):
        self.api_base_url = api_base_url.rstrip("/")
        self._token = token
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self.retry_base_seconds = retry_base_seconds
        self._sleep = sleep
        self._opener = opener or urllib.request.urlopen

    def post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", path, payload)

    def get(self, path: str, query: dict[str, str] | None = None) -> dict[str, Any]:
        full_path = path
        if query:
            from urllib.parse import urlencode

            full_path = f"{path}?{urlencode(query)}"
        return self._request("GET", full_path, None)

    def _request(self, method: str, path: str, payload: dict[str, Any] | None) -> dict[str, Any]:
        url = f"{self.api_base_url}{path}"
        body = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/json",
            "User-Agent": "TradskuyConnector/1.0",
        }
        if body is not None:
            headers["Content-Type"] = "application/json"

        attempt = 0
        while True:
            request = urllib.request.Request(url, data=body, headers=headers, method=method)
            try:
                with self._opener(request, timeout=self.timeout_seconds) as response:
                    raw = response.read().decode("utf-8")
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as error:
                status = error.code
                body_text = ""
                try:
                    body_text = error.read().decode("utf-8")
                except Exception:
                    pass
                code, message, retryable = _parse_error_body(body_text, status)
                if status in (401, 403):
                    raise AuthorizationError(message, status=status, code=code, retryable=False) from None
                if status in (400, 404, 409, 413, 422):
                    raise ValidationError(message, status=status, code=code, retryable=False) from None
                transient = retryable or status == 429 or status >= 500
                if transient and attempt < self.max_retries:
                    self._backoff(attempt, error.headers.get("Retry-After") if error.headers else None)
                    attempt += 1
                    continue
                raise TransportError(message, status=status, code=code, retryable=transient) from None
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as error:
                if attempt < self.max_retries:
                    self._backoff(attempt, None)
                    attempt += 1
                    continue
                raise TransportError(f"Network error contacting Tradskuy API: {error}", retryable=True) from None

    def _backoff(self, attempt: int, retry_after: str | None) -> None:
        delay = self.retry_base_seconds * (2**attempt)
        if retry_after:
            try:
                delay = max(delay, float(retry_after))
            except ValueError:
                pass
        delay = min(delay, 30.0)
        self._sleep(delay + random.uniform(0, 0.25))


def _parse_error_body(body_text: str, status: int) -> tuple[str | None, str, bool]:
    try:
        data = json.loads(body_text)
        error = data.get("error", {}) if isinstance(data, dict) else {}
        code = error.get("code") if isinstance(error, dict) else None
        message = error.get("message") if isinstance(error, dict) else None
        retryable = bool(error.get("retryable", False)) if isinstance(error, dict) else False
        return code, message or f"Tradskuy API returned HTTP {status}", retryable
    except (ValueError, TypeError):
        return None, f"Tradskuy API returned HTTP {status}", status >= 500
