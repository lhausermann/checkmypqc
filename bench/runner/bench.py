#!/usr/bin/env python3
"""Benchmark runner (runs inside the runner container, see bench/lab/compose.yaml).

Runs our native probe and KEMtrail against the same targets, one tool at a time, and prints one JSON
line per run on stdout (progress goes to stderr). For every run it records wall time, the number of TCP
connections opened (SYN packets seen by tcpdump while the tool ran) and the verdict normalised to a common
vocabulary. `bench/report.py` turns the lines into tables.

  bench.py lab    [--runs N]      lab targets from expected.json
  bench.py public [--runs N]      public.txt
"""
import argparse, json, subprocess, sys, threading, time

TOOLS = ["ours", "kemtrail-quick", "kemtrail-standard"]


def norm_ours(o):
    return {"pqc_used": "pq_negotiated", "pqc_supported": "pq_supported", "classical": "classical",
            "experimental": "experimental", "unknown": "unknown"}.get(o["classification"]["verdict"], "unknown")


KT = {
    "pq_required": "pq_negotiated", "pq_with_classical_fallback": "pq_negotiated", "pq_negotiated": "pq_negotiated",
    "pq_supported_not_preferred": "pq_supported", "pq_supported": "pq_supported",
    "classical_only": "classical", "classical_negotiated": "classical",
}


def norm_kt(o):
    if o.get("state") != "assessed":
        return "unknown"
    return KT.get(o["key_exchange"]["status"], "unknown")


def command(tool, t):
    if tool == "ours":
        return ["pqc-probe", "--json", t["proto"], t["host"], str(t["port"])]
    target = f'ssh://{t["host"]}:{t["port"]}' if t["proto"] == "ssh" else f'{t["host"]}:{t["port"]}'
    profile = "quick" if tool == "kemtrail-quick" else "standard"
    return ["kemtrail", "scan", target, "--profile", profile, "-f", "jsonl", "-q"]


def parse(tool, out):
    line = next((l for l in out.splitlines() if l.strip().startswith("{")), "")
    o = json.loads(line)
    status = o.get("classification", {}).get("verdict") if tool == "ours" else (o.get("key_exchange") or {}).get("status", o.get("state"))
    return (norm_ours(o) if tool == "ours" else norm_kt(o)), status, o


class Syns:
    """Counts outgoing TCP SYNs (connection attempts) with timestamps while the tools run."""

    def __init__(self):
        self.times = []
        self.p = subprocess.Popen(
            ["tcpdump", "-i", "any", "-nn", "-l", "-tt", "-q", "tcp[tcpflags] & (tcp-syn|tcp-ack) == tcp-syn"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        threading.Thread(target=self._read, daemon=True).start()
        time.sleep(1.5)

    def _read(self):
        for l in self.p.stdout:
            try:
                self.times.append(float(l.split()[0]))
            except (ValueError, IndexError):
                pass

    def between(self, a, b):
        return sum(1 for t in self.times if a - 0.05 <= t <= b + 0.3)

    def stop(self):
        self.p.terminate()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("suite", choices=["lab", "public"])
    ap.add_argument("--runs", type=int, default=5)
    ap.add_argument("--tools", default=",".join(TOOLS))
    ap.add_argument("--ids", default="", help="comma-separated target ids to run (default: all)")
    a = ap.parse_args()
    if a.suite == "lab":
        targets = json.load(open("/bench/expected.json"))["targets"]
    else:
        targets = []
        for l in open("/bench/public.txt"):
            if l.strip() and not l.startswith("#"):
                p, h, port = l.split()
                targets.append({"id": f"{h}:{port}", "proto": p, "host": h, "port": int(port)})
    if a.ids:
        targets = [t for t in targets if t["id"] in a.ids.split(",")]
    syns = Syns()
    try:
        for t in targets:
            for tool in a.tools.split(","):
                for run in range(a.runs):
                    t0 = time.time()
                    try:
                        r = subprocess.run(command(tool, t), capture_output=True, text=True, timeout=180)
                        out, err = r.stdout, r.stderr
                    except subprocess.TimeoutExpired:
                        out, err = "", "timeout"
                    t1 = time.time()
                    time.sleep(0.4)
                    try:
                        verdict, status, raw = parse(tool, out)
                    except Exception as e:  # noqa: BLE001 - record and continue
                        verdict, status, raw = "error", f"parse: {e}: {err[:200]}", None
                    rec = {"suite": a.suite, "id": t["id"], "proto": t["proto"], "host": t["host"], "port": t["port"],
                           "tool": tool, "run": run, "wall_s": round(t1 - t0, 3), "connections": syns.between(t0, t1),
                           "verdict": verdict, "status": status}
                    if run == 0:
                        rec["raw"] = raw
                    print(json.dumps(rec), flush=True)
                print(f'{t["id"]:28} {tool:18} done', file=sys.stderr, flush=True)
    finally:
        syns.stop()


main()
