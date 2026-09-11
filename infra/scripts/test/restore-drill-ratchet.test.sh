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
NOW=1790000000   # 2026-09-18, after both fixture drills. A fixed "now": this test may not depend on the real clock

# The epoch resolver the seed is given. In the drill this is Postgres; here it
# is a table, because what is under test is the seeding and the anchor, not a
# date library. It REFUSES anything it does not recognise, which is the case
# the seed has to handle safely.
resolve() {
  case "$1" in
    2026-08-01*) echo 1785898800 ;;
    2026-09-01*) echo 1788577200 ;;
    2020-01-01*) echo 1577836800 ;;
    *) return 1 ;;
  esac
}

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
  ledger_seed_from_ops "$led" "$ops" resolve 2>/dev/null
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

# Scoping each carried row to its own target narrowed this further than
# intended, and the narrowing is worth asserting: a row-shaped line has to
# carry a target the parser accepts before it is read at all.
is "row-shaped prose with an unreadable target is skipped" "$(floor_for "# OPS

## Restore drills

$TABLE
| nonsense | nonsense | 0s | accounts 999999 · requests 0 · complaints 0 |")" "3074"

# And the honest limit that remains, asserted rather than described: a line
# that imitates the row shape AND carries a real target — a drill row pasted
# into a note is exactly that — is read, and can only RAISE the seeded floor.
# A floor that is too high fails the next drill loudly, which is the direction
# to fail in, and the ledger header says how to undo it.
is "row-shaped prose with a real target still raises" "$(floor_for "# OPS

## Restore drills

$TABLE
| pasted | 2026-09-01 02:30:00+00 | 0s | accounts 999999 · requests 0 · complaints 0 |")" "999999"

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

echo "== mokawlon-3a: a carried row is scoped to its own target, not to epoch 0"
seed_at() { # seed_at <ops> <target_epoch>
  local ops="$T/OPS.md" led="$T/drill-history.tsv"
  rm -f "$ops" "$led"; printf '%s\n' "$1" > "$ops"
  ledger_seed_from_ops "$led" "$ops" resolve 2>/dev/null
  ledger_prev "$led" "$2"
}
HIST="# OPS

## Restore drills

$TABLE"
# The whole point: a box with a year of history, drilling to 2020. Seeded at
# epoch 0 the carried 3074 applied here and the drill could not pass. Scoped to
# its own target, nothing in the ledger speaks about 2020 and the primary — which
# knows 450 accounts existed then — is free to supply the floor.
is "a 2020 target sees no carried floor"      "$(seed_at "$HIST" 1577836800)" ""
is "a 2026 target sees the carried floor"     "$(seed_at "$HIST" "$NOW")" "3074"
is "a target between the two carried rows"    "$(seed_at "$HIST" 1786000000)" "3012"
# ...and the primary is what fills the gap the scoping opens.
rm -f "$T/l2.tsv"; ledger_seed_from_ops "$T/l2.tsv" "$T/OPS.md" resolve 2>/dev/null
is "the primary supplies the 2020 floor the ledger cannot" \
   "$(ledger_floor "$T/l2.tsv" 1577836800 450)" "450 the primary, counted at this target"

# A row whose target will not parse is skipped, never carried at 0 — carrying
# nothing is safe because the primary covers every target.
is "an unparseable target is skipped, not seeded at 0" "$(seed_at "# OPS

## Restore drills

| ? | last tuesday | 400s | accounts 5000 · requests 0 · complaints 0 |" 1)" ""
is "...and its count is not carried at any target either" "$(seed_at "# OPS

## Restore drills

| ? | last tuesday | 400s | accounts 5000 · requests 0 · complaints 0 |" "$NOW")" ""

echo "== mokawlon-3a: the documented recovery must not orphan the record"
# Three states of the same file, and the middle caller used to disagree with the
# other two about which of them counts as empty.
#
#   no ledger at all             floor none   witness 0   seed re-carries
#   seeded from OPS.md           floor 3074   witness 1   n/a
#   header-only, after recovery  floor none   witness 0   seed re-carries  <- was NO
#
# The third is the state the ledger's own header tells an operator to create:
# delete the bad carried row, keep the header. While the seed keyed on file
# existence and the witness on data rows, following those instructions made the
# history in OPS.md unreachable forever — nobody asked again.
recover() { # recover <ops-content> -> floor after stripping the ledger to its header
  local ops="$T/OPS.md" led="$T/r.tsv"
  rm -f "$ops" "$led"; printf '%s\n' "$1" > "$ops"
  ledger_seed_from_ops "$led" "$ops" resolve 2>/dev/null
  grep '^#' "$led" > "$led.h" && mv "$led.h" "$led"      # the documented recovery
  ledger_seed_from_ops "$led" "$ops" resolve 2>/dev/null  # the next drill
  ledger_prev "$led" "$NOW"
}
is "a header-only ledger is re-seeded from the record" "$(recover "# OPS

## Restore drills

$TABLE")" "3074"
is "...and the witness and the seed agree it was empty" \
   "$(printf '%s\n' "$LEDGER_HEADER" > "$T/w.tsv"; ledger_data_rows "$T/w.tsv")" "0"
is "...while a ledger with a real row is not re-seeded" \
   "$(rm -f "$T/x.tsv"; ledger_append "$T/x.tsv" 0 iso 100 tgt 0 999 0 0 - -
      ledger_seed_from_ops "$T/x.tsv" "$T/OPS.md" resolve 2>/dev/null
      ledger_prev "$T/x.tsv" "$NOW")" "999"

echo "== the seed happens once, and then OPS.md has no authority at all"
rm -f "$T/OPS.md" "$T/drill-history.tsv"
printf '%s\n' "# OPS

## Restore drills

$TABLE" > "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" resolve 2>/dev/null
printf '\n%s\n' "$NOTE" >> "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" resolve 2>/dev/null
is "a note added after the seed changes nothing" "$(ledger_prev "$T/drill-history.tsv" "$NOW")" "3074"
printf '%s\n' "> replaced by hand: accounts 12" > "$T/OPS.md"
ledger_seed_from_ops "$T/drill-history.tsv" "$T/OPS.md" resolve 2>/dev/null
is "OPS.md replaced wholesale changes nothing"   "$(ledger_prev "$T/drill-history.tsv" "$NOW")" "3074"

# The seven assertions that used to sit here grepped `restore-drill.sh` for
# text — that the undershoot check is above the `pg_ctl stop`, that its guard is
# `if !`, that the primary's answer reaches the floor, that the drill sources
# this file. `mokawlon-40` showed six of the seven survive a mutation that
# neuters the script (`exit 1` -> `:` leaves every grepped string in place), and
# that the seventh was green over a live failure: `provision-db.sh` never
# installed `drill-ledger.sh`, so the drill died on its source line on the only
# box that matters while the repo copy grepped clean.
#
# They have moved to `restore-drill-e2e.test.sh`, which runs the whole script
# against fake `psql`/`pg_ctl`/`pgbackrest` and catches both. A test that can
# only see the text is worse than no test where it reads as coverage.

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
