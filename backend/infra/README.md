# `infra/` — the three boxes

Phase 0 of the migration. Everything here is written to be run by you on real
machines; what could be tested on a laptop has been, and what could not is
marked. The split matters — a config file that has never been loaded is a
guess, and two of the files here were wrong in ways only a running server
showed.

| box | address | runs | exists |
|---|---|---|---|
| web | 10.8.0.1 | Caddy, Next, Fastify, worker | yes — `130.94.59.228`, needs resizing to 2C/4G |
| db | 10.8.0.2 | Postgres 18, pgbouncer, pgBackRest | **to order** |
| store | 10.8.0.3 | MinIO, Caddy, the backup repository | **to order** |

Until the db and store boxes exist, the same pieces run as a shared **test** stack beside the site on the web box
(`130.94.59.228`): containers `mkstage-*` in `/opt/mkstage`, ports on 127.0.0.1, Caddy on sslip.io names. That is
`backend/staging/` (see its README), not this layout: it has no WireGuard, no pgBackRest and no pgbouncer. Its database is
copied every night to the same disk (`backend/staging/backup.sh`, the newest 7 kept; legal issue 31a, 12 Dec 2026): that
covers a bad migration or a mistaken delete, not losing the box, which only the db and store boxes below cover.

## What you need to do

Nine things. Everything else is scripted.

1. **Order two LightNode Riyadh boxes**, Ubuntu 24.04, 2 vCPU / 4 GB. The store
   box wants the larger disk — run `gsutil du -sh gs://mokawlon-2c4da.appspot.com`
   first and size for three times it. **Keep the invoices**: they are the
   document المادة ٨/١١ asks for.
2. **Change the root password on the existing web box.** It was shared in chat
   and has not been rotated.
3. **WireGuard keys**, generated on each box, never on your laptop — see
   [`wireguard/wg0.md`](wireguard/wg0.md). Then `provision-*.sh` can run.
4. **Run the two scripts**: `provision-db.sh` on the db box,
   `provision-store.sh` on the store box, both as root. Each prints what is
   left to do when it finishes; paste that output back and I will work through
   it with you.
5. **Secrets into `sops`** — MinIO root credentials, the pgBackRest S3 keys and
   the cipher passphrase, the Telegram bot token. The cipher passphrase is the
   one that matters most: lose it and the entire backup archive is
   unrecoverable, so it needs to survive losing the laptop and both boxes.
6. **DNS for `files.mokawlon.com`** at the store box's public IP — *before*
   starting Caddy, or the ACME challenge fails and Let's Encrypt rate-limits
   the domain for an hour.
7. **Run the restore drill** and read the number it writes. Phase A does not
   begin until it has run once on the real box. The plan's tripwire is one
   hour; it is a second on a laptop-sized database, and the real number is the
   one that counts.
8. **Rotate credentials** — Firebase service account (the new key goes in both
   `/opt/mokawlon/service-account.json` and the Vercel copy), OTP pepper,
   WhatsApp/Appsender, the demo code, the Mapbox URL restriction.
9. **Telegram**: create a bot, put the token and chat id in
   `/etc/mokawlon/alert.env` on each box.

## Before deploying a newer version onto a box built earlier

`backend/db/sql/bootstrap.sql` is not a migration: it runs once, when a box is built, and
`npm run migrate` never runs it again. A setting it gives a role therefore reaches only the boxes
built after that line was added, and each such setting is a step here for the boxes built before it.

