# `@mokawlon/db`

The Postgres schema: a superuser bootstrap, forward-only SQL migrations, and
the tests that pin them against the Firebase code they are ported from.

## Performance is a design constraint, decided before the query is written

This schema is being built to be fast at a size the product has not reached
yet. Firestore made that impossible to plan for — you paid per document and
tuned by *reading less* — and Postgres makes it a matter of getting the index
right once. The rules below are not advice; they are what a migration is
reviewed against, and `test/schema-audit.test.mjs` enforces the checkable ones
on every run.

## Check the artefact, not the description of it

Five reviewer sessions went through every migration here against databases
rebuilt from empty. Almost none of what they found was wrong SQL. What was
wrong, every time, was a description of something written by someone who had
not opened the thing being described:

- a comment claiming EXECUTE was revoked, where no REVOKE existed
- an exemption list whose stated reason covered one of the two tables on it
- a test whose name promised a guarantee its assertion did not check
- a commit message reporting a fix whose edit had silently not applied
- a reviewer certifying a document they had inferred from its commit history

The last two are this file. They are the same mistake as the first three, made
by the people correcting them, which is the strongest evidence available that
it is not carelessness. A description is simply easier to reach than the thing
— the comment is right there, the commit message is already written, the diff
already scrolled past — and reaching for it feels like checking.

So: open the file. Run the query. Read the plan as a tree. Assert the edit
applied. When a sentence here claims the database refuses something, there
should be a test that makes the database refuse it, and when there is not, the
sentence is a wish. That is the one rule from this package worth carrying into
`backend/etl` and the API, where nothing refuses you at compile time.

By its own standard that paragraph is a description, so here is the mechanism
that enforces it. When a claim names a file and a string, pin it:

```js
assert.match(read('firestore.rules'), /allow get: if true;/);
assert.match(read('backend/db/migrations/0190_rls.sql'),
             /strictly stronger than the rule it ports/);
```

The claim now fails when its source stops saying what it reported. The suite is
full of these — most heavily against `firestore.rules` and `backend/functions/index.js`,
the two files this schema is a port of, and a good number against this package's
own migrations, which is prose holding itself to account. It is the only
construct here that makes a *comment* falsifiable, and it does for prose what
the drift tests do for the Dart enums.

An earlier version of this paragraph gave exact counts. They were wrong, and
more to the point they were unpinnable: a count names no file and no string, so
nothing here can fail when the suite grows, and it grows most days. Worse, no
count of this kind is even obtainable — under half the `read()` calls in the
suite take a literal path, and the rest are variables or built paths that no
search can attribute. The numbers were doing rhetorical work, making the
mechanism sound established, which is the exact thing this section warns about
paying for in claims nobody will re-check (`mokawlon-40`, who counted them).

`assert.match` is the right primitive specifically because it fails on a miss.
`replace`, `filter`, `find` and `grep` all return something plausible when they
match nothing, which is the silent-success class behind the unapplied edit and
both extractor bugs above. It will not cover every sentence and should not try —
but a comment asserting a grant, an exemption stating a reason, or a header
claiming a control all name a file and a string, and that is exactly what can be
pinned. "Open the file" is advice; this is the thing that does it when nobody is
looking. (`mokawlon-40`.)

**1. No index without a query, no query without an index.**
Every filter, sort and pagination shape the product actually issues has an
index that serves it end to end. An index nobody queries is write amplification
on every INSERT; a board query with no index is a sequential scan that gets
slower every month. Name the query in a comment above the index.

**2. Composite index column order is equality, then range, then sort.**
`(offer_group, city_id, posted_at DESC)` serves "for sale, in Riyadh, newest
first" and also "for sale, newest first" — a prefix is a usable index. The
reverse order serves neither. Get this wrong and Postgres reads the whole index.

**3. Partial indexes for every board.**
`WHERE status = 'approved'` on the index, not just in the query. A marketplace
accumulates rejected and expired rows forever and shows neither, so the index
that serves the board should hold only what the board can return. It stays
small, stays in cache, and does not grow with the graveyard.

**4. Keyset pagination, never OFFSET.**
`WHERE (sort_key, id) < ($1, $2) ORDER BY sort_key DESC, id DESC LIMIT n`.
OFFSET reads and discards every row it skips, so page 50 costs fifty times page
1. The `id` tiebreak is not optional: without it, two rows sharing a timestamp
make a page boundary that skips or repeats. **Every sort index therefore ends
in `id`.**

**5. Counters are maintained, never counted.**
`COUNT(*)` on a hot path is a scan. `applications_count` is a column a trigger
moves inside the same transaction as the row it counts, so it cannot drift and
cannot be slow. This is the one habit worth carrying over from the Firestore
design intact — `AGENTS.md` calls it "store the answer, don't compute it".

**6. Generated STORED columns instead of expressions in WHERE.**
`name_folded` and `search` are computed on write. An expression in a predicate
is computed per row per query and cannot use an ordinary index; a stored column
is computed once and indexed.

**7. The right index type for the question.**
B-tree for equality, ranges and sorts. **GIN** for `tsvector` full text, for
`pg_trgm` substring and fuzzy matching on Arabic names, and for `jsonb`/array
containment. **GiST** for geography — a map viewport is a bounding-box
containment query, not four comparisons. A trigram index is what makes
"contractor called ضحى" a query instead of `String.contains` over the page you
already fetched.

**8. Index the referencing side of every foreign key.**
Postgres indexes the referenced side automatically and the child never. Without
one, `DELETE FROM accounts` scans every child table in full — and account
deletion cascades through a dozen. The audit fails on a missing one.

**9. Measure before believing.**
`EXPLAIN (ANALYZE, BUFFERS)` on every board query before it ships, against data
of a realistic size — a plan chosen over ten rows tells you nothing.
`log_min_duration_statement = 200` and `pg_stat_statements` are on in every
environment, so a query that got slow says so rather than waiting to be noticed.

**10. Bound everything.**
Every list query has a `LIMIT`. Every text column has a length. An unbounded
query is a cost bug even when the table is small today, because tables grow and
the query does not get re-reviewed.


Nothing in here touches production. Running the ETL against real data is gated
behind Phase 0 of the migration plan — backups with a *timed* restore, CI,
credential rotation — because this repo has already had one migration produce
two data-loss defects that the emulator did not catch.

## Getting a database

```bash
cd backend/db
npm install
CONTAINER=<yours> PORT=<free> ./sql/dev-up.sh                     # container -> bootstrap -> migrate -> seed
DATABASE_URL=postgres://mokawlon_owner:dev@localhost:<that port>/mokawlon npm test
```

`dev-up.sh` is destructive on purpose: it drops the container and rebuilds, so
what you test against is what the migrations produce and never a schema that
accumulated by hand — **but only a container it created itself.** Hand it any
other name and it refuses, changes nothing, and tells you how to proceed. That
guard exists because the previous behaviour force-removed whatever name it was
given and swallowed the error, so a mistyped PORT failed harmlessly while a
mistyped NAME silently destroyed somebody else's database. A container made
before the guard carries no mark of ownership, so its first reset refuses too:
remove it once by hand and rebuild.

## The three roles, and why the split is the security model

| role | what it is | what it may do |
|---|---|---|
| `mokawlon_owner` | owns every object; runs migrations; the ETL | everything |
| `mokawlon_app` | the API | DML only, no DDL, minus every column lock below |
| `mokawlon_worker` | the outbox worker and the cron jobs | EXECUTE on its named definers; no table read (since 0332) and no write grant of its own |
| `mokawlon_ro` | analytics | SELECT, minus every personal-data column |

`mokawlon_app` owns nothing, and that is the point: a table's owner bypasses
its own row-level policies, so an app role that could create a table could
create one nothing constrains. A temporary table is a table, and until 0411 the three logins could create one: `TEMPORARY` on the
database is PUBLIC's by default, and a definer that names no `pg_temp` in its search path looks in the session's temporary schema
*before* `public`, so an application session with raw SQL could create a `moderators` of its own and be believed by
`app_is_moderator()`. They hold nothing now: the owner alone creates temporary tables, and no function creates one since
0544 dropped `plan_save_structure`, the one that did (a definer the owner owned). Pinning `pg_temp` last in every definer
is the second layer, not taken.

**Row-level security landed in `0190_rls`**: 74 tables, 83 policies. It
constrains `mokawlon_app`, `mokawlon_worker` and `mokawlon_ro` — every login the
API, the worker and analytics connect as — so a handler that forgets a `WHERE`
cannot read another account's rows.

It does **not** constrain `mokawlon_owner`, and `FORCE ROW LEVEL SECURITY` is
deliberately off. The owner is the ETL and every `SECURITY DEFINER` function,
each of which authorises its own caller — enforced by a standing audit rather
than by intention. Forcing it would filter those functions too, replacing a
checked mechanism with an unchecked one.

The ETL is the owner **and has to say so**: `app_is_etl()` is
`session_user = 'mokawlon_owner' AND app_role() = 'etl'`. Neither half alone —
`app.role` is a parameter any role may set, and ownership is inherited by every
psql session. `session_user`, not `current_user`, because inside a
`SECURITY DEFINER` function `current_user` is the definer, which makes any
predicate written that way true for every caller.

The app role defaults to `app.role = 'anon'`, so a connection that forgets to
set a request context is treated as a stranger rather than as a trusted caller.

