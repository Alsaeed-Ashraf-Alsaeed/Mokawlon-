#!/usr/bin/env bash
# منصة مقاولون — a local object store of your own, for U1/U2 (59c). Destroys and rebuilds the
# container it made, like backend/db/sql/dev-up.sh, and refuses one it did not.
#
#   CONTAINER=<a name of yours> PORT=<a free port> ./scripts/store-dev-up.sh
#
# For the production shape (backend/infra/scripts/test/store-proxy.test.sh uses both):
#   TLS=1 CERTS=<a directory of yours>   the S3 API over https, with a certificate made there —
#                                        `public.crt` is what NODE_EXTRA_CA_CERTS names, as the
#                                        API names the store box's own on the web box
#   NETWORK=<a docker network>           joined, so a proxy container reaches it by name
#
# WHAT THE STORE IS GIVEN is backend/infra/scripts/store-buckets.sh — the buckets, the one thing
# anonymous may do, the incoming/ expiry, and the API's own user — the same lines the store box
# runs (59e). And WHAT THIS PRINTS are that user's credentials, never the root ones: the tests run
# with exactly what the API holds, so a permission the API lacks fails here and not in Riyadh.
#
# THE IMAGE IS PINNED BY DIGEST, and from quay.io: Docker Hub no longer serves `minio/minio` (pull
# access denied, measured 24 Sep 2026), and MinIO stopped publishing images for its free edition in
# late 2025 — RELEASE.2025-09-07T16-13-09Z, below, is the last there. A tag can be moved; a digest
# cannot. Which store the Riyadh box runs is the owner's to decide; this script only needs A store
# that checks signed headers, and `s3-store.store.test.ts` is what shows a candidate does.
set -euo pipefail
: "${CONTAINER:?CONTAINER is required: the name of a container of your own, which this script destroys and rebuilds}"
: "${PORT:?PORT is required: a free port for that container}"
# STORE_IMAGE, NOT IMAGE: the pre-push hook runs this and backend/db/sql/dev-up.sh in one environment, and that script
# reads IMAGE for its Postgres. With one name, a push given IMAGE= for the store ran MinIO as the hook's Postgres and hung
# its db tests (15 Nov 2026). Since the owner's cleaning agent removed the last local copy of the digest below (quay
# answers 401, see backend/staging/Dockerfile.store), a machine without it builds the same release from source:
#   docker build -f backend/staging/Dockerfile.store -t mk-store-local:01ce918d backend/staging
# and runs this, and the hook, with STORE_IMAGE=mk-store-local:01ce918d.
IMAGE=${STORE_IMAGE:-quay.io/minio/minio@sha256:14cea493d9a34af32f524e538b8346cf79f3321eff8e708c1e2960462bd8936e}
ROOT_USER=${STORE_ROOT_USER:-mkdevroot}
ROOT_PASSWORD=${STORE_ROOT_PASSWORD:-mkdevrootsecret123}
API_SECRET=${STORE_API_SECRET:-mkdevapisecret123}
LABEL=mokawlon-devup-store
BUCKETS="$(cd "$(dirname "$0")/../../infra/scripts" && pwd)/store-buckets.sh"

scheme=http mcflags=() mounts=() net=()
if [ "${TLS:-0}" = 1 ]; then
  : "${CERTS:?CERTS is required with TLS=1: a directory of yours for the certificate}"
  mkdir -p "$CERTS"
  openssl req -x509 -newkey rsa:2048 -sha256 -days 30 -nodes \
    -keyout "$CERTS/private.key" -out "$CERTS/public.crt" -subj "/CN=$CONTAINER" \
    -addext "subjectAltName=IP:127.0.0.1,DNS:localhost,DNS:$CONTAINER" 2>/dev/null
  chmod 644 "$CERTS/private.key"   # read by the container's own user; the key is a throwaway
  scheme=https mcflags=(--insecure) mounts=(-v "$CERTS:/root/.minio/certs:ro")
fi
if [ -n "${NETWORK:-}" ]; then net=(--network "$NETWORK"); fi

