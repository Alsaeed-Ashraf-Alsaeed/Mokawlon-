# The Mokawlon backend, in one place

**Measured 12 September 2026.** Every number here was counted from the code or
the live schema on that date, not remembered. Where something is not built yet,
this says so.

**Test counts are given once each, in the tables in section 2, and nowhere
else.** Not in the prose, and not beside the commands in section 6 — there the
command prints the current number, so a number written next to it is a promise
that goes stale while the command stays true. They used to appear in four
places apiece and drifted three times in one day — each time a real change, not a
typo, because a count is invalidated by the ordinary act of adding a test. The
rule a reader actually needs is stable and is stated instead: some tests need a
database, they are skipped without one, and the fast line of the push gate does
not run them. (`mokawlon-3a`, who pointed out that the procedural fix — "update
the count when you add a test" — had by then failed twice, which is evidence
about the fix rather than about attention.)

There are **two** backends right now. The one serving customers today is
Firebase. The one replacing it is being built alongside, and nothing has been
switched over. Both are in this repository.

---

## 1. What is running today

The app and the website both talk **directly to Firestore**. There is no server
of ours in between. That is the single most important fact about the current
system, and the reason for everything in section 2.

(Since 11 November 2026 a *test* build of the app, given `API_URL`, talks to the new API on the shared test server
(`backend/staging/README.md`). The released app and the live site still do not.)

| Piece | Size | What it does |
|---|---|---|
| `firestore.rules` | 2,748 lines | The **entire** permission and validation layer. If a rule does not refuse something, nothing does. |
| `backend/functions/` | 31 Cloud Functions | The jobs a client cannot be trusted to do: OTP, verification, notifications, complaints, account deletion, Nafath. |
| `firestore.indexes.json` | 58 indexes | Every query shape the boards use. A missing one is a broken page. |
| `storage.rules` | 159 lines | Who may upload and read files. |
| `backend/rules-tests/` | 25 suites | What proves the rules actually refuse what they claim to. |

**Why we are leaving it.** The rules language cannot express the domain. It
cannot loop over a list, look inside a map, or compare a date to now — so
several rules are comments explaining why the check is impossible. One live
consequence: the payment schedule is writable by either party, so a contractor
can mark their own milestone paid — and a customer can walk the whole schedule
to paid without the contractor touching it. The new
database made that impossible by construction rather than by a rule nobody can
write — and since 0544 it has no payment schedule at all: the owner removed the
payment plan on 27 Nov 2026, and its rows are kept, readable by the owner role only.

---

## 2. The new backend, piece by piece

### `backend/db` — the database

PostgreSQL 18. This is where most of the old `firestore.rules` went: not
rewritten as code, but turned into structure the database enforces itself.

| | Count |
|---|---|
| Migration files | 24 (`0001_helpers` … `0190_rls`) |
| Tables | 106 — of which 105 are ours; the other is the migration tool's own bookkeeping |
| Views | 21 |
| Functions | 243 |
| Triggers | 72 |
| Row-level security policies | 86 |
| Types (enums) | 35 |
| Tests | 1,089 |

**Four logins, not one.** `mokawlon_owner` owns everything and is used only for
migrations and the data import. `mokawlon_app` is what the API connects as — it
can read and write rows but owns nothing, and cannot even *name* the columns it
must not touch. `mokawlon_worker` runs background jobs. `mokawlon_ro` is for
reporting and **cannot see contact details** — no phone, no email, and not the
accounts table wholesale.

That last sentence said "cannot see personal data" and that was wrong, measured
by `mokawlon-3a` against the live grants: the reporting login *can* read a
contractor's name, their profile text and the search columns derived from the
name. A name is personal data under PDPL — usually the first example given. The
login is contact-suppressed, which is a real and useful property, and it is not
anonymisation. Worth the correction here because an owner reading the first
version would have concluded something stronger than the grants implement.

**And the contact suppression holds for a reason worth knowing**, because it is
two mechanisms working together rather than one (`mokawlon-2f`, who checked it
against the live database after nearly reporting the opposite). Seventeen
phone-and-email columns ARE granted to the reporting login through the queue
views — and all of them are refused in practice, because those views run as the
caller, and on the underlying tables the reporting login holds no phone or email
column at all. The grants exist and are unreachable.

