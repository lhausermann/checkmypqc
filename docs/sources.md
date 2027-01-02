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
| NSA Cybersecurity Advisory "Immediate Actions to Push Toward Post-Quantum" (PP-26-4956, December 2026; announced 2 Dec 2026) | https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF | Yes, read in a browser on 2026-12-23 (automated fetches get 403). Six actions; hybrids per RFC 10024; roots RSA-3072 or P-384; appendix: CNSA 2.0 = AES-256, ML-KEM-1024, ML-DSA-87, SHA-384/512, LMS/XMSS; CNSA 1.0 = P-384 ECDH/ECDSA, RSA/DH 3072+. It states no 2027 date, so the site no longer gives one. It does not literally say "P-256 is no longer recommended" (Certbot's wording); it lists curves other than P-384/P-521 as not approved. |
| NSA press release "NSA Advises Immediate Transition to Post-Quantum Cryptography to Protect National Security Systems" (2 Dec 2026) | https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/ | Yes, read in a browser on 2026-12-31. Frontier AI labs disclosed discoveries affecting some cryptography in use; NSS must prioritise CNSA 2.0. No dated deadline. |
| USG Follow-Up Joint Statement on Post-Quantum Cryptography (ODNI, ONCD, NSA, CISA, NIST; 30 Dec 2026) | https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4687735/usg-follow-up-joint-statement-on-post-quantum-cryptography/ | Yes, read in a browser on 2026-12-31. Accelerated migration away from DSA, deprecated DH (IKE 22-24), pairings, and prime-field curves other than P-384/P-521 "such as EC DH P-256, EC DSA P-256, or Ed25519"; the first three immediately. Interim: algorithms in NIST's revised guidelines; NSS: CNSA 2.0, or CNSA 1.0. X25519 (Curve25519) is not named; ASD (31 Dec 2026) names Curve25519 explicitly, so the site now cites ASD for it. "NIST's revised cryptographic algorithm guidelines" is not identified by title in the statement, so the site does not name a document for it. |
| NIST Cryptographic Algorithm Transitions: Transition Timelines (30 Dec 2026) | https://csrc.nist.gov/projects/crypto-transitions/timelines | Yes, read in a browser on 2027-01-02. Supersedes SP 800-131A and IR 8547 dates. Curves under 384 bits (P-224, P-256, Ed25519, K/B-233/283) deprecated now, disallowed after 31 Dec 2027 (legacy use for verifying); RSA ≥ 2048, safe-prime FFDH ≥ 2048 and curves ≥ 384 bits acceptable through 2028, deprecated 2029–2032, disallowed from 2033. ML-KEM, ML-DSA, SLH-DSA acceptable; ML-KEM-768 the default. X25519 is not listed by name: the site places it under "curves smaller than 384 bits", the wording of the page's summary. Machine-readable catalog: https://csrc.nist.gov/csrc/media/Projects/crypto-transitions/data/crypto-status.json |
| Avis de l'ANSSI sur les courbes elliptiques et la transition post-quantique (18 Dec 2026) and its annex ECC256_annexe.pdf | https://cyber.gouv.fr/actualites/courbes-elliptiques-et-transition-post-quantique/ | Yes, read in a browser on 2027-01-02 (annex PDF from screenshots). Curves ≥ 384 bits, RSA ≥ 3072, the largest sizes possible, as an interim step; hybrids kept and adopted as soon as possible; CA transition to plan now. Annex footnote: X25519MLKEM768, SecP256r1MLKEM768, mlkem768x25519-sha256 and ssh-mldsa44-ed25519 "do not fully meet the recommendations but are accepted for the transition"; SecP384r1MLKEM1024 has no such footnote. |
| ASD's ACSC: Moving away from weakened cryptographic algorithms (31 Dec 2026) | https://www.cyber.gov.au/blog/moving-away-from-weakened-cryptographic-algorithms | Yes, read in a browser on 2027-01-02. P-256 and Curve25519 (Ed25519, X25519) no longer suitable where stronger options exist; P-384/P-521 as an interim measure; the ISM will allow only P-384/P-521 for ECDSA and ECDH; review certificate chains including CA keys. Practical attacks still judged unlikely in the near term. |
| NCSC statement on algorithms requiring PQC migration (30 Dec 2026) | https://www.ncsc.gov.uk/news/statement-on-algorithms-requiring-post-quantum-cryptography-migration | Yes, read in a browser on 2027-01-02. Advice unchanged; highest-priority actions by 1 January 2031. |
| Symbolic Software: How to Interpret the NSA's Followup Guidance on Post-Quantum Migration (31 Dec 2026) | https://symbolic.software/blog/2026-12-31-usg-post-quantum-follow-up/ | Yes, read in a browser on 2027-01-02. Secondary analysis (listed under "Context and debate"). Its claim that NIST keeps a disallowed curve usable as one input of a hybrid with ML-KEM, or one component of a dual signature, was checked in NIST's catalog crypto-status.json (it is there, word for word). Led to the SSH findings for ssh-dss and diffie-hellman-group1-sha1. |
| EU coordinated implementation roadmap (23 Jun 2025) | https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography | Yes |
| NCSC PQC migration timelines (20 Mar 2025) | https://www.ncsc.gov.uk/guidance/pqc-migration-timelines | Yes |
| ANSSI opinion on PQC migration (15 Jan 2024) | https://messervices.cyber.gouv.fr/guides/avis-de-lanssi-sur-la-migration-vers-la-cryptographie-post-quantique-0 | Yes. Reported 2027 certification and 2030 purchasing dates are press-only (The Quantum Insider, citing Reuters), so the site omits them. |
| German national PQC guideline (12 Oct 2026) | https://www.it-daily.net/shortnews/post-quanten-kryptografie-leitlinie | **No.** Secondary source only; the BSI original was not found. |

Not used, could not verify: NSA CNSA 2.0 per-category dates (the CNSA 2.0 FAQ the advisory cites was not read), OMB M-23-02, NSM-10 text, BSI TR-02102-1 dates.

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

## Certificates (checked on 2026-12-05)

| Topic | Source | Original? |
| --- | --- | --- |
| Chrome intends to stop trusting CA keys using ECDSA P-256 on 15 March 2027 (full-page warning after), encourages moving server keys off P-256, recommends X25519MLKEM768. Source of the `CMP-TLS-CERT-*` findings. | https://blog.google/security/keeping-https-connections-safe-in-chrome/ (3 Dec 2026) | Yes. **Only source:** the Chrome Root Program Policy v1.8 (last updated 2026-02-05) does not mention it yet. The post says "CA keys" and "any certificate in their chain" but never says root or intermediate, and says nothing about P-384 or RSA CAs. The site therefore says "intends" and links the post. Recheck the policy before 15 March 2027. |
| Chrome's post-quantum authentication plan (Merkle Tree Certificates) | https://blog.google/security/cultivating-a-robust-and-efficient-quantum-safe-https/ (27 Feb 2026) | Yes |
| Chrome Root Program Policy v1.8 | https://googlechrome.github.io/chromerootprogram/crp/policy | Yes |
| Google Cloud enterprise PQC guidance (Chris Betz, CISO): inventory first, TLS 1.3 with X25519MLKEM768 for clients, crypto agility, vendors; Google's own migration targeted for 2029; managed Chrome can be configured for ML-KEM-1024 where compliance requires it; NSA guidance of 2 Dec 2026 urging acceleration, "no immediate crisis" | https://cloud.google.com/blog/products/identity-security/moving-to-post-quantum-cryptography-how-enterprises-can-prepare-now (4 Dec 2026) | Yes. Corroborates the date and thrust of the NSA item above, but not its 2027 acquisition detail. Says nothing about certificates, P-256 or SSH. Recommends restricting Google Cloud resources to TLS 1.3; the site keeps TLS 1.2 as a low, transitional finding. |

| Anthropic and OpenAI joint statement: weaknesses found in some current cryptography while testing unreleased models; NIST post-quantum standards not affected; both support accelerating the migration and move their own to the first half of 2027; follow the NSA's steps | https://www.anthropic.com/news/joint-statement-cryptography (5 Dec 2026) | Yes. Also corroborates the NSA announcement of 2 Dec 2026 (date and call to accelerate), not its 2027 acquisition detail. Names no algorithms. |

| Mozilla: Firefox supports X25519MLKEM768 since October 2024, 52% of Firefox TLS handshakes post-quantum; recommends P-384 key exchange where the hybrid is unavailable (works with TLS 1.2); PQ authentication in Firefox for private PKI only, no publicly trusted PQ CA; backs Merkle Tree Certificates; evaluating moving the Web PKI off P-256 (no date) | https://blog.mozilla.org/en/mozilla/post-quantum-transition/ (3 Dec 2026) | Yes. Does not mention Chrome's P-256 date, SSH or Firefox version numbers. |

| ecdlp.live: daily leaderboard and canary of classical elliptic-curve discrete-log attacks (Pollard's rho, NFS variants), toy curves up to P-256, Ed25519, secp256k1, BN254, BLS12-381 | https://ecdlp.live/ (living page, no date; by cryptography.consulting, open-source CLI at github.com/grittygrease/ecdlp.live) | Yes. Classical attacks only; no quantum claims. |

| Cloud Security Alliance CISO open letter "Calm in the Transition to Post-Quantum Cryptography": inventory and plan now, vendor evidence, funding, crypto agility; cites Chrome's P-256 CA cutoff on 15 March 2027 | https://cloudsecurityalliance.org/pqc-cisos (6 Dec 2026) | Yes. A second public source for Chrome's P-256 date (it links Google's post). Signatories speak for themselves, not their employers. |

| Paul Grubbs, opinion essay "Un cri de cœur chiffré": against restricting LLM use for cryptanalysis research; timeline of 2–8 Dec 2026 events (NSA call, Anthropic/OpenAI statement, press reports) | https://web.eecs.umich.edu/~paulgrub/essay.html (8 Dec 2026) | Yes, as opinion (References group "Context and debate"). Its press-report events are second-hand; the site cites none of them as fact. Makes no claim about NIST standards, X25519MLKEM768 or Chrome's P-256 date. |

The References page (`src/features/content/references.ts`) lists only sources marked "Yes" here.

## Fix guides (checked on 2026-12-04)

Each entry in `src/features/fix/guides.ts` links its vendor source and the date it was read. Main sources:

| Stack | Source |
| --- | --- |
| OpenSSL 3.5 defaults (X25519MLKEM768 preferred, group tuples) | https://openssl-library.org/news/openssl-3.5-notes/ · https://docs.openssl.org/3.5/man3/SSL_CTX_set1_curves/ |
| nginx `ssl_ecdh_curve` | https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_ecdh_curve · https://blog.nginx.org/blog/pqc-nginx |
| Apache `SSLOpenSSLConfCmd` | https://httpd.apache.org/docs/2.4/mod/mod_ssl.html#sslopensslconfcmd |
| HAProxy | https://www.haproxy.com/blog/how-to-enable-post-quantum-cryptography-and-tls-termination-with-haproxy |
| Caddy 2.10 | https://github.com/caddyserver/caddy/releases/tag/v2.10.0 · https://caddyserver.com/docs/caddyfile/directives/tls |
| Traefik | https://raw.githubusercontent.com/traefik/traefik/master/CHANGELOG.md |
| Envoy 1.40 | https://raw.githubusercontent.com/envoyproxy/envoy/main/changelogs/1.40.0.yaml |
| ingress-nginx (retired) | https://kubernetes.github.io/ingress-nginx/user-guide/nginx-configuration/configmap/ · https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/ |
| Go 1.24 / 1.26 | https://go.dev/doc/go1.24 · https://go.dev/doc/go1.26 |
| Java JEP 527 (JDK 27) | https://inside.java/2026/02/17/tls-post-quantum-hybrid-key-exchange/ |
| Node.js 24.5 / 22.20 (OpenSSL 3.5) | https://nodejs.org/en/blog/release/v24.5.0 · https://nodejs.org/en/blog/release/v22.20.0 · https://nodejs.org/api/tls.html |
| Windows Schannel | https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/windows-tls-1-3-and-post-quantum-crypto-faq/4556389 |
| rustls | https://docs.rs/rustls/latest/rustls/manual/_05_defaults/index.html |
| OpenSSH | https://www.openssh.org/pq.html · https://www.openssh.org/releasenotes.html |
| Dropbear, x/crypto/ssh, libssh | https://matt.ucc.asn.au/dropbear/CHANGES · https://go.googlesource.com/crypto/+/refs/heads/master/ssh/common.go · https://www.libssh.org/author/jjelen/page/3/ |
| AWS ELB / CloudFront / API Gateway | https://docs.aws.amazon.com/elasticloadbalancing/latest/application/describe-ssl-policies.html · https://aws.amazon.com/about-aws/whats-new/2025/09/amazon-cloudfront-TLS-policy-post-quantum-support/ · https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-security-policies-list.html |
| Google Cloud Load Balancing | https://docs.cloud.google.com/load-balancing/docs/ssl-policies-concepts |
| Cloudflare | https://developers.cloudflare.com/ssl/post-quantum-cryptography/ |
| Azure Front Door, App Service | https://learn.microsoft.com/en-us/azure/frontdoor/tls-key-exchange-policy · https://learn.microsoft.com/en-us/azure/app-service/overview-tls |
| Akamai, Fastly | https://techdocs.akamai.com/terraform/docs/pqc-client-to-edge · https://www.fastly.com/documentation/guides/getting-started/domains/securing-domains/tls-prerequisites-and-limitations/ |
| Scaleway (no post-quantum TLS documented) | https://www.scaleway.com/en/docs/changelog/ |
| Certbot 5.11.0: P-384 default for ECDSA keys (read 2026-12-16) | https://github.com/certbot/certbot/releases/tag/v5.11.0 |
| Amazon Trust Services roots, ACM trust stores and pinning, acm:KeyAlgorithm, CAA (read 2026-12-16) | https://www.amazontrust.com/repository · https://docs.aws.amazon.com/acm/latest/userguide/acm-bestpractices.html#best-practices-custom-trust-stores · https://docs.aws.amazon.com/acm/latest/userguide/acm-conditions.html · https://docs.aws.amazon.com/acm/latest/userguide/setup.html#setup-caa |

Not verified at the source and therefore not stated on the site: the JDK 27 GA date, whether `Enable-TlsEccCurve` needs a reboot, Akamai Standard TLS coverage (Akamai's blog and its Terraform docs disagree), and post-quantum support on Azure Application Gateway.

The OpenSSL tuple syntax recommended for nginx (`X25519MLKEM768/X25519:prime256v1`) is tested in the lab (`tls-tuple-prefer`). With OpenSSL 3.5.10, a client that sends only an X25519 key share gets X25519 from the plain list `X25519MLKEM768:X25519:prime256v1` (even with server preference on) and X25519MLKEM768 from the tuple.
