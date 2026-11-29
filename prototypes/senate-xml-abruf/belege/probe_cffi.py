"""Probe senate.gov with curl_cffi impersonation profiles (sequential, 10s apart)."""
import json
import sys
import time
from pathlib import Path

from curl_cffi import requests

URL = "https://www.senate.gov/general/committee_membership/committee_memberships_SSAF.xml"
OUT = Path(__file__).with_suffix(".jsonl")


def run(profiles: list[str]) -> None:
    recs = []
    for i, prof in enumerate(profiles):
        if i:
            time.sleep(10)
        rec = {"profile": prof, "ts": time.strftime("%H:%M:%S")}
        try:
            r = requests.get(URL, impersonate=prof, timeout=40)
            rec.update(
                status=r.status_code,
                bytes=len(r.content),
                ctype=r.headers.get("content-type"),
                server=r.headers.get("server"),
                head=r.text[:160].replace("\n", " "),
                cookies=sorted(r.cookies.keys()),
            )
            p = Path(f"/tmp/ct2-senate/cffi_{prof}.bin")
            p.write_bytes(r.content)
            rec["file"] = str(p)
        except Exception as e:  # noqa: BLE001
            rec["error"] = f"{type(e).__name__}: {e}"
        recs.append(rec)
        print(json.dumps(rec, ensure_ascii=False), flush=True)
    with OUT.open("a", encoding="utf-8") as f:
        for rec in recs:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    run(sys.argv[1:])
