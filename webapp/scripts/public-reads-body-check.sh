#!/usr/bin/env bash
# منصة مقاولون — build the website image, run it reading Postgres, and read what a
# visitor receives (5g). See public-reads-body-check.mjs for what is checked and why.
#
#   DB_PORT=<your dev-up port> WEB_PORT=<a free port> ./webapp/scripts/public-reads-body-check.sh
#
# Needs a database built by backend/db/sql/dev-up.sh (roles with password `dev`). It
# SEEDS that database, so point it only at one of your own.
#
# SAFE BESIDE OTHER SESSIONS, the way dev-up.sh is (`mokawlon-47`). The image and the
# container are named after YOUR database port, labelled, and removed only if they carry
# the label; a name that exists without it is refused, never removed. No default web
# port, and the build log is a file of this run's own.
set -euo pipefail
: "${DB_PORT:?DB_PORT is required: the port of YOUR dev-up database, which this seeds}"
: "${WEB_PORT:?WEB_PORT is required: a free port for the website container}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LABEL=mokawlon-bodycheck
IMAGE="mokawlon-web:bodycheck-$DB_PORT"
NAME="mk-web-bodycheck-$DB_PORT"
LOG="$(mktemp -t bodycheck-build)"
# A fresh value for the fixture AND for the build's prerender step: the build is cached by
# source, so without it an unchanged commit reuses a prerender of another database.
NONCE="$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
export BODYCHECK_NONCE="$NONCE"

ours() { [ "$(docker inspect -f "{{index .Config.Labels \"$LABEL\"}}" "$1" 2>/dev/null)" = "1" ]; }
for thing in "$NAME" "$IMAGE"; do
  if docker inspect "$thing" >/dev/null 2>&1 && ! ours "$thing"; then
    echo "refusing: '$thing' exists and this script did not create it; nothing changed" >&2
    exit 1
  fi
done
cleanup() {
  if ours "$NAME"; then docker rm -f "$NAME" >/dev/null 2>&1 || true; fi
  if ours "$IMAGE"; then docker rmi "$IMAGE" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT
cleanup

echo "==> run $NONCE: seeding the fixture into 127.0.0.1:$DB_PORT"
IDS="$(cd "$ROOT/webapp" && OWNER_URL="postgres://mokawlon_owner:dev@127.0.0.1:$DB_PORT/mokawlon" \
  node scripts/public-reads-body-check.mjs seed | tail -1)"

echo "==> building $IMAGE for postgres mode, prerendering from the database (log: $LOG)"
export BODYCHECK_BUILD_DATABASE_URL="postgres://mokawlon_app:dev@host.docker.internal:$DB_PORT/mokawlon"
# PLACEHOLDER Firebase web settings, never real ones: the browser SDK refuses to
# initialise with an empty key and pages that import it fail to prerender. Nothing
# here talks to Firebase; the check reads the Postgres pages.
DOCKER_BUILDKIT=1 docker build -f "$ROOT/webapp/Dockerfile" -t "$IMAGE" --label "$LABEL=1" \
  --build-arg NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyBODYCHECK-placeholder-not-a-key \
  --build-arg NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=bodycheck.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_PROJECT_ID=bodycheck-placeholder \
  --build-arg NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=bodycheck-placeholder.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=000000000000 \
  --build-arg NEXT_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:0000000000000000 \
  --build-arg NEXT_PUBLIC_SITE_URL=http://127.0.0.1 \
  --build-arg MOKAWLON_PUBLIC_READS=postgres \
  --build-arg PRERENDER_NONCE="$NONCE" \
  --secret id=database_url,env=BODYCHECK_BUILD_DATABASE_URL \
  "$ROOT" >"$LOG" 2>&1 \
  || { tail -40 "$LOG"; exit 1; }
if grep -q 'npm run build' "$LOG" && grep -A1 'npm run build' "$LOG" | grep -q CACHED; then
  echo "refusing: the prerender step came from the build cache, so it did not read this database" >&2
  exit 1
fi

echo "==> starting it in postgres mode, as the app role"
docker run -d --name "$NAME" --label "$LABEL=1" -p "127.0.0.1:$WEB_PORT:3000" \
  -e MOKAWLON_PUBLIC_READS=postgres \
  -e DATABASE_URL="postgres://mokawlon_app:dev@host.docker.internal:$DB_PORT/mokawlon" \
  "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  curl -fsS -o /dev/null "http://127.0.0.1:$WEB_PORT/robots.txt" 2>/dev/null && break
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" != "true" ]; then docker logs "$NAME"; exit 1; fi
  sleep 1
done

echo "==> reading the pages"
status=0
(cd "$ROOT/webapp" && BASE_URL="http://127.0.0.1:$WEB_PORT" FIXTURE_IDS="$IDS" \
  node scripts/public-reads-body-check.mjs check) || status=$?
if [ "$status" -ne 0 ]; then echo "==> container log (tail)"; docker logs --tail 60 "$NAME"; fi
rm -f "$LOG"
exit "$status"
