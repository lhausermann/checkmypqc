#!/usr/bin/env bash
# Certificates for the benchmark lab (only ever used inside the lab network).
#   certs/              self-signed P-256 certificate, used by most servers
#   certs/ca-p256/      server P-256 <- intermediate CA P-256 <- root P-384 (root not sent)
#   certs/ca-p384/      server P-256 <- intermediate CA P-384 <- root P-384 (root not sent)
# The two chains test the certificate findings for Chrome's P-256 CA cutoff (CMP-TLS-CERT-*).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p certs
[ -f certs/cert.pem ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 \
  -subj "/CN=lab" -keyout certs/key.pem -out certs/cert.pem 2>/dev/null

# chain <dir> <intermediate curve> <digest the intermediate signs with>
chain() {
  local d="certs/$1" curve="$2" md="$3"
  [ -f "$d/cert.pem" ] && return
  mkdir -p "$d"
  local t; t="$(mktemp -d)"
  printf 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n' > "$t/ca.ext"
  printf 'basicConstraints=critical,CA:FALSE\nsubjectAltName=DNS:%s\n' "tls-$1" > "$t/leaf.ext"
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-384 -sha384 -nodes -days 30 \
    -subj "/CN=lab root P-384" -keyout "$t/root.key" -out "$t/root.pem" 2>/dev/null
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:"$curve" -nodes \
    -subj "/CN=lab intermediate $curve" -keyout "$t/int.key" -out "$t/int.csr" 2>/dev/null
  openssl x509 -req -in "$t/int.csr" -CA "$t/root.pem" -CAkey "$t/root.key" -CAcreateserial -sha384 \
    -days 30 -extfile "$t/ca.ext" -out "$t/int.pem" 2>/dev/null
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -subj "/CN=tls-$1" -keyout "$d/key.pem" -out "$t/leaf.csr" 2>/dev/null
  openssl x509 -req -in "$t/leaf.csr" -CA "$t/int.pem" -CAkey "$t/int.key" -CAcreateserial "-$md" \
    -days 30 -extfile "$t/leaf.ext" -out "$t/leaf.pem" 2>/dev/null
  cat "$t/leaf.pem" "$t/int.pem" > "$d/cert.pem"
  rm -rf "$t"
}
chain ca-p256 P-256 sha256
chain ca-p384 P-384 sha384
chmod -R a+rX certs
