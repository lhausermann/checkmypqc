## Lab: verdict against ground truth

✅ correct · ➖ unknown where an answer exists (inconclusive) · ❌ wrong · `*` runs disagreed

| Lab server | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| `tls-hybrid-fallback` | ✅ pq_negotiated | ✅ pq_negotiated | ✅ pq_negotiated |
| `tls-prefers-classical` | ✅ pq_supported | ✅ pq_supported | ✅ pq_supported |
| `tls-pq-only` | ✅ pq_negotiated | ✅ pq_negotiated | ✅ pq_negotiated |
| `tls-mlkem-big` | ✅ pq_negotiated | ➖ unknown | ✅ pq_negotiated |
| `tls-mlkem768-only` | ✅ pq_negotiated | ➖ unknown | ✅ pq_negotiated |
| `tls-classical` | ✅ classical | ✅ classical | ✅ classical |
| `tls-tls12-only` | ✅ classical | ✅ classical | ✅ classical |
| `tarpit` | ✅ unknown | ✅ unknown | ✅ unknown |
| `closed-port` | ✅ unknown | ✅ unknown | ✅ unknown |
| `ssh-hybrid` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-sntrup-only` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-mlkem-only` | ✅ pq_supported | ✅ pq_negotiated | ✅ pq_negotiated |
| `ssh-classical` | ✅ classical | ✅ classical | ✅ classical |

| Totals | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| correct | 13 | 11 | 13 |
| inconclusive | 0 | 2 | 0 |
| wrong | 0 | 0 | 0 |

## SSH: independent oracle (OpenSSH_10.6p2, OpenSSL 3.5.9 29 Sep 2026)

The OpenSSH client warns exactly when the connection is not post-quantum.

| SSH server | Client warned | checkmypqc | KEMtrail quick | KEMtrail standard | Agree with oracle |
|---|---|---|---|---|---|
| `ssh-hybrid` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-sntrup-only` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-mlkem-only` | no | pq_supported | pq_negotiated | pq_negotiated | ✅ ✅ ✅ |
| `ssh-classical` | yes | classical | classical | classical | ✅ ✅ ✅ |

## Lab: time and connections (median of runs)

Wall time includes process start. Connections are TCP SYNs seen by tcpdump while the tool ran.

| Lab server | checkmypqc s / conns | KEMtrail quick s / conns | KEMtrail standard s / conns |
|---|---|---|---|
| `tls-hybrid-fallback` | 0.01 / 9 | 0.04 / 4 | 0.04 / 11 |
| `tls-prefers-classical` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-pq-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-mlkem-big` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-mlkem768-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 10 |
| `tls-classical` | 0.01 / 9 | 0.04 / 4 | 0.04 / 9 |
| `tls-tls12-only` | 0.01 / 9 | 0.04 / 4 | 0.04 / 9 |
| `tarpit` | 10.01 / 10 | 32.53 / 4 | 32.53 / 4 |
| `closed-port` | 0.01 / 9 | 0.27 / 2 | 0.27 / 2 |
| `ssh-hybrid` | 0.02 / 1 | 0.06 / 2 | 0.06 / 2 |
| `ssh-sntrup-only` | 0.01 / 1 | 0.01 / 1 | 0.01 / 1 |
| `ssh-mlkem-only` | 0.02 / 1 | 0.06 / 2 | 0.06 / 2 |
| `ssh-classical` | 0.01 / 1 | 0.01 / 1 | 0.01 / 1 |

## Public services

| Service | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| aws.amazon.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| bitbucket.org:22 | pq_supported | pq_negotiated | pq_negotiated |
| cloud.google.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| cloudflare.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| git.sr.ht:22 | pq_supported | pq_negotiated | pq_negotiated |
| github.com:22 | pq_supported | pq_negotiated | pq_negotiated |
| github.com:443 | classical | classical | classical |
| gitlab.com:22 | pq_supported | pq_negotiated | pq_negotiated |
| openai.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| ssh.dev.azure.com:22 | classical | classical | classical |
| www.akamai.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.amazon.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.anthropic.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.apple.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bbc.co.uk:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bing.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.bsi.bund.de:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cisco.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cloudflare.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.cyber.gouv.fr:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.dropbox.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.europa.eu:443 | classical | classical | classical |
| www.facebook.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.fastly.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.google.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.gov.uk:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.hetzner.com:443 | classical | classical | classical |
| www.ibm.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.linkedin.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.microsoft.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.mozilla.org:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.netflix.com:443 | classical | classical | classical |
| www.nist.gov:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.nytimes.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.oracle.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.ovhcloud.com:443 | classical | classical | classical |
| www.paypal.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.reddit.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.salesforce.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.sap.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.scaleway.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |
| www.stripe.com:443 | classical | classical | classical |
| www.wikipedia.org:443 | classical | classical | classical |
| x.com:443 | pq_negotiated | pq_negotiated | pq_negotiated |

Agreement between checkmypqc and KEMtrail standard: 40 of 44.
- `bitbucket.org:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `git.sr.ht:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `github.com:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`
- `gitlab.com:22`: checkmypqc `pq_supported`, KEMtrail `pq_negotiated`

| Median over all public services | checkmypqc | KEMtrail quick | KEMtrail standard |
|---|---|---|---|
| wall time (s) | 0.07 | 0.16 | 0.25 |
| connections | 5 | 4 | 11 |
