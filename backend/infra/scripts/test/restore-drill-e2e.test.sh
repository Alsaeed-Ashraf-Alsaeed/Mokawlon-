#!/usr/bin/env bash
# The whole drill, executed.
#
# WHY THIS EXISTS. `restore-drill-ratchet.test.sh` grew seven assertions about
# the SCRIPT by grepping its text — that the undershoot check is above the
# `pg_ctl stop`, that its guard is `if !`, that the primary's answer reaches the
# floor. `mokawlon-40` demonstrated that six of the seven survive a mutation
# that neuters the script: change the undershoot `exit 1` to `:` and every
# string those tests look for is still there. And the seventh, "the drill
# sources the ledger", was green over a live failure — the sibling file was
# never installed by `provision-db.sh`, so the drill died on its source line on
# the only box that matters, while the repo copy grepped clean.
#
# No regex reaches either of those. Running the script does. `psql`, `pg_ctl`,
# `pgbackrest`, `sudo` and `install` are faked on PATH in `fake/`; a scenario is
# a directory of canned answers. The fake `pg_ctl` records cluster state and the
# fake `psql` REFUSES on a stopped cluster, which is the single behaviour that
# makes the placement bug reproducible rather than asserted.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
HERE=$PWD
pass=0; fail=0
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# A target the drill's own validator accepts, and a fixed epoch for it.
TGT='2026-09-10 14:00:00+00'

scen() { SCEN=$TMP/$1; mkdir -p "$SCEN"; }          # a scenario is a directory
ans()  { printf '%s' "$2" > "$SCEN/$1"; }            # ...of canned answers
go()   { # go [target]
  out=$(env PATH="$HERE/fake:$PATH" SCEN="$SCEN" \
        SCEN_PORT=5433 SCEN_PRIMARY_PORT=5432 \
        STANZA=main DRILL="$SCEN/cluster" PORT="${P1:-5433}" PRIMARY_PORT="${P2:-5432}" \
        BIN="$HERE/fake" OPS="$SCEN/OPS.md" LEDGER="$SCEN/drill-history.tsv" \
        ALERT="$HERE/fake/alert" DB=mokawlon \
        bash "$DRILL_SCRIPT" "${1:-$TGT}" 2>&1)
  rc=$?
}
is() { if [ "$2" = "$3" ]; then pass=$((pass+1)); printf '  ok   %s\n' "$1"
       else fail=$((fail+1)); printf '  FAIL %s\n       got  %s\n       want %s\n' "$1" "${2:-<empty>}" "${3:-<empty>}"; fi; }
say() { printf '\n%s\n' "$1"; }
wrote() { [ -f "$1" ] && echo wrote || echo nothing; }

# ---------------------------------------------------------------------------
say "== the layout the drill actually runs in"
# `mokawlon-40`: provision-db.sh installs into /usr/local/bin. Build that layout
# from the provisioner's own install lines rather than from a list kept here, so
# a file added to the script and not to the provisioner fails THIS test.
BINDIR=$TMP/usrlocalbin; mkdir -p "$BINDIR"
while read -r src; do [ -n "$src" ] && cp "$HERE/../$src" "$BINDIR/"; done < <(
  grep -oE 'install -m [0-9]+ "\$\(dirname "\$0"\)/[a-z.-]+"' ../provision-db.sh |
  sed -E 's#.*/([a-z.-]+)"$#\1#')
is "provision-db.sh installs the ledger beside the drill" \
   "$(ls "$BINDIR" | grep -c 'drill-ledger.sh')" "1"

DRILL_SCRIPT=$BINDIR/restore-drill.sh
scen installed; go
is "the installed drill runs to completion"        "$rc" "0"
is "...and records a row in OPS.md"                "$(grep -c 'accounts 3071' "$SCEN/OPS.md")" "1"
is "...and a row in the ledger it trusts"          "$(grep -c '3071' "$SCEN/drill-history.tsv")" "1"
is "...and raised no alert"                        "$(wrote "$SCEN/alerts.log")" "nothing"
# The cluster comes down on the way out, once, by trap rather than by a line
# each check has to be written above.
is "...and stopped the drill cluster exactly once"  "$(grep -c 'pg_ctl stop' "$SCEN/pgctl.log")" "1"

# Everything below runs the repo copy; the installed layout is proven above.
DRILL_SCRIPT=$HERE/../restore-drill.sh

