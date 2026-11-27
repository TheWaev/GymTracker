#!/bin/sh
set -e

# Phone browsers only allow the camera on HTTPS, so make a self-signed certificate on first start.
CERT_DIR=/data/tls
if [ ! -f "$CERT_DIR/cert.pem" ]; then
  mkdir -p "$CERT_DIR"
  SAN="DNS:localhost,IP:127.0.0.1"
  for host in $(echo "${TLS_HOSTS:-}" | tr ',' ' '); do
    case "$host" in
      *[!0-9.]*) SAN="$SAN,DNS:$host" ;;
      *) SAN="$SAN,IP:$host" ;;
    esac
  done
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=Gym Tracker" \
    -addext "subjectAltName=$SAN" -keyout "$CERT_DIR/key.pem" -out "$CERT_DIR/cert.pem" 2>/dev/null
  echo "Created self-signed certificate for $SAN"
fi

exec "$@"
