#!/usr/bin/env bash
# Self-signed certificate for the local TLS test targets (never used outside this machine).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p certs
[ -f certs/cert.pem ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 365 \
  -subj "/CN=localhost" -keyout certs/key.pem -out certs/cert.pem 2>/dev/null
