#!/usr/bin/env bash
# The restore drill's count ratchet, exercised.
#
# WHAT THIS PROVES, AND WHAT IT DOES NOT:
#
# It runs the real `drill-ledger.sh` functions — not a copy — against files in
# a temp directory, and asserts the floor each one produces. That covers the
# defect it was written for: a document humans write in could lower the bar.
#
# It does NOT run the drill. `restore-drill.sh` needs pgbackrest, a stanza, a
# second cluster and sudo, and has still never been run once end to end. As
# `mokawlon-3a` put it: the half that has never been through a real restore is
# the half with a parser in it, and testing a parser against a hand-written
# OPS.md proves least, because the hand-written file is exactly the well-formed
# case. The five states below include the malformed ones on purpose, and the
# last test asserts a property of the SCRIPT rather than of the functions.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. ./drill-ledger.sh

pass=0; fail=0
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
NOW=1788000000   # a fixed "now" — this test may not depend on the clock

is() { # is <label> <got> <want>
  if [ "$2" = "$3" ]; then pass=$((pass+1)); printf '  ok   %s\n' "$1"
  else fail=$((fail+1)); printf '  FAIL %s\n       got  %s\n       want %s\n' "$1" "${2:-<empty>}" "${3:-<empty>}"; fi
}

TABLE='| run | target | wall clock | rows |
|---|---|---|---|
| 2026-08-01 03:00 UTC | 2026-08-01 02:30:00+00 | 402s | accounts 3012 · requests 4 · complaints 2 |
| 2026-09-01 03:00 UTC | 2026-09-01 02:30:00+00 | 412s | accounts 3074 · requests 5 · complaints 2 |'
NOTE='## Incident 2026-09-09

Restored a subset by hand: accounts 12 recovered from the dump.'

floor_for() { # floor_for <ops-content|-> ; fresh dirs each time
  local ops="$T/OPS.md" led="$T/drill-history.tsv"
  rm -f "$ops" "$led"
  [ "$1" = "-" ] || printf '%s\n' "$1" > "$ops"
  ledger_seed_from_ops "$led" "$ops" 2>/dev/null
  ledger_prev "$led" "$NOW"
}

echo "== mokawlon-3a's five file states, against the ratchet that no longer reads them"
is "normal history, two drills"        "$(floor_for "# OPS

## Restore drills

$TABLE")" "3074"
is "no file yet"                       "$(floor_for -)" ""
is "header only, no drills"            "$(floor_for "# OPS

## Restore drills

| run | target | wall clock | rows |
|---|---|---|---|")" ""
is "an ops note appended BELOW table"  "$(floor_for "# OPS

## Restore drills

$TABLE

$NOTE")" "3074"
is "the same note placed ABOVE table"  "$(floor_for "# OPS

$NOTE

## Restore drills

$TABLE")" "3074"

echo "== the cases that defeat an anchored grep"
is "a drill row pasted into a note" "$(floor_for "# OPS

## Restore drills

$TABLE

## Incident

Last month's row for reference:

| 2026-08-01 03:00 UTC | 2026-08-01 02:30:00+00 | 402s | accounts 12 · requests 4 · complaints 2 |")" "3074"

# What the MAX buys and what the ANCHOR buys are different, and only one of
# them was being tested. The max alone already means prose can never LOWER the
# floor — which is why reintroducing the unanchored grep here left all twenty
# tests green when it was mutated in. The anchor's own job is narrower: prose
# that does not imitate a drill row is not read at all, so the false-alarm
# surface is only prose shaped like the table.
is "ordinary prose mentioning a number is not read" "$(floor_for "# OPS

## Restore drills

$TABLE

## Note

Production has about accounts 50000 across all three years, for context.")" "3074"

# And the honest limit, asserted rather than described: a hand-written line
# that DOES imitate the row shape is read, and can only RAISE the seeded floor.
# A floor that is too high fails the next drill loudly, which is the direction
# to fail in.
is "prose that imitates the row shape raises, never lowers" "$(floor_for "# OPS

## Restore drills

$TABLE
| nonsense | nonsense | 0s | accounts 999999 · requests 0 · complaints 0 |")" "999999"

echo "== the ledger itself"
mk() { rm -f "$T/l.tsv"; printf '%s\n' "$LEDGER_HEADER" > "$T/l.tsv"; }
row() { ledger_append "$T/l.tsv" "$1" iso "$2" tgt 400 "$3" 5 2 - main; }

mk; row 100 100 3074; row 200 200 2900
is "high-water, not last drill"                   "$(ledger_prev "$T/l.tsv" "$NOW")" "3074"
mk; row 100 100 3074; row 200 200 3200
is "a bigger later drill raises it"               "$(ledger_prev "$T/l.tsv" "$NOW")" "3200"
mk; row 100 100 3074
is "an old-target drill is judged only against <= its own target" \
                                                  "$(ledger_prev "$T/l.tsv" 50)" ""
is "...and the same ledger still holds for a normal target" \
                                                  "$(ledger_prev "$T/l.tsv" "$NOW")" "3074"