say "== the lower bound on the target, which used to be dead code"
scen undershoot; ans behind 1209600; go
is "a restore that lands far short FAILS"          "$rc" "1"
is "...and says how short"                         "$(echo "$out" | grep -c '1209600s short')" "1"
is "...and alerts"                                 "$(grep -c 'LANDED FAR SHORT' "$SCEN/alerts.log")" "1"
is "...and writes nothing to OPS.md"               "$(wrote "$SCEN/OPS.md")" "nothing"
is "...and nothing to the ledger"                  "$(wrote "$SCEN/drill-history.tsv")" "nothing"
# The behaviour that made it dead code: it must run while the cluster is UP.
# A fake psql that refuses on a stopped cluster is what makes this an execution
# fact rather than a line-number comparison.
# The ordering, as an event rather than a line number: the undershoot query
# must appear in the shared log BEFORE the cluster is stopped. This is the exact
# fact the original bug got wrong, and the only way to state it is to watch both
# programs run.
is "...and the drill cluster was still up when it ran" \
   "$(awk '/pg_ctl stop/ { stopped = 1 }
           /epoch FROM \(/  { print stopped ? "after" : "before"; found = 1 }
           END { if (!found) print "never ran" }' "$SCEN/events.log")" "before"
is "...and the cluster was stopped exactly once, after" \
   "$(grep -c 'pg_ctl stop' "$SCEN/pgctl.log")" "1"

scen behind_unanswerable; ans behind FAIL; go
is "a psql that cannot answer it FAILS the drill"  "$rc" "1"
is "...calling the target unverified"              "$(echo "$out" | grep -c 'target is unverified')" "1"

say "== the upper bound"
scen overshoot; ans overshot t; go
is "a restore that lands past its target FAILS"    "$rc" "1"
is "...and alerts"                                 "$(grep -c 'LANDED PAST ITS TARGET' "$SCEN/alerts.log")" "1"
is "...and writes nothing"                         "$(wrote "$SCEN/OPS.md")" "nothing"

say "== the count floor"
scen short; ans counts "300 1 0"; ans primary 3071; go
is "300 accounts against a primary holding 3071 FAILS" "$rc" "1"
is "...naming where the floor came from"           "$(echo "$out" | grep -c 'the primary, counted at this target')" "1"
is "...and alerts"                                 "$(grep -c 'RESTORED LESS THAN IT SHOULD' "$SCEN/alerts.log")" "1"

scen at_floor; ans counts "2500 1 0"; ans primary 3071; go
is "2500 against 3071 is inside the 80% slack"     "$rc" "0"

# `mokawlon-90`: the floor must come from when the ROW arrived, not from the
# historical date the ETL wrote into `created_at`. The fake primary answers the
# two questions differently, so asking the wrong one makes a correct restore
# fail — which is what would have happened to a point-in-time restore aimed just
# before the migration, the one you run to get behind a bad one.
scen right_column; ans counts "3071 1 0"; ans primary 3071; ans primary_by_created_at 99999; go
is "the floor comes from when the row arrived"     "$rc" "0"
is "...not from the historical date on the account" "$(echo "$out" | grep -c 'floor 2456')" "1"

scen empty; ans counts "0 0 0"; ans primary 0; go
is "an empty restore FAILS"                        "$rc" "1"
is "...as an empty database, not as a short one"   "$(echo "$out" | grep -c 'no accounts')" "1"

scen noprimary; : > "$TMP/noprimary/primary_down"; go
is "an unreachable primary does not stop the drill" "$rc" "0"
is "...but alerts that there is no floor at all"   "$(grep -c 'NO count floor' "$SCEN/alerts.log")" "1"
is "...and alerts that the primary was the reason" "$(grep -c 'no floor from the primary' "$SCEN/alerts.log")" "1"

# The ledger carries the floor when the primary cannot: run once with a primary,
# then again without one, and the second run must still hold the first's number.
scen ledger_carries; ans primary 3071; go
is "a first run records its count"                 "$(grep -c '3071' "$SCEN/drill-history.tsv")" "1"
: > "$SCEN/primary_down"; ans counts "300 1 0"; go
is "a later short run fails on the LEDGER when the primary is gone" "$rc" "1"
is "...naming the ledger as the source"            "$(echo "$out" | grep -c 'the previous drills')" "1"

say "== the first drill on the box, where there is no schema yet"
# This drill is the gate Phase A does not begin without, and the migrations ARE
# Phase A. So the run that licenses the migration happens against a database
# that exists and is empty, and `SELECT count(*) FROM accounts` fails there with
# `relation "accounts" does not exist` — reported as "restored cluster does not
# answer", a true-sounding failure with the wrong cause on the one run that
# matters. What can be proven before there is a schema is the mechanism.
scen mechanism; ans schema "f"; go
is "a drill before the migrations succeeds"        "$rc" "0"
is "...and says what it did not prove"             "$(echo "$out" | grep -c 'MECHANISM drill')" "1"
is "...and records itself as mechanism only"       "$(grep -c 'mechanism only' "$SCEN/OPS.md")" "1"
is "...and writes NOTHING to the ledger"           "$(wrote "$SCEN/drill-history.tsv")" "nothing"
is "...and asked no question about accounts"       "$(grep -c 'FROM accounts' "$SCEN/psql.log")" "0"

# `mokawlon-40`: the two states look identical and are opposite events. After
# the migrations, a restore that comes back without `accounts` is not "not
# migrated yet" — it is the failure the whole drill exists to catch, and the
# first version of this path exited 0 on it while advising "run this again after
# the migrations".
scen mech_after_data; ans primary 3071; go
is "a data drill sets the floor"                   "$(grep -c '3071' "$SCEN/drill-history.tsv")" "1"
ans schema "f"; go
is "a mechanism drill AFTER a data drill FAILS"    "$rc" "1"
is "...calling it a lost schema, not an early box" "$(echo "$out" | grep -c 'this box has had one')" "1"
is "...and still does not touch the floor"         "$(grep -c '3071' "$SCEN/drill-history.tsv")" "1"
ans schema "t"; ans counts "300 1 0"; : > "$SCEN/primary_down"; go
is "...and the floor it left is still enforced"    "$rc" "1"

# The primary is the other witness, and it settles it alone — a fresh ledger
# with a migrated primary is a lost schema just as surely.
scen mech_primary_has_schema; ans schema "f"; ans primary_schema "t"; go
is "no ledger, but the primary has a schema: FAILS" "$rc" "1"

# A ledger stripped back to its header is a state the header itself tells the
# operator to create — "delete the lines whose fourth column is a target you do
# not recognise" — so its comment lines must not count as evidence that a schema
# once existed. Without this the recovery path turns every later mechanism drill
# into a failure.
scen mech_header_only; ans primary 3071; go
grep '^#' "$SCEN/drill-history.tsv" > "$SCEN/h" && mv "$SCEN/h" "$SCEN/drill-history.tsv"
ans schema "f"; ans primary_schema "f"; go
is "a ledger stripped to its header is not evidence" "$rc" "0"
is "...and still reads as a mechanism drill"       "$(grep -c 'mechanism only' "$SCEN/OPS.md")" "1"

# And a primary that cannot answer must not let either story through.
scen mech_primary_silent; ans schema "f"; : > "$SCEN/primary_down"; go
is "a primary that cannot be asked is a refusal"   "$rc" "1"
is "...saying it could not tell the two apart"     "$(echo "$out" | grep -c 'could not be asked')" "1"

say "== the original defect, end to end"
# `mokawlon-3a`'s finding, as the drill actually experiences it: a box with
# drill history in OPS.md, an incident note a person wrote underneath it, and no
# ledger yet. The note says "accounts 12". If it reaches the floor, 300 of 3,074
# accounts passes. The grep-level test for this asserted that the script does
# not contain a certain command; this asserts that the restore is refused.
scen prose; : > "$SCEN/primary_down"
ans "seedepoch_2026-09-01 02:30:00+00" 1788577200
ans counts "300 1 0"
cat > "$SCEN/OPS.md" <<'OPS'
# OPS

## Restore drills

| run | target | wall clock | rows |
|---|---|---|---|
| 2026-09-01 03:00 UTC | 2026-09-01 02:30:00+00 | 412s | accounts 3074 · requests 5 · complaints 2 |

## Incident 2026-09-09

Restored a subset by hand: accounts 12 recovered from the dump.
OPS
go
is "an incident note in OPS.md cannot lower the floor" "$rc" "1"
is "...the floor is the drill row, not the note"   "$(echo "$out" | grep -c '3074 per the previous drills')" "1"
is "...and the restore is refused as short"        "$(echo "$out" | grep -c '300 accounts against a floor of 2459')" "1"

say "== a typo in OPS.md must not poison the ledger for the run after"
# `mokawlon-3a`: the lint ran BEFORE the seed, so the seed could write a row the
# lint would have refused — an OPS.md target in the future carries in as
# `target_epoch` after `run_at_epoch`, this run proceeds because the lint
# already passed, and the NEXT run refuses the whole ledger with an error
# pointing at a line no human typed. Seed first, lint after: refused on the run
# that creates it, with the ledger still clean.
scen future_target; ans primary 3071
ans "seedepoch_2099-01-01 00:00:00+00" 4070908800
cat > "$SCEN/OPS.md" <<'OPS'
# OPS

## Restore drills

| run | target | wall clock | rows |
|---|---|---|---|
| 2026-09-01 03:00 UTC | 2099-01-01 00:00:00+00 | 412s | accounts 9999999 · requests 5 · complaints 2 |
OPS
go
# The drill SUCCEEDS, and that is the fix working rather than a miss: the row is
# refused where rows are made, so it never enters the file and there is nothing
# for the lint to refuse the run over. Moving the lint after the seed made the
# error arrive on the right run; putting the grammar in `ledger_append` removed
# the error.
is "the drill is not stopped by a bad OPS.md row"  "$rc" "0"
is "...the row never enters the ledger"            "$(grep -c '9999999' "$SCEN/drill-history.tsv")" "0"
is "...and the operator is told it was refused"    "$(echo "$out" | grep -c 'REFUSED 1 OPS.md row')" "1"
# And the run after is not wedged, which is the failure 3a traced: a corrupt
# ledger refusing everything one run later, pointing at a line no human typed.
rm -f "$SCEN/OPS.md"; go
is "...and the next run is not wedged by it"       "$rc" "0"

say "== arguments the drill must refuse"
scen ports; P1=5432 P2=5432 go; P1=; P2=
is "the drill and the primary on one port is refused" "$rc" "1"
is "...before anything is restored"                "$(wrote "$SCEN/psql.log")" "nothing"
is "...and with no cluster to stop, none is stopped" "$(wrote "$SCEN/pgctl.log")" "nothing"

scen tab; go "$(printf '2026-01-01\t12:00:00+00')"
is "a target with a tab in it is refused"          "$rc" "1"
is "...before it can shift a ledger column"        "$(wrote "$SCEN/drill-history.tsv")" "nothing"

# `$TARGET` is interpolated raw into four SQL statements, one of which now runs
# against the primary. Not a privilege boundary — the caller has sudo — but it
# stops being true the moment a target arrives from cron or a file.
scen quoted_target; go "2026-01-01'; SELECT 1; --"
is "a target carrying a quote is refused"          "$rc" "1"
is "...before any psql sees it"                    "$(wrote "$SCEN/psql.log")" "nothing"
scen newline_target; go "$(printf '2026-01-01\n12:00:00+00')"
is "a target carrying a newline is refused"        "$rc" "1"

# Every distinct statement any scenario made the drill issue. The schema suite
# runs this file with DRILL_QUERY_DUMP set and EXPLAINs each one against a
# migrated database — coverage becomes "every query a scenario reaches", which
# is narrower than "every query two regexes recognise" and, unlike it,
# assertable.
if [ -n "${DRILL_QUERY_DUMP:-}" ]; then
  cat "$TMP"/*/queries.sql > "$DRILL_QUERY_DUMP" 2>/dev/null || true
  echo "  (wrote $(grep -c ';;;' "$DRILL_QUERY_DUMP" 2>/dev/null || echo 0) observed statements)"
fi

printf '\n%s\n' "$pass passed, $fail failed"
# The count lives here, next to the thing that already refuses.
#
# It was stated in `ci.yml` and again in `backend/infra/README.md`, by hand, and had
# already drifted on the day it was written — 102 in one file and 90 in the
# other, about the same two suites. Worse than wrong: `mokawlon-90` deleted two
# assertions and the step stayed green, which is the shape of a scenario that
# quietly stops being reached rather than of somebody removing a test on
# purpose. A count is the cheapest detector there is for a path nobody runs any
# more, and it belongs in the file whose change should move it — adding a test
# is then a one-line edit in the file you were already editing.
[ "$fail" -eq 0 ] && [ "$pass" -eq 62 ] || {
  [ "$fail" -eq 0 ] && echo "expected 62 assertions, ran $pass — update the count in this file" >&2
  exit 1
}
