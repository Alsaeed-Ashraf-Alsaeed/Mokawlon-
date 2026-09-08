#!/usr/bin/env bash
#
# Deploys the site to a fresh Saudi server.
#
#   tools/deploy-ksa.sh root@1.2.3.4 mokawlon.com
#
# The image is built **here** and shipped as a file, rather than built on the
# server. Two reasons, and the second is the important one:
#
#   * a 2 vCPU box takes a long time to build Next.js, and may run out of
#     memory doing it;
#   * building there would mean putting the repository, `.env.local` and the
#     Firebase service account on the server. Shipping an image means the only
#     secret that ever lands is the one the running container needs, passed as
#     an environment variable and never written into the image.
#
# Safe to re-run: it replaces the container and leaves everything else alone.
set -euo pipefail

HOST="${1:?usage: deploy-ksa.sh user@host [domain]}"
DOMAIN="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WEBAPP="$ROOT/webapp"
SA="$WEBAPP/service-account.json"

command -v docker >/dev/null || { echo "docker is not installed here"; exit 1; }

# ---------------------------------------------------------------- the secret
#
# Read from wherever it already lives rather than asking for it again. Vercel
# holds it as an env var; locally it may be a file.
if [[ ! -f "$SA" ]]; then
  echo "Need the Firebase service account at:"
  echo "  $SA"
  echo
  echo "Get it from the Firebase console:"
  echo "  Project settings > Service accounts > Generate new private key"
  echo "(or copy the FIREBASE_SERVICE_ACCOUNT value out of the Vercel project)"
  exit 1
fi

echo "==> building the image"
cd "$WEBAPP"
ARGS=()
while IFS= read -r line; do
  [[ -n "$line" ]] && ARGS+=(--build-arg "$line")
done < <(grep -E '^NEXT_PUBLIC_' .env.local || true)
# `--platform` because most Saudi VPS capacity is x86 while this may be built
# on an Apple Silicon machine; an arm64 image simply will not start there.
docker build --platform linux/amd64 -t mokawlon-web:ksa "${ARGS[@]}" .

echo "==> shipping it (this is the slow part)"
docker save mokawlon-web:ksa | gzip -9 | ssh "$HOST" 'gunzip | docker load'

echo "==> installing docker on the server if it is missing"
ssh "$HOST" 'command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh'

echo "==> starting the container"
ssh "$HOST" "docker rm -f mokawlon 2>/dev/null || true"
ssh "$HOST" "mkdir -p /opt/mokawlon"
scp "$SA" "$HOST:/opt/mokawlon/service-account.json"
ssh "$HOST" "chmod 600 /opt/mokawlon/service-account.json"
ssh "$HOST" "docker run -d --name mokawlon --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -e FIREBASE_SERVICE_ACCOUNT=\"\$(cat /opt/mokawlon/service-account.json)\" \
  mokawlon-web:ksa"

# Bound to 127.0.0.1 above on purpose: the container is reached only through
# the reverse proxy, so the app is never exposed on the public interface
# without TLS in front of it.

if [[ -n "$DOMAIN" ]]; then
  echo "==> caddy, for TLS on $DOMAIN"
  ssh "$HOST" "apt-get update -qq && apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https curl >/dev/null"
  ssh "$HOST" "curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg 2>/dev/null || true"
  ssh "$HOST" "curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null"
  ssh "$HOST" "apt-get update -qq && apt-get install -y -qq caddy"
  ssh "$HOST" "printf '%s {\n  reverse_proxy 127.0.0.1:3000\n}\n' '$DOMAIN' > /etc/caddy/Caddyfile"
  ssh "$HOST" "systemctl restart caddy"
  echo "    Caddy will obtain the certificate once DNS points here."
fi

echo "==> checking it answers"
ssh "$HOST" "sleep 4 && curl -sS -o /dev/null -w 'local health: HTTP %{http_code}\n' http://127.0.0.1:3000/"

cat <<NOTE

Done.

  Container : mokawlon  (restarts on reboot)
  Listening : 127.0.0.1:3000, proxied by Caddy
  Secret    : /opt/mokawlon/service-account.json, root-only, never in the image

Next, and in this order:
  1. Point DNS at this server — an A record for the domain
  2. Wait for it to resolve, then check https://$DOMAIN loads
  3. ONLY THEN remove the domain from Vercel

Cutting Vercel first is how a site disappears for a day.
NOTE
