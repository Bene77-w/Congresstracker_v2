import json
import sys
import unittest
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from curl_cffi import requests
from playwright import sync_api

import fetch_senate_committees as fetcher


FIXTURES = Path(__file__).resolve().parent.parent / "run-full"
DISCOVERED = ["SSAF", "SSAP", "SSAS", "SSBK", "SSCM", "SSEG", "SSEV", "SSFI", "SSFR", "SSHR"]


class ValidateTests(unittest.TestCase):
    def test_accepts_the_expected_main_committee(self):
        raw = (FIXTURES / "SSAF.xml").read_bytes()
        self.assertGreater(fetcher.validate(raw, "fixture:SSAF.xml", "SSAF"), 0)

    def test_rejects_xml_for_a_different_main_committee(self):
        raw = (FIXTURES / "SSAP.xml").read_bytes()
        with self.assertRaisesRegex(fetcher.FetchError, "SSAF00"):
            fetcher.validate(raw, "fixture:SSAP.xml", "SSAF")

    def test_rejects_malformed_xml(self):
        with self.assertRaisesRegex(fetcher.FetchError, "not valid XML"):
            fetcher.validate(b"<committee_membership>", "fixture", "SSAF")

    def test_rejects_xml_without_committee_codes(self):
        with self.assertRaisesRegex(fetcher.FetchError, "no <committee_code>"):
            fetcher.validate(b"<committee_membership/>", "fixture", "SSAF")


