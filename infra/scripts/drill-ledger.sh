#!/usr/bin/env bash
# The restore drill's count ratchet, and the file it reads.
#
# WHY THIS IS ITS OWN FILE, TWICE OVER:
#
# 1. The ratchet used to read OPS.md — a document humans write in. It took the
#    last `accounts N` ANYWHERE in the file, so an incident note reading
#    "Restored a subset by hand: accounts 12 recovered from the dump" set the
#    floor to 9 and a restore returning 10 of 3,000 accounts passed. It did not
#    error; it silently lowered the bar, which is worse than breaking.
#    (`mokawlon-3a`, who executed the five file states rather than reading them.)
#
#    Anchoring the grep to the table's row shape fixes that instance. It does
#    not fix the class: prose can imitate any shape it can see, including a
#    drill row pasted into a note. So the ratchet now reads a file that only
#    this script writes and no human is asked to edit. OPS.md stays the human
#    record and has no authority over the bar in either direction.
#
# 2. These functions exist so the tests can run THE RATCHET rather than a copy
#    of it in a test file. A second implementation that agrees with the first is
#    the thing this project keeps getting wrong.
#
# Ledger format — tab-separated, one line per recorded drill, `#` comments:
#   run_at_epoch  run_at_iso  target_epoch  target_iso  elapsed_s \
#   accounts  requests  complaints  newest  stanza

LEDGER_HEADER='# restore-drill history — written by restore-drill.sh, read by its count ratchet.
# Do not hand-edit: the drill trusts this file and nothing else for the floor.
# run_at_epoch	run_at_iso	target_epoch	target_iso	elapsed_s	accounts	requests	complaints	newest	stanza'

# The high-water mark of accounts over drills aimed at or before this target.
#
# MAX, not last: "the previous drill" lets any one short-but-passing run lower
# the bar for the next, which is the same silent-downgrade shape as the prose
# bug. A high-water mark can only be raised by evidence.
#
# `target_epoch <= t`: a deliberate point-in-time drill to an old target
# legitimately restores fewer rows, and should be judged only against drills
# aimed no later than itself. It cannot lower anything for later runs — those
# take the max, and a small number never wins a max.
ledger_prev() {
  local ledger=$1 target_epoch=$2
  [ -f "$ledger" ] || return 0
  awk -F'\t' -v t="$target_epoch" '
    /^#/ { next }
    $3 + 0 <= t + 0 && $6 + 0 > m { m = $6 + 0 }
    END { if (m > 0) print m }   # no field-count guard: $6 of a short line is
                                 # empty, empty+0 is 0, and 0 cannot win a max
                                 # that has to clear 0 to be printed at all.
  ' "$ledger" 2>/dev/null || true
}

# One-time carry-over for a box that drilled before the ledger existed.
#
# Without it, the first run after this change finds no ledger, takes the
# "this run becomes the baseline" branch, and resets the floor to nothing —
# silently, on a box with a year of drill history. That is the bug being fixed,
# arriving through the fix.
#
# This is the one place OPS.md is read, it is anchored to the row the drill
# writes, and it takes the max. A prose line that imitates the row shape can
# therefore only ever RAISE the floor, which fails loudly on the next drill
# instead of quietly passing a short restore. Seeded at target_epoch 0 so the
# carried floor applies to every later drill regardless of its target.
ledger_seed_from_ops() {
  local ledger=$1 ops=$2
  [ -f "$ledger" ] && return 0
  [ -f "$ops" ] || return 0
  local seed
  seed=$(grep -oE '^\| .* \| accounts [0-9]+ · requests [0-9]+ · complaints [0-9]+ \|$' "$ops" 2>/dev/null \
         | grep -oE 'accounts [0-9]+' | awk '{ if ($2 + 0 > m) m = $2 + 0 } END { if (m > 0) print m }' || true)
  [ -n "${seed:-}" ] || return 0
  printf '%s\n' "$LEDGER_HEADER" > "$ledger"
  printf '0\t-\t0\t(carried from OPS.md)\t0\t%s\t0\t0\t-\t-\n' "$seed" >> "$ledger"
  echo "==> carried a floor of $seed accounts over from $ops into $ledger" >&2
}

ledger_append() {
  local ledger=$1; shift
  [ -f "$ledger" ] || printf '%s\n' "$LEDGER_HEADER" > "$ledger"
  local IFS=$'\t'
  printf '%s\n' "$*" >> "$ledger"
}

# The floor, from the strongest evidence available rather than from one source.
#
# `mokawlon-90`: the ratchet is inert on exactly one drill — the first on a
# fresh box, where there is no ledger and no OPS.md to seed from — and that is
# the drill that gates Phase A. The check that catches "a base backup that was
# short at a correct target" printed an informational line on the run that
# licenses the migration.
#
# The primary is a better witness than any previous drill, because the drill is
# restoring THAT database: ask it how many accounts existed at the instant being
# restored to, rather than taking another restore's word for it. Counting by
# `created_at <= target` instead of counting live rows means the answer needs no
# reasoning about growth between the target and now — and deletions since the
# target make it an UNDERCOUNT, never an over-count, which is the safe direction
# for a floor.
#
# Taken as a max alongside the ledger so it strengthens every drill, not only
# the first. Prints the source, because "3074, and here is who says so" is the
# line you want at 3am.
ledger_floor() { # ledger_floor <ledger> <target_epoch> <primary_count|""> -> "<n> <source>"
  local ledger=$1 target_epoch=$2 primary=${3:-}
  local best src
  best=$(ledger_prev "$ledger" "$target_epoch")
  src='the previous drills'
  # No `$primary -gt 0` guard: a primary count of 0 — a target predating the
  # database — cannot clear `-gt ${best:-0}` and so cannot become a floor.
  if [ -n "$primary" ] && [ "$primary" -gt "${best:-0}" ]; then
    best=$primary
    src='the primary, counted at this target'
  fi
  [ -n "${best:-}" ] && printf '%s %s\n' "$best" "$src"
}
