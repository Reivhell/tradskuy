from __future__ import annotations

import json
import os
import stat
import tempfile
import unittest
from pathlib import Path

from tradskuy_connector.config import TOKEN_ENV, load_config, validate_api_url
from tradskuy_connector.errors import ConfigError


class ConfigTests(unittest.TestCase):
    def write_config(self, directory: Path, data: dict) -> Path:
        path = directory / "config.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        return path

    def base(self) -> dict:
        return {
            "api_base_url": "https://tradskuy.example.test",
            "account_external_key": "acct-1",
            "connector_token": "inline-token",
        }

    def test_env_token_takes_precedence(self):
        with tempfile.TemporaryDirectory() as tmp:
            config = load_config(self.write_config(Path(tmp), self.base()), environ={TOKEN_ENV: "env-token"})
            self.assertEqual(config.token, "env-token")
            self.assertEqual(config.api_base_url, "https://tradskuy.example.test")

    def test_token_file_and_permissions(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            token_file = directory / "connector.token"
            token_file.write_text("file-token\n", encoding="utf-8")
            os.chmod(token_file, 0o600)
            data = self.base()
            del data["connector_token"]
            data["token_file"] = "connector.token"
            config = load_config(self.write_config(directory, data), environ={})
            self.assertEqual(config.token, "file-token")

            os.chmod(token_file, 0o644)
            with self.assertRaises(ConfigError):
                load_config(self.write_config(directory, data), environ={})

    def test_missing_token_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = self.base()
            del data["connector_token"]
            with self.assertRaises(ConfigError):
                load_config(self.write_config(Path(tmp), data), environ={})

    def test_url_requires_https_except_localhost(self):
        self.assertEqual(validate_api_url("https://api.example.test/"), "https://api.example.test")
        self.assertEqual(validate_api_url("http://localhost:3000"), "http://localhost:3000")
        with self.assertRaises(ConfigError):
            validate_api_url("http://api.example.test")
        with self.assertRaises(ConfigError):
            validate_api_url("ftp://api.example.test")

    def test_bounds_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = self.base()
            data["max_deals_per_batch"] = 5000
            with self.assertRaises(ConfigError):
                load_config(self.write_config(Path(tmp), data), environ={})


if __name__ == "__main__":
    unittest.main()
