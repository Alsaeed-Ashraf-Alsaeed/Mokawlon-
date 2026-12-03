# `@mokawlon/core`

The read queries both front ends share. Each function takes a `Queryer` — any
object with a `query(text, params)` method — and returns the shaped result. The
API serves them over HTTP (`backend/api/src/server.ts`); the website's own
server code calls them in-process.

## What belongs here

**The rule is a test: `backend/api/test/core-partition.test.ts`.** It classifies
every file in both packages and fails if any sits against the rule other than the
declared exceptions — and fails if a declared exception stops being one. Read it
there; what follows only explains it.

A module belongs in core when it is a **read** — it runs SQL, *returns its rows*,
and a route or a page imports it directly — or a dependency imported directly by
two or more reads; and in either case it reaches no world: no Fastify, `pg` or
`jose`, no `process.env`, no `fetch`, no filesystem.

"Returns its rows" is the clause that keeps the health check out. It runs
`SELECT 1` behind a route and discards the answer — the process's report on
itself, not a read anyone renders — while every read hands rows back. `cursor.ts`
runs no SQL and is shared by several reads, so it is in core by the second clause;
`spec-filter.ts` is shared by the reads that filter a `specs` blob, and `server.ts`
imports it directly too, for the one refusal its error handler names
(`isSpecNotWhole`, `400 spec_not_whole`), which a write door's filter throws.

The rule was written in prose seven times and each verifier who re-derived it
landed somewhere different: "imports nothing" admitted the health check, counting
importers readmitted it, "a module `server.ts` imports" classified `errors.ts` as
a read, and "runs SQL and is served by a route" admitted the health check again —
from inside the definition. That last one was found in a single run over every
file (`mokawlon-3a`, reproduced by `mokawlon-2f`), which is why the run is now the
rule and this paragraph is not.

**Two modules here are not reads, on purpose.** `connection.ts` opens a
connection and checks it before anything is served — the role, and the session's
limits — and refuses rather than throwing raw. `errors.ts` describes a failure
safely, for whoever prints it. Both are in core because the reads have two
callers, the API and the website's server code, and two copies of a safety check
drift. The migration plan puts that discipline in core as well.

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