class RunTests(unittest.TestCase):
    def setUp(self):
        self.out = Path(self.enterContext(TemporaryDirectory())) / "out"
        self.stderr = self.enterContext(redirect_stderr(StringIO()))
        self.http = self.enterContext(patch.object(requests.Session, "get"))
        self.http.side_effect = AssertionError("unexpected HTTP attempt")
        self.playwright = self.enterContext(patch.object(sync_api, "sync_playwright"))
        self.enterContext(patch.object(
            fetcher.subprocess, "run", return_value=SimpleNamespace(stdout="Google Chrome 158.0")
        ))
        self.launch = self.playwright.return_value.start.return_value.chromium.launch
        self.goto = self.launch.return_value.new_context.return_value.new_page.return_value.goto
        self.now = 0.0
        self.enterContext(patch.object(fetcher.time, "monotonic", lambda: self.now))
        self.enterContext(patch.object(fetcher.time, "sleep", self.advance))

    def advance(self, seconds):
        self.now += seconds

    def run_fetcher(self, *args):
        with patch.object(sys, "argv", ["fetcher", "--out", str(self.out), *args]):
            try:
                return fetcher.main()
            except SystemExit as e:
                return e.code

    def respond(self, *responses):
        self.http.side_effect = [
            SimpleNamespace(status_code=status, content=content)
            for status, content in responses
        ]

    def previous_manifest(self, *codes):
        self.out.mkdir()
        path = self.out / "_manifest.json"
        path.write_text(json.dumps({"committees": [{"code": code} for code in codes]}))
        return path

    def discovery_html(self, codes):
        return "".join(
            f'<option value="/general/committee_membership/committee_memberships_{code}.htm">'
            f"{code}</option>"
            for code in codes
        ).encode()

    def test_paces_http_browser_warmup_and_retry_from_completion(self):
        operations = []

        def record(label, duration):
            start = self.now
            self.advance(duration)
            operations.append((label, start, self.now))

        def http_get(url, **kwargs):
            record("http", 3)
            return SimpleNamespace(status_code=403)

        def goto(url, **kwargs):
            if url == fetcher.HOME:
                record("warm-up", 2)
                raise TimeoutError("warm-up timed out")
            if operations[-1][0] == "warm-up":
                record("browser failure", 4)
                return SimpleNamespace(status=403)

            def body():
                self.advance(2)
                return (FIXTURES / "SSAF.xml").read_bytes()

            record("browser success", 1)
            return SimpleNamespace(status=200, body=body)

        self.http.side_effect = http_get
        self.goto.side_effect = goto
        self.assertEqual(self.run_fetcher("--codes", "SSAF", "--delay", "12"), 0)
        self.assertEqual(
            operations,
            [("http", 0, 3), ("warm-up", 15, 17),
             ("browser failure", 29, 33), ("browser success", 45, 46)],
        )
        manifest = json.loads((self.out / "_manifest.json").read_text())
        self.assertEqual(manifest["requests"], 4)
        self.assertEqual(manifest["seconds"], 48)
        self.assertIn("--no-proxy-server", self.launch.call_args.kwargs["args"])

    def test_rejects_delays_below_the_minimum_or_non_finite(self):
        for delay in ("0", "9.99", "nan", "inf"):
            with self.subTest(delay=delay):
                self.assertEqual(self.run_fetcher("--delay", delay), 2)
        self.assertIn("10", self.stderr.getvalue())
        self.http.assert_not_called()
        self.playwright.assert_not_called()

    def test_explicit_codes_are_normalized_and_deduplicated_without_discovery(self):
        manifest = self.previous_manifest("SSAF", "SSAP")
        self.respond((200, (FIXTURES / "SSAF.xml").read_bytes()))
        self.assertEqual(self.run_fetcher("--engine", "http", "--codes", " ssaf,SSAF "), 0)
        self.http.assert_called_once_with(fetcher.XML_URL.format(code="SSAF"), timeout=40)
        self.assertTrue((self.out / "SSAF.xml").is_file())
        result = json.loads(manifest.read_text())["committees"]
        self.assertEqual([record["code"] for record in result], ["SSAF"])

    def test_rejects_explicit_paths_before_any_request_or_write(self):
        outside = self.out.parent / "pwn"
        for code in ("/tmp/pwn", str(outside)):
            with self.subTest(code=code):
                self.assertEqual(self.run_fetcher("--codes", code), 2)
                self.assertIn(code.upper(), self.stderr.getvalue())
        self.assertFalse(outside.with_suffix(".xml").exists())
        self.assertFalse(self.out.exists())
        self.http.assert_not_called()

    def test_rejects_an_empty_explicit_code_list(self):
        for codes in ("", ", ,"):
            with self.subTest(codes=codes):
                self.assertEqual(self.run_fetcher("--codes", codes), 2)
        self.assertIn("--codes must contain at least one committee code", self.stderr.getvalue())
        self.assertFalse((self.out / "_manifest.json").exists())
        self.http.assert_not_called()

    def test_rejects_negative_retries(self):
        self.assertEqual(self.run_fetcher("--codes", "SSAF", "--retries", "-1"), 2)
        self.assertIn("--retries must be non-negative", self.stderr.getvalue())
        self.http.assert_not_called()

    def test_rejects_discovery_with_invalid_codes(self):
        self.respond((200, self.discovery_html([*DISCOVERED, "../BAD", "TOOLONG1234"])))
        self.assertEqual(self.run_fetcher(), 2)
        self.assertIn("../BAD", self.stderr.getvalue())
        self.assertIn("TOOLONG1234", self.stderr.getvalue())
        self.assertFalse((self.out / "_manifest.json").exists())
        self.http.assert_called_once()
        self.playwright.assert_not_called()

    def test_rejects_discovery_shrink_and_preserves_the_previous_manifest(self):
        manifest = self.previous_manifest(*DISCOVERED, "SSRA", "SLET")
        before = manifest.read_bytes()
        self.respond((200, self.discovery_html(DISCOVERED)))
        self.assertEqual(self.run_fetcher("--engine", "http"), 2)
        self.assertIn("SLET, SSRA", self.stderr.getvalue())
        self.assertEqual(manifest.read_bytes(), before)
        error = json.loads((self.out / "_last_error.json").read_text())
        self.assertEqual(error["requests"], 1)
        self.assertIn("SLET, SSRA", error["errors"][0]["error"])

    def test_allow_shrink_fetches_the_smaller_set(self):
        manifest = self.previous_manifest(*DISCOVERED, "SSRA")
        self.respond(
            (200, self.discovery_html(code.lower() for code in DISCOVERED)),
            *((200, (FIXTURES / f"{code}.xml").read_bytes()) for code in DISCOVERED),
        )
        self.assertEqual(self.run_fetcher("--engine", "http", "--allow-shrink"), 0)
        self.assertGreater(self.http.call_count, 10)
        result = json.loads(manifest.read_text())["committees"]
        self.assertEqual([record["code"] for record in result], DISCOVERED)

    def test_warns_when_first_discovery_has_fewer_than_twenty_codes(self):
        self.respond(
            (200, self.discovery_html(DISCOVERED)),
            *((200, (FIXTURES / f"{code}.xml").read_bytes()) for code in DISCOVERED),
        )
        self.assertEqual(self.run_fetcher("--engine", "http"), 0)
        self.assertIn("warning: discovery returned 10 committees", self.stderr.getvalue())

    def test_allow_shrink_keeps_the_absolute_discovery_minimum(self):
        self.respond((200, self.discovery_html(DISCOVERED[:-1])))
        self.assertEqual(self.run_fetcher("--engine", "http", "--allow-shrink"), 2)
        self.assertIn("9 committees (< 10)", self.stderr.getvalue())
        self.http.assert_called_once()

    def test_file_failure_keeps_previous_manifest_and_next_success_clears_error(self):
        manifest = self.previous_manifest("SSAF")
        before = manifest.read_bytes()
        self.respond((503, b""), (503, b""))
        self.assertEqual(self.run_fetcher("--engine", "http", "--codes", "SSAF"), 1)
        self.assertEqual(manifest.read_bytes(), before)
        error_path = self.out / "_last_error.json"
        error = json.loads(error_path.read_text())
        self.assertTrue(error["fetched_at"])
        self.assertEqual(error["requests"], 2)
        self.assertEqual(error["errors"][0]["code"], "SSAF")
        self.assertIn("HTTP 503", error["errors"][0]["error"])

        self.respond((200, (FIXTURES / "SSAF.xml").read_bytes()))
        self.assertEqual(self.run_fetcher("--engine", "http", "--codes", "SSAF"), 0)
        self.assertFalse(error_path.exists())


class ProxyTests(unittest.TestCase):
    def test_http_ignores_proxy_environment(self):
        client = fetcher.HttpClient()
        try:
            self.assertIs(client._session.trust_env, False)
        finally:
            client.close()


if __name__ == "__main__":
    unittest.main()
