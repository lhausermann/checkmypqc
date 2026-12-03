# PQC Check — product requirements
V0.1 for UX and engineering • 3 December 2026

### 1. Objective and scope

Help an IT administrator check a website or SSH service, understand its post-quantum cryptography (PQC) support, remember it on this device and recheck it. No account. No asset inventory or test results sent to the publisher. Working name only; final branding is open.

Success target: after any required setup, at least 4 of 5 representative users can check one asset and explain the result without assistance. The input and result must be usable on mobile; live scanning support depends on the validated execution mode.

### 2. Browser feasibility — decision required

Chrome can negotiate PQC, but ordinary website JavaScript cannot inspect arbitrary TLS key-exchange details or open raw TCP connections for SSH. WebAssembly does not remove that network restriction. Direct Sockets provides raw connections inside an installed Isolated Web App (IWA), with restricted distribution and platform support. [1–3]

| Delivery mode | What it enables | Product consequence |
| --- | --- | --- |
| Ordinary static website | Local storage, explanations and analysis of pasted/imported evidence. | Zero install; arbitrary live TLS/SSH checks unavailable. |
| Installed local browser app | Candidate: IWA Direct Sockets with bundled probe code. | Local live checks; installation and supported platforms must be proven. |
| Remote scanner | One-click checks through a scanning server. | Target leaves the browser; outside the current privacy requirement. |

Preserve local execution as the governing requirement. Do not select a remote scanner implicitly. Before committing to the live product, engineering must demonstrate production installation, raw connections and useful TLS/SSH evidence on the intended platforms. A flags-only developer demo does not pass. If this fails, obtain a product decision on installation or local evidence import; do not ship a pretend scanner.

### 3. Minimum scope

One asset at a time; TLS and SSH; local watchlist; manual recheck; result history; export/import; automatic language selection; How it works; About; privacy explanation; configurable publisher footer. Exclude VPNs, cloud discovery, accounts, synchronisation, compliance scores, SSH login and automatic remediation.


## Experience and functional requirements


### 4. Start with one input

Show a large “Website or server” field and “Check” button. Accept paste, Enter and a dropped text link. A bare hostname defaults to TLS on 443. An HTTPS URL selects TLS; ssh://host[:port] selects SSH on 22 by default. Keep the protocol and custom port in a compact optional control. No signup or configuration wizard.

A pasted https://example.com/path?token=… becomes example.com:443 locally. Discard paths, queries and fragments before storage or probing. Reject embedded credentials, unsupported schemes and invalid ports. Support internationalised hostnames and bracketed IPv6. Deduplicate by protocol, normalised host, port and TLS SNI.

Check execution capability before sending traffic. When live scanning is unavailable, state the limitation and show the applicable install or import path. Never use a successful fetch(), loading time, HTTP response or opaque response as evidence of PQC. [1,4]

### 5. Results and saved assets

| Requirement | Behaviour |
| --- | --- |
| Result card | Show asset, plain verdict, next action, timestamp and measurement type. Put algorithm names and evidence under “Technical details”. |
| Save | Use “Remember on this device” after a check. Save only after this explicit choice; persistence preference may be reused. |
| Watchlist | Show asset, protocol, last result, last check, changed status and Recheck. Include edit, remove, export and clear-all. |
| History | Keep at most 20 observations per asset and 100 assets by default. Never replace a good historical result with an unlabeled error. |
| Recheck | Manual per asset and Recheck all. On reopening, offer to refresh results older than 24 hours. No promise of monitoring while closed. |
| Portability | User-initiated JSON export/import with schema version; CSV summary export. No public report URLs or automatic cloud backup. |

### 6. UX rules

Make one conclusion and one next action prominent. Use text and icons as well as colour. Reserve green for the specific positive observation, not an entire server’s security. “Could not check” stays neutral. Allow cancel/retry and retain the original input on failure. Design for keyboard use, visible focus, screen readers and 200% zoom. Aim for WCAG 2.2 AA.


## Engineering and evidence requirements


### 7. Keep the first engine small and honest

Use a static TypeScript UI, bundled locale files, IndexedDB and a local deterministic classifier. Isolate protocol code from UI through an adapter: check(asset, signal) returns an observation. Available adapters must declare their evidence level: imported, advertised support, capability response or completed exchange. The launch adapter remains subject to section 2. Imported evidence must use a documented, versioned JSON schema; reject unsupported files and never execute imported content.

