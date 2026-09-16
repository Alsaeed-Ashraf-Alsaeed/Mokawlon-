# `@mokawlon/core`

The read queries both front ends share. Each function takes a `Queryer` — any
object with a `query(text, params)` method — and returns the shaped result. The
API serves them over HTTP (`backend/api/src/server.ts`); the website's own
server code calls them in-process.

## What belongs here

**A read a front end asks for — or a dependency shared by two or more such reads
— taking its whole world as arguments.**

- *a read a front end asks for* — **operationally: a module that RUNS SQL and is
  served by a route or a page.** Stated as a test because three verifiers
  re-derived it three different ways and each was confidently wrong — "imports
  nothing" admitted the health check, counting importers readmitted it, and "a
  module `server.ts` imports" classified `errors.ts` as a read. By this test
  `connection.ts` and `errors.ts` fail by inspection, and `cursor.ts` (no SQL) and
  `spec-filter.ts` (no route or page serves it) fail it and pass the next clause.
  (`mokawlon-3a`, `mokawlon-2f`.)
- *or a dependency shared by two or more such reads* — `cursor.ts` touches no
  database and six reads share it; `spec-filter.ts` does query, but no route asks
  for it — three detail reads do. The health check fails both clauses: it is not
  a read, and it is imported only by the process's own `main.ts` and `server.ts`. It is the process's report on itself, not a read
  anyone renders, so it stays in `backend/api`.
- *its whole world as arguments* — no Fastify, no `pg`, no `jose`, and no reach
  into the world without an import either: no `process.env`, no `fetch`, no
  filesystem. "Imports nothing from X" is necessary and not sufficient, because
  `process.env` needs no import.

This rule was written three times in one round, and the first two were each
derived from the case in hand. The import clause alone admitted the health check;
adding "a read a front end asks for" then excluded `cursor.ts` and
`spec-filter.ts`. The version above was run over every file in both packages
when it was written and reproduced where each one sat — the check, not the
wording, is what makes it a rule. (`mokawlon-3a`, who ran it first.) Run it again
and it should disagree with exactly the modules named just below as deliberate
exceptions, and nothing else.

**Two modules here are not reads, on purpose.** `connection.ts` opens a
connection and checks it before anything is served — the role, and the session's
limits — and refuses rather than throwing raw. `errors.ts` describes a failure
safely, for whoever prints it. Both are in core because the reads have two
callers, the API and the website's server code, and two copies of a safety check
drift. The migration plan puts that discipline in core as well.

Two things about that check, so a re-run reads it correctly:

- **One word carries the second clause: *such*.** "Imported by two or more
  modules" is the natural simplification, and it readmits `health.ts`, which
  `main.ts` and `server.ts` both import — neither of them a read. 3a made exactly
  that simplification while verifying this rule, within a minute. A re-run that
  counts importers will report a regression that is not there, or move the file.
  The same miscount would also qualify `errors.ts` by the second clause — it has
  many importers and not one of them is a read — and make its exception below look
  unnecessary. It is necessary.
- **It has an expiry.** It read "a read a front end asks for" as *imported by
  `server.ts`*, because no website page imports core yet — so the page half of
  the rule was untested, not passing. Once pages call core (the next batches), a
  query only a page asks for fails that reading, and the check has to count pages
  too, or it will file that query in `backend/api` by a rule that exists to keep
  it out.

## Where its tests are, and what holds them there

In `backend/api/test`, because that is where they were written, and moving them
in the same change as the modules would have hidden whether the move altered
anything. `core-coverage.test.ts` fails if any module here is imported by no test
there — the case a query added for the website alone would otherwise create.

## Why `package.json` exists, when Node does not need it

`"type": "module"` is load-bearing for the TYPECHECK, not for the runtime.
Measured both ways: Node loads these modules identically without the file
(`mokawlon-2f`), while `tsc` without it treats every module as CommonJS and fails
with `TS1287` under `verbatimModuleSyntax`. Delete it and the push gate goes red,
which is the loud version — but the reason is here so nobody has to rediscover it.

## Read this before calling a query from anywhere but the API

A response reaches a caller through three defences. **They are not peers.** Ranked
by what their failure publishes:

| defence | where it is | if it is wrong |
|---|---|---|
| **the connecting role** — RLS applies as whoever the connection logs in as | an environment variable, in another system | **every row RLS would have hidden, on every surface at once**: soft-deleted, suspended, canary, unapproved, hidden, and other people's private rows |
| the query's column list — each module maps rows field by field | in the module | one extra column, on one surface |
| the route's response schema — drops any property it does not name | in `server.ts` | one extra field, on one route |

The role is the foundation the other two stand on, the only one whose failure is
total, and the only one not visible in the code under review. So it is not
documented as a precaution: the caller **asserts** it — with `connection.ts` — and
refuses to run as any other role. `mokawlon_owner` is RLS-exempt, and its URL is the first one
`dev-up.sh` prints. (`mokawlon-e6`.)

**A direct caller skips the third defence — and today that costs nothing.** For
every PII field in all twenty modules, the mapper and the route's schema name
exactly the same set, so the schema currently subtracts nothing (measured field
by field, comments stripped, with a control; `mokawlon-e6`). Two defences in
lockstep are one defence described twice. The exposure begins the first time a
field is added to a mapper and not to its schema: HTTP callers are still
protected, the website is not, and until the first direct caller lands with a
test comparing a module's own output to its route's schema, nothing notices.

**And one `DATABASE_URL` now answers for two surfaces.** The API and the website
read through the same queries, so a connection string pointed at the wrong role
exposes both at once rather than one.

On the website the stakes are higher still: a value that crosses into a
`"use client"` component is serialised into the page HTML even when nothing
renders it. Check a page on its raw response body, not on what it displays.
