#!/usr/bin/env python3
"""Pass/fail gate for `make lab-check`: reads bench.py JSON lines on stdin (our probe only) and compares
each verdict (and, where the entry lists them, the findings) with the ground truth in bench/expected.json. Exits 1 if any lab server got a wrong answer,
so it can be used before every engine change. Run from the repo root."""
import json, sys

expected = {t["id"]: t for t in json.load(open("bench/expected.json"))["targets"]}
rows = [json.loads(l) for l in sys.stdin if l.strip().startswith("{")]
rows = [r for r in rows if r["tool"] == "ours" and r["id"] in expected]
if not rows:
    sys.exit("lab-check: no results (is the lab up? see bench/README.md)")

wrong = 0
print(f'{"lab server":24} {"result":7} {"verdict":15} {"reason":24} {"time":>7}  conns')
for r in rows:
    e = expected[r["id"]]
    raw = r.get("raw") or {}
    got = sorted(f["id"] for f in (raw.get("classification") or {}).get("findings", []))
    findings_ok = "findings" not in e or got == sorted(e["findings"])
    ok = r["verdict"] in e["ok"] and findings_ok
    wrong += not ok
    reason = (raw.get("classification") or {}).get("reason", r.get("status") or "")
    print(f'{r["id"]:24} {"ok" if ok else "WRONG":7} {r["verdict"]:15} {reason:24} {r["wall_s"]:6.2f}s  {r["connections"]}')
    if not ok:
        print(f'    expected one of {e["ok"]}: {e["truth"]}')
        if not findings_ok:
            print(f'    expected findings {sorted(e["findings"])}, got {got}')
missing = sorted(set(expected) - {r["id"] for r in rows})
print(f"\n{len(rows) - wrong} of {len(rows)} correct" + (f" (not run: {', '.join(missing)})" if missing else ""))
sys.exit(1 if wrong else 0)
