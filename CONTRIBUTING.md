# Contributing

- Run `make ci` before opening a pull request.
- **Registry changes** (`engine/registry/registry.v1.json`) need a primary source URL and a maturity. Unknown or ambiguous identifiers must stay "unknown"; never map a draft to a standard.
- **Learn content** with external facts must cite a primary source in `docs/sources.md`, with the date you checked it.
- **Translations**: edit `src/i18n/locales/<lang>.json`. Keep `{placeholders}` and never translate algorithm identifiers. `make i18n-check` must pass.
- **Privacy is a requirement:** no analytics, no third-party runtime scripts, and no asset data in URLs, logs or requests other than the probe itself.