if [ -n "$(docker ps -aq --filter "name=^${CONTAINER}$")" ] \
   && [ "$(docker inspect -f "{{index .Config.Labels \"$LABEL\"}}" "$CONTAINER" 2>/dev/null)" != "1" ]; then
  echo "refusing to reset '$CONTAINER': it exists and this script did not create it." >&2
  exit 1
fi

echo "==> resetting $CONTAINER"
docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
# Every volume the image declares (MinIO's is /data) carries the label as well, so one left behind is
# found by `docker volume ls -q -f label=mokawlon-devup-store=1 -f dangling=true`. The paths are read
# from the image, as dev-up.sh explains: written here, another store's would go unlabelled.
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull -q "$IMAGE" >/dev/null
labelled=()
for path in $(docker image inspect -f '{{range $p, $v := .Config.Volumes}}{{$p}} {{end}}' "$IMAGE"); do
  labelled+=(--mount "type=volume,dst=$path,volume-label=$LABEL=1")
done
# DOCKER_GROUP (optional, unset by default): the Docker Desktop group the container is listed under, the way a compose
# project's containers are (owner, 8 Nov: each lane's containers under one parent, e.g. DOCKER_GROUP=mokawlon
# DOCKER_SERVICE=site-files). Labels only: no compose file exists, nothing reads them, and a rebuild keeps them.
grouped=()
if [ -n "${DOCKER_GROUP:-}" ]; then
  grouped=(--label "com.docker.compose.project=$DOCKER_GROUP" --label "com.docker.compose.service=${DOCKER_SERVICE:-$CONTAINER}")
fi
# `${a[@]+"${a[@]}"}`: an empty array under `set -u` is an error in the bash macOS ships.
docker run -d --name "$CONTAINER" --label "$LABEL=1" ${grouped[@]+"${grouped[@]}"} ${net[@]+"${net[@]}"} ${mounts[@]+"${mounts[@]}"} \
  ${labelled[@]+"${labelled[@]}"} \
  -e MINIO_ROOT_USER="$ROOT_USER" -e MINIO_ROOT_PASSWORD="$ROOT_PASSWORD" \
  -p "127.0.0.1:$PORT:9000" "$IMAGE" server /data >/dev/null

printf '==> waiting for the store'
for _ in $(seq 1 60); do
  curl -fsk "$scheme://127.0.0.1:$PORT/minio/health/live" >/dev/null 2>&1 && break
  printf '.'; sleep 1
done
echo " up"

docker exec "$CONTAINER" mc alias set local "$scheme://127.0.0.1:9000" "$ROOT_USER" "$ROOT_PASSWORD" ${mcflags[@]+"${mcflags[@]}"} >/dev/null
docker exec -i -e STORE_API_SECRET="$API_SECRET" "$CONTAINER" sh -s -- local ${mcflags[@]+"${mcflags[@]}"} < "$BUCKETS"
echo "==> buckets: $(docker exec "$CONTAINER" mc ls ${mcflags[@]+"${mcflags[@]}"} local | awk '{print $NF}' | tr '\n' ' ')"
echo
# TWO NAMES FOR ONE STORE, as production has two addresses for it: the API talks to STORE_ENDPOINT
# (wg0 there), and every URL it signs names STORE_PUBLIC_BASE (files.mokawlon.com there). One name
# for both would pass a URL signed for the wrong host.
if [ "$scheme" = https ]; then
  echo "  STORE_ENDPOINT=https://127.0.0.1:$PORT STORE_ACCESS_KEY_ID=mokawlon-api STORE_SECRET_ACCESS_KEY=$API_SECRET \\"
  echo "  STORE_PUBLIC_BASE=https://localhost:$PORT STORE_PRIVATE_BUCKET=private NODE_EXTRA_CA_CERTS=$CERTS/public.crt"
else
  echo "  STORE_ENDPOINT=http://127.0.0.1:$PORT STORE_ACCESS_KEY_ID=mokawlon-api STORE_SECRET_ACCESS_KEY=$API_SECRET \\"
  echo "  STORE_PUBLIC_BASE=http://localhost:$PORT STORE_ALLOW_HTTP=1 STORE_PRIVATE_BUCKET=private"
fi
