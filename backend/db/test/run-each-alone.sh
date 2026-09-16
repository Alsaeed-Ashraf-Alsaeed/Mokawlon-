#!/usr/bin/env bash
# منصة مقاولون — every schema test file, alone, against a database from empty.
#
# `npm test` runs the files in one process against one database, so a file can
# assert over rows another file left behind and nobody finds out. Twice in one
# day that hid something real:
#
#   * `schema-audit`'s generated-column check reported five columns "checked
#     against zero rows" when run by itself — correct, and about file order
#     rather than about the schema.
#   * the definer-refusal test borrowed two accounts with `ORDER BY id LIMIT 2`,
#     and on a database with none it did not fail, it detonated: the fixture
#     INSERT died on a missing `$1`, the transaction was never closed, and
#     twenty later tests failed as collateral with the cause sixth from the top.
#
# Both are the same shape as the project board being unreadable — a check whose
# reach depends on something outside it. This is the only way to tell a test
# that stands on its own from one standing on somebody else's rows.
#
# Slow on purpose: a real rebuild per file, because a cheaper reset that is not
# what `dev-up.sh` does would be a second definition of the starting state.
#
# WHAT THIS CANNOT PROVE. It shows no file DEPENDS on another's rows. It cannot
# show no file is BROKEN BY another's rows, because that only appears in
# combination, which is what `npm test` covers. The two runs are complementary
# and neither is sufficient — and the pair is only meaningful ON ONE COMMIT.
# `mokawlon-3a` ran this against a live tree while a commit landed underneath
# them, got a red combined suite from files before it and a database migrated
# after it, and had a finding half-written before they caught it. An instrument
# that is not pinned is not an instrument, and "the same code" is not enough if
# it is not also the same moment.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# THE CALLER NAMES THE CONTAINER, AND THE URL IS THAT CONTAINER'S. This defaulted
# DATABASE_URL to 55432 and left `dev-up.sh` to its own defaults, which are the
# same `mk-pg` no live session has claimed. With neither set, dev-up refused to
# reset it and every file read BUILD FAILED; with CONTAINER and PORT set and the
# URL not, dev-up rebuilt the caller's container while every file TRUNCATED
# `mk-pg`. So both are required, and the URL is derived from the port this
# script rebuilds rather than inherited, so the two cannot name different databases.
: "${CONTAINER:?CONTAINER is required: the container this script rebuilds before every file}"
: "${PORT:?PORT is required: the port that container listens on}"
export CONTAINER PORT
export DATABASE_URL="postgres://mokawlon_owner:dev@localhost:$PORT/mokawlon"
fail=0
for f in test/*.test.mjs; do
  # SAY WHY. This threw the build's output away and printed «BUILD FAILED
  # before <file>», which names when and not what — so when the runner started
  # failing every build and the same script passed here, there was nothing to
  # read. A failure message that points away from its own cause is the thing
  # this repository has spent a day removing from the schema; it was in the
  # runner for it too.
  if ! build=$(./sql/dev-up.sh 2>&1); then
    echo "  BUILD FAILED before $f"
    echo "$build" | tail -15 | sed 's/^/      /'
    fail=1; continue
  fi
  out=$(# DELIBERATELY WITHOUT `--import ./test/null-probe-hook.mjs`, and not an
# oversight — `mokawlon-90` spotted the asymmetry and asked. This script runs
# each file ALONE to catch a different class (a test that only passes because
# an earlier file left state behind), and the probe's value comes from the
# fixtures a whole run builds. Adding it here would roughly double the runtime
# of a script whose whole point is to run 27 times, and the cross-process floor
# in `null-probe-floor.mjs` would have nothing to read. `npm test` carries the
# probe, and `pre-push` and the `db` CI job both go through `npm test`.
node --import ./seeds/ts-alias-hook.mjs --test --test-force-exit "$f" 2>&1)
  n=$(echo "$out" | grep -oE '^ℹ fail [0-9]+' | awk '{print $3}')
  printf '  %-42s %s pass, %s fail\n' "$(basename "$f")" \
    "$(echo "$out" | grep -oE '^ℹ pass [0-9]+' | awk '{print $3}')" "${n:-?}"
  if [ "${n:-1}" != "0" ]; then fail=1; echo "$out" | grep -E '^  ✖' | sed 's/^/      /'; fi
done
[ "$fail" -eq 0 ] || { echo "at least one file cannot stand on its own"; exit 1; }
echo "every file stands on its own"