- **J (2a490657) — the app's login runs with JIT off.** The API and the website both REFUSE to start
  on a database whose `mokawlon_app` role lacks it (the website's instrumentation exits), so on a box
  built before J, run this as the database superuser before deploying J or anything after it, then
  let pgbouncer's server connections pick it up — `RECONNECT mokawlon` on its admin console, as
  `mokawlon_owner`, or restart pgbouncer:

  ```bash
  sudo -u postgres psql -d mokawlon -c "ALTER ROLE mokawlon_app SET jit = off;"
  ```

  No db box exists yet, so today only development containers built before J meet this (rev, J).

## What is verified, and how

| | |
|---|---|
| `postgres/mokawlon.conf` | a Postgres 18 started on it and asked what it applied — all fifteen settings took |
| `postgres/archiving.conf` | separated because half-applying it fills the disk; observed, not assumed |
| `pgbackrest/pgbackrest.conf.example` | full backup → 3.2 MB, 991 objects into MinIO over TLS |
| `scripts/restore-drill.sh` | both directions: an honest target restores 500 of 10,000 rows and records itself; a target the restore lands *past* fails with exit 1 and writes nothing. **That run predates the ETL, and half of what it proved expires with it** — it landed-past check compared business dates, which were arrival dates only because nothing had been migrated yet. The check now reads `row_created_at`, and no real drill has exercised that. **Everything else added after that run is untested by it too** — see the rows below |
| `scripts/drill-ledger.sh` | the assertions in `test/restore-drill-ratchet.test.sh`, whose count that file asserts about itself, run against the real functions rather than a copy, and every one mutation-tested: each was made to fail by breaking the thing it guards, which is how two guards that guarded nothing and two unasserted properties were found. Includes the five `OPS.md` states that found the original defect. **This is a parser test, not a drill** — it proves what the ratchet does with a file, and nothing about restoring a database |
| the count floor from the primary | **not covered by any run.** It comes from `SELECT count(*) FROM accounts WHERE row_created_at <= target` on the live cluster — `row_created_at`, because `created_at` for a migrated account is the original Firestore date and counting by it fails a correct restore aimed before the ETL. The arithmetic and the column choice are tested against a fake primary; the query has never been run against a real one, and whether `psql -p 5432` reaches a primary is a property of the box, not of this repo |
| `scripts/test/restore-drill-e2e.test.sh` | assertions that RUN the drill against fake `psql`/`pg_ctl`/`pgbackrest`, where the fake psql refuses on a stopped cluster. This is what replaced seven assertions that grepped the script's text: `mokawlon-40` showed six of those survive neutering the script (`exit 1` → `:`) and the seventh was green while the drill could not start on a provisioned box at all. **Still not a restore** — pgbackrest is a stub that makes a directory |
| the target bounds in `restore-drill.sh` | **not covered by any run.** The upper bound (landed past its target) was exercised by the real drill. The lower bound was written afterwards, and its first version could not execute at all: it queried a cluster the script had already stopped, and read a failed query as a pass. The placement and the polarity are now asserted by grep-level tests over the script text — which is the weakest kind of assertion in this table, and the reason the drill's first real run matters more than any further reading of it |
| `caddy/Caddyfile.store` | **run** (59e): `scripts/test/store-proxy.test.sh` puts it through `caddyfile-for.sh` — the substitution `provision-store.sh` makes — in front of a MinIO over TLS, and sends the API's whole store suite through it as the API's own user; what the proxy refuses on its own (the backup bucket, MinIO's endpoints, unsigned private requests, writes to public) is asserted, and the ADAPTED config is checked for an access log and, per door, for the Host it sends the store (`header_up Host {http.request.hostport}`: with no such line Caddy v2.11.4, the staging box's, replaces the client's Host with the store's own address and every signed request is a 403, while v2.10.2 passes it through — the test is pinned to 2.11.4 and was also run on 2.10.2). Its first version forwarded only `/public/*` — every upload would have been a 404 — to `127.0.0.1:9000`, where MinIO does not listen; `caddy validate` passed it. **Not run: TLS on the public side and Let's Encrypt** — the test serves plain HTTP |
| `scripts/store-buckets.sh` | **run**, twice, on every dev store and in the hook: the buckets, the one anonymous grant, the `incoming/` expiry and the `mokawlon-api` user — the store suite checks each, as that user. The box runs the same file |
| `scripts/pre-push` | run; builds and destroys its own database, leaves others alone |
| `scripts/provision-db.sh`, `provision-store.sh` | **`bash -n` only** — though what `provision-store.sh` gives the store and the proxy is now `store-buckets.sh` and `caddyfile-for.sh`, both run above. They are apt and systemd on a real machine; they have never been executed. One property IS tested: `restore-drill-e2e.test.sh` builds `/usr/local/bin` from this script's own `install` lines and runs the drill out of it, which is the only assertion in the repository about the box rather than about the repo |
| the drill's queries against the real schema | `backend/db/test/infra-queries-the-schema.test.mjs` runs the e2e harness, collects every statement the drill actually issued, and EXPLAINs each against a migrated database — so a table arriving by JOIN or a qualified column is covered, which regexes over the script's text were not. The shell suite fakes `psql`, so its answers and the drill's queries are written in the same commit and always agree — a column that does not exist would make the real psql error, empty the floor, and leave the ratchet inert on the fresh box that gates Phase A, with every shell assertion green. This is the one check that crosses from `infra/` into the schema |
| `wireguard/*` | **not tested.** Two peers cannot be simulated on one host usefully |
| `scripts/alert` | half. Both failure paths run — unconfigured degrades to syslog, a wrong token reports `TELEGRAM DELIVERY FAILED (401)`, both exit 0. **A real delivery has never been made**, and until one has, this is a hypothesis in exactly the sense a backup nobody restored is |
| `pgbouncer/pgbouncer.ini.example` | **not tested.** No pooler has been started on it |

## Three things a laptop taught us

**pgBackRest speaks only TLS to S3.** `repo1-s3-verify-tls=n` turns off
certificate *verification*, not TLS; against a plain-HTTP MinIO it fails with
`TLS error [1:167772427] wrong version number`. MinIO therefore needs a
certificate on its internal listener even though every packet stays inside
WireGuard. This changed the design, not just a setting.

**pgBackRest has no inline comments.** `repo1-s3-verify-tls=n  # because…`
makes the value `n  # because…` and the option is rejected. Every comment in
that file is on its own line for this reason.

**A drill that proves restorability does not prove recovery.** The first
version asserted only that a cluster came back with at least one account —
which is "something restored", not "it restored to the instant I asked for".
The dangerous direction is landing *later* than the target: a base backup
chosen from after it, or a timezone misread in the argument. In an incident
that restores the damage you were trying to get behind, and reports success.
It now fails if the newest row is newer than the target, checked across two
tables, and that failure is tested rather than reasoned about.

**Postgres 18 moved `PGDATA`** to `/var/lib/postgresql/18/docker` in the
official image. The first attempt at verifying `mokawlon.conf` wrote the
include to a path that did not exist, and the server came up on defaults —
looking completely healthy. Which is the general rule for everything in this
directory: ask the running thing what it applied, never confirm the file exists
and infer the rest.
