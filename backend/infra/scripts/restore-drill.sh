#!/usr/bin/env bash
# منصة مقاولون — restore a backup, prove it, and write down how long it took.
#
# Run on the db box as root, monthly and before every production migration.
# `INFRASTRUCTURE.md` and the migration plan both make this a hard gate: Phase A
# does not start until a backup has been restored ONCE and the number is
# recorded. A backup nobody has restored is a hypothesis.
#
#   ./restore-drill.sh                  # to 30 minutes ago
#   ./restore-drill.sh "2026-09-10 14:00:00+03"
#
# It restores into a SECOND cluster on 5433 and never touches the live one.
# The drill directory is destroyed at the start of each run, not the end, so a
# failed drill leaves its evidence on disk to look at.
set -euo pipefail

STANZA=${STANZA:-main}
DRILL=${DRILL:-/var/lib/postgresql/18/drill}
PORT=${PORT:-5433}
PRIMARY_PORT=${PRIMARY_PORT:-5432}
DB=${DB:-mokawlon}
BIN=${BIN:-/usr/lib/postgresql/18/bin}
OPS=${OPS:-/opt/mokawlon/OPS.md}
TARGET=${1:-$(date -u -d '30 minutes ago' '+%Y-%m-%d %H:%M:%S+00')}
LEDGER=${LEDGER:-$(dirname "$OPS")/drill-history.tsv}
# Addressable so the tests can see that an alert fired. This repository's own
# position is that an alerting path nobody has fired is a hypothesis, and that
# applied to every `alert` call in this file.
ALERT=${ALERT:-/usr/local/bin/alert}
alert() { command -v "$ALERT" >/dev/null && "$ALERT" "$@" || true; }
# shellcheck source=drill-ledger.sh
. "$(dirname "${BASH_SOURCE[0]}")/drill-ledger.sh"

# Two clusters, and nothing kept them apart. `PORT` and `PRIMARY_PORT` are
# independent, so a drill run with PORT=5432 on a box where the default cluster
# IS the primary counts its floor from the cluster it is testing — the
# tautology, arriving through the fix for the tautology. (`mokawlon-40`.)
if [ "$PORT" = "$PRIMARY_PORT" ]; then
  echo "FAILED: PORT and PRIMARY_PORT are both $PORT. The drill cluster and the" >&2
  echo "        primary must be different clusters, or the floor is measured from" >&2
  echo "        the restore it is meant to be checking." >&2
  exit 1
fi

# `$TARGET` is interpolated into four SQL statements and written into the
# ledger, and `timestamptz` accepts more than the shape this script writes —
# including a tab, which shifted every column of the ledger right by one and
# turned `elapsed_s` into the floor. Narrow it to the characters a timestamp
# needs, once, before anything reads it. (`mokawlon-40`.)
case $TARGET in
  *[!0-9:.+\ TZz-]*|'')
    echo "FAILED: '$TARGET' is not a timestamp this script will accept." >&2
    echo "        Use '2026-09-10 14:00:00+03' or '2026-09-10T14:00:00Z'." >&2
    exit 1 ;;
esac

echo "==> drill: restoring stanza '$STANZA' to '$TARGET'"
started=$(date +%s)

rm -rf "$DRILL"; install -d -o postgres -g postgres -m 700 "$DRILL"

# `--type=time` with `--target-action=promote`: recover to the instant, then
# come up writable as its own timeline. Without promote it sits in recovery and
# the count below blocks rather than answers.
sudo -u postgres pgbackrest --stanza="$STANZA" --delta --type=time \
  --target="$TARGET" --target-action=promote --pg1-path="$DRILL" restore

# The restored postgresql.conf is the live one, so it still carries
# `archive_command`. Left alone, a promoted drill cluster starts pushing WAL
# into the real repository on its own timeline and corrupts the archive it was
# restored from. This is the single most damaging way to get this script wrong.
sudo -u postgres tee -a "$DRILL/postgresql.auto.conf" >/dev/null <<EOF
archive_mode = off
archive_command = ''
port = $PORT
listen_addresses = '127.0.0.1'
EOF

sudo -u postgres "$BIN/pg_ctl" -D "$DRILL" -o "-p $PORT" -w -t 600 -l "$DRILL/drill.log" start

