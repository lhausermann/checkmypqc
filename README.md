# PQC Check

Check whether a website or SSH server supports **post-quantum cryptography**, from your own device.
PQC Check explains the result in plain language and keeps a private watchlist in your browser.
There is no account and no server, and nothing is sent to us.

- **Local**: checks run on your device. Your list and results stay in this browser.
- **Honest**: "PQC used" means a hybrid handshake completed and the server's Finished message verified. "Supported" and "advertised" are labelled as such. Errors are never shown as passes.
- **Open**: the engine is written in Rust with [RustCrypto](https://github.com/RustCrypto), runs as WebAssembly, and has an algorithm registry anyone can review.

## How it works

Ordinary web pages cannot open raw TCP connections. PQC Check therefore ships as two builds from one codebase:

| Build | What it is | Live checks |
| --- | --- | --- |
| `app` | Chrome **Isolated Web App** using [Direct Sockets](https://developer.chrome.com/docs/iwa/direct-sockets) and the Rust/WASM engine | Yes |
| `site` | Static public website: explanations, algorithm registry, install page, contact | No, and it never pretends to check |

```
React UI (shadcn/ui, Tailwind)  ──check(asset)──▶  TS adapter (Direct Sockets: I/O, timeouts, cancel)
                                                        │ bytes ⇄ bytes
                                                        ▼
                                                 Rust engine (sans-IO, WASM)
                                                 TLS 1.3 probe · SSH KEXINIT · registry · classifier
```

- **TLS**: one short TLS 1.3 connection per group: X25519MLKEM768, SecP256r1MLKEM768, SecP384r1MLKEM1024, the X25519Kyber768 draft (offer only), and an x25519 baseline. A connection that completes the handshake with a verified server Finished counts as *used*. No application data is sent, and the certificate is recorded but not authenticated.
- **SSH**: the probe reads the server's identification and KEXINIT, then disconnects. It never logs in.
- **Limits**: 10 s per attempt, at most 5 connections per asset, 2 assets at a time, and bounded parsers.

## Quick start

```bash
make doctor   # what's missing
make setup    # npm deps, wasm target, dev signing key
make test     # Rust + TypeScript tests
make dev-site # website at http://localhost:5174
make dev      # app UI at http://localhost:5173 (no live checks in a normal tab)
make dev-iwa  # build engine + app, serve for Chrome's IWA dev-mode proxy
make bundle   # signed dist/app/pqc-check.swbn
make probe P=tls H=example.com   # native CLI probe around the same engine
```

Run `make` to see every target.

> **Rust toolchain:** building the WASM engine needs the `wasm32-unknown-unknown` target, which requires `rustup`. Homebrew's `rust` formula can run `cargo test` but cannot add targets; use `brew install rustup` or https://rustup.rs.

## Configuration

`publisher.config.ts` holds the publisher name, links, and the contact form (`mode: "link"` opens a hosted form; `"embed"` loads HubSpot on the website only, and only after the visitor clicks). Empty fields hide the related UI. Nothing is invented.

## Repository

```
engine/            Rust engine (tls.rs, ssh.rs, classify.rs, registry/registry.v1.json, examples/probe.rs)
src/core/          asset normaliser, adapters (Direct Sockets), export/import, types
src/store/         IndexedDB storage with session-only fallback
src/features/      check, watchlist, asset, registry, data, content, contact, site
src/i18n/locales/  en fr de es it nl
docs/              PRD, IWA gate, evidence schema, sources
test-servers/      Docker targets: hybrid/classical TLS and SSH
```

## Status

- The engine is verified live: TLS hybrid handshakes complete against real servers using SHA-256 and SHA-384 suites, and SSH KEXINIT parsing works.
- The IWA distribution gate (PRD §2) is **open**; see `docs/IWA-GATE.md`.
- The five translations are machine-drafted and need review by native, security-aware speakers before release.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
