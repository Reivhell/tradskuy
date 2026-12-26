"""MT5 client isolation layer — READ-ONLY.

Only initialization, shutdown, and data reads are exposed. Never add any
trade execution or order-modification call here. The tests audit this source
file for forbidden execution identifiers.
"""

from __future__ import annotations

from typing import Any

from .errors import ConnectionError_, HistoryReadError


class MT5Client:
    """Thin read-only wrapper around the MetaTrader5 Python package."""

    def __init__(self, mt5_module: Any = None, terminal_path: str | None = None):
        self._mt5 = mt5_module
        self._terminal_path = terminal_path
        self._connected = False

    def _module(self) -> Any:
        if self._mt5 is None:
            try:
                import MetaTrader5 as mt5  # type: ignore[import-not-found]
            except ImportError as error:
                raise ConnectionError_(
                    "MetaTrader5 package is not installed. Install requirements on the Windows terminal machine."
                ) from error
            self._mt5 = mt5
        return self._mt5

    def connect(self) -> dict[str, Any]:
        mt5 = self._module()
        kwargs: dict[str, Any] = {}
        if self._terminal_path:
            kwargs["path"] = self._terminal_path
        if not mt5.initialize(**kwargs):
            code, message = mt5.last_error()
            raise ConnectionError_(f"MT5 initialize failed ({code}): {message}")
        if not mt5.terminal_info():
            code, message = mt5.last_error()
            mt5.shutdown()
            raise ConnectionError_(f"MT5 terminal info unavailable ({code}): {message}")
        info = mt5.account_info()
        if info is None:
            code, message = mt5.last_error()
            mt5.shutdown()
            raise ConnectionError_(f"MT5 account info unavailable ({code}): {message}")
        self._connected = True
        return _as_dict(info)

    def disconnect(self) -> None:
        if self._connected:
            try:
                self._module().shutdown()
            finally:
                self._connected = False

    def _require_connected(self) -> Any:
        if not self._connected:
            raise ConnectionError_("MT5 client is not connected")
        return self._module()

    def account_info(self) -> dict[str, Any]:
        mt5 = self._require_connected()
        info = mt5.account_info()
        if info is None:
            code, message = mt5.last_error()
            raise HistoryReadError(f"MT5 account_info failed ({code}): {message}")
        return _as_dict(info)

    def open_positions(self) -> list[dict[str, Any]]:
        mt5 = self._require_connected()
        rows = mt5.positions_get()
        if rows is None:
            code, message = mt5.last_error()
            raise HistoryReadError(f"MT5 positions_get failed ({code}): {message}")
        return [_as_dict(row) for row in rows]

    def active_orders(self) -> list[dict[str, Any]]:
        mt5 = self._require_connected()
        rows = mt5.orders_get()
        if rows is None:
            code, message = mt5.last_error()
            raise HistoryReadError(f"MT5 orders_get failed ({code}): {message}")
        return [_as_dict(row) for row in rows]

    def history_orders(self, date_from, date_to) -> list[dict[str, Any]]:
        mt5 = self._require_connected()
        rows = mt5.history_orders_get(date_from, date_to)
        if rows is None:
            code, message = mt5.last_error()
            raise HistoryReadError(f"MT5 history_orders_get failed ({code}): {message}")
        return [_as_dict(row) for row in rows]

    def history_deals(self, date_from, date_to) -> list[dict[str, Any]]:
        mt5 = self._require_connected()
        rows = mt5.history_deals_get(date_from, date_to)
        if rows is None:
            code, message = mt5.last_error()
            raise HistoryReadError(f"MT5 history_deals_get failed ({code}): {message}")
        return [_as_dict(row) for row in rows]


def _as_dict(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return dict(value)
    if hasattr(value, "_asdict"):
        return dict(value._asdict())
    if hasattr(value, "tuple"):
        return dict(value.tuple())
    raise TypeError(f"Unsupported MT5 record type: {type(value)!r}")
