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
    2099-01-01*) echo 4070908800 ;;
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
# run_at_epoch first, and it has to be at or after the target: a drill cannot
# restore to a point after it ran, and `ledger_append` refuses a row that says
# otherwise — the same rule `ledger_lint` reads by.
row() { ledger_append "$T/l.tsv" "$(( $2 + 1000 ))" iso "$2" tgt 400 "$3" 5 2 - main; }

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

echo "== the recovery the header documents, which two findings pulled opposite ways"
# `mokawlon-3a`: keying the seed on file existence meant the documented recovery
# — delete the bad carried row, keep the header — left the file existing, so the
# history in OPS.md was unreachable forever.
# `mokawlon-40`: keying it on data rows instead made that same recovery
# RE-CARRY the poisoned row, so the drill stayed wedged, and `DRILL_BASELINE`
# was no escape because the seed runs before the floor is read.
#
# Both proxies are wrong because neither is the fact. The seed now writes
# `# carried-from-ops:`, which `ledger_data_rows` skips by construction.
#
#   state                              floor   witness  marker  re-carries?
#   no ledger at all                   none    0        no      yes
#   after the carry-over               3074    1        yes      no
#   data rows deleted (the recovery)   none    0        yes      no   <- both fixed
#   whole file deleted (NOT recovery)  none    0        no      yes  <- says so
poisoned() { printf '%s\n' "# OPS

## Restore drills

$TABLE
| pasted from a colleague | 2026-09-01 02:30:00+00 | 0s | accounts 999999 · requests 1 · complaints 1 |"; }
seed_once() { ledger_seed_from_ops "$T/r.tsv" "$T/OPS.md" resolve 2>/dev/null; }

rm -f "$T/OPS.md" "$T/r.tsv"; poisoned > "$T/OPS.md"; seed_once
is "a pasted row wedges the floor, as documented"  "$(ledger_prev "$T/r.tsv" "$NOW")" "999999"

grep '^#' "$T/r.tsv" > "$T/r.h" && mv "$T/r.h" "$T/r.tsv"   # THE documented recovery
seed_once
is "deleting the data rows recovers: no floor from the ledger" \
                                                   "$(ledger_prev "$T/r.tsv" "$NOW")" ""
is "...and the mark survived, so nothing was re-carried" \
                                                   "$(grep -c '^# carried-from-ops:' "$T/r.tsv")" "1"
is "...and the witness reads it as no drills, which it is" \
                                                   "$(ledger_data_rows "$T/r.tsv")" "0"
is "...so the primary supplies the floor instead"  "$(ledger_floor "$T/r.tsv" "$NOW" 3074)" "3074 the primary, counted at this target"

rm -f "$T/r.tsv"; seed_once                                  # NOT a recovery
is "deleting the whole file carries the poison back"  "$(ledger_prev "$T/r.tsv" "$NOW")" "999999"
is "...which is why the header says not to"          "$(grep -c 'Deleting this whole file does NOT recover' drill-ledger.sh)" "1"

# An OPS.md that EXISTS and holds no drill rows is a different path from one
# that does not exist, and it must mark itself too — otherwise the next drill
# carries that run's own row back in beside the ledger row it already wrote.
rm -f "$T/OPS.md" "$T/r.tsv"
printf '%s\n' "# OPS

## Restore drills

| run | target | wall clock | rows |
|---|---|---|---|" > "$T/OPS.md"
seed_once
is "an OPS.md with no drill rows still marks itself done" \
                                                   "$(grep -c '^# carried-from-ops:' "$T/r.tsv")" "1"
ledger_append "$T/r.tsv" 200 iso 100 tgt 0 3074 0 0 - -
printf '%s\n' "$TABLE" >> "$T/OPS.md"; seed_once
is "...so its own row is not carried back either"  "$(awk '/^#/{next} NF{n++} END{print n+0}' "$T/r.tsv")" "1"

# And the fact is RECORDED rather than inferred from the file being there. A
# ledger that exists because a row was appended to it, and has never been
# through the seed, must still be seeded — which is the case every proxy for
# this gets wrong and the mark gets right.
rm -f "$T/OPS.md" "$T/r.tsv"
printf '%s\n' "# OPS

## Restore drills

$TABLE" > "$T/OPS.md"
ledger_append "$T/r.tsv" 200 iso 50 tgt 0 10 0 0 - -  # a file, but never seeded
seed_once
is "a ledger that exists but was never seeded is seeded" \
                                                   "$(ledger_prev "$T/r.tsv" "$NOW")" "3074"

# The duplicate the mark also prevents: a box whose OPS.md did not exist on the
# first drill. Without a mark written on that empty pass, the NEXT drill carries
# that run's own OPS.md row back in beside the ledger row it already wrote.
rm -f "$T/OPS.md" "$T/r.tsv"; seed_once
is "a first drill with no OPS.md still marks itself done" \
                                                   "$(grep -c '^# carried-from-ops:' "$T/r.tsv")" "1"
ledger_append "$T/r.tsv" 200 iso 100 tgt 0 3074 0 0 - -
printf '%s\n' "# OPS

## Restore drills

$TABLE" > "$T/OPS.md"; seed_once
is "...so its own row is not carried back as a duplicate" \
                                                   "$(awk '/^#/{next} NF{n++} END{print n+0}' "$T/r.tsv")" "1"

echo "== mokawlon-3a: the seed reports what landed, not what it attempted"
# `carried` was incremented unconditionally while `ledger_append` can refuse, so
# the summary said "carried 2" over one written row — `contractors` returning
# `docs.length - quarantined` again, in a different file. The three numbers and
# the file now have to agree.
seedreport() { # seedreport <ops-content> -> "carried/skipped/refused/written"
  local ops="$T/sr.md" led="$T/sr.tsv" out
  rm -f "$ops" "$led"; printf '%s\n' "$1" > "$ops"
  out=$(ledger_seed_from_ops "$led" "$ops" resolve 2>&1)
  printf '%s/%s/%s/%s' \
    "$(printf '%s' "$out" | grep -oE 'carried [0-9]+' | awk '{print $2}' || true)" \
    "$(printf '%s' "$out" | grep -oE 'skipped [0-9]+' | awk '{print $2}' || true)" \
    "$(printf '%s' "$out" | grep -oE 'REFUSED [0-9]+' | awk '{print $2}' || true)" \
    "$(ledger_data_rows "$led")"
}
GOOD="| 2026-09-01 03:00 UTC | 2026-09-01 02:30:00+00 | 412s | accounts 3074 · requests 5 · complaints 2 |"
HEAD2="| run | target | wall clock | rows |
|---|---|---|---|"
is "one good row: carried one, wrote one"          "$(seedreport "$HEAD2
$GOOD")" "1///1"
# A future-dated target is refused by the GRAMMAR; an unreadable one is skipped
# by the RESOLVER. Different things, and an operator would act on them
# differently, so they are counted apart.
is "a future target is refused, not counted as carried" \
   "$(seedreport "$HEAD2
$GOOD
| 2026-09-02 03:00 UTC | 2099-01-01 00:00:00+00 | 412s | accounts 9999 · requests 5 · complaints 2 |")" "1//1/1"
is "an unreadable target is skipped, which is the other thing" \
   "$(seedreport "$HEAD2
$GOOD
| 2026-09-03 03:00 UTC | last tuesday | 412s | accounts 1 · requests 5 · complaints 2 |")" "1/1//1"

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

echo "== mokawlon-3a: ten fields of the RIGHT KIND, not just ten fields"
# The lint validated arity and every reader does arithmetic, so a ten-field row
# could pass and be read as something else entirely. The one that is a typo
# rather than an attack is the third: `target_iso` sits directly beside
# `target_epoch`, and the header now invites an operator into this file.
lintrow() { # lintrow <field3> <field6>
  rm -f "$T/lint.tsv"; printf '%s\n' "$LEDGER_HEADER" > "$T/lint.tsv"
  printf '1799999999\tiso\t%s\ttgt\t400\t%s\t5\t2\t-\tmain\n' "$1" "$2" >> "$T/lint.tsv"
  ledger_lint "$T/lint.tsv" >/dev/null 2>&1 && echo accepted || echo refused
}
is "a well-formed row is accepted"                 "$(lintrow 1789041600 3074)" "accepted"
is "a DATE typed into the epoch column is refused" "$(lintrow 2026-09-11 3074)" "refused"
# ...and the floor no longer reads it either, which is a separate guarantee.
# Bare `+ 0` made awk read `2026-09-11` as 2026, so the row landed in 1970, was
# in scope for a target the legitimate drill is not, and its count became the
# floor for drills it says nothing about. `ledger_prev` skipping what it cannot
# read as a number means that holds even for a caller who never linted — which
# two of the five readers deliberately do not. (`mokawlon-3a`: the writer and
# the validator shared a definition; the reader that COERCES was not among them.)
is "...and the floor skips it rather than reading 2026" \
   "$(rm -f "$T/x.tsv"; printf '%s\n' "$LEDGER_HEADER" > "$T/x.tsv"
      printf '1799999999\tiso\t1789041600\ttgt\t400\t3074\t5\t2\t-\tmain\n' >> "$T/x.tsv"
      printf '1799999999\tiso\t2026-09-11\ttgt\t400\t9999\t5\t2\t-\tmain\n' >> "$T/x.tsv"
      ledger_prev "$T/x.tsv" 100000)" ""