| Protocol | Minimum valid observation | Limit of the claim |
| --- | --- | --- |
| TLS 1.3 | A protocol-aware probe for each supported hybrid group. A HelloRetryRequest naming a sole offered group may establish capability. | Label support only. It is not a completed ML-KEM exchange and does not establish Chrome’s actual selection. |
| SSH | Read a valid SSH identification and KEXINIT message; classify exact key-exchange names. | Label advertised support only. No user authentication or command execution is required. |
| Actual use | Optional imported output or a future completed exchange records the selected algorithm and successful completion. | Never infer actual use from a capability response or a banner version. |

Initial current TLS hybrids: X25519MLKEM768, SecP256r1MLKEM768 and SecP384r1MLKEM1024. Initial SSH hybrids: mlkem768x25519-sha256, sntrup761x25519-sha512 and its @openssh.com variant. Keep exact identifiers in a versioned registry with source and maturity. Recognise old Kyber draft groups separately; do not silently equate them to standardised ML-KEM. New or ambiguous identifiers produce “Unknown”, not a guessed pass. [5,6]

Keep capability, selected key exchange and authentication separate. A TLS cipher such as AES-256 does not identify PQ key exchange. A classical certificate or SSH host key does not erase an observed hybrid KEX, and hybrid KEX does not make authentication post-quantum. Missing TLS 1.3 KEX fields must remain unknown.

### 8. Evidence and operational bounds

Store asset identity; UTC observation time; method; engine and registry versions; probe profile; algorithms offered/observed; selected algorithm if known; completed-exchange flag; endpoint address if exposed; classification; error and coverage limitations. Include an evidence excerpt, capped at 16 KB, without application payloads or secrets.

Default to 10 seconds per attempt, no more than six connections per asset and two concurrent assets. Close sockets on completion or cancellation. Avoid subnet discovery. Validate server messages and bound parser memory. Unit tests should cover real protocol fixtures and hostile/truncated messages; verify live results against controlled classical, hybrid and unreachable test services.


## Privacy, result rules and acceptance


### 9. Privacy contract

The publisher receives no asset names, target addresses, evidence or history. Keep asset data out of URLs, logs, analytics, crash reports, referrers and translation services. Bundle fonts, code, WebAssembly and translations; use no third-party runtime scripts. No relay, proxy or external domain-intelligence lookup in the checking path.

Direct checks necessarily reveal a connection to the target and use the device’s configured name resolution. Local storage is scoped to this browser profile and origin, is not encrypted by the app and can be lost when browser data is cleared. Static hosting still sees ordinary requests for application files. Describe these boundaries accurately.

Provide remove and clear-all actions that remove the inventory, observations and related settings. Keep only the selected locale if the user chooses. Export is always explicit. In private browsing or when persistence fails, offer session-only use. Do not claim that a PWA installation unlocks sockets or guarantees background jobs.

### 10. Classification rules

| Observed evidence | User-facing result |
| --- | --- |
| Recognised current PQ/hybrid capability | PQC supported — use in a real connection not verified. |
| Recognised successful completed PQ/hybrid exchange | PQC used in this checked connection. |
| Valid evidence showing only classical KEX within tested scope | Classical key exchange observed — consider a PQC upgrade. |
| Draft algorithm only | Experimental PQC detected — review the algorithm. |
| No access, timeout, malformed data or missing fields | Could not determine PQC status — reason and next step. |

### 11. Release acceptance

The chosen delivery mode works without developer flags on every advertised platform. Network inspection shows no asset or evidence transmission beyond the chosen target and the device’s configured name resolution; the publisher receives none. Fixtures distinguish support from actual use, draft from current groups, and errors from classical-only evidence. The same saved asset survives reload and can be rechecked, exported and removed. Inputs never cause SSH login or state changes.

All launch locales cover every screen, result and error; language changes preserve assets. A language preference beats browser settings. Full keyboard and mobile flows pass review. The unsupported-browser path is tested in Chrome, Edge, Firefox and Safari. Browser-closed monitoring is never advertised.


## Website content and localisation


### 12. Page structure and copy