**Analytics reads no conversation, message, notification, ideabook or device (0332, and the
owner's decision of 16 October 2026).** Every policy on `conversations`, `messages`,
`notifications`, `ideabooks`, `ideabook_items` and `push_tokens` keys on `app_account_id()`, which
never believes analytics, so each of its queries answered zero; 0332 revoked those reads, and such
a query is refused now. Asked whether analytics should read them instead, through a policy or as
totals only, the owner chose neither. A policy would show, for every account:
- who talks to whom and about which request, when each conversation's last message was sent and
  by whom, its unread counts, when each side last read it, and when it began;
- who sent each message and when, and when it was deleted, though not what it said;
- each account's notifications: their type, what each points at, who caused it, whether the
  system did, whether it was read, and when;
- what each account saved to its ideabooks (which photos, contractors and portfolio items), and
  when;
- which accounts have a registered device, on which platform, since when, and when it stopped
  working and why.

Granting any of it is a disclosure, and goes back to the owner first.

**`request_board` no longer answers by caller (0316).** 0305 gave a project's
description, its search words and its free-text answers only to a contractor and the
project's own customer (the owner's answer AM), through
`request_details_visible(customer_id)`. On 29 September 2026 the owner reversed it:
the description is public, reaches search engines, and is published as typed. 0316
gives the three columns to every reader and drops both functions. What stays true of
any view column that asks `app_account_id()`: a test that reads it as the owner with
no account set reads a stranger's answer, not the data.

**`request_shown` is what a visitor may open (0317).** The owner's closed tab (29 September
2026) lists every published project that is no longer open — closed by its customer, under way,
finished — beside the open board, in the app and on the website. `request_board` stays the open
board, and the sitemap's source. `request_shown` holds open, closed, `inProgress` and `completed`
projects, never pending, rejected or deleted ones, with the board's columns and the project's
status; it serves the closed tab, D2, D8, the notification resolver and the website's saved list, and
runs as its caller. Both views leave out a deleted or suspended customer's project themselves
(`AND r.owner_visible`, 0340): read as nobody the row policy's `owner_visible` arm already did, but
read as the caller its own and moderator arms admit one, and D1, D2 and D8 read as the caller. Unlike
the directory (0338), whose own page wants a hidden profile, no reader of these views wants a hidden
project.
`requests_published_when_shown` extends the `published_at` promise to `closed`, so neither tab's
keyset can meet a NULL; the closed tab's two indexes are partial on the three closed states.

