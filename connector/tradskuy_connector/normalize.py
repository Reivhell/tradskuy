"""Normalize raw MT5 records into the Tradskuy connector batch schema."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

DEAL_TYPE_MAP = {
    0: "BUY",
    1: "SELL",
    2: "BALANCE",
    3: "CREDIT",
    4: "CHARGE",
    5: "CORRECTION",
    6: "BONUS",
    7: "COMMISSION",
    8: "COMMISSION_DAILY",
    9: "COMMISSION_MONTHLY",
    10: "COMMISSION_AGENT_DAILY",
    11: "COMMISSION_AGENT_MONTHLY",
    12: "INTEREST",
    13: "BUY_CANCELED",
    14: "SELL_CANCELED",
    15: "DIVIDEND",
    16: "DIVIDEND_FRANKED",
    17: "TAX",
}
ENTRY_TYPE_MAP = {
    0: "IN",
    1: "OUT",
    2: "INOUT",
    3: "OUT_BY",
    4: "IN_BY",
}
ORDER_TYPE_MAP = {
    0: "BUY",
    1: "SELL",
    2: "BUY_LIMIT",
    3: "SELL_LIMIT",
    4: "BUY_STOP",
    5: "SELL_STOP",
    6: "BUY_STOP_LIMIT",
    7: "SELL_STOP_LIMIT",
    8: "CLOSE_BY",
}
ORDER_STATE_MAP = {
    0: "STARTED",
    1: "PLACED",
    2: "CANCELED",
    3: "PARTIAL",
    4: "FILLED",
    5: "REJECTED",
    6: "EXPIRED",
    7: "REQUEST_ADD",
    8: "REQUEST_MODIFY",
    9: "REQUEST_CANCEL",
}
POSITION_TYPE_MAP = {0: "BUY", 1: "SELL"}

# Sensitive/personal fields dropped from raw payloads sent to Tradskuy.
RAW_DROP_FIELDS = {"comment", "external_id", "login", "name", "company", "password", "investor"}


def decimal_string(value: Any, places: int = 8) -> str | None:
    if value is None or value == "":
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError) as error:
        raise ValueError(f"Invalid decimal value: {value!r}") from error
    if not number.is_finite():
        raise ValueError(f"Non-finite decimal value: {value!r}")
    if number == 0:
        return "0"
    fixed = format(number.quantize(Decimal(1).scaleb(-places)), "f")
    if "." in fixed:
        fixed = fixed.rstrip("0").rstrip(".")
    return fixed or "0"


def decimal_or_zero(value: Any) -> str:
    result = decimal_string(value)
    return result if result is not None else "0"


def to_utc_iso(value: Any) -> str | None:
    """Convert MT5 epoch seconds/milliseconds, datetime, or ISO string to UTC ISO."""
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        seconds = float(value)
        if abs(seconds) > 10_000_000_000:
            seconds /= 1000.0
        dt = datetime.fromtimestamp(seconds, tz=timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(text)
        except ValueError as error:
            raise ValueError(f"Invalid timestamp: {value!r}") from error
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    raise ValueError(f"Unsupported timestamp type: {type(value)!r}")


def _enum_name(mapping: dict[int, str], value: Any) -> str:
    if isinstance(value, str):
        return value
    try:
        return mapping[int(value)]
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError(f"Unknown MT5 enum value: {value!r}") from error


def sanitize_raw(raw: dict[str, Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    for key, value in raw.items():
        if key in RAW_DROP_FIELDS:
            continue
        if isinstance(value, datetime):
            cleaned[key] = to_utc_iso(value)
        elif isinstance(value, (str, int, float, bool)) or value is None:
            cleaned[key] = value
        else:
            cleaned[key] = str(value)
    return cleaned


def normalize_deal(raw: dict[str, Any]) -> dict[str, Any]:
    position_id = raw.get("position_id")
    order_ticket = raw.get("order")
    return {
        "sourceTicket": str(raw["ticket"]),
        "positionIdentifier": str(position_id) if position_id not in (None, "", 0) else None,
        "orderTicket": str(order_ticket) if order_ticket not in (None, "", 0) else None,
        "timeUtc": to_utc_iso(raw.get("time") if raw.get("time") is not None else raw.get("time_msc")),
        "symbol": raw.get("symbol") or None,
        "dealType": _enum_name(DEAL_TYPE_MAP, raw.get("type")),
        "entryType": _enum_name(ENTRY_TYPE_MAP, raw.get("entry", 0)),
        "volume": decimal_string(raw.get("volume")),
        "price": decimal_string(raw.get("price")),
        "profit": decimal_or_zero(raw.get("profit")),
        "commission": decimal_or_zero(raw.get("commission")),
        "swap": decimal_or_zero(raw.get("swap")),
        "fee": decimal_or_zero(raw.get("fee")),
        "currency": raw.get("currency") or None,
        "rawPayload": sanitize_raw(raw),
    }


def normalize_snapshot(raw: dict[str, Any], captured_at: Any = None) -> dict[str, Any]:
    balance = Decimal(decimal_or_zero(raw.get("balance")))
    equity = Decimal(decimal_or_zero(raw.get("equity")))
    return {
        "capturedAtUtc": to_utc_iso(captured_at if captured_at is not None else raw.get("time")),
        "currency": raw.get("currency") or "USD",
        "balance": decimal_string(balance),
        "equity": decimal_string(equity),
        "margin": decimal_or_zero(raw.get("margin")),
        "freeMargin": decimal_or_zero(raw.get("margin_free") if "margin_free" in raw else raw.get("freeMargin")),
        "floatingPnl": decimal_string(equity - balance) if "profit" not in raw else decimal_or_zero(raw.get("profit")),
    }


def normalize_open_position(raw: dict[str, Any]) -> dict[str, Any]:
    return {
        "sourceTicket": str(raw["ticket"]),
        "symbol": raw.get("symbol") or None,
        "side": _enum_name(POSITION_TYPE_MAP, raw.get("type")),
        "volume": decimal_string(raw.get("volume")),
        "priceOpen": decimal_string(raw.get("price_open")),
        "priceCurrent": decimal_string(raw.get("price_current")),
        "sl": decimal_string(raw.get("sl")),
        "tp": decimal_string(raw.get("tp")),
        "timeUtc": to_utc_iso(raw.get("time")),
        "profit": decimal_or_zero(raw.get("profit")),
        "swap": decimal_or_zero(raw.get("swap")),
    }


def normalize_order(raw: dict[str, Any]) -> dict[str, Any]:
    position_id = raw.get("position_id")
    order_type = raw.get("type")
    state = raw.get("state")
    time_setup = raw.get("time_setup") if raw.get("time_setup") is not None else raw.get("time_setup_msc")
    time_done = raw.get("time_done") if raw.get("time_done") not in (None, 0) else raw.get("time_done_msc")
    return {
        "sourceTicket": str(raw["ticket"]),
        "positionIdentifier": str(position_id) if position_id not in (None, "", 0) else None,
        "orderType": _enum_name(ORDER_TYPE_MAP, order_type) if order_type is not None else None,
        "state": _enum_name(ORDER_STATE_MAP, state) if state is not None else None,
        "symbol": raw.get("symbol") or None,
        "volumeInitial": decimal_string(raw.get("volume_initial")),
        "volumeCurrent": decimal_string(raw.get("volume_current")),
        "priceOpen": decimal_string(raw.get("price_open")),
        "sl": decimal_string(raw.get("sl")),
        "tp": decimal_string(raw.get("tp")),
        "timeSetupUtc": to_utc_iso(time_setup),
        "timeDoneUtc": to_utc_iso(time_done),
        "rawPayload": sanitize_raw(raw),
    }


def normalize_account_info(raw: dict[str, Any]) -> dict[str, Any]:
    """Return sanitized metadata only; never include broker login or owner name."""
    return {
        "currency": raw.get("currency") or "USD",
        "server": raw.get("server"),
        "company": raw.get("company"),
    }
