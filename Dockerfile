# checkmypqc.com: website + stateless check server in one small image.
# Build: make docker   Run: docker run -p 8080:8080 checkmypqc
# Build stages run on the build machine's native platform and cross-compile for TARGETPLATFORM,
# so building an amd64 image on an ARM laptop needs no emulation.

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx tsc -b --noEmit && npx vite build --mode site

FROM --platform=$BUILDPLATFORM rust:1-bookworm AS server
ARG TARGETARCH
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) T=x86_64-unknown-linux-gnu;  PKG="gcc-x86-64-linux-gnu libc6-dev-amd64-cross";  LINKER=x86_64-linux-gnu-gcc ;; \
      arm64) T=aarch64-unknown-linux-gnu; PKG="gcc-aarch64-linux-gnu libc6-dev-arm64-cross"; LINKER=aarch64-linux-gnu-gcc ;; \
      *) echo "unsupported arch $TARGETARCH"; exit 1 ;; \
    esac; \
    apt-get update && apt-get install -y --no-install-recommends $PKG && rm -rf /var/lib/apt/lists/*; \
    rustup target add "$T"; \
    echo "$T" > /target; echo "$LINKER" > /linker
WORKDIR /src
COPY engine engine
COPY server server
RUN set -eux; T=$(cat /target); \
    export CARGO_TARGET_$(echo "$T" | tr 'a-z-' 'A-Z_')_LINKER=$(cat /linker); \
    cargo build --release --target "$T" --manifest-path server/Cargo.toml; \
    cp "server/target/$T/release/checkmypqc-server" /checkmypqc-server

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=server /checkmypqc-server /checkmypqc-server
COPY --from=web /app/dist/site /site
ENV SITE_DIR=/site PORT=8080
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/checkmypqc-server"]