That is stronger than simply never granting them: an accidental future grant on
a base table would be needed to open any of them. It is also a thing to be
careful with, and it is written down here because nothing else says it: if one
of those views ever stops running as the caller, its phone columns become
readable by the reporting login immediately, with the grant already in place and
no migration mentioning a phone anywhere.

**What that buys.** A contractor's verified badge is not a field the app writes
and a rule guards; it is a column `mokawlon_app` has no permission to write at
all. A payment milestone could only move along a path stored in a table (until the
plan was retired, 0544). A review
can only be written by someone the database can see was actually hired for that
job. A complaint can never be deleted — the application has no permission to, and a
trigger refuses it for everyone else, which `0131`'s own comment puts better
than I can: "a trigger is a rule and a grant is a wall, and the register is
worth having both."

The suite connects as each of the four logins, because a permission is only real
when the connection is not the owner — the owner bypasses its own rules, so a
test written as the owner proves nothing about them.

**What I can and cannot tell you about coverage.** They all pass. Counting
how many of the 86 policies and 72 triggers are named explicitly in a test file
gives 9 and 40 — but that number is wrong in both directions and I would not
rely on it: it misses every test that exercises a policy behaviourally without
naming it (most of them), and naming one does not prove anything was broken to
check the refusal. An honest per-object coverage figure would have to be
measured by disabling each policy and seeing whether a test notices, and that
has not been done.

### `backend/etl` — moving the data across

Reads every Firestore collection to files, checks those files, loads them into
Postgres, then checks the database against the files.

| | Count |
|---|---|
| Loaders | 16 at that date (accounts, contractors, requests, listings, properties, chats, complaints, plans, reviews, …); `plans` was retired with the payment plan (D5a), and its rows are exported, not loaded |
| Verifiers that can fail a run | 27 (22 against the database, 5 against the exported files) |
| Reasons a row can be set aside | 40, each with an instruction |
| Tests | 159 (counted on the date above) — **some are skipped without a database**; see below |

**The gate.** Every run must satisfy `source rows = loaded + set aside`, checked
by the database inside the same transaction as the load. A loader that quietly
dropped rows cannot finish. The count of what landed is taken from the database,
not from what the loader claims.

**Nothing is thrown away.** A row that cannot load is parked with the original
document attached and a sentence saying what to do about it — not skipped.

**Some of those tests do not run unless a database is present, and they are the
money ones** (found by `mokawlon-2f`, who would not let the headline count stand).
They covered what happens to a payment schedule whose amount cannot be read, and
the rules for two milestones that collide — the quantity somebody is owed; those
went with the plans loader (D5a), and the ones left read the values the load
writes and the strings a session may hold. They
run in the CI database job and in the push gate's opt-in, and they are absent
from the default `npm test`, which is what the push gate itself uses. So the
line that reads "etl ok" on a push has not run them.

That distinction is worth the paragraph: a skipped check announces itself and is
still read as a pass, which makes it the most misleading kind of green.

One table is deliberately never loaded — `sessions` — because everyone signs in
again at cutover, so it starts empty. (Reference data such as cities and trades
is seeded from the catalogue rather than imported, and tables that only exist at
runtime, like rate limits, have nothing to import.)

### `backend/core` — the queries, shared

Every read the new backend answers is a plain function here: it takes a database
connection and returns the shaped result, and knows nothing about HTTP. The API
serves these functions over the web; the website's own server code will call
them directly, the way the migration plan intends — one definition of each
query, not one per front end.

They were moved out of `backend/api` for exactly that reason, and the move
changed nothing the tests can see: the same tests, each with the same result,
before and after.

### `backend/api` — the new server

Fastify, TypeScript, talking to Postgres. This is the newest piece and it is
just beginning.

| | State |
|---|---|
| Endpoints | the public read routes, plus the health check and the key set. `server.ts` is the list, and deliberately the only one — a count here went stale within days |
| Tests | **some need a database and are skipped without one**, the same split as the import package — `npm test` prints both numbers every time it runs |
| Typecheck | wired into the push gate and CI |

