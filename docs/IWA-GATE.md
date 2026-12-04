# IWA gate (PRD §2)

Live checks ship only when **every** box is ticked for each platform we advertise. A flags-only developer demo does not pass.

| Criterion | ChromeOS (managed) | Chrome desktop (policy) | Chrome desktop (unmanaged) |
| --- | --- | --- | --- |
| Installs from the signed `.swbn` without developer flags | ☐ | ☐ | ☐ |
| `TCPSocket` reaches TLS :443 and SSH :22 | ☐ | ☐ | ☐ |
| WASM engine loads under the IWA CSP + Trusted Types | ☐ | ☐ | ☐ |
| Correct verdicts on `make test-servers` targets (hybrid / classical / unreachable) | ☐ | ☐ | ☐ |
| Correct verdict on 3 public hybrid sites | ☐ | ☐ | ☐ |

## Already verified (native, same engine code)

- `make probe P=tls H=cloudflare.com` → X25519MLKEM768 **completed** (AES-128-GCM / SHA-256).
- `make probe P=tls H=www.bing.com` → X25519MLKEM768 **completed** (AES-256-GCM / SHA-384).
- `make probe P=ssh H=github.com` → `mlkem768x25519-sha256` advertised.

## How to test

Current Chrome needs **two** flags, both set to *Enabled*, then a relaunch:

- `chrome://flags/#enable-isolated-web-apps`
- `chrome://flags/#enable-isolated-web-app-dev-mode`

The Isolated Web App developer tool is at `chrome://iwa-dev/`.

1. `make setup && make dev-iwa`
2. Enable both flags and relaunch Chrome.
3. Open `chrome://iwa-dev/` and install through the dev proxy: `http://localhost:5193`.
4. To test the signed bundle: `make bundle KEY=.keys/iwa-release.pem`, then install `dist/app/pqc-check.swbn` from `chrome://iwa-dev/` (install from a signed web bundle).
5. For the real gate, install the `.swbn` via enterprise policy / the platform's supported path, **without** the flags.

## Findings

- 4 December 2026: v0.1.8 installed in developer mode on Chrome desktop (macOS) by the maintainer, who reported it working. The installed-app rows in the table above still need the formal check (without developer flags, per platform).
- v0.1.3 to v0.1.7 bundles were packed before Vite replaced its `__VITE_PRELOAD__` placeholders, so the installed app could not load its engine. Since v0.1.8 the bundle is packed from the final build files and `make bundle` refuses a bundle that still contains a placeholder.

- The IWA is served with `require-trusted-types-for 'script'`. Radix Select sets a `<style>` through `innerHTML`, which Chrome blocks, so the first preview (v0.1.3) showed a blank window. `src/lib/trusted-types.ts` installs a default policy that accepts only strings without `<` (plain CSS); fixed in v0.1.5.
- Checked in a normal tab served with the same headers (`make dev-iwa`, cross-origin isolated): the UI renders, the language menu opens, the WASM engine loads ("Engine 0.1.0"), storage works, no CSP or Trusted Types violations. This does **not** replace the installed-IWA rows above: Direct Sockets only exist in the installed app.

If unmanaged desktops cannot install it, report back for a product decision (PRD §2). Do not add a remote scanner.