# From here the cluster comes down on the way out, whatever the way out is.
#
# It used to be stopped by a line on every failure path plus one in the middle
# of the script, and TWICE that arrangement produced the same bug: a check
# written below the middle stop, querying a cluster that was no longer running.
# Once it was the lower bound on the target, which never executed and reported a
# pass. Once it was the ledger's one-time carry-over, which could not parse a
# target and so silently carried nothing.
#
# A trap is not tidier, it is different in kind: the stop stops being a thing
# each new check has to be written above. Everything needing a database can be
# written in the order it makes sense in, and the cluster is up for all of it.
stop_drill_cluster() {
  sudo -u postgres "$BIN/pg_ctl" -D "$DRILL" -m immediate -w stop >/dev/null 2>&1 || true
}
trap stop_drill_cluster EXIT

for _ in $(seq 1 120); do
  sudo -u postgres psql -p "$PORT" -d "$DB" -tAc 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done

elapsed=$(( $(date +%s) - started ))

# Is there a schema to make assertions about?
#
# This drill is the gate Phase A does not begin without, and the migrations are
# Phase A. So on the box where it matters most, the first run happens against a
# database that exists and is empty: `SELECT count(*) FROM accounts` fails with
# `relation "accounts" does not exist`, and the drill reports "restored cluster
# does not answer" — a true-sounding failure with the wrong cause, on the one
# run that licenses the migration.
#
# What CAN be proven before there is a schema is the mechanism: a backup
# restores, the cluster comes up, it answers, and it lands on the instant asked
# for. That is what the plan's "restore a backup once and write down the time"
# is actually asking for at that point, because there is no data to lose yet.
#
# So the drill says which kind of run this was, in its own output and in the
# record, and a mechanism run writes NO ledger row — it has no count, and a run
# with no count must never be able to set or reset a floor.
if ! schema=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
  "SELECT to_regclass('public.accounts') IS NOT NULL" 2>&1); then
  alert "restore drill: cluster started but could not be queried — $schema"
  echo "FAILED: restored cluster does not answer: $schema" >&2
  exit 1
fi

# Proof, not liveness: a cluster that starts and is empty has still failed. The
# counts are the assertion, and `accounts` is the table everything else hangs
# off — a restore with zero of them is not a restore.
# `psql` failing and the database being empty must not look the same. Without
# this check a connection error produced a row of blanks, the arithmetic below
# tripped on an empty string, and the drill reported "restored an empty
# database" — a true-sounding failure with the wrong cause, which is the worst
# kind to hand somebody at 3am.
accounts=''; requests=''; complaints=''; newest=''
if [ "$schema" = "t" ]; then
if ! counts=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tAF' ' -v ON_ERROR_STOP=1 -c \
  'SELECT (SELECT count(*) FROM accounts), (SELECT count(*) FROM requests), (SELECT count(*) FROM complaints)' 2>&1); then
  alert "restore drill: cluster started but could not be queried — $counts"
  echo "FAILED: restored cluster does not answer: $counts" >&2
  exit 1
fi
read -r accounts requests complaints <<<"$counts"

# Canonicalise the target ONCE, unconditionally, in the same parser that every
# comparison below uses — `timestamptz`, not `date -d`. A target two parsers
# read differently is worse than one neither accepts.
#
# Unconditionally because the old script only ever fed $TARGET to Postgres
# INSIDE `if [ -n "$newest" ]`: restore to a target early enough that both
# tables are empty and a malformed target was never parsed by anything, so the
# drill passed without ever having understood what it was asked for.
if ! target_epoch=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
  "SELECT extract(epoch FROM '$TARGET'::timestamptz)::bigint" 2>&1); then
  alert "restore drill: '$TARGET' is not a timestamp — $target_epoch"
  echo "FAILED: could not read '$TARGET' as a timestamp: $target_epoch" >&2
  exit 1
fi

