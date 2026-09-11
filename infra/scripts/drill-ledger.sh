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

# ONE definition of "not a data row", and one of the mark, used by every reader.
#
# Three functions depended on `^#` meaning "comment" and a fourth on
# `^# carried-from-ops:` meaning "already carried", and nothing said so once.
# `mokawlon-3a` made them disagree five ways — no space after the hash, a
# leading space, a tab, a capital — and every disagreement lands in the silent
# direction: the mark is not found, the seed carries OPS.md again, and if OPS.md
# still holds a poisoned row the drill re-wedges. A marker with a LEADING SPACE
# is worse: `ledger_prev` parses it as a data row, harmless only by the accident
# that `$6` is empty and 0 cannot win a max.
#
# The marker made the FACT explicit and left its ENCODING implicit, which is a
# smaller version of the same mistake. So: one pattern, and `ledger_lint` below
# refuses anything outside the grammar rather than letting it read as a comment.
# This file is bash. It SOURCES cleanly under zsh and then fails at call time,
# inside `ledger_row_problem`, on nested array index expansion — which is how it
# stayed invisible. The failure is in the safe direction (zsh rejects every row
# rather than accepting a bad one), so there is no security argument for this
# guard.
#
# The argument is that an investigator's reproduction has to be the same
# instrument as the thing being investigated. I found the split while
# reproducing `mokawlon-3a`'s finding — the moment a mismatch is most expensive,
# because a harness that behaves differently for environment reasons looks
# exactly like a behaviour difference in the code. One sentence at source time
# beats "bad substitution at line 6 of a function you did not write".
[ -n "${BASH_VERSION:-}" ] || {
  echo "drill-ledger.sh requires bash; this shell is not one" >&2
  return 1 2>/dev/null || exit 1
}

LEDGER_COMMENT_RE='^#'
LEDGER_MARK_RE='^# carried-from-ops: [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z$'

LEDGER_HEADER='# restore-drill history — written by restore-drill.sh, read by its count ratchet.
# Do not hand-edit: the drill trusts this file and nothing else for the floor.
# To correct a bad one-time carry-over from OPS.md — a note shaped like a drill
# row can raise the floor and wedge every later drill — DELETE THE DATA ROWS,
# the ones not starting with '#'. Keep the comment lines: the
# `carried-from-ops:` mark below is what stops the same rows being carried in
# again, and the floor then comes from the primary, which is the better source.
# Deleting this whole file does NOT recover — it removes the mark too, and the
# next drill carries the same rows straight back out of OPS.md.
# A drill FAILING for a floor that is too high says "the restore is short", so
# check this file before believing it.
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
  awk -F'\t' -v t="$target_epoch" -v c="$LEDGER_COMMENT_RE" '
    $0 ~ c { next }
    # SKIP WHAT CANNOT BE READ AS A NUMBER, here rather than by trusting that
    # somebody linted first. `ledger_append` and `ledger_lint` share one
    # definition of a valid row and both REJECT; this is the reader that
    # COERCES, and it was not among them — on a file the lint refuses, it
    # returned 1000000000 from `1e9`. Its correctness rested on call order, and
    # two of the five readers skip the lint deliberately.
    #
    # Skip rather than refuse: this function produces a number from what it can
    # read and holds no opinion about the file. Refusing belongs to the lint,
    # which the drill calls. (mokawlon-3a, narrowing their earlier suggestion to
    # exactly this.)
    #
    # NO APOSTROPHES IN HERE. This comment is inside a single-quoted awk
    # program, so one would close it — which is what happened when it was
    # written, and is the third language tonight in which a comment broke the
    # thing describing it.
    $3 !~ /^[0-9]+$/ || $6 !~ /^[0-9]+$/ { next }
    $3 + 0 <= t + 0 && $6 + 0 > m { m = $6 + 0 }
    END { if (m > 0) print m }   # no field-count guard: $6 of a short line is
                                 # empty, empty+0 is 0, and 0 cannot win a max
                                 # that has to clear 0 to be printed at all.
  ' "$ledger" 2>/dev/null || true
}

