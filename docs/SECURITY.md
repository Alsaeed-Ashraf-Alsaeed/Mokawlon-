# Security notes

What guards this product, what is currently **not** guarded and why, and — for
the changes that can lock you out if they land in the wrong order — the sequence
to deploy them in.

**If you read one thing here, read section 1.** It describes a hole that is open
right now, on purpose, because closing it in the wrong order breaks payments for
every installed user.

Read [AGENTS.md](../AGENTS.md) first. `firestore.rules` is the only thing between
the database and the open internet; everything here assumes that.

When personal data leaks, follow [DATA_LEAK_PLAN.md](DATA_LEAK_PLAN.md): SDAIA and the
Ministry of Commerce must hear within 72 hours. Deal records are never erased:
[DEAL_RECORDS.md](DEAL_RECORDS.md). Which companies receive users' data, and the risk of
sending it abroad: [DATA_TRANSFER_RISK_ASSESSMENT.md](DATA_TRANSFER_RISK_ASSESSMENT.md); a new
company is added there and to the privacy policy's «ثالثًا» together.

---

---

## 1. OPEN — `stages` is client-writable in production, and the fix cannot ship yet

**Status: open as of 10 September 2026.** This is not a design note. It is a
live hole with a known fix that is deliberately not deployed, and this section
exists so that nobody deploys `firestore.rules` without understanding why.

### What is wrong

The deployed rules let a client write `stages` on a project plan directly. So:

* a **contractor** can mark their own milestone approved, and mark it paid;
* a **customer** can walk the schedule forward to `paid` without the money
  moving.

The matrix that decides who may move a milestone, and to what, runs on the phone
of whoever wants to move it.

### The fix exists and is already half-deployed

`0c11af5` moves that matrix to the server: `moveProjectStage` and
`savePlanStages` become callables, and `stages` becomes server-owned in the
rules. **The functions are deployed** (10 September 2026) and both front ends
call them. The rules half is not deployed.

### Why the rules half cannot follow yet

The app in both stores is `1.4.0+32` and older. It writes `stages` straight from
the client, because it predates the callables. The moment the rules land, every
«بدء التنفيذ», «اعتماد الإنجاز» and payment confirmation in that binary starts
failing, and keeps failing until the user updates.

**There is no compatibility door here**, unlike `createStatusOk`. A rule cannot
look inside a list and accept the old shape "only when the move is legitimate" —
deciding that is precisely the matrix being moved to the server. Either clients
may write `stages` or they may not.

So the exposure is real and it is a choice: a hole that requires an account on
the platform and only touches that account's own projects, versus breaking
payments for every installed user for the length of a store review.

### The sequence out

1. ~~Deploy the functions.~~ Done, 10 September 2026.
2. ~~Deploy the site.~~ Done, 10 September 2026 — `PlanBoard` already calls the
   callables, so the site is better behaved than the rules require.
3. **Upload build 33 to Google Play and cut an iOS build.** `1.4.0+33` is built
   and signed; it is the first binary that calls the callables. This is the
   whole of the critical path and it is a human step.
4. **Force the old builds out** — see below. Without this, step 5 waits on
   however long people take to update, which is not a number anyone controls.
5. **Only then** `firebase deploy --only firestore:rules`.

### The lever that shortens the exposure — and its trap

`config/appVersion` drives the live Firebase app's forced-update wall (its
`AppVersionGate`, at `mobile-app/lib/data/web_services/users_firestore/app_version_gate.dart`
until the app went API-only on 2 November 2026). The new build's gate is
`mobile-app/lib/data/api/app_version_gate.dart` and reads S1
(`GET /config/app-version`), not this document. The document is live and
currently reads:

```json
{ "minBuildAndroid": 20, "minBuildIos": 20,
  "updateUrl": "https://play.google.com/store/apps/details?id=com.mokawlon78.real_state" }
```

Raising `minBuildAndroid` to 33 once 33 is live turns "wait for organic
updates" into "one app open", which is the difference between an exposure
measured in weeks and one measured in days.

**The trap: `updateUrlIos` is absent.** The gate reads the per-platform URL
first and falls back to `updateUrl`, which is a Google Play link. Raise
`minBuildIos` before setting `updateUrlIos` and every iPhone user is walled out
of the app with a button that sends them to a store they cannot install from.
Set the App Store URL first, in the same edit.

Raise each platform only after that platform's build is actually live in its
store. A minimum above what the store is serving locks out users who have no way
to comply.

### How to know step 5 is safe

Play Console → Statistics → active users by app version. Wait until `1.4.0+32`
and below are negligible. The forced-update wall makes that fast; without it,
guessing is how payments break for the people who update least often, who are
disproportionately the ones on the worst connections.

## 2. Deploy order for moderator two-factor — READ THIS BEFORE DEPLOYING RULES