# Proof that it landed WHERE IT WAS TOLD, not merely that it landed.
#
# Without this the drill asserts `accounts >= 1`, which is "a cluster came back
# non-empty" — and every failure of the target is invisible to it. The one that
# matters is landing LATER than asked: a base backup selected from after the
# target, or a timezone misread in the argument, restores the state you were
# trying to get behind. In an incident that means restoring the damage along
# with the data, and reporting success while doing it.
#
# So: the newest row must not be newer than the instant requested. Two tables,
# because one of them can be quiet across the window and prove nothing.
#
# `complaints` is counted above and NO date is read from it, deliberately. Its
# `registered_at` is the Firestore registration date — `load/complaints.mjs:108`
# sets it from the source — so it carries exactly the category error below,
# armed. Adding `complaints` here with `row_created_at` errors immediately,
# because the column does not exist on it; adding it with `registered_at` — the
# obvious column, the one that looks like a creation time — errors not at all,
# and silently asks "how many complaints have a historical registration date
# before the target". That is the bug fixed twice already, in the check a real
# drill exercises. So the absence is a decision and this is where it is written.
# (`mokawlon-90`.)
#
# `row_created_at` on both, NOT `created_at` and `posted_at`. Those are the
# Firestore dates for every migrated row, and this check asks an ARRIVAL
# question — did the restore bring back anything that did not exist at the
# target. Reading business dates, a restore that overshoots past cutover and
# brings the whole migration back reports `max(created_at)` of 2021 against a
# 2026 target and passes. And there is no second line under it: for a target
# before cutover the primary's count at that instant is 0, so the floor does not
# run either.
#
# This is the only bound a real drill has ever exercised — `backend/infra/README.md`
# records "a target the restore lands past fails with exit 1" — and that run
# predates the migration, when arrival and `created_at` were the same thing. The
# evidence for it stopped being evidence the moment the ETL ran. (`mokawlon-40`,
# who went looking for the sibling of the defect 90 had just found in the
# floor.)
# (Raised by `mokawlon-40`; the check existed only as something a human did by
# hand once, which is the difference between an observation and an assertion.)
# A bare `|| echo` with stderr discarded would make a broken query look like an
# empty result, and an empty result skips the guard — so a renamed column would
# silently downgrade this drill back to "a cluster came back non-empty" while
# still printing counts and writing OPS.md. `created_at` and `posted_at` are
# ordinary columns in a schema that is still moving, and expand/contract
# explicitly permits renaming them once the old shape is unused. So: stop on
# error, test the exit status, and let an EMPTY result mean only what it should
# — both tables genuinely have no rows, legitimate for a very early target.
# (`mokawlon-40`, who found this fifteen lines below the comment saying not to.)
if ! newest=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
  "SELECT coalesce(max(t)::text,'') FROM (
     SELECT max(row_created_at) AS t FROM accounts
     UNION ALL SELECT max(row_created_at) FROM requests) s" 2>&1); then
  alert "restore drill: the target check could not run — $newest"
  echo "FAILED: target check did not run, so the target is unverified: $newest" >&2
  exit 1
fi
if [ -n "$newest" ]; then
  # Same treatment: a malformed $TARGET makes this error, and an unchecked
  # empty answer is not 't', so it would pass.
  if ! overshot=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
    "SELECT '$newest'::timestamptz > '$TARGET'::timestamptz" 2>&1); then
    alert "restore drill: could not compare against the target — $overshot"
    echo "FAILED: could not compare '$newest' with '$TARGET': $overshot" >&2
    exit 1
  fi
  if [ "$overshot" = "t" ]; then
    alert "restore drill LANDED PAST ITS TARGET: newest row $newest > target $TARGET"
    echo "FAILED: asked for $TARGET, restored data as new as $newest" >&2
    exit 1
  fi
  # And the target from BELOW, with a deliberately generous window. It catches
  # a replay that stopped hours or days early; it cannot catch one that stopped
  # minutes early, and at this write volume nothing time-based could.
  #
  # It lives HERE, and not below where it was written, for two reasons found by
  # `mokawlon-40` tracing execution order by hand:
  #
  #   PLACEMENT. It was written after the `pg_ctl stop`, so every run queried a
  #   cluster that was already down. It needs no table — the arithmetic is over
  #   two literals — but it needs a server to do the parsing.
  #
  #   POLARITY. It was `if behind=$(...); then`, so a psql that could not run at
  #   all was a PASS. Fifteen lines above, the same question is asked as
  #   `if ! overshot=$(...); then exit 1`. A query that cannot answer must be a
  #   refusal, here as everywhere else in this repository.
  #
  # Together: the check never executed and the drill still wrote PASS.
  if ! behind=$(sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
    "SELECT extract(epoch FROM ('$TARGET'::timestamptz - '$newest'::timestamptz))::bigint" 2>&1); then
    alert "restore drill: could not measure how far behind the target it landed — $behind"
    echo "FAILED: could not measure '$newest' against '$TARGET', so the target is unverified: $behind" >&2
    exit 1
  fi
  if [ "$behind" -gt "${DRILL_MAX_BEHIND:-604800}" ]; then
    alert "restore drill LANDED FAR SHORT: newest row $newest, target $TARGET (${behind}s behind)"
    echo "FAILED: asked for $TARGET and the newest row is $newest — ${behind}s short" >&2
    exit 1
  fi
  echo "==> newest row $newest is at or before the target (${behind}s behind)"