# How many drills with a row count this ledger records.
#
# A witness that a schema existed on this box: a drill that counted rows found
# tables to count them in. Used to tell "no schema yet" from "the restore came
# back without the schema", which are the same observation and opposite events.
ledger_data_rows() {
  local ledger=$1
  [ -f "$ledger" ] || { echo 0; return 0; }
  awk -v c="$LEDGER_COMMENT_RE" '$0 ~ c { next } NF > 0 { n++ } END { print n + 0 }' \
    "$ledger" 2>/dev/null || echo 0
}

# The anchored drill rows of an OPS.md, as `target<TAB>accounts`.
#
# This is the only place a document humans write in is read at all, so the
# anchor is here and the date parsing is not: this function has no notion of
# what a target means, which keeps the part prose can attack fully testable
# without a date library.
ops_drill_rows() {
  local ops=$1
  [ -f "$ops" ] || return 0
  grep -E '^\| [^|]* \| [^|]* \| [0-9]+s \| accounts [0-9]+ · requests [0-9]+ · complaints [0-9]+ \|$' \
    "$ops" 2>/dev/null \
  | awk -F' *\\| *' '{ n = $5; sub(/^accounts /, "", n); sub(/ .*$/, "", n); print $3 "\t" n }' || true
}

# One-time carry-over for a box that drilled before the ledger existed.
#
# Without it, the first run after this change finds no ledger, takes the
# "this run becomes the baseline" branch, and resets the floor to nothing —
# silently, on a box with a year of drill history. That is the bug being fixed,
# arriving through its own fix.
#
# EACH ROW IS CARRIED AT ITS OWN TARGET, not at epoch 0. Seeding everything at
# 0 was the first version and `mokawlon-3a` showed it cancelled the
# `target_epoch <= t` scoping eight lines above: a box with a year of history
# carried a floor of 3,074 that applied to every later drill regardless of its
# target, so a deliberate restore to 2020 — where the primary says 450 accounts
# existed and the drill would correctly find 450 — failed against a floor
# derived from today. It fails safe, but what it blocks is old-target
# rehearsal, and rehearsing a restore behind a bad deploy from several days ago
# is the thing the drill is FOR.
#
# `resolve` is a command that turns a target into epoch seconds. It is passed
# in rather than called directly because the authority on what a target means
# is the same `timestamptz` parser every comparison in the drill uses, and this
# file must stay runnable without one. A row whose target will not resolve is
# SKIPPED, never seeded at 0: the primary already supplies a correct floor at
# every target, so carrying nothing is strictly safer than carrying something
# aimed at the wrong instant.
#
# A prose line that imitates a drill row can therefore still RAISE the carried
# floor, and that value then lives in a file whose header says not to edit it.
# So the header says how to undo this, which is the part `mokawlon-3a` pointed
# out was missing: the recovery is to delete the carried rows and re-run.
ledger_seed_from_ops() { # ledger_seed_from_ops <ledger> <ops> <epoch-resolver>
  local ledger=$1 ops=$2 resolve=$3
  # "Have I already carried?" is RECORDED, not inferred.
  #
  # It was `[ -f "$ledger" ]`. `mokawlon-3a` showed that broke the recovery this
  # file's own header documents — delete the bad carried row, keep the header —
  # because the file still existed, so the history in OPS.md became unreachable
  # forever. Keying on `ledger_data_rows` instead fixed that and broke the other
  # half: `mokawlon-40` then showed the recovery re-carried the same poisoned row
  # and the drill stayed wedged, with `DRILL_BASELINE` no escape either, since
  # the seed runs before the floor is read.
  #
  # Both proxies are wrong because neither is the fact. File existence and row
  # count are two other things about this file, each of which happens to track
  # "have I carried?" until it does not. So the seed writes down that it ran.
  #
  # The marker is a comment, so `ledger_data_rows` skips it by construction and
  # the schema witness is unaffected — nobody has to remember that. And it makes
  # the header's instructions true: delete the DATA rows and the marker survives,
  # so nothing is re-carried and the floor comes from the primary, which is the
  # better source anyway.
  grep -qE "$LEDGER_MARK_RE" "$ledger" 2>/dev/null && return 0
  [ -f "$ops" ] || { _ledger_mark_carried "$ledger"; return 0; }
  local rows; rows=$(ops_drill_rows "$ops")
  if [ -z "${rows:-}" ]; then _ledger_mark_carried "$ledger"; return 0; fi
  # COUNT WHAT LANDED, NOT WHAT WAS ATTEMPTED. `carried` was incremented
  # unconditionally while `ledger_append` can refuse — a future-dated target, or
  # a field with a tab in it — so the summary said "carried 2" over one written
  # row, and the refusal went to stderr where it can be interleaved or lost
  # while the confident line stayed. That is `contractors` returning
  # `docs.length - quarantined` again: a number reported without being measured.
  # (`mokawlon-3a`.)
  #
  # `refused` is separate from `skipped` because they are different things to
  # act on: a target that would not parse is a row this script could not read,
  # and a refusal is a row the grammar would not take.
  local target n epoch carried=0 skipped=0 refused=0
  while IFS=$'\t' read -r target n; do
    [ -n "${target:-}" ] && [ -n "${n:-}" ] || continue
    if ! epoch=$("$resolve" "$target") || [ -z "${epoch:-}" ]; then
      skipped=$((skipped + 1)); continue
    fi
    # `run_at_epoch` is WHEN THIS WAS CARRIED, not 0. The lint's structural
    # bound is `target_epoch <= run_at_epoch` — a drill cannot restore to a
    # point after it ran — and a placeholder of 0 makes every carried row
    # violate it. The carry time is the honest answer anyway: the original run
    # time is not in OPS.md's row, and this is the instant this line appeared.
    if ledger_append "$ledger" "$(date -u +%s)" '(carried from OPS.md)' \
         "$epoch" "$target" 0 "$n" 0 0 - '-'; then
      carried=$((carried + 1))
    else
      refused=$((refused + 1))
    fi
  done <<<"$rows"
  [ "$carried" -gt 0 ] && echo "==> carried $carried drill row(s) over from $ops into $ledger" >&2
  [ "$skipped" -gt 0 ] && echo "==> skipped $skipped OPS.md row(s) whose target would not parse" >&2
  [ "$refused" -gt 0 ] && echo "==> REFUSED $refused OPS.md row(s) the ledger grammar would not take" >&2
  _ledger_mark_carried "$ledger"
  return 0
}

