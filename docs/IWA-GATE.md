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

1. `make setup && make dev-iwa`
2. Chrome → `chrome://flags/#enable-isolated-web-app-dev-mode` (dev only)
3. `chrome://web-app-internals` → *Install IWA via Dev Mode Proxy* → `http://localhost:5193`
4. For the real gate, `make bundle` and install the `.swbn` via enterprise policy / the platform's supported path, **without** the flag.

If unmanaged desktops cannot install it, report back for a product decision (PRD §2). Do not add a remote scanner.