else
  echo "==> both tables are empty at this target, which is a legitimate answer"
fi
else
  # "There is no schema yet" and "the restore came back WITHOUT the schema" are
  # the same observation, and after Phase A only the second one is possible.
  # Exiting 0 on it, writing `mechanism only`, and advising "run this again
  # after the migrations" is advice that is exactly wrong in the state where the
  # migrations have already run and the restore dropped them — and it is the
  # failure this whole script exists to catch. (`mokawlon-40`, who ran the
  # mechanism path against a box whose own ledger proved a schema had existed.)
  #
  # Two witnesses, either of which settles it, and both are already here.
  if ! primary_schema=$(sudo -u postgres psql -p "$PRIMARY_PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
    "SELECT to_regclass('public.accounts') IS NOT NULL" 2>&1); then
    alert "restore drill: the primary cannot say whether a schema should exist — $primary_schema"
    echo "FAILED: the restored cluster has no schema, and the primary could not be asked" >&2
    echo "        whether that is expected: $primary_schema" >&2
    echo "        A drill that cannot tell 'not migrated yet' from 'the restore lost" >&2
    echo "        everything' must not report either one." >&2
    exit 1
  fi
  drilled=$(ledger_data_rows "$LEDGER")
  if [ "$primary_schema" = "t" ] || [ "$drilled" -gt 0 ]; then
    alert "restore drill RESTORED A CLUSTER WITH NO SCHEMA: primary has one, or $drilled past drills counted rows"
    echo "FAILED: the restored cluster has no 'accounts' table, and this box has had one." >&2
    echo "        primary has a schema: $primary_schema; drills that counted rows: $drilled" >&2
    echo "        This is not 'the migrations have not run yet'. A restore that comes" >&2
    echo "        back without the schema is the failure this drill exists to catch." >&2
    exit 1
  fi
  echo "==> no schema here and none on the primary: this is a MECHANISM drill."
  echo "    Proven: the backup restored, the cluster came up and answered."
  echo "    NOT proven: that it landed on the instant asked for, or that it"
  echo "    brought back the right number of rows. Both need tables. Run this"
  echo "    again after the migrations; only those runs can set the floor."
fi

if [ "$schema" = "t" ]; then
  line="| $(date -u '+%Y-%m-%d %H:%M UTC') | $TARGET | ${elapsed}s | accounts $accounts · requests $requests · complaints $complaints |"
else
  # A mechanism run is recorded and marked. It is evidence that a backup
  # restores, and it is not evidence about any row count — so it reads as
  # what it is in the table a person looks at, and writes nothing to the
  # file the floor comes from.
  line="| $(date -u '+%Y-%m-%d %H:%M UTC') | $TARGET | ${elapsed}s | mechanism only — no schema yet, no counts |"
fi
echo "==> $line"

if [ "$schema" = "t" ]; then
if [ "${accounts:-0}" -lt 1 ]; then
  alert "restore drill RESTORED AN EMPTY DATABASE — ${elapsed}s, 0 accounts"
  echo "FAILED: restored cluster has no accounts" >&2
  exit 1
fi

