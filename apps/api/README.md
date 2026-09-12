# `@mokawlon/api`

The Fastify service both front ends will talk to instead of the Firestore client
SDK. Two endpoints so far: `/health` and the JWKS key set.

```
npm test            # node --test over test/**/*.test.ts
npm run test:db     # the ones that need a schema (DATABASE_URL required)
npm run typecheck   # tsc --noEmit
npm run dev         # node --watch src/main.ts
```

**`npm test` does not run everything, and says so out loud.** The glob picks up
`contractors.db.test.ts`, which SKIPS — loudly, naming the reason — when
`DATABASE_URL` is unset, so a bare run reports 35 tests and 29 passing. Those
six are the only ones that put the real query in front of the real schema; the
other 29 hand it a fabricated row and would survive a renamed column without
blinking.

That count has now been stale three times in one day, each time because a
db-backed test joined the glob. The number a reader wants is not the total but
the SPLIT, and nothing recomputes it — so if you add a test here, this line is
part of the change.

They are not orphaned: they run in the CI database job, which has a migrated
schema, and in `pre-push` behind `MK_PREPUSH_DB=1`, which builds a database of
its own. But the line reading `api (health, JWKS) ok` on an ordinary push is
running 29 of 35, and a skipped check announces itself and is still read as a
pass — which is the most misleading kind of green there is.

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
the suite needs no database, no network and no environment variable, and sits in
the pre-push fast subset.

The cost of that split is worth naming: **anything wired only in `main.ts` is
unverified by construction.** The sink was exactly that for one commit — the
library captured when handed one and the service handed it nothing, so the
reason was redacted from the body and recorded nowhere. Keep that file to
composition, and prefer moving any decision it makes down into a tested unit.
