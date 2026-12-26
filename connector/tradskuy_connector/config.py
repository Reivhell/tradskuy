"""Connector configuration and local secret loading.

The MT5 broker password is never read or stored. The connector token should be
provided through the ``TRADSKUY_CONNECTOR_TOKEN`` environment variable or a
separately protected ``token_file``; storing it inline in config is supported
only as a fallback and emits a warning.
"""

from __future__ import annotations

import json
import os
import stat
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from .errors import ConfigError

TOKEN_ENV = "TRADSKUY_CONNECTOR_TOKEN"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


@dataclass(frozen=True)
class ConnectorConfig:
    api_base_url: str
    account_external_key: str
    token: str
    terminal_path: str | None = None
    lookback_days: int = 30
    overlap_seconds: int = 120
    page_window_seconds: int = 86400
    max_deals_per_batch: int = 1500
    max_orders_per_batch: int = 400
    request_timeout_seconds: int = 30
    state_dir: str = "state"
    batch_retries: int = 4
    retry_base_seconds: float = 1.5
    request_pause_seconds: float = 0.25


def _require_int(data: dict, key: str, default: int, minimum: int, maximum: int) -> int:
    value = data.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ConfigError(f"config field {key} must be an integer")
    if value < minimum or value > maximum:
        raise ConfigError(f"config field {key} must be between {minimum} and {maximum}")
    return value


def validate_api_url(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ConfigError("api_base_url must be an http(s) URL")
    if parsed.scheme != "https" and parsed.hostname not in LOCAL_HOSTS:
        raise ConfigError("api_base_url must use https except for localhost development")
    return value.rstrip("/")


def _read_token_file(path: Path) -> str:
    try:
        mode = path.stat().st_mode
    except OSError as error:
        raise ConfigError(f"cannot read token_file: {error}") from error
    if os.name != "nt" and stat.S_IMODE(mode) & 0o077:
        raise ConfigError("token_file permissions must not allow group/other access (use chmod 600)")
    token = path.read_text(encoding="utf-8").strip()
    if not token:
        raise ConfigError("token_file is empty")
    return token


def load_config(path: str | os.PathLike[str], *, environ: dict[str, str] | None = None) -> ConnectorConfig:
    env = os.environ if environ is None else environ
    config_path = Path(path)
    try:
        data = json.loads(config_path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise ConfigError(f"config file not found: {config_path}") from error
    except json.JSONDecodeError as error:
        raise ConfigError(f"config file is not valid JSON: {error}") from error
    except OSError as error:
        raise ConfigError(f"cannot read config file: {error}") from error
    if not isinstance(data, dict):
        raise ConfigError("config root must be a JSON object")

    account_key = data.get("account_external_key")
    if not isinstance(account_key, str) or not account_key.strip():
        raise ConfigError("account_external_key is required")
    api_url = data.get("api_base_url")
    if not isinstance(api_url, str) or not api_url.strip():
        raise ConfigError("api_base_url is required")
    api_url = validate_api_url(api_url.strip())

    token = env.get(TOKEN_ENV, "").strip()
    if not token:
        token_file = data.get("token_file")
        if isinstance(token_file, str) and token_file.strip():
            candidate = Path(token_file)
            if not candidate.is_absolute():
                candidate = (config_path.parent / candidate).resolve()
            token = _read_token_file(candidate)
    if not token:
        inline = data.get("connector_token")
        if isinstance(inline, str) and inline.strip():
            print("[warn] connector_token in config is discouraged; prefer TRADSKUY_CONNECTOR_TOKEN or token_file", file=sys.stderr)
            token = inline.strip()
    if not token:
        raise ConfigError(f"connector token required via {TOKEN_ENV}, token_file, or connector_token")

    terminal_path = data.get("terminal_path")
    if terminal_path is not None and (not isinstance(terminal_path, str) or not terminal_path.strip()):
        raise ConfigError("terminal_path must be a non-empty string when provided")

    state_dir = data.get("state_dir", "state")
    if not isinstance(state_dir, str) or not state_dir.strip():
        raise ConfigError("state_dir must be a non-empty string")
    state_path = Path(state_dir)
    if not state_path.is_absolute():
        state_path = (config_path.parent / state_path).resolve()

    return ConnectorConfig(
        api_base_url=api_url,
        account_external_key=account_key.strip(),
        token=token,
        terminal_path=terminal_path.strip() if isinstance(terminal_path, str) else None,
        lookback_days=_require_int(data, "lookback_days", 30, 1, 3650),
        overlap_seconds=_require_int(data, "overlap_seconds", 120, 0, 86400),
        page_window_seconds=_require_int(data, "page_window_seconds", 86400, 300, 7 * 86400),
        max_deals_per_batch=_require_int(data, "max_deals_per_batch", 1500, 1, 2000),
        max_orders_per_batch=_require_int(data, "max_orders_per_batch", 400, 1, 500),
        request_timeout_seconds=_require_int(data, "request_timeout_seconds", 30, 5, 300),
        state_dir=str(state_path),
        batch_retries=_require_int(data, "batch_retries", 4, 0, 10),
        retry_base_seconds=float(data.get("retry_base_seconds", 1.5)),
        request_pause_seconds=float(data.get("request_pause_seconds", 0.25)),
    )
