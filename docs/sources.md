# External sources

Every factual claim on the Learn pages comes from one of these sources. **Checked on 2026-12-03.**
Recheck before each release and update `src/features/content/migration.ts`.

| Topic | Source | Original? |
| --- | --- | --- |
| NIST FIPS 203/204/205 (13 Aug 2024) | https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards | Yes |
| NIST selects HQC (11 Mar 2025) | https://www.nist.gov/news-events/news/2025/03/nist-selects-hqc-fifth-algorithm-post-quantum-encryption | Yes |
| NIST IR 8547 final (27 Oct 2026): deprecate after 2030, disallow after 2035 | https://csrc.nist.gov/pubs/ir/8547/final | Yes |
| US executive order "Securing the Nation Against Advanced Cryptographic Attacks" (22 Jun 2026) | https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/ | Yes. EO number is cited as 14412 by NIST IR 8547 but 14409 by some blogs, so the site omits the number. |
| OMB M-26-15 (24 Jun 2026) | https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf | Yes |
| CISA/NSA/NIST Quantum-Readiness factsheet (21 Aug 2023) | https://www.cisa.gov/resources-tools/resources/quantum-readiness-migration-post-quantum-cryptography | Yes |
| NSA advises immediate transition to PQC (2 Dec 2026) | https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/ | **No.** nsa.gov returns 403 to automated fetches. Content is taken from Breaking Defense and Quantum Computing Report. These two disagree on whether the deadline is 1 Jan 2027 or just "2027". **Verify manually.** |
| EU coordinated implementation roadmap (23 Jun 2025) | https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography | Yes |
| NCSC PQC migration timelines (20 Mar 2025) | https://www.ncsc.gov.uk/guidance/pqc-migration-timelines | Yes |
| ANSSI opinion on PQC migration (15 Jan 2024) | https://messervices.cyber.gouv.fr/guides/avis-de-lanssi-sur-la-migration-vers-la-cryptographie-post-quantique-0 | Yes. Reported 2027 certification and 2030 purchasing dates are press-only (The Quantum Insider, citing Reuters), so the site omits them. |
| German national PQC guideline (12 Oct 2026) | https://www.it-daily.net/shortnews/post-quanten-kryptografie-leitlinie | **No.** Secondary source only; the BSI original was not found. |

Not used, could not verify: NSA CNSA 2.0 per-category dates (media.defense.gov returned 403), OMB M-23-02, NSM-10 text, BSI TR-02102-1 dates.

## Protocol and registry sources (algorithm registry v2, checked on 2026-12-04)

| Topic | Source | Original? |
| --- | --- | --- |
| TLS supported-groups code points, recommended flags, obsolete Kyber drafts | https://www.iana.org/assignments/tls-parameters/tls-parameters.xhtml#tls-parameters-8 | Yes (CSV export) |
| Hybrid ECDHE-MLKEM for TLS 1.3 (X25519MLKEM768, SecP256r1MLKEM768, SecP384r1MLKEM1024), Standards Track | https://www.rfc-editor.org/rfc/rfc10024 | Yes |
| Pure ML-KEM for TLS 1.3 (MLKEM512/768/1024), approved, in the RFC Editor queue | https://datatracker.ietf.org/doc/draft-ietf-tls-mlkem/ | Yes |
| TLS 1.3, obsoletes RFC 8446 (July 2026) | https://www.rfc-editor.org/rfc/rfc9846 | Yes |
| ML-KEM hybrids for SSH: mlkem768x25519-sha256, mlkem768nistp256-sha256, mlkem1024nistp384-sha384 (August 2026, Informational) | https://www.rfc-editor.org/rfc/rfc10042 | Yes |
| OpenSSH post-quantum page: PQ default since 9.0 (sntrup761), ML-KEM in 9.9, default in 10.0, 10.1 warning (`WarnWeakCrypto`), no PQ signatures yet | https://www.openssh.org/pq.html | Yes |
| OpenSSH release notes 9.9, 10.0, 10.1 | https://www.openssh.org/txt/release-9.9 · https://www.openssh.org/txt/release-10.0 · https://www.openssh.org/txt/release-10.1 | Yes |