is "...while the row it CAN read is still the floor at a later target" \
   "$(ledger_prev "$T/x.tsv" 1799999999)" "3074"
is "an epoch in scientific notation is refused"    "$(lintrow 1e99 3000)" "refused"
is "a count with a stray character is refused"     "$(lintrow 1789041600 3074x)" "refused"
is "a negative count is refused"                   "$(lintrow 1789041600 -5)" "refused"
# `mokawlon-90`: `1e99` was only the SPELLING of a fat-fingered epoch. The same
# harm in plain decimal passes `^[0-9]+$`, puts a real drill out of scope for
# every target, and drops its count out of the max — the silent direction. A
# drill cannot restore to a point after it ran, so the bound is structural.
is "an epoch after the run that recorded it is refused" \
   "$(rm -f "$T/b.tsv"; printf '%s\n' "$LEDGER_HEADER" > "$T/b.tsv"
      printf '1789101130\tiso\t99999999999\ttgt\t400\t9001\t5\t2\t-\tmain\n' >> "$T/b.tsv"
      ledger_lint "$T/b.tsv" >/dev/null 2>&1 && echo accepted || echo refused)" "refused"
# ...and a carried row survives it, which it did not at first: the seed wrote a
# run_at_epoch of 0, so every carry-over claimed a target after its own run.
is "a carried row satisfies the same bound" \
   "$(rm -f "$T/c.tsv" "$T/OPS.md"; printf '%s\n' "# OPS

## Restore drills

$TABLE" > "$T/OPS.md"
      ledger_seed_from_ops "$T/c.tsv" "$T/OPS.md" resolve 2>/dev/null
      ledger_lint "$T/c.tsv" >/dev/null 2>&1 && echo accepted || echo refused)" "accepted"
# The last two were harmless before only by accident — awk truncates `3074x` at
# the first non-digit, and a negative cannot win a max. Neither was a decision.

echo
echo "$pass passed, $fail failed"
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
[ "$fail" -eq 0 ] && [ "$pass" -eq 56 ] || {
  [ "$fail" -eq 0 ] && echo "expected 56 assertions, ran $pass — update the count in this file" >&2
  exit 1
}
