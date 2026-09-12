# `@mokawlon/api`

The Fastify service both front ends will talk to instead of the Firestore client
SDK. Two endpoints so far: `/health` and the JWKS key set.

```
npm test            # node --test over test/**/*.test.ts
npm run dev         # node --watch src/main.ts
```

## TypeScript with no build step, and what that forbids

Node runs these files directly and strips the type annotations. There is no
`tsc`, no `tsconfig`, and no `dist/` — which is how `packages/db` already runs
its generated `schema.ts`, and it means the file that runs is the file you read.

Strip-only mode erases annotations and will not SYNTHESISE code, so any
TypeScript that *emits* is a load-time `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` —
which takes the whole module and every test that imports it, not just the line:

* **parameter properties** — `constructor(readonly kid: string)`. Declare the
  field and assign it. (Cost this package one red suite.)
* **`enum`** — use a union of string literals, or a frozen object.
* **`namespace`**, and decorators that emit.

**THE GENERATED SCHEMA IS TYPES ONLY, HERE.** `packages/db/schema.ts` is
reachable across the packages by a relative path and no workspace root is
needed — but only as `import type`. It declares `export enum VerificationStatus`
and the rest, and a VALUE import of any of them fails to load for the reason
above. Measured, not assumed. So a route that needs a status as a runtime value
declares it locally and is held to the database by a test, rather than importing
the generated one.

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
the suite needs no database, no network and no environment variable, and sits in
the pre-push fast subset.

The cost of that split is worth naming: **anything wired only in `main.ts` is
unverified by construction.** The sink was exactly that for one commit — the
library captured when handed one and the service handed it nothing, so the
reason was redacted from the body and recorded nowhere. Keep that file to
composition, and prefer moving any decision it makes down into a tested unit.
