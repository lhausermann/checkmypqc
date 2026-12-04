# Evidence & export schema v1

Exports are JSON: `{ "schema": "pqc-check/export", "version": 1, "exportedAt", "assets": [], "observations": [] }`.
Import rejects any other `schema`/`version`, validates each field, and never executes content.

**Asset**: `id` (opaque, local), `protocol` (`tls`|`ssh`), `host` (ASCII/punycode, IPv6 without brackets), `port`, `sni?`, `label?`, `createdAt`.

**Observation** (PRD §8): `id`, `assetId`, `observedAt` (UTC ISO-8601), `method` (`live`|`imported`), `engineVersion`, `registryVersion`, `probeProfile`, `endpoint?`, `tls?[]` (per probe: `group` (a registry id, or `modern` for the browser-like probe), `result` = `completed|retry|rejected|not_tls13|malformed|error`, `selected_group?`, `cipher_suite?`, `signature_scheme?`, `certificates?`, `alert?`, `detail?`), `ssh?` (`banner`, `kex_algorithms[]`, `host_key_algorithms[]`, `negotiated_kex?`), `classification` (`verdict`, `reason`, `evidence_level`, algorithm lists, `browser_group?`), `error?` (`code`, `message`), `excerpt?` (hex, ≤16 KB, handshake bytes only).

Evidence levels: `completed` (TLS Finished verified), `capability` (HelloRetryRequest), `advertised` (SSH KEXINIT), `imported`.

## Probe profiles

- `tls-v1-single-group` (engine 0.1): one connection per registry group, each offered alone.
- `tls-v2-browser-and-groups` (engine 0.2): first a **browser-like probe** (`modern`): X25519MLKEM768 and X25519 key shares, P-256 and P-384 listed, like current browsers. The group the server selects, in a ServerHello or a HelloRetryRequest, is what a visitor's browser negotiates (`browser_group`). Then each probeable registry group alone, including pure MLKEM768 and MLKEM1024.
- `ssh-v1-kexinit`: identification and KEXINIT only; results are "supported", never "used".

Older observations keep their profile and are classified exactly as before (no `modern` probe, no `browser_group`).

## Decision rules (TLS)

1. **PQC used** needs a completed post-quantum exchange (server Finished verified) and a browser-like client that does not end up classical. Reasons: `pq_exchange_completed`, or `browser_refused` when the server completes PQ alone but refuses the browser-like offer (ML-KEM-only or CNSA-style servers).
2. **PQC supported** when PQ completes alone but the browser-like client gets a classical group (`pq_not_preferred`), or when the server only answers a HelloRetryRequest for a PQ group (`pq_group_accepted`).
3. **Classical** only on explicit evidence: every PQ probe refused by an alert or a version downgrade, and a classical exchange completed (`classical_only`), or no TLS 1.3 at all (`tls13_unavailable`).
4. **Never a negative from silence.** A probe that times out, is reset, closes early or sends something malformed contributes nothing. If no probe answers, the result is unknown with the connection code: `timeout` (could not connect), `silent` (connected, no answer by the deadline), `refused`, `unreachable`, `dns`.