`isModerator()` in `firestore.rules` and the `verificationDocs/` read in
`storage.rules` now require **two** things: the phone number, and a live
`modUntil` claim. The claim is written by the `elevateModerator` callable after
it checks a six-digit TOTP code.

**Deploying the rules before enrolling locks every moderator out of every
queue** — the app, the site, and the storage prefix at once. Nothing is lost and
nothing is destroyed, but there is no admin until you enrol, and enrolment needs
a laptop with the service account.

Do it in this order:

1. **Deploy the functions first.** `elevateModerator` has to exist before
   anyone can call it.
   ```bash
   firebase deploy --only functions --project mokawlon-2c4da
   ```

2. **Enrol each moderator**, from a machine holding the service account. It
   prints a secret and an `otpauth://` URI — scan it into an authenticator app
   (Google Authenticator, 1Password, Aegis) **before moving on**. The secret is
   shown once and nothing can read it back.
   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=webapp/service-account.json \
     node backend/tools/enrol-moderator.mjs +966559020008
   ```
   Repeat for `+966539783865` and `+393802027466`.

3. **Deploy the rules.**
   ```bash
   firebase deploy --only firestore:rules,storage --project mokawlon-2c4da
   ```

### The code is rate-limited: five guesses per fifteen minutes

`elevateModerator` charges an attempt against
`serverConfig/moderatorTotpAttempts` **before** it compares the code, and clears
the counter on success. Six digits with a ±1-step tolerance is three live codes
in a million, so without this an attacker who had already taken over a
moderator's number could brute-force the second factor in minutes — which is
the one attack the second factor exists to survive.

Two properties worth knowing before you debug a moderator who cannot get in:

* **It refills, it does not lock.** The counter is a window stamp that is
  compared, not a flag somebody has to clear. A moderator who burns five guesses
  waits fifteen minutes; there is no state to reset and no support step. This is
  deliberate — a hard lockout on the control described at the top of this file
  is how the maintainer loses admin permanently.
* **It fails open.** A Firestore error allows the attempt and logs
  `chargeTotpAttempt failed, allowing`. An unmetered guess is exactly what
  shipped before the limit existed, so a transient blip degrades to the old
  behaviour rather than taking the admin queues down.

Clearing a counter by hand is never necessary, but it is one delete:
`serverConfig/moderatorTotpAttempts`, field named by the moderator's number.

4. **Deploy the site**, so `/admin` can show the step-up screen.

5. **Ship an app build.** Until one is live, the in-app moderation controls
   (delete on a listing, a request, an ad; the الإدارة hub) are drawn by an
   older binary that has no way to step up, so their writes are refused. The
   web `/admin` covers every queue in the meantime — this is a degraded state,
   not a broken one, but it is a real one and it lasts until the build lands.

An elevation lasts **12 hours**, then the queues ask again. It is an absolute
expiry carried in the token, so it lapses on its own — there is nothing to
revoke and no cleanup job.

**If you lose an authenticator**, re-run `enrol-moderator.mjs` for that number.
It issues a new secret and invalidates the old one.

### The Postgres backend: no code, by the owner's decision

**11 Nov 2026, the owner, first-hand: «no password even when the app ships».** On the Postgres backend a listed
moderator opens the admin pages **with no authenticator code**, on the shared test server and in the shipped app.
It is an accepted decision, not a finding: review how it is built, not whether it should be.

* **The consequence, stated to the owner once.** While the code is off, whoever takes over a listed moderator's phone
  number holds the whole moderation panel. Nothing else about who is a moderator changes: the caller still needs a live
  sign-in of their own and a place on the list.
* **What it is.** One row of `app_config` (migration 0403): key `moderator_second_factor`, value
  `{"required": false}`. `app_is_moderator()`, the one question every moderator policy and door asks, reads it. The app
  and the site take `/me.isModerator` from the same answer, so a listed moderator is "stepped up" from sign-in, and
  `POST /auth/elevate` answers 409 `already_elevated` (503 on a server with no `TOTP_KEK`). The enrolment tool and
  `moderator_step_down` stay and do nothing while the code is off.
* **It fails closed.** Only an explicit JSON `false` opens it. A database built from the migrations has no such row, so
  the code is required there; so it is for a row that says `true`, a missing field, a string or a null (two
  constraints refuse to store anything else, or to store the row public). While the code is off the API says so in its
  log at every start; `/health` does not, because it is public.
* **The shared test server** writes the row after every migrate, the go-live wipe included
  (`backend/staging/after-migrate.sql`), so a rebuild does not lose the decision. The migration itself writes no row and
  lists nobody, so a deploy without that file (and the box's `PGOPTIONS` that hand it `MODERATOR_PHONES`) leaves the code
  required and the list empty. The moderators the owner named are
  listed there by the same step, from the box's own `.env`: `MODERATOR_PHONES`, a comma-separated list of numbers
  with their `+` and no spaces, never in a tracked file. An account must exist before it can be listed (the person
  signs in once first), and a revoked moderator is never put back by it.
* **A replayed refresh token is still an alarm.** A refresh token that has just been replaced is forgiven for thirty
  seconds (a lost response, a second tab) by minting a sibling — except where the sibling would be a moderator, and
  then it is `reuse`: the whole sign-in is revoked and the account is told. With the code off that includes a listed
  moderator's (migration 0405; before it, a replay of a moderator's token was forgiven again, because the question
  asked only about an elevation). The price is paid by the moderator: their own retry inside the thirty seconds
  signs them out, and they sign in again with a WhatsApp code. Everyone who is not listed is forgiven as before.
* **A session of the application cannot forge who a moderator is.** `app_is_moderator()` reads `sessions`, `moderators`,
  `moderator_elevations` and `app_config` by plain name inside a definer whose search path does not name `pg_temp`, and
  Postgres looks in a session's temporary schema first. Until migration 0411 every login role held `TEMPORARY` on the
  database (PUBLIC's default), so an application session with raw SQL could create tables of those names, fill them with
  itself and be answered `true` (RAN on 12 Nov 2026). It needs raw SQL as the application role, so it is a hardening and
  not a route: a SQL injection or a stolen application credential. 0411 revokes `TEMPORARY` from PUBLIC and from the
  three logins; the owner alone creates temporary tables. **A new `SECURITY DEFINER` function should name `pg_temp`
  last in its search path** (`SET search_path = public, pg_temp`): that is the second layer, not yet written into the
  hundred and more older definers, and the one that would let `TEMPORARY` be handed back.
* **Turn the code back on**, as the database owner (effective on the next request; a moderator then steps up through
  `POST /auth/elevate`, after `backend/api/src/enrol-moderator.ts`):
  `DELETE FROM app_config WHERE key = 'moderator_second_factor';`
* **List one moderator by hand** (the account must exist; nothing else is needed while the code is off):
  `INSERT INTO moderators (account_id) SELECT id FROM accounts WHERE phone = '<number>';`

## 3. App Check is in MONITOR mode. Do not switch it on yet

The clients attach an App Check token and the server logs what it sees. Nothing
is refused. `APPCHECK_ENFORCE=true` in `backend/functions/.env` is the switch, and
turning it on early takes sign-in down for everyone on an older binary at once,
from an endpoint with no fallback.

The order is in `backend/functions/.env.example` above `APPCHECK_ENFORCE`. The short
version: register the apps in the console, ship a web deploy with
`NEXT_PUBLIC_APPCHECK_SITE_KEY` and app builds carrying `firebase_app_check` (the
live app's builds: the API-only app has no App Check and reaches no Cloud Function),
**wait for the console's "unverified requests" to fall to about zero**, and only
then enforce. That wait is as long as it takes users to update, not as long as
it takes to deploy.

The complaints endpoints stay exempt even under enforcement. A complainant may
be signed out on any browser, and المادة الثامنة asks for a channel, not a gated
one.

## 4. Things that are not in the repository, and must not be

| What | Where it lives |
|---|---|
| Android upload keystore + its passwords | Committed on purpose — a maintainer decision, see `AGENTS.md` |
| App Store demo sign-in code | `backend/functions/.env` (`DEMO_ACCOUNTS`), gitignored |
| OTP pepper, WhatsApp token | Secret Manager (`firebase functions:secrets:set`) |
| Service account JSON | `webapp/service-account.json`, gitignored; `/opt/mokawlon/` on the server, 600 |
| Moderator TOTP secrets | `serverConfig/moderatorTotp`, denied to every client |
| Moderator TOTP attempt counters | `serverConfig/moderatorTotpAttempts`, same |
| **Production personal data, in any form** | **Not in the current tree, but in pushed history since 10 September 2026 — see below** |

### Personal data is not a secret, which is why this row was missing

Every entry above is a credential. The list was written by asking "what could
somebody use to break in", and personal data is not that, so it was not
considered — and on 10 September 2026 a schema profiler wrote a summary of
production Firestore into `backend/etl/out/` and it was committed and pushed:
37 phone numbers that exist in production (35 besides the owner's own two),
hundreds of names, and the `documentNumber` of seven verification requests —
national ID, iqama and registration numbers. Across everything pushed, 40
production numbers appear, 38 besides the owner's. Those figures are measured
against the production export with `backend/etl/src/phone-census.mjs`. This
paragraph used to say 152 and YOUR-STEPS said 32, and a reviewer found the two
documents, and the row above, disagreeing with each other and with the data. The repository
is private, and that is mitigation rather than absolution.

The two numbers counted as the owner's are confirmed: on 11 September 2026 the
owner answered that both are theirs (YOUR-STEPS.md, item E). They are the
platform's own published contact numbers, allowed by name in
`backend/etl/src/phone-census.mjs` (`OURS`). If either ever stops being the
owner's, delete its entry there and let the census go red.

The rule, stated so the next tool does not have to rediscover it: **no output
derived from production data enters this repository — not an export, not a
sample, not a profile, not a fixture, and not a test failure message.** A
private repository is not an exception, because a repository is copied to
laptops and CI runners and stays copied.

What makes this trap easy to walk into is that the tool was correct. A profiler
that reads production and writes nothing to it is exactly the right shape; the
failure was treating its OUTPUT as a build artefact rather than as a copy of
the thing it summarised. So the defence is at the source rather than at the
sink: `backend/etl/src/profile.mjs` reduces every string to its shape —
digits to 9, Arabic to ا, Latin to a — before recording it, so
`+966551234567` is stored as `+9999999999999`, which still says "E.164,
thirteen characters" and no longer says whose. Document ids get the same
treatment, because in this database an id IS a phone number.

Found by a reviewer session reading the committed file rather than the code
that produced it.

**And the specific way it keeps happening, which a pattern check cannot
catch.** Two fixtures in this repository used a real customer's phone number,
and both were in tests ABOUT not exposing phone numbers: one asserting a
request slug never carries its owner's number, one asserting a verifier prints
shapes rather than values. Writing a redaction test means reaching for a
realistic value, and the most realistic one to hand is a real one.

A check for sequential fixtures will not find these, because the number looks
real because it is. The only test that works is membership: does this number
appear in the production data. So when you write a fixture that is meant to
look like a phone number, use `+96650000000N` — obviously invented, and it
cannot accidentally be somebody's.

**Membership is necessary and is not sufficient, and finding that out cost a
second incident.** A sweep ran exactly that test, found seven numbers, replaced
them, and announced they were gone. Two were still there. The sweep matched the
`+966NNNNNNNNN` form and replaced it; the same subscriber was also written with
the trunk zero, bare with no country code, spaced in twos, spaced in threes,
hyphenated, and in Arabic-Indic digits — and none of those contains the string
the sweep searched for. A phone number is not a string, and comparing it as one
will keep finding some of it.

Writing the forms out with the real digits, in the document explaining their
removal, is a mistake made twice here. The second time, the test below caught
it. That is the argument for the test in one line.

**Compare digits, never text.** Map Arabic-Indic to ASCII, drop every
non-digit from both sides, then test whether one contains the other. That is
what `cd backend/etl && npm test` now does on every run, against the export when
one is on disk — so this is enforced rather than remembered. If it ever fails,
it prints the file and line, and the fix is the fixture, never the test.

### The Android signing key is committed on purpose

`mobile-app/upload-keystore.jks` and `mobile-app/android/key.properties` are in
the repository because the maintainer decided they should be, with the
trade-off stated — see «The Android signing key stays in the repo» in
`AGENTS.md`. Leave them where they are.

This section used to list them as outstanding and prescribe a purge, which
contradicted that decision: a reviewer who read this file first did exactly what
`AGENTS.md` asks nobody to do, and filed it with the purge as the fix. If the
key ever needs replacing, it is replaced in place and the Play Console upload
key is reset to match — the maintainer's call, not a remediation waiting here.

### Kept by the owner's decision: the service-account key and the root password

Two credentials were exposed and have not been changed. Both were decided on
11 September 2026: kept as they are (`YOUR-STEPS.md`, items 2 and 3). They are
recorded here so that nobody reads the silence as a rotation.

* **The Firebase service-account key** is the database owner, not a user: it
  bypasses `firestore.rules` completely. A copy was shared in a chat log. It
  lives where the table above says.
* **The Riyadh box's root password** was shared in chat during setup
  (`INFRASTRUCTURE.md`) and has never been changed. Deploys use the key, not
  the password.

## 5. The shape of the thing

* **`firestore.rules` is the authority.** Both front ends write through the
  client SDK; there are no server actions on the site. If a rule does not
  refuse it, nothing does.
* **The Admin SDK ignores the rules.** Every server-rendered page on the site
  reads through it, so each visibility filter the rules apply for the phone app
  is applied again by hand in `webapp/src/lib/data/*`. That duplication is the
  design, not an accident — see the header of `webapp/src/lib/firebase/admin.ts`.
* **A uid is a phone number**, all the way down: `users/+9665…`,
  `request.auth.uid`, the chat thread id. It comes from a token Firebase signed,
  never from a client's claim.
* **Tests are the record.** `npm --prefix rules-tests run test:all` runs every
  rule against the emulator, including the denials. A rule without a denial test
  is a rule nobody has checked.
