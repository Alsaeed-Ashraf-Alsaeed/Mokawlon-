#!/bin/sh
# منصة مقاولون — the object store's buckets, what anonymous may do, what the store sweeps by
# itself, and the one user the API holds (59e). ONE definition: `backend/api/scripts/store-dev-up.sh`
# runs it on every developer store and in the hook, and the operator runs it on the store box
# (`provision-store.sh` prints the line) — so the store the tests pass on is configured by the same
# lines as the one in Riyadh, and a change here reaches both or neither.
#
#   sh store-buckets.sh <mc alias> [mc flags, e.g. --insecure]
#   STORE_API_SECRET=<secret> sh store-buckets.sh <mc alias> ...    also sets up the API's user
#
# POSIX sh: it also runs inside the MinIO image, which has no bash. Safe to run again — every step
# replaces what it sets rather than adding to it (`store-proxy.test.sh` runs it twice).
set -eu
alias=${1:?usage: store-buckets.sh <mc alias> [mc flags]}
shift
tmp=${TMPDIR:-/tmp}/mk-store-buckets.$$
mkdir -p "$tmp"
trap 'rm -rf "$tmp"' EXIT

# `public` holds only public images U2 has checked; `private` everything else — incoming/,
# verification/, stages/, chat/, evidence/ (s3-store.ts routes by prefix); `pgbackrest` the backups.
# NEVER `--with-lock`: on a locked bucket a PUT may carry an unsigned `x-amz-object-lock-*` and keep
# its object past every sweep and every refusal — U2's own answer to a bad upload is to delete it.
mc mb "$@" --ignore-existing "$alias/public" "$alias/private" "$alias/pgbackrest" >/dev/null

# ANONYMOUS MAY DO ONE THING: GetObject on public/*. Not `mc anonymous set download`, which grants
# ListBucket as well — measured: with it an anonymous GET of /public/ answered 200 and the name of
# every photo, a rejected or withdrawn listing's included, whose only protection is that nobody can
# guess the name. `private` and `pgbackrest` keep the default: nothing.
cat > "$tmp/anonymous.json" <<'JSON'
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"AWS":["*"]},"Action":["s3:GetObject"],"Resource":["arn:aws:s3:::public/*"]}]}
JSON
mc anonymous set-json "$@" "$tmp/anonymous.json" "$alias/public" >/dev/null

# incoming/ EXPIRES ON ITS OWN, after a day. A public image's PUT URL is still good for minutes after
# U2 has moved the bytes out, and a second PUT lands where no unfinished row lets the sweep (0231)
# find it — write-once cannot stop it, the key is empty again. Nothing belongs there for a day: U2
# moves a checked photo at once, and the sweep takes an unfinished one after an hour. IMPORTED, so a
# second run replaces the rule instead of adding another beside it.
cat > "$tmp/lifecycle.json" <<'JSON'
{"Rules":[{"ID":"incoming-expires","Status":"Enabled","Filter":{"Prefix":"incoming/"},"Expiration":{"Days":1}}]}
JSON
mc ilm import "$@" "$alias/private" < "$tmp/lifecycle.json" >/dev/null

# THE API'S USER — never the root credentials. What U1, U2, the sweeps and the signed GETs do, on
# the two buckets they use, plus reading the two settings above so the conformance test
# (`s3-store.store.test.ts`) checks them with the credentials the API holds. Not the backups, not
# the server, and no ListBucket: MinIO answers a missing key 404 without it (measured), and a store
# that answers 403 instead fails that test's first assertion rather than U2 in production.
if [ -n "${STORE_API_SECRET:-}" ]; then
  cat > "$tmp/api.json" <<'JSON'
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":["arn:aws:s3:::public/*","arn:aws:s3:::private/*"]},
 {"Effect":"Allow","Action":["s3:GetLifecycleConfiguration","s3:GetBucketObjectLockConfiguration"],"Resource":["arn:aws:s3:::public","arn:aws:s3:::private"]}
]}
JSON
  # Each of the three replaces or repeats harmlessly (measured: attaching an attached policy exits 0).
  mc admin user add "$@" "$alias" mokawlon-api "$STORE_API_SECRET" >/dev/null
  mc admin policy create "$@" "$alias" mokawlon-api "$tmp/api.json" >/dev/null
  mc admin policy attach "$@" "$alias" mokawlon-api --user mokawlon-api >/dev/null
fi
