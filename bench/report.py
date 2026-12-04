#!/usr/bin/env python3
"""Turns bench/results/raw-*.jsonl and oracle.json into markdown tables on stdout."""
import json, os, statistics, sys
from collections import defaultdict

R = "bench/results"
TOOLS = ["ours", "kemtrail-quick", "kemtrail-standard"]
NAMES = {"ours": "checkmypqc", "kemtrail-quick": "KEMtrail quick", "kemtrail-standard": "KEMtrail standard"}


def load(path):
    return [json.loads(l) for l in open(path)] if os.path.exists(path) else []


def by(rows):
    d = defaultdict(list)
    for r in rows:
        d[(r["id"], r["tool"])].append(r)
    return d


def majority(rs):
    vs = [r["verdict"] for r in rs]
    top = max(set(vs), key=vs.count)
    return top + ("*" if len(set(vs)) > 1 else "")


def med(rs, k):
    return statistics.median(r[k] for r in rs)


def mark(v, ok):
    base = v.rstrip("*")
    if base in ok:
        return f"✅ {v}"
    if base == "unknown":
        return f"➖ {v}"
    return f"❌ {v}"


lab, pub = load(f"{R}/raw-lab.jsonl"), load(f"{R}/raw-public.jsonl")
exp = json.load(open("bench/expected.json"))["targets"]
oracle = json.load(open(f"{R}/oracle.json")) if os.path.exists(f"{R}/oracle.json") else None

print("## Lab: verdict against ground truth\n")
print("✅ correct · ➖ unknown where an answer exists (inconclusive) · ❌ wrong · `*` runs disagreed\n")
print("| Lab server | " + " | ".join(NAMES[t] for t in TOOLS) + " |\n|---|" + "---|" * len(TOOLS))
L = by(lab)
score = {t: {"correct": 0, "inconclusive": 0, "wrong": 0} for t in TOOLS}
for e in exp:
    cells = []
    for t in TOOLS:
        rs = L.get((e["id"], t))
        if not rs:
            cells.append("n/a")
            continue
        v = majority(rs)
        cells.append(mark(v, e["ok"]))
        b = v.rstrip("*")
        score[t]["correct" if b in e["ok"] else "inconclusive" if b == "unknown" else "wrong"] += 1
    print(f'| `{e["id"]}` | ' + " | ".join(cells) + " |")
print("\n| Totals | " + " | ".join(NAMES[t] for t in TOOLS) + " |\n|---|" + "---|" * len(TOOLS))
for k in ("correct", "inconclusive", "wrong"):
    print(f"| {k} | " + " | ".join(str(score[t][k]) for t in TOOLS) + " |")

if oracle:
    print(f"\n## SSH: independent oracle ({oracle['client']})\n")
    print("The OpenSSH client warns exactly when the connection is not post-quantum.\n")
    print("| SSH server | Client warned | " + " | ".join(NAMES[t] for t in TOOLS) + " | Agree with oracle |\n|---|---|" + "---|" * len(TOOLS) + "---|")
    for e in exp:
        if e["proto"] != "ssh":
            continue
        w = oracle["targets"][e["id"]]["warned"]
        cells, agree = [], []
        for t in TOOLS:
            v = majority(L[(e["id"], t)]).rstrip("*") if (e["id"], t) in L else "n/a"
            cells.append(v)
            agree.append(v != "n/a" and ((v == "classical") == w) and v != "unknown")
        print(f'| `{e["id"]}` | {"yes" if w else "no"} | ' + " | ".join(cells) + " | " + " ".join("✅" if a else "❌" for a in agree) + " |")

print("\n## Lab: time and connections (median of runs)\n")
print("Wall time includes process start. Connections are TCP SYNs seen by tcpdump while the tool ran.\n")
print("| Lab server | " + " | ".join(f"{NAMES[t]} s / conns" for t in TOOLS) + " |\n|---|" + "---|" * len(TOOLS))
for e in exp:
    cells = []
    for t in TOOLS:
        rs = L.get((e["id"], t))
        cells.append(f'{med(rs, "wall_s"):.2f} / {med(rs, "connections"):.0f}' if rs else "n/a")
    print(f'| `{e["id"]}` | ' + " | ".join(cells) + " |")

if pub:
    print("\n## Public services\n")
    P = by(pub)
    ids = sorted({r["id"] for r in pub})
    print("| Service | " + " | ".join(NAMES[t] for t in TOOLS) + " |\n|---|" + "---|" * len(TOOLS))
    agree = dis = 0
    diffs = []
    for i in ids:
        vs = {t: majority(P[(i, t)]) if (i, t) in P else "n/a" for t in TOOLS}
        a, k = vs["ours"].rstrip("*"), vs["kemtrail-standard"].rstrip("*")
        if a == k:
            agree += 1
        else:
            dis += 1
            diffs.append((i, a, k))
        print(f"| {i} | " + " | ".join(vs[t] for t in TOOLS) + " |")
    print(f"\nAgreement between checkmypqc and KEMtrail standard: {agree} of {agree + dis}.")
    for i, a, k in diffs:
        print(f"- `{i}`: checkmypqc `{a}`, KEMtrail `{k}`")
    print("\n| Median over all public services | " + " | ".join(NAMES[t] for t in TOOLS) + " |\n|---|" + "---|" * len(TOOLS))
    print("| wall time (s) | " + " | ".join(f'{statistics.median(r["wall_s"] for r in pub if r["tool"] == t):.2f}' for t in TOOLS) + " |")
    print("| connections | " + " | ".join(f'{statistics.median(r["connections"] for r in pub if r["tool"] == t):.0f}' for t in TOOLS) + " |")
