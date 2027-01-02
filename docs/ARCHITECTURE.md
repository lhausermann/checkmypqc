# Architecture

This document explains how checkmypqc.com works, from the bytes on the wire to the result card, for
anyone who wants to read, review or change the code. It describes engine 0.5.0, server 0.6.2 and website 0.4.0. When
the code and this document disagree, the code is right, and a pull request fixing this document is welcome.

Related documents:

- [`evidence-schema-v1.md`](evidence-schema-v1.md): the observation format and probe profiles, field by field.
- [`../bench/README.md`](../bench/README.md): the lab, to test the engine against servers with a known answer.
- [`BENCHMARK-KEMTRAIL.md`](BENCHMARK-KEMTRAIL.md): what the comparison with KEMtrail found and changed.
- [`IWA-GATE.md`](IWA-GATE.md): how the private app's distribution is tested.
- [`sources.md`](sources.md): primary sources for every external fact the site states.

## 1. What it does, and the rules it follows

checkmypqc answers one question for a website (TLS) or an SSH server: **does a client get
post-quantum key exchange, and if not, what does the server support?** It also reports what surrounds
that answer: whether TLS 1.2 is still accepted, the certificate chain's algorithms, and which OpenSSH
versions would negotiate what.

Four rules shape the design. A change that breaks one of them will not be merged.

1. **Privacy.** Targets and results are never logged or stored by us. The website's checker is
   stateless. The private app never contacts our server at all. The watchlist lives in the visitor's
   browser. Shared results travel in the URL fragment, which browsers never send to a server.
2. **Honesty.** A verdict says exactly what was observed. "PQC used" requires a completed hybrid
   handshake whose server Finished message we verified. "Supported" and "advertised" are labelled as such.
   A timeout or an error is "could not check", never a pass.
3. **One engine.** The same Rust code decides every verdict, whether it runs on our server, in the
   visitor's browser as WebAssembly, or on a maintainer's laptop. Hosts move bytes; they never interpret them.
4. **Reviewable inputs.** Which algorithm counts as post-quantum, draft or classical lives in one JSON
   registry with a primary source for every entry, not in code.

## 2. The pieces

```mermaid
flowchart LR
    subgraph Browser["Visitor's browser"]
        UI["React UI<br/>src/"]
        Store[("IndexedDB<br/>watchlist + history")]
        WASM["Rust engine (WASM)<br/>private app only"]
    end
    subgraph VM["checkmypqc.com VM"]
        Caddy["Caddy 2.10<br/>TLS, X25519MLKEM768"]
        Server["Check server (Rust, axum)<br/>server/ + engine/"]
    end
    Target[("Target<br/>TLS or SSH server")]

    UI <--> Store
    UI -- "website: POST /api/check" --> Caddy --> Server
    Server -- "probes" --> Target
    UI -- "private app" --> WASM
    WASM -. "Direct Sockets (bytes)" .-> Target
```

| Piece | Code | Runs where | Who connects to the target |
|---|---|---|---|
| Engine | `engine/` (Rust, sans-IO) | Compiled into the three hosts below | Nobody: it never touches the network |
| Check server | `server/` (Rust, axum, tokio) | Our VM, behind Caddy | Our server, on behalf of a website visitor |
| Website | `src/`, built with `--mode site` | Any browser | Through the check server |
| Private app | `src/`, built with `--mode app` | Chrome, as an Isolated Web App | The visitor's own device, via Direct Sockets |
| Maintainer CLI | `engine/examples/probe.rs` | A laptop, the lab | The machine it runs on |

