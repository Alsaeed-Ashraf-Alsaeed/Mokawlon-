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
BIN=${BIN:-/usr/lib/postgresql/18/bin}
OPS=${OPS:-/opt/mokawlon/OPS.md}
TARGET=${1:-$(date -u -d '30 minutes ago' '+%Y-%m-%d %H:%M:%S+00')}
alert() { command -v /usr/local/bin/alert >/dev/null && /usr/local/bin/alert "$@" || true; }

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

for _ in $(seq 1 120); do
  sudo -u postgres psql -p "$PORT" -d mokawlon -tAc 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done

elapsed=$(( $(date +%s) - started ))

# Proof, not liveness: a cluster that starts and is empty has still failed. The
# counts are the assertion, and `accounts` is the table everything else hangs
# off — a restore with zero of them is not a restore.
# `psql` failing and the database being empty must not look the same. Without
# this check a connection error produced a row of blanks, the arithmetic below
# tripped on an empty string, and the drill reported "restored an empty
# database" — a true-sounding failure with the wrong cause, which is the worst
# kind to hand somebody at 3am.
if ! counts=$(sudo -u postgres psql -p "$PORT" -d mokawlon -tAF' ' -v ON_ERROR_STOP=1 -c \
  'SELECT (SELECT count(*) FROM accounts), (SELECT count(*) FROM requests), (SELECT count(*) FROM complaints)' 2>&1); then
  alert "restore drill: cluster started but could not be queried — $counts"
  echo "FAILED: restored cluster does not answer: $counts" >&2
  sudo -u postgres "$BIN/pg_ctl" -D "$DRILL" -m immediate -w stop >/dev/null 2>&1 || true
  exit 1
fi
read -r accounts requests complaints <<<"$counts"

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
# (Raised by `mokawlon-40`; the check existed only as something a human did by
# hand once, which is the difference between an observation and an assertion.)
newest=$(sudo -u postgres psql -p "$PORT" -d mokawlon -tA -c \
  "SELECT coalesce(max(t)::text,'') FROM (
     SELECT max(created_at) AS t FROM accounts
     UNION ALL SELECT max(posted_at) FROM requests) s" 2>/dev/null || echo '')
if [ -n "$newest" ]; then
  overshot=$(sudo -u postgres psql -p "$PORT" -d mokawlon -tA -c \
    "SELECT '$newest'::timestamptz > '$TARGET'::timestamptz")
  if [ "$overshot" = "t" ]; then
    sudo -u postgres "$BIN/pg_ctl" -D "$DRILL" -m immediate -w stop >/dev/null 2>&1 || true
    alert "restore drill LANDED PAST ITS TARGET: newest row $newest > target $TARGET"
    echo "FAILED: asked for $TARGET, restored data as new as $newest" >&2
    exit 1
  fi
  echo "==> newest row $newest is at or before the target"
fi

sudo -u postgres "$BIN/pg_ctl" -D "$DRILL" -m immediate -w stop >/dev/null

line="| $(date -u '+%Y-%m-%d %H:%M UTC') | $TARGET | ${elapsed}s | accounts $accounts · requests $requests · complaints $complaints |"
echo "==> $line"

if [ "${accounts:-0}" -lt 1 ]; then
  alert "restore drill RESTORED AN EMPTY DATABASE — ${elapsed}s, 0 accounts"
  echo "FAILED: restored cluster has no accounts" >&2
  exit 1
fi

install -d "$(dirname "$OPS")"
[ -f "$OPS" ] || printf '# OPS\n\n## Restore drills\n\n| run | target | wall clock | rows |\n|---|---|---|---|\n' > "$OPS"
echo "$line" >> "$OPS"
echo "==> recorded in $OPS"

# The plan's own tripwire: a restore that cannot be done inside an hour stops
# the migration where it stands. Deliberately AFTER the OPS.md line is written
# — a drill that was too slow is exactly the one whose number needs recording,
# and failing before writing it would lose the evidence for the decision.
[ "$elapsed" -lt 3600 ] || { alert "restore drill took ${elapsed}s — over the one hour tripwire"; exit 1; }
