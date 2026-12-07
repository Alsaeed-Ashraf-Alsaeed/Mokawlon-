# `@mokawlon/api`

The Fastify service both front ends will talk to instead of the Firestore client
SDK. **The queries it serves are not in this package** — they live in
[`backend/core`](../core/README.md), because the website's server code calls the
same functions directly. `src/` here is the HTTP layer only: routes and their
response schemas (`server.ts`), the health check, the key set, and `main.ts`.

```
npm test            # node --test over test/**/*.test.ts
npm run test:db     # the ones that need a schema (DATABASE_URL required)
npm run test:store  # the ones that need an object store (STORE_* required; scripts/store-dev-up.sh)
npm run typecheck   # tsc --noEmit
npm run dev         # node --watch src/main.ts
```

**`npm test` does not run everything, and says so out loud.** The glob picks up
every `*.db.test.ts`, and those SKIP — loudly, naming the reason — when
`DATABASE_URL` is unset. They are the only ones that put the real query in front
of the real schema; the rest hand it a fabricated row and would survive a renamed
column without blinking.

**THIS PARAGRAPH NO LONGER CARRIES A COUNT, AND THAT IS THE POINT.** It used to
read "a bare run reports 35 tests and 29 passing", and beneath it a note saying
the count had already been stale three times that day, prescribing the fix: *if
you add a test here, this line is part of the change.* It then went stale a fourth
time, in the paragraph that named the remedy — and the first version of THIS
sentence said "by 27 tests", which is a gap measured against today's total and
so goes stale itself, in the paragraph arguing that counts do not belong here.
(`mokawlon-2f`, third instance tonight of an instrument meeting its own
subject.) The point is the fourth time, not the size. A procedural rule
followed imperfectly four times by people who knew it is not an attention
problem; the rule is the defect. (`mokawlon-3a` and `mokawlon-2f`, who each
measured it separately — 2f caught the successor number being wrong in the very
commit that wrote the de-numbering rule down.)

So the split is stated and the integers are not. `npm test` prints both numbers
every time it runs, which is a better source than a sentence, and
`npm run test:db` REFUSES rather than skipping — a database is required unless
`MK_DB_OPTIONAL=1` says otherwise, and only the broad `npm test` says it. The
same holds for `*.store.test.ts` and `npm run test:store`, with a store instead
of a database and `MK_STORE_OPTIONAL=1` instead (59c).

They are not orphaned: they run in the CI database job, which has a migrated
schema, and in `pre-push`, which builds a database of its own and now does so on
every push rather than on request (`MK_PREPUSH_DB=0` opts out). But the line reading `api (health, JWKS) ok` on an ordinary push has NOT run
them, and a skipped check announces itself and is still read as a pass — which is
the most misleading kind of green there is.

**Never run `test:db` on a database another suite is using at the same time** —
above all `backend/db`'s, whose reset is `TRUNCATE accounts, legacy_slugs CASCADE`,
reaching 59 tables. A TRUNCATE queues behind any open transaction, and while it
waits it already holds the tables it reached first, so every NEW read of those
tables queues behind it: this suite's reads are cancelled at the app role's 15s
statement timeout for a reason that is not theirs. `pre-push` runs its suites one
after another and cannot collide with itself; two terminals, or a peer, pointed
at one container can. (`mokawlon-2f`, who reproduced the convoy with a
primary-key lookup through `contractor_directory`.)

## TypeScript with no build step, and what that forbids

Node runs these files directly and strips the type annotations. There is no
`tsc`, no `tsconfig`, and no `dist/` — which is how `backend/db` already runs
its generated `schema.ts`, and it means the file that runs is the file you read.

Strip-only mode erases annotations and will not SYNTHESISE code, so any
TypeScript that *emits* is a load-time `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` —
which takes the whole module and every test that imports it, not just the line:

* **parameter properties** — `constructor(readonly kid: string)`. Declare the
  field and assign it. (Cost this package one red suite.)
* **`enum`** — use a union of string literals, or a frozen object.
* **`namespace`**, and decorators that emit.

**THE GENERATED SCHEMA CANNOT BE IMPORTED HERE AT ALL — not even as types.**
This said "types only", which was measured and was true when written. Adding
`erasableSyntaxOnly` made it false, and the reason is worth keeping because it
is not obvious: a type-only import still pulls the file into the compiler's
PROGRAM, so `schema.ts`'s generated `export enum`s are compile errors even
though the import erases completely and Node never loads the file.

**There is a second wall behind that one.** `schema.ts` imports `kysely` and
`postgres-interval`, and this package has neither, so pulling it into the
program also gives `TS2307`. Regenerating without `--runtime-enums` clears the
enum errors and leaves that untouched — a change that looks like a fix, reports
the same failure, and has hidden the cause it did fix. Type-reachability needs
both: no runtime enums, and those two resolvable here as devDependencies.

So a route declares its row shape locally and is held to the database by the
db-backed test. The flag is what stops the compiler passing code the runtime
refuses to load, and turning it off is not the remedy.

**The cost of that, stated because nothing else states it:** no compile-time
link exists between a route's row types and the schema, so a column rename in a
migration cannot red this package. The db-backed test is the entire mitigation.

## Why the first two endpoints are the ones they are

Both are the shape most likely to report success without having checked
anything, so both are built to refuse:

* `/health` with no probes registered is **503 `unconfigured`**, never 200, and
  the answer names which probes ran — `{"db":"ok"}` from a build with no
  database probe and one that queried it otherwise read the same.
* the key set with no key configured is **503 `not_configured`**, and with a key
  that will not parse **503 `key_invalid`** — never `200 {"keys": []}`, and
  never cached, because a cached emptiness outlives the deploy that fixes it.

A probe failure's text goes to a sink, not into the response: the endpoint is
unauthenticated by design and `connect ECONNREFUSED <host>:<port>` is an
address. `ok: false` beside the probe's name still says which dependency is
down.

## `main.ts` is the only file that reads the world

`buildServer` takes its probes, its keys and its failure sink as arguments, so
the suite needs no database and no environment variable, and sits in the
pre-push fast subset. It is not quite network-free: one test in `deps.test.ts`
opens a socket to a closed loopback port, to prove that an unreachable database's
refusal carries no password. That test earns the socket; the sentence used to say
"no network" and was false from the commit that added it. (`mokawlon-2f`.)

The cost of that split is worth naming: **anything wired only in `main.ts` is
unverified by construction.** The sink was exactly that for one commit — the
library captured when handed one and the service handed it nothing, so the
reason was redacted from the body and recorded nowhere. Keep that file to
composition, and prefer moving any decision it makes down into a tested unit.

**It happened again, larger.** `main.ts` built a pool, gave it to the health
probe, and never gave it to `buildServer` — so the running process answered every
data route 503 while `/health` said the database was fine, and the suite was
green throughout because every test built its own server with its own connection.
The wiring now lives in `deps.ts`, and `entrypoint.db.test.ts` builds the server
from exactly what `main.ts` builds. `deps.ts` also refuses to start unless the
connection is `mokawlon_app` — the owner is exempt from row-level security, so
"wired" and "publishes every hidden row" were one environment variable apart —
and the health probe now reads the same handle the routes do.

