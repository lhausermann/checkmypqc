# Evidence & export schema v1

Exports are JSON: `{ "schema": "pqc-check/export", "version": 1, "exportedAt", "assets": [], "observations": [] }`.
Import rejects any other `schema`/`version`, validates each field, and never executes content.

**Asset**: `id` (opaque, local), `protocol` (`tls`|`ssh`), `host` (ASCII/punycode, IPv6 without brackets), `port`, `sni?`, `label?`, `createdAt`.

**Observation** (PRD §8): `id`, `assetId`, `observedAt` (UTC ISO-8601), `method` (`live`|`imported`), `engineVersion`, `registryVersion`, `probeProfile`, `endpoint?`, `tls?[]` (per group: `group`, `result` = `completed|retry|rejected|not_tls13|malformed|error`, `cipher_suite?`, `signature_scheme?`, `certificates?`, `alert?`, `detail?`), `ssh?` (`banner`, `kex_algorithms[]`, `host_key_algorithms[]`, `negotiated_kex?`), `classification` (`verdict`, `reason`, `evidence_level`, algorithm lists), `error?` (`code`, `message`), `excerpt?` (hex, ≤16 KB, handshake bytes only).

Evidence levels: `completed` (TLS Finished verified), `capability` (HelloRetryRequest), `advertised` (SSH KEXINIT), `imported`.