The health check and the key set were built to **refuse when misconfigured** rather than
report success, because that is the failure these two are most prone to: a
health check goes green before the things it reports on exist, and a key
endpoint publishes an empty answer that looks like a valid one.

The contractors directory is the third, and the first to serve real data. Three
separate things keep a phone number out of it: the view it reads has no phone
column and hides suspended and deleted accounts; the database applies its
permission rules as the API's own login rather than the owner's; and the
response is filtered through a declared shape that drops anything not named.

None of those three is a permission, which is worth being plain about. The
contact numbers sit on a table the directory joins and the API's login can read
them — so what keeps them out is care in three places, not a lock. The tests are
built to match: each one puts a phone number in and checks something removes it,
because a query that never asked for a phone and a filter that quietly removed
one look identical from outside.

**Some of the API's tests need a database and are skipped without one** — the
same split as the import package, and worth stating for the same reason. They
are the only ones that run the real query against the real schema; the rest
hand it a made-up row and would not notice a renamed column. They run in the CI
database job and in the push gate's opt-in, so the line that reads
"api (health, JWKS) ok" on an ordinary push has NOT run the database ones.

**And a skip is now a failure unless the caller says otherwise.** A database is
required by default; only the broad `npm test`, which runs where no database
exists, opts out and skips those six with a banner. Every other caller — the push
gate, CI's database job, and anyone running the file directly — gets a refusal
naming what could not be reached. It is that way round because the first version
was the other way round and `mokawlon-e6` measured the hole: running the test
file directly bypassed the arming and went back to skip-and-pass, which is the
first thing a new caller reaches for. Both of them used to skip and exit 0, which meant the gate step could
report a pass having run nothing. That is not a hypothetical: `ci.yml` records
the same six import-package tests running in NO environment for a commit, and
the step added to catch that could itself have gone green while they skipped.
A banner is loud to a person reading the log and silent to CI, which is the only
reader that stops a push.

The contractor's own page is the fourth, and it is the only route in the read
API where a phone number is a legitimate parameter: the site's old contractor
pages were `/contractor/+9665…` and those addresses are kept so a year-old link
still lands. It answers one with a redirect and no profile — whoever follows an
old link needs to be told where it went, and a full profile keyed by a phone
number is more than that needs.

The requests board is the fifth, and building it moved a column out of the
database rather than out of a response: the board's view carried the precise
`point` where the work is wanted, while already excluding the maps link the
customer pastes — the same precision, one let in and one kept out. It is empty in
every row today, because the posting form asks for a city and never a pin, so
nothing was ever disclosed. But the first pin-capturing form would have published
a coordinate because the column was already selected rather than because anybody
chose it. The rule now is coarse on the board, precise after a hire.

Next: the website's public pages read these same queries directly, per the plan.

---

## 3. Where each piece stands

| Piece | State |
|---|---|
| Database schema | **Built.** 24 migrations, and the suite above passing. |
| Data import | **Built.** 16 loaders, suite passing, including the ones that need a database. Not yet run against production. |
| API | **Public reads built, tested, and served by the running process** — which refuses to start at all unless it is connected as the app role, since row-level security applies as whoever connects. The plan plots roughly 141 endpoints in all — that figure comes from the migration plan document, not from anything countable in this repository, and is the one number here I cannot show you the source of. |
| Website reading from Postgres | Not started. |
| App reading from Postgres | Not started. |
| Anything writing to Postgres in production | Not started, and deliberately last. |

**Nothing has been switched over.** Every customer request today is still served
by Firebase. The new system can be thrown away at any point before cutover
without affecting anyone.

---

## 4. The order it happens in

1. **Servers and backups** — before any real data moves. A backup that has never
   been restored is not a backup.
2. **Schema and import** — done, against a copy.
3. **Website reads** switch to Postgres. Writes still go to Firebase, so there
   is only ever one system in charge of changing data.
