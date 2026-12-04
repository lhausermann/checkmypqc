# Images for the benchmark lab (bench/lab/compose.yaml), built from the working tree.
#
#   target `lab`     our engine's native probe only. Used by `make lab-check` and `make lab-probe`:
#                    no third-party code is fetched or built.
#   target `runner`  `lab` plus KEMtrail, for the side-by-side comparison in `make bench`.
#
# KEMtrail is third-party code: it is built from a pinned commit with its own Cargo.lock
# (--locked, crates.io only) in its own build stage and never leaves the image.
FROM rust:1-bookworm AS ours
WORKDIR /src
COPY engine ./engine
RUN cd engine && cargo build --release --example probe

FROM rust:1-bookworm AS kemtrail
# KEMtrail v0.3.0
ARG KEMTRAIL_REF=f6f9c4dcd5278b444880e201e791226e4fd10c34
RUN git clone https://github.com/Nextron-Labs/KEMtrail.git /kt \
 && cd /kt && git checkout "$KEMTRAIL_REF" && cargo build --release --locked

FROM debian:bookworm-slim AS lab
RUN apt-get update && apt-get install -y --no-install-recommends tcpdump python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ours /src/engine/target/release/examples/probe /usr/local/bin/pqc-probe
COPY bench/runner/bench.py bench/expected.json bench/public.txt /bench/
WORKDIR /bench
ENTRYPOINT ["python3", "/bench/bench.py"]

FROM lab AS runner
COPY --from=kemtrail /kt/target/release/kemtrail /usr/local/bin/kemtrail
