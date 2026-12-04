# Benchmark: checkmypqc and KEMtrail

Run on 4 December 2026. checkmypqc engine 0.1.0 (website 0.1.6) and [KEMtrail](https://github.com/Nextron-Labs/KEMtrail) v0.3.0 (commit `f6f9c4dc`), both built from source and run side by side in the same Linux container (Docker Desktop, Apple silicon). The lab servers run in containers on the same private network, so lab timings have no network round trip; the public services were checked from a home connection in France.

KEMtrail is an excellent, deeper tool with a different job: an administrator's scanner with ~11 probes per target, findings and CI gates. checkmypqc is a one-click check for anyone. This benchmark exists to find where our answers are wrong or weaker, not to pick a winner. Thanks to Nextron Labs for publishing KEMtrail and its method under Apache-2.0.

## Update after Phase B (engine 0.3.0, website 0.1.9)

New facts per check, measured again on the lab (all 13 verdicts still correct) and the public set (no verdict changed):

- **TLS 1.2 fallback:** reported on the two lab servers configured to accept it and on all 39 public TLS services, matching KEMtrail's own public result. It never changes the verdict.
- **Certificate chain:** key and signature algorithm per certificate. No public service in the set uses a post-quantum (ML-DSA) certificate.
- **SSH:** when ML-KEM is negotiated, the server's answer to an mlkem768x25519-sha256 exchange (RFC 10042) is checked. Both lab OpenSSH 10 servers offering it and 4 of 5 public SSH hosts answered correctly; sntrup761-only servers are not sent an exchange. The result also shows what OpenSSH 10.0, 9.9, 9.0 and a classical client would negotiate (from OpenSSH's own default lists).
- **Silent servers:** once any probe has an answer, the rest get 3 more seconds. www.amazon.com went from 10.3 s to 3.1 s and aws.amazon.com from 10.5 s to 3.7 s. Cost: 9 connections per TLS check, median 0.13 s on the public set.

## Update after Phase A (engine 0.2.0, website 0.1.7, 4 December 2026)

