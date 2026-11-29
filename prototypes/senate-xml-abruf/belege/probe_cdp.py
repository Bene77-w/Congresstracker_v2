"""Launch real Chrome ourselves (plain CDP, no automation flags) -> navigate senate.gov.

Usage: probe_cdp.py <label> <headless:1|0> <seq:direct|home>
"""
import json
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

XML = "https://www.senate.gov/general/committee_membership/committee_memberships_SSAF.xml"
HOME = "https://www.senate.gov/"
CHROME = "/usr/bin/google-chrome"


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def main() -> None:
    label, headless, seq = sys.argv[1:4]
    rec = {"label": label, "headless": headless == "1", "seq": seq, "mode": "cdp-real-chrome"}
    prof = Path(f"/tmp/ct2-senate/cdpprofile-{label}")
    if prof.exists():
        shutil.rmtree(prof)
    port = free_port()
    args = [
        CHROME,
        f"--remote-debugging-port={port}",
        f"--user-data-dir={prof}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
    ]
    if len(sys.argv) > 4:
        args.append(f"--user-agent={sys.argv[4]}")
        rec["ua_override"] = True
    if rec["headless"]:
        args.append("--headless=new")
    else:
        args.append("--start-maximized")
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1) as r:
                    rec["browser"] = json.load(r).get("Browser")
                break
            except Exception:
                time.sleep(0.2)
        with sync_playwright() as p:
            browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            ctx = browser.contexts[0]
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.set_default_timeout(45000)
            rec["webdriver"] = page.evaluate("navigator.webdriver")
            rec["ch_ua"] = page.evaluate("navigator.userAgentData ? JSON.stringify(navigator.userAgentData.brands) : null")
            rec["ua"] = page.evaluate("navigator.userAgent")
            if seq == "home":
                r = page.goto(HOME, wait_until="domcontentloaded")
                rec["home_status"] = r.status if r else None
                rec["home_title"] = page.title()
                time.sleep(10)  # politeness pause
            t0 = time.monotonic()
            resp = page.goto(XML, wait_until="domcontentloaded")
            rec["seconds"] = round(time.monotonic() - t0, 2)
            text = page.evaluate("document.body ? document.body.innerText : ''")
            rec.update(
                status=resp.status if resp else None,
                ctype=resp.headers.get("content-type") if resp else None,
                text_bytes=len(text),
                xml_head=text[:100].replace("\n", " "),
                has_chairman="Chairman" in text,
                cookies=sorted({c["name"] for c in ctx.cookies()}),
            )
            Path(f"/tmp/ct2-senate/cdp_{label}.bin").write_text(text, encoding="utf-8")
            rec["file"] = f"/tmp/ct2-senate/cdp_{label}.bin"
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            proc.kill()
    print(json.dumps(rec, ensure_ascii=False), flush=True)
    with Path("/tmp/ct2-senate/probe_cdp.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
