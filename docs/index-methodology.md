# Monthly PQC index: method

Once a month, checkmypqc.com checks the most visited websites for post-quantum key exchange and for the
certificate chains Chrome plans to stop trusting, and publishes the totals and the top 100 at
https://checkmypqc.com/index/. This page is the full method, so anyone can judge the numbers or reproduce them.

## What is measured

- **Sites.** The top N (start: 1,000) of the [Tranco list](https://tranco-list.eu/), a research ranking that
  combines several popularity sources. Each month's list ID and date are recorded, so the sample can be
  reproduced. Domains listed in `data/index/exclusions.txt` are skipped.
- **Check.** The same TLS probes as the online checker (see `docs/ARCHITECTURE.md` §4.2), against the domain as
  listed, on port 443: one handshake offering what a current browser offers, one for each post-quantum group
  alone, and one limited to TLS 1.2. A positive result means the server's Finished message verified. No page is
  requested and nothing is sent beyond the handshakes.
- **Verdicts and findings** come from the engine, exactly as on the website (`engine/src/classify.rs`,
  `engine/src/findings.rs`). The headline share counts a site only when a browser-like client negotiated an
  ML-KEM hybrid (`browser_group`), not when post-quantum is merely supported.
- **Answered.** A site that completed a handshake. A domain that is not a website (a CDN or API name), or that
  has no HTTPS on the bare domain (only `www.`), is counted as not answering and is left out of every share. It
  is never counted as classical.
- **P-256 certificate authorities.** Chrome intends to stop trusting CA keys using ECDSA P-256 on
  15 March 2027 ([blog.google](https://blog.google/security/keeping-https-connections-safe-in-chrome/)).
  `CMP-TLS-CERT-CA-P256` is certain: a CA certificate the server sends has a P-256 key. `CMP-TLS-CERT-CA-P256-LIKELY`
  is an inference: the root is not sent and the last certificate is signed with ECDSA-SHA256. The page shows
  days from the scan to the cutoff.

## Where and how it runs

- `.github/workflows/pqc-index.yml`, on a GitHub-hosted runner, on the 1st of each month (and on demand). Never on
  our VM or the checker. The handshakes come from GitHub's network.
- `scripts/index/run.mjs`: at most 8 sites at a time, in an order shuffled with a seed from the list ID, so no
  provider gets a burst. The native probe (`engine/examples/probe.rs`) has a 10 s limit per connection, shortened
  to 3 s once any probe has answered.
- `scripts/index/aggregate.mjs`: one compact record per site, then the month's counts. It is unit-tested.
- The workflow opens a **pull request** with `data/index/YYYY-MM.json`. Nothing is public until the pull request
  is merged and the website is deployed, so every month is reviewed first.

## What is kept and published

- `data/index/YYYY-MM.json` (committed): the totals over every site scanned, and the per-site records of the
  **top 100 only**. The other sites are counted but never named. The per-site results beyond the top 100 stay on
  the runner and are deleted with it; they are not uploaded as a workflow artifact, because artifacts on a
  public repository are downloadable by anyone.
- The website publishes the same data at `/index/data/YYYY-MM.json` and `.csv` (top 100) under CC BY 4.0.

## Limits

- One network position and one moment. A different resolver, region or day can answer differently.
- A CDN edge is not the origin server (see "What a check covers").
- The bare domain is not always the main website. Sites that only answer on `www.` appear as not answering.
- A result is an observation, not a security certification, and says nothing about a site's other security.

## Corrections and exclusions

If a result looks wrong, or you run a listed site and want it excluded, use the contact page on
https://checkmypqc.com. We check it, and correct or remove the site, in the next run. Exclusions go in
`data/index/exclusions.txt` (one bare domain per line) and apply to the scan itself, not only to the listing.

## Running it yourself

```bash
make index TOP=50          # a dry run: builds the probe, scans the top 50, writes to .index-dry/
node scripts/index/run.mjs --top 1000 --out data/index    # what the workflow runs
```
