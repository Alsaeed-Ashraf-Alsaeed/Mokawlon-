#!/usr/bin/env bash
# منصة مقاولون — the db box, from a fresh Ubuntu 24.04 to a running Postgres 18.
#
# Run as root ON THE DB BOX, after WireGuard is up and `ping 10.8.0.1` answers.
# Idempotent: safe to re-run, and re-running is how you apply a change.
#
#   ./provision-db.sh
#
# It deliberately stops BEFORE enabling WAL archiving. Turning `archive_mode` on
# without a working pgBackRest repository does not disable archiving — Postgres
# retains every segment forever waiting to retry, and the disk fills. The last
# section prints the three commands that finish the job once the store box is
# answering.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }
WG=${WG:-10.8.0.2}

echo "==> packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends curl ca-certificates gnupg ufw fail2ban unattended-upgrades
install -d /usr/share/postgresql-common/pgdg
curl -sS -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
. /etc/os-release
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
apt-get update -qq
# pgBackRest 2.59.1 verified present in PGDG for Debian 13 / Ubuntu 24.04, which
# is >= the 2.57 that PG18 needs. This was an open question in the plan.
apt-get install -y -qq postgresql-18 postgresql-contrib-18 pgbouncer pgbackrest
pgbackrest version

echo "==> firewall — default deny, ssh and wireguard only"
ufw --force reset >/dev/null
ufw default deny incoming; ufw default allow outgoing
ufw allow 22/tcp
ufw allow 51820/udp
ufw allow in on wg0 to any port 5432 proto tcp
ufw allow in on wg0 to any port 6432 proto tcp
ufw --force enable
ufw status verbose | head -12

echo "==> ssh: keys only"
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sshd -t && systemctl reload ssh

echo "==> postgres configuration"
install -o postgres -g postgres -m 644 "$(dirname "$0")/../postgres/mokawlon.conf" \
  /etc/postgresql/18/main/conf.d/mokawlon.conf
# TLS: a self-signed certificate is enough here — the only clients are on wg0
# and they are configured with this certificate, not with a public CA.
if [ ! -f /etc/postgresql/18/main/server.crt ]; then
  openssl req -x509 -newkey rsa:2048 -sha256 -days 3650 -nodes \
    -keyout /etc/postgresql/18/main/server.key -out /etc/postgresql/18/main/server.crt \
    -subj "/CN=db.mokawlon.internal" -addext "subjectAltName=IP:$WG,IP:127.0.0.1"
  chown postgres:postgres /etc/postgresql/18/main/server.{crt,key}
  chmod 600 /etc/postgresql/18/main/server.key
fi
cat > /etc/postgresql/18/main/conf.d/listen.conf <<EOF
listen_addresses = '127.0.0.1,$WG'
ssl = on
ssl_cert_file = '/etc/postgresql/18/main/server.crt'
ssl_key_file = '/etc/postgresql/18/main/server.key'
EOF

echo "==> pg_hba — wg0 only, scram, nothing else"
cat > /etc/postgresql/18/main/pg_hba.conf <<'EOF'
local   all   postgres                     peer
local   all   all                          scram-sha-256
host    all   all      127.0.0.1/32        scram-sha-256
hostssl all   all      10.8.0.0/24         scram-sha-256
host    all   all      0.0.0.0/0           reject
host    all   all      ::/0                reject
EOF
chown postgres:postgres /etc/postgresql/18/main/pg_hba.conf
chmod 640 /etc/postgresql/18/main/pg_hba.conf

systemctl restart postgresql@18-main
sudo -u postgres psql -tAc "select 'postgres '||current_setting('server_version')||' listening on '||current_setting('listen_addresses')"
sudo -u postgres psql -tAc "select 'shared_buffers='||current_setting('shared_buffers')||' work_mem='||current_setting('work_mem')"

echo "==> the database, and the four roles"
# Nothing else in this repository creates it. `bootstrap.sql` says to run it
# with `-d mokawlon` and every migration connects to that database, so a box
# provisioned without this step has a Postgres holding template databases and
# nothing else — and the restore drill at step 7 dies with
# `database "mokawlon" does not exist`, which is the gate Phase A does not
# begin without. In development the name comes from `POSTGRES_DB=mokawlon` in
# the Docker image; there was never an equivalent here.
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'mokawlon'" | grep -q 1; then
  sudo -u postgres createdb mokawlon
