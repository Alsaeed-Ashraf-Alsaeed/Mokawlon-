# Security notes

What guards this product, and — for the two changes that can lock you out if
they land in the wrong order — the sequence to deploy them in.

Read [AGENTS.md](AGENTS.md) first. `firestore.rules` is the only thing between
the database and the open internet; everything here assumes that.

---

## 1. Deploy order for moderator two-factor — READ THIS BEFORE DEPLOYING RULES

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
     node tools/enrol-moderator.mjs +966559020008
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

## 2. App Check is in MONITOR mode. Do not switch it on yet

The clients attach an App Check token and the server logs what it sees. Nothing
is refused. `APPCHECK_ENFORCE=true` in `functions/.env` is the switch, and
turning it on early takes sign-in down for everyone on an older binary at once,
from an endpoint with no fallback.

The order is in `functions/.env.example` above `APPCHECK_ENFORCE`. The short
version: register the apps in the console, ship a web deploy with
`NEXT_PUBLIC_APPCHECK_SITE_KEY` and app builds carrying `firebase_app_check`,
**wait for the console's "unverified requests" to fall to about zero**, and only
then enforce. That wait is as long as it takes users to update, not as long as
it takes to deploy.

The complaints endpoints stay exempt even under enforcement. A complainant may
be signed out on any browser, and المادة الثامنة asks for a channel, not a gated
one.

## 3. Things that are not in the repository, and must not be

| What | Where it lives |
|---|---|
| Android upload keystore + its passwords | **Currently committed — see below** |
| App Store demo sign-in code | `functions/.env` (`DEMO_ACCOUNTS`), gitignored |
| OTP pepper, WhatsApp token | Secret Manager (`firebase functions:secrets:set`) |
| Service account JSON | `webapp/service-account.json`, gitignored; `/opt/mokawlon/` on the server, 600 |
| Moderator TOTP secrets | `serverConfig/moderatorTotp`, denied to every client |
| Moderator TOTP attempt counters | `serverConfig/moderatorTotpAttempts`, same |

### Outstanding: the Android signing key

`mobile-app/upload-keystore.jks` and `mobile-app/android/key.properties` — the
release upload key and its passwords in plain text — are committed and are in
the history of every clone. Removing them from `HEAD` does not remove them from
the history.

Fix it by rotating the upload key in Play Console (App integrity → request
upload key reset), or by purging both files with `git filter-repo` and
force-pushing. Until one of those happens, anyone who has ever cloned this
repository can sign an APK that Android accepts as an update to yours.

### Outstanding: the server's root password

`INFRASTRUCTURE.md` records that the Riyadh box's root password was shared in
chat during setup and has never been changed. Deploys use the key, so changing
it costs nothing:

```bash
ssh root@130.94.59.228 passwd
# then, in /etc/ssh/sshd_config:
#   PermitRootLogin prohibit-password
#   PasswordAuthentication no
systemctl reload ssh && ufw allow 22,80,443/tcp && ufw enable
```

## 4. The shape of the thing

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
