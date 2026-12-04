#!/usr/bin/env python3
"""SSH oracle: an OpenSSH 10.1+ client connects to every lab SSH server and we record whether it prints
the official warning that the connection is not post-quantum (https://www.openssh.org/pq.html).
Run from the repo root after `docker compose -f bench/lab/compose.yaml up -d`; writes bench/results/oracle.json."""
import json, subprocess

COMPOSE = ["docker", "compose", "-f", "bench/lab/compose.yaml"]
WARNING = "not using a post-quantum key exchange"


def run(*args):
    return subprocess.run([*COMPOSE, "exec", "-T", "oracle", *args], capture_output=True, text=True, timeout=60)


version = run("ssh", "-V").stderr.strip()
out = {"client": version, "targets": {}}
for t in json.load(open("bench/expected.json"))["targets"]:
    if t["proto"] != "ssh":
        continue
    r = run("ssh", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null",
            "-o", "PreferredAuthentications=none", "-o", "ConnectTimeout=5", "-p", str(t["port"]), t["host"], "true")
    text = r.stdout + r.stderr
    out["targets"][t["id"]] = {"warned": WARNING in text, "output": text.strip()[:400]}
    print(f'{t["id"]:18} warned={WARNING in text}')
json.dump(out, open("bench/results/oracle.json", "w"), indent=2)
print(version)
