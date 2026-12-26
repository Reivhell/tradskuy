"""Command line entry point for the Tradskuy read-only connector."""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any, Sequence

from .config import load_config
from .errors import AuthorizationError, ConfigError, ConnectorError, TransportError
from .mt5_client import MT5Client
from .sync_runner import log_event, run_backfill_queue, run_sync
from .transport import ApiTransport


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="tradskuy-connector", description="Read-only MT5 sync connector for Tradskuy")
    subparsers = parser.add_subparsers(dest="command", required=True)

    run_parser = subparsers.add_parser("run", help="Run an incremental, initial, or explicit range sync")
    run_parser.add_argument("--config", required=True, help="Path to connector config JSON")
    run_parser.add_argument("--from", dest="from_value", help="Explicit range start (ISO-8601 UTC or YYYY-MM-DD)")
    run_parser.add_argument("--to", dest="to_value", help="Explicit range end (ISO-8601 UTC or YYYY-MM-DD)")
    run_parser.add_argument("--no-cursor", action="store_true", help="Do not change the incremental cursor")

    queue_parser = subparsers.add_parser("backfill-queue", help="Process queued backfill requests from Tradskuy")
    queue_parser.add_argument("--config", required=True, help="Path to connector config JSON")

    check_parser = subparsers.add_parser("check-config", help="Validate configuration without contacting MT5 or the API")
    check_parser.add_argument("--config", required=True, help="Path to connector config JSON")

    return parser


def _redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: ("***" if "token" in key.lower() or "password" in key.lower() else _redact(item)) for key, item in value.items()}
    if isinstance(value, list):
        return [_redact(item) for item in value]
    return value


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        config = load_config(args.config)
    except ConfigError as error:
        print(f"Configuration error: {error}", file=sys.stderr)
        return 2

    if args.command == "check-config":
        print(json.dumps({"ok": True, "apiBaseUrl": config.api_base_url, "account": "configured"}, indent=2))
        return 0

    client = MT5Client(terminal_path=config.terminal_path)
    transport = ApiTransport(
        config.api_base_url,
        config.token,
        timeout_seconds=config.request_timeout_seconds,
        max_retries=config.batch_retries,
        retry_base_seconds=config.retry_base_seconds,
    )
    try:
        if args.command == "run":
            explicit = args.from_value or args.to_value
            if explicit and not (args.from_value and args.to_value):
                print("Both --from and --to are required for an explicit range.", file=sys.stderr)
                return 2
            outcome = run_sync(
                config,
                client,
                transport,
                mode="backfill" if args.from_value else None,
                from_value=args.from_value,
                to_value=args.to_value,
                complete_cursor=not explicit and not args.no_cursor,
            )
            print(json.dumps(_redact(outcome.__dict__), indent=2, sort_keys=True))
            return 0
        if args.command == "backfill-queue":
            outcomes = run_backfill_queue(config, client, transport)
            print(json.dumps({"processed": len(outcomes), "outcomes": [_redact(o.__dict__) for o in outcomes]}, indent=2))
            return 0
        parser.print_help()
        return 2
    except AuthorizationError as error:
        log_event("sync_auth_error", "error", code=error.code, status=error.status)
        print("Authorization failed. Check that the connector token is active and belongs to the configured account.", file=sys.stderr)
        return 3
    except TransportError as error:
        log_event("sync_transport_error", "error", code=error.code, status=error.status, retryable=error.retryable)
        print(f"API error: {error}", file=sys.stderr)
        return 4
    except ConnectorError as error:
        log_event("sync_connector_error", "error", type=type(error).__name__)
        print(f"Connector error: {error}", file=sys.stderr)
        return 1
    finally:
        try:
            client.disconnect()
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
