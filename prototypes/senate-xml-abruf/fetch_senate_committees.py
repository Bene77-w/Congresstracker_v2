#!/usr/bin/env python3
"""Senate committee membership XML fetcher (headless-capable).

Fetches https://www.senate.gov/general/committee_membership/committee_memberships_<CODE>.xml
for every main committee and stores validated XML snapshots plus a manifest.

senate.gov sits behind Akamai. A plain client gets "403 Access Denied". Two
transports work today (2026-11-29):

  http     curl_cffi with a current browser TLS/header profile (fast, no browser)
  browser  real Google Chrome driven by Playwright, headless, with the
           "HeadlessChrome" UA token replaced by the normal Chrome UA

`--engine auto` (default) tries the cheap HTTP transport first and escalates to
the browser for the rest of the run as soon as a request is blocked.

Politeness: requests are strictly sequential and spaced by --delay (default 10s),
including retries.

Usage:
  python fetch_senate_committees.py --out raw
  python fetch_senate_committees.py --out raw --engine browser
  python fetch_senate_committees.py --out raw --codes SSAF,SSAP   # skip discovery
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from collections.abc import Iterable
from datetime import datetime, timezone
from functools import partial
from pathlib import Path

BASE = "https://www.senate.gov"
HOME = f"{BASE}/"
DISCOVERY_URL = f"{BASE}/committees/membership_assignments.htm"
XML_URL = BASE + "/general/committee_membership/committee_memberships_{code}.xml"
DISCOVERY_OPTION_RE = re.compile(
    r'committee_memberships_([^"]*?)\.html?(?:[?#][^"]*)?"[^>]*>([^<]*)</option>', re.I
)
CODE_RE = re.compile(r"[A-Z0-9]{2,10}")
MIN_COMMITTEES = 10  # sanity gate: 119th Congress has 26


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", file=sys.stderr, flush=True)


class FetchError(RuntimeError):
    """A transport returned a non-200 answer or an unusable body."""


class InvalidCodeError(FetchError):
    """One or more supplied or discovered committee codes are invalid."""


class HttpClient:
    """curl_cffi transport. Needs `pip install curl_cffi`."""

    name = "http"

    def __init__(self) -> None:
        from curl_cffi import requests  # imported lazily: browser-only setups work without it

        self._session = requests.Session(impersonate="chrome", trust_env=False)

    def get(self, url: str) -> bytes:
        r = self._session.get(url, timeout=40)
        if r.status_code != 200:
            raise FetchError(f"{url}: HTTP {r.status_code}")
        return r.content

    def close(self) -> None:
        self._session.close()


def chrome_user_agent() -> str:
    """Build a non-headless UA matching the installed Chrome major version."""
    binary = os.environ.get("CHROME_BIN", "google-chrome")
    try:
        out = subprocess.run(
            [binary, "--version"], capture_output=True, text=True, timeout=10, check=True
        ).stdout
    except (OSError, subprocess.SubprocessError) as e:
        raise FetchError(f"Google Chrome not found ({binary}): {e}") from e
    m = re.search(r"(\d+)\.", out)
    if not m:
        raise FetchError(f"cannot parse Chrome version from {out!r}")
    return (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        f"(KHTML, like Gecko) Chrome/{m.group(1)}.0.0.0 Safari/537.36"
    )


class BrowserClient:
    """Playwright + installed Google Chrome, headless by default.

    Chrome is started with --headless=new, which advertises "HeadlessChrome" in
    the UA and triggers Akamai's 403; overriding the UA fixes it. Playwright's
    bundled Chromium stays blocked even with a normal UA, so `channel="chrome"`
    (the real Google Chrome build) is required.
    """

    name = "browser"

    def __init__(self, headful: bool = False) -> None:
        from playwright.sync_api import sync_playwright

        self._pw = sync_playwright().start()
        args = ["--disable-blink-features=AutomationControlled", "--no-proxy-server"]
        if os.geteuid() == 0:
            args.append("--no-sandbox")
        try:
            self._browser = self._pw.chromium.launch(
                channel="chrome",
                headless=not headful,
                ignore_default_args=["--enable-automation"],
                args=args,
            )
        except Exception as e:  # noqa: BLE001
            self._pw.stop()
            raise FetchError(
                "cannot start Google Chrome (install google-chrome-stable, "
                f"or set CHROME_BIN): {e}"
            ) from e
        self._ctx = self._browser.new_context(
            locale="en-US",
            user_agent=chrome_user_agent(),
            viewport={"width": 1366, "height": 900},
        )
        self._page = self._ctx.new_page()
        self._page.set_default_timeout(60_000)

    def warm_up(self) -> None:
        """Load the homepage once so Akamai can set its bot-manager cookies."""
        try:
            self._page.goto(HOME, wait_until="domcontentloaded")
            log("browser: homepage loaded (cookie warm-up)")
        except Exception as e:  # noqa: BLE001 - warm-up is best effort
            log(f"browser: homepage warm-up failed: {e}")

    def get(self, url: str) -> bytes:
        resp = self._page.goto(url, wait_until="domcontentloaded")
        if resp is None:
            raise FetchError(f"{url}: no response")
        if resp.status != 200:
            raise FetchError(f"{url}: HTTP {resp.status}")
        body = resp.body()
        if not body:
            raise FetchError(f"{url}: empty body")
        return body

    def close(self) -> None:
        try:
            self._ctx.close()
            self._browser.close()
        finally:
            self._pw.stop()


class Client:
    """Sequential, rate-limited facade with optional escalation http -> browser."""

    def __init__(self, engine: str, delay: float, headful: bool) -> None:
        self.engine = engine
        self.delay = delay
        self.headful = headful
        self.http: HttpClient | None = None
        self.browser: BrowserClient | None = None
        self._last_done: float | None = None
        self.requests = 0
        if engine in ("auto", "http"):
            try:
                self.http = HttpClient()
            except ImportError as e:
                if engine == "http":
                    raise
                log(f"curl_cffi not installed ({e}); using browser only")

    def _pace(self) -> None:
        if self._last_done is None:
            return
        wait = self.delay - (time.monotonic() - self._last_done)
        if wait > 0:
            time.sleep(wait)

    def _request(self, operation, *args):
        self._pace()
        self.requests += 1
        try:
            return operation(*args)
        finally:
            self._last_done = time.monotonic()

    def _ensure_browser(self) -> "BrowserClient":
        if self.browser is None:
            self.browser = BrowserClient(headful=self.headful)
            self._request(self.browser.warm_up)
        return self.browser

    def get(self, url: str, check=None) -> tuple[bytes, str, int | None]:
        """Fetch url, optionally validate the body, honouring --delay for every attempt."""
        if self.engine != "browser":
            try:
                if self.http is None:
                    raise FetchError("curl_cffi unavailable")
                raw = self._request(self.http.get, url)
                return raw, "http", check(raw, url) if check else None
            except Exception as e:  # noqa: BLE001 - any failure escalates
                if self.engine == "http" or isinstance(e, InvalidCodeError):
                    raise
                log(f"http transport failed ({e}); switching to Chrome")
                self.engine = "browser"

        raw = self._request(self._ensure_browser().get, url)
        return raw, "browser", check(raw, url) if check else None

    def total_requests(self) -> int:
        return self.requests

    def close(self) -> None:
        if self.http:
            self.http.close()
        if self.browser:
            self.browser.close()


def validate(raw: bytes, url: str, expected_code: str) -> int:
    """Return the number of committee_code entries; raise on anything unusable."""
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as e:
        raise FetchError(f"{url}: not valid XML ({e}, {len(raw)} bytes)") from e
    if root.tag != "committee_membership":
        raise FetchError(f"{url}: unexpected root <{root.tag}>")
    codes = [el.text for el in root.iter("committee_code") if el.text]
    if not codes:
        raise FetchError(f"{url}: no <committee_code> in body ({len(raw)} bytes)")
    main_code = f"{expected_code}00"
    if main_code not in codes:
        raise FetchError(f"{url}: expected main committee code {main_code} is missing")
    return len(codes)


def normalize_committees(entries: Iterable[tuple[str, str]]) -> dict[str, str]:
    committees: dict[str, str] = {}
    invalid: set[str] = set()
    for code, name in entries:
        code = code.strip().upper()
        if CODE_RE.fullmatch(code):
            committees.setdefault(code, name.strip())
        else:
            invalid.add(code)
    if invalid:
        raise InvalidCodeError(
            "invalid committee codes (expected 2–10 ASCII letters or digits): "
            + ", ".join(repr(code) for code in sorted(invalid))
        )
    return committees


def discover(client: Client) -> dict[str, str]:
    committees: dict[str, str] = {}

    def check(raw: bytes, url: str) -> None:
        nonlocal committees
        committees = normalize_committees(DISCOVERY_OPTION_RE.findall(raw.decode("utf-8", "replace")))
        if len(committees) < MIN_COMMITTEES:
            raise FetchError(
                f"{url}: discovery returned {len(committees)} committees (< {MIN_COMMITTEES})"
            )

    _raw, via, _checked = client.get(DISCOVERY_URL, check)
    log(f"discovery via {via}: {len(committees)} committees")
    return committees


def previous_codes(manifest_path: Path) -> set[str] | None:
    try:
        manifest = json.loads(manifest_path.read_bytes())
    except FileNotFoundError:
        return None
    return {record["code"] for record in manifest.get("committees", [])}


def write_atomic(path: Path, data: bytes) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=Path("raw"))
    ap.add_argument("--engine", choices=("auto", "http", "browser"), default="auto")
    ap.add_argument("--headful", action="store_true", help="browser engine with a visible window")
    ap.add_argument("--delay", type=float, default=10.0, help="seconds after each request (minimum 10)")
    ap.add_argument("--codes", help="comma-separated codes; skips discovery")
    ap.add_argument("--allow-shrink", action="store_true", help="allow a smaller discovered subset")
    ap.add_argument("--retries", type=int, default=1)
    args = ap.parse_args()
    if not math.isfinite(args.delay) or args.delay < 10.0:
        ap.error("--delay must be finite and at least 10 seconds (request pacing policy)")
    if args.retries < 0:
        ap.error("--retries must be non-negative")
    committees: dict[str, str] = {}
    if args.codes is not None:
        try:
            committees = normalize_committees((code, "") for code in args.codes.split(",") if code.strip())
        except InvalidCodeError as e:
            ap.error(str(e))
        if not committees:
            ap.error("--codes must contain at least one committee code")

    args.out.mkdir(parents=True, exist_ok=True)
    manifest_path = args.out / "_manifest.json"
    error_path = args.out / "_last_error.json"
    client = Client(args.engine, args.delay, args.headful)
    started = time.monotonic()
    results: list[dict] = []
    failures: list[dict] = []
    failure_exit = 1
    try:
        if args.codes is None:
            try:
                previous = previous_codes(manifest_path)
                discovered = discover(client)
                if previous is None and len(discovered) < 20:
                    log(f"warning: discovery returned {len(discovered)} committees with no previous manifest")
                if previous is not None and discovered.keys() < previous and not args.allow_shrink:
                    missing = ", ".join(sorted(previous - discovered.keys()))
                    raise FetchError(f"discovery is missing previous codes: {missing}; use --allow-shrink to accept")
                committees = discovered
            except Exception as e:  # noqa: BLE001
                log(f"discovery: FAILED {e}")
                failures.append({"stage": "discovery", "error": str(e)})
                failure_exit = 2
        for code, name in committees.items():
            url = XML_URL.format(code=code)
            last_err = None
            for attempt in range(args.retries + 1):
                if attempt:
                    log(f"{code}: retry {attempt}/{args.retries}")
                try:
                    raw, via, n = client.get(url, partial(validate, expected_code=code))
                    write_atomic(args.out / f"{code}.xml", raw)
                    rec = {
                        "code": code,
                        "name": name,
                        "bytes": len(raw),
                        "committee_codes": n,
                        "sha256": hashlib.sha256(raw).hexdigest(),
                        "transport": via,
                    }
                    results.append(rec)
                    log(f"{code}: OK {len(raw)} bytes, {n} committee codes via {via}")
                    last_err = None
                    break
                except Exception as e:  # noqa: BLE001
                    last_err = str(e)
                    log(f"{code}: FAILED {last_err}")
            if last_err is not None:
                failures.append({"code": code, "error": last_err})
    finally:
        client.close()

    status = {
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "requests": client.total_requests(),
        "seconds": round(time.monotonic() - started, 1),
    }
    if failures:
        write_atomic(
            error_path,
            json.dumps({**status, "errors": failures}, indent=2, ensure_ascii=False).encode() + b"\n",
        )
        log(f"failed: {len(failures)} errors, {status['requests']} requests, {status['seconds']}s")
        return failure_exit

    manifest = {
        **status,
        "source": DISCOVERY_URL,
        "engine": args.engine,
        "transports": sorted({r["transport"] for r in results}),
        "committees": results,
        "failures": [],
    }
    write_atomic(
        manifest_path,
        json.dumps(manifest, indent=2, ensure_ascii=False).encode() + b"\n",
    )
    error_path.unlink(missing_ok=True)
    log(f"done: {len(results)} ok, {status['requests']} requests, {status['seconds']}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
