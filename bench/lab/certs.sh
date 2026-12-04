#!/usr/bin/env bash
# Self-signed ECDSA certificate for the benchmark lab (only ever used inside the lab network).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p certs
[ -f certs/cert.pem ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 \
  -subj "/CN=lab" -keyout certs/key.pem -out certs/cert.pem 2>/dev/null
chmod 644 certs/key.pem certs/cert.pem
