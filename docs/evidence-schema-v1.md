# Evidence & export schema v1

Exports are JSON: `{ "schema": "pqc-check/export", "version": 1, "exportedAt", "assets": [], "observations": [] }`.
Import rejects any other `schema`/`version`, validates each field, and never executes content.

**Asset**: `id` (opaque, local), `protocol` (`tls`|`ssh`), `host` (ASCII/punycode, IPv6 without brackets), `port`, `sni?`, `label?`, `createdAt`.

**Observation** (PRD §8): `id`, `assetId`, `observedAt` (UTC ISO-8601), `method` (`live`|`imported`), `engineVersion`, `registryVersion`, `probeProfile`, `endpoint?`, `tls?[]` (per probe: `group` (a registry id, `modern` for the browser-like probe, or `tls12`), `result` = `completed|retry|rejected|not_tls13|accepted|malformed|error`, `selected_group?`, `cipher_suite?`, `signature_scheme?`, `certificates?`, `certificate_chain?[]` (`key`, `signature`, `pq?`, `self_signed?`), `alert?`, `detail?`), `ssh?` (`result` = `advertised|exchanged|not_ssh|malformed`, `banner`, `kex_algorithms[]`, `host_key_algorithms[]`, `negotiated_kex?`, `client_outcomes?[]` (`client`, `kex?`), `openssh_version?`, `exchange_host_key?`), `classification` (`verdict`, `reason`, `evidence_level`, algorithm lists, `browser_group?`, `tls12_accepted?`, `findings?[]` (`id` = `CMP-…` stable identifier, `severity` = `high|medium|low|info`; engine 0.4 and later; certificate findings from engine 0.5, see `docs/ARCHITECTURE.md` §4.6)), `error?` (`code`, `message`), `excerpt?` (hex, ≤16 KB, handshake bytes only).

Evidence levels: `completed` (TLS Finished verified), `capability` (HelloRetryRequest), `advertised` (SSH KEXINIT), `imported`.

## Probe profiles

- `tls-v1-single-group` (engine 0.1): one connection per registry group, each offered alone.
- `tls-v2-browser-and-groups` (engine 0.2): first a **browser-like probe** (`modern`): X25519MLKEM768 and X25519 key shares, P-256 and P-384 listed, like current browsers. The group the server selects, in a ServerHello or a HelloRetryRequest, is what a visitor's browser negotiates (`browser_group`). Then each probeable registry group alone, including pure MLKEM768 and MLKEM1024.
- `tls-v3-browser-groups-tls12` (engine 0.3): v2 plus a **TLS 1.2 probe** (`tls12`: a client without TLS 1.3, ECDHE and static-RSA suites offered) whose answer becomes `tls12_accepted`, and the **certificate chain** (key and signature algorithm per certificate, leaf first, read from the completed handshake; no trust decision).
- `ssh-v1-kexinit`: identification and KEXINIT only; results are "supported", never "used".
- `ssh-v2-kexinit-mlkem` (engine 0.3): when mlkem768x25519-sha256 is negotiated, the probe sends SSH_MSG_KEX_HYBRID_INIT (RFC 10042) and checks that the server's reply has a 1088-byte ML-KEM ciphertext and a valid X25519 key (`result: exchanged`, evidence `capability`). The exchange is not completed, so SSH stays "supported". `client_outcomes` applies RFC 4253 §7.1 to the default client lists of OpenSSH 10.0, 9.9 and 9.0 (`myproposal.h` at those release tags) and a classical-only client.

Older observations keep their profile and are classified exactly as before (no `modern` probe, no `browser_group`).

## Decision rules (TLS)

1. **PQC used** needs a completed post-quantum exchange (server Finished verified) and a browser-like client that does not end up classical. Reasons: `pq_exchange_completed`, or `browser_refused` when the server completes PQ alone but refuses the browser-like offer (ML-KEM-only or CNSA-style servers).
2. **PQC supported** when PQ completes alone but the browser-like client gets a classical group (`pq_not_preferred`), or when the server only answers a HelloRetryRequest for a PQ group (`pq_group_accepted`).
3. **Classical** only on explicit evidence: every PQ probe refused by an alert or a version downgrade, and a classical exchange completed (`classical_only`), or no TLS 1.3 at all (`tls13_unavailable`).
4. **TLS 1.2 is reported, not judged:** `tls12_accepted` never changes the verdict; it says whether clients without TLS 1.3 (and so without post-quantum key exchange) can still connect.
5. **Silent probes stop early once others have answered.** Probes run in parallel; when any probe of a check has had an answer, the rest get 3 more seconds (instead of the full 10) before they count as `silent`.
6. **Never a negative from silence.** A probe that times out, is reset, closes early or sends something malformed contributes nothing. If no probe answers, the result is unknown with the connection code: `timeout` (could not connect), `silent` (connected, no answer by the deadline), `refused`, `unreachable`, `dns`.
