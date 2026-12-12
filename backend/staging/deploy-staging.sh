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
#   5. swaps the API and the worker to the new image, remembering the old one for `rollback`, and starts the nightly
#      database copy (backup.sh) if it is not running;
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
# Fixed default, never the login and machine name: this text is published by /_version.
WHO=${MKSTAGE_WHO:-unspecified}
HERE="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$(cd "$HERE/.." && pwd)"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15)

if [ "$TARGET" = local ]; then
  LOCAL=1
  DIR=${MKSTAGE_DIR:?local mode needs MKSTAGE_DIR: a directory of yours}
  API_HOST=${API_HOST:-api.mkstage.test}
  FILES_HOST=${FILES_HOST:-files.mkstage.test}
  # Your own machine: sign-in codes go to the API's log unless you say otherwise. Read only when the .env is first made.
  export OTP_SENDER=${OTP_SENDER:-log}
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
  # The live site shares this machine: refuse to start a deploy when memory is already short.
  AVAIL=$(r "awk '/MemAvailable/{print int(\$2/1024)}' /proc/meminfo")
  echo "    memory available: ${AVAIL} MB (floor ${MKSTAGE_MIN_AVAIL_MB:-400})"
  if [ "${AVAIL:-0}" -lt "${MKSTAGE_MIN_AVAIL_MB:-400}" ]; then echo "refusing: less memory available than the floor; the live site is on this machine" >&2; exit 5; fi
fi

# ---------------------------------------------------------------- the push key, before
# The worker sends real notifications with a service account read from a FILE in the stack directory (compose.yml,
# worker: secrets/fcm-service-account.json, mounted with no fallback). A target without it would lose its worker
# half-way through the swap, so refuse here, before anything is built or changed. Only the file's presence and
# size are read, never its contents. (Owner, 12 Nov 2026: «notifications are not working».)
if /usr/bin/grep -q 'secrets/fcm-service-account.json' "$HERE/compose.yml" && ! r "test -s $DIR/secrets/fcm-service-account.json"; then
  echo "refusing: $DIR/secrets/fcm-service-account.json is missing or empty on the target; the worker reads its push key from it (README «Push notifications»)." >&2
  exit 6
fi

# ---------------------------------------------------------------- 1. build
step "building the image (context: api/package*.json, api/src, core — nothing else)"
# A clean tree is named by its commit alone: the same code is the same tag, and a box that already has it is not
# sent it again. A dirty tree is not the commit, so it gets a timestamp.
COMMIT="$(git -C "$BACKEND" rev-parse --short=8 HEAD)"
# The migrations and after-migrate.sql also come from THIS tree and are applied to a long-lived shared database
# (node-pg-migrate matches by name: the same name with other content later is silent divergence, and a file under
# a lower number is refused with --wipe-db as the only remedy). So what ships to the database is held to two rules:
# it is committed, and it is on origin (README "Rules of the shared database"). The files this script feeds to the
# database are exactly these: db/migrations (npm run migrate), db/sql (bootstrap.sql), db/seeds/0010_reference.sql
# (box seed, on an empty countries table or when the file changed) and staging/after-migrate.sql (box hook); a dirty db TEST does not stop a
# deploy. (general, round 2: F1, F1b, nit; gen4, round 2: F1 the seed.)
DBSHIP="db/migrations db/sql db/seeds/0010_reference.sql staging/after-migrate.sql"
# shellcheck disable=SC2086
if [ -n "$(git -C "$BACKEND" status --porcelain -- $DBSHIP 2>/dev/null)" ] && [ "${MKSTAGE_ALLOW_DIRTY_DB:-0}" != 1 ]; then
  echo "refusing: what ships to the database has uncommitted changes — an unpushed migration would be applied to the SHARED database under a clean-looking version." >&2
  echo "Commit it, or run with MKSTAGE_ALLOW_DIRTY_DB=1 if you mean it." >&2
  exit 4
