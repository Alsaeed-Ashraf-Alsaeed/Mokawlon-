# The shared test server

One backend all agents test the app against — Postgres, the object store, the API and the worker on the
Riyadh LightNode box — instead of a database and API per agent on a laptop. Owner, 11 Nov 2026.

| | |
|---|---|
| API | `https://api.130-94-59-228.sslip.io` — the app's build takes **`--dart-define=API_URL=https://api.130-94-59-228.sslip.io/api/v1`** (the `/api/v1` belongs in the build, `mobile-app/lib/data/api/api_config.dart`; the server's root answers only `/health`) |
| Files | `https://files.130-94-59-228.sslip.io` |
| Sign-in codes | a REAL WhatsApp message through Appsenders to the number entered (owner, 11 Nov: Appsenders on always, the app fully prod; set by `OTP_SENDER` in `/opt/mkstage/.env`, which `compose.yml` REQUIRES since 12 Dec (legal issue 31c: it used to default to `log`), and a deploy to a server refuses `log`, which writes every code with its number into the API's log (`MKSTAGE_ALLOW_CODE_LOG=1` overrides); the deploy's last line says what the running container has). They are not in any log, so a number typed here gets a real message: use your own or a declared tester's, never an invented one. Nafath stays the mock until the owner has its keys. **SMS (Firebase) is ON** (owner, 12 Nov: "actual sms should work now the app now is on prod"): the phone asks Firebase for the code and the API checks the ID token against project `mokawlon-2c4da` (`FIREBASE_PROJECT_ID`, defaulted in `compose.yml`; empty in `.env` turns it off). A number typed there gets a REAL text message through the live Firebase project, which costs money; the test phones reach Firebase only through the resolver's `--firebase-sms` names |
| Push notifications | **REAL** (owner, 12 Nov: «notifications are not working», on screen too): the worker sends through FCM v1 (`PUSH_SENDER: fcm` in `compose.yml`) for project `mokawlon-2c4da`, the one `google-services.json` names. Its service account's JSON is a FILE on the box, `/opt/mkstage/secrets/fcm-service-account.json` (directory `0700` root, file `0400` owned by uid 1000, the image's `node`), never in the repository, an environment value or a log; the deploy refuses a box without it. The account should be one that may only send (role Firebase Cloud Messaging API Admin), not the admin SDK's, which can also reach the live Firebase data. The test emulators reach no FCM behind the resolver; a real phone (the owner's Pixel) does |
| Moderators | the admin pages open with no code for the accounts in `MODERATOR_PHONES` (`/opt/mkstage/.env`, comma separated, international form: owner, 11 Nov), listed by `after-migrate.sql` on every deploy once each account exists, i.e. after its owner has signed in once. The row `moderator_second_factor` = `{"required": false}` (same file) is the switch migration 0403 reads |
| Platform account | the account that is the platform itself — it gets the owner's moderation alerts and is never suspended — is the one in `PLATFORM_PHONES` (`/opt/mkstage/.env`, international form; owner, 12 Nov: their own «elsaid» account). `after-migrate.sql` (S3) marks it on every deploy once the account exists, and never unmarks: a number taken out of the list keeps its mark until it is cleared by hand. The number is never in git, a log or a message |
| Database copy | **nightly** (legal issue 31a; owner, 12 Dec: «31-fix them all»): `mkstage-backup` (`backup.sh`) copies the `mokawlon` database at 03:00 Riyadh, keeps the newest 7 in `/opt/mkstage/backups` (`0700` root, files `0600`), and takes one at start when the newest is over a day old. On the SAME disk: it survives a bad migration or a mistaken delete, not losing the box (production's copies go to a second box, `backend/infra`, still to be ordered); photos and documents are not in it. `bash box.sh backups` lists them; **`bash box.sh backup-check`** restores the newest into a scratch database, compares every table's row count with the live one, and drops it. **A copy of this schema restores only with `search_path` set to `public`** (some SQL functions call others by bare name, and pg_restore empties the path): restoring for real is the same pipe `backup-check` uses — `docker exec -i mkstage-db pg_restore -f - < backups/<copy>`, its one `set_config('search_path', '', false)` line rewritten to `'public'`, into `psql` on a fresh database — with the API and worker stopped while the databases are swapped |
| Put a change there | `MKSTAGE_WHO=<your session> backend/staging/deploy-staging.sh root@130.94.59.228` — from a CLEAN checkout at origin's tip; a fresh checkout needs `npm ci` in `backend/db` once (the migration step runs from there, and the deploy stops before touching anything when it is missing) |
| Rebuild from empty | the same, with `--wipe-db` — **deletes every agent's test data**; needed after EDITING an applied migration |
| Back one version | `ssh root@130.94.59.228 "cd /opt/mkstage && bash box.sh rollback"` |

A deploy builds the image on **your** Mac (so Docker Desktop must be running), ships it, applies the migrations
through an ssh tunnel, swaps the API and worker, and checks that the `mokawlon` production container is the same
container afterwards. One deploy at a time: a lock on the box names the holder.

## Rules of the shared database

* **Deploy only origin's tip, in push order.** Migrations apply in number order; one numbered *below* one already applied is
  refused (check-order) and the only remedy is `--wipe-db`, which deletes everybody's accounts. So a deploy is refused when
  one of the files it feeds the database (`db/migrations`, `db/sql`, `db/seeds/0010_reference.sql`,
  `staging/after-migrate.sql`) has uncommitted changes (`MKSTAGE_ALLOW_DIRTY_DB=1`), or when a commit of yours adds, changes
  or renames one of them and it is not on `origin/backend-migration` yet (`MKSTAGE_ALLOW_UNPUSHED_DB=1`, for the author who
  holds that number and has told the others).
* **The reference seed** (`db/seeds/0010_reference.sql`, upserts) runs on an empty database and on every deploy whose seed file
  differs from the one that last ran there (its git blob id is kept in `/opt/mkstage/seed.sum`; the deploy log says which). So a
  catalogue push reaches the server with its deploy; before 12 Nov it reached an empty database only.
* `GET /_version` shows what runs there: the image, the commit, the migrations tree and the last migration.

## What stays local

* `npm run test:db`, the schema audit, mutation rounds and the pre-push hook build **their own throwaway
  database** — they TRUNCATE and mutate, and must never be pointed at this server.
* Only `mkstage-*` and `/opt/mkstage` on that box are ours. The box also serves mokawlon.com: never touch the
  `mokawlon` container or `/opt/mokawlon`, never `docker system prune` / `docker volume prune`.
* Fake phone numbers only; nothing derived from the production export goes on the box.

Why it is built the way it is — ports on 127.0.0.1 only, no `NODE_ENV`, the store built from source because the
pinned image is gone — is in the header comments of `deploy-staging.sh`, `compose.yml` and `Dockerfile.store`.
