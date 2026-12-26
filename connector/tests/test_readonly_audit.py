from __future__ import annotations

import ast
import unittest
from pathlib import Path

CONNECTOR_ROOT = Path(__file__).resolve().parents[1]
PACKAGE_DIR = CONNECTOR_ROOT / "tradskuy_connector"
PROBE = CONNECTOR_ROOT / "diagnostics" / "probe_mt5.py"

FORBIDDEN_CALLS = {
    "order_send",
    "order_check",
    "positions_close",
    "positions_modify",
    "order_modify",
    "close_position",
    "place_order",
}

ALLOWED_MT5_CLIENT_METHODS = {
    "connect",
    "disconnect",
    "account_info",
    "open_positions",
    "active_orders",
    "history_orders",
    "history_deals",
}


class ReadOnlyAuditTests(unittest.TestCase):
    def python_files(self):
        files = sorted(PACKAGE_DIR.glob("*.py"))
        if PROBE.exists():
            files.append(PROBE)
        return files

    def test_no_trade_execution_calls_anywhere(self):
        violations = []
        for path in self.python_files():
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Call):
                    func = node.func
                    name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else None
                    if name in FORBIDDEN_CALLS:
                        violations.append(f"{path.name}:{node.lineno}: {name}")
                elif isinstance(node, ast.Attribute) and node.attr in FORBIDDEN_CALLS:
                    violations.append(f"{path.name}:{node.lineno}: attr {node.attr}")
        self.assertEqual(violations, [])

    def test_mt5_client_exposes_only_connect_disconnect_and_read_methods(self):
        path = PACKAGE_DIR / "mt5_client.py"
        tree = ast.parse(path.read_text(encoding="utf-8"))
        methods = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef) and node.name == "MT5Client":
                for item in node.body:
                    if isinstance(item, ast.FunctionDef) and not item.name.startswith("_"):
                        methods.add(item.name)
        self.assertEqual(methods, ALLOWED_MT5_CLIENT_METHODS)

    def test_mt5_client_does_not_reference_execution_constants(self):
        source = (PACKAGE_DIR / "mt5_client.py").read_text(encoding="utf-8")
        for token in ("TRADE_ACTION_DEAL", "TRADE_ACTION_PENDING", "TRADE_ACTION_SLTP", "TRADE_ACTION_REMOVE"):
            self.assertNotIn(token, source)

    def test_probe_has_no_execution_references(self):
        if not PROBE.exists():
            self.skipTest("probe script missing")
        source = PROBE.read_text(encoding="utf-8")
        for token in FORBIDDEN_CALLS:
            self.assertNotIn(f".{token}(", source)


if __name__ == "__main__":
    unittest.main()
