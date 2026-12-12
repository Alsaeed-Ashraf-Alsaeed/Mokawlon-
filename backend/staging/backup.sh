#!/bin/sh
# منصة مقاولون — the shared test server's nightly database copy (legal issue 31a).
# © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
# المؤلف: السيد بدير
#
# Runs as the `backup` service of compose.yml (container mkstage-backup), from the postgres image the database
# itself runs, so pg_dump is the server's own major version. The owner, 12 Dec 2026: «31-fix them all», and the
# issue's first point was that the server had no database backup at all.
#
# WHAT IT KEEPS: one copy of the `mokawlon` database every night at 03:00 Riyadh (00:00 UTC; Riyadh has no
# daylight saving), the newest BACKUP_KEEP of them (7 by default), in /backups — /opt/mkstage/backups on the box,
# a directory only root can open (box.sh makes it 0700), each file 0600 (the umask below). A copy is pg_dump's
# custom format, read back in full before it is kept, so a cut or empty dump never replaces a good one: it is
# written as a hidden .part file and renamed only once every byte of it reads.
#
# WHAT IT IS NOT: a copy on the SAME disk survives a bad migration, a mistaken DELETE or a broken container, and
# does not survive losing the box. The production layout (backend/infra) keeps pgBackRest copies on a second box;
# that box is still to be ordered. Photos and documents (the object store) are not in this copy.
#
# It takes a copy at start too when the newest one is more than a day old (or there is none), so a restart or a
# fresh deploy never waits a night for the first copy. `bash box.sh backup-check` restores the newest copy into a
# scratch database and counts its rows — a backup nobody has restored is a hope, not a backup.
set -eu
umask 077
DIR=${BACKUP_DIR:-/backups}
KEEP=${BACKUP_KEEP:-7}
case "$KEEP" in ''|*[!0-9]*) echo "backup: BACKUP_KEEP must be a whole number, not '$KEEP'" >&2; exit 2 ;; esac
[ "$KEEP" -ge 1 ] || { echo "backup: BACKUP_KEEP must be at least 1" >&2; exit 2; }
[ -d "$DIR" ] || { echo "backup: $DIR does not exist (box.sh up-app creates it)" >&2; exit 2; }

say() { echo "backup: $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

# The names a copy may have. Retention lists ONLY these, so nothing else in the directory is ever removed.
COPY_RE='^mokawlon-[0-9]{8}T[0-9]{6}Z\.dump$'

take() {
  ts=$(date -u +%Y%m%dT%H%M%SZ)
  part="$DIR/.mokawlon-$ts.dump.part"
  out="$DIR/mokawlon-$ts.dump"
  # Read back IN FULL before it is kept: `pg_restore --file=/dev/null` decompresses every table's data, where `--list`
  # reads only the table of contents and so says nothing about the data after it.
  if pg_dump --format=custom --compress=6 --file="$part" && pg_restore --file=/dev/null "$part"; then
    mv "$part" "$out"
    say "kept $(basename "$out") ($(wc -c < "$out" | tr -d ' ') bytes)"
    # Newest first; everything after the first KEEP goes. A copy is only ever removed AFTER a newer one was kept.
    ls -1 "$DIR" | grep -E "$COPY_RE" | sort -r | awk -v k="$KEEP" 'NR > k' | while read -r old; do
      rm -f "$DIR/$old" && say "removed $old (the newest $KEEP are kept)"
    done
  else
    rm -f "$part"
    say "FAILED: no copy was kept this time; the copies already kept are untouched" >&2
    return 1
  fi
}

# A .part left by a copy that was cut (the container stopped mid-dump) is never a copy.
rm -f "$DIR"/.mokawlon-*.dump.part

# `sleep` runs in the background and the shell waits on it, so a stop signal ends the wait at once instead of
# after the night (a shell that is PID 1 would otherwise ignore SIGTERM and be killed ten seconds later). The stop
# ends that sleep too: outside a container, a sleep left behind would hold this script's output open for hours.
nap=
trap 'say "stopping"; [ -z "$nap" ] || kill "$nap" 2>/dev/null; exit 0' TERM INT

if [ -z "$(find "$DIR" -maxdepth 1 -name 'mokawlon-*.dump' -mmin -1440 | head -1)" ]; then
  take || true
fi
while :; do
  now=$(date -u +%s)
  next=$(( (now / 86400 + 1) * 86400 ))
  sleep $(( next - now )) &
  nap=$!
  say "next copy in $(( next - now )) seconds (00:00 UTC, 03:00 Riyadh)"
  wait "$nap"
  nap=
  take || true
done
