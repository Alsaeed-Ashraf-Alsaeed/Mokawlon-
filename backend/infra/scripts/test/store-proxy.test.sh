#!/usr/bin/env bash
# منصة مقاولون — the store box's public face, run in its production shape on this machine (59e).
#
# WHY THIS EXISTS. `caddy validate` said Caddyfile.store PARSED. It said nothing about what the
# file lets through, and since 59c that is load-bearing: every URL the API signs names
# files.mokawlon.com, so the proxy there must forward a signed request to the private bucket with
# its host untouched, and refuse everything else. The first version of the file forwarded only
# /public/* and would have 404'd every upload; its upstream was 127.0.0.1:9000, where MinIO does not
# listen. Neither shows up in a parse.
#
# So: MinIO over TLS, configured by store-buckets.sh; the repo's Caddyfile.store in front of it, put
# through caddyfile-for.sh exactly as provision-store.sh puts it; and the API's WHOLE store suite
# (`npm run test:store`) sent through that proxy, with the credentials the API holds and Node
# trusting the store's own certificate as the web box will. Then what only the proxy decides.
#
#   STORE_PORT=<free> PROXY_PORT=<free> bash backend/infra/scripts/test/store-proxy.test.sh
#
# Builds and removes its own two containers and network, in a trap; refuses to reset a container
# it did not make. Needs Docker and backend/api's node_modules.
set -uo pipefail
cd "$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
SP=${STORE_PORT:-55497}
PP=${PROXY_PORT:-55496}
# Names carry this run's PID: two runs at once (a peer's, or CI beside a local one) share the
# machine, and fixed names made the second `docker rm -f` in setup tear down the first run's
# container mid-suite — which the 59e probe() retry-once would then mask as a flaky socket
# (mokawlon-c8, 59e). The label is shared on purpose: the reset guard keys on it, not the name.
RID=$$
S=mk-store-proxy-s-$RID C=mk-store-proxy-c-$RID NET=mk-store-proxy-net-$RID LABEL=mokawlon-store-proxy
# Pinned by digest, a multi-arch index (amd64 for CI, arm64 here): v2.11.4, the version the Riyadh
# staging box runs and the one that REPLACES the Host header with the upstream's own address when the
# Caddyfile does not say otherwise. The previous pin, v2.10.2 (caddy@sha256:c3d7ee5d2b11f9dc54f947f68a734c84e9c9666c92c88a7f30b9cba5da182adb),
# passes Host through by default. Caddyfile.store's explicit `header_up Host` makes the two behave
# alike; CADDY_IMAGE=<the other one> runs this file on it. Bump this when the box's Caddy moves.
CADDY=${CADDY_IMAGE:-caddy@sha256:0c994536bddb66445885237f1a5dcc1916bccea922661c76b4e9fc24061f9b52}
API_SECRET=mkdevapisecret-proxy
pass=0; fail=0
TMP=$(mktemp -d -t mk-store-proxy.XXXXXX)
cleanup() {
  docker rm -f -v "$S" "$C" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
is() { if [ "$2" = "$3" ]; then pass=$((pass+1)); printf '  ok   %s\n' "$1"
       else fail=$((fail+1)); printf '  FAIL %s\n       got  %s\n       want %s\n' "$1" "${2:-<empty>}" "${3:-<empty>}"; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

if [ -n "$(docker ps -aq --filter "name=^${C}$")" ] \
   && [ "$(docker inspect -f "{{index .Config.Labels \"$LABEL\"}}" "$C" 2>/dev/null)" != 1 ]; then
  echo "refusing to reset '$C': it exists and this test did not create it." >&2; exit 1
fi
docker rm -f -v "$C" >/dev/null 2>&1 || true
docker network rm "$NET" >/dev/null 2>&1 || true
docker network create --label "$LABEL=1" "$NET" >/dev/null

echo "== the store, over TLS, configured by store-buckets.sh"
CONTAINER=$S PORT=$SP TLS=1 CERTS="$TMP/certs" NETWORK=$NET STORE_API_SECRET=$API_SECRET \
  backend/api/scripts/store-dev-up.sh >"$TMP/store.log" 2>&1
is "the store came up" "$?" 0
# AGAIN: the store box runs it on every re-provision, and a second run must replace, not add.
docker exec -i -e STORE_API_SECRET=$API_SECRET "$S" sh -s -- local --insecure < backend/infra/scripts/store-buckets.sh
is "store-buckets.sh runs twice" "$?" 0

echo "== the proxy: the repo's Caddyfile.store, through caddyfile-for.sh as provision-store.sh does"
bash backend/infra/scripts/caddyfile-for.sh "http://localhost:8080" "$S" \
  < backend/infra/caddy/Caddyfile.store > "$TMP/Caddyfile"
docker run --rm -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" "$CADDY" caddy validate --config /etc/caddy/Caddyfile >"$TMP/validate.log" 2>&1
is "caddy validate" "$?" 0
# NO ACCESS LOG: read from the config Caddy will actually run, not from the file's text — a
# presigned URL's signature is in its query, and a logged one is a bearer (mokawlon-c8, 59c).
logging=$(docker run --rm -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" "$CADDY" caddy adapt --config /etc/caddy/Caddyfile 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);const servers=Object.values(c.apps?.http?.servers??{});
      if(!servers.length){console.log("no servers");return;}
      console.log(c.logging?.logs?Object.keys(c.logging.logs).filter(k=>k!=="default").join(",")||(servers.some(v=>v.logs)?"access":"none"):(servers.some(v=>v.logs)?"access":"none"));})')
is "the adapted config logs no request" "$logging" none
# TWO DOORS, counted where a spelling cannot hide one: the adapted config, not the file's text. A
# third door spelled `handle_path /b/*` forwards to the store without ever writing the `handle`
# keyword (mokawlon-c8, 59e F3); every door still adapts to a reverse_proxy handler, so count those.
doors=$(docker run --rm -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" "$CADDY" caddy adapt --config /etc/caddy/Caddyfile 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);let n=0;
      const walk=(x)=>{if(Array.isArray(x))x.forEach(walk);else if(x&&typeof x==="object"){if(x.handler==="reverse_proxy")n++;for(const k in x)walk(x[k]);}};
      walk(c.apps?.http?.servers??{});console.log(n);})')
is "the adapted config forwards through exactly two doors" "$doors" 2
# THE HOST EACH DOOR SENDS THE STORE, read from the adapted config, per door: the VALUE, not the
# spelling `header_up Host {...}` in the file. Only the signed door's value is observable by the
# suite below (an anonymous public GET does not check a signature, so a wrong Host there changes no
# response), so the public door is held here or nowhere. `{host}` drops the port and
# `{upstream_hostport}` is the store's own address: both sign-fail on a client that sent a port, and
# neither equals this string (gen4, 11 Nov; Caddy v2.11.4 rewrites Host when the line is absent).
hosts=$(docker run --rm -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" "$CADDY" caddy adapt --config /etc/caddy/Caddyfile 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);const v=[];
      const walk=(x)=>{if(Array.isArray(x))x.forEach(walk);else if(x&&typeof x==="object"){
        if(x.handler==="reverse_proxy")v.push(JSON.stringify(x.headers?.request?.set?.Host??null));for(const k in x)walk(x[k]);}};
      walk(c.apps?.http?.servers??{});console.log(v.join(" "));})')
is "every door sends the store the host the client sent, port included" "$hosts" '["{http.request.hostport}"] ["{http.request.hostport}"]'
docker run -d --name "$C" --label "$LABEL=1" --network "$NET" -v "$TMP/Caddyfile:/etc/caddy/Caddyfile:ro" \
  -p "127.0.0.1:$PP:8080" "$CADDY" >/dev/null
for _ in $(seq 1 30); do [ "$(code "http://localhost:$PP/health.txt")" = 200 ] && break; sleep 1; done
is "health" "$(code "http://localhost:$PP/health.txt")" 200

echo "== what the proxy itself refuses, before the store is asked"
is "the backup bucket"           "$(code "http://localhost:$PP/pgbackrest/")" 404
is "MinIO's own endpoints"       "$(code "http://localhost:$PP/minio/health/live")" 404
is "the list of buckets"         "$(code "http://localhost:$PP/")" 404
is "an unsigned private read"    "$(code "http://localhost:$PP/private/incoming/x.webp")" 404
is "an unsigned private write"   "$(code -X PUT --data x "http://localhost:$PP/private/incoming/x.webp")" 404
is "a write to the public bucket" "$(code -X PUT --data x -H 'content-type: image/webp' "http://localhost:$PP/public/images/x.webp")" 404
is "a delete in the public bucket" "$(code -X DELETE "http://localhost:$PP/public/images/x.webp")" 404
# Forwarded, and the STORE refuses it — the bucket policy is the layer that decides a listing.
is "a listing of the public bucket" "$(code "http://localhost:$PP/public/")" 403

echo "== the API's whole store suite, through the proxy, as the API"
# The public side is http://localhost:$PP, a port that is NOT the default: the signature covers
# `localhost:$PP`, so a proxy that sends the store `localhost` or its own address gets a 403 here.
( cd backend/api && NODE_EXTRA_CA_CERTS="$TMP/certs/public.crt" \
    STORE_ENDPOINT="https://127.0.0.1:$SP" STORE_PUBLIC_BASE="http://localhost:$PP" STORE_ALLOW_HTTP=1 \
    STORE_ACCESS_KEY_ID=mokawlon-api STORE_SECRET_ACCESS_KEY=$API_SECRET \
    npm run test:store --silent ) >"$TMP/suite.log" 2>&1
suite=$?
grep -E '^ℹ (tests|pass|fail)' "$TMP/suite.log" | sed 's/^/       /'
is "test:store through the proxy" "$suite" 0
[ "$suite" -eq 0 ] || tail -40 "$TMP/suite.log"

printf '\n%d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
