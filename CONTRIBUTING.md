# Contributing

- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first: it explains how the pieces fit and how to make the common changes.
- Run `make ci` before opening a pull request.
- **Engine changes** (`engine/`, including the registry): also run `make lab-check` (Docker) and include its result. A bug report about a wrong verdict is best turned into a lab server first; see [bench/README.md](bench/README.md).
- **Registry changes** (`engine/registry/registry.v2.json`) need a primary source URL and a maturity. Unknown or ambiguous identifiers must stay "unknown"; never map a draft to a standard.
- **Learn content** with external facts must cite a primary source in `docs/sources.md`, with the date you checked it.
- **Translations**: edit `src/i18n/locales/<lang>.json`. Keep `{placeholders}` and never translate algorithm identifiers. `make i18n-check` must pass.
- **Privacy is a requirement:** no third-party runtime scripts (the website's cookieless Matomo tracker is the only exception, and the private app has none), and no asset data in URLs, logs, analytics or requests other than the probe itself.
