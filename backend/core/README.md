# `@mokawlon/core`

The read queries both front ends share. Each function takes a `Queryer` — any
object with a `query(text, params)` method — and returns the shaped result.

**No Fastify, no `pg`, no environment variables, no filesystem.** That is the
whole contract, and it is what lets two very different callers use one file: the
API serves these over HTTP (`backend/api/src/server.ts`), and the website's
server code will call them in-process. A module that needs any of those belongs
in the caller, not here.

Tests live with the API for now (`backend/api/test`), because that is where they
were written and moving them in the same change would have hidden whether the
move itself altered anything.

## Read this before calling a query from anywhere but the API

**Over HTTP, a response passes two defences in series. Called directly, it passes
one.**

1. The query's own column list — each function maps rows field by field, so an
   undeclared column never reaches the result.
2. The route's response schema in `server.ts`, which drops any property it does
   not name before serialising.

The second is invisible while the first holds, which is exactly when it matters:
it is what catches the day somebody adds a field to a column list. A caller
that bypasses Fastify — the website's server components — gets only the first.
And on the website the stakes are higher than on the API, because a value that
crosses into a `"use client"` component is serialised into the page HTML even
when nothing renders it.

So a new direct caller must either re-apply the route's schema, or be checked on
the raw response body of the page it renders. Not on what the page displays.