fi
# THIS LINE IS A ONE-WAY DOOR FOR EVERYTHING `bootstrap.sql` DECIDES, and the
# reason is worth the paragraph because it is not obvious from either file.
#
# `bootstrap.sql` runs ONCE, here, and never again. Two mechanisms make that
# permanent, and neither is visible from the file you would be editing:
#
#   - `ALTER DEFAULT PRIVILEGES` binds only tables created AFTER it runs. So
#     re-running this file later cannot change what an existing database's
#     tables grant. Measured: on a database built before the worker's blanket
#     default was removed, `psql -f bootstrap.sql` with the fixed file leaves
#     the worker reading all 109 relations.
#   - every later role or grant change needs a NEW migration FILE, because
#     `node-pg-migrate` matches applied migrations by NAME and keeps no
#     checksum. An edit to an applied migration is silently never re-run —
#     "No migrations to run!" — which is what `migration_files` in
#     `0170_config.sql` exists to detect and cannot repair.
#
# Until this runs, every Postgres in existence is a throwaway dev container and
# a wrong grant costs one `./sql/dev-up.sh`. After it runs, this database holds
# the migrated Firestore data, is no longer rebuildable, and a wrong grant costs
# a migration written against a live register.
#
# So: `bootstrap.sql` is cheap to get right up to this line and expensive after
# it. Read it once more before running this script — the roles, the default
# privileges, and which of them each role gets. (`mokawlon-fa`, who established
# the deadline from `backend/infra/README.md`'s box table rather than from the schema:
# the db box is still "to order", so nothing is at risk yet, which is exactly
# why now is the moment.)
#
# The guard that fires when somebody edits an applied migration is
# `schema-audit.test.mjs`'s drift pin, and its remedy text branches on THIS
# line: before it runs, rebuild; after it runs, write a new migration. If you
# change the boundary described here, change that message too — they are one
# decision held in two files.
sudo -u postgres psql -d mokawlon -q -v ON_ERROR_STOP=1 \
  -f "$(dirname "$0")/../../db/sql/bootstrap.sql"
sudo -u postgres psql -d mokawlon -tAc \
  "SELECT 'mokawlon owned by ' || pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'mokawlon'"
sudo -u postgres psql -d mokawlon -tAc \
  "SELECT 'roles: ' || string_agg(rolname, ', ' ORDER BY rolname) FROM pg_roles WHERE rolname LIKE 'mokawlon\_%'"

install -d -o postgres -g postgres /etc/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest
install -m 755 "$(dirname "$0")/alert" /usr/local/bin/alert
# Both files. The drill sources `drill-ledger.sh` as a sibling, so installing
# one without the other leaves a drill that dies on its source line having done
# nothing — and `set -euo pipefail` means it dies silently from the operator's
# point of view. The drill is step 7 here and Phase A does not begin without it.
# (`mokawlon-40`, who built /usr/local/bin exactly as this script leaves it and
# ran what YOUR-STEPS.md tells the owner to run.)
install -m 755 "$(dirname "$0")/restore-drill.sh" /usr/local/bin/restore-drill.sh
install -m 644 "$(dirname "$0")/drill-ledger.sh"  /usr/local/bin/drill-ledger.sh

cat <<'NEXT'

==> provisioned. Archiving is deliberately still OFF. To finish:

  1. Put the real pgbackrest.conf (from sops) at /etc/pgbackrest/pgbackrest.conf
     chown postgres:postgres, chmod 640
  2. sudo -u postgres pgbackrest --stanza=main stanza-create
     sudo -u postgres pgbackrest --stanza=main check
  3. Only once check passes, install archiving as its own file and reload:
     install -o postgres -g postgres -m 644 backend/infra/postgres/archiving.conf \
       /etc/postgresql/18/main/conf.d/archiving.conf
     systemctl reload postgresql@18-main
     sudo -u postgres psql -tAc "show archive_mode"   # must say: on
     sudo -u postgres pgbackrest --stanza=main --type=full backup
  0. Before anything else, prove this box can shout for help:
       printf 'TELEGRAM_BOT_TOKEN=...\nTELEGRAM_CHAT_ID=...\n' > /etc/mokawlon/alert.env
       chmod 600 /etc/mokawlon/alert.env
       /usr/local/bin/alert "provisioning: alert path test"
     It must arrive on your phone AND print no delivery failure. An alerting
     path nobody has fired is a hypothesis, and every other check on this box
     ends in it.

  4. /usr/local/bin/restore-drill.sh    # and read the number it writes

     The database exists and the schema does not — migrations are Phase A and
     this drill is its gate — so this first run proves the MECHANISM only: that
     a backup restores, comes up, and lands on the instant asked for. It says so
     and records itself as such. The row-count checks start at the drill after
     the migrations, and only the runs that have them can set the floor.

  5. Passwords for the four roles, once sops is on this box:
       sudo -u postgres psql -d mokawlon -c \
         "ALTER ROLE mokawlon_app PASSWORD '...'"    # and _owner, _worker, _ro
     Deliberately not done here: the roles are created without one, and pg_hba
     is scram everywhere except the local postgres socket, so until this runs
     they exist and cannot connect. That is the safe order, not an oversight.

NEXT