Web pages cannot open raw TCP connections, which is why there are two ways to run a check. The website
asks our server. The private app is an [Isolated Web App](https://github.com/WICG/isolated-web-apps), a
signed, installed app that Chrome allows to use [Direct Sockets](https://wicg.github.io/direct-sockets/),
so nothing reaches us.

## 3. Repository layout

```
engine/                  Rust engine (crate pqc-engine)
  src/tls.rs             TLS probes: ClientHello, handshake to a verified Finished, TLS 1.2 probe
  src/ssh.rs             SSH probe: identification, KEXINIT, ML-KEM exchange, client outcomes
  src/cert.rs            Minimal X.509 reader: key and signature algorithm per certificate
  src/classify.rs        Verdict rules: a pure function of the observation
  src/findings.rs        What to fix: stable finding identifiers and severities
  src/registry.rs        Loads registry/registry.v2.json (embedded at build time)
  src/reader.rs          Bounds-checked byte reader used by every parser
  src/lib.rs             Public modules and the wasm-bindgen API
  registry/registry.v2.json   Algorithm registry, the single source of truth
  examples/probe.rs      Native CLI (make probe, the lab, the benchmark)
server/                  Check server (crate checkmypqc-server)
  src/main.rs            HTTP routes, rate limit, concurrency, security headers
  src/guard.rs           Host validation and SSRF protection
  src/check.rs           Runs the probes over TCP and builds the observation
src/                     React front end, shared by the website and the app
  core/                  Engine loader, adapters (live, remote), types, asset parsing, export, share
  features/              Pages: check, fix (findings and per-stack guides), watchlist, asset, registry,
                         data, content (Learn), contact, share
  store/db.ts            IndexedDB storage with a session-only fallback
  i18n/locales/          en, fr, de, es, it, nl
  lib/                   Router, analytics (website only), Trusted Types policy
iwa/public/              Private app's manifest (.well-known/manifest.webmanifest) and icons
public/                  Website's static files
scripts/                 llms.txt generator, locale checker, icon maker
tests/                   TypeScript unit tests (vitest)
bench/                   The lab, the KEMtrail benchmark and its results
test-servers/            Small local TLS and SSH targets on 127.0.0.1
deploy/vm/               Production: Caddyfile, compose file, cloud-init
docs/                    This document and the others listed above
Dockerfile               Production image: website + check server
Makefile                 Every action: run `make` for the list
vite.config.ts           Both front-end builds, CSP, llms.txt, signed bundle
publisher.config.ts      Publisher name, links, contact form, analytics settings
```

## 4. The engine

### 4.1 Sans-IO

The engine never opens a socket, reads a clock or sleeps. Each probe is a state machine with the same
four operations, and the host drives it:

```
host                                   engine probe
 │  hello = probe.client_hello()  ◀───  first bytes to send
 │  send(hello)
 │  loop:
 │    data = recv()
 │    step = probe.feed(data)     ───▶  NeedMore | Done(outcome)
 │    out = probe.outgoing()      ◀───  more bytes to send (SSH ML-KEM exchange), often empty
 │    send(out)
 │  on close:   probe.eof()       ◀───  outcome from what was read so far
 │  on silence: probe.has_result()? eof() : error "silent"
```

Because of this split, one implementation serves three hosts (tokio on the server, Direct Sockets in the
app, blocking sockets in the CLI), and the parsers can be tested with byte strings and no network.
Timeouts, parallelism and connection errors belong to the host (section 5).

Safety measures:

- `#![forbid(unsafe_code)]`.
- Every parse goes through `reader.rs`, which fails cleanly on truncated input.
- A server may send at most 256 KB per probe (`MAX_INBOUND`), and records are capped at the TLS maximum.
- Cryptography comes from [RustCrypto](https://github.com/RustCrypto): `ml-kem`, `x25519-dalek`,
  `p256`/`p384`, `hkdf`, `hmac`, `sha2`, `aes-gcm`, `chacha20poly1305`.

### 4.2 TLS probes (`tls.rs`)

A TLS check runs nine probes, one TCP connection each, all in parallel. The list comes from
`tls::probe_plan()`, which is built from the registry. Adding a probeable group to the registry adds a probe.

| Probe id | What it offers | What it answers |
|---|---|---|
| `modern` | Like a current browser: key shares for X25519MLKEM768 and X25519, with P-256 and P-384 also listed | Which group a visitor's browser actually gets (`browser_group`) |
| `X25519MLKEM768`, `SecP256r1MLKEM768`, `SecP384r1MLKEM1024` | That hybrid group alone, with a key share | Does the server complete this exchange? |
| `MLKEM768`, `MLKEM1024` | That pure ML-KEM group alone | Same, for pure post-quantum |
| `X25519Kyber768Draft00` | Listed without a key share | Does the server still know the pre-standard draft? (HelloRetryRequest only) |
| `x25519` | Classical baseline | Does a classical handshake work at all? |
| `tls12` | A TLS 1.2-only ClientHello (ECDHE and static-RSA suites) | Can a client without TLS 1.3, and so without PQ key exchange, still connect? (`tls12_accepted`) |

For each group probe with a key share, the engine goes as far as it must to *prove* the key exchange
happened, and no further:

1. Send a TLS 1.3 ClientHello offering that one group, with a fresh key share.
2. Read the ServerHello. A HelloRetryRequest that picks our group is `retry`: the server can do it,
   but we have not seen it done. An alert or another group is `rejected`. A TLS 1.2 ServerHello is `not_tls13`.
3. Compute the shared secret (ML-KEM decapsulation plus the ECDH part for hybrids) and derive the
   TLS 1.3 handshake keys (HKDF, RFC 8446 §7).
4. Decrypt the server's encrypted handshake records: EncryptedExtensions, Certificate,
   CertificateVerify and **Finished**.
5. Verify the server's Finished MAC. It can only be right if the server derived the same secret, that
   is, if it really performed the exchange. Only then is the result `completed`.
6. Stop. No client Finished and no application data are sent.

The certificate is read (`cert.rs`: key type and size or curve, signature algorithm, and whether it is
ML-DSA by its RFC 9881 identifiers), but it is **not validated**. Key exchange and authentication are
different questions, and the result reports the second without judging it.

Each outcome (`TlsOutcome`) records the group, the result, the server's selected group, the cipher
suite, the signature scheme, the certificate chain and any alert.

### 4.3 SSH probe (`ssh.rs`)

One connection:

1. Exchange identification strings (`SSH-2.0-…`). The server's banner gives an OpenSSH version hint
   (`openssh_version`).
2. Send our KEXINIT and read the server's: its key exchange and host key algorithm lists. This is
   enough for `advertised`. `negotiated_kex` applies the RFC 4253 §7.1 rule (the client's first
   algorithm that the server also lists).
3. If `mlkem768x25519-sha256` is negotiated, send `SSH_MSG_KEX_HYBRID_INIT` (RFC 10042): an ML-KEM-768
   encapsulation key (1184 bytes) followed by an X25519 public key (32 bytes). Check that the reply
   carries a 1088-byte ciphertext and a valid X25519 key. The result is then `exchanged`.
4. Disconnect. The exchange is never completed and no login is ever attempted.

`client_outcomes` applies the same negotiation rule to the default client lists of OpenSSH 10.0, 9.9
and 9.0 (from `myproposal.h` at those release tags) and to a classical-only client. This shows, for
example, that a server offering only sntrup761 is post-quantum for OpenSSH 9.x clients too.

If the server goes quiet after its KEXINIT, `has_result()` is true and the host keeps the `advertised`
result rather than reporting an error.

### 4.4 The registry (`registry/registry.v2.json`)

Every known TLS group and SSH key exchange is listed with:

- its code;
- its type: `hybrid`, `pq`, `classical` or `signal` (signal covers markers such as `ext-info-c`);
- its maturity: `current`, `draft` or `deprecated`;
- how it can be probed: `full` handshake, `retry` capability only, or `none`;
- what it contributes to a verdict: `pqc`, `experimental`, `classical` or `ignore`;
- a primary source URL (IANA, an RFC, an IETF draft).

The engine embeds the file at compile time, and the UI shows the same file on the Algorithms page and in
the llms.txt pages. Its `version` is stamped on every observation. Identifiers the registry does not know
are reported as `unrecognised`, never guessed. If one looks post-quantum (`mlkem`, `sntrup`, …) the SSH
verdict becomes `unknown` rather than `classical`.

### 4.5 The classifier (`classify.rs`)

`classify(observation) -> Classification` is a pure, deterministic function of the probe results and
the registry. It has no I/O and no randomness, so an old observation can be classified again at any
time, and the website, the app and the CLI cannot disagree.

TLS, in order of precedence:

| Evidence | Verdict | Reason |
|---|---|---|
| A PQ group `completed`, and the browser-like probe got a classical group | PQC supported | `pq_not_preferred` |
| A PQ group `completed`, and the browser-like probe was refused | PQC used | `browser_refused` |
| A PQ group `completed` (the browser-like probe got PQ) | PQC used | `pq_exchange_completed` |
| A PQ group only answered with a HelloRetryRequest | PQC supported | `pq_group_accepted` |
| Only a draft group answered, every PQ group refused | Experimental | `draft_only` |
| Every PQ group refused, a classical group completed | Classical | `classical_only` |
| Only TLS 1.2 or older, every PQ group refused | Classical | `tls13_unavailable` |
| Anything else (timeouts, silence, malformed data) | Could not check | the error code, or `incomplete_evidence` |

`browser_group` and `tls12_accepted` are attached to every TLS classification. They inform the result
card but do not change the verdict.

SSH:

| Evidence | Verdict | Reason |
|---|---|---|
| A PQ key exchange listed, and the ML-KEM exchange was answered | PQC supported (evidence: capability) | `pq_kex_answered` |
| A PQ key exchange listed | PQC supported (evidence: advertised) | `pq_kex_advertised` |
| An unknown name that looks post-quantum | Could not check | `unrecognised_algorithm` |
| Only draft PQ names | Experimental | `draft_only` |
| Only classical names | Classical | `classical_only` |

SSH is never "PQC used", because the probe does not complete a key exchange.

The `reason` is a stable machine code. The UI translates it into a sentence (`reason.*` keys in the
locale files).

### 4.6 Findings (`findings.rs`)

The classifier also attaches **findings**: what to fix, each with a stable identifier and a severity
(`high`: clients do not get post-quantum key exchange, or a browser has announced it will refuse the
certificate chain; `medium`: some ordinary clients are refused, or such a refusal is likely; `low`:
hardening for the transition; `info`). They are derived from the classification and from the
certificate chain of the browser-like probe (`certificate_chain`, else any probe that has one), so they
are recomputed with it. Every host passes each probe's `certificate_chain` to `classify`.

The certificate findings follow Chrome's announcement that it intends to stop trusting CA keys using
ECDSA P-256 on 15 March 2027 ([blog.google, 3 December 2026](https://blog.google/security/keeping-https-connections-safe-in-chrome/)).
A certificate after the first one in the chain is a CA. The root is usually not sent: when the last
certificate sent is not self-signed and is signed with ECDSA-SHA256, its issuer almost always has a
P-256 key, which is reported as likely, not certain.

| Identifier | Severity | When |
|---|---|---|
| `CMP-TLS-KX-CLASSICAL` | high | `classical_only` |
| `CMP-TLS-NO-TLS13` | high | `tls13_unavailable` |
| `CMP-TLS-KX-DRAFT-ONLY` | high | verdict experimental |
| `CMP-TLS-KX-NOT-PREFERRED` | high | `pq_not_preferred` |
| `CMP-TLS-KX-BROWSER-REFUSED` | medium | `browser_refused` |
| `CMP-TLS-KX-DRAFT-ENABLED` | low | PQ verdict, and a draft group still answered |
| `CMP-TLS-TLS12-ACCEPTED` | low | `tls12_accepted`, unless TLS 1.3 is missing altogether |
| `CMP-TLS-KX-NOT-COMPLETED` | info | `pq_group_accepted` (HelloRetryRequest only) |
| `CMP-SSH-KX-CLASSICAL` | high | verdict classical |
| `CMP-SSH-KX-DRAFT-ONLY` | high | verdict experimental |
| `CMP-SSH-KX-NO-MLKEM` | low | post-quantum through sntrup761 only |
| `CMP-SSH-KX-UNRECOGNISED` | info | `unrecognised_algorithm` |
| `CMP-TLS-CERT-CA-P256` | high | a CA certificate in the chain (any after the first, a sent root included) has a P-256 key |
| `CMP-TLS-CERT-CA-P256-LIKELY` | medium | otherwise, the last certificate sent is not a root and is signed with ECDSA-SHA256 |
| `CMP-TLS-CERT-LEAF-P256` | high | the server's own key is P-256 (US government statement of 30 Dec 2026: migrate on an accelerated timeline; raised from low in engine 0.6) |
| `CMP-TLS-CERT-LEAF-ED25519` | high | the server's own key is Ed25519 (same statement) |
| `CMP-TLS-CERT-LEAF-RSA-UNDER-3072` | low | the server's own key is RSA under 3072 bits (ANSSI, CNSA 1.0; NIST accepts 2048 until 2028) |
| `CMP-SSH-HOSTKEY-DSA` | high | the server offers an `ssh-dss` host key (DSA: "mitigate immediately" in the US statement; NIST disallows DSA signing) |
| `CMP-SSH-KX-WEAK-DH` | high | the server offers `diffie-hellman-group1-sha1` (1024-bit group; NIST disallows finite-field groups under 2048 bits) |
| `CMP-SSH-HOSTKEY-EC` | high | the server offers an `ssh-ed25519` or `ecdsa-sha2-nistp256` host key (certificate and `sk-` variants included); without the list, the key it signed with |

The classification also carries `cnsa2_accepted` and `cnsa2_group` (engine 0.6): whether the single-group probes for SecP384r1MLKEM1024 or MLKEM1024 completed (or got a HelloRetryRequest), `false` only when every such probe got a definite refusal. It is shown on the result card, not as a finding, because almost no public site offers it. For SSH, `ssh_pq_host_keys` (engine 0.7) lists the offered host key types with ML-DSA or SLH-DSA in their name, such as `ssh-mldsa44-ed25519`; a hybrid of that kind does not count as an Ed25519 key.

Findings can carry shared sources (`also` in `src/features/fix/findings.ts`: NIST's transition timelines, ANSSI's opinion) shown after their own source, with a link to `/learn/timeline/`; the MCP catalog and `explain_finding` repeat them.

Identifiers are a public interface (result cards, exports, share links, CI): never rename or reuse one.
The front end maps each identifier to its texts (`finding.<ID>` in the locales) and to the configuration
that fixes it (`src/features/fix/findings.ts`). Per-stack configurations live in
`src/features/fix/guides.ts`, each with its vendor source and the date it was checked. The result card
shows them (`FixPanel`), and so do the Learn page "Fix guides" and `/llms/fix.md`. Observations made
before engine 0.4 have no `findings` field, and the card asks the user to check again. Findings whose
claim rests on one announcement carry a `source` link in `findings.ts`, shown under the finding.
Learn → References (`src/features/content/references.ts`, `/llms/references.md`) lists the primary
sources behind the site.

### 4.7 Versions and profiles

Every observation carries three versions, so results stay interpretable after the code changes:

- `engineVersion`: the crate version (`ENGINE_VERSION`).
- `registryVersion`: the registry's version.
- `probeProfile`: what was sent. Currently `tls-v3-browser-groups-tls12` and `ssh-v2-kexinit-mlkem`.
  Older profiles are documented in `evidence-schema-v1.md`.

Change the profile name whenever the bytes a probe sends change in a way that could change a verdict.

### 4.8 WebAssembly build

`make engine` runs `wasm-pack build --target web` into `src/engine-pkg/`, which is git-ignored.
`lib.rs` exposes `engineVersion`, `registryJson`, `tlsProbePlan`, `classify`, and the `TlsProbe` and
`SshProbe` classes. Results cross the boundary as JSON strings.

The front end loads the module through `src/core/engine.ts`. It fetches the `.wasm` bytes and
instantiates them from a buffer, because streaming instantiation can fail on `isolated-app://`
responses. If `src/engine-pkg` does not exist, Vite resolves `@engine` to `engine-stub.ts`, which
reports the engine as unavailable. That is how the website build never ships the engine.

## 5. Hosts: running the probes

The three hosts implement the same rules. Keep them in step when changing one:

- `server/src/check.rs` (tokio);
- `src/core/adapters/live.ts` (Direct Sockets);
- `engine/examples/probe.rs` (blocking sockets).

The rules are:

- **One TCP connection per probe, all TLS probes in parallel.**
- **Timeout:** each connection has 10 s overall (`ATTEMPT_TIMEOUT`), connection included.
- **Grace after the first answer:** as soon as any probe of a check receives bytes, the others get 3
  more seconds (`GRACE_AFTER_ANSWER`). Some servers never answer an offer they do not support. Without
  this, each such probe would hold the check for the full 10 s.
- **Silent versus unreachable:** a probe that connected but never got an answer is `silent`, and a
  failed connection is `refused`, `timeout` or `unreachable`. An SSH probe that read the KEXINIT keeps
  its result instead (`partial()`).
- **Evidence excerpt:** up to 1 KB of server bytes per probe, 16 KB per observation, in hex.
- **Error when nothing worked:** if every probe failed, the observation's `error` is the last
  connection error, and the verdict is unknown.

The host assembles the observation (probe outcomes, the probe results passed to `classify`, the
versions, the endpoint actually connected to) and asks the engine to classify it.

## 6. The check server (`server/`)

One binary serves the built website (`dist/site`) and one endpoint:

```
POST /api/check   {"protocol": "tls"|"ssh", "host": "...", "port": 443}
  → an observation (same shape as the app's), or {"error": "<code>"} with 400 / 429 / 503
GET  /healthz     → ok
```

A request goes through these steps in order:

1. **Rate limit.** 30 checks per client IP per 10 minutes, counted in memory only. Behind a proxy, the
   client IP is the rightmost *public* address in `CLIENT_IP_HEADER`, because the leftmost entries
   are client-controlled.
2. **Validation.** The protocol must be `tls` or `ssh`. The host must be an ASCII (punycode) hostname
   or an IP literal. The port must be in `ALLOWED_PORTS` (default 443, 4443, 8443, 9443, 22, 2022, 2222).
   The body is limited to 1 KB.
3. **Concurrency.** At most 32 checks at once (`MAX_CONCURRENT`); beyond that the answer is `busy`.
4. **SSRF guard (`guard.rs`).** The name is resolved once. If *any* address is non-public (private,
   loopback, link-local including the cloud metadata address 169.254.169.254, CGNAT, multicast,
   documentation, benchmarking, reserved, NAT64 and 6to4, and IPv4-mapped forms of those), the request is
   refused with `not_public`. The probes then connect to that exact address, so a second DNS
   answer cannot swap in an internal one (DNS rebinding).
5. **Check.** `check::run`, as in section 5. A DNS failure is a normal result (`unknown`, reason `dns`),
   not an HTTP error.

What the server does not do:

- It writes no access log and no target log.
- It stores nothing.
- It logs its listening port at start-up and, for each MCP tool call, one line: tool, outcome (verdict
  or error code), a reason category (such as `no_dot` for an invalid host: never the host itself), the
  assistant and client name and version as the client declares them, protocol version, User-Agent and
  duration. Never the target, its address, the share link or the client IP. Docker rotates these logs
  (3 × 10 MB). `make vm-logs` follows them.

Responses carry `Cache-Control: no-store`. Every page gets a strict CSP (the one the website build wrote
to `csp.txt`, unless `SITE_CSP` overrides it), HSTS, `nosniff` and `no-referrer`.

### 6.1 MCP server (`mcp.rs`)

`POST /mcp` is a remote MCP server (Streamable HTTP), built with the official Rust SDK `rmcp`.
- **Mode:** stateless, with JSON responses. It serves MCP spec 2026-07-28 (`server/discover`, no sessions)
  and the older `initialize` flow. GET and DELETE return 405.
- **Host and Origin:** `Host` must be in `MCP_ALLOWED_HOSTS`. A browser `Origin` must be in
  `MCP_ALLOWED_ORIGINS`, or the answer is 403.
- **Body:** at most 64 KB.

| Tool | Does | Data |
|---|---|---|
| `check_pqc(target, port?)` | The same check as `/api/check`, through `run_check` (same validation, guard, concurrency) | live handshake |
| `get_fix_guide(stack, finding_id?)` | Configuration for one of the 26 stacks, in transition and/or require mode | `mcp/catalog.json` |
| `explain_finding(finding_id)` | A finding's text, severity and source | `mcp/catalog.json` |

**How it works**
- **Annotations:** all tools are `readOnlyHint: true`; only `check_pqc` is `openWorldHint`.
- **Target parsing:** `parse_target` follows the site's input rules (`src/core/asset.ts`).
- **What `check_pqc` returns:** a text summary for the model and `structuredContent` (verdict, reason,
  findings, chain, versions).
- **Share link:** in the website's own format (`share_link`: deflate-raw, then base64url, of
  `{v:1,a,o}`). `tests/share-rust.test.ts` decodes a Rust-made link with the site's decoder.
- **The catalog:** `mcp/catalog.json` is written by the website build (`scripts/catalog.ts`) from the
  locale files, `findings.ts`, `guides.ts` and `references.ts`, and loaded from `SITE_DIR` at start-up. If
  it is missing, `/mcp` is off.

**Rate limits**, separate from `/api/check`:
- a global budget (`MCP_GLOBAL_LIMIT`, default 2,000 per 10 minutes);
- per client IP (`MCP_RATE_LIMIT`, 30);
- Anthropic's published outbound ranges (`160.79.104.0/21`, `153.61.208.0/20`) share one larger bucket
  (`MCP_PROVIDER_LIMIT`, 600), since every claude.ai user arrives from them.

**Matomo (`matomo.rs`)** is off unless `MATOMO_URL` and `MATOMO_SITE_ID` are set. Hits go out as
fire-and-forget GETs from a bounded queue, using reqwest with rustls and aws-lc-rs (X25519MLKEM768), and
never carry `token_auth`, so Matomo records the server's address, not the user's.
- **MCP calls:** an event with category `MCP`, action = tool, name = an allowlisted assistant name taken
  from `clientInfo` or the User-Agent.
- **Check results:** a second event with category `MCP result`, action = verdict, name = finding IDs.
- **AI assistants fetching a page:** Matomo's AI chatbot tracking (`recMode=1`, Matomo 5.7+), sent only
  when the User-Agent names a known AI agent (`AI_AGENTS`).
- **Never sent:** targets, ports, share links or client IPs. A unit test checks this.

`/.well-known/mcp-registry-auth` serves `MCP_REGISTRY_AUTH`, the public key line that proves domain
ownership to the official MCP Registry (`deploy/registry/server.json`). The private key stays in `.keys/`.

## 7. The front end (`src/`)

### 7.1 Two builds, one codebase

`vite.config.ts` builds the same React code twice. `__TARGET__` is `"site"` or `"app"` at compile time.

| | Website (`--mode site`) | Private app (`--mode app`) |
|---|---|---|
| Checks through | `remoteAdapter`: `POST /api/check` | `liveAdapter`: Direct Sockets plus the WASM engine |
| Engine shipped | No (stub) | Yes |
| Static files | `public/` | `iwa/public/` (manifest, icons) |
| Analytics | Matomo, cookieless, if configured | Never |
| CSP | `<meta>` plus the server header, from `siteCsp()` | Headers inside the signed bundle (`IWA_HEADERS`), Trusted Types enforced |
| Extras | `llms.txt` pages | Signed web bundle `pqc-check.swbn` |

`core/adapters/index.ts` picks the adapter once. The website always uses the remote adapter. The app
uses Direct Sockets, or shows why it cannot (no Direct Sockets, or the engine failed to load). It
**never falls back to our server**.

Both adapters implement `CheckAdapter.check(asset, {signal, onProgress}) → Observation`. The UI never
sees sockets or bytes.

### 7.2 State and storage

- **Assets** (`core/asset.ts`): user input is parsed into `{protocol, host, port, sni}`. Input with
  credentials is refused, paths and query strings are dropped (and the user is told), IDNs are converted
  to punycode, and IPv6 brackets are removed. Assets get an
  opaque random `id`, which is never derived from the hostname, so hostnames do not appear in URLs.
- **Storage** (`store/db.ts`): IndexedDB in the browser, with at most 100 assets and 20 observations
  each. If IndexedDB is unavailable (private windows, blocked storage), a session-only store is used
  instead, and its data is lost when the tab closes.
  Nothing is synced.
- **Export and import** (`core/export.ts`): a JSON file (`pqc-check/export`, version 1). Import
  validates every field, rejects unknown schemas and oversized files, and never executes content.
- **Share links** (`core/share.ts`): one observation is compressed (`deflate-raw`) and put in the URL
  fragment (`#/r?d=…`, at most 16 KB). The recipient's browser rebuilds the result from it. The raw evidence
  excerpt is left out, and the same validation as import applies.

### 7.3 UI

- Routing (`lib/router.ts`): real paths on the website, `#` routes in the private app. Whatever could
  name a checked service stays in the fragment on both (`#/r?d=…` shared results, `#/?target=…` pre-filled
  checks), so it never reaches the server. Old `#/learn/…` links are rewritten to their path.
- Components are [shadcn/ui](https://ui.shadcn.com) (Radix) with Tailwind.
- `features/check/ResultCard.tsx` turns an observation into the result card: verdict, reason sentence,
  browser group, TLS 1.2 note, per-probe rows, certificate chain, the SSH client table and OpenSSH hints.
- All text is in `i18n/locales/<lang>.json`. `make i18n-check` fails if a locale misses a key or
  breaks a `{placeholder}`.

### 7.4 Website extras

- **Monthly PQC index** (`scripts/index/`, `scripts/index-pages.ts`). `run.mjs` scans the Tranco top N with the
  native probe, `aggregate.mjs` reduces each site to a compact record and the month to counts, and
  `.github/workflows/pqc-index.yml` opens a pull request with `data/index/YYYY-MM.json` (totals plus the top 100
  sites). The site bundles those files (`src/features/pqc-index/data.ts`) and prerenders `/index/` (latest and
  history) and `/index/YYYY-MM/` with a `Dataset` JSON-LD block; `scripts/index-pages.ts` writes the JSON and
  CSV downloads and `/llms/pqc-index.md`. With no data files there are no index pages.
  Method: [index-methodology.md](index-methodology.md).

- **One site, prerendered (`src/entry-server.tsx`, `scripts/prerender.ts`).** The website uses real paths
  (`/learn/why-pqc/`, `/fr/fix/nginx/`); the private app keeps `#` routes. After the client build, the
  website build compiles `src/entry-server.tsx` for Node and renders every public page in every language
  with the React app itself, into `dist/site/<path>/index.html`. Each file gets its own `<head>`
  (title, description, canonical, `hreflang`, Open Graph, markdown alternate, JSON-LD). In the browser,
  `main.tsx` hydrates a prerendered page in place; other routes (watchlist, saved services, shared results)
  render from scratch. The page list and its metadata are in `src/features/seo/pages.ts`, used by both the
  app (breadcrumbs, related links, "updated" date: `PageFrame.tsx`) and the build (head, sitemap). Pages:
  - Learn topics, About, Privacy, Algorithms, Contact, Get updates, Install;
  - `/fix/` and `/fix/<stack>/` (HowTo);
  - `/findings/` and `/findings/<ID>/`;
  - `/glossary/` and `/glossary/<term>/` (DefinedTerm; terms and sources in `src/features/content/glossary.ts`);
  - `/faq/` (FAQPage);
  - `/index/` and `/index/YYYY-MM/` (Dataset).

  English is at the root, other languages under `/<lang>/`, linked by `hreflang`. On the bare home page,
  a visitor whose saved or browser language is another one is sent to that language's home. The server
  answers browser-only routes (`/watchlist/`, `/data/`, `/asset/…`) with the app shell and status 200, and
  unknown paths with the shell and a real 404. The same build step writes `sitemap.xml` and `robots.txt`.
- **Get updates and advisory.** `/updates` loads a HubSpot form (`publisher.updates.hubspotFormId`, currently the same form as Contact)
  when the page opens. `AdvisoryCta` ("Get advisory", "Get updates") ends content pages and result cards;
  clicks are Matomo events (category `CTA`). In the private app it links to the website.

- **llms.txt** (`scripts/llms.ts`): at build time, plain-text and Markdown versions of the Learn pages,
  the registry and the result meanings are generated from the same sources the pages use. They are
  kept as clean text for language models, next to the prerendered pages.
- **Analytics** (`lib/analytics.ts`, website only): Matomo without cookies, respecting Do Not Track.
  Only a coarse section name (such as `/learn`) is reported. Fragments, query strings, hostnames and
  results are never sent.
- **Contact** (`publisher.config.ts`): either a link to a hosted form, or a HubSpot embed loaded when the
  Contact or Get updates page opens (no other page loads HubSpot). The HubSpot form includes Google reCAPTCHA, which the privacy page names. The CSP gains the HubSpot domains only in
  embed mode.

## 8. The private app (Isolated Web App)

- **Manifest**: `iwa/public/.well-known/manifest.webmanifest` declares `isolated_web_app`, grants
  `direct-sockets` and `cross-origin-isolated` to itself, and points to an update manifest on GitHub Pages
  (`https://lhausermann.github.io/checkmypqc/iwa/update.json`), so update checks never reach our server.
- **Policy**: `IWA_HEADERS` in `vite.config.ts` applies a self-only CSP, `wasm-unsafe-eval` for the
  engine, Trusted Types, COOP/COEP/CORP. Because Radix sets `innerHTML` with static CSS,
  `lib/trusted-types.ts` installs a default policy that allows strings without `<` and rejects markup.
- **Bundle**: `make bundle KEY=…` builds the app and packs `dist/app/` into a signed web bundle
  (`pqc-check.swbn`) with an Ed25519 key. The app's origin (`isolated-app://<id>`) is derived from that
  key. Packing happens in Vite's `writeBundle` hook, from the files as written to disk.
  - Packing earlier captured chunks with unreplaced `__VITE_PRELOAD__` placeholders. The `bundle` target
    fails if any remain.
- **Keys**: the development key is `.keys/iwa-dev.pem`, created by `make setup` and git-ignored. Release
  keys are never in the repository.

## 9. Production

```
Internet ──443/tcp+udp──▶ Caddy 2.10 (TLS: X25519MLKEM768 by default, HTTP/3) ──▶ app:8080 (check server)
```

- One Scaleway DEV1-S VM (Ubuntu 24.04), set up by `deploy/vm/cloud-init.yaml` (Docker, unattended
  security updates). The firewall allows only 22, 80 and 443.
- `deploy/vm/compose.yaml`: the app container is read-only, with no capabilities and
  `no-new-privileges`. Caddy has only `NET_BIND_SERVICE`. Neither writes access logs.
- `Dockerfile`: the website is built with Node, the server is cross-compiled for the target
  architecture (no emulation needed on ARM laptops), and both are shipped on `distroless/cc` as non-root.
- `make deploy-vm VERSION=x.y.z` builds the amd64 image, copies it over SSH (`docker save | ssh docker
  load`, so the VM has no registry credentials), uploads the compose file and Caddyfile, and restarts.
  Host names and IDs live in `.env`, which is git-ignored (see `.env.example`).
- Private app releases are GitHub pre-releases tagged `v<version>` carrying `pqc-check.swbn` and its
  SHA-256. Publishing one runs `.github/workflows/iwa-updates.yml`, which copies every release's bundle to
  GitHub Pages (`iwa/<version>/pqc-check.swbn`) and rewrites `iwa/update.json`. The tag without its `v`
  must equal `version` in the app's manifest, or Chrome rejects the update.

## 10. Testing

| What | Command | Covers |
|---|---|---|
| Engine unit tests | `make test-engine` | Hello encoding, handshake parsing, Finished verification, certificate parsing (including hostile input), SSH parsing and exchange, every classifier rule |
| Server tests | `make test-server` | SSRF guard ranges, host and port validation |
| Front-end tests | `make test-web` | Asset parsing, export and import validation, share links, storage, analytics privacy, llms format |
| Lint | `make lint` | `cargo fmt`, `clippy -D warnings`, locale completeness |
| Lab | `make lab-check` | The real engine against 16 servers with known answers ([bench/README.md](../bench/README.md)) |
| Benchmark | `make bench` | Side by side with KEMtrail, plus an OpenSSH client as an independent SSH oracle |
| CI | `.github/workflows/ci.yml` | `make engine` then `make ci` (lint, typecheck, tests, both builds) on every push |

The lab is not in CI yet, because it needs Docker and takes minutes. Run it locally for any engine change.

## 11. Common changes

**Recognise a new TLS group or SSH key exchange.** Add it to `registry.v2.json` with its code, type,
maturity, `probe` and a primary source. If `probe` is `full`, the TLS probe must know how to compute its
key share and shared secret (`tls.rs`, key share functions). Add a classifier test, a lab server that
offers it if OpenSSL or OpenSSH can, and run `make lab-check`.

**Add a finding or a stack guide.** A finding: add it to `CATALOG` in `findings.rs` with a test, to
`FINDINGS` in `src/features/fix/findings.ts`, and its texts to every locale. A stack: add an entry to
`GUIDES` in `src/features/fix/guides.ts` from the vendor's own documentation, with the URL and the date you
checked it, and its notes to every locale.

**Change a verdict rule.** Edit `classify.rs`, update or add the test for the rule, and update the tables
in section 4.5 and in the Learn text if visitors would see the difference. Old observations are
classified again with the new rule, so make sure the change is right for older profiles too.

**Send different bytes in a probe.** Change the probe, bump `probeProfile` in all three hosts, document
the new profile in `evidence-schema-v1.md`, and run `make lab-check`.

**Add a field to observations.** Add it to the Rust outcome, to `src/core/types.ts`, to the import and
share validation in `src/core/export.ts` (with a test that malformed values are rejected), and to the
schema document.

**Add a language.** Copy `src/i18n/locales/en.json`, translate the values (never the algorithm
identifiers or `{placeholders}`), add its code to `SUPPORTED` in `src/i18n/index.tsx`, and run `make i18n-check`.

## 12. Known limits

- TLS: the certificate is read but not validated. Authentication is out of scope; key exchange is the question.
- TLS: QUIC (HTTP/3) is not probed separately; servers normally share one TLS configuration across TCP and QUIC.
- SSH: the ML-KEM exchange is started, not completed, so SSH results are "supported", never "used".
  sntrup761 exchanges are not attempted.
- STARTTLS (mail, databases) is not supported.
- The online checker only reaches public addresses and a fixed list of ports. Internal services need the
  private app or the CLI.
- `make fuzz` expects a `cargo-fuzz` harness in `engine/fuzz/`, which is not in the repository yet. The
  hostile-input unit tests cover the certificate parser, but the TLS and SSH parsers have no fuzzing.