**Running it locally needs the APP url**, which `dev-up.sh` prints second, not the
owner url it prints first: the process refuses to start as any other role. It
also refuses a session with no `statement_timeout` or no
`idle_in_transaction_session_timeout` — both live on the role in `bootstrap.sql`,
have no fallback, and no test would ever notice them missing — and a session with
JIT on, which lives beside them (rev, batch B: the directory's trade page took
835 ms with it and 9 without). A container built before that line refuses until
`dev-up.sh` rebuilds it. And it refuses a session with `standard_conforming_strings`
off (N1), the server's default being on: the schema's functions are parsed under the
caller's settings, and with it off their `U&'…'` constants are refused and their
`'\d'` and `'\s'` stop meaning a digit and a space, without an error. The refusal
prints the remedy for where the setting came from (`pg_settings.source`): the
role's (`ALTER ROLE mokawlon_app SET standard_conforming_strings = on;`), the
role's in this database, or — for the connection's own options, which outrank
both — the option taken out of `DATABASE_URL` or `PGOPTIONS`. The JIT refusal
does the same. So do the last two (rev11, F1's set): a session whose `DateStyle`
does not print ISO, or whose `TimeZone` is not UTC. Every paged route mints its
cursor's key as the query prints it, and takes back only ISO's form in UTC, so
under any other a board refuses its own second page. `mokawlon.conf` sets both,
and a database, the role or the connection's options outrank it.

**A startup refusal may name the database's host, port or name — never its
password**, which `backend/core/src/connection.ts` scrubs from every reason. Keeping
the locator is deliberate, and it rests on one assumption: the log stays where
only people who could read `DATABASE_URL` anyway can read it. The migration plan's
monitoring — errors shipped to Sentry from the API — is exactly the kind of change
that breaks it. Read the audience note at the top of `connection.ts` before wiring
it.

**Behind Caddy, set `TRUST_PROXY=loopback`.** Sign-in meters codes per client
address (`otp_ip_send`, `otp_ip_verify`), and the address is `req.ip`. Unset, it
is the socket's address, so behind the proxy every request is from 127.0.0.1 and
the whole country shares one meter. `loopback` (or `127.0.0.1`) takes the
rightmost `X-Forwarded-For` address, the one Caddy appended, so an address a
client prepends is ignored; `TRUST_PROXY=true` refuses to start. (Measured by
`mokawlon-47`, batch 11.)

**Uploads need an object store, and the store must keep the seam's promise.** U1 signs a
PUT for a key the DATABASE minted and U2 records what the store reports; with no store both
answer 503 `not_configured`, and a store that is there and will not answer is 503
`store_unavailable`. A public image is signed into `incoming/<account>/…`, which is private,
and moved to `public/images/…` only once U2 has asked the store what it received and been
told the size and type that were signed (0233) — so an unchecked object is never at an
address anybody can fetch. U2 is retryable across a crash between the move and the
completion: it looks for the bytes at both addresses. The implementation is
`src/s3-store.ts` (59c), configured by `STORE_ENDPOINT`, `STORE_ACCESS_KEY_ID`,
`STORE_SECRET_ACCESS_KEY` and `STORE_PUBLIC_BASE` — all four or none; half, or a value that is
not an origin, refuses to start — and proven against a real store by `npm run test:store`.
What ANY implementation must do, with the reasons at the seam: bind the content TYPE and
LENGTH into the signature (an S3 POST policy, or SigV4 signing both headers) — a URL that signs
only the key lets a signed-in caller PUT 8 MB of anything, a hundred times a day; sign every
URL for the PUBLIC origin, since SigV4 signs the host and a URL made for the store's wg0
address reaches no phone; make the PUT write-once; serve ONLY the
`public/` prefix anonymously, and there only GetObject — never ListBucket, which names every
photo, a rejected listing's included — with the stored type and `X-Content-Type-Options: nosniff`;
make `move` an in-store copy (never a stream through this process) that REPLACES the object's
metadata with the server's — the checked type and, for a public key, the store's one-hour cache
policy — so no header the uploader sent reaches the public address (59c-1: a COPY carried an
uploader's `immutable, max-age=31536000`, which a takedown cannot reach), that is safe to call
twice, and that FAILS rather than reporting success while the source object is still there; give
`settle` the same replacement IN PLACE for the uploads that are never moved — a document, a
chat picture, a complaint's attachment — which U2 calls (and the payment plan's evidence
completion did, until D4 retired it) once the store's numbers match and before the row completes (59d: a moderator's
signed GET served a `Content-Disposition` the uploader chose) —
a half-move reported as done completes the row, and the leftover source is then outside the
sweep for ever; meter-wise, completing is charged three hundred a day (0234) because asking
costs the store two calls; make `delete` idempotent; and assert at startup that `publicUrl` is https and ends
with the key. The worker sweeps signatures nobody finished — objects first, both addresses
of a public image, then the row — and does nothing at all without a store, so a forgotten
row never strands an object.

**The profile picture is an upload, not a URL** (19c, 0235). `PUT /api/v1/me/photo` takes
`{uploadId}` — the id of a public image the caller uploaded and U2 confirmed — and
`DELETE /api/v1/me/photo` takes it off. `accounts.image_url` is a LOCKED column, so
`account_photo_set` is its only writer and `PATCH /me` still answers 400 for the field: a URL
from a client is a URL to anywhere, including a pixel on somebody else's server that logs
everyone who opens the directory. Replacing a picture DETACHES the old upload and the worker
removes its object an hour later — an hour because a page somebody has open is still showing
it. A client should NOT poll a completed upload: completing is charged 300 a day (0234), and
the charge is per ask, whether or not the row was already done.

