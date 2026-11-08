#!/usr/bin/env bash
# منصة مقاولون — a local Postgres 18 matching production, from nothing.
#
# Idempotent and destructive: it drops the container and starts again, so the
# schema you test against is the one the migrations produce and never one that
# accumulated by hand. Run it from `backend/db`.
#
#   CONTAINER=<a name of yours> PORT=<a free port> ./sql/dev-up.sh
#   DATABASE_URL=postgres://mokawlon_owner:dev@localhost:<that port>/mokawlon npm test
set -euo pipefail

# NO DEFAULT CONTAINER, AND NO DEFAULT PORT. These were `mk-pg` and 55432, so a
# bare run aimed `docker rm -f` at a container no live session has claimed, and
# the only thing between it and that database was the label check below —
# which spares `mk-pg` only if it predates the label. The caller names its own.
# (`mokawlon-2f`, after every DATABASE_URL default had gone and this one stayed.)
: "${CONTAINER:?CONTAINER is required: the name of a container of your own, which this script destroys and rebuilds}"
: "${PORT:?PORT is required: a free port for that container}"
IMAGE=${IMAGE:-postgres:18-alpine}

# IT WILL ONLY DESTROY A CONTAINER IT MADE.
#
# This was an unconditional `docker rm -f "$CONTAINER" || true` on whatever name
# the caller passed, with the error swallowed. On a machine where several agents
# work at once that is a loaded gun: a PORT collision fails loudly and harmlessly,
# and a NAME collision silently deletes somebody's live database, with `|| true`
# hiding it. `mokawlon-2f` improvised `mk-pg-timing` on port 55498, hit the
# harmless half — 55498 was another session's container and the bind failed — and
# reported the near miss rather than the outcome. Had they improvised the NAME
# instead, a database with hours of work in it would have gone without a message.
#
# So the script labels what it creates and refuses anything else. The failure
# moves from silent and unrecoverable to loud and harmless, which is the same
# trade as every other guard here.
LABEL=mokawlon-devup
if [ -n "$(docker ps -aq --filter "name=^${CONTAINER}$")" ] \
   && [ "$(docker inspect -f "{{index .Config.Labels \"$LABEL\"}}" "$CONTAINER" 2>/dev/null)" != "1" ]; then
  echo "refusing to reset '$CONTAINER': it exists and this script did not create it." >&2
  echo "  Nothing has been changed. Either pick a name of your own, or — if it IS" >&2
  echo "  yours and predates this check — remove it once by hand:" >&2
  echo "      docker rm -f -v $CONTAINER" >&2
  exit 1
fi

echo "==> resetting $CONTAINER"
# `-v`, OR EVERY REBUILD LEAKS A DATABASE. The image declares a VOLUME
# (/var/lib/postgresql), so each container gets an anonymous one, and `rm`
# without `-v` leaves it behind: a dead database per rebuild, 76 MB fresh and up
# to 180 MB once the suites have run, on a disk every session shares. Measured on
# 3 October: 13 volumes no container used, 1.6 GB, ten of them these databases.
# `-v` takes only this container's anonymous volumes, never a named one.
# store-dev-up.sh has done it from the start.
docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
# AND EACH VOLUME CARRIES THE LABEL TOO. The 13 could not be deleted on sight:
# Docker made them for the image, so nothing marked whose they were, and telling
# this project's from another's meant reading each one. `--mount` at a path the
# image declares labels the very volume the image would have made there (one
# volume, not two), so one left behind — by a container removed without `-v`, by
# hand or by a script that predates this — is found by
#   docker volume ls -q -f label=mokawlon-devup=1 -f dangling=true
# and removed by name without touching anyone else's (the finder, INFRA-1 NOTE I).
#
# THE PATHS ARE READ FROM THE IMAGE, not written here. Mounted anywhere else, the
# label goes on a new, empty volume and the image still makes its own beside it,
# unlabelled, with the data in it: `IMAGE=postgis/postgis:16-3.4`, whose VOLUME is
# /var/lib/postgresql/data, did exactly that to a fixed /var/lib/postgresql
# (the finder, NOTE K).
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull -q "$IMAGE" >/dev/null
labelled=()
for path in $(docker image inspect -f '{{range $p, $v := .Config.Volumes}}{{$p}} {{end}}' "$IMAGE"); do
  labelled+=(--mount "type=volume,dst=$path,volume-label=$LABEL=1")
done
# DOCKER_GROUP (optional, unset by default): the Docker Desktop group the container is listed under, the way a compose
# project's containers are (owner, 8 Nov: each lane's containers under one parent, e.g. DOCKER_GROUP=mokawlon
# DOCKER_SERVICE=site-testdb). Labels only: no compose file exists, nothing reads them, and a rebuild keeps them.
grouped=()
if [ -n "${DOCKER_GROUP:-}" ]; then
  grouped=(--label "com.docker.compose.project=$DOCKER_GROUP" --label "com.docker.compose.service=${DOCKER_SERVICE:-$CONTAINER}")
fi
# `${a[@]+"${a[@]}"}`: an empty array under `set -u` is an error in the bash macOS ships.
docker run -d --name "$CONTAINER" --label "$LABEL=1" ${grouped[@]+"${grouped[@]}"} ${labelled[@]+"${labelled[@]}"} \
  -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=mokawlon \
  -p "$PORT":5432 "$IMAGE" >/dev/null

# `pg_isready` answers yes to the temporary server initdb runs on its own
# socket, seconds before the real one exists — so this asks the database the
# question the next line depends on instead of asking whether a port is open.
#
# AND IT ASKS OVER TCP. Over the socket the temporary server could answer this
# too: the entrypoint creates `mokawlon` (POSTGRES_DB) on it before shutting it
# down, so `SELECT 1` once succeeded on a server about to stop, and the
# bootstrap below met "the database system is shutting down" and then no socket
# at all (`mokawlon-e6`: one rebuild in about seven, and not reproducible on
# demand, since one probe takes about as long as that server lives). The
# temporary server listens on nothing but its socket (`listen_addresses=''`),
# so an answer over TCP can only come from the real one: a fix by
# construction, not by reproduction.
printf '==> waiting for postgres'
for _ in $(seq 1 60); do
  docker exec "$CONTAINER" psql -h 127.0.0.1 -U postgres -d mokawlon -tAc 'SELECT 1' >/dev/null 2>&1 && break
  printf '.'; sleep 1
done
echo " up: $(docker exec "$CONTAINER" psql -h 127.0.0.1 -U postgres -d mokawlon -tAc 'select version()' | cut -d, -f1)"

echo "==> bootstrap (superuser)"
docker exec -i "$CONTAINER" psql -U postgres -d mokawlon -q -v ON_ERROR_STOP=1 < sql/bootstrap.sql
docker exec -i "$CONTAINER" psql -U postgres -d mokawlon -q -v ON_ERROR_STOP=1 < sql/dev-passwords.sql

echo "==> migrations (mokawlon_owner)"
DATABASE_URL="postgres://mokawlon_owner:dev@localhost:$PORT/mokawlon" npm run --silent migrate

echo "==> reference seed"
docker exec -i "$CONTAINER" psql -U mokawlon_owner -d mokawlon -q -v ON_ERROR_STOP=1 < seeds/0010_reference.sql
# ANALYZE first: `reltuples` is -1 until autoanalyze runs, so straight after a
# seed this block printed nothing at all — a seed that inserted nothing looked
# exactly like one that worked.
docker exec "$CONTAINER" psql -U mokawlon_owner -d mokawlon -qc 'ANALYZE' >/dev/null
docker exec "$CONTAINER" psql -U mokawlon_owner -d mokawlon -tAc \
  "SELECT '    ' || rpad(c.relname, 24) || to_char(c.reltuples::bigint, 'FM999G999')
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.reltuples > 0 ORDER BY c.relname"

cat <<MSG

ready.
  owner  postgres://mokawlon_owner:dev@localhost:$PORT/mokawlon   migrations, the ETL, the test suites
  app    postgres://mokawlon_app:dev@localhost:$PORT/mokawlon     the API — it refuses every other role
  ro     postgres://mokawlon_ro:dev@localhost:$PORT/mokawlon

  DATABASE_URL=postgres://mokawlon_owner:dev@localhost:$PORT/mokawlon npm test
  DATABASE_URL=postgres://mokawlon_app:dev@localhost:$PORT/mokawlon npm run dev   (in backend/api)
MSG
