#!/usr/bin/env bash
set -Eeuo pipefail

DOMAIN="wedding.duychienbichhang.site"
SITE_FILE="/etc/nginx/sites-available/wedding"
ENABLED_SITE="/etc/nginx/sites-enabled/wedding"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this script with sudo: sudo bash deploy/setup-nginx-ssl.sh your-email@example.com" >&2
  exit 1
fi

if [[ "$#" -ne 1 ]]; then
  echo "Usage: sudo bash deploy/setup-nginx-ssl.sh your-email@example.com" >&2
  exit 1
fi

case "$1" in
  *@*.*) ;;
  *)
  echo "Usage: sudo bash deploy/setup-nginx-ssl.sh your-email@example.com" >&2
  exit 1
  ;;
esac
CERTBOT_EMAIL="$1"

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This script supports Ubuntu/Debian systems with apt-get." >&2
  exit 1
fi

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y nginx certbot python3-certbot-nginx curl

if ! curl --silent --fail http://127.0.0.1:4174/ >/dev/null; then
  echo "The wedding app must be running and responding on 127.0.0.1:4174 first." >&2
  exit 1
fi

if [[ -e "$SITE_FILE" ]]; then
  if ! grep -Fq "server_name ${DOMAIN};" "$SITE_FILE"; then
    echo "Refusing to overwrite existing Nginx config: $SITE_FILE" >&2
    exit 1
  fi
else
  cat >"$SITE_FILE" <<'NGINX'
server {
    listen 80;
    listen [::]:80;
    server_name wedding.duychienbichhang.site;

    location / {
        proxy_pass http://127.0.0.1:4174;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
NGINX
fi

ln -sfn "$SITE_FILE" "$ENABLED_SITE"
nginx -t
systemctl enable --now nginx
systemctl reload nginx

certbot --nginx \
  --non-interactive \
  --agree-tos \
  --redirect \
  --email "$CERTBOT_EMAIL" \
  --domain "$DOMAIN"

nginx -t
systemctl reload nginx
echo "HTTPS is configured for https://${DOMAIN}"
