# Runner image for `make bench`: our engine's native probe and KEMtrail, built here and run here.
# KEMtrail is third-party code: it is built from a pinned commit with its own Cargo.lock
# (--locked, crates.io only, no build scripts) in this build stage and never leaves the image.
FROM rust:1-bookworm AS ours
WORKDIR /src
COPY engine ./engine
RUN cd engine && cargo build --release --example probe

FROM rust:1-bookworm AS kemtrail
# KEMtrail v0.3.0
ARG KEMTRAIL_REF=f6f9c4dcd5278b444880e201e791226e4fd10c34
RUN git clone https://github.com/Nextron-Labs/KEMtrail.git /kt \
 && cd /kt && git checkout "$KEMTRAIL_REF" && cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends tcpdump python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ours /src/engine/target/release/examples/probe /usr/local/bin/pqc-probe
COPY --from=kemtrail /kt/target/release/kemtrail /usr/local/bin/kemtrail
COPY bench/runner/bench.py bench/expected.json bench/public.txt /bench/
WORKDIR /bench
ENTRYPOINT ["python3", "/bench/bench.py"]