mk
is "a header-only ledger is a baseline, not a zero" "$(ledger_prev "$T/l.tsv" "$NOW")" ""
rm -f "$T/l.tsv"
is "a missing ledger is a baseline"                 "$(ledger_prev "$T/l.tsv" "$NOW")" ""
printf '%s\n' "$LEDGER_HEADER" > "$T/l.tsv"; printf 'garbage\n\n1\t2\n' >> "$T/l.tsv"; row 100 100 3074
is "short and garbage lines are skipped, not coerced to 0" \
                                                  "$(ledger_prev "$T/l.tsv" "$NOW")" "3074"

echo "== the floor, from whichever source is strongest"
mk; row 100 100 3074
is "primary beats a weaker ledger"       "$(ledger_floor "$T/l.tsv" "$NOW" 3200)" "3200 the primary, counted at this target"
is "ledger beats a weaker primary"       "$(ledger_floor "$T/l.tsv" "$NOW" 3000)" "3074 the previous drills"
is "ledger alone when the primary is silent" "$(ledger_floor "$T/l.tsv" "$NOW" "")" "3074 the previous drills"
is "a primary count of 0 is not a floor" "$(ledger_floor "$T/l.tsv" "$NOW" 0)" "3074 the previous drills"
rm -f "$T/l.tsv"
is "primary alone on a fresh box — the drill that gates Phase A" \
                                         "$(ledger_floor "$T/l.tsv" "$NOW" 3000)" "3000 the primary, counted at this target"
is "neither source has anything to say"  "$(ledger_floor "$T/l.tsv" "$NOW" "")" ""
is "a fresh box whose target predates the database" "$(ledger_floor "$T/l.tsv" "$NOW" 0)" ""
mk; row 100 100 3074
is "an old target still gets the primary's answer for that instant" \
                                         "$(ledger_floor "$T/l.tsv" 50 12)" "12 the primary, counted at this target"

echo "== the seed happens once, and then OPS.md has no authority at all"
rm -f "$T/OPS.md" "$T/drill-history.tsv"
printf '%s\n' "# OPS

## Restore drills

$TABLE" > "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" 2>/dev/null
printf '\n%s\n' "$NOTE" >> "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" 2>/dev/null
is "a note added after the seed changes nothing" "$(ledger_prev "$T/drill-history.tsv" "$NOW")" "3074"
printf '%s\n' "> replaced by hand: accounts 12" > "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" 2>/dev/null
is "OPS.md replaced wholesale changes nothing"   "$(ledger_prev "$T/drill-history.tsv" "$NOW")" "3074"

echo "== a property of the script, not of the functions"
# The defect was that the drill read its floor out of OPS.md. Assert it does
# not, in a way that fails if somebody reintroduces the grep — the functions
# being right is no protection if the script stops calling them.
ops_reads=$(grep -n '"\$OPS"' restore-drill.sh | grep -vE 'ledger_seed_from_ops|\[ -f "\$OPS" \]|>> "\$OPS"|> "\$OPS"|dirname "\$OPS"' || true)
is "restore-drill.sh reads \$OPS only to append and to seed" "${ops_reads:-none}" "none"
is "the drill sources the ledger" \
   "$(grep -cE '^\. "\$\(dirname "\$\{BASH_SOURCE\[0\]\}"\)/drill-ledger\.sh"$' restore-drill.sh)" "1"
# The undershoot check must be ABOVE the pg_ctl stop that made it dead code.
stop_line=$(grep -n 'pg_ctl" -D "\$DRILL" -m immediate -w stop >/dev/null$' restore-drill.sh | head -1 | cut -d: -f1)
behind_line=$(grep -n 'DRILL_MAX_BEHIND' restore-drill.sh | head -1 | cut -d: -f1)
is "the undershoot check runs while the cluster is still up" \
   "$([ -n "$behind_line" ] && [ -n "$stop_line" ] && [ "$behind_line" -lt "$stop_line" ] && echo yes || echo no)" "yes"
# ...and must refuse, not pass, when its query cannot run.
is "a psql that cannot answer the undershoot check is a refusal" \
   "$(grep -c 'if ! behind=' restore-drill.sh)" "1"
# The primary's floor must be counted AT THE TARGET. A live count would need an
# argument about growth between the target and now, and that argument would be
# made once in a comment and never checked again.
is "the primary is counted at the target, not live" \
   "$(grep -c "FROM accounts WHERE created_at <= '\$TARGET'::timestamptz" restore-drill.sh)" "1"
# ...and the answer must reach the floor. The query existing proves nothing if
# its result is dropped on the way — which is how the lower bound on the target
# came to be written, run, and ignored.
is "the primary's answer is what the floor is computed from" \
   "$(grep -c 'ledger_floor "\$LEDGER" "\$target_epoch" "\$primary_floor"' restore-drill.sh)" "1"
# A drill with no floor at all must say so out loud. It is the state the whole
# finding was about, and printing it to stdout is not the same as raising it.
is "a drill with no floor from either source alerts" \
   "$(awk '/no floor available from either/ { print prev } { prev = $0 }' restore-drill.sh | grep -c 'alert ')" "1"

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