**The portfolio is published the moment it lands** (19d, 0237). `GET /api/v1/me/portfolio`
lists the caller's own rows, hidden ones included; `POST` takes `{uploadIds[1..10], title?,
note?, cityId?, completedOn?, projectValue?}` and makes ONE project of them, the first its
cover and the rest its photos in order (`contractor_portfolio_photos`, 0365; until then it made
one row per picture); `DELETE /api/v1/me/portfolio/:id` removes the project and lets every one
of its pictures go, for the worker to sweep an hour later. The reads that show a project — this
list, the contractor page's strip (C3), C4's pages and the idea's own page (C8) — answer `photos`,
the cover first; the ideas grid (C7) and the ideabooks show the cover alone. `PUT
/api/v1/me/portfolio/:id/photos` (B6, GALLERY-EDIT, 0368) replaces a published project's pictures with
one ordered list, the first its cover, each `{uploadId}` or — the migration's picture, which has no
upload — `{keep: url}`; the owner's list answers `gallery` (`{uploadId, url}` per picture) to fill it,
and what the list drops is let go in the same call. The app role writes none of it — `app_write_surface` says ins/upd/del false — and
`trade_ids` and `city_id` are copied from the ACCOUNT inside the door: they are what the
`/ideas` gallery filters on, so a contractor who could choose them would be filing work under
trades they do not have. Two hundred projects is the cap, ten photographs the most in one
project, and a call with one bad picture publishes none of them.

**A listing is published for review, never approved** (batch 20, 0239). `POST /api/v1/listings`
takes what a seller chooses and answers `{id, slug, status: 'pending'}`; `GET
/api/v1/me/listings` is the seller's own list, in whatever state each row is in, with the
moderator's note on a rejected one — the only place a seller learns why. Three rules are
worth knowing: the OFFER GROUP is derived from the offer type, never accepted; the category
and the offer must be a pair `listing_type_offers` actually lists (until 0239 nothing
referenced that table, so cement could be offered for daily rent); and the photographs are
upload ids checked the way the profile picture is, so a listing cannot carry a URL pointing
anywhere. A listing that is not `wanted` needs at least one picture — the photo floor is a
DEFERRED constraint, so the row and its pictures go in one transaction and a refused create
leaves nothing behind. The moderators hear of it from the DATABASE (0298), not from the client —
one notice per moderator per kind per quarter hour, for a listing, a property or an announcement
born pending or sent back to pending by an edit — as they hear of a report (0290).

**The edit form reads the listing whole, and a seller's queue holds ten** (H4a).
`GET /api/v1/me/listings/:id` answers the seller's own listing, in any state, with every field
the draft takes in the draft's own names and each photograph as `{uploadId, url}` — what `PUT`
needs to put the listing back as it stands; sent back unchanged it saves unchanged, and the test
does exactly that. A photograph the migration carried over as an address has `uploadId: null`,
and an edit keeps it as `{keep: url}` in `photos` (H4i). A stranger's listing is 404, approved ones included: the app role
CAN read every approved row, so the query's own `owner_id` is the only layer, and the test builds
that. `POST /api/v1/listings` refuses the eleventh listing waiting for review, `409 {reason:
'too_many_pending'}` — the app's own number (`ListingsCubit.maxPendingPerUser`), now held for
every client of the API; a withdrawn or decided listing frees its place, and an edit is never
counted — by design: the cap is against CREATING, and a seller correcting an advertisement they
already had is never refused, however many they have waiting (H4a-1). The count reads
`listings_owner_pending` (0297), an index of exactly the seller's live waiting rows, so a seller
with a large catalogue pays ten rows, not the catalogue — measured as the app role, the role that
runs it, because a `LIMIT` bounds the rows returned and only the index bounds the rows examined.

**Editing a listing sends it back for review; pausing it does not** (batch 22, 0241). `PUT
/api/v1/listings/:id` takes the whole listing as it now stands — it replaces rather than
patches, so an omitted field means "clear it" — and answers the NEW status, because
`trg_listings_publish` resets an approved listing to pending on any content change and a
seller who is not told will think it is still on the board. The edit REPLACES rather than merges, so a client that omits a
field clears it — send the listing as it stands, not the fields that changed. `PATCH
/api/v1/listings/:id/availability` sets `isActive` and `dealStatus`, which are exempt from
that trigger: marking something sold must not cost the approval. Switching an approved listing back ON once its run has
ended is refused, 422 `run_ended` with nothing written (a deal status sent beside it included): the worker's sweep would
switch it off again, and an edit sent for review is what brings it back. `DELETE
/api/v1/listings/:id` withdraws it — SOFT (the row is a record, and `listings_live` already
filters `deleted_at`), FINAL (the photographs are let go the moment it happens — each one no other
row still shows, 0304 — so there is nothing to restore), and it does NOT retire the address, because a withdrawn listing has
nowhere to redirect to.

**The first `/admin` routes, and the guard every later one will copy** (batch 23, 0243).
`GET /api/v1/admin/listings` is the moderator's queue — the BASE table, oldest first,
because it is worked through rather than browsed — and `POST
/api/v1/admin/listings/:id/decision {status, note?, runDays?}` approves or rejects one.
Since 0327 the four advert and project queues take `status=pending` alone: an order worked
through oldest first, fifty rows at most, is no history, so each history view comes with its own
shape and index when a screen reads it.
**A late press is refused (pwR5-Q3a, 28 Nov 2026, option (a)).** Each of the seven moderation decision routes
(goods, property, ad, project, report, verification, complaint) takes an optional `seenStatus`, the status the moderator saw
when he pressed. An item that has moved since (a colleague decided it first) answers `409 conflict`, reason `state_changed`;
nothing is written and nobody is told. The check (`moderation_state_holds`, `backend/core/src/moderation-state.ts`) locks the same
row the door locks, so the late press waits for the colleague's commit and then reads his status. His OWN press repeated
(an answer lost on the wire) is the door's normal 200 with no write; a report's `/resolve` that asks a `takedown` counts as that replay only when THAT decision hid the content (0536:
`took_down AND took_down_at = resolved_at`, the pair the door writes from one clock), so a takedown added to the caller's own earlier resolve,
or pressed after a restore or a reopen, is `409 state_changed`, not a 200 that wrote nothing; content already hidden when the press landed answers 409 too (nothing is written, the content is down). A press that sends no `seenStatus` meets the door as before.
`guards().elevated` is what stands in front: signed in, in `moderators`, AND holding a live
elevation on THIS session (A7) — except while the owner has switched the code off (11 Nov 2026,
`app_config` `moderator_second_factor` = `{"required": false}`, migration 0403, docs/SECURITY.md),
when a listed moderator's live session is enough and no elevation is asked for. It is asked of the
database on every request (`app_is_moderator()`), never read from
a token claim, so stepping a moderator down or revoking an elevation takes effect on the next
request. A signed-in caller who is not elevated gets 403 `not_elevated`, not 404: the product
having an /admin is not a secret, and telling the two apart would make the queue a way to
probe for listing ids. A DECISION TELLS THE SELLER in the same transaction, in Firebase's own
words, with the moderator's note — the only place a seller learns why. One exception, since
0350: an approval says «ظاهر الآن» only when the board shows the listing, and otherwise says
why (the table under the sponsored announcements' notice, below).

**A property advertisement is a regulated object, and that is the whole difference** (batch
24, 0245–0247). `POST /api/v1/properties` and `PUT /api/v1/properties/:id` have the shape of
the listings pair — born pending, an edit replaces rather than patches and sends it back for
review, the photographs are checked upload ids — plus the rules النظام puts on advertising
property, each of which answers with its own code and names its own FIELD:

| refusal | status | field | means |
|---|---|---|---|
| `licence_required` | 422 | `adLicenseNumber` | no REGA number |
| `licence_expiry_required` | 422 | `adLicenseExpiry` | a number but no expiry date (PL4) |
| `licence_expired` | 422 | `adLicenseExpiry` | the expiry is today or earlier, by RIYADH's date |
| `fal_licence_required` | 422 | `falLicenseNumber` | a broker or agent advertising somebody else's property |
| `nafath_required` | 403 | — | نفاذ is switched on and this advertiser is not verified |
| `needs_photos` | 422 | `uploadIds` | fewer than THREE, and it is not a `wanted` advertisement |

`nafath_required` is a 403 rather than a 422 because it is about WHO is asking: no correction
to the form makes it go through. The switch is `app_config` key `nafath`,
`{"requiredForPublishers": true}` — there is no row today, so it is off, and
`trg_property_nafath` is what enforces it. That trigger was written in 0080 and NOT ATTACHED
until 0245: it had never run once. If you add a guard function, attach it in the same
migration and assert the TRIGGER, not the function.

Two more that have no listings equivalent. Three photographs, not one, and the floor is a
DEFERRED constraint trigger — it fires at COMMIT, so the row and its pictures must go in one
transaction and a refused create must roll back to a savepoint or leave half an advertisement
behind. And a licence that has already lapsed is refused on CREATE (0247) as it has always
been on reactivation — `(now() AT TIME ZONE 'Asia/Riyadh')::date`, compared in SQL, because
the board's day is Riyadh's and a date built in the API process is the server's.

**After it is published: pausing, withdrawing, and the REGA review** (batch 25, 0248–0249).
`PATCH /api/v1/properties/:id/flags` sets `isActive` and `dealStatus` — both exempt from the
re-review trigger, so an owner marking a villa reserved keeps the approval they waited for. A
property is `available`, `reserved` or `closed`; `sold` is the marketplace's value and is not
in `property_deal_status`. **Switching one back ON is refused when the REGA licence
has lapsed** — 422 `licence_expired` against `adLicenseExpiry` — which is the rule that
replaced Firebase's `onPropertyReactivated`, where the advert went live and a trigger pulled
it back «فور» (a second or two) later. Here it never goes live. Since 0322 it is refused for
an INCOMPLETE licence too — the migration moves such an advertisement over switched off, for
its owner to complete — and the answer is the create's, with its field: `licence_required`
(no number), `licence_expiry_required` (no expiry date), `licence_expired`, or
`fal_licence_required`. Completing the licence
is an edit, so it goes back for review: switched on, the advertisement reaches the board once a
moderator approves it. And switching an approved advertisement ON once its run has ended is refused, 422 `run_ended`
with no field — before any licence refusal, so an advertisement whose licence has lapsed AND whose run has ended is
told `run_ended`: an edit sent for review cures both, and a renewed licence alone would not.

`DELETE /api/v1/properties/:id` withdraws it: SOFT (the row is a record, and `properties_live`
already filters `deleted_at`), FINAL, and it detaches the photographs so the worker can remove
their objects. Withdrawal also sets `is_active = false`, which matters twice here — a
withdrawn advertisement left switched on is one the licence sweep keeps finding, and its owner
would be told their licence had lapsed on something they took down themselves.

`GET /api/v1/me/properties` is the owner's own list, in whatever state each row is in, and it
carries `licenceLapsed` computed **in SQL** against Riyadh's date — the same comparison the
board, the reactivation guard and the hourly sweep use, rather than a fourth reader of that
rule sitting in a client's timezone.

`GET /api/v1/me/properties/:id` is one of them whole, for the edit form (H4e-1): every field the draft
takes, and each photograph as `{uploadId, url}` — what `PUT` needs to put the advertisement back as it
stands, since G8 replaces it. A photograph the migration carried over as an address has `uploadId: null`,
and an edit keeps it as `{keep: url}` in `photos` (H4i). A stranger's is 404, approved ones
included: the app role CAN read every approved row, so the query's own `owner_id` is the only layer,
and the test builds that.

`GET /api/v1/admin/properties` is the moderator's queue — the BASE table, oldest first,
withdrawn rows excluded — and `POST /api/v1/admin/properties/:id/decision {status, note?,
runDays?}` decides one. **The queue carries the licence columns** (`adLicenseNumber`,
`adLicenseExpiry`, `licenceLapsed`, `advertiserRole`, `falLicenseNumber`) because this is the
REGA review and they are what a moderator is checking; a queue showing the title and the price
would be asking somebody to approve an advertisement without its licence in front of them.
A DECISION TELLS THE OWNER in the same transaction, in Firebase's own words — «تم نشر إعلانك
العقاري» / «لم يتم نشر إعلانك العقاري» — with the moderator's note, which is the only place an
owner learns why — except that, since 0350, «تم نشر» and «ظاهر الآن» are sent only when the
board shows the advertisement (the table below). `runDays` defaults to **60** here and 90 on the
marketplace, and that is not an inconsistency to tidy: a property advertisement's run is bounded
by its licence.

**A sponsored announcement is the third of a family, and the differences are the point**
(batch 26, 0251). `POST /api/v1/ads` and `PUT /api/v1/ads/:id` have the shape of the listings
and properties pairs — born pending, an edit replaces rather than patches and goes back for
review, the pictures are checked upload ids. Four things it does NOT do:

* **no catalogue pair to satisfy** — an announcement has a `kind` (`offering`/`seeking`) and
  up to three trades, with no rule binding them;
* **no photo floor** — an announcement with no pictures at all is allowed, where a listing
  needs one and a property three. The ceiling is FOUR, not ten;
* **no price is sent.** `price` is `GENERATED ALWAYS AS (parse_loose_price(price_text))
  STORED` (0100), so a client sends «١٢٥٠ ريال قابل للتفاوض» as text and the board reads
  1250.00. The app role holds no grant on `price` and needs none — do not add the field;
* **the trades are written directly**, not through a definer. They carry no upload and no
  secret, and `sponsored_ad_trades_own` (0240) already scopes writes to the parent's
  publisher, so RLS is the whole guard.

The owner column here is `publisher_id`, not `owner_id`.

**Why `ad_photos_set` is a third copy rather than a factored door**, measured because a third
sibling is where copying stops being obviously right: normalised for names, the three bodies
differ by **one literal** — the photo ceiling. That is the condition under which factoring
should win, and it loses anyway, because PL/pgSQL cannot take a table name as a parameter.
Measured: a function declared `(t regclass)` selecting `FROM t` creates without complaint and
fails at CALL time with 42P01. The only route is `EXECUTE format('%I')` — dynamic SQL inside a
`SECURITY DEFINER` function, and the loss of compile-time column checking. Three pinned copies
it is; `0251_ad_photos.test.mjs` holds them identical and permits exactly that one divergence.

**After it is posted: pausing, withdrawing, and the review** (batch 27, 0252–0253).
`PATCH /api/v1/ads/:id/active` takes **one** field — a listing is sold and a property closed,
and `sponsored_ads` has no `deal_status` at all — and there is no licence here to have lapsed. Switching an approved
announcement ON once its run has ended is refused, 422 `ad_run_ended`: `retire_expired_ads` would switch it off again,
and its way back is the renewal below, never an edit, so its code is its own. `DELETE /api/v1/ads/:id` withdraws it: soft, final, and it
detaches the pictures. `GET /api/v1/me/ads` and `/me/ads/:id` are the publisher's own, in
whatever state each is in, each photograph as `{uploadId, url}` (H4f-1): I4 replaces the announcement,
so the edit form needs both, and a photograph the migration carried over as an address has
`uploadId: null`, which an edit keeps as `{keep: url}` in `photos` (H4i). `GET /api/v1/admin/ads` is the queue, oldest first and
withdrawn rows excluded, and `POST /api/v1/admin/ads/:id/decision` decides one.

**Running again: `POST /api/v1/ads/:id/renew`** (I12, 0349, R22-W13-2). `{}` or no body; any field is a 400.
Only an approved announcement whose run has ended goes back for review — with no run held,
switched on, its `posted_at` kept so it does not jump the strip's queue — and the moderators are
told as an edit tells them (0298). Its new thirty days start at the APPROVAL, and approving an
EDIT of an ended announcement keeps it ended: only a renewal restarts a run (the owner, 30 Oct
2026). 200 `{id, status: 'pending'}`; 404 `not_found` for not yours, never there or withdrawn;
409 `conflict` with `reason: 'not_renewable'` for any other state — pending, rejected, still
running, or never expiring — which means the row moved under the page.

**THE PUBLISHER'S NOTICE WAS THE FIRST COPY IN THIS BACKEND WITH NO FIREBASE ORIGINAL** (the
goods and property approvals' not-showing notices, 0350, are the others: below).
`onListingDecided` and `onPropertyDecided` existed and were ported character for character;
there is no `onAdDecided` — Firebase never told a publisher anything. The slots existed
though: `notification_type.sponsoredAdUpdate` and `notification_target.sponsoredAd` have been
in the schema since 0160 and nothing ever filled them. The words are derived from the
product's own copy — `sponsored_ad_form_page.dart` promises «إعلانك يظهر بين العقارات
والمشاريع والمنتجات، بالتناوب مع الإعلانات الأخرى», so the approval says the announcement is where
the form promised (0522: an advert left the top of the home page for the boards, one after every
five listings; the owner, 27 Nov 2026, approved these words):

    approved, on the board   «تم نشر إعلانك المموّل»   / «إعلانك "…" ظاهر الآن بين العقارات والمشاريع والمنتجات»
    approved, run ended      «تم اعتماد إعلانك المموّل» / «… اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد»
    approved, paused         «تم اعتماد إعلانك المموّل» / «… اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر بين العقارات والمشاريع والمنتجات»
    approved, owner hidden   «تم اعتماد إعلانك المموّل» / «… اعتُمد»
    rejected                 «لم يتم نشر إعلانك المموّل» / the note, or «… لم يُقبل. يمكنك تعديله وإعادة إرساله»

«ظاهر الآن» is sent only when `sponsored_ads_live` returns the row after the decision: the
door looks it up there (0349), so the notice and the board cannot disagree about "showing".

This is the wording to change if the owner wants different words.

**The goods and property approvals choose their notice from the board the same way** (0350,
PS-1). An approval also switches back on what the worker's sweep switched off — the listing
whose run had ended, the property retired for its licence once the licence is complete and
current — so the remedy the ended notices print (edit, send for review) brings the advertisement
back. A pause made in the middle of a run stays a pause. Firebase's words stay for the one that
is showing; the rest are new:

    goods, on the board        «تم نشر عرضك في السوق» / «عرضك "…" ظاهر الآن في سوق المواد والمعدات»
    goods, paused              «تم اعتماد عرضك» / «… اعتُمد، وهو متوقف مؤقتاً. أعد تشغيله ليظهر في سوق المواد والمعدات»
    goods, sold or owner hidden «تم اعتماد عرضك» / «… اعتُمد»
    property, on the board     «تم نشر إعلانك العقاري» / «إعلانك "…" ظاهر الآن في قسم العقارات»
    property, licence          «تم اعتماد إعلانك العقاري» / «… اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر»
    property, paused           «تم اعتماد إعلانك العقاري» / «… اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات»
    property, closed or owner hidden «تم اعتماد إعلانك العقاري» / «… اعتُمد»

Two numbers that differ from the siblings on purpose, neither of them chosen here: `runDays`
defaults to **30** (0100), against 90 on the marketplace and 60 on the property board; and
approval uses `coalesce(expires_at, …)` rather than an overwrite, so a moderator cannot
silently extend a run window a publisher was already sold — nor restart one that has ended
(0255 did for a while; 0349 put the coalesce back, with the renewal as the way to run again).

**A project is the fourth write surface and the least like the others** (batch 28, 0254).
`POST /api/v1/requests` and `PATCH /api/v1/requests/:id`, with `GET /api/v1/me/requests` and
`/me/requests/:id` — the latter with each photograph of both galleries as `{uploadId, url}` (H4g-1), since
D4 replaces the galleries, and a photograph the migration carried over as an address has
`uploadId: null`, which an edit keeps as `{keep: url}` in its gallery's list (H4i); and with EVERY field D4
takes — `locationUrl`, `lat`/`lng`, `specs` as stored — because D4 replaces the row wholesale, so a
form built from anything less would save a wipe of what it was not shown (H4g-1b; the test sends
the detail straight back and reads it unchanged). Four differences a reader coming from the three
boards will not expect:

* **AN EDIT DOES NOT SEND IT BACK FOR REVIEW.** `status` is not in the app role's UPDATE grant
  at all, so no handler can move it — the lifecycle is `request_review` (D21) and
  `request_complete` (D6). Contractors have already applied; pulling an open project off the
  board would strand them, and Firebase's `ownerReviewOk` said the same.
* **NOT ONCE HIRED** (E-a; the owner, 19 Nov 2026). A project in progress, completed or
  cancelled answers 409 `{reason: 'edit_hired'}` and nothing is written — not the row, its
  trades or its photos — and nobody is told: the hire was made on the project as it then
  stood. `editRequest` reads the row `FOR UPDATE` before any write, so an edit sent while a
  hire is landing waits for it and is refused by it. A project closed by hand (no hire)
  still saves.
* **No publish trigger.** `requests` carries three triggers and none guards status; a project
  is born `pending` by the column DEFAULT.
* **No edit tells the applicants any more** (0511). Since 0511 nobody edits a project in place:
  `editRequest` refuses `edit_locked` unless a moderator refused or took the project down, and
  then `request_replace` makes a NEW pending project and soft-deletes the old one, ending its
  offers and telling each contractor once with the deletion notice. So `editRequest` no longer
  calls `request_edit_tells_applicants` (H4g-1c, 0299) or `request_resubmit` (0486); both stay in
  SQL with EXECUTE revoked from the app-facing roles.
* **Two galleries.** `siteUploadIds` is what the place looks like now, `inspirationUploadIds`
  what the customer wants — six EACH, ordinals restarting per kind, and they are one save.
  A picture may not appear in both, which `uniqueItems` cannot catch because it guards each
  list separately. A photograph refusal (`duplicate_photo`, `too_many_photos`) names the gallery
  at fault in `field`, the way the body named it: the reference gallery for a picture in both
  (the site's came first), so the app's form turns that gallery red.
* **A duplicate check nothing else has.** Same customer, same trade set, `similarity > 0.85`
  over the details, within 24 hours → 409 `duplicate_request`, `field: 'details'`. Approval fans out to EVERY
  contractor's inbox (0392; the 25 best fits first, in the words «يناسب تخصصك»), so a double-tap
  is refused rather than discouraged. Three
  narrowings, each tested: 24 hours not for ever, trade sets must match exactly, and withdrawn
  projects never block a repost.

`request_photos_set` is deliberately NOT in the photograph-door family pin. The other three
are one body; this one keys on `(request_id, kind, ordinal)`, takes two arrays and writes a
discriminator, and a pin over four bodies where one has a different key would either fail
constantly or be loosened until it proved nothing. A test asserts that justification from the
catalogue, so it stays true.

**Finishing and withdrawing a project** (batch 29, 0256). `POST /api/v1/requests/:id/complete`
is «تم إنجاز المشروع», and `DELETE /api/v1/requests/:id` withdraws it — soft, because
applications, negotiation rounds and an engagement hang off the row.

`request_complete` has existed since 0040 and nothing had ever called it, which hid two things
until this batch gave it a route. **It answered 42501 for "not yours" and 23503 for "no such
project"** — two codes, so a caller could walk uuids and learn which ones are real projects.
Both are 404 now, as in every other door in this family. And **every refusal carries a
`CONSTRAINT` name** rather than a message, because the API maps no PostgreSQL error codes at
all, so an unhandled raise is a 500 and matching English would be a denylist over spellings:

    request_is_yours          no such project, or not the caller's — ONE answer, 404
    request_in_progress       only a project in progress finishes
    request_close_by_both     the contractor can still answer: the close request is the door (0491), 409 close_by_both

Since 0491 (A-a, the owner, 19 Nov 2026) the customer finishes alone only once the contractor has
left or is suspended: while the contractor can answer, the project closes when both agree (0481's
close request, in the hire's chat). The payment plan's two refusals, `request_plan_unpaid` and
`request_plan_unaccepted` (409 `plan_unpaid` / `plan_unaccepted`), went with the plan (0544; the
owner, 27 Nov 2026: «the payemnt plan remove it»): a kept plan row holds up nothing. The route's
switch is exhaustive, so a refusal the door adds later is a type error, not a wrong reason.

**Both tell the people they concern, from their own doors** (H4h-2, 0300). Firebase's phone
wrote `requestWithdrawn` to every applicant before its delete and `projectCompleted` to the hire
after a completion; the API's cannot write another account's inbox, and 0256's doors tell nobody.
Neither body was edited — `request_withdraw` is pinned body to body with its three siblings, and
`request_complete` against 0256 — so core calls two more doors in the same transaction:
`request_withdraw_tells_applicants` BEFORE the withdrawal (it tells the pending quotes and the
hire of a LIVE project of the caller's, so a second DELETE is refused there and is still a 404 that
tells nobody twice), and `request_complete_tells_contractor` AFTER the completion (the live hire,
once per contractor per project, for ever). The completion's teller is called outside the
closed-set switch on purpose: its refusals are unreachable there, and one that fired would roll
the completion back with it rather than finish a job nobody was told about.

**Closing and reopening a project** (`POST /api/v1/requests/:id/status`, D5; 0264, 0301) moves an
open project to closed or back, and nothing else — `inProgress` is the decision's, `completed` D6's,
`pending`/`rejected` the moderator's (409 `not_toggleable` otherwise). The door tells the applicants
with a stake on every flip, and **the flips have a budget**: four an hour and twelve a day per
project, charged only for a flip that happens and before anything is written, refused as 429
`toggle_limit`. The bound is on the flips rather than on the notices because coalescing the
notices of a STATE FLIP is lossy — close, then reopen inside a window, and the applicant's latest
notice would say «closed» about an open project. Closing by mistake and reopening always fits.

**An edit keeps the photographs the migration carried over** (H4i, 0302). The ETL mints no upload
for a migrated photograph — every loader writes the address with `upload_id` NULL — and each photo
door rewrote a gallery from uploads alone, so from the write flip on every pre-cutover listing,
advertisement, announcement and project refused its first API edit until the seller re-picked every
photograph. So a draft may name a gallery as ONE ORDERED LIST instead of its uploads — `photos` on
the three boards, `sitePhotos` and `inspirationPhotos` on a project — whose entries are
`{uploadId}` or `{keep: url}`, and each gallery is named exactly one way (both, or neither, is a
400). The order is the point: ordinal 1 is the cover every card shows. Core sends a list that keeps
something to a `*_photos_put` door and every other list to the unchanged `*_photos_set` door, and
a keep is accepted only for an address THIS row holds with no upload behind it:

    photo_gone         409 conflict — not this row's address-only photograph: another row's, or one an edit elsewhere dropped
    photo_has_upload   409 conflict — an uploaded photograph's address sent as a keep; it travels as its upload
    duplicate_photo    422 — one photograph twice, an id in capitals included, which `uniqueItems` cannot see

The first two read «close the form and open it again» in the app's table. A create holds nothing to
keep, so a keep there is `photo_gone`. Floors and ceilings count kept and new together. The repeat
is refused in core, before either door, because the three boards' `_set` doors would store it
twice: before H4i a capitalised repeat through `uploadIds` saved one photograph twice, and now both
fields answer it alike. The read side's `{uploadId, url}` entries are refused as a write on
purpose — an echoed entry does not say which of its halves it means.

**A quote carries its milestones** (H5-1a, 0303). A contractor may bid in milestones — «كم، ومتى،
وعلى ماذا», the plan's `proposedStages`, at most twelve — and `proposed_stages` (0040) had no writer
a route could reach: D13 took no milestones and no reader returned them. So
`PUT /api/v1/requests/:id/applications/me` now takes `proposedStages` in order, each
`{stageKey, title, amount?, durationDays?, note?}` under the table's own limits, and
`quote_stages_set` replaces the list whole in the same save. A re-file that sends none is a
lump-sum bid, as every omitted term lands on its default. A list the door refuses — one key twice
is 422 `duplicate_stage` — rolls the quote back with it: a first filing leaves no quote, a re-file
the old terms. Every quote reader (D11, D12, D18, D19) answers `proposedStages`, and the policy on
`proposed_stages` admits exactly the audience that can see the quote.

**An offer says how it is priced, when the work runs and what it guarantees** (0501; the owner, 20-21 Nov
2026: the offer sheet). D13 also takes `priceMode` (`total`, a typed price its lines explain, or `parts`, the
sum of its lines), `priceLines` (`[{label, amount}]`, at most twenty, through `quote_price_lines_set`, the
table's only writer), `startsOn` and `endsOn` (calendar days, both or neither; `durationDays` follows them),
`warranty` (one line, at most 120 characters) and each milestone's `endsOn`. **Each, left out, keeps what is
stored**, so the old shape, which the site still files, never wipes them; a milestone sent without `endsOn`
keeps its date by key. The terms are checked together at the end of the save by `quote_terms_check`, each rule
under its own name: 422 `line_unnamed`, `line_amount`, `too_many_lines`, `lines_required`, `lines_mismatch`,
`total_required`, `period_incomplete`, `period_backwards`, `period_too_long`, `start_in_past` (only for dates the
save set or moved), `start_too_far`, `warranty_too_long`, `stages_undated`, `period_required`, `stage_unpriced`,
`stage_outside_period`, `stage_same_end`, and 409 `stages_mismatch`. While a price round waits for an answer the
talk holds the price, the lines' amounts and the milestones' amounts: an edit that moves one is 409
`round_open`. Every reader answers `priceMode`, `startsOn`, `endsOn`, `priceLines` (an older quote's `cost_*`
read as lines), `filedPrice` (the price as the contractor last sent it; a round moves `price`, never this) and
`warranty`. A round's re-split (D15) keeps the milestones' dates and meets the same milestone rules.

**A round carries its new amounts, by key, and the page's view of the talk** (0512, offrw B1; the owner, 23 Nov 2026: a price talk's
milestones and parts follow the price). D15's body gains `stageAmounts` `[{stageKey, amount}]` (at most twelve), `lineAmounts`
`[{ordinal, amount}]` (at most twenty; the line's 1-based place) and `seenRounds` (the rounds the sending page had read). The round
door locks the project and then the quote, writes only each amount, by key, and answers 409 `stages_changed` / `lines_changed` when
the offer's milestones or lines are not the ones the amounts were written for, and 409 `talk_moved` when `seenRounds` is not the
talk's; a parts price whose lines do not add up to the price the round sets is 422 `lines_mismatch`. The old body (`proposedStages`
whole) is still taken and reduced to its amounts. A decline carries no number: its price, `durationDays` and lists are ignored, and
no round writes days (`durationDays` is accepted and ignored). A counter is refused at the twentieth round (`rounds_full`): the
twentieth is only an answer. The customer's counter and acceptance are 409 `contractor_away` while the contractor is suspended. A
closed quote answers its CONTRACTOR by its state: 409 `quote_refused`, `quote_withdrawn`, `not_picked` or `already_approved` (those are
the contractor's sentences: the customer is answered `not_pending` as before). A parts price's lines are held to the price a round sets
only when the round sent `lineAmounts` (today's app sends none). The first send's
message is at most 500 code points (it was 1000; **a window until the app counts code points too**: today's field counts graphemes, so a
vowelled or emoji-rich message of 500 graphemes or fewer and more than 500 code points is a 400 `validation_failed`, and the app's
counter moves to code points with the offer sheet), and the first send takes the project's row before it inserts (`quote_send_lock`),
so two sends on one project queue instead of deadlocking. Every notification row carries `applicationId` (the offer a notice about an
offer is about, else null).

**An offer's contractor edits it in three small doors, none a round** (0513, offrw B4a; the owner, 23 Nov 2026: the offer is sent once and its edit
is in the offer card only). All three are the CONTRACTOR'S OWN offer on the project (`/applications/me/…`: a customer or a stranger has none, 404),
ask Nafath first, lock the project and then the quote, check what they write inside the one transaction, write a step in the offer's log and tell
the customer. `POST …/applications/me/price` («حدد السعر») takes `price`, `priceMode`, `priceLines`, `startsOn`, `endsOn`, `proposedStages` and sets
EVERYTHING the offer was sent without (the price; the dates) in one call, once: 409 `already_priced` for a value that exists, 422 `set_price_required` /
`period_incomplete` for what is missing, the 0501 date and sum rules only of what the call set, 409 `round_open` while a counter waits. WHERE THE PRICE
STANDS the money split stands: `proposedStages` must be the offer's own milestones (same keys, each its current amount, name and note) with only
`endsOn` new, else 409 `stages_changed` (field `proposedStages`), and it is written back as the stored list with the dates (the step says `stages`). THE LIST'S
CONTRACT: every milestone must carry its CURRENT `amount` (an `amount` left out is read as 0, which differs, so it is `stages_changed`); `title` is compared
trimmed, and `note` only when it is sent (a milestone sent with no `note` keeps its stored one). The offer's own `GET …/applications/me` already says all of it.
`PATCH …/applications/me/details` («تحديث التفاصيل») takes `message` (10 to 500 code points, checked only when sent), `warranty`, `stageTitles`,
`lineLabels`: never an amount, a date or a price (the body is closed); 409 `nothing_changed` / `details_full`, 422 `message_short` / `message_long` /
`stage_unnamed` / `line_unnamed`, 429 `details_limit` (four an hour); a save merges into the latest visible step under fifteen minutes old with no round
after it and no visit between it and now, and a field changed and changed back drops out; a step left empty is VOID (kept, hidden from both parties,
counted toward the twenty) and every message written is kept for a moderator, sixty an offer (61st: `details_full`). `POST …/applications/me/amounts` is the one amounts-only re-split of an AGREED
offer whose milestones or parts do not add up to the agreed price (`stageAmounts`, `lineAmounts`, as D15's): 409 `already_resplit` / `not_agreed` /
`nothing_to_resplit`. Each answers `200 { id, changes }`. Every reader of an offer (D11 and its `approved`, D12, D18, D19) now carries `changes`, the
log's steps in order, no ids, no names, the two dates as `YYYY-MM-DD`; a line read from an old quote's `cost_*` columns carries `legacy: true`; the
owner's project reads (D9, D10) carry `pendingOffersCount`, the offers still waiting for a decision (counted, not kept: a counter on the project's row
deadlocks the round door against a withdrawal, docs/LESSONS.md). `GET /api/v1/admin/applications/:appId` is an elevated moderator's read of one offer's
path with what each detail step was before, its void steps, and `messages`, every message its contractor wrote (403 `not_elevated` for anybody else, a
party included). The owner's `pendingOffersCount` is of OPEN projects only (a closed project reads 0): the ROUTES (D9, D10) pass only the open, visible
projects to core's `pendingOffersOf`, whose statement is a plain lookup of the page's own ids (a `JOIN requests` for the status makes the app role's plan scan
the whole open board: 29-33 ms and 47-62k buffers a page against 7 ms and 483, the re-check's R-1).

**An offer's schedule is talked over by both sides, in one door** (0514, offrw B4b; the owner, 23 Nov 2026: «customer and contractor both can suggest a starting and
ending time and the other side should approve it»). `POST /api/v1/requests/:id/applications/:appId/schedule` is the PARTIES' door (the customer's and the
contractor's, as D15 is the price talk's; a stranger or a rival is 404). It asks Nafath first (403 `forbidden`, reason `nafath_required`, also for an offer that does not exist),
locks the project and then the quote, and takes `{ kind: 'proposed' | 'accepted' | 'refused', startsOn?, endsOn?, stageDates?, note?, seenRounds? }`. A proposal
names a start AND an end and a message (422 `period_incomplete`, `schedule_note_required`, `note_too_long`; an end before the start is `period_backwards` and an end before today in Riyadh is `end_in_past`, both with field `endsOn`); a CONTRACTOR's also dates every milestone of the
offer (`stageDates`: 422 `stages_undated`, 409 `stages_changed` for another key set), and is checked by the SAME rules as the offer itself (the door applies the
proposal, calls `quote_terms_check` for the dates, and unwinds); a CUSTOMER's carries none and meets only the period's rules and 422 `period_too_short`. The other
side answers `accepted` (applies the proposal in one transaction: the offer's dates, every milestone's date and days; a start that has PASSED is moved forward by
the delay, the length kept, `shiftDays` on the row; only the date rules are asked, never the sums; the contractor's `stageDates` at an accept are relative to the PROPOSAL's dates and the door adds the delay itself, so a client that sends an already-shifted list is refused `stage_outside_period`), `refused` (moves nothing, so it is not asked for the offer's terms: an offer that lost its price while a proposal waited can still be refused), or proposes back. Final once accepted (409
`schedule_agreed`); ten rows, the tenth an answer (`schedule_rounds_full`); a side waits for the other's answer (`schedule_not_your_turn`); an answer needs a
waiting proposal of the OTHER side (`schedule_nothing_waiting`); proposals only are metered, four an hour per side and offer (429 `schedule_limit`); the offer has no
price or no dates (`schedule_needs_terms`) or is over (`schedule_ended`); the page read another talk (`schedule_moved`). `200 { id, schedule }`. Every reader of an offer
(D11 and its `approved`, D12, D18, D19, the moderator's read) carries `schedule`, the rows in order with no ids and no names, every date `YYYY-MM-DD`. A closing of a
waiting proposal (a refusal, a withdrawal, a hire elsewhere, the project taken down) is DERIVED: no row, no notice, the door answers by the offer's state. The customer
is named to a contractor by his FIRST name in the notices of this door (`notice_first_name`, «أم خالد» is one first name).

**The hire lays the offer's milestones on its dates, and lists them in the chat** (0503; the owner, 20 Nov 2026:
«these milstoones should be added to the chat», and for an offer accepted after its start, «keep it but add a hint
beside it shifted to this date because the offer is accepted at this time»). D16's hire seeds a dated offer's
milestones in end-date order, each from the day after the one before it ends (the first from the offer's start) to
its own end; an old-shape offer keeps 0481's rule. Accepted after its start, the period and every milestone move
forward by the delay. It writes ONE message into the chat it opens, sent by the customer, and the winner's notice
says «، وأُضيفت مراحل عرضك إلى المحادثة» and, when dates moved, «، ونُقلت مواعيده لأن العرض قُبل في <day>». The
readers: every message (J3, J4, the stream) carries `offerMilestones`, null but on that card: `{hiredOn,
milestones: [{id, title, amount, startsOn, endsOn, offeredEndsOn, state}]}`, live and earliest first; the
milestones page carries `hiredOn` and each milestone's `offeredEndsOn` (the end the offer had, while its dates are
the moved ones); a project chat's `about` carries `agreedPeriod` (`{startsOn, endsOn, shiftDays, hiredOn}`, null
when the offer had no period). The card's `text` is one sentence naming the first milestone, for a build without
the card.

**A quote tells its customer** (H5-1b-1, 0307). Firebase's phone wrote `applicationFiled` into the
customer's inbox after a NEW quote — never a re-file — and `offerWithdrawn` after every withdrawal;
through D13 and D14 neither had anywhere to live. A new quote is core's own INSERT, so core calls
`quote_filed_tells_customer` right after it, inside the save's savepoint — a save the milestones
refuse tells nobody: «عرض جديد على طلبك», with the price rounded and grouped as the phone printed it
(«… قدّم عرضًا بـ 42,000 ريال على طلبك»), once per quote for ever — the quote keeps the answer
(`customer_told_at`, 0308), written by that door alone, because asking the inbox asked about a notice
TYPE that the plan's doors and the ETL also write. A quote withdrawn and filed again is not new, as on
the phone. A withdrawal is a door already, so
`application_withdraw` writes «تم سحب أحد العروض» itself, every time, and **the withdrawals have a
budget**: four an hour and twelve a day per quote, charged only for a withdrawal that happens, refused
as 429 `withdraw_limit`. That is the flip budget's reasoning (D5, 0301): every withdrawal is told, so
the cycle of withdraw and re-file is what is bounded. None from the ETL; a customer who blocked the
contractor still gets the inbox row, and the worker drops the push, as for every door's notice.

**THE WRITE DEFENCE IS THE TRIGGER, not a grant** (rev, H5-1a). 0303's header says the app role's
column grants lock `application_id`, so it could not insert a milestone; that is false — the app role
holds INSERT on every column, and the contractor can insert one directly. `proposed_stages_party` is an
ALL policy that admits the CUSTOMER too, so the one thing keeping a customer out of a contractor's
milestones is `trg_proposed_stages_offer` (0040), pinned in `as-the-app-role.test.mjs`. Do not weaken
it on the strength of a lock that does not exist. The header stays as it was applied (its sha is
recorded); this paragraph is the correction.

**The board and a project's page answer as whoever asks** (H5-0a). `GET /api/v1/requests` (D1)
and `GET /api/v1/requests/:slugOrId` (D2) take an OPTIONAL sign-in — the guard is
`guards().viewer` — and read inside `withActor` when there is one. The description was the first
reason: 0305 gave it only to contractors and the project's own customer. It is public since 0316,
the owner's answer of 29 September 2026, for every caller alike. What still turns on the caller:
D1 leaves out the projects of customers the caller blocked, and D2 answers a party's project off the
board. No credentials, and a browser's cookie sent from another site, read as a guest; a token that
does not verify is 401 with the verifier's code, never a guest answer; the website's sign-in mark
(`mk_in`) without its token is 401 `unauthenticated` (`signedInOrGuest`), so the site refreshes and
asks again rather than drawing a guest's page for somebody signed in; an ended sign-in is 401
`session_revoked`. Both routes answer `Cache-Control: private, no-cache` and
`Vary: Authorization, Cookie`, because the same URL can answer two callers differently.

**The board filters the app used to do on the phone** (H5-0b-1). `GET /api/v1/requests?trades=3&trades=17`
is «تناسب خدماتي»: any of up to twenty trades, OR a project that named no services at all, since
the uncategorised back catalogue matches every contractor — but not a loaded project whose every
label was unknown, which the loader marks `services_unmapped` (0310) and which its customer's edit
unmarks. `trade` stays exact, and the two together are a 400. And the board leaves out the projects of any customer the signed-in caller
BLOCKED: the Firebase board did that on the phone by the customer's number, and the API sends no
customer, so it is done here. One direction only — hiding the projects of a customer who blocked
the caller would let a contractor learn it by comparing their board with a visitor's. The trades
clause cost the whole requests table, history included — 42,132 buffers at 20,000 open projects,
82,711 with 20,000 closed ones beside them (rev, H5-0b-1) — because `request_trades`' policy
re-enters the projects' and called `account_is_live` per row. 0309 stores the flag instead
(`requests.owner_visible`): rev, as built, 83,707 → 2,919 buffers on the same fixture with identical
pages. `core/src/requests.ts` keeps the measurements.

**A project off the open board is everyone's page now** (0317; the owner's closed tab, 29 September
2026). Until then a project that closed, was hired or finished was a 404 to everybody but its parties
— its customer and every contractor who quoted, whom D2 served through a second read,
`resolvePartyRequest` / `partyRequestById` (H5-1b-2). The closed tab («المغلقة», D1 with
`status=closed`) lists every closed, hired and finished project to everyone, so D2 reads one view,
`request_shown` — every project a visitor may open — and the party read, with nothing left to answer,
is gone. What it withheld still is: `pending` and `rejected` are never shown (the customer's own are
D10's), nor is a withdrawn project, nor the project of a customer whose account is deleted or
suspended, to anyone, its customer included: both views leave out a project that is not
`owner_visible` (0340), so it holds whoever D1, D2 and D8 read as, though as the caller row
security's own arm admits a customer's project and its moderator's arm every project to an elevated
moderator. The flag stays false until the worker's suspension_end_sweep ends a suspension and the
account's trigger restores it. The page carries the project's `status`. Core's
`resolveRequest` / `requestById` read the same view, so the website's public page shows a closed
project as the app does.

**A moderator's second factor (A7) needs `TOTP_KEK`**: 32 bytes of base64, kept with
the other secrets. Unset, `POST /api/v1/auth/elevate` alone answers 503
`not_configured`. Moderators enrol from a machine holding the owner URL and that key,
never from the app: `node backend/api/src/enrol-moderator.ts +9665XXXXXXXX` prints
the secret and its `otpauth://` URI once (`--replace` issues a new one and ends any
elevation the old one made). Firebase's moderator secrets are not migrated; each
moderator enrols again. Changing `TOTP_KEK` means every moderator enrols again, since
the sealed secrets open only under the key that sealed them.
When a moderator says elevation fails, search the API's log for `A7:` — a key that
opens no secret, and clocks that disagree, are reported there and nowhere else until
alerting exists. (`mokawlon-47`, batch 13.)