fi
if [ "${MKSTAGE_ALLOW_UNPUSHED_DB:-0}" != 1 ]; then
  if ! git -C "$BACKEND" fetch -q origin backend-migration 2>/dev/null; then
    echo "refusing: could not fetch origin/backend-migration to check which migrations are not pushed yet (MKSTAGE_ALLOW_UNPUSHED_DB=1 skips the check)." >&2
    exit 4
  fi
  # --no-renames: with rename detection on (git's default) a committed renumber of a pushed migration (0403 -> 0404 after
  # a collision) is status R and the A/M filter drops it, so the deploy would pass. (gen4, round 2: F2.)
  # shellcheck disable=SC2086
  UNPUSHED=$(git -C "$BACKEND" diff --no-renames --name-only --diff-filter=AM origin/backend-migration...HEAD -- $DBSHIP 2>/dev/null) || {
    echo "refusing: could not compare HEAD with origin/backend-migration (no common ancestor, or the ref is missing); MKSTAGE_ALLOW_UNPUSHED_DB=1 skips the check." >&2
    exit 4
  }
  if [ -n "$UNPUSHED" ]; then
    echo "refusing: these files reach the SHARED database and are not on origin/backend-migration yet:" >&2
    printf '  %s\n' $UNPUSHED >&2
    echo "Migrations apply in number order and a number below an applied one is refused (--wipe-db deletes everybody's accounts)." >&2
    echo "Push first. If you are the author who holds that number and told the others, MKSTAGE_ALLOW_UNPUSHED_DB=1 deploys it anyway." >&2
    exit 4
  fi
fi
if [ -n "$(git -C "$BACKEND" status --porcelain -- api core db staging 2>/dev/null)" ]; then
  TAG="${COMMIT}-dirty-$(date +%Y%m%d%H%M%S)"
else
  TAG="$COMMIT"
fi
CTX="$TMP/ctx"
mkdir -p "$CTX/api" "$CTX/core"
# TRACKED files only: a stray .env or .pem left in api/src must not reach an image, and an untracked new source file
# would be silently missing from it, so that stops the deploy instead.
# Read the whole list into a variable first: `... | grep -q` quits at the first match, git then dies of SIGPIPE, and under
# pipefail the test reads false, so a few hundred untracked files slipped through. (mokawlon-25, round 2: N1, measured.)
UNTRACKED=$(git -C "$BACKEND" status --porcelain -- api core 2>/dev/null | /usr/bin/grep '^??' || true)
if [ -n "$UNTRACKED" ]; then
  echo "refusing: untracked files under backend/api or backend/core (git add them, or remove them):" >&2
  echo "$UNTRACKED" >&2
  exit 4
fi
( cd "$BACKEND" && git ls-files -z -- api/package.json api/package-lock.json api/src core/src core/package.json | tar -cf - --null -T - ) | tar -xf - -C "$CTX"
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
put "$HERE/backup.sh" "$DIR/backup.sh"
put "$BACKEND/infra/scripts/store-buckets.sh" "$DIR/store-buckets.sh"

# ---------------------------------------------------------------- 3. first-time state
step "secrets, certificate, data services"
box env "$API_HOST" "$FILES_HOST" "$SITE_ORIGIN"
# THE CODE SENDER, before anything starts (legal issue 31c, 12 Dec 2026). compose.yml requires OTP_SENDER (it used to default
# to `log`), and `log` writes every sign-in code with its phone number into the API's log: right on your own machine, wrong on
# a server, where anyone who can read the log can sign in as anyone. Only the variable's value is read, and it is no secret.
OTPS_ENV=$(box secret OTP_SENDER 2>/dev/null | tr -d '[:space:]"'"'" || true)
if [ -z "$OTPS_ENV" ]; then
  echo "refusing: OTP_SENDER is not set in $DIR/.env. A server sends codes with appsenders (APPSENDER_APP_KEY and APPSENDER_AUTH_KEY beside it); log is for your own machine." >&2
  exit 7