# DID IT RESTORE ENOUGH? The check above asks whether it restored too much.
#
# Overshoot announces itself: you asked for 14:00, you got 14:30, the rows you
# were trying to get behind are in front of you and somebody notices in minutes.
# Undershoot is silent — WAL replay stopping early on a missing segment, a base
# backup selected correctly but the archive short, a target landing at the end
# of available WAL instead of the instant asked for. You asked for 14:00, you
# got 09:00, and every assertion above passes: the cluster answers, nothing is
# newer than the target, `accounts` is comfortably over 1, and this writes a PASS
# line recording a number that is five hours light.
#
# In an incident that is the worse failure, because you ACT on it. Overshoot
# makes you look again; undershoot makes you go live on a database missing a
# morning's work with a green drill behind you.
#
# The evidence was already here and unread. Every run has appended a row count
# to OPS.md since the first drill, and the only assertion over it was `>= 1` —
# the same shape as `partsParked` in L2: a number computed, recorded in the
# report, and compared to nothing. (`mokawlon-3a`, reading the script rather
# than running it, and saying which it was.)
#
# It then read that count back out of OPS.md, a document humans write in, and a
# hand-written incident note could lower the floor without erroring. The number
# now comes from `drill-history.tsv`, which only this script writes — see
# `drill-ledger.sh` for why the fix is a different file rather than a better
# regex. `DRILL_BASELINE` overrides it for a deliberate point-in-time drill;
# it is an argument a human types at the moment of the run, not a line a
# document can carry.
#
# A TIME bound is the obvious fix and is weak HERE: at ~3,000 accounts over three
# years this database goes quiet for days, so "the newest row is five hours
# before the target" is ordinary. The count ratchet is the load-bearing one, and
# both are kept because they fail on different things — a timeline that stopped
# early, versus a base backup that was short at a correct target.
# Ask the primary how many accounts existed at the target. See `ledger_floor`
# for why this is a better floor than a previous drill.
#
# `row_created_at`, NOT `created_at`. The ETL writes the original Firestore date
# into `created_at`, so for most of this table it predates Postgres by years and
# counting by it answers "how many accounts have a historical date before the
# target" — a different question, and after the migration a wildly different
# number. A restore to just before the ETL would have had the primary reporting
# ~3,000 against a correctly-restored zero, failing a perfect restore at the
# moment the drill is being used in anger. (`mokawlon-90`.)
#
# A failure here is loud. By this point the RESTORED cluster has answered the
# same question about the same table, so a primary that cannot is an anomaly —
# a renamed column under expand/contract, a stanza that backs up some other
# cluster, or a primary that is down. None of those should stop a drill, which
# is most wanted during an incident, but none of them should pass quietly
# either.
primary_floor=''
if ! primary_floor=$(sudo -u postgres psql -p "$PRIMARY_PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -c \
  "SELECT count(*) FROM accounts WHERE row_created_at <= '$TARGET'::timestamptz" 2>&1); then
  alert "restore drill: no floor from the primary on $PRIMARY_PORT — $primary_floor"
  echo "==> could not ask the primary how many accounts existed at $TARGET: $primary_floor" >&2
  primary_floor=''
fi

# The authority on what a target means, for the one-time OPS.md carry-over:
# the same `timestamptz` parser every comparison in this script uses. `:'tgt'`
# rather than string interpolation, because this argument comes out of a file
# people write in.
drill_target_epoch() {
  sudo -u postgres psql -p "$PORT" -d "$DB" -tA -v ON_ERROR_STOP=1 -v tgt="$1" \
    -c "SELECT extract(epoch FROM :'tgt'::timestamptz)::bigint" 2>/dev/null
}
ledger_seed_from_ops "$LEDGER" "$OPS" drill_target_epoch

# The file the floor comes from has to parse before it is trusted — AND AFTER
# the seed has written into it, not before.
#
# It ran first, and the seed could then write a row the lint would have refused.
# An OPS.md row whose target column holds a future date — a typo, or a pasted
# line — carries into the ledger as `target_epoch` after `run_at_epoch`, this
# run proceeds because the lint already passed, and the NEXT run refuses the
# whole ledger before doing anything: no floor, no drill, and an error pointing
# at a line no human typed, in a file whose header says not to hand-edit. One
# typo in a document kills the gate a run later, detached from the edit that
# caused it. (`mokawlon-3a`, who traced the call order after the fact was made
# explicit and the ORDER of establishing the facts was left implicit.)
#
# `ledger_data_rows` stays above both, deliberately: it is the witness that
# tells "no schema yet" from "the restore lost the schema", and a diagnostic
# must answer on degraded input rather than refusing until its subject is
# healthy.
#
# Every way of mangling it lands in the silent direction: a carry mark with a
# leading space is read as a data row, one with no space after the hash is read
# as an ordinary comment, and either way the mark is not found, the seed carries
# OPS.md again, and a poisoned row goes back in. So a line outside the grammar
# stops the drill rather than being reinterpreted — the same rule this script
# applies to a query it cannot run. (`mokawlon-3a`.)
if ! lint=$(ledger_lint "$LEDGER"); then
  alert "restore drill: $LEDGER does not parse — the floor cannot be trusted"
  echo "FAILED: $LEDGER has lines outside its own format:" >&2
  printf '%s\n' "$lint" >&2
  echo "        The drill trusts this file for its floor, so it will not guess." >&2
  echo "        Fix or delete the offending lines; comment lines and ten-field" >&2
  echo "        rows are the only two kinds there are." >&2
  exit 1
fi

if [ -n "${DRILL_BASELINE:-}" ]; then
  prev=$DRILL_BASELINE; prev_src='DRILL_BASELINE, set by hand for this run'
else
  read -r prev prev_src <<<"$(ledger_floor "$LEDGER" "$target_epoch" "$primary_floor")"
fi
if [ -n "${prev:-}" ] && [ "$prev" -gt 0 ]; then
  # Integer arithmetic, floor at 80%: a live database grows, so any real fall is
  # worth stopping for. The slack is for deletions and account closures.
  floor=$(( prev * 80 / 100 ))
  if [ "$accounts" -lt "$floor" ]; then
    alert "restore drill RESTORED LESS THAN IT SHOULD: $accounts accounts, floor $floor (from $prev, $prev_src)"
    echo "FAILED: $accounts accounts against a floor of $floor — $prev per $prev_src." >&2
    echo "        The restore is short, and every other check in this script passes on a" >&2
    echo "        short restore." >&2
    exit 1
  fi
  echo "==> $accounts accounts, floor $floor ($prev per $prev_src)"
else
  # Reached only when the ledger is empty AND the primary could not answer —
  # the primary failure has already alerted. A drill with no floor at all is
  # worth saying out loud rather than reporting as a clean pass.
  alert "restore drill ran with NO count floor: no ledger, and no answer from the primary"
  echo "==> no floor available from either the ledger or the primary; this run is a baseline" >&2
fi


fi   # end of the checks that need a schema

install -d "$(dirname "$OPS")"
[ -f "$OPS" ] || printf '%s' '# OPS

## Restore drills

Written by `restore-drill.sh`. This table is for people. The drill reads its
count ratchet from `drill-history.tsv` and not from here, so annotating this
table, pasting a row into it, or writing an incident note below it cannot move
the floor in either direction.

| run | target | wall clock | rows |
|---|---|---|---|
' > "$OPS"
echo "$line" >> "$OPS"

# The authoritative record. Written AFTER every check above has passed, so a
# failed drill never raises the floor for the next one — and only by a run that
# HAS a count, so a mechanism drill can neither set a floor nor reset one.
if [ "$schema" = "t" ]; then
ledger_append "$LEDGER" \
  "$started" "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" \
  "$target_epoch" "$TARGET" "$elapsed" \
  "$accounts" "$requests" "$complaints" "${newest:--}" "$STANZA"
echo "==> recorded in $OPS and $LEDGER"
else
  echo "==> recorded in $OPS. Nothing written to $LEDGER: a run with no count"
  echo "    may not set a floor, and may not reset one either."
fi

# The plan's own tripwire: a restore that cannot be done inside an hour stops
# the migration where it stands. Deliberately AFTER the OPS.md line is written
# — a drill that was too slow is exactly the one whose number needs recording,
# and failing before writing it would lose the evidence for the decision.
[ "$elapsed" -lt 3600 ] || { alert "restore drill took ${elapsed}s — over the one hour tripwire"; exit 1; }
