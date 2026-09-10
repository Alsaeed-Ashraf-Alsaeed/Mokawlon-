# `@mokawlon/db`

The Postgres schema: a superuser bootstrap, forward-only SQL migrations, and
the tests that pin them against the Firebase code they are ported from.

Nothing in here touches production. Running the ETL against real data is gated
behind Phase 0 of the migration plan — backups with a *timed* restore, CI,
credential rotation — because this repo has already had one migration produce
two data-loss defects that the emulator did not catch.

## Getting a database

```bash
cd packages/db
npm install
./sql/dev-up.sh                                                   # Postgres 18 in Docker, from nothing
DATABASE_URL=postgres://mokawlon_owner:dev@localhost:55432/mokawlon npm test
```

`dev-up.sh` is destructive on purpose: it drops the container and rebuilds, so
what you test against is what the migrations produce and never a schema that
accumulated by hand.

## The three roles, and why the split is the security model

| role | what it is | what it may do |
|---|---|---|
| `mokawlon_owner` | owns every object; runs migrations; the ETL | everything |
| `mokawlon_app` | the API and the worker | DML only, RLS FORCEd, no DDL |
| `mokawlon_ro` | analytics | SELECT, minus every personal-data column |

`mokawlon_app` owns nothing, and that is the point: a table's owner bypasses
its own row-level policies, so an app role that could create a table could
create one nothing constrains. Later migrations add `FORCE ROW LEVEL SECURITY`
and column-level grants on top; the result is that a handler which forgets a
check still cannot read another account's rows or write a server-owned column,
whatever its `WHERE` clause says.

The app role defaults to `app.role = 'anon'`, so a connection that forgets to
set a request context is treated as a stranger rather than as a trusted caller.

## Layout

```
sql/bootstrap.sql       roles, extensions, ownership, default privileges.
                        Superuser, once per database, at provisioning — NOT a
                        migration, because mokawlon_owner cannot create the
                        role it runs as.
sql/dev-passwords.sql   local only. Production sets the same three passwords
                        from sops, which is why bootstrap creates the roles
                        without any and no secret reaches git.
sql/dev-up.sh           container → bootstrap → migrate, from scratch.
migrations/NNNN_*.sql   forward-only, run as mokawlon_owner, in filename order.
test/*.test.mjs         drift tests. See below.
```

### Filenames are numbers, not timestamps — on purpose

`node-pg-migrate` prints `Can't determine timestamp for 0001` on every run and
that is expected. It orders by filename, and zero-padded numbers sort
correctly, so ordering is unaffected. Numbers are used because this schema is
read as a dependency chain — `0010` reference tables, `0020` identity, `0040`
requests, `0050` engagements — and a timestamp prefix would scramble that back
into arrival order. Do not rename them to silence the warning.

### Forward-only, expand/contract

Migrations have no `Down`. Rolling back a deploy must never mean rolling back
the schema, because the two cannot be made atomic across a container swap. So a
migration may add a column, a table or an index; a migration that drops or
renames one ships only after the code that stopped using the old shape has been
live for a deploy. `deploy.yml` runs `npm run migrate` *before* the swap, and
the swap's rollback is `docker compose up -d` on the previous tag — which is
only safe because the new schema still serves the old code.

## The tests read the original rather than restating it

Every helper in `0001` is a port of code that is still live in `functions/` or
`mobile-app/lib`, and stays live until cutover. Two implementations of one rule
is the arrangement this repo already distrusts — `rules-tests/city-aliases-drift.test.js`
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