fi
if [ "$OTPS_ENV" = log ] && [ "$LOCAL" = 0 ] && [ "${MKSTAGE_ALLOW_CODE_LOG:-0}" != 1 ]; then
  echo "refusing: OTP_SENDER=log on a server writes every sign-in code and its phone number into the API's log. Set appsenders in $DIR/.env, or run with MKSTAGE_ALLOW_CODE_LOG=1 if you mean it." >&2
  exit 7
fi
box certs
if r "test -f $DIR/image.env"; then r "cp $DIR/image.env $DIR/image.env.prev"; fi
r "echo MKSTAGE_API_IMAGE=mkstage-api:$TAG > $DIR/image.env"
if [ "$WIPE" = 1 ]; then
  step "WIPING the database and the store (every test account, advert and upload on the server); secrets and certificate are kept"
  box wipe-data
fi
box up-data

FIRST=0
if [ "$(box roles-exist | tr -d '[:space:]')" = "0" ]; then FIRST=1; fi
# bootstrap.sql runs on EVERY deploy, not only when the first role is missing: it is not one transaction, so a first
# run that was cut leaves the roles and none of the event trigger or role settings at its end, and a check keyed on
# the first thing it creates would never run it again. Verified safe to repeat on a fully migrated database (general,
# 11 Nov: every ACL, role setting and trigger identical before and after, bar the trigger function revoking PUBLIC
# from itself). It also lets a later change to the role settings reach the box without a wipe.
step "bootstrap (superuser; safe to repeat) and role passwords"
r "cd $DIR && bash box.sh bootstrap" < "$BACKEND/db/sql/bootstrap.sql"
if [ "$FIRST" = 1 ]; then
  step "first time: buckets"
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

# The reference seed runs on an empty database AND whenever the file changed since it last ran here: its rows are upserts, so a
# catalogue push (new spec fields, new options) reaches the shared server with its deploy. Until 12 Nov it ran on an empty database
# only, and 41ac246c's new questions were refused by the server until the deployer applied the seed by hand (phone, 12 Nov).
SEED_FILE="$BACKEND/db/seeds/0010_reference.sql"
SEED_SUM=$(git -C "$BACKEND" hash-object "$SEED_FILE")
SEED_WHY=""
if [ "$(box countries | tr -d '[:space:]')" = "0" ]; then SEED_WHY="the database is empty"
elif [ "$(box seed-sum | tr -d '[:space:]')" != "$SEED_SUM" ]; then SEED_WHY="the file changed since it last ran here"
fi
if [ -n "$SEED_WHY" ]; then
  step "reference seed (countries, regions, cities, districts, spec fields, …): $SEED_WHY"
  r "cd $DIR && bash box.sh seed" < "$SEED_FILE"
  box seed-sum-set "$SEED_SUM"
else
  step "reference seed: unchanged since it last ran here (${SEED_SUM:0:8}), not run"
fi

# A statement the shared server needs after its database exists (and again after every --wipe-db) lives in
# after-migrate.sql beside this script. It runs on EVERY deploy, as the owner role, so it must be idempotent.
if [ -f "$HERE/after-migrate.sql" ]; then
  step "after-migrate.sql (runs on every deploy; must be idempotent)"
  box hook < "$HERE/after-migrate.sql"
fi

# ---------------------------------------------------------------- 5. swap
step "starting the API and the worker on mkstage-api:$TAG, and the nightly database copy"
box up-app
box wait-api

