"""Explicit error types for the Tradskuy connector."""

from __future__ import annotations


class ConnectorError(Exception):
    """Base error for connector failures."""


class ConfigError(ConnectorError):
    """Configuration is missing or invalid."""


class ConnectionError_(ConnectorError):
    """MT5 terminal connection failed."""


class ReadOnlyViolation(ConnectorError):
    """Raised if source calls an execution-related MT5 function."""


class HistoryReadError(ConnectorError):
    """History or account data could not be fetched from MT5."""


class TransportError(ConnectorError):
    """Network/API failure while talking to Tradskuy."""

    def __init__(self, message: str, *, status: int | None = None, code: str | None = None, retryable: bool = False):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retryable = retryable


class AuthorizationError(TransportError):
    """Connector token was rejected or revoked."""


class ValidationError(TransportError):
    """The API rejected the batch payload."""