**The database tests run one file at a time** (`npm run test:db`, `--test-concurrency=1`,
pinned in `db-gate.test.ts`): they share one database, and files that count or page the
directory race files that commit contractors. Run one file by hand with
`node --test test/x.db.test.ts`; naming several files by hand runs them in parallel again
unless you add `--test-concurrency=1`. (14, `mokawlon-a0`.) Measured: 14 s on a quiet
machine, about three minutes under a heavy load from other work.

**The background worker** (`src/worker.ts`) runs the sweeps nothing else runs, every
`WORKER_EVERY_SECONDS` (default 300): expired property licences leave the board and their
owners are told, expired ads and listings leave the board, suspensions whose date passed
end (with their notice), sign-ins past ninety days are marked expired, and an upload nobody
finished within the hour is removed — its objects first, BOTH addresses of a public image
(0233), then its row (0231), and nothing at all when no store is configured. It must run as
the worker login — `DATABASE_URL=<worker url> node backend/api/src/worker.ts` — and refuses
any other, and a session with `standard_conforming_strings` off, as the API does (N1). Every
value it splices into a statement goes through `literal()`, which means the value under either
setting: a role's setting changed after the boot reaches a pooled session without a restart.
Until it runs, the boards still hide expired adverts (the views check the date),
but grow slower, and suspensions do not end on their own.

