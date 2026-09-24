#!/usr/bin/env bash
# منصة مقاولون — the Caddyfile a store box runs: Caddyfile.store with its two per-box values put in
# (59e), the site and the store's wg0 address. provision-store.sh installs what this prints, and
# store-proxy.test.sh runs what this prints against a real store — one substitution, so the file the
# test proves is the file the box gets.
#
#   caddyfile-for.sh <site> <store host> < Caddyfile.store > Caddyfile
set -euo pipefail
site=${1:?usage: caddyfile-for.sh <site> <store host>}
host=${2:?usage: caddyfile-for.sh <site> <store host>}
sed -e "s|files\.mokawlon\.com|$site|g" -e "s|10\.8\.0\.3|$host|g"