# Written whether or not anything was carried, and that is the point: on a box
# where OPS.md did not exist yet there is nothing to carry, and without the mark
# the NEXT drill would carry that run's own OPS.md row back in as a duplicate.
_ledger_mark_carried() {
  local ledger=$1
  [ -f "$ledger" ] || printf '%s\n' "$LEDGER_HEADER" > "$ledger"
  printf '# carried-from-ops: %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" >> "$ledger"
}

# A writer that cannot corrupt its own format.
#
# `$TARGET` reaches field 4 straight from the command line, and `timestamptz`
# accepts a tab inside a timestamp: `E'2026-01-01\t12:00:00+00'` parses. So a
# target with a tab in it passed canonicalisation and then wrote an eleven-field
# row, shifting every later column right by one. `ledger_prev` read `elapsed_s`
# as `accounts` and produced a floor of 412 where it should have been 3,071 —
# 330 of 3,071 accounts passing, in the one file whose header says the drill
# trusts it and nothing else. (`mokawlon-40`, who ran it.)
#
# The comment on `ledger_prev` reasons carefully about short lines and garbage
# while a LONG line walks through untouched: `$6` of an eleven-field row is a
# perfectly good number. Sanitising `$TARGET` at the top of the drill fixes that
# instance; refusing here fixes the class, because every field of every future
# row goes through this one function and none of them can be trusted to be
# tab-free by inspection.
# ONE definition of a valid data row, used by the writer and by the reader.
#
# It was only a reader. `ledger_lint` ran before `ledger_seed_from_ops`, so the
# seed could write a row the lint would have refused — an OPS.md target in the
# future carries in as `target_epoch` after `run_at_epoch`, and the NEXT run
# refuses the whole ledger with an error pointing at a line no human typed.
# Moving the lint after the seed made the refusal arrive on the right run, and
# left the bad row in the file: the write had already happened.
#
# So the rule lives where rows are made. `ledger_append` refuses one that breaks
# it, which means no caller can produce a file the reader will not take — and
# there is one grammar rather than a writer's idea of it and a reader's.
# (`mokawlon-3a`, who found the ordering; the second half is what the ordering
# alone could not fix.)
ledger_row_problem() { # <10 fields> -> prints the problem, exits 1 if any
  local f=("$@") i name
  if [ "${#f[@]}" -ne 10 ]; then
    echo "has ${#f[@]} fields, not 10"; return 1
  fi
  local NUM=(0 2 4 5 6 7) NAME=(run_at_epoch target_epoch elapsed_s accounts requests complaints)
  for i in "${!NUM[@]}"; do
    case ${f[${NUM[$i]}]} in
      ''|*[!0-9]*) echo "field $(( NUM[i] + 1 )) (${NAME[$i]}) is not a whole number: ${f[${NUM[$i]}]}"
                   return 1 ;;
    esac
  done
  # A drill cannot restore to a point after it ran.
  if [ "${f[2]}" -gt "${f[0]}" ]; then
    echo "claims a target (${f[2]}) after the run that recorded it (${f[0]})"; return 1
  fi
  return 0
}

