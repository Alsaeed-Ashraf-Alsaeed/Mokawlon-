#!/usr/bin/env bash
# منصة مقاولون — a local object store of your own, for U1/U2 (59c). Destroys and rebuilds the
# container it made, like backend/db/sql/dev-up.sh, and refuses one it did not.
#
#   CONTAINER=<a name of yours> PORT=<a free port> ./scripts/store-dev-up.sh
#
# TWO BUCKETS, as production (s3-store.ts): `public`, which only ever holds public images U2 has
# checked; `private`, readable by nobody but a signature, for everything else.
#
# WHAT ANONYMOUS MAY DO IS ONE ACTION: GetObject, on `public/*`. Not `mc anonymous set download`,
# which grants ListBucket as well — measured: with it, an anonymous GET of `/public/` answered 200
# and the name of every public image, a photo on a rejected or a withdrawn listing included, whose
# only protection is that its name cannot be guessed.
#
# `incoming/` EXPIRES ON ITS OWN, after a day. A public image's PUT URL stays good for minutes after
# U2 has moved the bytes out, and a second PUT then lands in `incoming/` with no unfinished row for
# the sweep (0231) to find — write-once cannot stop it, the key is empty again. Nothing belongs in
# `incoming/` for a day: U2 moves a checked photo at once, and the sweep takes an unfinished one
# after an hour.
#
# THE IMAGE IS PINNED BY DIGEST, and from quay.io: Docker Hub no longer serves `minio/minio` (pull
# access denied, measured 24 Sep 2026), and MinIO stopped publishing images for its free edition in
# late 2025 — RELEASE.2025-09-07T16-13-09Z, below, is the last there. A tag can be moved; a digest
# cannot. Which store the Riyadh box runs is the owner's to decide; this script only needs A store
# that checks signed headers, and `s3-store.store.test.ts` is what shows a candidate does.
set -euo pipefail
: "${CONTAINER:?CONTAINER is required: the name of a container of your own, which this script destroys and rebuilds}"
: "${PORT:?PORT is required: a free port for that container}"
IMAGE=${IMAGE:-quay.io/minio/minio@sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e}
ACCESS=${STORE_ACCESS_KEY_ID:-mkdevaccess}
SECRET=${STORE_SECRET_ACCESS_KEY:-mkdevsecret123}
LABEL=mokawlon-devup-store

if [ -n "$(docker ps -aq --filter "name=^${CONTAINER}$")" ] \
   && [ "$(docker inspect -f "{{index .Config.Labels \"$LABEL\"}}" "$CONTAINER" 2>/dev/null)" != "1" ]; then
  echo "refusing to reset '$CONTAINER': it exists and this script did not create it." >&2
  exit 1
fi

echo "==> resetting $CONTAINER"
docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" --label "$LABEL=1" \
  -e MINIO_ROOT_USER="$ACCESS" -e MINIO_ROOT_PASSWORD="$SECRET" \
  -p "127.0.0.1:$PORT:9000" "$IMAGE" server /data >/dev/null

printf '==> waiting for the store'
for _ in $(seq 1 60); do
  curl -fs "http://127.0.0.1:$PORT/minio/health/live" >/dev/null 2>&1 && break
  printf '.'; sleep 1
done
echo " up"

docker exec "$CONTAINER" mc alias set local http://127.0.0.1:9000 "$ACCESS" "$SECRET" >/dev/null
docker exec "$CONTAINER" mc mb --ignore-existing local/public local/private >/dev/null
# GetObject on the public bucket and nothing else; the private bucket keeps the default: nothing.
docker exec -i "$CONTAINER" sh -c 'cat > /tmp/public-read.json' <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"AWS":["*"]},"Action":["s3:GetObject"],"Resource":["arn:aws:s3:::public/*"]}]}
JSON
docker exec "$CONTAINER" mc anonymous set-json /tmp/public-read.json local/public >/dev/null
docker exec "$CONTAINER" mc ilm rule add --prefix incoming/ --expire-days 1 local/private >/dev/null
echo "==> buckets: $(docker exec "$CONTAINER" mc ls local | awk '{print $NF}' | tr '\n' ' ')"
echo
# TWO NAMES FOR ONE STORE, as production has two addresses for it: the API talks to STORE_ENDPOINT
# (wg0 there), and every URL it signs names STORE_PUBLIC_BASE (files.mokawlon.com there). One name
# for both would pass a URL signed for the wrong host.
echo "  STORE_ENDPOINT=http://127.0.0.1:$PORT STORE_ACCESS_KEY_ID=$ACCESS STORE_SECRET_ACCESS_KEY=$SECRET \\"
echo "  STORE_PUBLIC_BASE=http://localhost:$PORT STORE_ALLOW_HTTP=1 STORE_PRIVATE_BUCKET=private"
