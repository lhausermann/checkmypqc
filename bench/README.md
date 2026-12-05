# The lab: servers with a known answer

The lab is a set of TLS and SSH servers in Docker whose real configuration we wrote ourselves, so the
correct verdict for each one is known in advance (`bench/expected.json`). It is how we check that a change
to the engine still gives the right answer, and how we compare checkmypqc with
[KEMtrail](https://github.com/Nextron-Labs/KEMtrail).

Everything runs on one private Docker network. No lab port is published on your machine, and nothing
in the lab reaches the internet (the full benchmark's public run is the only exception; see below).

## What you need

- Docker with Compose v2: Docker Desktop on macOS or Windows, or Docker Engine on Linux. Apple silicon is fine.
- Python 3 on your machine, to read the results. No Rust toolchain is needed on the host: the probe is
  compiled inside Docker from your working tree.
- About 3 GB of disk for images. The first build takes a few minutes; after that, a rebuild after an
  engine change takes about a minute.

## Everyday use

```bash
make lab-check
```

This command:

1. starts the lab (`make bench-up`), if it is not already running;
2. builds the native probe from **your working tree** (`engine/`), so uncommitted changes are tested;
3. checks every lab server once;
4. compares each verdict with `bench/expected.json`.

It prints one line per server and exits with an error if any answer is wrong:

```
lab server               result  verdict         reason                      time  conns
tls-hybrid-fallback      ok      pq_negotiated   pq_exchange_completed       0.03s  9
tls-prefers-classical    ok      pq_supported    pq_not_preferred            0.02s  9
...
tarpit                   ok      unknown         silent                     10.02s  10

16 of 16 correct
```

Run it before opening a pull request that touches `engine/` or `engine/registry/`. To run only some
servers, name them with `IDS`. To look at everything the probe sees on one server, use `make lab-probe`:

```bash
make lab-check IDS=tls-prefers-classical,ssh-hybrid
make lab-probe P=tls H=tls-prefers-classical
make lab-probe P=ssh H=ssh-mlkem-only
make lab-probe P=tls H=tls-classical PORT=9     # the closed port
```

`make lab-probe` prints the full outcome of every probe (selected group, cipher suite, certificate
chain, SSH lists and client table) and the classification. `make bench-down` stops the lab.

## The servers

TLS servers are `nginx:alpine` (OpenSSL 3.5 or later). One template, `lab/nginx/default.conf.template`,
is filled in per server with `PROTOCOLS`, `CURVES` and `PREFER`. SSH servers are OpenSSH 10 on
`alpine:3.22` (`test-servers/ssh.Dockerfile`), with `KexAlgorithms` set at build time. The certificate is
a self-signed P-256 certificate made by `lab/certs.sh` on first start (git-ignored); `tls-ca-p256` and
`tls-ca-p384` get a two-level chain from the same script.

| Lab server | Configuration | Correct answer |
|---|---|---|
| `tls-hybrid-fallback` | X25519MLKEM768 first, X25519 and P-256 too, TLS 1.2 and 1.3 | PQC used; TLS 1.2 accepted |
| `tls-tuple-prefer` | `X25519MLKEM768/X25519:prime256v1` (OpenSSL 3.5 tuple syntax), TLS 1.2 and 1.3: the nginx configuration the fix guides recommend | PQC used; TLS 1.2 accepted |
| `tls-prefers-classical` | X25519 listed before X25519MLKEM768, server preference on | PQC supported, but a browser gets X25519 (`pq_not_preferred`) |
| `tls-pq-only` | X25519MLKEM768 only, TLS 1.3 only | PQC used |
| `tls-mlkem-big` | SecP384r1MLKEM1024 and MLKEM1024 only (CNSA 2.0 style) | PQC used, browsers refused (`browser_refused`) |
| `tls-mlkem768-only` | pure MLKEM768 only | PQC used, browsers refused |
| `tls-classical` | X25519 and P-256, TLS 1.3 | classical |
| `tls-tls12-only` | TLS 1.2 only | classical (`tls13_unavailable`) |
| `tls-ca-p256` | P-256 server key under a P-256 intermediate CA (the Google Trust Services WE1 shape), P-384 root not sent | PQC used; findings `CMP-TLS-CERT-CA-P256` and `CMP-TLS-CERT-LEAF-P256` |
| `tls-ca-p384` | the same under a P-384 intermediate CA, signed with ECDSA-SHA384 | PQC used; finding `CMP-TLS-CERT-LEAF-P256` only |
| `tarpit` | accepts TCP, never answers (`socat`) | unknown (`silent`), after about 10 s |
| `closed-port` | `tls-classical` on port 9, nothing listens | unknown (`refused`) |
| `ssh-hybrid` | mlkem768x25519-sha256, sntrup761x25519-sha512, curve25519 | PQC supported (`pq_kex_answered`) |
| `ssh-sntrup-only` | sntrup761x25519-sha512, curve25519 (the OpenSSH 9.0 to 9.8 shape) | PQC supported (`pq_kex_advertised`) |
| `ssh-mlkem-only` | mlkem768x25519-sha256 only | PQC supported (`pq_kex_answered`) |
| `ssh-classical` | curve25519, ECDH P-256 | classical |

The `oracle` service is an OpenSSH 10.1+ client (`alpine:edge`). It prints an official warning exactly
when a connection is not post-quantum ([openssh.org/pq.html](https://www.openssh.org/pq.html)), which gives
an answer for the SSH servers that does not depend on any scanner.

## Adding a server

Add a server for any configuration that is not covered yet, and for any bug report about a wrong verdict.

1. Add a service to `lab/compose.yaml`. For TLS, reuse the `<<: *tls` anchor and set `PROTOCOLS`,
   `CURVES` (OpenSSL group names, `:`-separated) and `PREFER`. For SSH, pass `KEX` to `ssh.Dockerfile`.
   Anything nginx or OpenSSH cannot express (a load balancer, another TLS library) can be any image that
   listens on the private network.
2. Add an entry to `expected.json`: `id`, `proto`, `host` (the service name), `port`, `ok` (the
   acceptable normalised verdicts: `pq_negotiated`, `pq_supported`, `classical`, `unknown`), `truth` (one
   sentence on how it is configured and why that answer is right) and, for SSH, `oracle_warns`. Add
   `findings` (the exact list of finding identifiers) when the server exists to test a finding.
3. Run `make lab-check`. A server whose expected answer the engine gets wrong is a failing test: commit it
   with the fix.

`ok` uses the benchmark's common vocabulary, so each tool's verdict can be compared with the same entry.
Our verdicts map as follows: `pqc_used` → `pq_negotiated`, `pqc_supported` → `pq_supported`, then
`classical`, and `unknown`.

## The full benchmark against KEMtrail

```bash
make bench
```

This takes about 20 minutes and writes `results/summary.md`. It:

- builds the `runner` image, which is `lab-probe` plus KEMtrail built from a pinned commit (see below);
- runs our probe, KEMtrail quick and KEMtrail standard 3 times on each lab server and on the public
  services in `public.txt`, counting TCP connections with `tcpdump`;
- asks the OpenSSH oracle about each SSH server (`oracle.py` → `results/oracle.json`);
- builds the tables (`report.py`).

Raw results (`results/raw-*.jsonl`) are git-ignored. `results/summary.md` and `results/oracle.json` are
committed with the write-up in `docs/BENCHMARK-KEMTRAIL.md`.

The public run connects to the well-known services listed in `public.txt` from your network, the same
handshakes a browser makes. Leave it out with `make lab-check` if you only need the lab.

**Third-party code stays in a sandbox.** KEMtrail is cloned at a pinned commit
(`KEMTRAIL_REF` in `runner/Dockerfile`), built with its own `Cargo.lock` (`--locked`) inside its own build
stage, and run only inside the `runner` container. No host directory is mounted into any lab container.
`make lab-check` and `make lab-probe` use the `lab` image target, which never fetches KEMtrail.

## Local targets for the website and the app

The lab answers the question "is the engine right?". To click through the UI against local servers,
use the smaller `test-servers/` set instead, which publishes ports on `127.0.0.1`:

```bash
make test-servers        # TLS hybrid :8443, TLS classical :9443, SSH hybrid :2222, SSH classical :2223
make probe P=tls H=localhost PORT=8443
make test-servers-down
```

The private app can check these from your own machine. The website's online check cannot: the check
server refuses loopback and private addresses by design (`server/src/guard.rs`).

## Troubleshooting

- **`lab-check: no results`**: the lab did not start. Run `docker compose -f bench/lab/compose.yaml ps`
  and `... logs <service>`.
- **The tarpit takes 10 seconds**: that is expected. A server that accepts the connection and never answers
  can only be given up on after the probe's timeout.
- **`tcpdump: permission denied`**: the probe containers need the `NET_RAW` capability to count connections.
  Rootless Docker and some hardened setups refuse it. The verdicts are still printed; the `conns` column
  is then 0.
- **An image changed upstream**: `nginx:alpine` and `alpine:3.22` move with security updates. If an answer
  changes after a pull, compare `openssl version` and `ssh -V` in the containers before suspecting the engine.
- **Start again from nothing**: `docker compose -f bench/lab/compose.yaml --profile run down --rmi local`
  and `rm -rf bench/lab/certs`.
