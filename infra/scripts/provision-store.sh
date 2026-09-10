#!/usr/bin/env bash
# منصة مقاولون — the store box: MinIO, the backup repository, and the public
# host for files.mokawlon.com. Run as root ON THE STORE BOX, after wg0 is up.
#
# Two listeners with different jobs, which is why there are two certificates:
#   :9000 on wg0     S3 API — the api, the worker and pgBackRest
#   :443  public     Caddy, serving `public/` only, with a real Let's Encrypt cert
#
# pgBackRest has NO plain-HTTP mode for an S3 repository. `verify-tls=n` turns
# off certificate VERIFICATION, not TLS — verified against 2.59.1, which fails
# with "TLS error [1:167772427] wrong version number" against a plain-HTTP
# MinIO. So the internal listener needs a certificate even though every packet
# stays inside WireGuard.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }
WG=${WG:-10.8.0.3}
DOMAIN=${DOMAIN:-files.mokawlon.com}

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends curl ca-certificates gnupg ufw fail2ban unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https

echo "==> minio"
if ! id minio-user >/dev/null 2>&1; then useradd -r -s /sbin/nologin minio-user; fi
[ -f /usr/local/bin/minio ] || {
  curl -fsSL -o /usr/local/bin/minio https://dl.min.io/server/minio/release/linux-amd64/minio
  chmod +x /usr/local/bin/minio
}
[ -f /usr/local/bin/mc ] || {
  curl -fsSL -o /usr/local/bin/mc https://dl.min.io/client/mc/release/linux-amd64/mc
  chmod +x /usr/local/bin/mc
}
install -d -o minio-user -g minio-user /var/lib/minio /etc/minio/certs

# The INTERNAL certificate. Self-signed is correct here: the only clients are
# on wg0 and they are pointed at this certificate explicitly.
if [ ! -f /etc/minio/certs/public.crt ]; then
  openssl req -x509 -newkey rsa:2048 -sha256 -days 3650 -nodes \
    -keyout /etc/minio/certs/private.key -out /etc/minio/certs/public.crt \
    -subj "/CN=store.mokawlon.internal" \
    -addext "subjectAltName=IP:$WG,IP:127.0.0.1,DNS:store.mokawlon.internal"
  chown -R minio-user:minio-user /etc/minio/certs
  chmod 600 /etc/minio/certs/private.key
fi

cat > /etc/default/minio <<EOF
MINIO_VOLUMES="/var/lib/minio"
MINIO_OPTS="--address $WG:9000 --console-address 127.0.0.1:9001 --certs-dir /etc/minio/certs"
EOF
echo "  put MINIO_ROOT_USER / MINIO_ROOT_PASSWORD in /etc/default/minio from sops"

cat > /etc/systemd/system/minio.service <<'EOF'
[Unit]
Description=MinIO
After=network-online.target wg-quick@wg0.service
Wants=network-online.target
[Service]
User=minio-user
Group=minio-user
EnvironmentFile=/etc/default/minio
ExecStart=/usr/local/bin/minio server $MINIO_OPTS $MINIO_VOLUMES
Restart=always
RestartSec=5
LimitNOFILE=65536
# The disk is the product here; nothing else on this box needs write access.
ProtectSystem=strict
ReadWritePaths=/var/lib/minio
PrivateTmp=true
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload

echo "==> caddy, for the public half"
[ -f /usr/share/keyrings/caddy-stable-archive-keyring.gpg ] || {
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq
}
apt-get install -y -qq caddy
install -m 644 "$(dirname "$0")/../caddy/Caddyfile.store" /etc/caddy/Caddyfile
sed -i "s/files.mokawlon.com/$DOMAIN/g" /etc/caddy/Caddyfile

echo "==> firewall"
ufw --force reset >/dev/null
ufw default deny incoming; ufw default allow outgoing
ufw allow 22/tcp
ufw allow 51820/udp
ufw allow 80,443/tcp
ufw allow in on wg0 to any port 9000 proto tcp
ufw --force enable
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sshd -t && systemctl reload ssh
install -m 755 "$(dirname "$0")/alert" /usr/local/bin/alert

cat <<NEXT

==> provisioned. To finish:

  1. Put MINIO_ROOT_USER / MINIO_ROOT_PASSWORD into /etc/default/minio, then
     systemctl enable --now minio
  2. mc alias set local https://$WG:9000 \$MINIO_ROOT_USER \$MINIO_ROOT_PASSWORD --insecure
     mc mb local/pgbackrest local/public local/verification local/evidence --insecure
     mc anonymous set download local/public --insecure     # public/ ONLY
  3. Copy /etc/minio/certs/public.crt to the db box so pgBackRest can pin it,
     or leave repo1-s3-verify-tls=n as shipped.
  0. Before anything else, prove this box can shout for help:
       printf 'TELEGRAM_BOT_TOKEN=...\nTELEGRAM_CHAT_ID=...\n' > /etc/mokawlon/alert.env
       chmod 600 /etc/mokawlon/alert.env
       /usr/local/bin/alert "provisioning: alert path test"
     It must arrive on your phone AND print no delivery failure. An alerting
     path nobody has fired is a hypothesis, and every other check on this box
     ends in it.

  4. DNS: point $DOMAIN at THIS box's public IP, then
     systemctl enable --now caddy      # Let's Encrypt issues on first request
     Do the DNS record BEFORE starting Caddy or the ACME challenge fails and
     Let's Encrypt rate-limits the domain for an hour.

NEXT