Both problems found below are fixed, and our lab rows were measured again with the new engine (KEMtrail's rows are unchanged):

- `tls-prefers-classical` is now **PQC supported**, reason `pq_not_preferred` ("a browser gets x25519"), from a new browser-like probe that offers X25519MLKEM768 and X25519 like current browsers.
- `tls-mlkem768-only` is now answered: pure MLKEM768 and MLKEM1024 are probed, and the result says the server refuses browser-like clients (`browser_refused`).
- The tarpit is reported as `silent` (connected, no answer) instead of a generic timeout.
- Lab score: **13 correct, 0 inconclusive, 0 wrong** (KEMtrail standard: 13/0/0; quick: 11/2/0).
- Cost: 8 connections per TLS check instead of 5; median on the public set 0.14 s instead of 0.07 s. No public verdict changed.

The tables below show the current lab results; the public table is from the original run.

## Summary (original run, engine 0.1.0)

- **One wrong answer, the one we expected (H1).** A server that supports X25519MLKEM768 but prefers X25519 gets "PQC used" from us, because each of our probes offers one group alone. Browsers negotiate classical there. KEMtrail reports it correctly as "supported, not preferred". This is the first fix in Phase A (a browser-like probe).
- **One gap (H2).** A server offering only pure ML-KEM (MLKEM768) gets "could not check" from us, because we don't probe pure ML-KEM groups yet; KEMtrail's standard profile gets it right. Phase A2.
- **Where we do better.** Our full SecP384r1MLKEM1024 handshake answers the CNSA-2.0-style server that KEMtrail's `quick` profile leaves unknown. On a silent server (tarpit) we give up after 10.3 s, KEMtrail after 32.5 s (two probes with an 8 s timeout and one retry).
- **SSH: everyone agrees with OpenSSH itself.** An OpenSSH 10.6 client, which prints a warning exactly when a connection is not post-quantum ([openssh.org/pq.html](https://www.openssh.org/pq.html)), agrees with both tools on all four SSH servers. We say "supported" because we only read the server's list; KEMtrail runs the exchange and says "negotiated". Phase B3 closes that.
- **Public services: same verdict on 40 of 44,** and the 4 differences are that SSH wording only. No public site in the set showed the "prefers classical" configuration.
- **Speed.** Median per public service: 0.07 s for us (5 connections in parallel), 0.16 s KEMtrail quick (4), 0.25 s KEMtrail standard (11). Both tools are fast; the outliers are servers that stay silent instead of refusing an offer (www.amazon.com and aws.amazon.com: 10.3 s for us, 16.4 s for KEMtrail standard), which Phase B4 addresses.
- **Not compared,** because we don't report them yet: TLS 1.2 acceptance, static RSA, certificate algorithms, ML-DSA, findings and fix guidance. Those are Phases B and C.

## Method

- **Lab** (`bench/lab/compose.yaml`): nginx on OpenSSL 3.5 configured as hybrid with fallback, prefers X25519, hybrid only, SecP384r1MLKEM1024 + MLKEM1024 only, pure MLKEM768, classical, TLS 1.2 only; a silent tarpit; a closed port; OpenSSH 10.0 offering hybrid, sntrup761 only, ML-KEM only, classical. The true configuration and the acceptable answers are in `bench/expected.json`.
- **Tools:** our engine through `engine/examples/probe.rs --json` (the same code and the same parallel probes as the hosted checker, without the server hop), and `kemtrail scan --profile quick|standard -f jsonl`.
- **Common vocabulary:** `pq_negotiated` (ours: PQC used; KEMtrail: pq_required, pq_with_classical_fallback, pq_negotiated), `pq_supported` (ours: PQC supported; KEMtrail: pq_supported_not_preferred, pq_supported), `classical` (ours: classical; KEMtrail: classical_only, classical_negotiated), `unknown`.
- **Measurements:** 3 runs per tool and target, median. Wall time includes process start. Connections are outgoing TCP SYNs counted by tcpdump in the runner while each tool ran. No run changed verdict between repetitions.
- **SSH oracle** (`bench/oracle.py`): OpenSSH 10.6p2 client connects to each SSH lab server; the expected answer is "classical" exactly when it prints its post-quantum warning.
- **Caveats:** one vantage point; public results describe CDN edges, not origins; the lab has no network latency, so lab timings mostly show process start-up and the number of connections.

Reproduce with `make bench` (Docker, about 20 minutes). KEMtrail is cloned at the pinned commit and built with its own `Cargo.lock` inside the runner image only.

## Results

### Lab: verdict against ground truth

✅ correct · ➖ unknown where an answer exists (inconclusive) · ❌ wrong · `*` runs disagreed

| Lab server | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| `tls-hybrid-fallback` | ✅ pq_negotiated | ✅ pq_negotiated | ✅ pq_negotiated |
| `tls-prefers-classical` | ✅ pq_supported | ✅ pq_supported | ✅ pq_supported |
| `tls-pq-only` | ✅ pq_negotiated | ✅ pq_negotiated | ✅ pq_negotiated |
| `tls-mlkem-big` | ✅ pq_negotiated | ➖ unknown | ✅ pq_negotiated |
| `tls-mlkem768-only` | ✅ pq_negotiated | ➖ unknown | ✅ pq_negotiated |
| `tls-classical` | ✅ classical | ✅ classical | ✅ classical |
| `tls-tls12-only` | ✅ classical | ✅ classical | ✅ classical |
| `tarpit` | ✅ unknown | ✅ unknown | ✅ unknown |
| `closed-port` | ✅ unknown | ✅ unknown | ✅ unknown |
| `ssh-hybrid` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-sntrup-only` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-mlkem-only` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-classical` | ✅ classical | ✅ classical | ✅ classical |

| Totals | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| correct | 13 | 11 | 13 |
| inconclusive | 0 | 2 | 0 |
| wrong | 0 | 0 | 0 |

### SSH: independent oracle (OpenSSH_10.6p2, OpenSSL 3.5.9 29 Sep 2026)

The OpenSSH client warns exactly when the connection is not post-quantum.

| SSH server | Client warned | checkmypqc | KEMtrail quick | KEMtrail standard | Agree with oracle |
|---|---|---|---|---|---|
| `ssh-hybrid` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-sntrup-only` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-mlkem-only` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-classical` | yes | classical | classical | classical | ✅ ✅ ✅ |

### Lab: time and connections (median of runs)

Wall time includes process start. Connections are TCP SYNs seen by tcpdump while the tool ran.

| Lab server | checkmypqc s / conns | KEMtrail quick s / conns | KEMtrail standard s / conns |
|---|---|---|---|
| `tls-hybrid-fallback` | 0.01 / 9 | 0.04 / 4 | 0.04 / 11 |
| `tls-prefers-classical` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-pq-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-mlkem-big` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-mlkem768-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-classical` | 0.01 / 9 | 0.04 / 4 | 0.04 / 9 |
| `tls-tls12-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 9 |
| `tarpit` | 10.01 / 10 | 32.53 / 4 | 32.53 / 4 |
| `closed-port` | 0.01 / 9 | 0.27 / 2 | 0.27 / 2 |
| `ssh-hybrid` | 0.02 / 1 | 0.06 / 2 | 0.06 / 2 |
| `ssh-sntrup-only` | 0.01 / 1 | 0.01 / 1 | 0.01 / 1 |
| `ssh-mlkem-only` | 0.02 / 1 | 0.06 / 2 | 0.06 / 2 |
| `ssh-classical` | 0.01 / 1 | 0.01 / 1 | 0.01 / 1 |

### Public services

| Service | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| aws.amazon.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| bitbucket.org:22 | pq_supported | pq_negotiated | pq_negotiated |
| cloud.google.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| cloudflare.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| git.sr.ht:22 | pq_supported | pq_negotiated | pq_negotiated |
| github.com:22 | pq_supported | pq_negotiated | pq_negotiated |
| github.com:443 | classical | classical | classical |
| gitlab.com:22 | pq_supported | pq_negotiated | pq_negotiated |
| openai.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| ssh.dev.azure.com:22 | classical | classical | classical |
| www.akamai.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.amazon.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.anthropic.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.apple.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bbc.co.uk:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bing.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bsi.bund.de:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cisco.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cloudflare.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cyber.gouv.fr:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.dropbox.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.europa.eu:443 | classical | classical | classical |
| www.facebook.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.fastly.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.google.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.gov.uk:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.hetzner.com:443 | classical | classical | classical |
| www.ibm.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.linkedin.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.microsoft.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.mozilla.org:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.netflix.com:443 | classical | classical | classical |
| www.nist.gov:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.nytimes.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.oracle.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.ovhcloud.com:443 | classical | classical | classical |
| www.paypal.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.reddit.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.salesforce.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.sap.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.scaleway.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.stripe.com:443 | classical | classical | classical |
| www.wikipedia.org:443 | classical | classical | classical |
| x.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |

Agreement between checkmypqc and KEMtrail standard: 40 of 44.
- `bitbucket.org:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `git.sr.ht:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `github.com:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `gitlab.com:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`

| Median over all public services | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| wall time (s) | 0.07 | 0.16 | 0.25 |
| connections | 5 | 4 | 11 |
