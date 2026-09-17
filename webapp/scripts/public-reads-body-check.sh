#!/usr/bin/env bash
# منصة مقاولون — build the website image, run it reading Postgres, and read what a
# visitor receives (5g). See public-reads-body-check.mjs for what is checked and why.
#
#   DB_PORT=<your dev-up port> ./webapp/scripts/public-reads-body-check.sh
#
# Needs a database built by backend/db/sql/dev-up.sh (roles with password `dev`). It
# SEEDS that database, so point it only at one of your own. It removes the container
# and the image it created, by name, whatever the outcome.
set -euo pipefail
: "${DB_PORT:?DB_PORT is required: the port of YOUR dev-up database, which this seeds}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IMAGE=mokawlon-web:bodycheck
NAME=mk-web-bodycheck
WEB_PORT=${WEB_PORT:-34910}

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker rmi "$IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> seeding the fixture into 127.0.0.1:$DB_PORT"
IDS="$(cd "$ROOT/webapp" && OWNER_URL="postgres://mokawlon_owner:dev@127.0.0.1:$DB_PORT/mokawlon" \
  node scripts/public-reads-body-check.mjs seed | tail -1)"

echo "==> building $IMAGE for postgres mode, prerendering from the database (no Firebase secret)"
export BODYCHECK_BUILD_DATABASE_URL="postgres://mokawlon_app:dev@host.docker.internal:$DB_PORT/mokawlon"
# PLACEHOLDER Firebase web settings, never real ones: the browser SDK refuses to
# initialise with an empty key and pages that import it fail to prerender. Nothing
# here talks to Firebase; the check reads the Postgres pages.
DOCKER_BUILDKIT=1 docker build -f "$ROOT/webapp/Dockerfile" -t "$IMAGE" \
  --build-arg NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyBODYCHECK-placeholder-not-a-key \
  --build-arg NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=bodycheck.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_PROJECT_ID=bodycheck-placeholder \
  --build-arg NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=bodycheck-placeholder.invalid \
  --build-arg NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=000000000000 \
  --build-arg NEXT_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:0000000000000000 \
  --build-arg NEXT_PUBLIC_SITE_URL=http://127.0.0.1 \
  --build-arg MOKAWLON_PUBLIC_READS=postgres \
  --secret id=database_url,env=BODYCHECK_BUILD_DATABASE_URL \
  "$ROOT" >/tmp/bodycheck-build.log 2>&1 \
  || { tail -40 /tmp/bodycheck-build.log; exit 1; }

echo "==> starting it in postgres mode, as the app role"
docker run -d --name "$NAME" -p "127.0.0.1:$WEB_PORT:3000" \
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
exit "$status"
