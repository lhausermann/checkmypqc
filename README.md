# checkmypqc.com

Check whether a website or SSH server supports **post-quantum cryptography**, from your own device.
checkmypqc.com explains the result in plain language and keeps a private watchlist in your browser.
There is no account, and the private app sends nothing to us.

- **Two modes**: one-click *online check* (our stateless checker runs the probe and forgets it), or the *private app* (the same engine on your device; nothing reaches us).
- **Private by default**: no account; the watchlist and history stay in your browser. The website counts visits with cookieless Matomo (section names only, never targets or results); the private app has no analytics at all.
- **Honest**: "PQC used" means a hybrid handshake completed and the server's Finished message verified. "Supported" and "advertised" are labelled as such. Errors are never shown as passes.
- **Open**: the engine is written in Rust with [RustCrypto](https://github.com/RustCrypto), runs as WebAssembly, and has an algorithm registry anyone can review.

## How it works

Ordinary web pages cannot open raw TCP connections, so the same codebase ships three pieces:

| Piece | What it is | Who connects to the target |
| --- | --- | --- |
| `site` | Public website at checkmypqc.com: check, watchlist, Learn, registry, contact | The checker (via `POST /api/check`) |
| `server/` | Stateless Rust check server; serves `dist/site` and `/api/check` with the native engine | Our server; no logs, no storage |
| `app` | Private Chrome **Isolated Web App** using [Direct Sockets](https://developer.chrome.com/docs/iwa/direct-sockets) and the Rust/WASM engine | The user's own device |

The check server only accepts public addresses (it resolves once, rejects private, loopback, link-local and metadata ranges, then connects to that exact IP). It only allows ports 443, 4443, 8443, 9443, 22, 2022 and 2222, rate-limits per IP in memory, and never logs targets or results.

```
React UI (shadcn/ui, Tailwind)  ──check(asset)──▶  TS adapter (Direct Sockets: I/O, timeouts, cancel)
                                                        │ bytes ⇄ bytes
                                                        ▼
                                                 Rust engine (sans-IO, WASM)
                                                 TLS 1.3 probe · SSH KEXINIT · registry · classifier
```

- **TLS**: nine short connections in parallel: a browser-like probe (what a visitor actually gets), each post-quantum group alone (X25519MLKEM768, SecP256r1MLKEM768, SecP384r1MLKEM1024, MLKEM768, MLKEM1024), the X25519Kyber768 draft (offer only), an x25519 baseline, and a TLS 1.2-only client. A connection that completes the handshake with a verified server Finished counts as *used*. No application data is sent; the certificate chain's algorithms are recorded but not validated.
- **SSH**: the probe reads the server's identification and KEXINIT and, when ML-KEM is negotiated, checks the server's answer to the hybrid exchange (RFC 10042), then disconnects. It never logs in.
- **Limits**: 10 s per connection (3 s once the server has answered another probe), 2 assets at a time, and bounded parsers.

The full design, from the bytes on the wire to the result card, is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Quick start

```bash
make doctor   # what's missing
make setup    # npm deps, wasm target, dev signing key
make test     # Rust + TypeScript tests
make dev-server # check server on :8787 (website calls it through the dev proxy)
make dev-site # website at http://localhost:5174
make dev      # app UI at http://localhost:5173 (no live checks in a normal tab)
make dev-iwa  # build engine + app, serve for Chrome's IWA dev proxy (see Private app below)
make bundle   # signed dist/app/pqc-check.swbn
make docker   # production image: website + check server on :8080
make probe P=tls H=example.com   # native CLI probe around the same engine
make lab-check  # engine against 16 lab servers with known answers (Docker)
```

Run `make` to see every target.

> **Rust toolchain:** building the WASM engine needs the `wasm32-unknown-unknown` target, which requires `rustup`. Homebrew's `rust` formula can run `cargo test` but cannot add targets; use `brew install rustup` or https://rustup.rs.

## Deploying checkmypqc.com

`make docker` builds one small image (distroless, non-root) that serves the website and `/api/check` on `PORT` (default 8080). Run it on any container host and put HTTPS in front.

| Env var | Default | Purpose |
| --- | --- | --- |
| `PORT` | 8080 in the image | Listen port |
| `ALLOWED_PORTS` | 443,4443,8443,9443,22,2022,2222 | Ports the checker may test |
| `RATE_LIMIT` | 30 | Checks per client IP per 10 minutes |
| `MAX_CONCURRENT` | 32 | Checks running at once |
| `CLIENT_IP_HEADER` | unset | Trusted proxy header with the client IP (e.g. `fly-client-ip`, `cf-connecting-ip`) |
| `SITE_CSP` | strict self-only | Override when embedding the HubSpot form |

The host needs outbound TCP to the internet on the allowed ports.

**Production** runs on one Scaleway DEV1-S VM in fr-par-1 (`deploy/vm/`): Caddy terminates TLS and proxies to the check server container. Caddy 2.10+ offers the hybrid post-quantum group `X25519MLKEM768` by default, so checkmypqc.com itself passes its own check ("PQC used"). Scaleway's Serverless Containers front end only offers classical `x25519`, which is why the site no longer runs there. Neither Caddy nor the server writes access logs.

- `deploy/vm/cloud-init.yaml` installs Docker and unattended security updates on first boot (Ubuntu 24.04).
- `deploy/vm/compose.yaml` runs the app (read-only, no capabilities) and Caddy (ports 80, 443 TCP and 443 UDP for HTTP/3).
- The firewall (security group) drops all inbound traffic except 22, 80 and 443.
- The image is copied over SSH (`docker save | ssh … docker load`), so the VM needs no registry credentials.

Deployment identifiers are kept out of the repository: copy `.env.example` to `.env`, fill it in, then release with:

```bash
make deploy-vm VERSION=0.1.3
```

`make vm-ssh` opens a shell on the VM and `make vm-logs` follows its container logs. `make deploy` still targets a Scaleway Serverless Container.

## Private app (preview)

The private app is an Isolated Web App: checks run from your own device with Chrome's Direct Sockets and nothing reaches the checkmypqc.com server. Preview builds are on the [releases page](https://github.com/lhausermann/checkmypqc/releases) as `pqc-check.swbn`. Installing a preview needs Chrome on a computer and developer settings:

1. Open `chrome://flags/#enable-isolated-web-apps` and set it to **Enabled**.
2. Open `chrome://flags/#enable-isolated-web-app-dev-mode` and set it to **Enabled**.
3. Click **Relaunch**.
4. Open `chrome://iwa-dev/` (the Isolated Web App developer tool) and install the downloaded `pqc-check.swbn` as a signed web bundle.
5. Launch **checkmypqc** from `chrome://apps` or your app launcher.

**Updates.** From 0.2.1, the app looks for new versions at [lhausermann.github.io/checkmypqc/iwa/update.json](https://lhausermann.github.io/checkmypqc/iwa/update.json), on GitHub Pages rather than our server. A GitHub workflow (`.github/workflows/iwa-updates.yml`) rebuilds that file whenever a release is published. Chrome checks it every few hours; to check now, open `chrome://web-app-internals/` and use the app's update button. Versions before 0.2.1 pointed at an address that was never published: install 0.2.1 by hand once, as above, and later versions arrive by themselves.

If you installed an earlier preview (v0.1.3 opened a blank window), uninstall it first: in `chrome://apps`, right-click it and choose **Uninstall**. Build your own signed bundle with `make bundle KEY=...`; see `docs/IWA-GATE.md` for how the gate is tested.

## MCP server (AI assistants)

checkmypqc.com runs a public, no-sign-in MCP server at `https://checkmypqc.com/mcp`, so Claude, ChatGPT,
Cursor or VS Code can check a service and fetch the fix for its stack:

```bash
claude mcp add --transport http checkmypqc https://checkmypqc.com/mcp
```

It has three read-only tools: `check_pqc`, `get_fix_guide` and `explain_finding`. Setup for every client
is on the website under Learn → "Use with AI assistants" (`/llms/ai.md`). How it works, its rate limits
and what it sends to Matomo (never the target) are in [ARCHITECTURE §6.1](docs/ARCHITECTURE.md). Locally,
`make dev-server` serves it at `http://127.0.0.1:8787/mcp`.

## Answer pages, sitemap and AI crawlers

The website is one site: the React app, served at real paths and prerendered at build time. Every public
page exists as an HTML file in all six languages (English at the root, others under `/fr/`, `/de/`, `/es/`,
`/it/`, `/nl/`), so people, search engines and AI assistants read the same light pages; in the browser the
app then takes over the page. Pages include:
- the Learn topics, About, Privacy, Contact, Get updates and the private app page;
- `/fix/` and `/fix/<stack>/` for each of the 26 guides;
- `/findings/` and `/findings/<ID>/` for each finding;
- `/glossary/`, `/glossary/<term>/` and `/faq/`;
- `/index/` and `/index/YYYY-MM/` (the monthly PQC index).

Each page answers first and carries its own `<head>`: title, description, canonical URL, `hreflang`
alternates, Open Graph tags, a link to the matching markdown for language models, and structured data
(schema.org JSON-LD: FAQPage, HowTo, DefinedTerm, TechArticle, Dataset, BreadcrumbList). The build also
writes `sitemap.xml` and a `robots.txt` that welcomes AI crawlers. The page list is
`src/features/seo/pages.ts`; `scripts/prerender.ts` writes the files; `tests/prerender.test.ts` checks every
page in every language. The private app keeps `#` routes. Shared results stay in the URL fragment
(`/#/r?d=…`) on the website too, so they never reach the server. After a deploy, `make indexnow` tells Bing
and other IndexNow engines what changed. `docs/aeo.md` lists the 20 questions to track in AI answer
engines each month.

## Monthly PQC index

Once a month a GitHub workflow (`.github/workflows/pqc-index.yml`) checks the top sites of the
[Tranco list](https://tranco-list.eu/) with the native probe and opens a pull request with the results
(`data/index/YYYY-MM.json`). After review, the website publishes them at `/index/`: shares of sites where a
browser gets post-quantum key exchange, TLS 1.2 still accepted, and certificate chains with a P-256 CA before
Chrome's cutoff on 15 March 2027, with downloads. Totals cover every site scanned; only the top 100 are listed.
`make index TOP=50` runs a dry run locally. Method, limits and how to be excluded: [docs/index-methodology.md](docs/index-methodology.md).

## llms.txt

The website publishes plain-text versions of its content for AI assistants and crawlers, because the pages themselves use `#` routes that language models cannot read:

- `/llms.txt`: index in the [llmstxt.org](https://llmstxt.org) format.
- `/llms-full.txt`: everything in one file.
- `/llms/<topic>.md`: one markdown page each for how it works, why PQC, the migration, next steps, scope, what the results mean, the algorithm registry, about and privacy.

They are generated at build time (`scripts/llms.ts`) from the same English text, algorithm registry and migration sources the pages use, so they cannot drift. `tests/llms.test.ts` checks the format. To serve them with the right encoding behind your own proxy, send `charset=utf-8` for these paths (see `deploy/vm/Caddyfile`).

## Testing the engine: the lab

`bench/` holds a Docker lab of TLS and SSH servers whose configuration, and so the correct verdict, is known in advance: hybrid with fallback, hybrid but preferring X25519, post-quantum only, pure ML-KEM, CNSA 2.0 style, classical, TLS 1.2 only, a silent tarpit, and OpenSSH 10 with each key-exchange mix.

```bash
make lab-check                                   # build the probe from your working tree, check all 16 servers, fail on a wrong verdict
make lab-probe P=tls H=tls-prefers-classical     # everything the probe sees on one server
make bench                                       # full comparison with KEMtrail (about 20 min)
make bench-down
```

It only needs Docker and Python 3. See **[bench/README.md](bench/README.md)** for the servers, how to add one, and troubleshooting, and [docs/BENCHMARK-KEMTRAIL.md](docs/BENCHMARK-KEMTRAIL.md) for what the benchmark found.

## Configuration

`publisher.config.ts` holds the publisher name, links, and the contact form (`mode: "link"` opens a hosted form; `"embed"` loads HubSpot on the website only, when the Contact or Get updates page opens). Empty fields hide the related UI. Nothing is invented.

## Repository

```
engine/            Rust engine (tls.rs, ssh.rs, classify.rs, registry/registry.v2.json, examples/probe.rs)
src/core/          asset normaliser, adapters (Direct Sockets), export/import, types
src/store/         IndexedDB storage with session-only fallback
src/features/      check, watchlist, asset, registry, data, content, contact, site
src/i18n/locales/  en fr de es it nl
server/            check server: HTTP API, SSRF guard, probe runner
docs/              architecture, PRD, IWA gate, evidence schema, sources, benchmark
bench/             the lab (servers with known answers) and the KEMtrail benchmark
test-servers/      Docker targets on 127.0.0.1: hybrid/classical TLS and SSH
deploy/vm/         production: Caddy and the check server on one VM
```

## Status

- checkmypqc.com runs website 0.4.0 with engine 0.5.0, the MCP server and the answer pages; the private app is a preview release (0.4.0).
- Every result lists findings with stable identifiers (`CMP-…`) and shows how to fix them on 26 web servers, runtimes, SSH servers and cloud providers (Learn → Fix guides).
- The engine gets all 16 lab servers right; on the 13 benchmarked ones it agrees with KEMtrail and with an OpenSSH 10.6 client ([benchmark](docs/BENCHMARK-KEMTRAIL.md)).
- The private app's IWA distribution gate (PRD §2) is **open**; see `docs/IWA-GATE.md`.
- The five translations are machine-drafted and need review by native, security-aware speakers before release.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
