#!/usr/bin/env bash
# منصة مقاولون — puts the new backend (Postgres, the object store, the API and the worker) on a test
# server, and updates it. The same command is the first install and every update after it.
#
#   backend/staging/deploy-staging.sh root@130.94.59.228
#   MKSTAGE_DIR=/some/dir DB_PORT=55701 STORE_PORT=55702 API_PORT=55703 backend/staging/deploy-staging.sh local
#
# `local` runs the identical steps against this machine's Docker (no ssh, no Caddy) — how the stack is
# proved before it goes anywhere.
#
# WHAT IT DOES, in order, and what each step leaves alone:
#   1. builds ONE image here, from a context of its own (never the repository), for linux/amd64;
#   2. ships it as a file with a checksum, not a pipe — a dying local daemon once truncated a piped image
#      and `docker load` called it "unexpected EOF" (docs/INFRASTRUCTURE.md);
#   3. first time only: creates the secrets ON the box, the store's certificate, the roles, the buckets;
#   4. applies the migrations (forward-only) through an ssh tunnel to the box's loopback-only Postgres;
#   5. swaps the API and the worker to the new image, remembering the old one for `rollback`;
#   6. first time or on change: adds the API and files hosts to the box's Caddyfile — validated first,
#      reloaded gracefully, between markers, with the original kept as Caddyfile.pre-mkstage;
#   7. checks the stack's own health, then the public name, then that the production site container is
#      the SAME container it was at the start.
#
# It never touches the `mokawlon` container, its image, or /opt/mokawlon.
set -euo pipefail

TARGET=${1:?usage: deploy-staging.sh <user@host | local> [--wipe-db]   (no default: it never guesses a server)}
shift
# --wipe-db: delete the database and the store's objects first, then rebuild from empty (every migration runs
# again). For when a migration that was already applied has been EDITED — node-pg-migrate matches by name and
# never re-runs it. It deletes EVERY agent's test data on the shared server, so say so before you run it.
WIPE=0
for opt in "$@"; do
  case "$opt" in
    --wipe-db) WIPE=1 ;;
    *) echo "unknown option: $opt" >&2; exit 2 ;;
  esac
done
# Who holds the lock, for the next person who meets it. MKSTAGE_WHO=<your session's name> makes it readable.
WHO=${MKSTAGE_WHO:-$(whoami)@$(hostname -s)}
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/.." && pwd)"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15)

if [ "$TARGET" = local ]; then
  LOCAL=1
  DIR=${MKSTAGE_DIR:?local mode needs MKSTAGE_DIR: a directory of yours}
  API_HOST=${API_HOST:-api.mkstage.test}
  FILES_HOST=${FILES_HOST:-files.mkstage.test}
  PLATFORM=()
  r()   { bash -c "$*"; }
  put() { cp "$1" "$2"; }