**What a gate on a view did not reach (0306, rev's H5-0a round).** 0305's header said
the description was in the view "three times", and that "not to search engines"
followed from the gate "and needs no second mechanism". Both were false. The ADDRESS
was a fourth copy: D3 minted `slug` from the brief's opening words, so the sitemap
handed a crawler the withheld text. It needed a second mechanism: `createRequest` mints
the slug from the first trade's label and the city, as the ETL does. Readers of
`requests` itself — D19 and a completed job's default title — had to ask the gate
themselves. The gate is gone since 0316, and the address rule stays for its own reason:
an address made of whatever was typed changes with the text and can spell out a phone
number. The header stays as applied (its sha is recorded); this paragraph is the
correction.

## Layout

```
sql/bootstrap.sql       roles, extensions, ownership, default privileges.
                        Superuser, once per database, at provisioning — NOT a
                        migration, because mokawlon_owner cannot create the
                        role it runs as.
sql/dev-passwords.sql   local only. Production sets the same three passwords
                        from sops, which is why bootstrap creates the roles
                        without any and no secret reaches git.
sql/dev-up.sh           container → bootstrap → migrate → seed, from scratch.
migrations/NNNN_*.sql   forward-only, run as mokawlon_owner, in filename order.
seeds/gen-seeds.mjs     compiles the reference catalogue into SQL.
seeds/NNNN_*.sql        GENERATED, committed. Do not edit.
seeds/ts-alias-hook.mjs lets Node resolve the site's `@/` imports.
test/*.test.mjs         drift tests. See below.
```

## The reference catalogue and its seed

`0010_reference` holds the 25 tables every later foreign key points at:
places, trades, and the property / listing / project taxonomies. The data is
generated, not hand-written:

```
mobile-app/lib/data/**          the source of truth, in Dart
  → backend/tools/generate_*_schema.mjs   run by seeds/{property,project,listing}-catalogue.mjs
      with `--out` into a temporary file (the trades are read from service_icons.dart directly)
    → seeds/gen-seeds.mjs
      → seeds/0010_reference.sql          committed, 25 tables, 4,755 rows
```

The seed reads the **Dart** for the property, project and goods catalogues and
the trades, through the generators that already parse it (a third parser would
be a third thing to drift). It does NOT read the site's mirrors of them
(`webapp/src/lib/generated/*Schema.ts`): those are the site lane's to
regenerate, the site is paused, and the server's catalogue must not wait for it.
`backend/etl/test/seed-tooling.test.mjs` fails if `gen-seeds.mjs` imports one.
What is still read from the site's generated TypeScript is the places
(`geo`, `places`, `cityAliases`, `cities`) and the top-trade flags (`services`),
through `seeds/ts-alias-hook.mjs`. Change the app's catalogue, then:

```bash
npm run seed:gen        # rewrite seeds/0010_reference.sql
DATABASE_URL=postgres://mokawlon_owner:dev@localhost:<your port>/mokawlon npm test
                        # fails if the committed file is not what the generator emits
```

The output is committed so a deploy is `psql -f` rather than a build step, so a
catalogue change reviews as a data diff, and so CI can check the file against
its source without a database.

### What the table set buys

`جدة` and `جده` are two cities in Firestore today, holding 192 and 95
contractors who cannot find each other. Here there is one row per city, a
`place_aliases` table keyed on the **folded** spelling, and a foreign key: a
location that is not a city cannot be written at all. Folding also merged five
of the seventeen alias spellings, because pairs like `المدينه المنوره` and
`المدينه المنورة` only ever needed separate rows for want of a fold.

The aliases are staged into a temp table and folded **by the database**, not by
a JavaScript copy of `ar_fold`. One implementation, and the seed fails loudly
if a folded spelling would ever name two different cities.

`الكل` — the sentinel 451 accounts and 189 listings store as their location —
deliberately gets no row. It is not a place, it is the absence of an answer, so
the ETL has nothing to point those rows at and quarantines them instead.

### Spec fields are keyed per owner, and have to be

Every property type, listing type and project type asks its own questions, and
the answers live in a `specs` JSONB column. `spec_fields` is the
schema for that column, keyed `(catalogue, owner_key, key)`.

The compound key is not tidiness. The same field key means different things on
different types: `application` on `ceramicPorcelain` is a list of surfaces
(واجهات, أرضيات داخلية) and on `pipesFittings` a list of fluids (صرف صحي, مياه
شرب). A global field registry would merge them and validate a pipe against a
tile's options.

`owner_key` is either a type key or an UPPER_CASE shared block the form appends
conditionally — `COMMON`, `RENT`, `SITE`, `MACHINE`. Upper case because a
generated type key is always lowerCamel, so the two can never collide.

### Filenames are numbers, not timestamps — on purpose

`node-pg-migrate` prints `Can't determine timestamp for 0001` on every run and
that is expected. It orders by filename, and zero-padded numbers sort
correctly, so ordering is unaffected. Numbers are used because this schema is
read as a dependency chain — `0010` reference tables, `0020` identity, `0040`
requests, `0050` engagements — and a timestamp prefix would scramble that back
into arrival order. Do not rename them to silence the warning.

### When these files freeze

Nine applied migrations were edited in place in one commit, deliberately, and
that is allowed **until the first ETL run against real data** and forbidden
afterwards.

**Both halves of the old argument for that have moved, and both moved in the
safe direction** — said plainly because a reader who notices the paragraph is
stale could reasonably conclude the opposite. It used to read: `node-pg-migrate`
matches applied migrations by name and keeps no checksum, so a database that ran
the old file sees nothing to do, which is survivable while every database is one
`./sql/dev-up.sh` away from being rebuilt from empty.

The first half is still true of the TOOL and no longer true as a risk.
`migration_files` records a sha256 of every migration as it is applied
(`0170_config.sql`), and the test **"every applied migration is the file that is
on disk now"** compares each against the file on disk — so drift is now detected
rather than silent, and since the database block of the push gate
runs by default it is detected on every push. It is a byte comparison, so a
comment-only edit trips it with the schema unchanged; that is deliberate, because
a pin that tried to judge which edits were harmless would be a pin somebody could
argue with.

The second half is now slightly less true. Rebuilding is one command only for a
container `dev-up.sh` created; anything older needs a `docker rm -f -v` first. That
is the ownership guard above, and it matters here because "one command away" was
the ARGUMENT for allowing in-place edits at all — the rule is no less safe, but
its cheapness is not quite what the sentence claimed.

What has not changed is the line the rule draws: editing an applied migration is
data corruption once one of these databases holds the only copy of anything, and
that is what the first ETL run against real data creates.

`ar_fold` is the case that makes the rule concrete: it is frozen into ten
generated STORED columns across eight tables, Postgres does not recompute a
STORED column when the function under it changes, and the schema-audit test
`every generated column matches the expression that generates it` is what tells
a stale database from a fresh one. Before the ETL, changing it is one line.
After it, it is a rewrite of the three advert boards.

#### A COMMENT-only edit has a different deadline, and it is the earlier concern

The rule above is about DATA: an SQL edit becomes corruption once a database
holds the only copy of something, which the first ETL run creates. A comment
edit can never corrupt data, so it looks exempt. It is not — it is bounded by a
different event, and the two are not the same day (`mokawlon-3a`).

A comment-only edit trips the byte pin, by design. The remedy the failure prints
is *rebuild it from empty*, which today is free. **The day a database exists that
cannot be rebuilt, a comment-only edit converts a correct database into one that
permanently fails its own drift check, and the printed remedy is the one thing
you must not do to it.** The only escape left is hand-editing
`migration_files.sha256` — which, done casually, is precisely how a guard stops
meaning anything.

So the boundary for comment corrections is **the first unrebuildable database**,
not the first ETL run. Until then, correct comments in place and rebuild. After
it, a correction goes wherever supersedes the file — a later migration's comment,
this README, the code the comment is about — and never into the applied file.
Four citations were rewritten in place under this rule in `b36c47d6`; that was
the right call on that date and will not be on a later one.

A pushed migration is treated as frozen already, before that boundary, because a
peer's long-lived database holds it and its byte pin would fail there. Corrections
made here instead:

- **0325's and 0326's headers put the loader's runs at the head (LB-5).** Both say
  an undated review (0325), report or complaint (0326) took the load's `now()`, so
  every such row shared the newest instant, at the head of C3, O2 and Q7. LB-5
  loads them at the stand-in, 1 January 2000, as LB-3b and LB-2a already loaded
  undated quotes and decisions, so every one of those runs is now at the END of
  its list. The first-page rows the headers measured before their fix (C3 3,001,
  O2 3,002, and Q7 3,001 for every complaint and 151 for the open ones) came from
  a run at the head that the loader no longer makes. At the end the first page is
  cheap, and the page that costs is one inside the run. The indexes serve it
  wherever the run sits: both tests now put each run at the stand-in and read a
  page inside it, 16 rows for C3 and 21 for O2 and Q7, with no sort. Both headers
  stay as applied, their shas recorded.

- **0321's header puts the loader's run at the head (LB-6a).** It says an advert
  with no readable date took `posted_at`'s `DEFAULT now()`, so every such row
  shared the newest instant, at the head of every newest-first read: page one of
  every board, the homepage strips, the sitemaps. LB-6a loads them at the
  stand-in, 1 January 2000, as LB-5 loaded undated reviews, reports and
  complaints, so the run is now at the END of each of those reads. The rows the
  header measured before its fix (3,001 for a first page of listings or
  properties, 2,000 for a page in the run) came from a run at the head that the
  loader no longer makes. Its test now puts the run at the stand-in and reads
  the first page and a page inside it. A page that starts inside the run may be
  read through the strip rather than the board's own index: its cursor is a row
  comparison, which the planner estimates from the first column alone, so it
  can expect one row, take the smaller index and filter the group and the city
  as it goes, with no sort. The board's size does not decide which. Benched
  (LB-6a), a fixture with a 15% run and its cities spread evenly took the strip
  from 1,000 adverts to 4,000 and the board's own at 20,000; a skewed board of
  listings, a 30% run with one city holding 85% (mokawlon-2a's reviewer), took
  the strip at 20,000 too, discarding 460 rows for a rare city. What holds
  either way is the bound the test asserts: the strip reads no more rows than
  the table holds past the cursor. The header stays as applied, its sha
  recorded.

### Forward-only, expand/contract

Migrations have no `Down`. Rolling back a deploy must never mean rolling back
the schema, because the two cannot be made atomic across a container swap. So a
migration may add a column, a table or an index; a migration that drops or
renames one ships only after the code that stopped using the old shape has been
live for a deploy. The planned deploy (`deploy.yml`, not built yet —
`backend/tools/deploy-ksa.sh`, the one deploy script today, has no migrate step
and no gate) runs `npm run migrate` *before* the swap, then smoke-tests the API
and rolls back on failure — so a failure there is a short outage followed by a
rollback, and the website is not in that smoke test as planned.
`npm run migrate` also records each applied migration's checksum — deliberately
part of `migrate` rather than of `dev-up.sh`, so the protection follows the act
of migrating rather than the environment. The db box is the one database that
cannot be rebuilt to settle a disagreement, and it was the one a dev-only
recorder would never have covered. That deploy's rollback is
`docker compose up -d` on the previous tag — which is only safe because the new
schema still serves the old code.
And `npm run migrate` first refuses a session with `standard_conforming_strings`
off (`sql/preflight.mjs`, N1): a migration stores what it parsed — a view's
constants, a CHECK, a DEFAULT, a generated column — and with the setting off
`'\d'` is stored as `'d'` with no error. The refusal prints the remedy for where
the setting came from, as the API's does.

## The closed vocabularies

`0015_enums` is 35 Postgres types, 27 of them ports of an `enum` in
`mobile-app/lib/**`. Today each of those lives in three places: the Dart, an
`in [...]` list in `firestore.rules` that the write must satisfy, and a union
type in `webapp/src/lib/models`. `firestore.rules:1558` says what that costs:

> A value added to the enum and not added here is a notification the app
> composes and the database refuses.

`test/0015_enums.test.mjs` reads the Dart declarations at run time and compares
value for value **and in order** — enum values sort in declaration order, so
`ORDER BY status` gives the lifecycle rather than the alphabet, and a queue
ordered pending, open, inProgress reads correctly only because of it.

Four types have no source anywhere and are named as inventions in that test
(`request_photo_kind`, `saved_kind`, `device_platform`, `outbox_status`); an
enum nobody can point at a source for is one somebody made up, and the test
fails if a new one appears unaccounted for.

Three deliberate divergences, each with a test that pins it as a decision:

- **`deal_status` is two enums.** A property is `closed`, a listing is `sold`.
  Merged into one four-value type with a CHECK per table, a query for sold
  properties would return silence instead of an error.
- **`registry_outcome` has six values, not seven.** The Wathq client returns
  six; "the scan never ran" is the column being NULL. Conflating them would
  make a registry that was unreachable indistinguishable from one nobody asked.
- **`notification_target` has the Dart's seven, `chat` last (0449), where the
  rules allow six.** On Firestore `chat` rides only on push payloads and is
  never written to the inbox, because chat creates no notification documents —
  which is exactly what the rules allow. On Postgres a deal's notice names the
  chat the deal is in, by the conversation's id (0450).

Numbered 0015 rather than 0004 as the plan had it, because 0010 was already
applied and a migration inserted below the highest applied one runs out of
order. **Never take a number lower than a migration that has shipped.**

## Completeness: every column has a stated origin

From `0020_identity` on, every column is marked in the migration as one of:

- **`[doc]`** — the field exists in the Firestore document today; the ETL fills it.
- **`[derived]`** — computed from something that does: a folded name, a city id
  resolved from a stored string, a timestamp parsed from a stamp.
- **`[new]`** — capacity this product needs and has nowhere to put today. It is
  NULL after the ETL and stays NULL until something writes it.

The third mark is the one that earns its keep. A nullable column nobody writes
looks exactly like a column nobody has written *yet*, and the difference
between "not implemented" and "genuinely empty" is not recoverable later.
Suspension, email, versioned consent and phone-change history are all `[new]`:
the terms of use already promise account suspension
(`data.dart:528` — «يحق للمنصة إيقاف حسابك»), and there is no field for it, so
today a suspension is a moderator remembering.

### The coverage ledger

`test/0020_identity.test.mjs` opens with a ledger over the live user document.
Every field `CompanyModel.fromJson` reads is listed as landing in a named
column, deferred to a named later migration, or dropped with a reason — and the
test fails three ways:

1. a document field in none of the three lists (**nothing has nowhere to go**);
2. a ledger entry naming a field the model does not read (no phantom columns);
3. a promised column that does not exist.

The ledger is read from the model rather than written beside it, so a field
added to the app later cannot quietly have no home. Every domain migration from
here carries the same block.

### Element-level coverage

For a field that is an array of maps — `projects`, `jobsDone`, `comments` — "the
field has a table" is not the guarantee wanted. Every KEY of every element needs
a column, or the ETL silently drops half a portfolio entry. `0030`'s ledger
therefore reads each element shape out of its own model (`ProjectEntry`,
`CommentModel`, and the literal `recordCompletedJob` writes) and checks them key
by key, failing if a key is unaccounted for **or** if the ledger names one the
model does not have.

That test caught its own bug twice, both the same shape: a lazy regex over Dart
matched the closing brace of the named-PARAMETER list rather than the method
body, parsed clean, and reported zero keys. A coverage test that finds nothing
and passes is worse than no coverage test, so it now asserts the extracted body
contains what it must before trusting it.

One key is mapped and not copied. `jobsDone`'s `id` is
`{customerPhone}|{serviceDate}`, and it lands in `legacy_job_id` as
`job_key(request)` where its project loaded, as 0040's header says the ETL
does, and as `legacy:N`, its place among that contractor's unlinked records,
where it did not. So no customer's phone is kept (LB-6e; the owner's answer,
YOUR-STEPS, 13 October). 0030's comments that `legacy_job_id` is what was
stored, and that `engagement_id` waits for 0050 to resolve it, predate that:
the loader sets both. L18 holds every row of the table to those two shapes,
whichever door wrote it. A `request:` key still names the project, and a
finished project's customer is readable on the board, so every role that
reads this table can pair a contractor with a customer, which `engagements`
withholds; the owner chose to leave that readable (YOUR-STEPS, 13 October).
Its `title` is copied, cut to 200, with two exceptions L18 re-derives: one
holding a number by `titleCarriesNumber` — a Saudi phone number of any kind
(mobile, landline, unified, toll-free) or an identity number however it is
written or spaced, or the record's own customer's number however words split
it — loads as «مشروع» and is registered without its digits
(`job_title_withheld`; the owner's second answer that day), and an empty one
takes what D6 gives a completion with none, the project's first trade, else
«مشروع». The rule is wider than P1's on purpose: P1 cannot read a number
spaced by a character outside its separators, and a false positive here costs
a title, never the load. L18 also holds every title its record explains, by
value, to not holding that record's customer's number. A schedule the load
finished keeps its time and takes the record's title where it may move; one
holding a number leaves the schedule's own, registered as withheld.

## FORCE ROW LEVEL SECURITY on a child table would stop the ETL dead

0240 gave the six advert child tables — `request_photos`, `request_trades`, `property_images`,
`listing_images`, `sponsored_ad_images`, `sponsored_ad_trades` — an owner-scoped write policy,
so the app role may only write rows whose parent belongs to the caller. The ETL writes those
same tables and has no `app_account_id()`, and the only reason it still works is that it
connects as `mokawlon_owner`, the table owner, who is not subject to RLS while
`relforcerowsecurity` is false. It is false on all six today (`mokawlon-a0` checked the flag
rather than assuming it).

**So switching FORCE ROW LEVEL SECURITY on for any of them stops the loader.** That is a
hardening somebody does on purpose, believing it strictly safer, and the failure will look
like the loader being broken rather than like a policy being enforced. If it is ever wanted,
the ETL needs a policy of its own keyed on `app_is_etl()` first.

## A new column referencing `uploads` joins the sweep's guard — and carries the count

The worker deletes the object behind an upload once it is detached and an hour has passed
(`uploads_detached`, 0235). It refuses to delete one that something still points at — and it
does that by NAMING the referencing tables, one `NOT EXISTS` each. So that guard is a LIST,
not a rule the database enforces on its own.

It has already fallen behind once. 0236 named `accounts.photo_upload_id` and was complete for
exactly one batch; 19d added `contractor_portfolio.upload_id` and nobody extended it, so a
picture used as both a profile photo and a project photograph was deleted the moment the
photo changed — leaving the project published, its address a 404, and its owner no way to see
why (`mokawlon-a0`, measured through the doors).

**If you add a column that references `uploads`, add it to `uploads_detached` in the same
migration.** The alternative — a catalogue-driven guard that walks `pg_constraint` — was
considered and is worse here: it would silently cover a table whose rows should NOT hold the
object alive, and this list is short enough to read.

**And give it the `uploads_hold` trigger (0296).** `uploads.held_by` counts the rows that
reference an upload, and `uploads_let_go` lets go — after a day — one that nothing holds:
never attached (a photo picked on a form nobody sent), or dropped by a cascade (a milestone's
photograph when an unstarted milestone is redrafted away). A referencing column WITHOUT the
trigger is invisible to that count, so its upload is let go a day after completion and, an
hour later, deleted while in use unless the guard above names it. The reference must BE a
foreign key: one kept in jsonb or in a text column is invisible to the count and to the guard
alike. `0296_an_upload_nothing_holds.test.mjs` fails on a foreign key to `uploads` without the
trigger for its column.

**And a door that lets an upload go asks the count, AFTER its rows change (0304).** Since H4i-3 no
door writes `detached_at` itself: it records what its row held, changes its rows, and offers those
uploads to `uploads_release`, which lets go only of what nothing holds (`held_by = 0`). The order is
the point — until the rows change, `held_by` still counts the door's own claim, and a release there
releases nothing, silently, because the sweep would take the upload a day later. One upload shown by
two rows is therefore harmless: changing one row keeps it for the other. And the data refuses a
careless writer outright — `uploads_held_stays` raises when `detached_at` is set on an upload
something still holds, whoever writes it and however the write is spelled. A new door that lets
uploads go takes the same shape; `0304_a_held_upload_is_never_let_go.test.mjs` names who may write a
let-go (the release door and the sweep, and `uploads_hold` only as its take-back) and asserts each
site lets go in its own call. The guard above stays, as the defence behind the count; its tests build
the state the count forbids through `test/held-upload.mjs`, with the trigger off for one statement.

Batch 20 added `listing_images.upload_id` (0239) and batch 24 `property_images.upload_id`
(0246), so the guard names four columns today. Do not trust that number — count it, because
a list written into prose is exactly the thing this section exists to warn about:

**You do not have to remember to run this.** `0246_property_photos.test.mjs` asserts it on
every `npm test`, and the query below is the same predicate, here so the rule can be read
beside its check:

```sql
-- every column that references `uploads`, and whether the guard names it IN A CLAUSE
WITH g AS (SELECT regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g') AS src
             FROM pg_proc WHERE proname = 'uploads_detached')
SELECT c.relname, a.attname, EXISTS (
         SELECT 1 FROM regexp_split_to_table((SELECT src FROM g), chr(10)) AS line
          WHERE line ~ ('\m' || c.relname || '\M')
            AND line ~ ('\m' || a.attname || '\M')
            AND line ~ '=\s*u\.id') AS in_the_guard
  FROM pg_constraint k
  JOIN pg_class c ON c.oid = k.conrelid
  JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
 WHERE k.contype = 'f' AND k.confrelid = 'uploads'::regclass
 ORDER BY c.relname;
```

A row with `in_the_guard = false` is either a new referencing column nobody added, or a column
that deliberately does not hold its object alive — and the second kind should say so in the
migration that made it.

**Two things this query had to be taught, both of them found by running it.** It must match the
table and the column SEPARATELY and never as `table.column`: the guard is written with aliases
(`FROM accounts a … a.photo_upload_id`), so the joined string appears nowhere in it and the
first version reported all four members missing. And it must strip comments and require the
CLAUSE — the pair on a line that joins `= u.id`. Without that, `mokawlon-a0` deleted the
`property_images` clause, left the words behind in `-- property_images upload_id is handled
elsewhere`, and the check still reported four members present over a guard that had three.

That second one is the reason the check is a test now. A printed remedy is code nobody ran;
a printed remedy that passes while the rule is broken is worse than none, because the next
person adding a fifth member runs it and believes it.

## Running the suite twice

`npm test` is re-runnable without resetting the container. Two things make it so,
and both were failures first:

- **`--test-concurrency=1`.** Node runs test files in parallel processes by
  default, and they share one database. `backend/rules-tests/package.json` serialises
  for the same reason.
- **Each suite truncates what it uses.** Fixtures use fixed phone numbers, so a
  second run collides with the first. `TRUNCATE accounts CASCADE` does not reach
  `signup_tickets` or `rate_limits` — neither carries a foreign key to an
  account, by design: a limiter keyed on an IP has no account, and a ticket
  exists precisely because there is not one yet.

## The tests read the original rather than restating it

Every helper in `0001` is a port of code that is still live in `functions/` or
`mobile-app/lib`, and stays live until cutover. Two implementations of one rule
is the arrangement this repo already distrusts — `backend/rules-tests/city-aliases-drift.test.js`
exists for the same reason — so the tests do not hand-write the expected
answers. They extract the original function out of its source file at run time
and compare the two across a corpus.

A change to `normalizePhone` that is not mirrored in SQL fails here. So does
the reverse. And when the Firebase code is finally deleted, these tests are the
record of what it did.

## What `0001` deliberately reproduces, bugs included

The ETL has to land the accounts Firebase actually produced, not the ones a
better `normalizePhone` would have produced. Three behaviours are faithful on
purpose and each says so at the call site:

1. **`norm_phone` does not compose Saudi local forms.** `0512345678` becomes
   `+0512345678`, matching production. Inventing the conversion would silently
   merge two accounts Firestore has always kept apart. Composition is correct
   in exactly one place — the complaint form, which has no country picker — and
   it is a separate function there too (`complaint_phone`).
2. **It strips non-ASCII digits rather than converting them**, because JS `\D`
   does. Callers hand it text the client already ran through `toLatinDigits`.
3. **`add_business_days` models no public holidays.** Eid moves with the lunar
   calendar and a hardcoded table goes stale silently, which is worse than a
   due date that is occasionally strict. Adding one changes a published SLA and
   needs its own decision.

Improvements to any of these are welcome — as their own change, with their own
test, after the data has landed.

## `schema.ts` is generated, and `npm run db:types` is what generates it

2,039 lines of TypeScript describing every table, plus the `kysely`,
`kysely-codegen` and `typescript` dependencies, arrived inside `3e20242` — a
commit whose message is entirely about three-valued logic. `mokawlon-90` found
it and asked the right question, which was not "is it correct" (it was) but
**what in this repository can produce it again**. Nothing could: no npm script,
no test, no CI step, no line in `pre-push`, no mention in any document. They
checked all five.

```
npm run db:types          # needs DATABASE_URL; rewrites schema.ts in place
```

The flags are not decoration and each one changes the output:

| flag | why |
|---|---|
| `--runtime-enums` | the 27 enums become real TS enums both clients can import, rather than string unions that exist only at compile time |
| `--camel-case` | the database is `snake_case` and the API contract is `camelCase`; doing it here means no mapping layer and no place for the two to disagree |
| `--exclude-pattern` | see below |
| `--out-file schema.ts` | **without it, `kysely-codegen` writes into `node_modules/kysely-codegen/dist/db.d.ts` and leaves `schema.ts` untouched.** The first attempt to reproduce this file omitted it, then diffed the file against itself and reported BYTE-IDENTICAL |

**What the exclusion covers, and why.** Six tables: `pgmigrations` and
`migration_files` (migration bookkeeping), `migration_runs`, `migration_id_map`
and `migration_quarantine` (the ETL's own records — the loaders are `.mjs` and
use no types at all), and `app_write_surface` (a test artefact read by the
audit suite). None is reachable from a request handler, and a generated type
for a table the API must never touch is an invitation rather than a
convenience.

`test/schema-types.test.mjs` runs **the npm script**, not a re-spelling of it,
and then `git diff --exit-code`. Re-spelling the flags in the test would have
been a second definition of the artefact, drifting silently from the first —
the bug one layer above the one being fixed. It rewrites the tracked file on
purpose: when the schema has moved, the useful state to be left in is one where
the regenerated types are sitting in the working tree ready to read and commit.

No separate CI step, deliberately. The `db` job already runs `npm test`, and a
CI-only path to this check would be a second definition of when it runs — the
same argument the workflow makes for building the database with `dev-up.sh`
rather than a `services:` block.

**Nothing imports `schema.ts`, and not for want of a consumer.** The queries in
`backend/core` — typechecked and loaded through `backend/api` — cannot import it,
for two independent reasons. It declares runtime `enum`s, which Node's strip-only
mode cannot load and `erasableSyntaxOnly` refuses. And it imports `ColumnType`
from `kysely`, which is installed for neither package. (Its other import,
`postgres-interval`, DOES resolve from `backend/api`, transitively through `pg` —
said here so that whoever checks it does not conclude the reason is false. Both
imports are type-only, so at run time the enums alone are the wall.) That is the argument for the check rather than against
it: a drift between the schema and these types is invisible to every handler,
because no handler can see the types, and what relates a query's column names to
real columns is only the database suite running the statements. A generated
artefact its consumers are structurally unable to import is the one that most
needs checking. (An earlier version said nothing imported it "because
`backend/api` does not exist" — true conclusion, false reason, found by
`mokawlon-3a` once the handlers existed.)

## What has not landed yet

Tracked in [`docs/BACKEND.md`](../../docs/BACKEND.md), §3 "Where each piece
stands" — not here. This section used to list what remained outside the package,
and within days its items were wrong: the ETL and the read API had been built.

`goods` is not on the list: it folds into `listings` read-only, and
`listings_awaiting_category` is where its 624 rows surface for a category they
never had.

### What the API must do that the database cannot

The database refuses what it can see. These it cannot, so they belong to the API,
and each is written here so that it is an obligation with an owner rather than a
silence:

- **A7 verifies the TOTP code before it elevates.** `moderator_totp_challenge()`
  counts the attempt and returns the encrypted secret; the process holding
  `TOTP_KEK` checks the code; `moderator_elevate(challenge, step)` then spends the
  challenge. The database cannot tell a verified code from an unverified one, so
  a handler that forgets the comparison elevates anyway. The A7 route's test
  owns this: a wrong code never elevates, and is recorded with
  `moderator_totp_fail`. (`mokawlon-e6` accepted the design on exactly that
  condition; verifying in SQL would put the key in the statement logs.)
- **Every request sets `app.session_id` beside `app.account_id`**, from the access
  token's `sid` and from nothing else. Without it `app_is_moderator()` is false
  for everyone, which fails closed. The database trusts it exactly as it trusts
  `app.account_id`: an API that took it from anywhere but a verified token could
  name a real elevated session, and no schema can see that.
- **Sessions go through `session_start`, `session_rotate`, `session_logout`,
  `session_logout_all` and the worker's `session_expire_due`. Nothing else
  writes `sessions`, and the refresh hash cannot be read back** (`mokawlon-2f`,
  `mokawlon-e6`).
  - A2/A3 call `session_start` after `otp_verify`: it spends the verification of
    the account's own number (within fifteen minutes, once). A response lost
    after it ran means asking for a new code, and so does a lost response to the
    verify itself: 0220 answers a second verify of the same code `no_pending_code`
    (a repeat minted a second ticket and killed the first — `mokawlon-47`).
  - A4 calls `session_rotate` with the refresh token's hash and no account
    context, and maps the outcome: `rotated` mints tokens for the session it
    returns; `reuse` answers `session_revoked {reason: 'reuse'}` (the family is
    already revoked, and the account can be told); `revoked`, `expired` and
    `unknown` answer 401. The same token presented again within thirty seconds
    of its first refresh gets a sibling, at most two of them. That grace is for
    what a single flight cannot cover — a response lost on its way to a native
    client, two web instances before they share a lock — and is no substitute
    for one: the web tier makes EVERY sign-in's refreshes single-flight per
    family, server-side. It resolves the family from the presented token's
    hash and takes the lock on `family_id`, not on the cookie's value, because
    a request already carrying the successor would take a different lock; and
    it hands every waiter the family's CURRENT head cookie rather than the one
    the first request set. Without that, parallel responses landing out of
    order can leave a browser holding a sibling that was already retired, and
    presenting it is reuse, which signs the whole family out (`mokawlon-2f`).
    A sign-in holding a live elevation gets no grace at all — nor, while the
    owner's switch is open, does a listed moderator's, who holds none (0403,
    0405) — and two /admin
    tabs share one cookie, so for a moderator the flight is all that stands
    between a second tab and being signed out (`mokawlon-e6`). The refresh
    route's test owns it: two concurrent refreshes presenting DIFFERENT tokens
    of one elevated family, a parent and its successor, make one rotation and
    no revocation, and both responses carry the same newest cookie. Hashing
    stays in the API: the raw token never enters SQL, where slow statements
    are logged with their parameters.
  - A1/A2 normalise the number once, with the same function that wrote
    `accounts.phone`: the sign-in proof compares the two. `otp_issue` refuses a
    number that is not E.164, so a local form fails when the code is issued
    rather than reading as "no proof" at sign-in (`mokawlon-2f`).
  - A5 is `session_logout()`, which ends the whole family from whichever of its
    rows the token names (`mokawlon-e6`) and answers 0 when it had already
    ended. `session_invalid` means the row is gone or not the caller's, and the
    API says so rather than reporting a sign-out that did not happen. A6 is
    `session_logout_all()`, from a live session.
  - **Never purge a replaced row younger than an access token's life plus clock
    skew**, or a logout carrying that row's id finds nothing to end.
- **Q2–Q6 carry the per-address ceiling, all five of them**, not only Q1. The
  pair (case number, phone) is the credential, and the database answers a wrong
  pair with the same nothing as a missing case, which stops enumeration by
  message, not by volume. (`mokawlon-2f`.)
- **An uploaded paper is never overwritten.** The schema pins which object a
  verification request or a complaint points at: `verification_documents.object_path`
  cannot be re-pointed and the row cannot be deleted, and complaint evidence keys
  are fixed as `evidence/<case>/<n>.<ext>`. It cannot see the bytes at that path,
  and a moderator who verified a registration verified the file that was there
  at the time. So every verification upload gets a fresh key that is never
  reused, and the bucket refuses a PUT to a key that already exists (object
  lock, or an upload policy with no overwrite). That matters most for the
  complaint keys, because they are predictable. (`mokawlon-2f`.)
- **A resubmission that is refused says why, beside the field.** A verified
  contractor who mistypes their number is rejected at once, badge included,
  until they resubmit: the badge honestly following the request. The request's
  `note` carries the reason (`verification_number_problem`), so the app shows it
  where the number is typed rather than as a lost badge. (`mokawlon-e6`.)
- **A verdict carries back what it judged.** The moderator screen passes the
  `submissions` the queue showed to `verification_decide`, and "the request
  changed after it was opened" means reload, not retry. The worker claims a
  paid job with `verification_claim_scan(account, submissions)` before it
  spends anything, and pays only when it gets a claim id back (NULL means
  lost): the claim is the ten-minute window's charge, one claim wins per window
  however many jobs race for it, and no answer charges anything. So a number
  corrected inside the window of a paid check gets no automatic check, and
  goes to a moderator. (`mokawlon-e6`.) The answers carry that id,
  `verification_record_scan(account, claim, ordinal, …)` and
  `verification_record_registry(account, claim, …)`, and count only for the
  live claim, while the submission it was taken for is still the request's,
  inside its window, on a request still pending. A false or NULL answer means
  the claim was overtaken or the request moved on: drop it, since whatever
  moved on has queued a job of its own. (`mokawlon-2f`.) One claim buys one
  answer of each kind that counts: a scan that worked, or a registry outcome
  that says something about the registration, ends that kind's answers under
  the claim, while a failure (`scan_ok` false, or an outcome
  `registry_decisions` marks `transient`) leaves room for a retry under the
  same claim, inside its window, and the worker bounds those retries. The decision
  takes both answers under one claim, in either order: a mismatch rejects, the
  registry's notFound or inactive reject, and a confirmation verifies only
  together with a scan that worked under the same claim, whichever arrives
  second. With no document, or no scan that worked, a confirmation is recorded
  and the request waits for a person, because a number and a registered name
  are public; and a scan never files onto a request already decided.
  (`mokawlon-e6`, `mokawlon-2f`.) The triage screen
  reads the scan from
  `verification_queue`, never from `verification_documents`: the view shows a
  scan only beside the submission it answered (`scan_submissions`), so a
  resubmission that kept the file reads "not scanned" until its own scan lands.
  (`mokawlon-e6`.)
- **An account is made with `account_register(ticket, signed_up_as, slug)`**,
  never by INSERT, and nothing deletes one until decision L's tombstone exists.
  A2 mints a random proof and passes its hash to `otp_verify(phone, code hash,
  proof hash)`, which records it only for a matching code. For a number with an
  account, A2 then calls `session_start(refresh hash, proof hash)`; for a new
  number, `signup_ticket_issue(phone, proof hash, ticket hash)`, which refuses
  without the proof of a verification in the last fifteen minutes that has not
  signed in. The ticket lasts until fifteen minutes after that verification. A3
  spends it with the public address `core/src/auth.ts`'s `slugFor` makes from the
  name (the loader's shape; a taken one is tried again inside a savepoint): the
  account is made for the ticket's number, and in the same transaction the API
  names the id it got back, writes the profile with an UPDATE, makes a contractor's
  `contractor_profiles` row, records the acceptance of both texts (below), and calls
  `session_start(refresh hash, ticket hash)`. Refusals:
  `ticket_invalid` and `proof_missing` (42501) mean verify the number again;
  `already_registered` (23505) means sign in instead; `slug_invalid` (22023) and
  `slug_taken` (23505) mean choose another address; a consent's 23514 means show
  the current text again. Addresses are not checked
  against the website's route names, because no slug is a top-level route
  today; if one ever becomes one, reserve those names. (`mokawlon-2f`,
  `mokawlon-e6`.)
- **Consent is recorded where each text is shown, and every sign-up shows
  both.** A3 calls `account_record_consent('terms', version)` and
  `account_record_consent('privacy', version)` in the transaction that makes
  the account (owner, 22 October 2026), so no account exists without them. Each
  version is the one the screen SHOWED: the fingerprint of the client's own copy
  of the text, named as `app_config.legal` names it (`terms-`/`privacy-` and the
  first twelve hex digits of the text's SHA-256). Never one read back from
  `app_config.legal`: that names today's text whatever the screen showed, and
  the check below would pass for a screen showing yesterday's. A 23514 means the
  published text changed under the screen (A3 answers 409 `legal_changed`): show
  the current one again. A 22023 is a bug in the caller, never a reason to show
  the text again. Accepting a version already accepted returns its first date.
  Every acceptance stays in `account_consents`; the `accounts` columns hold the
  current one of each, and cannot be written any other way. (`mokawlon-3a`,
  `mokawlon-2f`, `mokawlon-e6`.)
- **Verifying an email binds the code to the address it was sent to**, in one
  statement: `UPDATE accounts SET email_verified_at = now() WHERE id = me AND
  email = <the address the code went to>`. An address changed between sending
  and confirming then verifies nothing, and an old stamp copied across to a new
  address is cleared by `accounts_email_unverified`. (`mokawlon-e6`,
  `mokawlon-2f`.)
- **Nafath answers one of three ways, and none is an error.** `nafath_assert`
  returns `verified`; `identity_taken` when another account holds that
  identity, including one claiming it at the same moment; or
  `identity_mismatch` when this account is already bound to a different
  identity, refused until the owner decides otherwise (YOUR-STEPS, "Still to
  ask"). The callback records the outcome in `nafath_transactions.outcome` and
  shows each its own words. (`mokawlon-e6`.)

### Carried debt inside this package

Named rather than fixed, in rough order of how much it would cost to be wrong.
None of it blocks the ETL; all of it is cheaper to do before real data than
after, because §"When these files freeze" stops allowing in-place edits at the
first ETL run.

- **`report_queue` still selects both parties' phones** (`0120_reports.sql:357,359`), and the app role can read them. Since item 43
  (27 Nov 2026) no route, core read or client uses them: core joins `accounts` for the reporter's NAME and returns no phone. Drop the
  two columns in a database round that replaces the view (it uses `r.*`, so a `CREATE OR REPLACE` cannot simply add or drop a
  column). 0199's `phone` grant to the app role stays: `verification_queue` still reads it (owner, 27 Nov: «2-a»). Until then the view is the only place these phones are selected.
- **`request_status.closed` has no writer.** Every other status has a function or
  a trigger that sets it. This one is reachable only by the owner, which means
  either the product never closes a request without deleting it, or a writer is
  missing. Decide it at ETL time, when the real distribution of statuses is in
  front of you rather than guessed at.
- **The `0090` price test compares SQL against a reimplementation of the SQL.**
  `parse_loose_price` was ported from `json_parsing.dart` and its test asserts the
  port matches a second port written in the test file. Both could be wrong the
  same way — and one already was: `'5.000.000'` parsed as 5, stored, indexed and
  sorted as 5, against an assertion that could not have failed. It came out of
  the parallel review round that 032fd57 closes, whose message does not record
  which of the five sessions found what. The drift tests elsewhere in this
  package read the live Dart at runtime; this one should too.
- ~~**`retire_expired_listings` and `retire_expired_properties` want
  `app_is_system()` and `least(p_limit, 1000)`.**~~ **Closed**, and the entry was
  short by one function: `retire_expired_ads` had the same two holes. The limit
  is `app_batch(p_limit, 200)` — a function rather than three copies of a guard,
  because all three were `LANGUAGE sql` and had nowhere to put an `IF`, which is
  also why the bare `LIMIT p_limit` was in these three and the clamp was in
  `outbox_claim`. `LIMIT NULL` is no limit, measured at 9 of 9 rows retired. The
  caller check is `app_is_system()`, and it cannot fire today because the only
  roles that would fail it have no EXECUTE — it is asserted alongside the grant
  in `schema-audit` so that widening the grant does not silently remove the
  protection.
- **A stand-in date reaches the API, and no screen yet treats it as none.**
  Where the data load finds no readable time it stores 1 January 2000, Riyadh
  (`UNDATED_PHOTO_AT`). The set is whatever the loaders fill with it, read by
  `grep -rn UNDATED_PHOTO_AT backend/etl/src` (fourteen loaders after LB-6e, on
  13 October), not a list kept here: the first list kept here missed a project's
  posting time and a quote's filing time. A column the database fills from one
  of those is in the set too: an engagement's `hired_at` is its quote's decision
  time (`trg_application_approval`), the stand-in when the quote is undated
  (mokawlon-2a's reviewer, L4). No screen reads any of it yet, and several would
  print it the day one does. Q2 (`trackComplaint`) and Q8 (`complaintCase`)
  serve a complaint's registration time, deadline and decision time, and each
  stage's and file's, as stored; Q7 (`complaintQueue`), the moderators' queue, a
  complaint's registration time and deadline; O2 a report's filing time; C3 a
  review's, which the website's Postgres contractor page prints
  (`contractorDetailFromCore`). The website's Postgres board
  (`requestCardsFromPostgres`) prints a project posted at the stand-in as «منذ
  26 سنوات». Both website pages are behind `publicReadsFrom`. The app's new
  build, not yet released, prints them too: its API layer maps C3's `writtenAt`,
  D1's `publishedAt` and a quote's `filedAt` straight to the dates its tiles
  print (`mobile-app/lib/data/api`), so an undated review shows «1999-12-31».
  And two SQL functions publish stand-ins outside core:
  `complaints_undecided_alert` puts the deadline in its outbox payload, and
  `complaints_no_decider` returns both times. The boards (LB-6a): G1, H1 and I1
  and the pages G5, H3 and I2 serve an advert's posting time, G12, H9 and I8 its
  owner's, the pending queues (G13, H10, I10) its posting time and last change,
  and both sitemaps tell a crawler its last change. The website's Postgres pages
  print it as «منذ 26 سنوات» (`agoLabel`): a property's page (G5,
  `detailFromCore`), the marketplace board's card (H1, `listingCardFromCore`),
  the homepage's sponsored strip (I1, `adCardFromCore`) and an advert's page
  (I2, `adDetailFromCore`), all behind `publicReadsFrom`. The app's new build
  maps a property's, a listing's and an advert's posting time straight to its
  `date` (`properties_api.dart`, `listings_api.dart`,
  `sponsored_ads_owner.dart`), which the property and listing pages print as
  «نُشر منذ …», and as no date only when it does not parse. Where a read is
  capped, an undated advert is the first to leave it: the map's five hundred
  pins (G3, newest first), the sitemaps' five thousand addresses and an owner's
  fifty (below). The pending queues read oldest first and take no cursor, a
  page of 25 rows by default and 50 at most, so more than a page of undated
  pending adverts fills a queue and no dated one shows until they are decided.
  The personal records (LB-6b): J1 serves a thread's `createdAt` and
  `lastMessageAt` — the second the fanout copies from its last message, the
  stand-in when every message in it is undated — J3, J4 and J7 a message's
  `sentAt`, K1 a notification's `createdAt`, N1 an ideabook's
  `updatedAt`, N2 a saved photo's `savedAt` and M1 a block's `at`; L1 orders by
  a saved thing's time and serves only ids. The app's new build reads L1 and
  lists what it returns in that order (`saved_api.dart`, then
  `saved_contractors.dart`), so an undated saved contractor or project is last
  there; neither client reads the others over the API yet (mokawlon-2a's
  reviewer, F7). A thread and the inbox are read by id, which the loader mints
  in the order of the instants things were sent at, the stand-in first, so an
  undated message opens its thread and an undated notification ends the inbox.
  A message with no `sentAt` field at all, which Firebase's threads left out,
  loads withdrawn and is in no thread (YOUR-STEPS, 12 October). Three
  doors tell someone at most once in fifteen minutes by a notification's time,
  and a loaded notification at the stand-in never counts as recent. A push
  goes to an account's twenty newest devices and a new registration keeps the
  twenty newest, so an undated device is the last pushed to and the first
  dropped. And where a person's unread count reaches past every dated message
  from the other into the undated ones, without passing them all, the read
  marker the loader derives from it can only sit at the stand-in, so a recount
  (a takedown in that thread) counts those undated messages as read. The
  accounts, verification and schedules (LB-6c): C1 orders its newest page by an
  account's creation time, filters «انضم خلال» on it and publishes its day
  (`joinedAt`), as C2 does; B1 serves the account its own (`createdAt`); the
  contractor sitemap keeps the newest five thousand; and a newly published
  project is announced to the twelve newest contractors per trade
  (`request_review`). An undated contractor is last in each, in no «انضم
  خلال» the website offers (a year back at most; the API's `joinedAfter` takes
  any time, so a caller asking from before 2000 gets them), and the first the
  sitemap drops. Firebase ordered the `date` as text: the empty one the app
  wrote for every customer it signed up until 16 August 2026 last, where the
  stand-in puts it; one in words first, since Firestore sorts every letter
  after every digit — first under «الأحدث», inside every «انضم خلال», and
  always among the twelve announced (`onAskedServiceCreated`) — which the load
  moves to last; and a document with no `date` at all in none of them, the
  sitemap included, which the load lists last (YOUR-STEPS, 12 October;
  mokawlon-2a's reviewer, R2). The website's Postgres card and page print its
  day as «انضم منذ 26 سنوات» (`contractorCardFromCore`,
  `contractorDetailFromCore`), behind `publicReadsFrom`; the app's new build
  maps C1's `joinedAt` and B1's
  `createdAt` to a user's `date`, which no screen of it prints. P4 orders the
  moderators' pending verification queue by submission time, oldest first, so
  an undated request leads it, and serves the time, as P2 does to the
  contractor; neither client reads them over the API yet. Firebase's queues
  ordered `submittedAt` as text and left out a request without it: one with no
  time at all, which the load puts first, and one with only a `createdAt`,
  which the load places at that; one in words they put last, and the load puts
  it first (YOUR-STEPS, 12 October; mokawlon-2a's reviewer, R3). E1
  serves a schedule's creation, its acceptance and each milestone's last change
  to both parties, and E3 hands a contractor who accepts again the acceptance
  already made, which `plan_accept` keeps; the app's new build maps them and
  prints none, and every other door that reads the acceptance asks only whether
  there is one. A schedule the load finds paid in full on a project its document
  left in progress finishes there, with its hire and its request (LB-6d;
  YOUR-STEPS, 12 October), at its last payment, the latest milestone time, and
  at the stand-in when no payment reads (0329): E1 serves the schedule's
  `completedAt`, the hires view the hire's and the request's own read the
  request's, which no screen prints yet, and the contractor's completed job
  counts in C2's `jobsDoneCount`, which serves no time. So does a completed job
  loaded from a contractor's list (LB-6e), at the stand-in when its
  `completedAt` does not read. An account's `verified_at`
  is its request's decision time
  (`trg_verification_badge`), which is the submission time when the decision
  has none that reads, and the stand-in when neither does (LB-2a); B1 serves it
  to the account (`verifiedAt`), and neither client reads it there yet. Nothing
  serves a verification document's scan time, and the two functions that
  compare it, `verification_record_scan` and `verification_record_registry`,
  count a scan only when it was filed since a claim was taken, which a loaded
  one never was, at the stand-in or not. A legacy comment with no readable date
  loads with no time at all (NULL, which its column allows), and nothing reads
  it. These readers are named as found on 11 to 13 October (mokawlon-2a's
  reviewer, L3, D1 and D2; LB-6a; LB-6b; LB-6c; LB-6d; LB-6e); the build finds
  them from
  core's serializers and from every SQL
  function and view that returns or publishes a column in the set, not from this
  sentence. And a value computed from the stand-in is the stand-in too. The
  register's clock read it as a start: an open undated complaint showed 9,780
  days and late, and the door that closed it froze that figure, with an SLA
  miss, onto the row. Since 0328 the register reads the stand-in as no time, as
  Firebase's `processingOf` read an absent one: «—», nothing elapsed, never
  late, no verdict (mokawlon-2a's reviewer, L1). Any other value computed from a
  stand-in is the build's to find. The rule, decided 10 October and left to the
  session by the owner on 11 October (YOUR-STEPS): a screen prints no date for
  the stand-in. It is built once, in core, over every field the sweep finds and
  every value computed from one, after the loaders' last stand-ins land —
  LB-6c's, LB-6d's, a finished schedule's (0329), and LB-6e's, a completed
  job's — and it
  lands before `publicReadsFrom` is set to postgres and before the app's new
  build ships. (mokawlon-2a's reviewer, B2, B6 and B7.)
- **Load-stoppers in the personal records' loaders (LB-6b, carried).** Sixteen
  shapes of a source document still stop the whole load in the chats,
  notifications and social loaders, each failing a column's type, a CHECK, a
  unique key or a primary key. In chats: a thread's `unread` below nought, in
  words, fractional or past an integer (`conversations_unread_low_check` and
  the integer type); a message with neither words nor a picture
  (`messages_check`); a thread id over 120 characters or a message path over
  200 (`conversations_legacy_key_check`, `messages_legacy_key_check`); a
  second thread for one pair (`conversations_pair_advert` since 0436: the
  loader writes each thread as the pair's general one, about no advert); and
  text over 4,000 characters or a picture address over 2,048. In
  notifications: one with no `title` (`notifications_title_check`), one whose
  actor is its recipient (`notifications_check`), and a device token under 20
  or over 400 characters (`push_tokens_token_check`). In social: two ideabooks
  with one `id` under one account (`ideabooks_account_id_legacy_key_key`), and
  two saved documents that resolve to one listing (`saved_listings_pkey`).
  Fifteen of them are documents Firebase's rules let a client write: the
  committed rules have refused a message's text over 4,000 since they were
  first committed on 16 August, but a picture address over 2,048 only since
  1 September, when the app began to send pictures. They are older than
  LB-6b, found by mokawlon-2a's reviewer probing one shape at a time (G4, G5);
  no export was read, so no population is known. A time's type is no longer
  among them: `parseDate`, the loaders' reading of a time, takes since LB-6c
  only an instant a Firestore Timestamp can hold, so a year 0000 or one past
  9999 reads as no time, which each loader's stand-in or NULL then takes; the
  push meter's day has its own guard (LB-6b) (mokawlon-2a's reviewer, R1).
  They are a class: read from
  the catalogue — every column's type and every CHECK, unique key and primary
  key on these loaders' tables — and each parked or repaired, as LB-6b parked
  the push meter's unreadable day and count, in a batch of their own before
  the load runs on real data.
- **No verifier compares a loaded schedule with its document.** L3 compares a
  request's status, and expects `completed` of one its schedule finished
  (LB-6d). Nothing compares a schedule's milestones — their statuses, amounts
  and times — its acceptance or its finish with the agreement document: the
  plans loader is held by `load-plans.test.mjs` alone. A verifier of its own
  lands with the next change to that loader.
- **A contractor's rating times take the load's clock (LB-6d, carried).**
  `trg_reviews_aggregate` recomputes a contractor's rating on every review
  write and stamps `rating_updated_at` with `now()`, with no `app_is_etl()`
  exemption, so every contractor the reviews loader writes a review for
  carries the load's one instant there. Firebase's `ratingUpdatedAt`, which
  `onReviewWritten` wrote at each review, is not loaded; 0070's comment on the
  first body, and `trg_verification_badge`'s list of the `now()` writers, say
  the source has no rating timestamp, and both are wrong. The criteria
  averages take the same instant: `contractor_criteria_avg.updated_at`
  defaults to `now()`, and neither the contractors loader, which inserts the
  averages it carries, nor `trg_reviews_aggregate` and
  `trg_review_criteria_touch`, which delete and re-insert them, names it.
  Nothing reads either column — no core query, route, client, view, function
  or index — so nothing shows them; a first reader takes the latest review's
  time on the load's path instead, as 0329 does for a finished schedule. Found
  by the sweep of what the load's writes stamp through triggers (LB-6d): every
  function a trigger reaches, plpgsql and sql, with comments stripped, whose
  body reads the clock — 38 chains, none more than three calls deep, none
  through `EXECUTE` — and every clock default of a row those functions insert
  without naming it. Where the trigger function has no `app_is_etl()` in its
  code, five functions read the clock (four since 0544 dropped the plan's): this one; `plan_recount`, through
  `plan_totals` (0329), both gone with the payment plan; `row_arrival`, which stamps a row's arrival in this
  database and has no bypass on purpose; `trg_verification_badge`, whose
  `now()` needs a verified request with no decision time, which
  `verification_requests_check` refuses; and `account_is_suspended`, which
  asks whether an owner is suspended now, to set a row's visibility, and
  stamps nothing. Of the defaults those functions leave, this table's is the
  only one the load reaches: the others are left by functions that return
  first under it, or, `outbox.created_at`, by `outbox_emit`, whose one trigger
  caller, `trg_notifications_emit`, does, and whose other callers no loader
  calls. `trg_application_approval` guards only the rivals' rejection; its
  clock reads need an approved quote with no decision time, which
  `applications_check2` refuses, or a quote moved off approved, which the
  loader never does.
- **A job the new app finishes is titled with its description's opening words,
  a phone number included (LB-6e, carried).** The app sends D6 the description's
  first 60 characters (`completeAskedServiceFromCubit`, user_cubit.dart), and
  `request_complete` stores them. The load withholds a title holding a phone or
  an identity number (`job_title_withheld`; the owner's answer, YOUR-STEPS, 13
  October 2026); the live door does not, and P1, which refuses one, runs only at
  the load. The description itself is public as typed (29 September), so the
  number is on the project's page already. Making the live door withhold too is
  the owner's call, and a migration replacing `request_complete`.
- **P1 cannot read a number spaced by anything but its separators (LB-6e,
  carried).** The shared detector in `phone-identity.mjs` joins a number's
  groups only across `SEPARATORS`, at most `MAX_GAP` of them, in ASCII,
  Arabic-Indic and Persian digits. So any other character between two groups —
  a no-break, narrow, thin, figure or ideographic space, a bidi or zero-width
  mark, a long dash, a newline, a tatweel, `~ * , : + · ۔ • | #` — a wider gap,
  or other digits (fullwidth) hide the number, and P1 passes it in every column
  the reporting login reads. That is a class, not a list: the reviewer's probe
  found eighteen of twenty spellings, and verifying found eleven more
  (mokawlon-2a's reviewer, LB-6e F1 and G2). A completed job's title has its
  own wider rule; every other column still has P1's. Widening the shared
  `SEPARATORS` is the general fix, and needs the re-measurement over the
  tracked files and the export that its header describes, since the wider the
  join, the more coordinates and tokens read as numbers.
- **After a rename, the request still reads `verified`, to the contractor, to the moderators, and to the door
  that can restore the badge (VB-1, carried).** A rename lifts
  the badge from the account and leaves the request as the record of what was checked. That holds for a
  rename after cutover (decision Y, `accounts_rename_unverifies`) and, since VB-1, for one the load finds
  (owner, 17 October 2026: a contractor Firebase let rename after verification verifies again from the
  beginning; `moderation.mjs`, flagged `badge_lifted_renamed`). P2, `myVerification` in
  `backend/core/src/verification.ts`, serves the request's status, so it says `verified` to a contractor
  whose profile no longer carries the badge. Neither front end reads P2 yet: both offer the form on the
  account's status, which is `unverified`, and the submit door takes a resubmission over a verified request.
  The front end that first reads P2 must show the badge as lifted by the rename and offer the form, in Arabic
  the owner approves. Two more share the gap (mokawlon-2a's reviewer, VB-1 R2):
  - P4's verified tab (`verificationQueue`, `status = 'verified'`) lists a lifted contractor's request as
    verified, `account_name` beside `contractor_name` and nothing of the account's badge.
  - `verification_decide` takes a verdict on a request already decided, since a moderator may change their
    mind. Re-deciding `verified` with a different note moves the note, so `trg_verification_badge` restores the
    badge under the name nobody checked. The reviewer measured it, rolled back, after the lift and after a
    rename following cutover alike.
  Closing the door would mean refusing `verified` while `ar_fold(account name)` differs from
  `contractor_name`, so that the contractor submits again. That is a new refusal in both apps' moderator
  screens, and a batch of its own.
- **0319 and 0321 bet on which of two indexes the planner picks (PT-1, carried).** 0319's two city pages, the
  open board's and the closed tab's, assert the city index, where the board's own index, filtering the city, gives
  the same page in the same order. 0321's four first pages, H1's and G1's newest and by city, each assert one index
  where the strip or the board gives the order too. Which of two such indexes is read is a cost comparison, and what
  earlier files leave in the heap can turn it: after heavy churn in a development database, a heap of 481 pages
  written and deleted and then vacuumed, 0319's open-board city page was read through `requests_board`, in 0319 as
  it was before PT-1 and as it is. 0321's first pages were 1.8 to 4.2 per cent apart on a fresh build, and one churn
  with the strips rebuilt compact did not turn them (mokawlon-2a's reviewer); its pages in the stand-in run accept the
  board's index or the strip, within a bound. Pricing sorts out settles whether an index can give a page its order;
  it cannot settle which of two that both can is cheaper. 0326 decides it by its fixture, where the full index has
  to read every closed complaint between the open ones; a fixture that puts other cities' or another group's rows
  between the page's own would decide 0319's and 0321's the same way. The catalogue holds eleven such pairs at
  0331, read as an index whose keys, after the leading columns a query binds by equality, are another's, on the same
  predicate or none.
- **An owner's lists page in core, the routes and the site; the app's half is
  outstanding.** G12 (`myProperties`), H9 (`myListings`), I8 (`myAds`) and D9
  (`myRequests`) stopped at the newest fifty with no cursor, where Firebase paged
  «إعلاناتي» (`fetchByOwner`, `startAfter`). Since MINE-CURSOR each takes its own
  cursor, `(posted_at, id)` with the list's name in the sort slot (MINE-CURSOR-b),
  and the site's four pages follow it by «… أقدم». The app's four lists still read
  the first fifty until the phone lane's half lands, which is due before the
  app's new build ships.
- **`0030`–`0080` have no "where every field lands" ledger.** `0180_grants` has
  `app_write_surface` and the counter tables have their sweep; the five middle
  migrations have nothing that fails when a Firestore field has no column. That
  gap is how a missing column reaches the ETL as a surprise.
- **The counter-sweep exemption list is 28 tables in three categories** and is
  written as a list of names, not as a reason a test can check. `mokawlon-90`
  proposed the sharper version: tables with zero INSERT column grants.
- ~~The caller-check sweep's `OPEN_BY_DESIGN` list had no staleness assertion.~~
  **Closed.** It had five dead entries, for three different reasons, and none
  was visible by reading it — every reason on the list was still a true sentence
  about its function. Two of the five name functions that are not `SECURITY
  DEFINER` and so never enter the sweep; two are already cleared by the
  derives-the-caller rule; three gained `app_is_system()` and kept an exemption
  that stayed true and stopped being the reason. That last shape is the one to
  watch for elsewhere: a reason that is true and no longer load-bearing cannot
  be found by re-reading it.
- **The 182 view counts in the export are dropped, and this is the only place
  that says so.** `mokawlon-3a` swept the whole export against the loaders:
  `content_view_counts` is never populated, no loader reads `views`, and
  `request_board.views` has no source. The magnitude is trivial — 42 across 20
  sponsored ads, 125 across 6 requests, 14 across 8 properties, 1 listing — and
  that is exactly why it needs a line rather than a loader. «The source said
  zero» and «we dropped it» are different claims, the `ratingCount` comment two
  files over already distinguishes them, and before this neither was written
  down. If the boards should carry their history, the loader is one INSERT per
  row into `content_view_counts`; if not, this paragraph is the decision.
- **Query plans are measured for `accounts`, and for nothing else.** At 50,004
  accounts, 12,502 contractors and 100k conversations, `ANALYZE`d, read as
  `mokawlon_app` with a stranger's context:

  | | |
  |---|---|
  | targeted read of a contractor | short-circuits — four of six arms `never executed` |
  | targeted read of a customer, no relationship | 0.094 ms, every arm runs, 0 rows |
  | chat counterparty, caller holding 500 threads | 0.044 ms, Index Only Scan on `(party_low, party_high)` (measured before 0436 replaced that unique index with `conversations_pair_advert`, which leads with the same two columns; not measured again) |
  | a `WHERE`-less `SELECT * FROM accounts` | 552 ms, **12,504 rows not 50,004** |

  The last row is the file's whole thesis as a number: a forgotten `WHERE` now
  returns the public directory instead of the customer database, and is slow
  enough to be its own alarm.

  **The contractor board is one query with two plans**, and the planner chooses
  between them from its estimate of how selective the facet is. Twelve facet
  sizes, medians of seven samples, rank independent of facet:

  | facet | | plan | rows into `ORDER BY` | probes | median | range |
  |---|---|---|---|---|---|---|
  | 6,531 | 52% | walk rank index | 41 | 20 | 0.126 ms | 0.12–0.41 |
  | 3,328 | 27% | walk rank index | 56 | 20 | 0.132 ms | 0.12–0.22 |
  | 1,275 | 10% | walk rank index | 145 | 20 | 0.189 ms | 0.18–0.30 |
  | 621 | 5.0% | walk rank index | 457 | 20 | 0.409 ms | 0.39–0.55 |
  | 213 | 1.7% | walk rank index | 910 | 20 | 0.682 ms | 0.66–0.83 |
  | 138 | 1.1% | walk rank index | 2,113 | 20 | 1.434 ms | 1.42–1.63 |
  | 117 | 0.94% | walk rank index | 1,584 | 20 | 1.103 ms | 1.08–1.18 |
  | 83 | 0.66% | walk rank index | 3,090 | 20 | 2.068 ms | 2.05–2.19 |
  | **77** | **0.62%** | walk rank index | **3,282** | 20 | **2.190 ms** | 2.17–2.21 |
  | 53 | 0.42% | facet-first → sort | 53 | 53 | 0.180 ms | 0.17–0.32 |
  | 48 | 0.38% | facet-first → sort | 48 | 48 | 0.168 ms | 0.16–0.24 |
  | 17 | 0.14% | facet-first → sort | 17 | 17 | 0.109 ms | 0.10–0.14 |

  Three things, none of which is "rare facets are expensive" or "rare facets are
  cheap". Both of those were written here in earlier versions and both are
  wrong-by-omission: they are true on opposite sides of a switch point.

  **Cost is not monotonic.** It climbs as the facet gets rarer, peaks just
  before the planner changes its mind, and falls twelvefold on the other side.
  The expensive region is the band around the crossover — here between 0.42%
  and 0.62% — not either tail.

  **Rows walked is not a function of facet size.** `page ÷ facet fraction` is
  only its expectation: the 138-member facet walked 2,113 rows and the
  117-member one walked 1,584, because what matters is where *that* facet's
  members happen to fall in the ranking, not how many there are. `mokawlon-40`
  saw the same thing as a 2× spread across twelve facets of near-identical size.
  Within a single facet the measurement is stable to about ±10%, so this is a
  property of the data, not of the clock.

  **The switch point moves with the planner's estimate**, so a stale `ANALYZE`
  on `contractor_trades` relocates it. A board slow for that reason is a
  statistics problem, and no amount of reading the query will show it
  (`mokawlon-40`).

  The shortest correct rule is two numbers: **actual rows into whatever supplies
  the `ORDER BY`, and `Actual Loops` on the policy's own `SubPlan`.** The first
  is the work, the second the policy's share of it — pinned at a page in the
  first plan, equal to the surviving set in the second. Reading either alone
  gives a plausible wrong answer; an earlier version of this entry said "read
  the probe count", which is constant at 20 across a 17× spread in cost. Note
  that the node supplying the order changes identity between plans: the
  `Index Only Scan` on `contractor_profiles_rank` in one, the `Sort`'s input in
  the other.

  Dropping `WHERE is_available` forces the second plan with nothing filtering
  it, which is the genuine worst case: 12,502 rows in, 12,502 probes, 27 ms.

  Read plans with `EXPLAIN (ANALYZE, FORMAT JSON)` and address nodes by their
  position in the tree. Both of us produced believable wrong numbers from
  regexes over the text form — an estimate read as an actual, a probe count
  taken from the query's own scan instead of the policy's subplan, an empty
  match reported as a value. None of them threw. A plan is a tree, and matching
  the first line that looks right is how it stops being one.

  Still unmeasured: the `engagement_parties`, `applications`/`requests` and
  `reviews` arms, which had only test-sized tables here and correctly chose
  sequential scans for their size. Re-measure against `mokawlon_staging` once
  the ETL has filled them — and re-measure every board, not just this one.
- ~~**"Load `legacy_slugs` early" lives in a SQL comment**~~ — CLOSED, and the
  item was understating it. There was no code to sequence: nothing anywhere wrote
  `legacy_slugs`, so after a full ETL the table was empty, and the line read as
  advice about efficiency when it was about whether the control existed at all.
  Two consequences, in the order they arrive. With zero rows there are no 301s,
  so every published address 404s on day one — 3,071 contractor addresses and
  1,247 marketplace ones, no attacker needed. And `trg_slug_not_reserved` reads
  this table, so an empty one lets any of those be adopted by a live row;
  `accounts.slug UNIQUE` hides that while the ORIGINAL row still holds the
  address, which is to say the protection is present exactly when it is
  unnecessary. `backend/etl/src/load/legacy-slugs.mjs` and `L17` close it.
- **The ordering claim about it was wrong, and the reason is worth keeping.** A
  reviewer argued `legacy_slugs` must load FIRST or the reservation cannot
  protect rows already written. The timing is right — the trigger is BEFORE
  INSERT/UPDATE — but `trg_slug_not_reserved` opens with `IF app_is_etl() THEN
  RETURN NEW`, so ETL-assigned slugs are never checked against this table
  whatever the order, and the guard's job begins at cutover. It also cannot load
  first: `entity_id` is a uuid that does not exist until its own loader has run.
  The one thing the bypass could hide — a generated slug equal to a reserved
  address — is asserted by `L17` rather than assumed.
- **Calling `mokawlon_no_public_functions()` directly should raise** — it is an
  event-trigger function and nothing asserts it refuses a direct call.

- **A data-only restore clears every proved contact number** (0222, 0223): the trigger that
  unproves a changed number also clears a proof on INSERT, and `COPY` fires row triggers. Run
  a data-only `pg_restore` into an existing schema with `--disable-triggers`. A full restore is
  unaffected: the trigger is created after the data. (`mokawlon-a0`, batch 15.)