4. **The API grows** the rest of its endpoints, tested against a copy.
5. **Cutover day** — the app and website switch their writes together, with a
   forced app update. This is the only irreversible step.
   - On that day, set `app_config` key `legacyPush` to `{"from": "<the moment of
     the switch>"}`. Phones still on the old app keep getting notifications for
     30 days after it, then stop (your decision, 23 Sep 2026). Left unset, they
     get none at all. Phones signed in on the new app are not affected either way.
   - The website signs visitors in on the new backend only in a build made with
     `MOKAWLON_SIGN_IN=api`, set at build and at run (the server refuses to start
     on a build made for the other). Before that build ships, the sign-in's
     one-at-a-time lock had to give a waiting request up only when another request
     is queued behind it, and since W-1h it does: after fifteen seconds when another
     request waits, after a minute when none does. Until then it gave up any
     request after fifteen seconds, and the server still acts on the request it
     gave up, so on a slow network, with nothing queued behind the request (one tab
     open, the usual case), a person lost the sign-in or the code, or was left
     signed out of the account they just made, when an answer took longer
     (measured in W-1's fifth review round). An answer slower than a minute still
     costs that.
6. **Firebase is kept read-only for 90 days**, then archived.

---

## 5. What needs a decision from you

These are in [`YOUR-STEPS.md`](YOUR-STEPS.md) with the full reasoning. Summarised
here because they are backend decisions:

- **AA — deleted accounts leave their documents behind.** The new system deletes
  an account's records but not the scanned commercial-registration certificates
  in storage. The current app *does* delete them. This has a law behind it and
  must be wired before the app cuts over. The open question is who owns the
  background worker that does it.
- **AK — a withdrawn refusal stays visible.** A contractor who withdraws a
  *rejected* verification keeps «مرفوض» on their public page. One answer is free
  (the new system already clears it); the other is two pieces of work.
- **Two deploys waiting on your word** — the quotes-privacy rules fix, and the
  Jazan spelling fix. Both built and tested, neither deployed.

---

## 6. Running each piece

```
backend/db     CONTAINER=<yours> PORT=<free> ./sql/dev-up.sh
                                         build a database from empty
                npm test                 the whole suite; needs DATABASE_URL

backend/etl    npm test                 the suite; the db ones skip without a database
                node src/load.mjs <name> load one collection (dry unless --commit)
                node src/verify.mjs      every check, fails on any skip

backend/api        npm test                 everything; the db and store ones skip without one
                npm run test:db          just the db ones; REFUSES if it cannot connect
                npm run test:store       just the store ones; REFUSES without STORE_*
                npm run typecheck        the compiler
                npm run dev              run it locally — with the APP url; it refuses the owner
```

**What actually runs before every push**, and it is not everything above: the
webapp typecheck and tests (off from 14 to 19 November 2026, from 20 to 23
November, and again since 24 November while the site waits for the app to be 100% done;
`MK_PREPUSH_WEBAPP=1` runs them), `flutter analyze`, the app's tests in both builds
(`flutter test`, and the API build's own run), the workflow files, the legacy
JavaScript, the ETL suite including the scan for real phone numbers, the API
tests and typecheck, a scan of the commits being pushed, and two backup-drill
checks. Thirteen in all.

The database suite runs too, and it builds and destroys a container of its own
for the purpose — reusing whichever database happened to be running would make
`git push` quietly destructive, which is why it once had to be asked for by name.
It no longer does: a guard somebody has to remember to switch on is one that gets
forgotten, and I forgot it and pushed a broken test. `MK_PREPUSH_DB=0` turns it
off for a machine without Docker.

`dev-up.sh`, `load.mjs`, `verify.mjs` and `npm run dev` are commands you run
deliberately; nothing runs them for you.

---

## 7. A note on how this is being built

Three other sessions review every change. Between them they have found defects
in this work that the tests did not, including: a deleted contractor's phone
number left behind permanently by the operation meant to remove it; a payment
milestone written in words that would have loaded as zero riyals with the report
saying nothing needed checking; and a health endpoint that published the
database's address to anyone who asked.

The habit that catches these is not reading the code. It is breaking a fix
deliberately and checking that a test notices — and, more often than is
comfortable, discovering that it does not.