else
  LOCAL=0
  DIR=${MKSTAGE_DIR:-/opt/mkstage}
  ip=${TARGET#*@}
  # sslip.io answers any name that spells an address (api.130-94-59-228.sslip.io → 130.94.59.228), so a
  # test host needs no DNS record on the production zone. Override both to use a real name.
  API_HOST=${API_HOST:-api.${ip//./-}.sslip.io}
  FILES_HOST=${FILES_HOST:-files.${ip//./-}.sslip.io}
  PLATFORM=(--platform linux/amd64)
  r()   { ssh "${SSH_OPTS[@]}" "$TARGET" "$*"; }
  put() { scp -q "${SSH_OPTS[@]}" "$1" "$TARGET:$2"; }
fi
SITE_ORIGIN=${SITE_ORIGIN:-https://mokawlon.com}
box() { r "cd $DIR && bash box.sh $*"; }

command -v docker >/dev/null || { echo "docker is not installed here" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "the local docker daemon is not running" >&2; exit 1; }

TMP=$(mktemp -d)
TUNNEL_CTL=""
LOCK="$DIR/deploy.lock"
LOCKED=0
cleanup() {
  [ -n "$TUNNEL_CTL" ] && ssh -S "$TUNNEL_CTL" -O exit "$TARGET" >/dev/null 2>&1 || true
  # Only a lock THIS run took: a run that was refused must leave the holder's lock alone.
  [ "$LOCKED" = 1 ] && r "rm -rf $LOCK" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

step() { printf '\n==> %s\n' "$*"; }

# ONE DEPLOY AT A TIME. Several agents share this server and this script; two deploys at once would load images
# over each other, race the migrations on one database and restart the API under each other. `mkdir` is the
# atomic part: it succeeds for exactly one caller. A killed run (kill -9, a dropped connection) can leave the
# lock behind; the message says how to remove it, and says to be sure its holder is gone first.
r "mkdir -p $DIR"
if r "mkdir $LOCK 2>/dev/null"; then
  LOCKED=1
  r "echo '$WHO since $(date -u +%Y-%m-%dT%H:%M:%SZ)' > $LOCK/holder"
else
  echo "another deploy holds the lock: $(r "cat $LOCK/holder 2>/dev/null" || echo unknown)" >&2
  echo "wait for it. If you KNOW its holder is gone (a killed run), remove it:  ssh $TARGET rm -rf $LOCK" >&2
  exit 3
fi

# ---------------------------------------------------------------- the production site, before
PROD_BEFORE=""
if [ "$LOCAL" = 0 ]; then
  step "the production site container, before (it must be the same container at the end)"
  PROD_BEFORE=$(r "docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.State.Status}}' mokawlon" 2>/dev/null || echo "none")
  echo "    mokawlon: $PROD_BEFORE"
  r "docker compose version >/dev/null && df -BG --output=avail / | tail -1" | sed 's/^/    free disk: /'
fi

# ---------------------------------------------------------------- 1. build
step "building the image (context: api/package*.json, api/src, core — nothing else)"
# A clean tree is named by its commit alone: the same code is the same tag, and a box that already has it is not
# sent it again. A dirty tree is not the commit, so it gets a timestamp.
COMMIT="$(git -C "$BACKEND" rev-parse --short=8 HEAD)"
if [ -n "$(git -C "$BACKEND" status --porcelain -- api core 2>/dev/null)" ]; then
  TAG="${COMMIT}-dirty-$(date +%Y%m%d%H%M%S)"
else
  TAG="$COMMIT"
fi
CTX="$TMP/ctx"
mkdir -p "$CTX/api" "$CTX/core"
cp "$BACKEND/api/package.json" "$BACKEND/api/package-lock.json" "$CTX/api/"
cp -R "$BACKEND/api/src" "$CTX/api/src"
cp -R "$BACKEND/core/src" "$BACKEND/core/package.json" "$CTX/core/"
cp "$HERE/Dockerfile" "$CTX/Dockerfile"
docker build -q ${PLATFORM[@]+"${PLATFORM[@]}"} -t "mkstage-api:$TAG" "$CTX" >/dev/null
echo "    mkstage-api:$TAG"

# ---------------------------------------------------------------- 2. ship
r "mkdir -p $DIR"
if [ "$LOCAL" = 0 ] && r "docker image inspect mkstage-api:$TAG >/dev/null 2>&1"; then
  step "the target already has mkstage-api:$TAG; not sending it again"
elif [ "$LOCAL" = 0 ]; then
  step "shipping the image"
  docker save "mkstage-api:$TAG" | gzip > "$TMP/api.tar.gz"
  want=$(shasum -a 256 "$TMP/api.tar.gz" | cut -d' ' -f1)
  put "$TMP/api.tar.gz" "$DIR/api.tar.gz"
  got=$(r "sha256sum $DIR/api.tar.gz | cut -d' ' -f1")
  [ "$want" = "$got" ] || { echo "checksum differs after the copy ($want vs $got); nothing was loaded" >&2; exit 1; }
  r "gunzip -c $DIR/api.tar.gz | docker load >/dev/null && rm -f $DIR/api.tar.gz"
  echo "    loaded, sha256 $want"
fi
# The object store image is built once from source (Dockerfile.store) and shipped only if the target lacks it:
# there is no registry copy to pull (see the header of that file).
STORE_IMAGE=mkstage-store:minio-2025-09-07
if ! r "docker image inspect $STORE_IMAGE >/dev/null 2>&1"; then
  step "the object store image ($STORE_IMAGE) is not on the target"
  if ! docker image inspect "$STORE_IMAGE" >/dev/null 2>&1; then
    echo "    building it from source for ${PLATFORM[*]:-this machine}"
    mkdir -p "$TMP/storectx" && cp "$HERE/Dockerfile.store" "$TMP/storectx/Dockerfile"
    docker build -q ${PLATFORM[@]+"${PLATFORM[@]}"} -t "$STORE_IMAGE" "$TMP/storectx" >/dev/null
  fi
  if [ "$LOCAL" = 0 ]; then
    docker save "$STORE_IMAGE" | gzip > "$TMP/store.tar.gz"
    want=$(shasum -a 256 "$TMP/store.tar.gz" | cut -d' ' -f1)
    put "$TMP/store.tar.gz" "$DIR/store.tar.gz"
    got=$(r "sha256sum $DIR/store.tar.gz | cut -d' ' -f1")
    [ "$want" = "$got" ] || { echo "store image: checksum differs after the copy; nothing was loaded" >&2; exit 1; }
    r "gunzip -c $DIR/store.tar.gz | docker load >/dev/null && rm -f $DIR/store.tar.gz"
    echo "    loaded, sha256 $want"
  fi
fi
put "$HERE/compose.yml" "$DIR/compose.yml"
put "$HERE/gen-env.sh" "$DIR/gen-env.sh"
put "$HERE/box.sh" "$DIR/box.sh"
put "$BACKEND/infra/scripts/store-buckets.sh" "$DIR/store-buckets.sh"

# ---------------------------------------------------------------- 3. first-time state
step "secrets, certificate, data services"
box env "$API_HOST" "$FILES_HOST" "$SITE_ORIGIN"
box certs
if r "test -f $DIR/image.env"; then r "cp $DIR/image.env $DIR/image.env.prev"; fi
r "echo MKSTAGE_API_IMAGE=mkstage-api:$TAG > $DIR/image.env"
if [ "$WIPE" = 1 ]; then
  step "WIPING the database and the store (every test account, advert and upload on the server); secrets and certificate are kept"
  box wipe-data
fi
box up-data

if [ "$(box roles-exist | tr -d '[:space:]')" = "0" ]; then
  step "first time: bootstrap (superuser), role passwords, buckets"
  r "cd $DIR && bash box.sh bootstrap" < "$BACKEND/db/sql/bootstrap.sql"
  box store-buckets < "$BACKEND/infra/scripts/store-buckets.sh"
fi
box passwords

# ---------------------------------------------------------------- 4. migrations
step "migrations (forward-only; mokawlon_owner)"
OWNER_PW=$(box secret PG_OWNER_PASSWORD | tr -d '[:space:]')
if [ "$LOCAL" = 1 ]; then
  DB_HOSTPORT="127.0.0.1:${DB_PORT:?local mode needs DB_PORT}"
else
  LPORT=$((56000 + RANDOM % 900))
  TUNNEL_CTL="$TMP/tunnel.ctl"
  ssh "${SSH_OPTS[@]}" -o ExitOnForwardFailure=yes -M -S "$TUNNEL_CTL" -fN -L "127.0.0.1:$LPORT:127.0.0.1:${DB_PORT:-5433}" "$TARGET"
  DB_HOSTPORT="127.0.0.1:$LPORT"
fi
( cd "$BACKEND/db" && DATABASE_URL="postgres://mokawlon_owner:$OWNER_PW@$DB_HOSTPORT/mokawlon" npm run --silent migrate )

if [ "$(box countries | tr -d '[:space:]')" = "0" ]; then
  step "reference seed (countries, regions, cities, districts, …)"
  r "cd $DIR && bash box.sh seed" < "$BACKEND/db/seeds/0010_reference.sql"
fi

# A statement the shared server needs after its database exists (and again after every --wipe-db) lives in
# after-migrate.sql beside this script. It runs on EVERY deploy, as the owner role, so it must be idempotent.
if [ -f "$HERE/after-migrate.sql" ]; then
  step "after-migrate.sql (runs on every deploy; must be idempotent)"
  r "cd $DIR && bash box.sh seed" < "$HERE/after-migrate.sql"
fi

# ---------------------------------------------------------------- 5. swap
step "starting the API and the worker on mkstage-api:$TAG"
box up-app
box wait-api

# ---------------------------------------------------------------- 6. caddy
if [ "$LOCAL" = 0 ]; then
  step "Caddy: $API_HOST and $FILES_HOST (existing sites untouched)"
  # /_version: what runs here, readable without ssh. Served by Caddy itself, so it needs no app code and answers
  # even when the API is down. Public by design on a test server; it holds no secret (a tag, a sha, a migration).
  safe() { printf '%s' "$1" | tr -cd 'A-Za-z0-9@._:+ /-'; }
  LAST=$(box last-migration | tr -d '\r' | head -1)
  VERSION="image=mkstage-api:$TAG commit=$(git -C "$BACKEND" rev-parse HEAD) migrations=$(safe "$LAST") deployed=$(date -u +%Y-%m-%dT%H:%M:%SZ) by=$(safe "$WHO")"
  if [ -n "${MKSTAGE_NOTE:-}" ]; then VERSION="$VERSION note=$(safe "$MKSTAGE_NOTE")"; fi
  {
    printf '%s {\n\tencode zstd gzip\n\thandle /_version {\n\t\theader Content-Type "text/plain; charset=utf-8"\n\t\trespond "%s" 200\n\t}\n\thandle {\n\t\treverse_proxy 127.0.0.1:%s\n\t}\n}\n\n' "$API_HOST" "$VERSION" "${API_PORT:-3001}"
    sh "$BACKEND/infra/scripts/caddyfile-for.sh" "$FILES_HOST" 127.0.0.1 < "$BACKEND/infra/caddy/Caddyfile.store" \
      | sed "s|127\.0\.0\.1:9000|127.0.0.1:${STORE_PORT:-9000}|g"
  } > "$TMP/caddy-snippet"
  put "$TMP/caddy-snippet" "$DIR/caddy-snippet"
  box caddy-install

  step "the public name (a first certificate can take a minute)"
  ok=0
  for _ in $(seq 1 45); do
    if out=$(curl -fsS --max-time 8 "https://$API_HOST/health" 2>/dev/null); then ok=1; echo "    https://$API_HOST/health → $out"; break; fi
    sleep 4
  done
  [ "$ok" = 1 ] || echo "    no answer from https://$API_HOST yet — see 'journalctl -u caddy' on the box; the stack itself is healthy"

  step "the production site container, after"
  PROD_AFTER=$(r "docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.State.Status}}' mokawlon" 2>/dev/null || echo "none")
  echo "    mokawlon: $PROD_AFTER"
  if [ "$PROD_BEFORE" = "$PROD_AFTER" ]; then echo "    SAME container, untouched."; else echo "    !! DIFFERENT from before — look at it now" >&2; exit 1; fi
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://mokawlon.com/ || true)
  echo "    https://mokawlon.com/ → HTTP $code"
fi

printf '\nDONE. image mkstage-api:%s · API https://%s · files https://%s\n' "$TAG" "$API_HOST" "$FILES_HOST"
printf 'Sign-in codes: ssh %s docker logs mkstage-api   ·   back one version: ssh %s "cd %s && bash box.sh rollback"\n' "$TARGET" "$TARGET" "$DIR"