ledger_append() {
  local ledger=$1; shift
  local f
  for f in "$@"; do
    case $f in
      *$'\t'*|*$'\n'*)
        echo "ledger_append: refusing a field containing a tab or newline: ${f@Q}" >&2
        return 1 ;;
    esac
  done
  local problem
  if problem=$(ledger_row_problem "$@"); then :; else
    echo "ledger_append: refusing a row that $problem" >&2
    return 1
  fi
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

# The grammar, refused rather than reinterpreted.
#
# This file has three kinds of line and nothing else: comment lines, one
# well-formed carry mark, and TSV rows of exactly ten fields. Anything else used
# to be READ as one of them — a mark with a leading space became a data row, a
# mark with no space after the hash became an ordinary comment — and both
# failures are silent and both end in the drill re-carrying a poisoned floor.
#
# A malformed line stops the drill. That is the house rule applied to the one
# file the drill trusts for its floor: a record it cannot parse is a record it
# must not act on. (`mokawlon-3a`, who produced the five ways to mangle it.)
ledger_lint() { # ledger_lint <ledger> -> prints the offending lines, exits 1
  local ledger=$1 n=0 bad=0 line problem
  [ -f "$ledger" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    n=$((n + 1))
    case $line in
      '' | *[!$' \t']*) : ;;
      *) continue ;;                                   # blank
    esac
    if [ -z "${line//[$' \t']/}" ]; then continue; fi
    case $line in
      '#'*)
        # A comment TRYING to be the mark and failing is the dangerous case: it
        # reads as an ordinary comment, so the mark is not found and the seed
        # carries again. Case-insensitive, and ANCHORED — the first version
        # asked whether a comment merely CONTAINED the name, and the header
        # explains the mark by name, so the lint failed the drill over its own
        # documentation.
        if printf '%s' "$line" | grep -qiE '^#[ \t]*carried-from-ops' &&
           ! printf '%s' "$line" | grep -qE "$LEDGER_MARK_RE"; then
          printf '  line %d is not a well-formed carry mark: %s\n' "$n" "$line"; bad=1
        fi
        continue ;;
    esac
    local IFS=$'\t'; local -a f=($line); unset IFS
    if problem=$(ledger_row_problem "${f[@]}"); then :; else
      printf '  line %d %s\n' "$n" "$problem"; bad=1
    fi
  done < "$ledger"
  [ "$bad" -eq 0 ]
}
