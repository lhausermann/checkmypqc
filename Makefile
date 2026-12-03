# checkmypqc.com: one entry point for every key action. Run `make` to list targets.
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help
MAKEFLAGS += --no-print-directory

ENGINE_PKG := src/engine-pkg
KEY ?= .keys/iwa-dev.pem
# Deployment settings live in .env (git-ignored); see .env.example.
-include .env
export
SCW_REGION ?= fr-par
VERSION ?= $(shell node -p "require('./package.json').version")
FUZZ_TIME ?= 60

.PHONY: help doctor setup engine dev dev-site dev-iwa build build-app build-site bundle preview \
        server dev-server docker docker-run test-server deploy \
        test test-engine test-web probe e2e fuzz lint fmt typecheck i18n-check \
        test-servers test-servers-down ci clean

help: ## List targets
	@awk 'BEGIN {FS = ":.*## "; printf "\ncheckmypqc.com\n\n"} /^[a-zA-Z_-]+:.*## / {printf "  \033[1m%-18s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST); echo

doctor: ## Check the toolchain and say how to fix what is missing
	@ok=1; \
	check() { if command -v "$$1" >/dev/null; then printf "  ✓ %-12s %s\n" "$$1" "$$($$1 --version 2>&1 | head -1)"; else printf "  ✗ %-12s %s\n" "$$1" "$$2"; ok=0; fi; }; \
	check node "install Node.js 20+ (https://nodejs.org)"; \
	check npm "comes with Node.js"; \
	check cargo "install Rust via rustup (https://rustup.rs)"; \
	check wasm-pack "cargo install wasm-pack"; \
	if command -v rustup >/dev/null && rustup target list --installed | grep -q wasm32-unknown-unknown; then echo "  ✓ wasm32-unknown-unknown target"; \
	else echo "  ✗ wasm32 target  run: rustup target add wasm32-unknown-unknown (Homebrew's 'rust' cannot add targets; use 'brew install rustup')"; ok=0; fi; \
	check openssl "needed to create the dev signing key"; \
	check docker "optional, only for 'make test-servers'"; \
	if [ $$ok = 1 ]; then echo "All set."; else echo "Fix the items marked ✗, then run 'make setup'."; fi

setup: ## Install dependencies, the wasm target and a dev IWA signing key
	npm ci
	@if command -v rustup >/dev/null; then rustup target add wasm32-unknown-unknown; else echo "rustup not found: see 'make doctor'"; fi
	@command -v wasm-pack >/dev/null || cargo install wasm-pack
	@mkdir -p .keys; [ -f $(KEY) ] || { openssl genpkey -algorithm ed25519 -out $(KEY); echo "Created dev signing key $(KEY) (not for releases)"; }

engine: ## Build the Rust engine to WebAssembly (src/engine-pkg)
	cd engine && wasm-pack build --target web --release --no-pack --out-dir ../$(ENGINE_PKG) --out-name pqc_engine

dev: ## Run the app in dev mode (live checks only work once installed as an IWA)
	@[ -f $(ENGINE_PKG)/pqc_engine.js ] || echo "Note: engine not built; run 'make engine' for live checks."
	npx vite --mode app

dev-site: ## Run the website in dev mode (start 'make dev-server' too for online checks)
	npx vite --mode site

dev-server: ## Run the check server locally on :8787 (serves dist/site and /api/check)
	cd server && SITE_DIR=../dist/site cargo run

server: ## Build the check server (release)
	cd server && cargo build --release

docker: ## Build the production image (website + check server)
	docker build -t checkmypqc .

docker-run: docker ## Run the production image on http://localhost:8080
	docker run --rm -p 8080:8080 checkmypqc

dev-iwa: engine build-app ## Serve the app build with IWA headers for Chrome's IWA dev-mode proxy
	@echo; echo "In Chrome: enable chrome://flags/#enable-isolated-web-app-dev-mode, then open"; \
	echo "chrome://web-app-internals -> 'Install IWA via Dev Mode Proxy' -> http://localhost:5193"; echo
	npx vite preview --mode app

build: build-app build-site ## Build app and website

build-app: ## Production build of the app (dist/app)
	npx tsc -b --noEmit
	npx vite build --mode app

build-site: ## Production build of the website (dist/site)
	npx tsc -b --noEmit
	npx vite build --mode site

bundle: engine ## Signed Isolated Web App bundle (dist/app/pqc-check.swbn); KEY=path overrides the dev key
	@[ -f $(KEY) ] || { echo "No key at $(KEY). Run 'make setup' or pass KEY=..."; exit 1; }
	IWA_KEY=$(KEY) npx vite build --mode app
	@echo "Bundle: dist/app/pqc-check.swbn"

deploy: ## Build amd64 image, push to Scaleway and roll out (VERSION=x.y.z; needs .env)
	@[ -n "$(SCW_IMAGE)" ] && [ -n "$(SCW_CONTAINER_ID)" ] || { echo "Set SCW_IMAGE and SCW_CONTAINER_ID in .env (see .env.example)"; exit 1; }
	scw registry login region=$(SCW_REGION)
	docker buildx build --platform linux/amd64 -t $(SCW_IMAGE):$(VERSION) --push .
	scw container container update $(SCW_CONTAINER_ID) region=$(SCW_REGION) image=$(SCW_IMAGE):$(VERSION)
	@echo "Deploying $(VERSION) to https://checkmypqc.com"

preview: build-site ## Serve the production website locally
	npx vite preview --mode site

test: test-engine test-server test-web ## Run all unit tests

test-engine: ## Rust unit tests
	cd engine && cargo test

test-server: ## Check server tests (SSRF guard, validation)
	cd server && cargo test

test-web: ## TypeScript unit tests
	npx vitest run

probe: ## Native live probe for maintainers: make probe P=tls H=example.com [PORT=443]
	cd engine && cargo run -q --example probe -- $(P) $(H) $(PORT)

e2e: ## Browser flows with Playwright (when configured)
	@if [ -f playwright.config.ts ]; then npx playwright test; else echo "Playwright not configured yet."; fi

fuzz: ## Fuzz the TLS/SSH parsers (requires cargo-fuzz and a nightly toolchain)
	cd engine && for t in tls ssh; do cargo +nightly fuzz run $$t -- -max_total_time=$(FUZZ_TIME); done

lint: ## Rust fmt/clippy and locale completeness
	cd engine && cargo fmt --check && cargo clippy --all-targets -- -D warnings
	cd server && cargo fmt --check && cargo clippy --all-targets -- -D warnings
	node scripts/i18n-check.mjs

fmt: ## Auto-format Rust
	cd engine && cargo fmt
	cd server && cargo fmt

typecheck: ## TypeScript type check
	npx tsc -b --noEmit

i18n-check: ## Fail if a locale misses a key or breaks a placeholder
	node scripts/i18n-check.mjs

test-servers: ## Start local classical/hybrid TLS and SSH targets (Docker)
	./test-servers/certs.sh
	docker compose -f test-servers/compose.yaml up -d --build
	@echo "TLS hybrid :8443  TLS classical :9443  SSH hybrid :2222  SSH classical :2223 (127.0.0.1)"

test-servers-down: ## Stop the local test targets
	docker compose -f test-servers/compose.yaml down

ci: lint typecheck test build ## Everything CI runs

clean: ## Remove build outputs (dist, engine package, Rust target)
	rm -rf ./dist ./$(ENGINE_PKG) ./engine/target ./server/target