# ---------------------------------------------------------------- 6. caddy
if [ "$LOCAL" = 0 ]; then
  step "Caddy: $API_HOST and $FILES_HOST (existing sites untouched)"
  # /_version: what runs here, readable without ssh. Served by Caddy itself, so it needs no app code and answers
  # even when the API is down. Public by design on a test server; it holds no secret (a tag, a sha, a migration).
  safe() { printf '%s' "$1" | tr -cd 'A-Za-z0-9@._:+ /-'; }
  LAST=$(box last-migration | tr -d '\r' | head -1)
  VERSION="image=mkstage-api:$TAG commit=$(git -C "$BACKEND" rev-parse HEAD) migrations-tree=$(git -C "$BACKEND" rev-parse HEAD:backend/db/migrations) migrations=$(safe "$LAST") deployed=$(date -u +%Y-%m-%dT%H:%M:%SZ) by=$(safe "$WHO")"
  if [ -n "${MKSTAGE_NOTE:-}" ]; then VERSION="$VERSION note=$(safe "$MKSTAGE_NOTE")"; fi
  # The text lives in a FILE that Caddy serves, so the Caddy snippet below does not change between deploys and
  # production's Caddy is reloaded only on the first install or when a host changes.
  printf '%s\n' "$VERSION" > "$TMP/version.txt"
  # In its OWN directory: the handle below serves one fixed file from `pub`, so no later edit to it can put the
  # stack directory (which holds .env) within reach of a request. (gen4, round 2.)
  r "mkdir -p $DIR/pub && chmod 755 $DIR/pub && rm -f $DIR/version.txt"
  put "$TMP/version.txt" "$DIR/pub/version.txt"
  r "chmod 644 $DIR/pub/version.txt"
  {
    printf '%s {\n\tencode zstd gzip\n\thandle /_version {\n\t\troot * %s\n\t\trewrite * /version.txt\n\t\theader Cache-Control "no-store"\n\t\tfile_server\n\t}\n\thandle {\n\t\treverse_proxy 127.0.0.1:%s\n\t}\n}\n\n' "$API_HOST" "$DIR/pub" "${API_PORT:-3001}"
    sh "$BACKEND/infra/scripts/caddyfile-for.sh" "$FILES_HOST" 127.0.0.1 < "$BACKEND/infra/caddy/Caddyfile.store" \
      | sed "s|127\.0\.0\.1:9000|127.0.0.1:${STORE_PORT:-9000}|g"
    # The store is sent the Host the client sent by Caddyfile.store ITSELF (`header_up Host {http.request.hostport}` in both
    # reverse_proxy blocks; gen4, 12 Nov): MEASURED 11 Nov, Caddy v2.11.4 otherwise sends the upstream's own address and every
    # presigned request fails with SignatureDoesNotMatch. This script used to add that line with an awk; it no longer does, so
    # each files block carries exactly ONE `header_up Host`.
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
  r "free -m | sed -n 2p" | sed 's/^/    memory after (total used free shared cache available): /'
  if [ "$PROD_BEFORE" = "$PROD_AFTER" ]; then echo "    SAME container, untouched."; else echo "    !! DIFFERENT from before — look at it now" >&2; exit 1; fi
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://mokawlon.com/ || true)
  echo "    https://mokawlon.com/ → HTTP $code"
fi

printf '\nDONE. image mkstage-api:%s · app API_URL https://%s/api/v1 · files https://%s\n' "$TAG" "$API_HOST" "$FILES_HOST"
# What the RUNNING container was given, not what the .env file says: compose strips quotes (OTP_SENDER="log" is log), the file
# reader keeps them. (mokawlon-25, round 2: N4.)
OTPS=$(r "docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' mkstage-api" 2>/dev/null | sed -n 's/^OTP_SENDER=//p' | tr -d '[:space:]' || true)
if [ "${OTPS:-log}" = log ]; then
  printf 'Sign-in codes (OTP_SENDER=log): ssh %s docker logs --tail 5 mkstage-api\n' "$TARGET"
else
  printf 'Sign-in codes: real WhatsApp messages (OTP_SENDER=%s); they are NOT in the log\n' "$OTPS"
fi
printf 'Back one version: ssh %s "cd %s && bash box.sh rollback"\n' "$TARGET" "$DIR"
NEWEST=$(r "cd $DIR && ls -1 backups 2>/dev/null | grep -E '^mokawlon-[0-9]{8}T[0-9]{6}Z[.]dump\$' | sort | tail -1" 2>/dev/null || true)
printf 'Nightly database copy: %s (list: bash box.sh backups; prove one restores: bash box.sh backup-check)\n' "${NEWEST:-none kept yet}"