**It also delivers the pushes** (18b): each round claims `notification.created` events by
kind and asks the database for the words and the live devices (`push_job`, 0228/0229),
which applies the block and the live-recipient rule itself — the worker holds no privilege
on an inbox or a device. The sixty-a-day ceiling is taken by the worker, after the cap and
once per event, so it is spent only on a push that goes out (0229). `PUSH_SENDER=log` prints what it would send, and is
refused in production; with no sender the queue is LEFT ALONE rather than marked sent.

**FCM v1 is `src/fcm-sender.ts`** (10 Nov). `PUSH_SENDER=fcm` and `FCM_SERVICE_ACCOUNT_FILE=<path of the
service account JSON>` — a FILE, never the repository and never an environment value; the boot ends with an
error about the file (never its contents) when it cannot be used, so a worker never starts looking healthy and
delivering nothing. It mints an OAuth2 token with `node:crypto` (JWT bearer, cached, renewed five minutes early,
one mint at a time) and sends one request per device, ten at a time. `FCM_URL` and `FCM_TOKEN_URL` point it at a
stand-in and are refused in production. A device is retired only when FCM says its token is gone (UNREGISTERED,
SENDER_ID_MISMATCH, or an INVALID_ARGUMENT that names the registration token); any other refusal, including a
payload fault, leaves the devices alone and the event is tried again. The message carries a `notification` block
(so a closed app's tray entry is drawn by the OS), the channel `mokawlon_default` the app creates, high priority,
a day to live, and `targetType`/`targetId` for the tap. NOT verified against Google: tests run against a stand-in
on 127.0.0.1 with a key generated in the test; the first real send needs the owner's service account.

**The pushes have their own clock** (`startPushLoop`): every `PUSH_EVERY_SECONDS` (default 5, 1 to 300) it claims
`PUSH_LANES` (default 4, 1 to 16) disjoint batches side by side and claims again at once while they come back
full, so a project told to every contractor goes out in minutes, not over the sweep's five-minute rounds at twenty
events each. One `pushedTo` serves a whole tick, so the cap below holds across its passes. Two rules worth
knowing: an event older than 24 hours is dropped unsent (the notification stays in the
inbox), and one recipient gets at most 3 pushes a tick, so 450 lapsed licences are not 450
buzzes.