Home: “Check your website or SSH server for post-quantum cryptography.” Supporting text: “Understand the result, keep a private list on this device and check again after a change.” Use “Check” only when a live adapter is available; otherwise use “Analyse test results” and explain the prerequisite.

Privacy line: “Your saved assets and results stay in this browser. Live checks connect directly from your device to the service you select.” Display the live-check sentence only in that mode. Add a short storage note beside Remember: “Clearing browser data removes this list.”

How it works — “1. Add a website or SSH service. 2. Run an available local check, or import test evidence. 3. Read what was observed and what to change. 4. Remember the service on this device and recheck after updates.”

Why PQC — “A future quantum computer could break widely used public-key cryptography. PQC algorithms are designed to resist that threat. Hybrid key exchange combines classical and post-quantum methods. This check assesses the evidence available for one service; it is not a security certification.”

Scope — “Supported means an endpoint accepts or advertises a PQ algorithm. Used means a completed connection selected it. A public website check may cover a CDN edge; it does not establish the protection of the origin server, other clients or every backend.”

About — “Built by [publisher] to make post-quantum cryptography easier to inspect and understand. Our design keeps asset lists and analysis on the user’s device and makes the evidence visible.”

Footer: How it works / About / Privacy / Language / “An initiative by [publisher]”. Configure publisher name, website and contact centrally. Do not invent a company URL. Use no tracking parameters on the publisher link.

### 13. Languages

Launch languages: English, French, German, Spanish, Italian, Dutch, Portuguese, Polish, Romanian, Czech, Swedish, Greek, Ukrainian and Turkish. Prioritise the six explicitly requested languages for authoring and UX reviews. Every advertised locale must have complete, reviewed translations before release.

Resolve locale in this order: explicit selection, saved selection, first supported navigator.languages match, English. Match language subtags (fr-CA → fr); never use IP geolocation. Offer a visible selector using native language names, without flags. Bundle translations; use Intl for dates and plurals. Algorithm identifiers and hostnames remain unchanged. Review explanations with a security-aware native speaker.


## Naming, delivery and reference notes


### 14. Domain shortlist

Registry checks made on 3 December 2026. A missing RDAP record is a candidate signal, not a reservation or guarantee of availability. Confirm price and registrability with a registrar before selection. No domain was purchased. Existing CheckPQC branding makes similar names less distinctive.

| Candidate | Observed registry result | Assessment |
| --- | --- | --- |
| checkmypqc.com | No record returned (404). | Preferred shortlist: clear personal action. |
| pqcprotocolcheck.com | No record returned (404). | Explicit TLS/SSH scope, but long. |
| pqcverify.net | No record returned (404). | Concise; .com is already registered. |
| checkpqcnow.com | 404 initially; later check returned 503. | Unconfirmed; recheck before selection. |
| pqcverify.com | Registered (200). | Exclude unless the owner offers a transfer. |

### 15. Handoff and next decisions

UX delivers the input, result states, watchlist, capability/install/import path, mobile layout and localised content. Engineering first resolves the browser execution and distribution gate, then implements the shared evidence schema, local storage and protocol adapter. Product confirms delivery mode, publisher identity/link and final language release sequence. Keep unresolved choices visible in the backlog.

The primary desired experience is a live local check from an entered asset. A website limited to importing evidence is a fallback requiring an explicit scope decision; it must not be presented as fulfilment of that primary flow.

### Technical references

- [[1] Chrome Direct Sockets: ordinary-web limitation and IWA raw connections](https://developer.chrome.com/docs/iwa/direct-sockets)
- [[2] Chrome IWA introduction: deployment and trust model](https://developer.chrome.com/docs/iwa/introduction)
- [[3] Chrome IWA allowlist: distribution requirements](https://developer.chrome.com/docs/iwa/allowlist)
- [[4] Fetch specification: web request/response capabilities](https://fetch.spec.whatwg.org/)
- [[5] Internet.nl PQC subtest: current TLS hybrid groups](https://internet.nl/article/release-1.12/)
- [[6] OpenSSH PQC guidance: KEX and authentication scope](https://www.openssh.org/pq.html)

Domain evidence: direct queries to rdap.verisign.com/com/v1/domain/<name> and rdap.verisign.com/net/v1/domain/<name>. Results are time-sensitive; no-record responses do not establish trademark clearance or a free registration price.


