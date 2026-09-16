# Lessons

The committed half of step 7 (see [AGENTS.md](../AGENTS.md), "A feature is built
in batches"). A lesson lands here, where it gets the same peer audit as code, and
as a memory entry whose index line points at it, which is the half that survives
a clear. Findings belong in commit messages; this file is only for the
transferable shape of a mistake.

## 2026-09-15 — the batch/audit/clear protocol, audited by its own reviewers

Three lessons, each measured, each found by a reviewer auditing the protocol that
had just been written to govern them.

### "It arrives on its own" is a claim about a mechanism, measured per artefact

Not per directory. Three rounds, three placements, each one reasonable and each
one assumed rather than measured:

| round | the re-arming block was placed in | what the measurement said |
|---|---|---|
| 1 | root `AGENTS.md` | **never** arrives — zero attachments in a 121 MB session; every appearance of its text was an agent running `cat` |
| 2 | a file in the memory directory | only `MEMORY.md`'s **index** arrives — 54 lines of index against 8,247 behind it |
| 3 | one interlock promoted into the index | three of the four were still a hop away |

The asymmetry that makes it counter-intuitive: `webapp/AGENTS.md` **does**
arrive, and holds none of the protocol; the copy holding all of it never
arrives. Before anyone "syncs the two copies", note that the sync moves the
wrong thing.

The test is *what did a fresh context actually receive*, never *where did I put
it* — and a session cannot answer it about itself, because its own context was
assembled before the edit. "The file exists and says the right thing" is the
weaker claim and must never stand in for it.

### A criterion makes a set derivable; memory of the round makes it remembered

The placement rule was settled by round 3 and the **set** still came up short
every time, because each round it was re-derived from recall. Run the criterion
instead — *absence causes irreversible harm* — and item 7 returns four
interlocks, not the one that got promoted. The promoted one was the least
irreversible of the four: touching a dev container is recoverable in three
minutes; an attack on production, or production data in git history, is not.

Corollary on format: cramming four rules into one index line trades one failure
for another, because **a line nobody finishes reading is not guaranteed text
either**. The fix was structural — the interlocks got their own file and their
own line.

### A right instruction resting on an invented premise is invisible

`mk-pg`/55432 was reported as "the live owner DB". Nobody had established that.
What is established is narrower: it is `dev-up.sh`'s default container name, it
carries no ownership label, and every live session has declined to claim it —
and "not mine" is a different claim from "unowned", which is the only one a
session can make about someone else's container.

The reason it survived is the lesson: the operational instruction is identical
under both readings — never touch it — so nothing downstream behaved
differently and nothing exposed it. Carry the operational rule; do not upgrade
"unclaimed" into "owned" because the stronger word makes the rule sound better
founded. This matters most in documents written to be believed without
re-derivation, which is exactly where it happened.

### Why this file exists

Single-homing lessons in the memory directory failed twice over. That directory
is not a git repository — no history, no diff, no remote, no reviewer, and the
repo never names the path. And it had already failed in practice: a peer wrote a
three-table list into another peer's memory file, beside a correct
re-derivation query, **and the real number was nineteen**. It was caught only
because someone happened to run the query sitting next to it.

## 2026-09-16 — batch 1: the queries leave the API

Six lessons from the audit of moving the query modules into `backend/core`. The
first two are `mokawlon-2f`'s, the other four `mokawlon-e6`'s, each committed as
sent.

### A projection for comparing runs must carry the identity the change acts on

A refactor was verified by diffing per-test name+status lists before and after —
the right instinct, values rather than totals. But the lists carried no FILE
path, and 34 of 467 names are not unique, while the change being verified was
*moving files between packages*. A projection that drops the identity the change
operates on cannot see that change. Choose the projection after naming the
operation: for a move, file+name+status; for a rename, content hash; for a
behaviour change, the values.

### A 200 is not evidence that the right principal answered

An end-to-end test asserting a data route returns 200 is satisfied by pointing
the entrypoint at an RLS-exempt owner URL, which is the failure it exists to
prevent. Assert `current_user` in the same request. The general form: when a fix
has two halves — it works, and it works AS THE RIGHT PRINCIPAL — a test of the
first half goes green on the worst version of the second.

### A probe that does not travel the traffic's path can only report on itself

`backend/api/src/main.ts` built a pool and handed it to the health probe alone,
never to `buildServer`. Every read route opens `if (!deps.db) return 503`, and
every test supplies its own connection — so 23 routes were green in the suite,
none was served by the process, and `/health` answered `{"status":"ok",
"probes":{"db":{"ok":true}}}` throughout.

**Why:** the probe and the routes reached the database by DIFFERENT paths. A
check wired to its own dependency is not a weak check of the system; it is an
exact check of something else. It cannot fail for the reason you care about.

**How to apply:** a health check must consume the same handle the request path
consumes — here, `deps.db` rather than a privately captured pool. When a probe
and the thing it certifies are wired separately, the probe's greenness carries
no information about the thing. And note the suite could not catch this either:
every test injected a connection, so "all routes tested" and "no route reachable"
were true at once. Ask what the ENTRYPOINT passes, not what the tests pass.

### Layers of defence are not peers — rank them by blast radius

A response passes RLS (as the connecting role), then the query's column list,
then the route's response schema. Written as three layers in series they read as
equals. They are not:

    response schema wrong -> one extra FIELD on one route
    column list wrong     -> one extra COLUMN on one surface
    ROLE wrong            -> EVERY row RLS would have hidden, on EVERY surface:
                             soft-deleted, suspended, canary, unapproved, hidden,
                             and other people's private rows

**Why:** the role is not a third defence, it is the foundation the other two
stand on, and the only one whose failure is total rather than incremental. It is
also the only layer NOT VISIBLE IN THE CODE UNDER REVIEW — the column list and
the schema are in the module you are reading; the role is an environment
variable in another system. Most consequential, least reviewable.

**How to apply:** do not document the foundation, ASSERT it. Check `current_user`
at startup and refuse to boot if it is not the app role — a throw, not a warning.
`mokawlon_owner` is RLS-exempt and its URL is the first one `dev-up.sh` prints,
so the gap between "correct" and "publishes everything" is one variable, with the
health check still green. The same defect has already been caught once in a test,
where 4 of 5 "the app role may read them" assertions passed while connected as
`mokawlon_worker`; the remedy was the same, and belongs in the process too.

### Two defences in lockstep are one defence

The core modules each map row to response field by field, and the routes each
declare a response schema. For every PII field in all twenty modules, the two
name EXACTLY the same set — so the schema currently subtracts nothing.

**Why:** redundancy only protects you where the layers DIFFER. Identical layers
are not belt and braces; they are one belt described twice, and the description
invites the belief that a mistake in one would be caught by the other. It would
not: a field added to a mapper and not to the schema is the first case where
they diverge, and it is also the first case where anything notices.

**How to apply:** when documenting layered defences, say where they differ and
what each subtracts that the others do not. If the answer is "nothing", say that
— then a caller that skips the outer layer (a direct in-process caller that never
touches the serialiser) is losing nothing TODAY, which is a true and much more
useful statement than "it passes two defences". And test the inner layer on its
own output: an HTTP suite exercises both layers at once and can never show which
one held.

### A detector scanning source for a sensitive term matches its own documentation

Scanning the twenty modules for PII field names reported gaps in four files that
were all COMMENTS — these modules argue about phone numbers constantly ("The
phone is out because there is no phone here to publish"). The same fault had
already appeared in `contact-links.test.ts`, which went red on the comment
quoting the fallback it forbids.

**Why:** prose about a rule and a violation of the rule are the same bytes. A
source-level detector cannot tell a warning from the thing warned about.

**How to apply:** strip comments before scanning, and carry a CONTROL proving the
stripper keeps code and drops prose — assert that `contactPhone:` in a literal
survives and the same word in a `//` or `/* */` does not. Without that control a
clean run and a broken stripper look identical. And prefer the value over the
text where possible: a scan of what a page or mapper EMITS beats a scan of what
the source SAYS.

### A coverage gap in the import graph is not a coverage gap in what runs

A guard asserted every module was imported by some test; a label claimed every
query met a real schema; one module sat between them, and it was the only one
interpolating identifiers into SQL. Both statements were true and neither
implied the other. But measuring before fixing showed the module's three
branches were ALREADY exercised, through call paths that reach it incidentally —
so the finding was a missing assertion, not a missing test. Report an
import-graph gap as what it is: nothing asserts this, which is different from
nothing runs it. Then measure which one you have before deciding what to build.
(`mokawlon-2f`, revising its own first version after the measurement.)

### A classification rule is tested against the whole set, not the case that prompted it

`backend/core`'s "what belongs here" rule was written twice in one round and was
wrong both times, in opposite directions.

v1 said "imports nothing from fastify, pg, jose or the environment". Applied to
the 24 files, it admits `health.ts` — which imports nothing at all, takes
injected probes, and belongs in the API because it is the process's report on
itself rather than a read anyone renders.

v2 added "a read a front end asks for". Applied to the same 24, it excludes
`cursor.ts` (no database at all, imported by six core modules) and
`spec-filter.ts` (queries, but no route asks for it — three other core modules
do).

Both versions were derived from the cases in hand: v1 from the twenty that
moved, v2 from the one counterexample. Neither was applied to the whole set
until a reviewer did it, and each pass took one command.

**The rule: after writing a classification rule, run it over every member of
the population and check the output against where things actually sit.** A rule
that reproduces the existing partition is a rule; one that agrees with the
examples you wrote it from is a description of those examples. The cost is one
pass; the cost of skipping it is that the next person to add a module follows
the written rule and lands in the wrong package, correctly. (`mokawlon-3a`.)
