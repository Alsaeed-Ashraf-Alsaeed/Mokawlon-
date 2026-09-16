#!/usr/bin/env bash
#
# Deploys the site to a fresh Saudi server.
#
#   backend/tools/deploy-ksa.sh root@1.2.3.4 mokawlon.com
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
# Two levels up: this script lives in `backend/tools/`. It moved there in the
# reorganisation that put everything but the front ends under `backend/`, and for
# every commit since, `/..` resolved to `backend/` and the service-account check
# below sent the operator looking for `backend/webapp/service-account.json`.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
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
  # NEXT_PUBLIC_SITE_URL is skipped on purpose. .env.local carries whatever
  # host the developer happens to point at, and it gets baked into every
  # canonical link, og:url and the sitemap at build time. Shipping a
  # production image that names some other host tells Google the real domain
  # is a duplicate. The canonical domain is a property of this deployment,
  # not of the developer's machine, so it is set below instead.
  [[ "$line" == NEXT_PUBLIC_SITE_URL=* ]] && continue
  [[ -n "$line" ]] && ARGS+=(--build-arg "$line")
done < <(grep -E '^NEXT_PUBLIC_' .env.local || true)
ARGS+=(--build-arg "NEXT_PUBLIC_SITE_URL=https://${DOMAIN:-mokawlon.com}")
# `--platform` because most Saudi VPS capacity is x86 while this may be built
# on an Apple Silicon machine; an arm64 image simply will not start there.
# `--secret` rather than `--build-arg` for the service account: a build arg is
# recorded in the image's history, a secret is not. It is needed at build time
# because `next build` prerenders the pages that read Firestore, and without it
# they are baked empty. See the Dockerfile.
#
# THE CONTEXT IS THE REPOSITORY ROOT, and the Dockerfile is named: public pages
# compile in the queries from `backend/core`, which a `webapp/` context cannot
# see. What the root context sends is an allowlist, `webapp/Dockerfile.dockerignore`.
#
# `DOCKER_BUILDKIT=1` because only BuildKit reads that allowlist; the legacy builder
# sends the whole repository. Today `--secret` happens to force BuildKit as well —
# the legacy builder rejects it, "unknown flag: --secret" (measured, Docker 29.3) —
# but that flag goes when the Firestore prerender does, and the allowlist must not
# go with it. Set here, not left to how this machine's Docker is configured.
# (`mokawlon-e6`.)
DOCKER_BUILDKIT=1 docker build --platform linux/amd64 -f "$WEBAPP/Dockerfile" -t mokawlon-web:ksa \
  --secret "id=firebase_sa,src=$SA" "${ARGS[@]}" "$ROOT"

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
  # Two blocks, not one. A single block covering both names asks for one
  # certificate covering both, which fails if either name does not resolve
  # here yet. Separate blocks let each name be certified independently, so a
  # cutover can be staged one hostname at a time. www redirects rather than
  # serving, because the apex is what every canonical URL in the build says.
  ssh "$HOST" "cat > /etc/caddy/Caddyfile <<CADDY
www.$DOMAIN {
  redir https://$DOMAIN{uri} permanent
}

$DOMAIN {
  # Neither Caddy nor the standalone Next server compresses on its own, and
  # nothing else in the chain does it now that Vercel's edge is gone: the
  # homepage was going out as 206 KB of HTML that gzips to 28 KB. Compression
  # belongs at the proxy, so it covers the JSON and the RSC payloads too.
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
CADDY
"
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
