"""nodriver probe (headless, system Chrome)."""
import asyncio
import json
import time
from pathlib import Path

import nodriver as uc

XML = "https://www.senate.gov/general/committee_membership/committee_memberships_SSAF.xml"


async def main() -> None:
    browser = await uc.start(
        headless=True,
        browser_args=[
            "--no-first-run",
            "--no-default-browser-check",
            "--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
        ],
    )
    page = await browser.get(XML)
    await page.sleep(2)
    html = await page.get_content()
    rec = {
        "engine": "nodriver",
        "status_hint": "content",
        "html_bytes": len(html),
        "has_chairman": "Chairman" in html,
        "has_committee": "committee_membership" in html,
        "ua": await page.evaluate("navigator.userAgent"),
    }
    Path("/tmp/ct2-senate/nodriver_ua.bin").write_text(html, encoding="utf-8")
    print(json.dumps(rec, ensure_ascii=False))
    browser.stop()


if __name__ == "__main__":
    t0 = time.monotonic()
    uc.loop().run_until_complete(main())
    print("seconds", round(time.monotonic() - t0, 2))
