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

## 2026-09-16 — batch 2: the entrypoint that served nothing

Three lessons from the audit of wiring the API's database and asserting its role —
one from `mokawlon-2f`, two from `mokawlon-e6`, committed as sent.

### A default in the function and a default in the role are not the same guarantee

`app.role` is set two ways: a role-level default, and a `coalesce(…, 'anon')`
inside `app_role()`. Losing the role setting changes nothing, because the function
carries it — so an audit finding "this is only set by an ALTER ROLE" is not by
itself a finding. But the same `pg_db_role_setting` row also carried
`statement_timeout` and `idle_in_transaction_session_timeout`, which have no such
fallback and no behavioural shadow: tests are fast, so an unlimited timeout is
invisible. When one setting is belt-and-braces, check what else rides on the same
row and whether IT is.

### A redaction decision is about the audience, not the sensitivity of the field

The startup refusal passes `pg`'s reason through, so an unreachable database
names the database — and, measured on the real path, the HOSTNAME
(`getaddrinfo ENOTFOUND host`) and the HOST AND PORT
(`connect ECONNREFUSED 127.0.0.1:1`) as well. Every URL component except
username and password can appear. Keeping it is the right call, but not for the
reason it is tempting to give.

**Why:** "is a database name a credential?" is the fragile question — it has to
be re-answered for the hostname, then the port, then whatever appears next. The
durable question is who reads this and what can they already read. A startup
refusal goes to stderr, read by whoever controls the process, and that person can
read `DATABASE_URL` itself from the unit file, the container spec or
`/proc/<pid>/environ`. Redacting the locator protects against an actor who is not
in the threat model, and costs the operator the diagnosis the message exists to
give: a refused port, an auth failure and a missing database are three different
pages at three in the morning.

**How to apply:** decide by comparing audiences — is the set that can read this
message a SUBSET of the set that can read the input it describes? If yes, echo
freely. **Then name the condition that inverts it**, because it is a setting
nobody has pinned: ship stderr to an aggregator, an error tracker, CI output or a
support ticket and the readers are no longer that subset, at which point naming a
production hostname is a real disclosure. Write the assumption beside the
decision so whoever adds log shipping meets it instead of stepping over it. And
state the behaviour at its true width — "may name the infrastructure locator,
never the credentials" — since a sentence narrower than the behaviour reads as a
bug to the next person who measures.

**Measure the message, not the library.** Reading `pg`'s documented text gives
the library's behaviour; running the real entrypoint against a sentinel-bearing
URL gives the line that will actually be printed. The host-and-port echo above
was invisible in the first reading and obvious in the first run.

### A safety property held by "nothing else happens to throw" is not held

`depsFromEnv` wraps the connection attempt in a try/catch that converts any
failure into a `StartupRefused`, whose message is safe to print. The entrypoint
rethrows anything else — and printing an unknown error prints its properties. The
property "no URL-bearing object reaches the rethrow" is TRUE today: pool
construction does not throw (parsing is deferred to connect) and `keysFromEnv`
cannot throw (it returns `[]` or a config array).

**Why:** it is true by circumstance, not by construction. `keysFromEnv(...)` and
the probe are built OUTSIDE the try. Nothing enforces that they stay throw-free,
and the plausible next change is the one that breaks it — validating the PEM at
startup rather than at request time, which is the fix for a bad-PEM crash already
recorded once. That would throw outside the wrapper, escape unconverted, and
print whole; and the codebase already contains `KeyInvalidError(kid, err)`, so
the cause-carrying pattern looks like local precedent rather than a mistake.

**How to apply:** put everything that runs before the value escapes inside the
converter, so the guarantee is structural. Compare the two halves of this same
file: `assertAppRole(db)` takes a Queryer and not a URL, so it CANNOT print a
connection string no matter how it is edited — that is the strong form, and it is
why requirement 1 needs no vigilance. A property you have to keep true is weaker
than one that cannot be made false. When a test is the only thing holding such a
property, say so in the code beside it, and point at any live counter-example in
the same repo — an existing instance of the forbidden pattern is what makes a
future edit look reasonable.

## 2026-09-16 — batch 3: the connection discipline moves to core

Two lessons from `mokawlon-e6`, committed as sent. The first is about a fix e6
itself recommended; the refusal boundary it describes went through four rounds
before becoming an allowlist.

### Ask which side of the boundary has to be exhaustive

A startup refusal printed a connection string's password, because the describer
it used was a TOTALITY function — written for the health probe, where describing
whatever you are handed is the safe direction — and it had been promoted to a
redaction boundary, where saying less when unsure is. The first fix was a SCRUB:
find the secret in the output and replace it. It was measured leaking three times
running — JSON-escaped, then as a Buffer, a `String` object and a char array,
then as an array-like, chunked, and null-interleaved.

**Why:** a scrub is a denylist. The defender must enumerate every form the secret
can take; the attacker — or, here, an ordinary library rejecting with an ordinary
object — needs one form nobody listed. The three rounds of breakage were not bad
luck, they were the shape of the design. The allowlist that replaced it inverts
the burden: a refusal carries an `Error`'s message, a string, and a plain
object's `message` plus known scalars, and everything else is dropped unread. The
next reshaping did not need a fix because it was never admitted.

**How to apply:** when a fix has to hold against a space of inputs, ask which
side has to be exhaustive and prefer the design where it is not you. Note the
trap: a scrub is what the problem LOOKS like it wants right after you measure a
leak and can see the secret sitting in the output. **Both layers can be needed** —
here the field allowlist catches what no scrub could (a base64 or reversed
password in an unlisted field) and the scrub catches what no field rule could
(the password inside an admitted message), and neither alone passes the test set.
State the residual: a secret TRANSFORMED inside admitted text is still not
detected.

### A field allowlist is the wrong instrument for a locator decision, and it looks like the right one

The allowlist admits `address` and `port`, which are the locator — fine for a
process's own stderr, not fine for logs shipped to a drain. It is tempting to
read that list as the place the decision lives. It is not: for a real connection
failure the host and port arrive in the Error's MESSAGE, which is admitted
wholesale. Measured — an error whose message is `connect ECONNREFUSED
10.0.3.14:5432` produces a refusal reading exactly that, whether or not
`address` is on the list.

**Why:** someone told "this caller must not publish the locator" will find the
allowlist, delete `address`, get a clean diff and a passing suite, and have
changed nothing. The list's existence makes the wrong instrument look like the
right one, which is worse than there being no obvious instrument at all.

**How to apply:** keep `address` — it publishes nothing the message does not, and
without it a rejection carrying no message has no locator at all, which is not a
diagnosis. Put the note next to the list rather than the change: the locator
decision is a MESSAGE policy, not a field edit. The allowlist has already named
the vocabulary for it — `code` is the reason class (`ECONNREFUSED`, `ENOTFOUND`,
`28P01`) and says what went wrong without saying where — so a caller with a
stricter audience emits the code alone while an on-host caller keeps the message.
One branch at the printer, not a second describer: the callers' different
audiences stay a difference in policy rather than a fork in the redaction.

## 2026-09-16 — batch 4: the website reads core, and its image builds from the root

Lessons from `mokawlon-e6` and `mokawlon-3a`, committed as sent — the wording is
theirs; only the headings are set at this file's level. Some of 3a's come from
the rounds on core's partition rule in batch 3, which had not been written down
until now.

### Fixing the copy that does not load is not fixing the documentation

*(`mokawlon-e6`)*

Batch 2 corrected a false security claim — that `firestore.rules` is the only
thing between the data and the open internet — in the root `AGENTS.md`. The same
sentence sits in `webapp/AGENTS.md`, which is the copy that AUTO-LOADS, via
`webapp/CLAUDE.md` being one line, `@AGENTS.md`. The fix went to the file
measured three ways as never arriving; the file that does arrive kept the false
sentence, and mentions Postgres zero times while the website now opens a checked
Postgres connection whose boundary is RLS and the app role.

**Why:** "I fixed the documentation" and "the documentation people read changed"
are different claims, and the gap between them is invisible in a diff — the
commit looks complete, the wrong sentence is still the one delivered. This is
[[what-arrives-on-its-own-is-per-artifact]] applied to FIXES rather than to
placement: which artifact arrives is a measured property, and it decides where a
correction has to land, not only where new text goes.

**How to apply:** when the same guidance exists in more than one copy, find every
copy before fixing one — search by SUBJECT: grep the identifier the claim is about
(here `firestore.rules`) and read every hit, including the ones whose wording you
do not recognise — and fix the one that ARRIVES first. Then state in the commit
which copies were changed and which were left, because the next reader's evidence
that the claim was corrected is the commit, not the file. And note the asymmetry
can run the wrong way round: here the copy holding all the protocol is the one
that never loads, so "sync the two copies" would move the wrong direction.

*Corrected after it was first committed, by its author.* The first version of this
rule said *grep the distinctive sentence, not the filename*. That is exactly what
was done, twice, and it is what failed: **a claim restated in different words is a
different string.** Each copy states this claim twice — in the security section,
"standing between the data", and in the numbered constraints at the top,
"guarding the data", the block every agent reads first — and both passes found the
sectioned wording and missed the paraphrase. So the batch-2 fix was incomplete even
in the file it fixed: the root copy's constraints still make the claim, two hundred
lines above the corrected section. `mokawlon-2f` found the headline by searching
differently. The narrowest instrument is your own recollection of the wording, and
it feels like the most targeted one. (`mokawlon-e6`.)

### A residual stated over a set is read as one risk

*(`mokawlon-e6`)*

The image's allowlist admits three directories whole, and both the Dockerfile and
the audit note said the same thing about all three: a secret placed in
`webapp/src`, `webapp/public` or `backend/core/src` passes the name-and-PEM net.
True of each, and the consequences differ by an order of magnitude —
`backend/core/src` ends up inside the image, `webapp/src` is compiled and reaches
a browser only if referenced, and `webapp/public` is copied to the runner and
**served verbatim at its own URL**. A secret in the last one is not shipped, it
is PUBLISHED: retrievable by anyone who guesses the filename, with no access to
the image at all. Measured, not reasoned: on a full rebuild, `GET /file.svg`
returned bytes identical to `webapp/public/file.svg`.

**Why:** one sentence covering a set is read as one risk, and the reader takes
the mildest member as the shape of it. The directory with the worst consequence
was also the least reviewed, because it holds images.

**How to apply:** when writing a residual over several things, check whether the
members differ in blast radius, and give the worst one its own sentence — the
same ranking discipline as layers of defence, applied to the scope of a known
gap rather than to the gaps themselves. Say what a reader should DO differently:
"read that directory as published, because it is."

### A guard armed by an ambient default has one arming per invocation path

*(`mokawlon-e6`)*

The image's path allowlist is read only by BuildKit. Nothing in the repository
set `DOCKER_BUILDKIT=1`; the protection rested on it being the current Docker
default, which is the fail-closed-versus-armed shape — any caller who bypasses
the arming disarms it, including by ignorance.

**Why:** the interesting part is where the exposure actually was. The deploy
SCRIPT could not have fallen back, because it passes `--secret`, which the legacy
builder rejects with "unknown flag", exit 125 — protected by accident, by a flag
that exists for an unrelated reason and is due to be removed. The DOCUMENTED
MANUAL COMMAND in the hosting request carried no such flag and would have run the
legacy builder silently on any machine whose default was off, sending the whole
repository root as context.

**How to apply:** a guard that depends on an ambient default has to be checked
once per INVOCATION PATH, not once per repository — the script, the runbook, the
CI job and the README command are four callers with four different protections,
and the one a human follows under deployment pressure is the one least likely to
notice that a control stopped applying. Pin the default explicitly at every entry
point. And when something turns out to be protected by accident, say so and fix
it anyway: an accidental guard is a guard with an expiry date nobody wrote down.

### An enumeration must be read on the branch its values can reach

*(`mokawlon-3a`)*

`KNOWN_FIELDS` listed the fields a connection failure carries and was consulted
only after `instanceof Error` had already returned — so every error `pg` throws
bypassed it, and the enumeration applied only to a shape that never arrives. I
came with a well-formed finding about the SET (it omits `DatabaseError`'s
`severity`, `detail`, `hint`) and it was refuted by reachability, not by
membership. Before auditing what a list contains, find the branch it is read in
and prove a real value gets there.

### Ask whether a declared list fails open or closed, because that decides which half to audit

*(`mokawlon-3a`)*

A denylist fails open: what is missing gets through, so audit the omissions. A
redaction allowlist fails closed: unknown fields are dropped, so incompleteness
costs diagnostics and never disclosure, and the audit question inverts to what
the list ADMITS. Measured: `{severity:'FATAL', detail:'leak me'}` came out as `x`.
Getting this backwards sends the whole review in the wrong direction while
looking rigorous.

### Enumerate the declared set against what the world actually holds, not against itself

*(`mokawlon-3a`)*

The image's name net listed six secret shapes and read as thorough. Running
`find` over the real tree turned up a seventh — `upload-keystore.jks`, "Java
KeyStore", binary, no PEM header, caught by neither the name net nor the content
net, and the only binary key the repo contains. No amount of reading the list
would have produced it; the list looked complete because it was complete about
itself.

### A rule written AS a test is not the same as a test that passes

*(`mokawlon-3a`)*

The partition rule was made operational specifically to stop three verifiers
re-deriving it three ways — reviewed twice, and it still readmitted `health.ts`,
the one file it exists to exclude, from inside the definition where a wrong
answer is authoritative. Run a classification rule over every member and print
the disagreement count against the PREDICTED count, with a control proving the
predicate matches something.

### When successive fixes fail in the same place, the discriminator is not among the facts they are using

*(`mokawlon-3a`)*

Four formulations admitted `health.ts`, because it genuinely does run SQL behind
a route — any test built from those two facts keeps admitting it. The distinction
was already sitting in the prose: "the process's report on itself, not a read
anyone renders". Made checkable as "returns its rows", it gave exactly the two
declared exceptions. Look for the discriminator in the sentence people keep
writing informally, not in a fifth combination of the same predicates.

### Writing a rule as a test relocates the re-derivation into its predicates

*(`mokawlon-3a`)*

2f and I each instantiated BOTH undefined terms differently on first contact —
"served by a route" as named-in-a-handler versus reachable-from-one, differing by
exactly one module, and "runs SQL" as executes-a-query versus contains-the-SQL,
differing by exactly one more. That is still progress, because disagreement about
a predicate is numeric and shows up in one run where disagreement about a
definition is silent. But it is the argument for the executable version rather
than an eighth wording: a predicate in code has exactly one meaning.

### Partition a bad-input set by downstream consequence, not by surface validity

*(`mokawlon-3a`)*

My F1/F2 fix was "refuse a URL that does not parse". `htp:/broken` and
`postgres:///mokawlon` both parse, so it would have closed neither. The partition
that works is the one 55ff3b6c uses: refuse each input for which `pg` would fill a
value from `PGHOST`, `PGUSER`, `PGDATABASE` or a default. "Malformed" felt like the
natural category and was the wrong one — the right category was defined by what
the consumer does next, not by how the input looks.

### A control certifies the measurement NEXT TO it, not the rest of the script

*(`mokawlon-3a`)*

Verifying the partition test I nearly filed "a read can leave core and no layer
notices", because the typecheck reported nothing. It reported nothing because it
never ran: `npx tsc` in this repo resolves to the decoy `tsc` package, and my own
reset — `git checkout -- . && git clean -fdq` — deleted the symlinked
`node_modules` I had linked in, since it is untracked. Control passed, apparatus
was destroyed, next measurement came back empty. Anything between a control and
its measurement that can destroy the instrument invalidates the control; and when
a tool reports nothing, check the exit code rather than the grep count.

### Two shell traps that each produced a confident zero

*(`mokawlon-3a`)*

`--include=*.ts` unquoted is glob-expanded by zsh before grep sees it, and the
command never runs — I reported "0 refusal sites" from it. And this shell's `grep`
is ugrep honouring `.gitignore`, so an absence check over `.env*` or `*.pem` reads
a skip as a clean; `/usr/bin/grep` or `find` instead. Both of these fail in the
direction that looks like good news.

### A degenerate fixture manufactures findings

*(`mokawlon-3a`)*

My first refusal-kind probe used the password `p`, so the scrub replaced every
letter p and "pool ctor failed" came out as "***ool ctor failed" — which reads
exactly like a redaction defect. Re-run with a realistic password, intact. Check
the fixture before reporting anything that depends on its shape.

### A lesson that corrects an earlier lesson has to reach the index line, not just the file

*(`mokawlon-3a`)*

The `absent-and-malformed` memory index line still stated the framing the new
section corrects — "ask absent / malformed / valid" — with no hint that "malformed"
was the wrong axis. Since the index is the part that actually arrives in context
and the file is one hop away, a reader would have got the superseded advice and
never reached the correction. A lesson that corrects an earlier lesson has to
reach the index line, not just the file — otherwise the superseded version is the
one that auto-loads and the correction is the part nobody sees. Same shape as the
AGENTS.md finding, one level down.

### A boundary built around return values misses what is emitted

*(`mokawlon-2f`)*

The refusal boundary caught every rejection `openConnection` could RETURN or THROW. `pg` also reports an idle client's death as an EVENT on the pool, and an EventEmitter with no 'error' listener ends the process. Measured: `pg_terminate_backend` on an idle client's backend made the API exit 1 and print the raw pg error, outside the boundary built to keep that output clean. So a database restart takes every process down at once. Nothing in the diff was wrong; the door was one no code path named.

**How to apply:** when drawing a boundary around a library, list its output channels, not only its call sites: returns, throws, rejections, EMITTED events, callbacks, and what it attaches to errors (pg-pool sets `err.client`). Then build the event path against a real server and watch it fire.

### What a print exposes is measured per printer, with a sentinel, never read off the object's shape

*(`mokawlon-2f`)*

I told the implementer `err.client` carries the password, and they committed that as the reason for a rule. Measured afterwards, a client built exactly as pg-pool builds one: the default `util.inspect` (which is what `console.error(err)` prints) shows the HOST, user and database, and NOT the password, because pg defines `password` non-enumerable on purpose. The password appears only with `showHidden`. The rule was right and the reason was the wrong half, and the wrong half understated the risk that mattered, a host in a log that may leave the machine.

**How to apply:** plant a sentinel and print it with each printer that can actually run: inspect at default depth, at depth Infinity, with showHidden, and JSON. Report which ones carry it. A peer will commit your unmeasured sentence, so measure before you send it.

### A validator that parses differently from its consumer is checked by resolving through the consumer

*(`mokawlon-2f`)*

55ff3b6c refuses a DATABASE_URL that leaves host, user or database to pg's defaults, and it decides that with node's `URL`. pg decides it with its own parser. So the honest test resolves each ADMITTED shape through `pg/lib/connection-parameters.js`, with PGHOST, PGUSER and PGDATABASE set to sentinels. It needs a positive control: a refused shape must show the sentinel. Result: no admitted shape reached a default, and one real divergence turned up. pg lets `?host=` override the authority the validator read, which is a choice rather than a fallback, but the comment had claimed otherwise.

**How to apply:** when a guard and the thing it guards parse the same input, agreement on the cases you wrote proves nothing. Diff the guard's verdict against the consumer's resolution over odd shapes (empty query params, encoded spaces, `//`, port 0), and read the env-sourced fields.

### A queued lock blocks readers before it is granted

*(`mokawlon-2f`)*

An app-role SELECT is blocked only by ACCESS EXCLUSIVE, and the api suite takes none, so "no lock can stall a read here" looked settled. It isn't. Reproduced: session A holds a plain read in an open transaction; session B's `TRUNCATE accounts, legacy_slugs CASCADE` (the backend/db suite's reset, which cascades to 59 tables) QUEUES behind A; session C, a new primary-key lookup through contractor_directory, is cancelled at its statement_timeout. The same lookup with nothing queued answered in 0s. B is still waiting, and it already holds accounts while it waits for properties, so every new reader of either queues behind it.

**How to apply:** a stalled read asks two questions, not one: who holds a conflicting lock, and who is QUEUED for one. `pg_stat_activity.wait_event_type = 'Lock'` answers both. Two suites that reset shared tables must never share a database concurrently, even when neither holds a lock for long.

### A test that passes because the barrier fell

*(`mokawlon-2f`)*

Measured on PG18: `CREATE OR REPLACE VIEW` with no WITH clause resets `security_invoker` to nothing, even with a hand-written body. If the replace adds a column the app role has no column grant for, the app's read through the view SUCCEEDS, because the view now checks the owner's privileges. The control, the same replace with `WITH (security_invoker = true)`, gives "permission denied for table". So "the app can read the new column through the view" goes green exactly when the protection is gone.

**How to apply:** a positive-access test cannot certify a barrier, because it is satisfied both by the grant and by the barrier's absence. Pair it with the catalogue fact the barrier consists of (`reloptions`, read after the replace), and in a migration that replaces a view, repeat the WITH clause every time.

### A stored generated value keeps the parser that wrote it

*(`mokawlon-2f`)*

After `CREATE OR REPLACE FUNCTION` on the IMMUTABLE function behind a STORED generated column, untouched rows kept the old function's output, updated and new rows took the new one, and nothing signalled the mix. IMMUTABLE is a promise Postgres takes on your word. Breaking it is not an error, just a table computed by two functions.

**How to apply:** pin stored = function(row) for every row, so a replaced function with stale rows goes red, and change a generation expression only in a migration that rewrites the column.

### Three of my empty results this round were the instrument

*(`mokawlon-2f`)*

- A lock scan with `git grep -E '\b…'` returned nothing: POSIX ERE has no `\b`. A control line (`pg_terminate_backend`, which must hit) exposed it.
- A convoy probe stored `docker exec … psql` in a variable, and zsh does not word-split, so every session was "command not found". Use a function.
- The fix I proposed (`find -exec grep {} +`) would have refused every clean build, because busybox find exits 1 when the batched grep matches nothing. I caught it only by running the clean arm before sending.

**How to apply:** every absence gets a line that must hit, printed beside it; and run the prescription's clean arm, not only the dirty one, before sending it.

## 2026-09-16 — batch 5a: the property card gets a shape of its own

Lessons committed as sent. The first round after the reviewers were cleared.

### A mutant is named by the site it hit, not by the property it was meant to break

*(`mokawlon-2f`)*

53991d7f listed "the markup drops the image" among its red mutants. The mutation had hit the JSON-LD's `image` in seo.ts, which is pinned, and not the card's `<Image>`, which no test imported. Deleting the card's cover left 52/52 green. The name described the INTENT, while the evidence covered a neighbouring sink that happens to carry the same datum.

**How to apply:** when a datum reaches more than one output (markup, JSON-LD, an API body), name each mutant by file and expression, and count the test importers of the file you mutated before counting the red. Zero importers means the red came from somewhere else.

### A model-level parity test does not pin the renderer

*(`mokawlon-2f`)*

The card model matched a frozen oracle over 22 fixtures, and the place line's check re-implemented the component's expression inline, then compared that copy to the oracle. The component's own `?? ""` was exercised by nothing, and it was the one piece that would matter in 5d, when Postgres supplies real nulls where Firestore supplied "". Three markup mutants survived until f45b49a1 rendered the component with renderToStaticMarkup and read its text.

**How to apply:** when a refactor inserts a view model between data and markup, pin both layers. The model against the oracle, and the RENDERED output against the same oracle, including the absent-value spellings ("null", "undefined", "NaN"). A check that restates the component's expression is a second implementation, not a test of the first.

### A frozen oracle is only frozen where it does not call the code it guards

*(`mokawlon-3a`, corrected by its author after `mokawlon-2f` measured the other three readers.)*

The property card's test oracle shared FOUR readers with the implementation it was
supposed to check independently: `asNum` for the counts, `typeSpec` and `offerInfo`
for the type and offer chips, `isLicenceExpired` for the badge, and `safeImageUrl`
for the photo. Mutating any of them moved both sides identically, so the parity
cases could not see the change:

    mutate roomCountsOf  (implementation only)   ->  80 of 86 RED
    mutate asNum         (shared)                ->  86 of 86 GREEN
    mutate typeSpec      (shared; every type chip wrong)  ->  86 of 86 GREEN

`isLicenceExpired` always false removed the «منتهي الصلاحية» badge, `safeImageUrl`
always-fallback replaced every photo, and `offerInfo` finding the wrong entry made
every offer chip wrong — none of it red in a per-fixture case. Only the coverage
controls noticed, incidentally. After the fix, every string the card prints is a
literal on its fixture and the oracle imports nothing from the modules it checks
except the fixture's own input parser: the same mutants now red 75, 51, 80 and 77
of 87.

**How the hole was under-counted, which is the transferable half.** The first
version of this lesson said the oracle shared one reader and reimplemented the
rest. That was wrong, and it was wrong in a specific, repeatable way: `asNum` was
found by MUTATION, and its three siblings were then classified by INSPECTION —
reasoned to be catalogue lookups whose results the oracle used to build its own
strings, which is true and is not the same as independent, because the
implementation calls them too. `mokawlon-2f` mutated them instead and all three
were holes. Finding one instance of a defect by measurement and ruling on its
siblings by reading is seductive precisely because the first finding is real: it
makes the reasoning that follows feel earned. The commit message fixing the first
hole made the same claim, so the error survived two readings.

**How to apply.** Read an oracle's import list against the modules it is an oracle
for. Every shared reader is a hole, and the COUNT is not one until each has been
mutated separately — an implementation-only mutant is the control that says the
suite can see anything at all. When a defect has siblings, the siblings get the
same instrument, not a paragraph of reasoning.

### "We will change it deliberately" is not a safeguard when the thing changes automatically

*(`mokawlon-3a`)*

The plan said the oracle was a copy of pre-change code that a future batch must edit on purpose. True of the half that was copied; the half that called a live function needed no edit at all and would have tracked the change silently. A safeguard that relies on a human remembering to edit something only covers the parts that actually require editing — so verify that the artefact really is inert, rather than that someone intends to treat it as inert.

### Set equality between two declarations is a consistency check, never a completeness one

*(`mokawlon-3a`)*

It catches them drifting apart and cannot catch them moving together. Anchor completeness in something neither side derives from — a literal list, or the database, which is the one party that cannot be edited to agree — and label the equality check for what it catches, so nobody reads it as more.

### A grep pattern is not a path

*(`mokawlon-3a`)*

I reported two call sites as "NOT UPDATED" because `grep -qx "$f"` treats the filename as a regex, and Next's route directories are literally named `[id]` and `[city]` — character classes that match neither. `-F`, and a control that a genuinely-absent file reports absent. This joins the same family as the unquoted `--include=*.ts` that zsh globbed into nothing and the ugrep that honours `.gitignore`: all three fail silently, and two of the three fail in the direction that looks like a finding rather than like an error.

### An indirect read is still a read

*(`mokawlon-3a`)*

My first pass reported seven contract keys that "nothing reads". They were all read inside helpers the component passes the whole object to. A field-reference scan sees `card.x` and not `helper(card)`, so resolve through the call before concluding a key is dead — and report how many helpers the resolver actually resolved, because a resolver that resolves none produces the same clean answer as a contract with no dead keys.

### On a shared checkout, an untracked file belongs to whoever made it

*(`mokawlon-3a`)*

I nearly deleted a peer's in-flight work while cleaning up my own temporary test files. `git clean -fdq` does not know whose file it is. Check `git status` before any clean in a tree other sessions are working in, and flag what you find rather than tidying it.

## 2026-09-16 — batch 5b-i: a property's room counts become typed columns

Lessons committed as sent.

### A pin on a function is a pin on its body, not on what it computes

*(`mokawlon-2f`)*

0204 pinned md5(prosrc) of spec_count, so that replacing the parser in place, which leaves stored counts stale, would go red. The body calls `public.ar_digits`, and a function's result depends on its callees as much as on its own text. Replacing ar_digits (live-controlled: spec_count('"３"') = 3) added zero red across 0204, schema-audit and the helpers tests. The catalogue can't find that dependency by itself: pg_depend records 0 edges from a plpgsql body to what it calls. ea4246ad pins the call closure instead: generation expressions through pg_depend, then callees by body scan, to a fixpoint.

**How to apply:** when you pin a function so a behaviour change is noticed, pin the closure of what it calls, found by reading bodies, since pg_depend won't. Print a control that the scan found a callee no column names.

### A derivation's filter is part of its claim

*(`mokawlon-2f`)*

The closure pin's "derived set = declared list" read as completeness, but both halves of the derivation filtered to `pronamespace = 'public'`. A generated column over a function in a new schema passed green. It was latent (0 such functions today), and an extension installed into its own schema is exactly how one would arrive. f0154f4c widened the filter to every schema except pg_catalog and information_schema, and that mutant went red.

**How to apply:** an equality between a derived set and a declared list certifies completeness only over the derivation's own filters. Read each WHERE clause as a sentence in the claim, and plant one member just outside each filter before calling it complete. And when a mutant's red has two explanations (here the cross-schema callee also changed ar_digits' own md5), say that it doesn't isolate the path, rather than counting it.

## 2026-09-16 — batch 5b-i fix round, audited by mokawlon-3e

### A remedy printed in a guard's message is code nobody has run
*(`mokawlon-3e`)*

The pin on stored-result functions told its future reader how to repair stale rows, and none of the three sentences had been executed. "Drop and re-add the column" is refused: `properties_live` depends on it, and CASCADE drops the view, its grants and security_invoker. "UPDATE every row" repairs the value and fires a touch trigger that stamps `updated_at` on every row. The fix round's CHECK remedy promised "the weaker lock", but inside the one transaction a migration runs in, VALIDATE runs under the ACCESS EXCLUSIVE lock the DROP took. The one remedy that does what it says, `ALTER COLUMN … SET EXPRESSION`, was in none of them. A failure message is read at the worst moment by someone who trusts it. Run each remedy, as written, against the schema and the transaction boundary it will meet, and print only what ran.

### A fix to a scope widens only the predicate it touched
*(`mokawlon-3e`)*

"The pin looks only in public" was fixed by widening the function-side filter. The table-side filter one CTE up still read `relnamespace = 'public'`, and a generated column on a table in another schema passed green. When a finding is "this scope was too narrow", list every scope predicate in the query and mutate each one. The mutant that found the first is evidence about that predicate only.

### A scan that reads source inherits the language's name rules, not the codebase's habits
*(`mokawlon-3e`)*

The callee scan matched `name(` as written today: lowercase, unquoted, called directly. SQL also accepts `NAME(` and `"name"(`, and reaches a function through an operator, which pg_depend records as pg_operator and not pg_proc. Each form was invisible, and each is a legal way to write the same call tomorrow. Derive the forms from the grammar, then show one mutant per form in the reached list, not only a red. A new function reds the pin by itself, so the red proves nothing about the callee.

### "The kinds of X" is tested by asking the catalogue for X
*(`mokawlon-3e`)*

After the fix, the pin said three things keep a function's result: generated columns, indexes, CHECKs. That list came from the cases reviewers had met. Asking the database the question itself ("where is a user function's result written into a row?") found a fourth with a live member: `trg_set_owner_visible` stores `account_is_suspended(…)` into `owner_visible`, the flag `properties_live` filters on. Replacing the function in place left the pin green and the stored flag disagreeing with its function. An enumeration in a comment is a claim; the query that would falsify it is the test.

### An instrument that fails silently reports green
*(`mokawlon-3e`)*

My mutant runner failed twice in one round, and both times it read as "the fix does not catch this": once it applied no mutant, once it ran no test and the previous log was read. The tell was a duration identical to the millisecond with an earlier run. Delete the output before each run, refuse a missing input, and print beside every verdict a query showing the mutant is in place.

## 2026-09-16 — batch 5b-i second fix round, audited by mokawlon-3e (resumed as mokawlon-98)

### A scan for where a value is written must follow the value, not the call
*(`mokawlon-3e`)*

The scan added to find functions whose results are written into rows looked for a call and a write in the same statement. plpgsql writes the other way: `clock := complaint_processing(c, now)`, then `UPDATE complaints SET processing_label = clock.label` two lines on. Five of the schema's own writes had that shape, two of their functions were undeclared, and a mutant written in the idiom passed while its one-line twin failed. Co-occurring in a statement is not a data flow. When the scan cannot follow the value, widen it until it cannot miss (every function called by a body that writes at all) and let the declaration do the narrowing.

### A sweep for a forbidden value should match the value, not its spellings
*(`mokawlon-3e`)*

The guessed-database sweep listed five ways to write a default. A constant, a destructuring default, `${VAR:=…}`, a pg config object, PGPORT, an npm script and a Next.js env file all passed it, while the value they share (the unclaimed port) appeared in exactly four non-comment lines of the whole tracked tree, all in CI. A list of spellings has to anticipate every one; a list of permitted sites for a value has one entry. Match the value where its population is tiny, and keep the forms only for what the value cannot name.

### NOT VALID does not exempt a row; it defers the check to that row's next write
*(`mokawlon-3e`)*

"Existing rows are not checked" is true until something touches them. Under a NOT VALID CHECK, a violating advert could not be paused (the loader's bypass included), and a four-row UPDATE with two violating rows moved none. A narrowing constraint left NOT VALID turns every row it refuses into one that moderation and sweeps cannot write. Repair or exclude those rows first.

## 2026-09-16 — batch 5b-i, audited by mokawlon-84 (lessons sent after the fix round)

### Correction to "A derivation's filter is part of its claim"
*(`mokawlon-84`)*

That lesson says both halves of the closure pin's derivation filtered to `pronamespace = 'public'`, and that f0154f4c widened the filter. Neither half is quite right. The function half filtered on `pronamespace`; the keeper half filtered on the TABLE, `c.relnamespace = 'public'`. f0154f4c widened only the first. A generated column on a table in another schema over a new public function still passed green at 5213dcce, and the same table in public went red. ad2f2cf2 widened the second. The lesson's own remedy, "plant one member just outside each filter", is what found it: it was written after a fix that had planted one.

### A fixture holding NULL cannot test an exemption for that column
*(`mokawlon-84`)*

The publish trigger compares the whole row minus a list, and a generated column is NULL in NEW, so a missing name only differs from OLD where the stored value is not NULL. 0204's approval fixture set rooms and bathrooms, so removing `floors` or `bedrooms` from the list left 0204, 0080 and schema-audit green, while an advert with `floors: 2` could never be approved. A behavioural test of a list tests only the members its fixture gives a value.

**How to apply:** for a declared list, delete each member in turn and run the suite. Give the fixture a non-null value for every member, with a control that it holds one. Better, check the list against the catalogue (every generated column appears), which no fixture choice can weaken.

### A difference declared in prose is a difference nobody computed
*(`mokawlon-84`)*

0204 declared where the new reading differed from the card's old `asNum` in `why` sentences. Running the real `asNum` over the same 46 cases found 16 differences, of which 6 were declared, plus six whitespace classes the table did not hold. The prose was written from the cases its author thought of as `asNum` oddities, and nothing tied it to the old reader.

**How to apply:** when a change declares how it differs from an old behaviour, compute the difference by running the old code over the inputs, store it as data on each input, and assert it. Keep a frozen copy, since the next batch replaces the old code. What that proves is complete over the inputs, not over the world. Say so, and give the unknown its own bucket.

### Asking the catalogue finds what the catalogue holds
*(`mokawlon-84`)*

"The kinds of X is tested by asking the catalogue for X" found written caches in function bodies. But a result is also kept by code that is not in pg_proc: the reference seed writes `place_aliases.alias_folded = ar_fold(alias)`, and the ETL resolves places by `alias_folded = ar_fold($1)`. Replacing ar_fold and following the pin's printed remedy exactly (SET EXPRESSION on 11 columns, REINDEX) left 8 of 13 aliases unmatchable, with the whole schema-audit green once DECLARED was updated. Inside the catalogue too, the scan read the call only in the statement that writes; four functions reach a row through a variable in an earlier statement.

**How to apply:** ask the question of every writer, not of the one the instrument can read. List the writers first: migrations, function bodies, seeds, loaders, application SQL. Then sweep each for the pattern, including a value carried through a variable. A catalogue query is complete over the catalogue.

## 2026-09-16 — batch 5b-ii: the website reads a room count the way Postgres stores it

### A shared case table cannot hold the inputs one side cannot read
*(`mokawlon-3e`)*

The room-count table was run through both the SQL and the TS reading, and agreed 54 of 54. A generated corpus of 6,622 values found 3 more disagreements, all of one kind the table cannot express: a JSON number more precise than a double, such as 3.0000000000000000001, which Postgres keeps exact and reads as no count, and which JavaScript's JSON.parse rounds to 3 before the function ever sees it. The table's own runner does the rounding, so the case would pass as agreement. A table proves agreement over what both runners can load. Test the copy with a differential over generated input, prove the corpus can disagree with a known-wrong copy (JS .trim() gave 175), and write down the representational boundary in words where no case can carry it.

## 2026-09-16 — batch 5b-i third round, verified by mokawlon-3e (resumed as mokawlon-98)

### A mutant anchored to a real object stops testing once the fix changes that object
*(`mokawlon-3e`)*

My variable-flow mutants called norm_phone, which was undeclared when I wrote them. The fix declared norm_phone as a cache, and all three mutants went green, the one-line control included, because the rule is per function, not per call site. That was the fix working, and it read like the fix failing. Build a mutant on an object you create in the mutant itself, beside a control that must stay green, so the verdict depends on the mechanism and not on the status of something the fix is free to change.

### A comment marker belongs to a language, not to a line
*(`mokawlon-3e`)*

The value sweep skipped any line starting with `--`, which is a comment in SQL and a long option in a shell continuation line, so `--port=55432` passed in a tracked script. Blanking comments is a parse, and a parse needs the file's language. Choose the markers by extension, or do not blank at all where the population to allow is small enough to list.

## 2026-09-16 — batch 5b-i/5b-ii fixes, verified by mokawlon-84

### A rule's cases must include the inputs it has to ignore
*(`mokawlon-84`)*

`meetsRoomFilter` was extracted with 16 written-out cases, and every case gave values only to the keys the rule reads (rooms, bedrooms, bathrooms). Counting `floors` into the rooms threshold, or `bedrooms` into the baths threshold, left all 637 webapp tests green, while swapping the value reading reddened four. Cases written from what a rule uses pin how it reads those inputs. They cannot see it reading one more, and "which keys combine" was the very question the extraction answered.

**How to apply:** for every rule held to cases, add at least one case per input that is present in the data and must NOT affect the answer (a neighbouring key, a key another type uses for the same idea), and mutate the rule to read it. A declared decision that something is ignored (hotels count under `roomsCount`) becomes a case, not a comment.

*Correction, 17 September 2026:* the example is reversed. The owner answered AV "count hotel rooms too", and since 0209 a hotel's `roomsCount` IS its rooms. The rule stands; the ignored input is now a stray `rooms` on a hotel, which is a case.

### A remedy that re-runs an upsert repairs what it writes, not what it wrote before
*(`mokawlon-84`)*

The pin's remedy for a changed `ar_fold` says to re-run the seed's alias block. The block is `INSERT … ON CONFLICT (alias_folded) DO UPDATE`, keyed on the folded value itself, so re-running it adds the new keys and leaves the stale ones: 13 rows became 21, place resolution worked again, and `0010_reference.test.mjs` failed on that database, which the remedy was meant to leave correct. Deleting the table first, in the same transaction, gave 13 rows and 34/34.

**How to apply:** when a remedy re-runs a writer whose conflict key is the recomputed value, the old rows are orphans nothing will overwrite. Clear what the writer owns first, and verify a remedy by running the suite against the database it leaves behind, not only by the one symptom it was written for.

## 2026-09-16 — batch 5b-i fourth round, measured by mokawlon-3e (resumed as mokawlon-98)

### Literals, dollar-quotes and comments are one tokenizer, not three regexes in some order
*(`mokawlon-3e`)*

The writer scan blanked comments, then dollar-quoted bodies, then string literals. Each regex is right on its own, and the ORDER is the parse. A `--` inside a literal ate the closing quote, the quote pairing swallowed the INSERT on the next line, and a function that writes read as one that does not. The reverse order fails on the 745 migration comment lines that contain an apostrophe. Which construct wins is decided by which starts first, left to right, so scan once and blank whichever opens first.

### Stripping text because "it is read elsewhere" needs the elsewhere to hold all of it
*(`mokawlon-3e`)*

The migration scan skipped every dollar-quoted body, because function bodies are read from pg_proc. A DO block's body is dollar-quoted and is in no catalogue, so a backfill written in one was read nowhere. Before excluding a class because another reader covers it, check the other reader's population against the class, member by member.

## 2026-09-16 — batch 5b-iii, measured by mokawlon-3e (resumed as mokawlon-98)

### Count distinct on every FILTER column, not only the sort key
*(`mokawlon-3e`)*

Two independent fixtures of 50,000 adverts measured the app role scanning the whole board, and both had every advert's deal_status at its default. Under row security the planner estimates `deal_status <> 'closed'` from the distinct count alone, and with one distinct value it estimates no rows. The finding looked like "row security blocks the board indexes". It was "a one-valued column blocks them", and it disappeared when three values were loaded into an unchanged schema. The degenerate-fixture lesson was already written for sort keys; the same check applies to every column the query filters on, and it is the check that decides whether a plan is a property of the design or of the fixture.

### A hypothesis test must be able to fail, and one that fails is the most useful result
*(`mokawlon-3e`)*

The obvious remedy, replacing `status = 'approved'` with a stored boolean, changed nothing, and that failure is what pointed at the one predicate still estimated from withheld statistics. Two earlier arms had failed for a different reason: an event trigger revoked EXECUTE on the function I altered, so the query errored instead of planning. Change one thing per copy, print the catalogue state beside each plan, and treat an arm that could not have come out differently as no arm at all.

## 2026-09-16 — batch 5b-iii, audited by mokawlon-84

### Two surfaces reading the same field with two rules publish the union
*(`mokawlon-84`)*

G5 published a spec only where the type declares the key and the value is inside its declared range, its defence against a phone typed into `bathrooms`. 5b-iii's card published the same four keys from generated columns with neither check. So the product's public surface for a count was the UNION of the two rules: land with rooms, `bathrooms: 5000`, `floors` on an apartment, all withheld by the detail page and published on three card endpoints. The batch's own claim that the counts "reach no field that isn't already public" was reasoned from one reader. Measured with both committed functions over the same nine values, they disagreed on eight.

**How to apply:** before calling a field already public, find every surface that publishes it and run each one's rule over the same values. The public surface is the union, so the loosest rule wins unless one rule is shared. And search for readers by the container (`specs`, the catalogue), not only by key name: a catalogue-driven reader never spells the key.

## 2026-09-16 — batch 5b-iv, measured by mokawlon-3e (resumed as mokawlon-98)

### A cap on a parameter does not bound a scan whose length the data decides
*(`mokawlon-3e`)*

The room filter walks the whole board when nothing meets the threshold, and the first remedy offered was to cap the parameter at 20. But the walk begins wherever the threshold passes the largest count in the data, eight here, well inside any cap, so the cap bounds nothing. What bounded it was giving the planner and the executor a cheap condition that holds whenever the expensive one does: the raw count ahead of the published one, with statistics on the raw expression. The empty page went from 163,684 buffers to 2,691. Before bounding an input, ask what actually sets the length of the scan.

## 2026-09-16 — migration 0205, measured by mokawlon-3e (resumed as mokawlon-98)

### A sweep whose candidate set never shrinks pays its whole history on every run
*(`mokawlon-3e`)*

The lapsed-suspension sweep selected accounts whose suspension had ended, and a suspension that has ended stays ended, so after the first run every later run re-checked 52,000 accounts and their 82,000 adverts to change nothing: 355,000 buffers to return zero. An index on the end date only removed the sort, because an ordered walk with nothing to find still walks to the end. What shrinks is the set of rows that are actually wrong. Driven from the hidden adverts, the same 50 accounts came back for 5,161 buffers. For any sweep, ask whether its candidate set shrinks as the sweep does its job; if it does not, drive it from the thing that is wrong, not from what once could have made it wrong.

## 2026-09-16 — migration 0206, verified by mokawlon-84

### A value decided in one statement and written by a later one undoes a concurrent decision
*(`mokawlon-84`)*

0205's sweep computed each account's `visible` in its FOR-loop cursor and wrote it in three later UPDATEs, guarded by `owner_visible IS DISTINCT FROM visible`, which is true precisely when someone has just changed the row. A moderator who suspended the account permanently between the read and the write was overwritten: the advert went back on the board, and the next sweep changed nothing, because a permanent suspension is never a candidate. Every mutant and case was single-session and green. Two sessions and a row lock made it red on the first run. 0206 re-reads the value under `FOR SHARE` just before writing: the natural interleaving now stays hidden, and the forced one deadlocks and rolls one side back, leaving the flag agreeing with the account.

**How to apply:** for any writer whose value comes from another row (a sweep, a cache refresh, a recount), ask what a concurrent writer does between the read and the write. Lock the source row and read it in the same step as the write, and test the interleaving with two sessions: a lock plus a sleep makes it deterministic. A single-session suite cannot see this class, however many mutants it kills.

## 2026-09-17 — the owner's answers (0209-0213), audited by mokawlon-98 and mokawlon-02

### A race you cannot hit is not tested by the test that cannot hit it; widen the window, then prove you were inside it (mokawlon-3e, 17 September batch)
The suspension sweep's safety under a concurrent re-suspend rests on one clause: the lock re-checks the due condition when the row changed after the statement began. The only window for that is milliseconds between the snapshot and the lock, so the committed test covered only the half it could reach. The window was widened without touching the code under test: three million due rows and a small work_mem for the worker in a disposable database made one run last a second. Being inside it was proven by the other session's timing: it committed before the sweep finished without waiting, so the row had not yet been locked. The same timeline with the lock clause removed wiped the new suspension and notified the person. When a property lives in a window, change the environment until the window can be hit, and let the loser's wait time say which side of the lock you were on.

### A mask moved from the data to the reader is only as wide as the readers you counted
*(`mokawlon-84`)*

0175 hid a deleted account's name, photo and contact phones by blanking them. 0210 kept the data, as the owner asked, and masked it in the two readers a census found: chat_threads and the public review list. Every public route was clean. But the role underneath was not: as the API's own login, anonymous, a deleted contractor's name, about text, contact phone, WhatsApp and website were readable again, because accounts_read's contractor arm and contractor_profiles_read (`USING (true)`) never looked at deleted_at. Nothing published them only because every route happened to read through contractor_directory. 0212 moved the rule into the policies (account_is_live), and the same raw reads now return no row, a live contractor's still do, on an upgraded and a freshly built database alike.

**How to apply:** when a change removes a protection that lived in the data (a blank, a delete, a nulled column), put its replacement in the layer every reader passes (the policy or the grant), not in the readers you found. Test it as the role's raw read beside a live control, because a clean route census only proves the routes you counted. And the census instrument needs its own control: `git grep -E` here has no `\s`, and an unguarded search for direct readers returned zero.

**Two residuals of 0212, for whoever builds the engagement, application and chat endpoints** (`mokawlon-84`): a deleted person's CONVERSATION, ENGAGEMENT or APPLICATION party still reads their accounts row, name and phone included, through those policy arms — by design, and shown today only through chat_threads, which masks it; an endpoint that reads accounts for a counterparty must mask on `deleted_at` the same way. And because contractor_profiles_read is `account_is_live`, a SUSPENDED contractor's profile, contact phones included, is hidden from a customer mid-engagement for the length of the suspension.

### A cleanup command's scope is the daemon's, not yours (mokawlon-3e, 0214 verification)
After a disk incident, and told to drop my own databases, I removed my container and then ran `docker volume prune`. That command does not know whose volumes are whose: it removes every volume on the machine that no container references, including any another session had detached on purpose. Nothing visible was lost here, and the command was still not mine to run. Clean up by naming what you created (the container, the volume, the database) and never with a verb whose scope is "everything unused".

### A port that moves normalisation out of a function changes its contract without saying so (mokawlon-3e, batch 5c)
The Firestore board canonicalised a place name inside placeFilterTag, so every caller got alias spellings for free. The Postgres port compares names exactly and leaves canonicalCity to the caller. Every canonical name agreed across all 763 inputs, and all 18 stored alias spellings, "مكة المكرمة" without its tatweel among them, returned an empty board. Unit tests written from the catalogue's names could only confirm the half that agreed. When porting a lookup, list what the old function did to its input before comparing, and either do it in the port or pin with a test that the callers do.

## 2026-09-17 — batch 5d, verified by mokawlon-47

### A translation layer tested with the ideal "absent" is untested against the caller's absent (mokawlon-47, batch 5d)
cardsFromPostgres turns the board's filters into core's query. Its tests called it with `{}`, so every unset filter was `undefined`. The pages call it with `null` for every unset range, because that is what `posInt` returns, and core reads `null` as a value: `p.price >= NULL`, which matches nothing. "No type" sent as `types: []` became `WHERE false`. Mutants making either change survived all 716 tests and would have emptied every board. The one test about absence could not see it: it asserted that `property_type = ($|ANY)` was missing, and `WHERE false` is neither spelling. Separately, the same port had already been fixed in 5c for dropping canonicalCity, yet it still missed the step right beside it in the same Firestore function: skipping the all-cities value «الكل».

**How to apply:** for any function that translates one layer's options into another's, write one test that calls it exactly as the production caller does when nothing is chosen, with the caller's real "absent" values, and assert the result, not the absence of named spellings (here: params equal `["sale", PAGE_SIZE + 1]`). When porting a function, list every step the old one applied to its input, not just the first one found; a partial list reads as complete.

### A tested helper is not a tested fix (mokawlon-47, batch 5d verification)
The fix for an uncached per-render scan was a cache helper plus one changed call site. The helper got tests for expiry, sharing and failure; the call site is in a server-only module the suite cannot import. Reverting only the call site restored the defect in full with every test green. When a fix is a helper plus the line that uses it, mutate that line. If no test can reach it, move the choice into a module a test can reach; otherwise the fix is protected only by reading it.

## 2026-09-17 — batch 5e, verified by mokawlon-47

### A predicate the code gets from a view is tested one condition at a time, or not at all (mokawlon-47, batch 5e)
Both 0215 definers bound their answer with properties_live, whose own comment names its seven conditions. The tests built one pending advert and one suspended owner, so a hand-written predicate with no deal condition and no licence condition passed every test while it would have published the advertiser name and Firestore id of closed and lapsed adverts. The fix added closed, expired and lapsed, and one-condition-at-a-time mutants still found two more gaps, deleted and paused, that no named case covered. When a guard delegates to a set of conditions, the test is one case per condition, each with a control row showing it fails for its own reason, and the mutant drops ONE condition, not a plausible bundle.

### A replace that resets privileges makes every mutant red for the wrong reason (mokawlon-47, batch 5e)
Mutating a SECURITY DEFINER with CREATE OR REPLACE fires the event trigger that revokes a new definer from everyone, so the app role lost EXECUTE and every test failed with 42501, including the "restore" run. Four mutants read as killed, and none of those reds was about the predicate. Re-apply the migration's own REVOKE/GRANT after each replace, and run a CONTROL first: the correct predicate through the same replace path must pass, or the reds that follow say nothing.

## 2026-09-17 — batch 5g, verified by mokawlon-47

### A build cache keys on the source, not on the data the build read (mokawlon-47, batch 5g)
The body check built the website image so its prerendered pages would come from the fixture database, then asserted the fixture's values were present. BuildKit keys the `npm run build` step on the source and never on a secret's value or on what the database holds, so an unchanged commit reused another session's build, prerendered from another database, and every presence check still passed, because the sentinels were fixed strings that every seed reproduces. Fixed on both halves: a per-run nonce the build step consumes, so the cache is missed, and the same nonce in the fixture's titles and slugs, so presence proves THIS seed. Built on database A and checked against database B, the check now fails on exactly the prerendered surfaces.

**How to apply:** a check that proves "rendered from this data" must defeat every cache between the data and the output (a build layer, ISR, a CDN) and must use values unique to the run. A fixed sentinel proves only that some run once seeded it.

### A sentinel shared by an allowed surface and a forbidden one hides the leak (mokawlon-47, batch 5g)
The fixture's thirteen fillers carried the live villa's description and contact number. The property page is meant to show both, and the fillers appear on that page only as similar-rail cards, which must not. A mutant that put the description into every rail card served eight leaked cards and passed 104 of 104. Giving the fillers their own sentinels, forbidden on every page including the property page, made the same mutant fail on its first run.

**How to apply:** give every fixture row whose fields are forbidden on a surface its own sentinel values, never values that surface is allowed to carry, and check each surface for every row that can render there, not only for the row the surface is about.


## 2026-09-17 — diff_boards, verified by mokawlon-47

### A declared difference must prove its reason, not be consistent with it (mokawlon-47, diff_boards)
A comparison gate that labels some differences "expected" is issuing its own stand-downs, and each label needs a proof that only the stated reason can satisfy. DATE_WINDOW_UNDER_PRICE_SORT went through three versions. First it declared any advert missing under a price sort with «since». Then it required that Postgres show the advert without «since», which proves the advert is live, not that it is outside the window: a posted_at loaded wrong has exactly that shape, and a fake-site scenario passed it as declared with exit 0. Only "Firestore's own newest board with «since», read to its last page, omits it" proves the reason. UNPRICED_UNDER_PRICE_SORT likewise required "shown last" but not "live on Firestore", and passed an advert Firestore never showed.

**How to apply:** for each declared class, write down what else could produce the same observation and add the check that rules it out. Verify with two scenarios per class: the defect that imitates it (must be reported) and the genuine case (must be declared). One arm alone is a reading of the rule, not a test of it.

## 2026-09-17 — batch 6a, verified by mokawlon-47

### A data fix inside a migration is a write the table's triggers judge (mokawlon-47, batch 6a)
0216 made a zero price unrepresentable, first setting every zero to NULL with a plain UPDATE. Run as the migration owner, that UPDATE met the publish triggers, which treat any change outside their exemption list as a seller's edit: on a seeded pre-0216 state, an approved live property and listing priced 0 both went back to pending with their approvals erased, off both boards. The same statements inside the ETL bypass kept both approved and live. Nothing from-empty could see it, because an empty table has nothing to update, and 0196 carries the same shape.

**How to apply:** before an UPDATE in a migration, list the triggers on that table and what they do to a row the owner did not edit; run the fix inside the documented bypass when one applies; and test the migration by replaying it on a seeded pre-migration state, asserting the row's other columns (status, approval, liveness) as well as the one it meant to change.

## 2026-09-18 — batch 8d, verified by mokawlon-47

### A parser for streamed pages must splice the segments first (mokawlon-47, batch 8d)
An HTML parser for streamed pages must splice $RS/$RC segments first; a card split across a flush boundary vanishes from every regex over the raw body, and the split moves with byte offsets. diff_boards' parser was rewritten in 8d to count nested `<li>`, and checked against pages whose cards were whole: /properties still read 11 of 12 cards and /marketplace 23 of 24, on the real image. A card missing on both sides is compared by nothing and reported by nothing.

**How to apply:** pin a page parser with a page captured from the real server, and assert first that the capture contains the hard case (here, a card whose `<li>` holds no title). A hand-written fixture has only the shapes its author thought of.

## 2026-09-19 — batch 9, verified by mokawlon-47

### A view that filters on time needs a named caller for its sweep (mokawlon-47, batch 9)
A partial index cannot hold a time predicate, so a board whose view filters on now() is index-served only while a sweep keeps retired rows out of the index. A sweep with no caller is a cost that grows with every row that expires. When a view filters on time, name who calls the sweep, and have the loader run it once. Measured on the sponsored strip as the app role: 20,000 expired-but-active adverts cost 20,603 buffers per render, and 526 once swept. The three `retire_expired_*` functions had no caller anywhere in the repository, and the ETL loaded every Firestore advert past its end as active.

**How to apply:** for every view with `now()` in its filter, find the caller of the sweep that retires what the filter hides, and the loader's single run of it. If either is missing, the board slows by one row per expiry, forever, with every result still correct.

## 2026-09-19 — batch 10, verified by mokawlon-47

### A loader's fallback timestamp is one tie group, and the tiebreak decides its cost (mokawlon-47, batch 10)
A loader's `coalesce(x, now())` inside one transaction mints one timestamp for every row that lacks x, and that group sorts as the newest. When a sort key has a fallback, measure the page at the fallback's tie group, and make the tiebreak direction match the index, or every page inside the group reads all of it. The ideas gallery read 30,365 buffers for its first page at a 6,666-row tie, because the index broke ties ascending and the query descending; with the index made `id DESC` (0218), 51 rows and 4 buffers on the table. C7's own header had measured 221 buffers, on distinct timestamps.

**How to apply:** for every sort key a loader fills with a fallback, build the fixture with the fallback's tie group at the size the source would produce, and read the plan at it; and check the index's column directions against the query's ORDER BY term by term, the tiebreak included.

## 2026-09-19 — batch 11, audited by mokawlon-47

### A default left to another layer must be checked to exist there (mokawlon-47, batch 11)
A default left to another layer must be checked to exist there. auth.ts left the address to the database, the database left it to registration, and every fixture came from a loader that set it, so all surface tests passed while no new account would ever have an address.

**How to apply:** when code says another layer handles X, find the line that does it.

## 2026-09-19 — batch 12, audited by mokawlon-47

### A token proves who signed in, not who is still signed in (mokawlon-47, batch 12)
A token proves who signed in, not who is still signed in. Put liveness where every route passes, the transaction wrapper, not in each route's function. Otherwise sign-out and suspension take effect only on the routes that remembered.

**How to apply:** put liveness where every route passes, the transaction wrapper, not in each route's function.

## 2026-09-19 — batch 13, audited by mokawlon-47

### Removing a method removes the name, not the capability (mokawlon-47, batch 13)
Removing a method from a handle removes the name, not the capability, when the handle still runs arbitrary SQL. An identity carried in session settings is changeable by anything that can call set_config. Pin who may write the settings, not only which API offers it.

**How to apply:** pin who may write the settings, not only which API offers it.

## 2026-09-19 — batch 14, audited by mokawlon-a0

### A hardening argument presumes a reader; a first writer falsifies "nothing writes it" (batch 14)
B2 argued its website and phone checks from "it is published", and nothing published either field. The one sentence that did name those columns' future was in 0200 and contractor-detail.ts: "nothing writes them; when something does, the coalesce goes here". The first writer made it false, and no diff reached it. Before arguing what writing a column risks, list the surfaces that READ it (grep the column across core/src). When you add a column's FIRST writer, grep its name across comments and migrations for "nothing writes", "dead", "never set", and treat each hit as a claim you are about to make untrue.

### A limit is the tighter of the CHECK and the column's TYPE (batch 14)
The route schema copied 0030's `CHECK (team_size BETWEEN 0 AND 100000)` onto a smallint, so 32,768–100,000 passed validation and failed in the database as a 500. A copied CHECK copies a bound the type may never have held. Pin each limit by SAVING its maximum and being refused at max+1, not by comparing two declarations.

### A lock that serialises check-then-write has no single-connection shadow (batch 14)
Removing FOR UPDATE from updateMe's min/max read left every suite green, yet 29 of 30 racing pairs returned 5xx. A lock is a behavioural property that only concurrency shows, so hold it with a race test whose overlap is proven (the second session waited). A mutant that survives there is not "equivalent" until the race has been run.

## 2026-09-19 — batch 15, audited by mokawlon-a0

### A lock order is a property of the pair, never of one function (batch 15)
contact_proof_issue locked profile → proof and contact_proof_verify locked proof → profile. Each read correct alone, and each was reviewed alone. The deadlock existed only between them: 10 of 25 raced rounds returned 500 against the old order. When a function takes two row locks, write down the order next to every OTHER function that takes the same two, and test the pair with an overlap that is proven, not random. A random loop can run 25 clean rounds and a slightly different one deadlock 40% of the time.

### A meter keyed wrong is still a meter, so a test with one caller cannot tell (batch 15)
The per-number meter existed to stop MANY accounts reaching one stranger. Every test drove one account, so keying it by the account instead of the number stayed green; a second account then sent a fourth message. When a limit exists for a property ACROSS callers, its test needs two callers. The mutant to run is "key it by the caller", not "remove it".

### A cap that protects a stranger can be spent to lock out the owner (batch 15)
Three codes a day per number meant one attacker account shut the number's real holder out for the day, and charged the holder's own meter on the refusal. Size a protective cap by what it takes an attacker to exhaust it (now 5 accounts, each with a proven phone). Make a refusal spend nothing: take every meter in one subtransaction and roll back on the first no.

## 2026-09-20 — batch 19a, audited and verified by mokawlon-a0

### A promise a seam cannot enforce needs a conformance test, not a paragraph (batch 19a)
`object-store.ts` now says in capitals that `signPut` must bind the content type and length into the signature. Nothing fails if an implementation signs only the key, and the failure it prevents — 8 MB of anything under the public prefix — is invisible until the store exists. When an interface's correctness lives in the implementation, ship the checklist AS A TEST the implementation must pass (a conformance suite the real store is run against, skipped until one is configured), so the promise is executable the day someone writes the adapter. A paragraph is the fallback, not the answer.

### A sweep is a new member of a set that several places enumerate (batch 19a)
0231 added a sweep to the worker. Two lists of "what the worker runs" — the module header and the README runbook — still name the old five, and a comment two lines from the change still says the store sweeps abandoned objects. When you add a member to a set, grep for the OTHER enumerations of that set (module header, runbook, migration comment) before the diff closes; reachability does not find them, because none of them is code.

### An exhausted meter makes both arms of a probe say the same thing (batch 19a)
Verifying the 503 split, I ran a probe whose earlier steps had already spent the account's 100-a-day upload ceiling, so the red and green arms both answered 429 daily_limit and the comparison measured nothing. A probe that walks a metered door must clear the meter between the steps that spend it and the step being measured, and a control that returns an unexpected status is a reason to stop, not a result to write down.

## 2026-09-20 — batch 19b, audited by mokawlon-a0

### A cleanup that keys on "unfinished" cannot reclaim what a finished row abandoned (batch 19b)
0233 moves a public image from a private prefix to the public one, and the sweep removes both addresses of an UNFINISHED upload. A store whose copy succeeds and whose source delete fails then completes the row — and the source object is instantly outside the sweep's predicate, for ever, because that predicate is `completed_at IS NULL`. When a step can half-succeed, ask which predicate the half-state lands in: a cleanup written for "abandoned" does not cover "finished, but not entirely". The fix belongs in the contract — a move that leaves the source behind has not succeeded — so the retry path heals it.

### A private prefix is private by the LAST rule, not the one that names it (batch 19b)
The store's front door denies three prefixes by name and 404s everything else. The schema now mints four private prefixes, three of which are not in that list and are private only because of the final catch-all — while the comment above it claims the matcher is what makes privacy a property of the server. Nothing is exposed, and the sentence is still false, which is how a later `handle /incoming/*` gets added without anyone noticing what it opens. When a change adds a member to a set that a CONFIG enumerates, grep the config, not only the code: reachability stops at the repo's edge.

## 2026-09-20 — batch 19c, audited by mokawlon-a0

### A restatement grants what it does not name, so check it with a catalogue diff (batch 19c)
`app_lock_cols` re-grants every column it is not told to lock, at INSERT as well as UPDATE, so restating the list for one new column silently handed the app role back the table-level INSERT that the migration beside it had revoked — the ability to make an ACCOUNT, in a diff about a picture. Reading the four columns you expected to change cannot find that, because the damage is in what the statement did NOT mention. Build a database WITHOUT the migration, dump every table and column privilege from both, and diff: the answer is then the whole set rather than the part you thought to look at.

### The sentence a change falsifies is often in the file the change is in (batch 19c)
The module header of `core/src/me.ts` says the photo is "not writable here: until uploads exist" — directly above the functions this batch added to write it. The route comment and the README were corrected; the file's own header was not. When a batch makes something possible, grep the files it TOUCHED for the sentence that said it was impossible, before grepping the rest of the tree.

## 2026-09-20 — batch 19d, audited by mokawlon-a0

### A guard that names one referencing table is half a guarantee (batch 19d)
0236 stopped the sweep deleting an object something still points at, by naming the one table that pointed at it. 19d added a second — a portfolio row referencing the same upload — and the guard was not extended, so clearing a profile picture that a project also uses deletes the object and leaves the project published with a dead address. When a guard is written as "nothing else references this", it is really a LIST of references, and every new referencing column is a new member of that list. Write the guard's rule in the header of the table that joins it, so the next table to reference it meets the sentence rather than the sweep.

### A counter that only goes up meets a CHECK that does not (batch 19d)
`ordinal` is capped at 200 by a CHECK and allocated as `max(ordinal) + n`. At the cap, deleting a row and adding another asks for 201 and the door answers 500 — the feature's own "delete one to make room" path. A monotonic allocator and a bounded column are compatible only while nothing is ever deleted; allocate from the first free value, or the bound and the allocator disagree exactly when the user does what the interface invites.

## 2026-09-20 — batch 20, audited by mokawlon-a0

### A policy created by a loop is fixed by a loop (batch 20)
0190 created one policy shape over six child tables in a `FOR … LOOP`; batch 20 found it admitted a write whenever the parent was merely visible, and replaced it for the one table the batch touched. The other five still stand, and a signed-in stranger can write rows onto another account's approved property, advert or open request — and delete a photograph from one. A fix applied to the member you are working on, where the defect was created for the whole set, leaves the set broken and the next batch inherits it silently. When the defect is in a shape that was generated, ask what generated it and fix it there.

### The measurement that answers "I would not know until that day" is NOT VALID (batch 20)
A composite foreign key was left out because adding it validates every existing row, and the legacy data cannot be checked from here. `NOT VALID` is the third option: measured, it adds without scanning, refuses every new violating row, refuses a legacy row rewritten to a DIFFERENT bad value, leaves untouched legacy rows alone, and refuses `VALIDATE CONSTRAINT` while a bad row remains — so the question moves from "will the migration fail on the real load" to "did it validate, when I asked it to". A constraint you cannot afford to validate today is not a constraint you must do without.

### …unless the rows are not there yet: an unloaded migration has no existing rows (batch 20, the implementer's half)
The lesson above is right and it did not apply here, for a reason neither session had in view: `NOT VALID` exempts rows that EXIST, and the legacy rows do not exist — the ETL has not run, and when it does it INSERTS them, which a NOT VALID key checks like any other insert. Measured, same statement and same loader role: with the trigger alone the row is accepted; with the key added it is refused 23503. Before choosing `NOT VALID` over a trigger with an exemption, ask WHEN the awkward rows arrive. A constraint cannot say "except for rows that say they came from somewhere else"; a trigger can, and that is the whole of what it was doing.

## 2026-09-21 — batch 21, audited by mokawlon-a0

### A denylist prints exactly the population it was written to hide (batch 21)
C1 prints a catalogue pair the catalogue does not list, and shapes a value only if it looks like a phone number. The comment justifies printing by saying a catalogue key is product vocabulary — which is true of every value that never reaches the print. A pair reaches it BECAUSE the catalogue does not list it, so the printed population is selected for not being vocabulary: free text somebody typed. Measured bypasses of the phone rule alone: digits separated by `/`, `,` or `_`, Persian digits, an email address, a name. When a guard protects an output, ask what the output SELECTS for; if the selection is "unrecognised", the guard must be an allowlist, and the recogniser is usually already in hand.

### A script no test runs can still be run (batch 21)
`load.mjs` had its refusal pinned by its text, because it is a script and not a module. Its export directory is an environment variable, so a four-file fixture export and a throwaway database ran the real thing end to end: the refusal, the printed list and the exit code, and then the passing control. "No test covers it" is a statement about the suite; before accepting it as a statement about the behaviour, check what the script takes from its environment.

### A redactor that names character classes is a denylist over Unicode (batch 21)
Fixing the denylist above meant shaping values the catalogue does not know — and one of a0's measured bypasses, a phone number in PERSIAN digits, shaped to ITSELF. `shape()` replaced the ASCII and Arabic-Indic digits and the Arabic and ASCII letters, and Extended Arabic-Indic was in none of them: every caller of the shared redactor, not one verifier's output. The first fix was to add that range, and it was THE SAME MISTAKE ONE SIZE LARGER — still a list, still as wide as the scripts somebody thought of. Match the PROPERTY instead: `\p{Nd}` is every decimal digit in Unicode and `\p{L}` every letter, with the `u` flag, so Devanagari, Bengali and whatever a keyboard produces next are covered by nobody thinking of them. The test then asserts the property is USED rather than listing what it covers — shape a script nobody has mentioned and require the result to differ from the input, because a shape that equals its input is indistinguishable from a value that happened to be boring.

## 2026-09-21 — batch 22, audited by mokawlon-a0

### A rule that matches a spelling is a denylist over syntax (batch 22)
The pin against shadowing `FOUND` matches `IF [NOT] FOUND THEN` and reads declarations only before the first `BEGIN`. The schema already contains four other spellings of the test — `IF NOT FOUND OR …`, `IF FOUND AND …`, `CONTINUE WHEN NOT FOUND`, `RETURN FOUND` — and a declaration in a nested block is invisible to it: a function written that way reproduced the original bug and the rule flagged nothing. A detector over source text is a denylist over syntax, and syntax has more spellings than anybody enumerates. Require the PRESENCE of both halves instead — the identifier and the built-in, comments stripped — and let over-matching be the safe direction, because the assertion is a conjunction and a false positive is a function worth renaming anyway.

### A door that replaces a grant has to revoke it (batch 22)
`listing_withdraw` is a soft delete BECAUSE a hard delete cascades the picture rows away and strands their objects in the store for ever. The hard delete is still granted to the app role: measured, it deletes the listing, cascades the images, and leaves the upload attached so no sweep will ever take it. A door that exists because a statement is harmful does not stop that statement; only the grant does. When a batch introduces a door to replace a write, revoke the write in the same migration, or the guarantee is a description of what nobody happens to call.

### A filter that names a word can hide the line it is reading (batch 22, the implementer's half)
Comparing the old detector against the new one, my harness collected failing test names with `startswith('✖') and 'tests' not in line` — and the test under measurement is called "no function shadows the built-in FOUND and then TESTS it". The filter removed exactly the line the comparison existed to read, and the run reported the new rule catching nothing. The instrument said what a working fix and a broken one both say. Select the artefact BY NAME when you are measuring one thing, never by a predicate over the noise around it — and when a differential comes back "no difference", suspect the reader before the subject. What saved this one was an accident: the number disagreed with a run done by hand two minutes earlier. That is the control, and it was not designed. A differential that cannot say HOW MANY THINGS IT COUNTED has no control at all, so make the harness print the count on both arms and refuse a comparison where either side counted zero — a thing a harness can be required to do, where "suspect the reader" is only advice.

## 2026-09-21 — batch 23, audited by mokawlon-a0

### A guard in one transaction and a read in another are defended by different things (batch 23)
The moderator guard checks `app_is_moderator()` in its own transaction and the handler opens another, so an elevation revoked between them is honoured for that request. Measured, it cannot leak: calling the queue directly as a caller whose elevation had just been revoked returned 0 rows, because the policy's moderator arm is evaluated inside the READ's transaction. The lesson is not "the window is fine" but where to look: when a guard and a read are in different transactions, the question is never how small the window is, it is whether the DATA has its own defence in the transaction that touches it. If it does, the window costs an empty page; if it does not, the window is the whole finding.

### A queue and its door must agree about what exists (batch 23)
The moderator's queue excludes withdrawn listings — correctly — and the decision door accepts one anyway: measured, a withdrawn listing was approved and its seller was told it had been published. The two sides drifted because each was written against its own question: the queue against "what wants a decision" and the door against "does this id exist and am I allowed". When a surface lists things to act on, the door that acts must refuse exactly what the list omits, or a person will act on something the list would never have shown them — and the record of that action is indistinguishable from a legitimate one.

### A re-derivation query that reads text is satisfied by text (batch 24)
The README's rule — a column referencing `uploads` joins the sweep's guard — is made checkable by a query asking whether the table and column names appear in the guard's source. Measured: with the `property_images` clause deleted and the words left in a comment, the guard had three clauses and the query still reported four members present. A printed remedy is code nobody ran, and when somebody does run it, it answers about the words rather than the rule. Strip comments and require the CLAUSE — the pair must appear in a line matching `= u.id` — so the check fails for the same reason the guard would.

### Diff the restatement, not the intention (batch 24)
A `CREATE OR REPLACE` of a forty-line function changes one branch and restates thirty-nine lines, and the author cannot audit their own restatement: they wrote the test and the mutant from the same understanding. The instrument is a diff against the previous definition, extracted from the migration that last defined it — comments stripped, both bodies whole. Here the entire difference was the six intended lines, which is a fact neither the tests nor the mutants could establish, because both were written to the new version.

### A mutant can kill for a reason that is not the mutation (batch 24)
I reported a drift mutant reddening 7 tests; the reviewer, changing the same line, measured 2. The gap was not the mutation, it was my instrument. I replayed the function from the migration source by slicing up to its `REVOKE`/`GRANT` block, so `CREATE OR REPLACE` on a SECURITY DEFINER came back WITHOUT its grants and five of the seven failed because the app role could no longer call the function at all. Red is evidence only for the reason you believe it is: a mutant that also removes a PRECONDITION — a grant, a default, a trigger, a signature the callers depend on — proves the tests notice the precondition, not the behaviour, and it inflates the check's apparent reach — the mirror of green by absence of the mechanism. The discipline already said to restate grants and print the ACL, and I did print it — on the RESTORE, which is the side that cannot be wrong in this direction. Print it on the MUTANT, beside the failure count, and read the failing test NAMES against the ones the mutation should be able to reach; two numbers that disagree are two different mutations until proven otherwise.

## Batch 25 — a first reader falsifies "nobody reads it"

`backend/core/src/properties.ts` carries a column-by-column note on what the
property board withholds. Of `review_note` and `reviewed_by` it said: "the last
two are operational and belong to nobody outside the queue." G9 added
`myProperties`, which selects `p.review_note` and publishes it to the owner —
correctly; it is the only place an owner learns why an advertisement was
rejected, and the listings twin has done it since batch 21. The code is right
and the sentence is now untrue of half its pair.

A claim of the form "X reaches nobody outside Y" is a claim about a SET OF
READERS, and it is falsified by ADDING one — never by editing the sentence's own
file. So no diff reaches it, no test reads it and no type-check sees it. The
forms it takes here are a withheld-columns note, an "operational only" comment,
a privacy table and a list in `SECURITY.md`. It is the read-side twin of "a
first writer falsifies «nothing writes it»", asked on the other side of the
grant.

The instrument is cheap and mechanical: **list the columns the new surface
NEWLY publishes, then grep each column name across the repo for a sentence that
names it.** The review note was found that way, in a file six commits older
than the batch. This is the only routine that covers the hole the batching
cycle creates on purpose — batch N+1's audit covers what N+1 reaches, so a
sentence N+1 falsifies is in no audit's scope unless somebody asks this question
deliberately.

Two things the fix has to get right. The fix is the SENTENCE, not the code — a
correct new reader is not a defect. And it SPLITS the pair: a claim naming two
columns can be false for one of them, and `reviewed_by` still reaches nobody.
Reporting "the comment is wrong" without that would have lost a true sentence.

The same question asked of the moderator queue came back the other way, which is
worth recording because it is the more common answer. The queue publishes
`fal_license_number`, `ad_license_number` and `advertiser_role`, which reads
like a disclosure until you check the PUBLIC surface: `property-detail.ts`
already publishes all three to anyone, because REGA م٨/١١ requires the licence
number on the advertisement, and `property_advertiser_name()` publishes the
owner's account name on every live advert. A queue can only leak what the detail
page withholds — so check the public surface before calling an internal one a
leak, and the fields left over (`owner_id`, `review_note`, the name before the
row is live) are then a short list somebody can actually decide about.

## Batch 25 — a gate's exit code belongs to the gate, not the pipe

Reporting this round's gates I wrote `core tsc exit=0` on the strength of
`npx tsc --noEmit 2>&1 | tail -5; echo $?`. Two faults at once. `$?` after a
pipeline is the LAST command's — `tail`'s, which always succeeds — and
`backend/core` has no `typescript` dependency at all, so what actually ran was
npx printing an install prompt. A gate that was never installed reported
success, and the prompt text was visible in the output I had just pasted.

AGENTS.md already says to name the invocation rather than the gate. The next
question after it is whether the invocation's exit code comes FROM the gate: run
it unpiped with `echo $?` on its own line, or read `$pipestatus` (zsh) /
`${PIPESTATUS[@]}` (bash). And before trusting a clean type-check, check the
package has a compiler — a missing gate and a passing gate print the same 0.

`backend/core` is type-checked only because `backend/api/tsconfig.json` includes
`../core/src/**/*.ts`. That is where the invocation lives, and there it really
is exit 0.

## Batch 25 — a corrected claim is a claim, and it earns the same census

The fix to "`review_note` and `reviewed_by` belong to nobody outside the queue"
replaced it with "`reviewed_by` … reaches nobody: no select list in the
repository names it". Verified by census, that sentence is wrong twice. Seven
select lists in the repository name the column — `property-write.db.test.ts`,
`0080_properties`, `0243`, `0247`, `0249` and `0100_sponsored_ads` twice, all
tests reading a decision back. And `reviewedBy` is parsed out of Firestore into
live models in both front ends, so "reaches nobody" holds for every rendered
page and not for the process.

Nothing behind the sentence changed: the column is still published nowhere, and
the front-end gates still keep it off the page. What was wrong was the SCOPE.
The grep that justified it ran over core's select lists; the sentence claims the
repository. **A claim's scope is the scope of the instrument that checked it** —
so the sentence gets "no application select list", which is what was measured,
and not "no select list in the repository", which was not.

This is the same defect class as the one being fixed, one iteration later, in
the paragraph that explains the class. That is the ordinary case and not an
embarrassment: the replacement for a too-wide claim is written in the same
breath as the lesson, by the person most convinced they have just understood it.
The reviewer caught it only by re-running the detector against the NEW sentence
rather than against the old defect — which is the transferable habit. When a fix
is PROSE, verification is not reading the new prose and agreeing; it is pointing
the original instrument at it, and widening the instrument to whatever the new
sentence claims.

The same round supplied the counter-example, from the reviewer: `npx tsc
--noEmit 2>&1 | tail -5; echo $?` reported exit 0 from a package with no
compiler installed. Instrument narrower than the claim, in both directions,
twice in one batch.

## Batch 26 — a schema that strips cannot report either

Fastify serialises responses through `fast-json-stringify`, which drops any
property the response schema does not declare. `setErrorHandler` built an
`issues` array naming which field failed, and the shared `ERROR` response schema
never declared `issues` — so every ajv validation failure in the service arrived
as `{"error":{"code":"validation_failed"}}` and nothing else. Thirty-one
declarations across five route files, stripped for as long as the schema had
existed, while the handler that composed them read as correct.

This is `a schema that strips cannot refuse` pointed outward. The request-side
version drops unknown input and returns 200; the response-side version drops
composed output and returns a 400 that says less than the code believes it says.
Both are silent, and both are invisible in the file you would naturally read —
the handler is not the last word on what leaves the process.

**How it surfaced is the transferable part, and it is not "we found a bug".** The
reviewer recommended an option that RESTED on the 400 naming the field. The
implementer wrote that into a route comment as fact — and then wrote a test for
it, which failed. Neither had checked the premise. A recommendation is a claim,
and it inherits the same evidence standard as a finding: the reviewer had just
measured that the 422s were unreachable and did not measure what the 400
replacing them actually contained, because the shape of the reply was not what
was being looked at. **Writing the claim down as a test is what converted an
agreed sentence into a red arm.** An agreed sentence is the failure mode the
verification step exists to catch, and here it was caught by the implementer, on
themselves, by making the claim testable instead of only writing it.

**And a fix that makes a previously-dropped field arrive OPENS a channel.**
Everything the handler had been building and discarding now reaches every
client, service-wide, on the day of the fix. That is a disclosure question with
no diff behind it, so it has to be asked out loud: measured here with sentinel
values planted in the request bodies, no message echoes the submitted value, and
an enum failure names no members. Clean — but the day a stripped field starts
arriving is the day it becomes a surface.

## Batch 30 — two builds of the same schema are a free correctness check

The reviewer's container had been migrated forward since batch 25; the
implementer's was rebuilt from empty during batch 30. Both ran the API's database
arm and both reported **311 / 311**. Neither of us designed that as a check and it
is the strongest one either of us ran that day.

`correct ≠ reaches existing state` is normally an expensive question — it needs a
build-then-upgrade fixture, and a from-empty suite never asks it at all. But a
migration that only works on a virgin database, or one whose forward path leaves
different objects behind than the fresh path, shows up as a **difference in the
count between two containers at the same commit**. Two people already run the
suite on two differently-aged databases most rounds. The check costs nothing more
than saying which kind of container produced the number.

**So say it.** "311/311 on a container migrated forward since batch 25" and
"311/311 rebuilt from empty" are two facts; "311/311" twice is one fact reported
twice, and the agreement is invisible. When the numbers disagree, the disagreement
is the finding and it will be about the migration path, not the tests.

The same habit answers a second question for free: a reviewer's container drifts
as artefacts accumulate, so a number that matches a from-empty build is also
evidence that the reviewer's database is not contaminated — which is otherwise a
thing you can only argue about.

## A guard whose subject is absent from the fixture is asserted, not tested

`application_decide`'s ETL early return — «nothing on the ETL path: those people
were told by Firebase at the time» — is stated three times in 0259's header and
caught by no test. Deleting the line leaves 1478/1478 in backend/db and 317/317
in backend/api green; the same ETL-path approval then writes two notifications
where it wrote none, with EXECUTE intact on both arms, so the green is real
coverage failing rather than a broken instrument.

The reason it hid is the reason the guard exists. Today's export holds thirteen
applications and every one is `pending`, so the guarded branch is unreachable
FROM THE DATA rather than from the code — and a fixture built by the loader
inherits exactly that. Every test in the suite reaches the door as a signed-in
customer, which is the one caller the guard does not concern.

So: when a guard's whole purpose is a caller that today's data never produces,
the suite cannot stumble into it. The test has to name that caller — set
`app.role = 'etl'` and assert the absence — and carry the non-ETL control beside
it in the same test, or the assertion passes the day the branch stops running at
all. This is the read-side twin of the ETL bypass closed in 071f668: there the
guard was missing, here it is present and unheld.

## A red can point at a different consumer than the one that broke

A pin is not a fact about a type. It is a LIST of (type → consumer) pairs, and
the gate that fires names only the consumer somebody wrote into it.

Measured on a dev container: `ALTER TYPE application_status ADD VALUE
'disputed'`. `0015_enums.test.mjs` went red — it pins Postgres enums to the DART
enums under `mobile-app/lib`. Batch 30's TypeScript pin stayed green before and
after, because it loops over `quote_materials` and `quote_vat` only. Batch 34's
own tests stayed green. So the developer clears the single red the way its
message instructs — add the label to the Dart enum — the suite goes green, and
batch 34's hand-written `enum: ['pending','approved','rejected','withdrawn']` is
still stale: the route answers 400 for a label the database now has.

The fix that clears the red is not the fix that restores the property, and
nothing says so, because a gate cannot name a consumer nobody added to it.

When a change adds a new consumer of a shared type — a route `enum:`, a union, a
client model — find the existing pin and join it in the same change. When a pin
goes red, ask which consumers it does NOT cover before accepting that editing the
one it names is the whole fix. And a consumer that cannot be pinned because no
union exists to read (`status: string`) is the thing to fix first.

## A guard's test must survive the guard failing the other way

The ETL test closing F1 discriminates properly: control 13/13, the mutant 12/13
red on exactly that test, restored 13/13. Mutating the OTHER new guard so the
door RAISES on the load path did not go red — it HUNG, four and a half minutes,
until the process was killed. `pg_stat_activity` showed the owner connection
`idle in transaction (aborted)`, its last statement the `after()` hook's DELETE,
both app connections queued behind it.

The cause is a bare `db.query('BEGIN')` … `db.query('COMMIT')`: the raise skips
the COMMIT, the shared client holds its locks in an aborted transaction, and the
cleanup hook then fails inside it. The recovered output was one true red and
three false ones, each failing in under a millisecond on the poisoned client.

Same file, same mutation site, opposite signal: deleting a line reds cleanly,
making that line raise hangs. So a test written to catch a guard regressing must
use the file's own transaction helper rather than a raw BEGIN — and a mutation
that produces a hang instead of a red is a finding about the test, not a flaky
run. Third hang to hide a signal in two batches.

## Equal inputs cannot tell two rules apart

This is not a gap in coverage. The test runs the code, exercises the path, and
passes under two different rules — so it pins whichever one the author had in
mind, and reads afterwards as proof of that one.

0262's negotiation test has the customer counter at 25000 and the contractor
accept with a price of 25000, then asserts the quote is 25000. Two hypotheses
fit that run: "accepting records the price being accepted", and "the accepting
party's own argument wins". The door implements the second. With the numbers
made distinct: an acceptance carrying 47000 moves the quote to 47000, and an
acceptance carrying nothing leaves the quote at the contractor's original 50000
while the customer's accepted counter was 30000 — `negotiation` says `agreed`,
the notice says «وافق على السعر المقترح», and `engagements.agreed_price`, which a
plan and a commission and a dispute all read, records 50000.

So: when a fixture passes the same value through two parameters, ask which rules
that run cannot distinguish. Make every input distinct unless equality is itself
the property under test — the same discipline a plan fixture needs when its sort
keys collapse into one tie group. A number appearing twice is a fixture that
answers one question fewer than it appears to.

## A nullable column in an equality guard falls through to allow

`IF a.visit_proposed_by = me THEN RAISE 'a proposed visit is answered by the
other side'` refuses the proposer and permits the other party. With
`visit_proposed_by` NULL the comparison is NULL, the IF does not fire, and the
row lands in permitted rather than refused. The guard knows proposed-by-me and
proposed-by-them; it does not know proposed-by-nobody-recorded.

The loader writes exactly that row. `load/requests.mjs` sets `visit_proposed_by`
to null both when the source has no `visitProposedBy` and when the account lookup
does not resolve, while `visit_status` copies `d.visitStatus` and can be
`proposed`. Confirming such a visit as the contractor succeeds, and the customer
is told «أكد … معاينة الموقع» — the harm the guard's own comment names.

Two things to carry. For every `x = app_account_id()` guard, ask whether `x` is
nullable and who writes NULL; the loader usually does, and the repo's better rule
is already written in `trg_applications_gate` — "NOT FOUND IS A REFUSAL, never a
pass". And a mutant on the WRITER — unset the owner at proposal time — does not
reach a READER meeting a row the writer never made; the two need separate cases.

## A module's name says what it is for; its header says what it already solved

`cursor.ts` had solved sub-millisecond keysets two batches before, and said in
its header that a new route would earn the lesson again — and then a helper of
the same name was written beside it four times (batches 40, 43, 45, 46b: the
chat threads, the complaints queue, the verification queue, the reports draft),
each minting the timestamp half of its cursor with `toISOString()` against a
microsecond `timestamptz`. On a descending keyset the failure is not a skipped
row: `toISOString()` truncates down, `(key, id) < ('…123000', last)` excludes
every row at `.123001`–`.123006`, and the queue ends early and silently — the
moderator sees two complaints, no cursor, and no sign there were four more.

When you reach for a utility that exists, read its header before writing a
second one: the cost of not reading it is paid once per call site, silently, and
the four call sites here were found by the fifth. The reviewer's half: three of
the four keysets were reviewed by reading what the query did, not what the
cursor could represent — a cursor's precision is checked against the column's.
The arm that pins it: every row of the fixture inside ONE millisecond, one
microsecond apart, a page smaller than the set, and the walk asserted to return
the whole set exactly once and in order. (`mokawlon-c8`, batch 46b.)

## `INSERT … RETURNING` is a read

A table whose writers may not read it cannot use `RETURNING` at all: under row
security the returned row must pass the SELECT policy as well as the INSERT
one, and where no SELECT policy admits the writer the insert itself is refused
as «new row violates row-level security policy» — a 500 that reads as a broken
insert. `reports` is that shape (a filer inserts, only a moderator reads), and
so is `verification_document_views`. Mint the id in the caller and insert it;
the writer learns what it chose, and RLS keeps the register's read where it
belongs. (`mokawlon-c8`, batch 47: the filer's no-read is a property of the
policies, not of the routes.)

### Batch 53a — where a set's authority lives, and which way a conditional request should be wrong

**1. Partition by where the authority lives, not by which instances you found.**

53a fixed a real defect: the listing write door had invented four vocabularies (`good`, `fair`, `new`, `perSquareMetre`, a deal status `closed`) that the column enums do not have, so a seller sending `good` passed the JSON schema and died on the `::listing_condition` cast — a 500 — while `isNew`, the enum's own word, earned a 400. All four were spelled once in core and pinned against `enum_range`.

Correct, and incomplete, in a way the diff cannot show. `DRAFT_BODY` has eight fields whose value must be in a set the database holds, and they do not share an authority:

- four take their set from an **enum type** — `condition`, `priceUnit`, `deliveryScope`, `dealStatus` — fixed by the pin;
- three take it from a **reference table** — `categoryKey`, `offerType`, `cityId`/`districtId` — and already answered by name (`unknown_category`, `unknown_offer`, `unknown_city`);
- one takes it from a **composite key**: `unitKey`, against `listing_type_units (type_key, unit_key)`. It had an instrument of neither kind. It went into the INSERT and the foreign key answered 500.

Built, four arms, with the controls named: a valid unit → 200 (the field is live and the harness posts a real listing); a bogus category → 409 `unknown_category` (named refusals work and the harness can see them); an unknown unit → 500; **and a real unit the category does not sell in → 500**. The last is the one that will actually happen — `متر مكعب` is a legitimate row in `listing_units`, simply not one of the four `cement` sells in, which is what a client renders from a catalogue fetched before the seller changed category.

The file had already written the governing sentence twice — *"a client that sends a disagreeing pair earns a 23503 — a 500 dressed as a validation failure"*, and *"which is a 500 where a 409 belongs"* — both about `(offer_type, offer_group)`, the **other** composite key on the same INSERT. Its header even listed the missing check as prose: *"the category and the offer must agree, the unit must be one the category sells in, and the place must be a real city"*, where the first and third are decided by name in the function and the second was left to the key.

Generalisation: the defect class is "a declared set disagrees with the authoritative set". Enumerating the instances you tripped over describes those instances. The authority's HOME is what predicts the rest — and a field whose set lives in a composite key is the one that hides, because each column alone looks valid.

**2. A vocabulary is equal to its enum or a deliberate subset of it, and a pin that can only say "equal" leaves every subset unpinned while looking complete.**

Two `moderation_status` lists were still hand-written six lines above the new import: the admin queue's filter (equal to the enum) and the moderator's verdict (`approved`/`rejected`, with `pending` deliberately absent and correctly commented). Pinning the second as equality would have been wrong, so it had no pin at all — and the file now read as though everything was covered. The subset arm is `every(w => enumWords.includes(w))` plus the count you expect: it catches `pending` creeping back in, and it catches the enum losing `rejected`. Mutant, both arms: `pending` added back → two independent reds, restored → green.

**3. On a conditional request, ask which way the comparison is wrong before making it correct.**

The catalogue route grew a weak etag so a client holding it beyond the hour can ask "still current?" instead of refetching. `if-none-match === etag` is a strict string compare; RFC 9110 §13.1.2 asks for weak comparison over a list, plus `*`. Measured, not read at: the exact tag → 304 with a **zero-byte** body (the route declares `304: { type: 'null' }`, and a serialised `null` there would be a body on a response that must not have one); the strong form, a two-member list containing the right tag, `*`, and a stale tag → 200 with the full body every time; and the tag moves when the data moves.

So every deviation costs an unnecessary full response and not one can mint a false 304. That is the direction to be wrong in. Under-matching costs bandwidth; over-matching costs correctness, silently, in a client that will not ask again for an hour — on a phone, for an install — holding the ids every board filter and every write submits. **Anyone completing that compare must keep 304 strictly harder to earn, never easier.**

The same asymmetry governs the hash. It is taken over `JSON.stringify(catalogue)`, not over the bytes the response schema emits, so a field added to core and stripped by the schema moves the tag without moving the wire — clients refetch identical bytes, harmless. The inverse cannot happen, because the schema is a pure projection of the hashed object. That is what makes a weak etag sound here, and it stops being sound the day anything joins the response from outside `PLACE_CATALOGUE_SCHEMA`.

### Batch 53b — a first caller falsifies "not exposed", and a green test guarding a world that is gone

**1. A lower layer's "not exposed here" is a liability that matures when a new caller arrives.**

`backend/core/src/listings.ts` had carried `ListingQuery.categories` — several category keys at once, `l.category_key = ANY($n::text[])` — with a doc comment ending *"Not on H1's querystring."* That was true and harmless for two batches, because the only caller was the website and the website calls core in-process. The moment a phone became a caller it stopped being a note and became a defect: the route published only the singular `category`, so the client could not ask for a group, dropped the filter entirely, and narrowed the page on the device instead.

**The compensation looked local and correct, which is why neither diff shows it.** It carried the cursor and `exhausted` through `withListings`, so none of the pagination work of the previous two batches was undone — and it turned the board's primary filter into a scan of the whole board. Measured from the catalogue: 146 listing types, 27 groups, leaves per group min 1, median 6, max 9 (so the historic ten-cap never binds). A 15-row page of a six-leaf group carries zero wanted rows roughly half the time — arithmetic under a uniformity assumption, stated as such, because the container held 0 approved listings and the real distribution was not measured. The board then renders only its end-footer, whose own doc comment already described this state from another screen, and each tap of it costs a full page over a mobile network with most rows discarded on the phone.

The fix was to publish the plural; core needed nothing. Two sentences elsewhere went stale with it, and both were corrected in the same commit.

**2. A test can stay green while the world it guards is gone, and its remedy string is where that shows.**

`listing_schema_test.dart` pins *"no group has more leaves than a board filter can query"* — ten, because a Firestore `in` beside an `array-contains` runs one query per value. Its comment names where the slice lives, and its failure message reads **"raise the slice in BOTH clients or split the group"**. Every group is at or under nine leaves, so it passed before the batch and after it. But on the API path there was no slice to raise — the group was not being sent at all — so the remedy it would print had become unactionable for one of the two clients it names, and nothing failed. Meanwhile the new path's actual constraint, one category only, was pinned nowhere.

Read a passing test's reason string when the layer beneath it moves. An assertion that still holds can be guarding a mechanism that no longer exists, and the sentence it would have printed is the cheapest place to notice.

**3. Verifying a plural needs an arm where the filter excludes something.**

Six arms closed this: no filter, singular, plural, single-value-coerced-to-a-list, and **a key with no rows**. The last is the one that separates "the clause is applied" from "the clause is always true" — without it, a plural that was parsed and then ignored returns every row and reads as a pass. The same shape applies to any new predicate: one arm must come back empty *because of it*.

**4. Widening a parameter type trades away a refusal the compiler was giving for free.**

The client's query map went from `Map<String, String?>` to `Map<String, Object?>` to carry a repeated key, and the null check became a type allowlist. A wrong-typed value used to be a compile error; it is now silently left out of the URL — and a dropped board parameter is a dropped filter, which widens a listing rather than failing closed. Whenever a map is widened to carry one new value shape, the refusal the narrow type provided has to be rebuilt explicitly, or it was spent on the feature.

### Batch 54a — a filter is a read of the column it filters

**1. Three projection pins on one value, and the value was readable under all three.**

The public contractor card publishes `joinedAt` deliberately coarsened — `to_char(d.created_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD')` — and the repo states why in capitals in its own test: *"THE JOIN DATE IS A DAY, NOT AN INSTANT: the exact creation time is a near-unique key."* 54a added a public `joinedAfter` typed `date-time`, comparing `d.created_at > $1` against the raw column.

A `WHERE` clause is a read of the column it names, one bit per request. Two contractors ten minutes apart on one Riyadh day: both cards report the same date; a cutoff between them returned one of the two; cutoffs one second either side of the first returned two and one. About thirty-seven public, unauthenticated requests recover a five-year-wide instant to the millisecond — `city` and `trade` isolate the target, and the card's own `id` is watched appearing and vanishing.

Three assertions were green the whole time: *"the instant is not SELECTed"*, core's SQL-text pin on the WHERE clause, and the **website's** SQL-text pin on the same clause in another package, which the pre-push hook found and neither session knew existed. Each answers *does the code say X*. None answers *can a caller learn Y*.

The arm that does answer it: two rows that must be indistinguishable, and every parameter value returns **both or neither** — with a third control, *a cutoff after both returns neither*, without which a fix that simply ignored the parameter passes everything.

So: when a field reaches a surface in a reduced form, enumerate the **predicates** the surface offers on that column and require each to be no finer than the published form. A coarsened publication is decorative otherwise, and a projection pin cannot see a predicate, because a predicate is not a projection.

**2. Fixing a datetime parameter's basis can open its granularity, and they are separate decisions.**

A bare `format: 'date'` compared against a `timestamptz` resolves by the database **session's** `TimeZone` — one literal measured at seven hours of spread across UTC, Asia/Riyadh and America/New_York — so declaring `date-time` was right, and necessary before a Riyadh box exists to make it bite. It is also exactly what made sub-day questions askable for the first time: the previous caller could physically only send Riyadh midnights.

Which instant a parameter names, and how finely it may name it, are independent properties and both have to be decided. Only the first was, and the second became the finding. The fix keeps both: `date-time` on the wire, truncated in SQL to the Riyadh day.

**3. Constant-folding the parameter keeps a range sargable; wrapping the column does not.**

`d.created_at > (date_trunc('day', $1::timestamptz AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')` plans as an `Index Cond` with the constant folded to Riyadh midnight. The other obvious spelling — `to_char(created_at AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD') > 'YYYY-MM-DD'` — plans as a `Filter` and loses the index. Measured as three arms with the losing form as the control, because "still sargable" is a claim about the planner and the planner will say so.

### Batch 55a — a contract change is not local, however small the diff

**1. One return value meaning two things, read in two places.**

`ApiClient._refresh()` answered `null` both when the server **refused** the session and when the request **never arrived**. The store already recorded the difference correctly — a refusal clears it, a transport failure keeps it — so the discriminator existed the whole time. Neither reader consulted it.

The first reader turned a network failure into `401 unauthenticated` whenever the access token was stale. That is not a rare race: the access token is fifteen minutes, so a phone backgrounded over lunch and opened with no signal reports "not signed in" on *every* request until the signal returns — and the range that maps codes to screens was the next one.

The second reader, after a `401 token_expired`, answered **`session_revoked`** for the same blip. That is the worse half: `unauthenticated` is ambiguous, `session_revoked` is an unambiguous "your session was destroyed" that a screen acts on without hesitating.

Both halves were built with the control doing the work: a genuine refusal answers `session_revoked` with the store **cleared**; a blip answered the same code with the store **kept**. Two causes indistinguishable at the call site, perfectly distinguishable one line away.

**2. The fix's shape mattered as much as the fix.**

The decision now lives in one function that both readers call. Pasting the discriminator into the second branch would have put it in three places, and the reason it was wrong twice is that it was in two. When a rule has to hold at every reader of a value, the rule belongs on the value's producer, not at each reader.

**3. The process rule this cost, and it was the reviewer's to run.**

Changing what a function's return value *means* is a contract change, and a contract change is not local however small the diff looks. The reviewer proposed a one-function fix and called it "the fix"; the function had two readers; the implementer took it at face value; a gate list then held a green run against half a defect.

So: when a proposed fix alters a contract rather than a body, the report carries the **caller list** and what each caller does with the value — grep the symbol, count the readers, state the count. It costs two seconds and it is the difference between a fix and half of one. The same question belongs on the implementing side before a contract change goes out.

### Batch 55c: a replacement branch inherits the device state of the branch it replaces

**1. Two builds of one app share an install.**

`_signOut` became `if (ApiConfig.enabled) { … } else { <the Firestore steps> }`. The else branch's comments were a specification of what a sign-out has to retire: the Firebase Auth session (*"the next person … holding a valid `request.auth.uid`"*) and this device's push token (*"a privacy leak, not a stale badge"*). The API branch retired the API's session and the Postgres copy of the token. It assumed each device runs one build or the other.

It doesn't. At the flip, every install *upgrades* into the API build and keeps the Firestore build's Firebase session and its Firestore-filed token. The live Cloud Function still sends to that token as OS-tray `notification` messages, which no guard in the app can suppress. The defect was latent until an API build ships, and after that it applies to every existing user, not to a corner case.

When a branch replaces another behind a flag, read the replaced branch's comments as a list of **duties**. For each one, ask whether the state it retires can still exist under the new flag. An app update keeps the old build's state.

**2. Retire a copied secret at its source, not in each store that holds it.**

The reviewer proposed a Firestore `unregister` before ending the Firebase session. That deletes only the document under the *current* account's phone. After a different person signs in on an upgraded install, the legacy copy sits under a phone that has already been forgotten, so the fix would have missed exactly the case it was for.

The implementer departed from it and killed the token at FCM (`deleteToken`). Every copy, in every store, becomes a token FCM answers `UNREGISTERED`. The kill needs no account, which matters because the bearer is gone after sign-out. The live sender already prunes that code, so the legacy document cleans itself up the first time anything sends to it. A server-side forget can only remove what its own store holds. When a secret has been copied into stores you can't enumerate, prefer the fix that needs no enumeration.

**3. An owed action is marked before it is attempted.**

Anything that must survive a dead signal needs its "still owed" mark written *before* the attempt and cleared after it succeeds. Marked only on failure, an attempt that never returns, because the process died mid-call, leaves no mark, and nothing ever finishes it. The mutant that writes the mark only on failure is the test for this, and it goes red.

### Batch 58a: a code that names a failure is not a code that names the state

**1. Read what the answerer says its code means before acting irreversibly on it.**

58a ended a session on the client whenever a signed request came back 401 with any of `session_revoked`, `token_invalid` or `unauthenticated`. Ending the session cleared the store, refresh token included. Only one of those three is a statement about the session: `session_revoked` comes from the database (`app_session_assert`).

`token_invalid` is the verifier's catch-all for any signature failure, including an unknown `kid` after a key rotation. The verifier's own documentation disclaims the question: *"Only the signature and the clock are checked here. Whether the SESSION is still live is the database's answer."* `unauthenticated` on a request the client *signed* means the bearer never arrived, for example because a proxy stripped the header. The refresh does not use the signing key at all, so in both cases the refresh token was still good and a refresh would have recovered the session. The client destroyed it first.

That would have turned every server-side key fault into a mass, irreversible sign-out. Every user would have had to redo a paid OTP at the moment the fault was being fixed.

It was built with the control doing the work. Against a mock whose refresh succeeds, the two verifier codes ended the session without trying a refresh, while `token_expired` against the same mock recovered. The fix routes an ambiguous refusal through the authority that can decide: the refresh. If the refresh is refused, the session ends. If the refresh is good and the retry is still refused, the client throws and keeps the store, because the session has just been proven alive and the fault is the server's.

**2. A "retries are forgiven" rule is tested at the count that breaks it, not at two.**

The server forgives a refresh token presented again within thirty seconds, so a client that lost the answer can retry. It had been tested with two presentations. The rule has two bounds: the clock, and a cap of three siblings. Driven through the real door, four concurrent presentations of one refresh token counted the fourth as theft and revoked the whole family.

The client has five instances that can refresh, each with its own single-flight, all over one shared store. Today at most two of them race on an app open. The limit is two signed features away (closed in 58d, one flight per process). A grace rule is two bounds, and a test that exercises one of them has not tested the rule.

**3. A single-flight belongs on the thing that is single.**

Each client's refresh flight guaranteed one refresh per client. The refresh token is one per process, because it lives in one store. A flight per client over a secret per process means N flights. The flight has to be keyed to the store, and not to the store *object*, because each call site constructs its own.

### Batch 59c: `MetadataDirective: 'COPY'` is the object store's `SELECT *`

**1. Promoting untrusted content to a public surface should replace its metadata, not inherit it.**

U2 moves a checked upload from the private bucket to the public one with a CopyObject. With `MetadataDirective: 'COPY'`, the copy carries every header the *uploader* set on the presigned PUT, and the store keeps unsigned ones. Built against a real store: a signed-in user's PUT carrying an unsigned `Cache-Control: public, max-age=31536000, immutable` was accepted, carried by the move, and served on the anonymous public read. Nobody decided that header. It reached the public surface by inheritance.

**2. Work out which inherited header does the harm before fixing all of them.**

The type was signed and served with `nosniff`, so a hostile `Content-Disposition` or `Content-Language` changed nothing a browser renders. The harmful header was Cache-Control. A one-year `immutable` meant a moderator's takedown could not reach any browser or edge that had already fetched the image. Knowing which header does the damage is what showed that the fix belongs at the move, not in a refusal list on the upload.

**3. Fix it at the one step every public object passes through.**

`MetadataDirective: 'REPLACE'`, with the server's own content type and cache policy, drops every uploader-chosen header in one line. Measured: COPY served the uploader's cache policy, disposition and language, while REPLACE served only the server's. It also means Cache-Control never has to be refused on the upload, where browsers add `no-cache` themselves. That makes it an allowlist of what the server sets rather than a denylist of what an uploader might send.

### Batch 59d: a sweep set is complete only if every terminal state has one

**1. A never-finished upload and a replaced one had sweeps. A finished-but-never-attached one did not.**

Uploads are cleaned by two sweeps, each owning one predicate: never finished (`completed_at IS NULL`), and finished then replaced (`detached_at IS NOT NULL`, set only when an attachment is replaced). An upload completed and then never attached matches neither. Built with four rows two hours old: the never-finished row and the replaced row were each swept, which are the controls, while a finished-never-attached public image and a finished-never-attached chat image were kept for ever.

A public image is moved to the public bucket when it completes, before any attachment or moderation. So a photo someone picks and then cancels the form over stays publicly served on the platform's domain, attached to nothing, reviewed by no one and never removed. And one upload kind was accepted by the sign door even though no door ever attached or read it, so every upload of that kind was an orphan by construction.

List a row's terminal states and name the sweep for each: never finished, finished and attached, finished and replaced, finished and never attached. A state with no sweep is an orphan class.

**2. Extending a sweep makes its guard load-bearing in a new place.**

The fix extends the replaced-photo sweep to cover never-attached uploads past a grace window, under the same "not referenced anywhere" guard. That guard was already pinned complete against the catalogue's own foreign keys. The extension turns an existing convention into a rule: every reference to an upload must be a real foreign key. A reference held in a document field or a text column is invisible to the pin and to the guard, and an upload attached that way would be deleted after the grace window.

## The fix for a spelling-denylist can be another spelling-denylist (59e F3)

A guard meant to enforce "the store proxy has exactly two doors" matched `handle <matcher>` blocks in the Caddyfile and `deepEqual`'d them to `['@public','@signed']`. It passed a third door spelled `handle_path /b/*` — a different Caddy directive the `/^\s*handle\s+/` pattern never matched — while a live proxy forwarded `/b/*` to the backups bucket (`GET /b/archive/... → 403 AccessDenied <BucketName>pgbackrest`, i.e. forwarded, not refused by the door). The keyword `handle` was the spelling; `handle_path` is its synonym, and enumerating one synonym is a denylist. The lesson is not only "match the property" — it is that the guard written to *replace* a spelling-match was itself one, so a caught spelling-denylist earns a second look at its fix. The property here is "how many doors forward to the store": every door adapts to a `reverse_proxy` handler, so count those, and count them in the language each guard runs in — walk the JSON of `caddy adapt` for `handler === "reverse_proxy"` where caddy is installed, and `/\breverse_proxy\b/g` over the comment-stripped source where it is not. Two homes because the db suite has no caddy binary; both were shown to give real=2, mutant=3.

## "X and nothing else" has a verb axis, not only columns and rows (59e F2)

A test asserting the API's object-store credentials "reach their two buckets and nothing else" checked `PutObject → 403` and `ListBuckets → 403` against the backups bucket — the write and enumerate verbs — and never `GetObject`. Read is the disclosure that matters: the backups are the entire database, all PII, and a policy that granted `GetObject` on `pgbackrest/*` left both existing assertions green. When a claim is "reaches X and nothing else", the forbidden target has an action axis — read / write / list — and a denial of one verb is not a denial of another; for a store of secrets, read is the verb to pin. The detail that makes such an assertion kill a mutant: assert **403-not-404 on a missing key**. The grant is evaluated before the key is looked up, so a denied read answers 403 for any key while a granted read answers 404 (NoSuchKey) for an absent one — checking a present key, or accepting any 4xx, would not tell the two policies apart.

## A LIMIT bounds the rows returned, not the rows examined (H4a → H4a-1)

A cost claim of the form "N rows at most" is a claim about an index, and it is only true when it names the one that makes it so. H4a's pending cap said "one probe of `listings_owner`, ten rows at most". `listings_owner` is `(owner_id, posted_at DESC, id)` and carries no status; the probe filtered `status = 'pending' AND deleted_at IS NULL` on the heap, so for a seller with 300 approved listings and none waiting it examined all 300 to answer zero — Rows Removed by Filter: 300 — on every create, for as long as they sell. The `LIMIT 10` bounded the output and nothing else. Two things about the measurement, because both were nearly missed. First, the fixture: a table holding only the seller's 300 rows made the planner choose a sequential scan for every role, which taught nothing; the plan became real only once a second seller with thousands of waiting rows gave the planner a choice — and at that size the owner-led index won, so the cost was the seller's own catalogue, not the global queue (a first reading feared the latter and was retracted). Second, the role: the plan that is billed is the app role's under row security, not the owner's. The policy's OR forces a heap recheck, so the app role gets an Index Scan and never an Index Only Scan there — the assertion to pin is the index name and Rows Removed by Filter = 0, not the node type. The fix is the index in the query's own shape, `listings (owner_id) WHERE status = 'pending' AND deleted_at IS NULL` (0297), measured as `mokawlon_app` through `withActor` with a catalogue control that the role can see the index: none waiting examines nothing, twelve waiting examines ten, and with the index dropped the old plan returns with 300 removed.

## A plan measured as a role must print, in that session, who it is and what it can see

Two instrument failures in one verification round, each producing a green that was the absence of the mechanism. Measuring as `mokawlon_app`, the account id was set from a subselect on `accounts` by phone — which row security hides from that role — so `app_account_id()` was NULL and both arms showed a flawless zero-row index scan in three microseconds. And `psql -c "CREATE INDEX …; VACUUM ANALYZE …"` is one implicit transaction: VACUUM refuses inside it, the CREATE rolls back silently, and the "restored" arm ran on a tree with no index. Neither was caught by the plan; both were caught by an adjacent control — `current_user`, `app_account_id()` and a `count(*)` of visible rows printed in the same session before the EXPLAIN, and the catalogue's `indexdef` printed after every restore. A measurement as a role carries those three lines or it is a measurement of nothing.

## A fallback path inherits none of the main path's guarantees (H4c-1 → H4c-1-1)

The photo ladder strips EXIF — the GPS coordinates a camera writes into a file — with `keepExif: false`, on the path that re-encodes. When both encodes fail it hands back the picked file untouched, typed by its extension, and `.jpg`, `.png` and `.webp` are on the public-image type allowlist; the server never reads the bytes and serves the object under the signed type with `nosniff`. So a camera JPEG the platform could not re-encode would have gone public with the seller's home in it, through a branch written to keep an upload from failing. Nobody decided that; it was reached. The consumer could not refuse it because the ladder's result did not say which path had made it — a compressed file and the original look the same to a type check. The fix is one field, `LadderedPhoto.reencoded`, set false by both fallback paths (the as-is original and the GIF kept whole) and refused by the API uploader before a byte is sent; the Firebase path keeps storing the original as it always has. The question to ask of every `?? fallback`: what did the main path promise that this branch does not, and can the caller see which one it got? Verified by run in an archive copy of the app, not in the shared tree: the gate removed, 4 pass 1 fail; the rungs swapped on the wire, 4 pass 1 fail; restored, 5 pass.

## An index name is not an index shape, and rows returned are not rows examined (H4b → H4b-2)

A plan test for the moderators' "told already" check asserted the scan's index name and `Actual Rows === 0` over three hundred old same-title notices, and read that as proof the `created_at` range was served by the index. Rebuilding the index under the same name without its range column — `(account_id, title)` — left the test green while the plan read all three hundred entries and threw them away: `Filter: created_at > …`, `Rows Removed by Filter: 300`. Both assertions were satisfied by an index that did not do the thing, because a name says nothing about columns and `Actual Rows` counts what a node returned, not what it examined. The fix is the pattern H4a-1 had already used: a catalogue control on the index's shape, matched against `pg_indexes.indexdef` before any plan is read, and `Rows Removed by Filter` asserted zero on the scan node. Four arms show the pair earns its place: the shipped index green; the same-name range-less index red at the shape control; the right columns in the wrong order, `(title, account_id, created_at)`, also red at the shape control — and that one rows-removed alone would not have caught, since both leading columns are equalities and it still reads nothing; restored, green. A mutant that widened the interval would only have tested the test's own literal.

## A write that moves stores has every writer of that entity as a sibling (H4g B1 → H4h-3)

H4g moved the customer's project edit onto the API through the edit form and left a second door — the feed's "edit details" dialog — writing Firestore on an API build. The dialog answered success, the card updated in memory, and the row the app actually reads never changed: a lost write reported as done, and missing from the batch's own list of what was still outstanding, because that list was written from the screen the batch was built around. When a batch moves a write to a new store, the set to enumerate is every caller of every old-store writer of that entity — each placed in the branch it runs in on the new build — not the doors the feature was designed through. Verified closed by the artefact that showed it: the same dialog on the API path now sends the whole project with only its details changed, and a row with no API address is refused with nothing written anywhere.

## An owner reader that blanks the owner makes every "is this mine" false (H4h-1 H1)

The API withholds an advertisement's owner, and the owner readers kept that shape for the seller's own rows — `publisherPhone: ''`, `ownerPhone: ''` — while every detail page decided "is this mine" by comparing that phone with the signed-in one. So on an API build a seller was a stranger on their own listing, property and announcement: no delete, no status, a button to call themselves. On the announcement page the moderator route was inferred from "not mine", so a moderator deleting their own announcement sent it to the store the API build does not read, and it was reported done. The suite was green because its fixture was built in the Firestore shape, with the phone filled in, and the API path never produces that shape. Build a page's fixture through the reader the app uses. The fix already existed one board over: the projects' owner reader stamped the bearer's phone on rows that are, by construction, the bearer's own. And a role inferred from an unknown ("not known to be mine") must take the safe path — the owner's door, which the server refuses if it is not theirs — never the privileged one.

## A normaliser is pinned only by the raw input that needs it, fed past every upstream normaliser (H4f/H4g trims)

The app's trade list spells one trade with a leading space, and every lookup trims before matching the catalogue. That trim is load-bearing for exactly one real entry, and removing it left both suites green: every fixture used an already-clean label. The first pin written for it was green with the trim deleted too, because the model's own constructor trimmed the value before it reached the lookup — the raw input never arrived where the normaliser runs. A pin for a normaliser must put the real un-normalised input past every earlier normaliser and be shown red with the normaliser removed. And a whole-set pin between two lists must bite on what normalisation cannot remove: a no-break space inside the name turns it red, where removing the leading space leaves it green by design.

## One constant in three sites is still three readers; a decision's reason is a claim about another component (A1, B3)

Consolidating three copies of the lapsed-licence rule into one constant removed the drift between copies and pinned nothing at the sites: the owner detail and the moderator queue each survived having the splice replaced by `false`, and moving the boundary from `<=` to `<` survived everywhere, because the only lapsed fixture expired years ago. The pin that holds a shared rule is one row at its edge — expiring today, computed in SQL — read through every surface that splices it, and the next day read again. Separately, the app refused an uncatalogued city "because a project with no city would be announced to nobody"; the component that announces keeps a null city as everyone, and its own test says so. The decision was right for the opposite reason, and a wrong reason is what a later reader uses to reverse the decision. When a sentence justifies itself by another component's behaviour, run that component's test for the case.

## A release decided from one holder's view assumes one holder (H4i-1 → H4i-3)

Every photo door let go of each upload dropped from its own row, without asking whether another row still held it — though the database already counted every holder. One upload on two listings: editing the first let the upload go while the second still showed it, and the second's unchanged save was refused, because every door refuses an upload that has been let go. Nothing was deleted — the deletion sweep's own guard kept the object — but a seller was told a photograph their listing displayed was unknown. The fix has three parts, and the last is the durable one. One door lets go only what nothing holds. Every one of the seventeen sites records what it held, changes its rows, and only then releases — the old order released while the site's own row still held the upload, which under the new rule releases nothing, and a day-late sweep would have hidden that. And the invariant sits on the data: a trigger refuses to let go of a held upload whoever writes it, so a mis-ordered site, or one written next year, fails loudly in its own test instead of quietly a day late. The shape to look for: a decision taken from one participant's view about a thing many participants share — make the shared count decide, after the participant's own change has been counted.

## A stated reason names a mechanism: measure the mechanism, not the sentence (H5-1a)

The migration that gave quotes their milestones explained the gap it closed: the app role could not write the milestones table because its column grants locked the column naming the quote, so no insert could name it. The grant graph said otherwise — the app role held insert on every column. A direct insert as the contractor succeeded. And a test already in the repository had done exactly that for months. What was missing was a route, not a privilege. The change was right; the sentence explaining it credited a protection that did not exist, while the real one — a trigger refusing any write by someone other than the quote's contractor — went unnamed. That is how a real defence gets weakened later, by a reader who trusts that something else already does its job. When a change explains itself by a privilege, print the privilege; by a policy, print the policy; by a trigger, show it refusing.

## A gate on a field is a gate on every value derived from it (rev, H5-0a)

0305 gated a project's description where the view holds it — `details`, its folded `search`, the free-text answers — and three copies outside the view stayed public: the address, minted from the brief's opening five words, on every card link, canonical and sitemap entry; «عروضي», reading `details` off the base table; and a completed job's default title, `left(details, 200)` into a table anyone may read. An address cannot be gated per caller, so a value derived into one must come from something ungated. When you gate a field, grep it as a SOURCE — in SQL bodies and in core calls — not only as a column the gated surfaces select; each hit either asks the gate or stops reading the field.

## A premise about who can reach a list is a claim about the door (rev, H5-0a)

«عروضي» read the description off the base table on the premise that only contractors have offers. That was the clients' convention: the door that files a quote, its policy and its trigger all admitted any signed-in account, as Firebase had. When a gate's correctness rests on membership of another set, find the line in the database that enforces the membership. If there is none, the gate is as wide as the widest door into that set — and a check on INSERT does not see the UPDATE that re-files.

## Grow each set a cost could follow, one at a time (rev, H5-0b-1)

"The trades clause costs the board's size" was read off a fixture where the open board and the requests table were the same 20,000 rows. Holding the board fixed and adding 20,000 closed rows doubled the cost: it followed the table, history included, because a child policy that re-enters its parent's row security scans the whole parent when the planner hashes it. And four measured points read as a curve hid a cliff that one statistics change later removed. Vary the returned set, the scanned set and the history independently, and print the plan beside every measured point — a number without its plan is a point on an unknown cliff.

## Ask the store what it holds, not the build what it is (rev, H5-0b-2c)

The API board holds open projects only, and the chips that offer closed ones were hidden behind the build's API flag on the one page the batch touched — while the contractor's own «الطلبات» tab, the same board on a second page, kept them. A capability of the data belongs to the store that serves it: asked of the store, it is true or false with the store on every page at once, where a build flag has to be remembered page by page and is forgotten on the page nobody opened. Before gating a divergence, list every screen the data reaches by the read's callers, not by the page in hand.

## A check that asks "was this said?" must ask about this, not about its kind (rev, H5-1b-1)

The quote's "told already" check looked in the customer's inbox for any non-system notice of type `serviceRequested` from the contractor about the project — a type the payment-plan doors also write, and every Firebase notice the ETL loads. It answered "somebody said something of this kind", not "this quote was announced", and a plan-shaped notice silenced a real first quote. Keep the answer on the thing it is about — the quote now records when its customer was told, written by its door alone — or key the probe on something only this event writes; and check a probe's key against every writer of what it reads, the loader included.

## A clamp written field by field misses the fields inside a list (rev, H5-1b-3a)

The cubit clamped every term of a quote "here as well as in the form" — price, duration, validity, each cost line, the VAT rate — and passed the milestones through as the form typed them, because they were a list rather than a field. The door's schema bounds every milestone's amount and duration too, so a stage typed with an extra zero lost the whole quote to a 400 that named no field, where Firestore had clamped it silently on read. Clamp a nested record through the one function that already bounds all of its fields — its model's fromJson — and take the list of bounds from the door's schema, nested ones included, not from the form's list of inputs.

## Provenance is a claim: trace who decided before telling the owner (rev, H5-1c)

An owner question said a reviewer had decided that a contractor's cost split is their own, and credited the reviewer with the risk behind it. The record said otherwise: the customer's list of quotes was built without the cost lines and no reason was written down; a later review found the exclusion was held only by the query's column list, and the fix recorded the reason and pinned it with a test; the risk was recorded nowhere. Misattribution lends a silent build choice the authority of a decision, and puts a name on an argument that should stand on its own. Before writing who decided, find it — the commit that introduced the behaviour, `git log -S` on the sentence — and give an argument no author the record does not.

## A column added to a column-granted table is granted to nobody (rev, batch B)

`requests` is granted to the reporting login column by column, so the flag B1 added was readable by the app and the owner and by nobody else — a hide nobody chose. B2 granted its own new column to the reporting login explicitly, because a view needed it; B1's column was in no view, so nothing failed and nothing flagged it. On a table granted column by column every new column is a decision per login: state the set — every column the reporting login reads, except a list hidden on purpose — and pin the set rather than the column, so the next column is decided rather than dropped.

## 2026-09-28 — batch J/H5-1d: a remedy is run in the topology it was written for, and a withheld value is followed by the event, not the route

"Then reconnect" is a claim about WHICH session. `ALTER ROLE … SET` reaches a session when it starts, and behind pgbouncer the client's reconnect starts none: the pooler hands back the server connection it already holds. This round's remedy was run verbatim through pgbouncer 1.25.2 on the repo's own config. Five fresh clients all landed on the one pre-ALTER backend, with `jit = on` every time, until `RECONNECT` was issued on the admin console. The change was motivated by the pooler, and its remedy had been verified without one. Run a printed remedy in the topology that motivated the change, not the one on the laptop.

A withheld value is followed through every row the ACTION writes, not every field the ROUTE serves. The customer's counter wrote a round (D12/D18/D19, fixed) and a notification (K1 `actorId`) in the same transaction. The fix and its raw-body pin covered the route family, and the id still reached the same contractor from the inbox. Through the announcement it also reached contractors who had never dealt with the customer. List the event's writes, then each write's readers.

A control that asks a session-dependent function answers for that session. `pg_jit_available()` is false whenever the caller's `jit` is off, so "can this server compile" asked from a session that inherited `jit = off` reports a server without LLVM. Neutralise the session's own setting (`SET LOCAL jit = on`) before asking about the server. And a parser lesson recorded for one tool is a set: the infra README says pgBackRest has no inline comments, pgbouncer has none either, and its example carried two, one of which stops the file loading.

## 2026-09-28 — batch J verification: a fixture's stale key can be the test's adversary, and a decision's reasons are checked like code

When a wire stops sending a field, the fixtures still carrying it are not all drift. In a test that proves the client IGNORES the field, the stale key is the adversarial input, and deleting it keeps every assertion green while removing the only input that could fail them. Measured: a mapping written in the file's own idiom (`if (visit?['proposedBy'] is String) 'visitProposedBy': …`) was killed by three tests before the cleanup and by none after. Before deleting a key a fixture "should not have", find the assertion that reads its absence downstream; keep one adversarial row and name it.

A decision's recorded reasons are claims, and they get the same check as code. "A refusing process fails the deploy's smoke test and rolls back" cited a deploy.yml that exists in no tree; the one deploy script removes the running container before starting the new one. "statement_timeout bounds a compiled plan" was measured false: a 150 ms timeout cancelled a cold JIT compile only when the compile ended, 1.4–1.7 s later. A timeout is checked between steps, and an uninterruptible step runs past it. Find the line a reason rests on, and measure the bound it claims. An enumeration handed to the owner is a set claim too: sweep the writers before writing "five".

## 2026-09-28 — A button's question and the door's answer are one property: ask both as the app role, in the state where a row exists but the caller cannot see it

H6-1's page asks F2 "may I review?" and F1 then writes. F2's `canReview` is `can_review`, a SECURITY INVOKER function; F1's refusal is `review_write`, a SECURITY DEFINER door. Both answer "has this rater reviewed this job?" from `reviews`, but the door reads every row and the helper reads only what `reviews_read` shows the caller — and a moderator's takedown is exactly a row that exists and its author can no longer see. So after a takedown F2 says yes, F1 says `already_reviewed`, and the page offers a review it can never file, then prints «شكرًا، تم تسجيل تقييمك». The test pinning that `can_review` "answers the same question the button asks" connects as the owner, so row security never ran in it. When a read predicts what a write will do, list the states where existence and visibility diverge — soft-deleted, legacy, suspended, hidden — and assert that the two agree, as the app role, in each. A predictor and its door with different security modes are two implementations of one rule.

The client half is the same shape one layer up: F2 already answers the button's own question, and the page derived it from a neighbouring field (`review != null`). Every fixture paired the two fields in the only states where they agree, so a mutant reading the other field survived 1,297 tests. A fixture proves which field a client reads only in a state where the fields disagree — build that state, or the test cannot tell.

## A relative flag should retire the absolute id it replaces (rev, H5-1d)

The quote readers gained `proposedByMe` and each round's `byRole`, so a client could tell whose move it was without knowing any account id — and the account ids stayed on the wire beside them: the contractor's reads carried the customer's id in every round and on the visit, the handle the board withholds from contractors by decision. No client read them. When a field is added so that clients stop needing another, take the other off the wire in the same change and pin its absence on the raw body — an identifier kept in case is a disclosure nobody chose.

## Execution time is not plan time: read the JIT block (rev, batch B / J)

The contractor directory's trade page took 836 ms on 812 buffers, and the plan's top node carried the time while every child below it took about 10. It was compilation: the planner's estimate crossed `jit_above_cost`, and 826 ms went to building code for 10 ms of work — on every request. When a node's time dwarfs its children's, read EXPLAIN's JIT block before blaming the plan; and a login that serves milliseconds of work per request should not compile at all — set it on the role, since a pooler may drop the client's connection options, and refuse to start without it.

## 2026-09-29 — A guard that only saves a read has no symptom on screen: pin it by counting the reads

The project page asks the review store only for a completed project with a hire (true until H6-2 fix 1, 29 Sep) (`widget.askedService.isCompleted && hired != null && …`). Deleting `isCompleted` changes nothing a customer sees — an in-progress card never reads the answer — so all 1,306 tests stayed green, before H6-1's fixes and after them, while every in-progress project page would pay one more F2 request, and on a Firestore build one more billed document read, per view. Every assertion in the suite was about what the screen shows, and a condition whose only job is to avoid a read is invisible to all of them. When a branch exists to save a read, write the test in the state where the branch is false and assert the call count (`asked` is empty), not the pixels.

## 2026-09-29 — An ignore rule names a path's type as well as its name

`backend/*/node_modules/` matched a directory and nothing else. Worktrees that symlink node_modules to the main checkout's install showed each link as untracked, a broad `git add -A` committed one, and cherry-picking that commit onto the main checkout replaced the real install — git treats an ignored path as expendable. Made as a symlink in every package directory, seven of eight were unignored before the fix and none after; the one already ignored (`webapp/.gitignore`'s `/node_modules`, no slash) was the control that showed the check could say "ignored". When a rule protects a path, test it against every form the path takes in any checkout — directory, symlink, file — with `git check-ignore` on each, not only the form in the checkout you are standing in.

## 2026-09-29 — A test pins whatever it is given: read the record before pinning a gate the code inherited (rev, H6-2 F1)

The profile's review waited for the project to be مكتمل, and H6-2 carried that gate to the API with a test named THE COMPLETION GATE and a killed mutant. The gate came from the Firebase app, present at the 2 September split. The owner's latest answer on the same question, AI on 12 September, went the other way: reviewing opens with the hire, "an act the contractor cannot withhold". 0070 had removed the database's clock on purpose, and the commit described that as an omission ("asks no completion"). The cost was measured: a customer's only road to reviewing a contractor who never finished was to mark the job done, which added a finished job to that contractor's record. When the button and the door disagree, that is a decision point, not defence in depth. Find the record's latest answer (the decisions file, `git log -S` on the rule) before pinning either side, because a test makes whatever it is given look decided.

## 2026-09-29 — A gate is a claim about a runner, not a file: read its last run (rev, H6-2 F2)

Each store is chosen by `ApiConfig.enabled`, a compile-time constant set by `--dart-define`, and no run passed the define. So the API side of every choice, including the one line H6-2's fix turned on, could be undone with all 1,316 tests green. NOTE5-1 added the API build's own run and named CI as its gate. But CI has started no job since at least 13 September: 348 of the last 400 runs ended within 30 seconds, every job refused before its first step ("recent account payments have failed or your spending limit needs to be increased"), and every run is marked failed. The new check's red would look like every other red. A workflow file that never starts proves nothing, and a check that is always red carries as little signal as one that is always green. Before calling a test gated, read the gate's last run: check that its jobs started (steps above zero), and that it was green recently enough for a new red to mean something.

## 2026-09-29 — A fixed wait fails loudly on "it happened" and silently on "it never happened" (rev, H6-2 harness)

The worker test gave a second round 150 ms to arrive, and a stopped worker 60 ms to prove it stayed stopped. Under load the first window failed red and refused pushes, so it was widened to 5 s, which let a schedule a hundred times too slow pass (red 10/10 before, 0/10 after). The second window failed the other way, silently: a stop that stops nothing passed 11 to 13 of 30 runs at a load average of 55, both before the widening and after it. And the file's other schedule test counted the first sweep's queries for a property about rounds. That sweep repeats until it answers 0, so one round counted as two, and the test passed with the schedule removed. A check that something never happens needs its wait derived from the thing that would happen, or no wall clock at all, as the fix's mock timers do. And a counter has to count the unit the property names.

## 2026-09-29 — A client that predicts a server's outcome inherits the server's whole rule, not its happy path

E-1's cubit marks a schedule complete the moment its last milestone is paid, because "the database completes the project on the last payment". The database's rule has a second clause, written for an abuse: a schedule completes only if the contractor accepted it or it pays at least the total they last accepted. Every fixture was the happy path, so the prediction and the database agreed in all of them; the one state where they disagree — the customer drops the unstarted milestones and pays the rest — is exactly the state that clause exists for, and there the phone said «اكتمل» while the database held the job open 240,000 short. When a client predicts what the server did instead of reading it back, list every clause of the server's rule and build the state in which each one says no. Cheaper still, read it back: one GET after the one move that can complete a project costs less than a test for every clause.

List the doors as well as the clauses. E-1's fix read the schedule back after every move — the door the finding had walked through — but `plan_accept` runs the same `plan_recount`, so a contractor accepting the shrunk, paid-up schedule completed the project while their screen, which only mirrored the acceptance, still said it was open. A fix that reads back after one door owes the same read after every door that can produce the outcome: find them by searching for the rule's function, not by remembering which door the report named.

## 2026-09-29 — A mocked refusal proves a sentence only if the real route can send it

plans_api_test pins the plan's "thirty milestones" sentence against a mocked 422 `too_many_stages`. The real route never sends it: its request schema caps the array at thirty, so the validator answers 400 `validation_failed` first and the app prints the generic line. A mock answers whatever the test tells it to. Before pinning a refusal's wording, produce that refusal from the real route once — a db test through inject, or the app's own client against a served API — and mock only what you saw.

## 2026-10-02 — Hide an action by the door's own predicate, not a neighbour that usually agrees (rev, E-2 LOW 2)

The plan page offered «تعديل الخطة» on a finished API schedule, and every save came back `finished`. The first fix hid the button when the schedule was complete and its store refused finished edits. Firestore's `savePlanStages` saves a finished plan, so the refusal is a capability of the store, not a property of the state. But the API refuses by the PROJECT: no draft unless it is in progress (`plan_needs_hire`), no edit once it is completed (`plan_finished`). The page hid by the SCHEDULE's completion. The two agree wherever a schedule exists, because each door that finishes one finishes the other. They part where none exists: a project finished with «تم إنجاز المشروع» before any schedule still offered «إنشاء خطة الدفعات», and E2 refused it (`no_hire`, built). When a page hides what a door refuses, read the door's own condition, then check the states where a neighbouring predicate stops agreeing with it, starting with those where the thing it reads does not exist.

## 2026-10-02 — A rule for both sides is two rules: assert each side (rev, E-2 LOW 1)

The all-paid line was drawn for the customer and for the contractor, and every assertion looked at the customer's screen. Drawing it for the customer alone left all 44 tests green, though the contractor is the one whose acceptance the line names. A behaviour promised to two parties needs a test per party, or one test that looks at both. A mutant that drops one side is the cheapest way to see which you have.

## 2026-10-03 — A blanket exit decides what a run can still see: close where the leak starts (rev, S-1)

A db test's cleanup failed with its connections open, and the runner waited on them forever: the hook hung. Forcing the exit (`--test-force-exit`) ended the hang, but it also ended each run the moment its last test finished. A failure arriving after that point, from a timer the test left behind that rejects or asserts 200 ms later, went from exit 1 with its error printed to exit 0 with nothing printed (measured with each arm's own test:db flags, Node 26.5). The hang had one cause: a teardown that cleaned before closing. Closing in `finally` removes it without forcing anything. The same failing cleanup now exits 1 with its error, and late failures stay red. Before adopting a blanket that turns one symptom into an exit, measure what else it turns green. Then fix the leak where it starts, and keep the blanket out, or declared and justified.

## 2026-10-01 — A signed address is a capability with a clock: whoever keeps it, or keys a cache by it, inherits that clock

E-3a resolves a private photograph to a five-minute signed address and keeps it four minutes, so the resolver never hands out a lapsed one. But two other holders got the same address. The widget kept its own copy for as long as the page was open, so after five minutes it handed the strip a dead address for every picture not yet fetched. The image disk cache keys by URL, and a signature is part of the URL, so every signing of the same object became a new 90-day entry that nothing would ever ask for again. The signer's lifetime rule bound only the code that knew about it. When a value expires, list everything that stores it — state, caches, keys — and give each one either the expiry or a key that does not carry it: here only the resolver keeps a signed address, for less than its life, and a private picture is signed at the moment it loads, fetched without the bearer, and kept in memory under the account and the API's own address — never under the signed one, never on disk.

The clock travels with every copy, including the one a fix adds. The first fix asked again on a timer, which gave every picture already drawn a new address; the memory cache keyed by URL as well, so a page left open downloaded each private photograph again every four minutes and blanked it while it loaded. Re-signing on a schedule pushes the clock into the image cache. Sign at the moment of need, and key what was drawn by what does not change.

## 2026-10-02 — One widget test takes the network from the whole file

A verification file mixed plain `test()` cases, which drove the app's real HTTP client against loopback servers, with `testWidgets()` cases. Once a file holds a widget test, flutter_test's binding installs its own HTTP overrides for every test in it, and every request answers 400 without leaving the process: the loopback servers logged nothing, and every path read as "refused". The control — the address E1 really gives, which must resolve — was refused too, and that is the only reason the run was not read as eight refusals. Keep real-network tests in a file with no widget tests, and give every refusal check a case that must succeed through the same client.

## 2026-10-03 — A cache that shares in-flight loads turns a stalled request into a permanent one

E-3a fix 2 fetches a private photograph's bytes once and lets the image cache share that load with every later draw of the same picture — the right shape, until the fetch never ends. The store's client had no deadline, so one hung connection left the cache holding a pending load under that key; every reopening of the page attached to it, the store was never asked again, and the picture stayed a skeleton for the session. Deduplicating in-flight work makes its slowest outcome everyone's: whatever a cache shares while pending must be able to fail, and the failure must then leave the cache — two duties, not one. Flutter's image cache keeps a failed load under its key, and hands the error to every later draw, unless something evicts it. NetworkImage and ResizeImage evict their own keys; PrivateImage left that to the ResizeImage the strip wraps it in, so drawn without one, E-3a fix 3's deadline turned a picture that loaded forever into one that failed forever. Give the load a deadline, then fail it with no wrapper and check that the next draw asks again.

## 2026-10-03 — Who may write a record is half the rule; until when is the other half (rev, E-3b-2)

The evidence on a payment milestone was guarded by WHO: only the contractor, only from their own completed uploads, only on an unfinished project. That rule was ported faithfully from production's `attachStagePhotos`. Neither door asked WHEN. Built through the API: after the customer approved and paid on two photographs, the contractor replaced them with another (200) and then erased the set (200). The customer then saw a paid milestone with no evidence, and the released uploads were scheduled for deletion. 0060 called that evidence "a record" and said it came in through the move, a sentence that a later door (E5) had already made untrue. When a row is somebody's proof, write down the state after which it stops changing. Then test every door that writes it at that state, not only the door the app happens to use.

## 2026-10-03 — A value dropped to satisfy one rule must still satisfy the others; run the branch in every state (rev, S-2)

0315 made a property's reviewer need a review time. The loader met that by dropping the reviewer whenever Firestore gave no time and no date. A second CHECK reads the same column: `properties_check3` needs a reviewer or a time on every row that is not pending. On a REJECTED row the drop left neither, the INSERT failed, and because nothing in the loop catches a row, one such document would have stopped every property from loading. The new test ran the branch with one status, pending — the only one where nothing else reads the reviewer — and passed. When a fix removes a value to satisfy one rule, list every rule that reads that value, and run the branch once for each state those rules tell apart, not once with a representative.

## 2026-10-03 — Pin what a guard stands on by value, not by a name or a behaviour that can stay the same while the thing changes (rev, S-2)

The whole-set test declared each SET NULL key's CHECK by constraint name. Postgres gives a freed automatic name to the next unnamed CHECK on the table. So a CHECK redefined under a recycled name — built: `engagements_check2`'s shape, back on `verification_requests.decided_by` — left the test green while the erasure it guards failed again. 0315's own DO block already knew names get reused; the test written beside it did not. The same round's other guard had the same shape. The triggers are enough only because no role but the owner can write the act and actor columns, and that was measured, not pinned: a later GRANT would have passed every behavioural test. Key a guard by the definition or the privilege it depends on, not by a name or a door's behaviour.

## 2026-10-03 — A leak nobody can attribute is a leak nobody can clean: mark what the runtime creates for you, not only what you create

INFRA-1 found 13 volumes no container used, 1.6 GB on the disk every session shares, and none of them could be deleted on sight: an anonymous volume has no name anyone chose and no owner, so telling this project's dead databases from another session's or another project's meant mounting each one read-only and finding this project's role in its catalogue or write-ahead log, or its bucket names, one volume at a time. Docker made those volumes because the images declare a VOLUME, not because a script asked for one, and that is why no script marked them. Adding `-v` stops the rebuilds and pushes that made them, but a volume left by any other path — a container removed without `-v`, by hand or by a script nobody has audited — would be just as anonymous. Give what the runtime creates the owner mark you give what you create yourself: `--mount type=volume,dst=<the image's VOLUME path>,volume-label=<owner>=1` labels the very volume the image would have made, and a stray is then found and removed by its label without touching anyone else's. Read that path from the image, not from memory: mounted anywhere else, the label goes on a new volume and the image still makes its own beside it, unlabelled, with the data in it.

## 2026-10-04 — A check that exempts a line stops looking at it, and what sits behind the exempted line is hidden

DOC-1's guard looks one line past every `///` line and flags a blank line or a plain comment there. It exempts an analyzer directive (`// ignore:`), because the analyzer reads through one, and the exemption is where the guard stopped looking: a blank line or a plain comment after the directive was never examined, though the analyzer joins a doc across either one, directive or not. Two more shapes the analyzer joins sat outside the guard's window for the same reason, a rule written as a line shape: a `/* */` comment, which does not begin with `//`, and a `///` trailing code on its own line, which never begins one. The guard agreed with the analyzer's own token stream on every block in the tree, before the fix and after it, so nothing showed the gaps. They appeared only when each shape the original accepts was planted and the guard stayed green. When a rule skips a kind of line, judge the first line past everything it skipped; and prove a copy of a rule against its original with the inputs the original handles, not only the inputs the tree happens to contain.

The remedy repeated the mistake once, from the other side. It exempted a `/** */` comment after a `///` block, reading a doc followed by a doc as one doc. The analyzer does the opposite: `findDartDoc` restarts the documentation at the `/**`, and the `///` lines above it document nothing. The exemption was judged from the shape of the line, not by running the original on it, and the control written beside it asserted the same judgement — so the mutant that counted `/**` as a gap, which was the right behaviour, was reported killed. A control is only as good as the source of its expected value: take it from the original, not from the reasoning that wrote the code.

Planted shapes are still a sample. After two rounds of them, a generated grid — every sequence of up to two lines between a doc and what follows it, at top level and in a class, run through the detector and through the analyzer — still found 21 of 567 inputs on which they disagreed, in two families nobody had planted: a doc ending on a closing bracket, and a doc under the annotations taking the declaration's documentation from the one above them. And the grid was a sample too: widened to three lines, with a second doc in its alphabet, it found a third family — a doc under the annotations behind a blank line or a comment — in 60 of 5,041. When a rule's inputs have a grammar, enumerate the grammar and diff the copy against the original over all of it, and state the enumeration's alphabet and length beside its result: a list of cases, generated or not, describes the attention that chose it, not the rule.

## 2026-10-04 — A decision to publish answers for the states it was asked about; showing a field in new states, or for longer, re-opens it (rev, OC-3)

OC-2 asked the owner whether a project's free-text answers — the access notes, a move's from and to — may be public, and the owner said publish. At the time only an open project had a public page; a closed one was its parties' alone (H5-1b-2). OC-3's closed tab made every closed, hired and finished project everyone's page, and every field on it inherited OC-2's answer: «البيت فاضي أيام الأسبوع» readable while a contractor works at that house, and afterwards, for as long as the row lives. Built as a guest, the page answered 404 before OC-3 and the notes after it. Asked, the owner answered differently for those states: hide the notes once closed. A decision record names fields and reads as permanent, but the question it answers described a domain — which states, and so for how long. When a change widens the states a surface shows (a closed tab, an archive, a history page) or how long it shows them, list every field the surface publishes, find the decision that put each one there, and check that its question named the new states; where it did not, the decision has not been made. To verify a narrowing like this one, plant the canary in the catalogue — a field of kind text that no code names — since a key the catalogue lacks is dropped in both arms and proves nothing.

The same round met S-2's loader defect in a second loader. 0317 widened the published-when-shown CHECK to `closed`, and one undated closed project stopped the whole requests load; the same harness then found `requests_check2` and `requests_check3` stopping it, dated or not. S-2's lesson was written about the properties loader and applies to every loader whose table gains or widens a CHECK: run it over the source's degenerate shapes — no date, a blank, words for a date, a missing lifecycle time — one document per rolled-back transaction, so every constraint a shape breaks shows at once rather than only the first.

## 2026-10-06 — A character allowlist is only as tight as its joiners: an extractor that splits on fewer separators than the rule joins with publishes the rest (rev, OC-4)

OC-4 publishes a project poster's first name and nothing else, through an allowlist: the first word, made of letters only, words joined by a space, an apostrophe or a hyphen. The letter classes were right — a battery of 42 names let no digit, address or symbol through. The leak was in the joiners: the extractor split on whitespace while the shape accepted a hyphen inside a word, so «محمد-القحطاني» and «Ahmed-AlQahtani Saud» were one word each and printed whole, family name included, on the board and both pages to any guest. When a rule publishes "the first part" of a value, the separators the extractor splits on and the joiners the shape admits are one set, decided together: list every way the source puts one part next to another — a space, a hyphen, an apostrophe, a no-break space, a direction mark, a typographic apostrophe — and test each as both a split and a join, end to end through the door that writes the value. The fix needs the same treatment as the rule: OC-4's fix admitted the combining marks to accept a decomposed «José», and with them a stack of marks that prints as typed on a public card; normalising to NFC accepts the first and refuses the second.

The same round: a card sentence put the name after a verb that agrees with its subject («نشره سارة»), and its test pinned the sentence with a woman's name. A template that holds a person's name, where the person's gender is not known, uses a construction with no agreement («بواسطة سارة»).

## 2026-10-07 — A fix that writes one value into many rows creates a tie group: check the tiebreak's direction in every index that key leads (rev, IX-1a)

OC-3's ETL fix gave every undated project one stand-in date, 1 January 2000, as its publication time — the right answer to a CHECK, and a 5,000-row tie on the board's sort key. Every board index was `(published_at DESC, id)`, id ascending, while the board reads `published_at DESC, id DESC`, so a page inside the run sorted the whole run: 2,503 rows and 5,802 buffers for 17 as the app login, against 22 rows and 96 buffers once 0319 turned the id. The OC-3 audit saw the mismatch and passed it because the open board had the same shape — a stand-down reasoned, not measured, on the one key the same round's fix was about to fill with ties. When a change writes a single value into many rows of a sort key — a stand-in, a backfill, a default — list the indexes that key leads, and measure a page from the middle of the run, as the app login, before calling the order safe.

## 2026-10-07 — A 404 that is ambiguous on purpose must not delete anything: the client reads it as "not now", never as "gone" (rev, SV-1/SV-2)

SV-1 and SV-2 opened each saved project and contractor through D2 and C2, and on nothing back unsaved it — off the device and, for a signed-in user, off the server through L3. Both doors answer one 404 for a project withdrawn and for one whose customer is suspended, for an account deleted and for one suspended — on purpose, since telling them apart would publish the suspension — and a suspension ends on its own. So a week's suspension cost the bookmark for good, and a new device would never see it. Each half was right alone: the server must not say why a thing is missing, and a list should not pay for the gone on every open. The defect existed only in the pair, in a client branch nobody reads as a privacy surface. When a client deletes, unsaves or forgets on "not found", ask whether that door can answer "not found" for a state that ends — a suspension, a moderation hide, an owner-only window. If it can, the client leaves the item out of this view and keeps the user's data; only the user's own act removes it, from a row that says the thing is unavailable. Kept and unseen is not free either: once the list has a cap, an item the user cannot see holds a slot they cannot free, so the cap needs that row, or must count only what the doors open.

The same round: the fix's page test asserted two things, and on the old code it failed at the first — how many reads ran at once — so it never reached the bookmark. A red that stops early proves only the line it stopped at; to show both arms of one claim, run a copy with the other assertions switched off.

## 2026-10-07 — A sentence saying another component handles a case is a claim until the line that does it is found (rev, NP and PL)

sweep.mjs said the properties loader quarantined an advert with no licence date, so the sweep's `IS NULL` arm was dead. The sentence arrived in a commit that changed only comments, and no quarantine was ever written: `properties_check1` refused such an advert, the INSERT threw, and the load — one transaction — rolled back every collection, on a shape Firebase's own sweep says legacy documents have. A comment that names another component's behaviour is a claim, not a mechanism: find the line that does it — `git log -S` on the sentence shows whether code came with it — and drive the case through the real component, one document per rolled-back transaction, before writing anything that relies on it.

The same round, twice more. The first plan for the fix rested on "Firebase's sweep already retired these"; but a Firestore inequality never returns a document missing the field, so the sweep never saw the adverts it was cited for — reasoning from what a Firestore query did starts with the documents it could not see: a missing field, another type, a value its equality would not match. And a guard was called equivalent "for every login that can insert into the table", while definer doors insert as the owner inside the app's own session: the population a trigger guard must hold against is every session that can cause the write, built as the app login, not the table's grantees.

## 2026-10-08 — A test that finishes a person's path through a privileged shortcut asserts an end they cannot reach (rev, PL2)

PL2's owner path moved an advert over with no licence number, completed the number as the loader, and switched it on: approved, active, on the board. The loader's UPDATE bypasses the publish trigger, and the trigger is what sends a content edit back to review; the owner's own write — the same UPDATE under the app login — set it pending, so switching it on left it on no board until a moderator approved it again. Every assertion was true of the database and false of the owner. When a test stands in for a step a person takes, take that step through their door, as their login, and assert the state they end in: a shortcut that skips a trigger skips the rule the trigger is.

The same round: a mutant reported killed by a new plan test was killed by an older catalogue pin. The plan test accepted either index for the city page, and on a database holding only its own rows the planner read the other one in order. Credit a kill to the test that goes red with the others absent: run the target file alone against the mutant.

## 2026-10-08 — A check that predicts a stored value must predict what the column keeps (rev, LB-3)

2026-10-08 — LB-3, verified by rev. A check that predicts a stored value must predict what the column keeps, not what was sent. numeric(12,2) rounds on write, so L10's unrounded expectation was wrong for every amount past the cent, and its own rounding of the VAT rate, `Math.round(x*100)/100`, disagreed with the column's on half-cents (1.005: JavaScript 1.00, Postgres 1.01). Round in one place, the writer, so the column has nothing left to round, and let the check mirror that one rule. A fixture of whole numbers cannot see a scale: every money test carries a value with more decimals than its column holds. And LB-3's test reached L10 only through `compare`, with the timestamps filtered out; through `run`, the call the pipeline makes, the same verifier found three more faults (LB-3b). A test that filters out part of what a guard compares certifies only the rest.

## 2026-10-09 — A trigger that changes other rows makes a load depend on the order its rows arrive in (rev, LB-3b)

2026-10-09 — LB-3b, verified by rev. A trigger that changes other rows makes a load depend on the order its rows arrive in. The hire's trigger rejected a rival still pending only if that rival had already loaded, and dated it with the load's clock, so one export order refused the commit and the other left the rival pending beside the hire. Test every relation between sibling rows in both orders, and under the pipeline let each row keep the state its source gave it rather than a consequence the product computes. Second, a clamp turns an impossible input into the best legal output: `greatest(0, …)` scored a quote filed before its project was published as an instant reply, so the loader's stand-in date, 1 January 2000, became the fastest reply on a public card. When a stand-in can reach arithmetic, follow it into every number derived from it, and refuse the impossible interval rather than clamping it. Third, «the source never records it» was checked on one document: the approval time was on another, the pair's hire record. Search every writer before claiming an absence.

## 2026-10-09 — Read a value the way every reader of that field read it, including the server code that shaped what the person saw (rev, LB-2d)

2026-10-09 — LB-2d, verified by rev. Read a value the way every reader of that field read it, including the server code that shaped what the person saw. The loaders trim because the apps they port trim; the complaints register's readers did not — the app's `fromKey` and `isMine`, and the tracking page's `publicView`, which decided the complainant's buttons on the raw string — so a padded ` resolved ` that Firebase showed as received, with no appeal, would have loaded closed and appealable. Which reader to copy is decided per field, not per codebase. An absent value is a reading too: the app showed a stage with no status as received, and the loader had it borrow the complaint's later state, writing a decision into the record of what came before it. And a value the loader normalises can meet a constraint the raw value never reached: the trimmed ` complainant ` beside a signer failed `complaint_timeline_check` and would have stopped the whole load.

## 2026-10-09 — A rule written for one value spread to every value that shares its plumbing (rev, LB-4)

2026-10-09 — LB-4, verified by rev. A rule written for one value spread to every value that shares its plumbing: `addPart` was taught to count `partial_document` once per document, and the same branch counted every flag passed through it once per document, so a contractor's repeated trades silently changed unit while an ideabook's repeats did not. Before changing a shared helper, list every argument its callers actually pass, and scope the change to the one it is for. And the guard that should have caught it read one channel of two: the drift test held each loader's declared flags to its `q.flag(` calls, while `addPart` raised flags through its sixth argument, so the contractors loader raised `duplicate_dropped` undeclared and nobody was made to read that entry's text. A guard over what a component produces must read every channel it produces through.

## 2026-10-09 — A header that justifies a change by where the data lands is a claim about the loader, and a batch earlier in the chain can falsify it (rev, IX-1c)

2026-10-09 — IX-1c, verified by rev. A header that justifies a change by where the data lands is a claim about the loader, and a batch earlier in the chain can falsify it: 0325 put the undated quotes' tie at the head of page one, while LB-3b had already moved them to a stand-in at the end of the list. The index was still right, but its argument and its measured table described a shape the loader no longer made, and the test's fixture repeated the claim twice. When a batch argues from where rows land, read the loaders at the chain's tip, and grep the test for the same sentence. And measure after VACUUM ANALYZE: straight after a bulk load the same correct plan read 10,412 buffers, and 238 once the tables were vacuumed (mokawlon-2a).

## 2026-10-09 — A rule about how a value is read is broken by every implicit conversion, not only the one the bug was found in (rev, LB-1b)

2026-10-09 — LB-1b, verified by rev. A rule about how a value is read is broken by every implicit conversion, not only the one the bug was found in. "An enum reads only a string" removed `String(value)` and missed `Object.hasOwn(table, value)`, which turns a one-element list into its string key, and it missed the booleans: `!== false` read `0` and "false", which both apps read as false, as true, so a switched-off advert was published and a closed contractor shown as available. Test a reading rule with the values it must refuse, through every reader that decides what is shown, rather than by searching for the spelling of the first bug. Copy a reader's default as well as its parse: the loader defaulted a missing `isOpen` to closed, where all three Firebase readers defaulted it to open. And a comment that says what another system filtered on is a claim about that system: "status is the field the board filtered on" was false, and the board's own query said so.

## 2026-10-09 — A route that takes a status promises a fast page for every status it accepts, and a measurement whose fixture holds only the default status cannot see the others (rev, IX-1d)

2026-10-09 — IX-1d, verified by rev. A route that takes a status promises a fast page for every status it accepts, and a measurement whose fixture holds only the default status cannot see the others: every report and advert in IX-1d's fixture was pending, so the resolved and approved views, each a full scan and a sort per page, were invisible until a fixture held a realistic ratio of history to queue. And under row security a status cannot reach an index through a condition: `enum_eq` is not leakproof (nor is any numeric comparison), so for the app role `status = $1` is evaluated as a filter after the security qual, and a status-led composite index cannot narrow the read to the status asked for: the plan reads the rows of every status the index holds, or the whole table, and sorts — which of the two is costing. Only a partial index whose predicate the bound value proves carries the status, so a list keeps one partial index per status it accepts, and accepts no status it does not index.

## 2026-10-10 — What a list offers is what its route's schema admits, a boolean's false included (mokawlon-2a's reviewer, IX-1d)

2026-10-10 — IX-1d, verified by mokawlon-2a's reviewer. What a list offers is what its route's schema admits, a boolean's false included: 0327's header said Q7 has no closed view, while `open=false` had served one since 0282, whose header says so. A rule over a set is held by a guard that reads the set from what defines it — each moderator route's schema, read from the built server — and checks every member against the catalogue; a test that named the indexes one migration built passed `unverified` added to P4's enum. Such a guard pins which index a view reads, not which rows it returns: a declared exception that filters passes with its filter deleted, since the plan is the same index and no sort, so it needs a test of its rows as well. And a plan test must ANALYZE every relation its statements read once its fixture is in, the ones joined through a view included: left with the account statistics an earlier test's fixture made, P4's pages were sorted and the guard went red with nothing changed. Two corrections to this round's first lesson: a keyset page reads the rows past its cursor, so a full scan is the first page's cost, not every page's — measure a late page before writing "per page"; and the comparisons that are not leakproof are the enum's and the `numeric` type's, while those on integers, text, uuids and times are. A measurement taken in a copy of a gate's database carries the rows the suites leave behind: count them, or measure in the fixture alone.

## 2026-10-10 — A value absent from the source becomes whatever NULL, or the column's default, means to every reader of that column, and the worker is a reader (mokawlon-2a's reviewer, LB-2e)

2026-10-10 — LB-2e, verified by mokawlon-2a's reviewer. A value absent from the source becomes whatever NULL, or the column's default, means to every reader of that column, and the worker is a reader. LB-2e kept an undated stage off the load's clock, while the same loop loaded an undated evidence file with `completed_at` NULL, which the register reads as an upload nobody finished: the tracking page hid it, and an hour later the worker's sweep listed it, deleted the stored object and forgot the row. So a fix that keeps one absent value from falling through to a default sweeps every column the same loader fills from the source, and asks each column's readers what its NULL or default means; that sweep found two more in complaints.mjs, a complaint's registration time and a decision that names a signer but no time. A flag's condition is its text's condition, and is tested with the value just outside it: "named a signer" fired only when the name was an account here. And a stand-in carries the premise it was decided on: 1 January 2000 was accepted for undated photographs because no page prints that date, and each new field it is reused on re-asks that premise — the complainant's tracking page prints every stage's date, where Firebase printed none.

## 2026-10-11 — A stand-in is a value, and everything that computes with the column computes with it (mokawlon-2a's reviewer, LB-5)

2026-10-11 — LB-5, verified by mokawlon-2a's reviewer. A stand-in is a value, and everything that computes with the column computes with it. LB-5 loaded undated complaints at 1 January 2000, the value screens are to print as no date; the register's clock counted 9,780 days from it, and the doors that close a case froze that figure onto the evidence register, the decision with an SLA miss beside it. A rule about what a screen prints cannot undo what a door stores, so a stand-in is answered where values are computed and stored: the database now knows it by name and reads it as no time, as Firebase read an absent one, and one test holds that name equal to the loader's constant. Its readers are found from the column, not from the code at hand: core's serializers, every SQL function and view that returns or publishes it, and every client build that maps it, an unreleased one included. And the sweep of what a load stamps is built from the definer, every time column of every table the loaders write with each fill classified — a null left to a default, an explicit `coalesce(…, now())`, a door that stamps `now()`, a column never set — and a probe behind each claim: the first list, from a search for nulls left to a default, missed ten, and the rebuilt one counted a hire's time as the load's clock, which the hire trigger takes from the quote's decision.

## 2026-10-12 — Moving a row to one end of an order is a decision about every read that stops early on that order (mokawlon-2a's reviewer, LB-6a)

2026-10-12 — LB-6a, verified by mokawlon-2a's reviewer. Moving a row to one end of an order is a decision about every read that stops early on that order, not only the pages a person scrolls: once an undated advert sorted last, each capped read dropped it first — the map's five hundred pins, the sitemaps' five thousand addresses, an owner's fifty — and a pending queue read oldest first, with no cursor, now shows it ahead of every dated advert, so the reads of a sort key are listed with their limits before a row is moved along it. A plan test proves an index only when its fixture makes that index the cheapest by the fixture's own statistics: with one offer group in one city, the strip served the board's page as cheaply as the board's own index, and the choice turned on what earlier test files had left in the table, so the test passed in the suite and failed alone, the third plan test this month to read another file's leftovers. Which index the planner takes for a page is a property of the data's shape, not its size: an even fixture and a skewed one disagreed at twenty thousand adverts, so a bench's choice of index belongs to its fixture, and what transfers is the bound the test asserts, no sort and no more rows read than the table holds past the cursor. And a field's readers are traced through each adapter to every component that prints it, including the pages behind a switch that no deployed screen shows yet.

## 2026-10-12 — A value is ordered, compared and guarded by the reading it is stored with, and a field's absence is a state of its own (mokawlon-2a's reviewer, LB-6b)

2026-10-12 — LB-6b, verified by mokawlon-2a's reviewer. A value is ordered, compared and guarded by the reading it is stored with, never by its spelling. The device contest ranked the raw `updatedAt` as text, where words sort after every digit, so a registration dated in words won and was stored as 1 January 2000; the message sort compared parsed times as text, and `parseDate` writes one instant as `…Z` or as `…+03:00`, so an older message sorted last and became the preview. A guard is written against the destination's domain, not the source language's: JavaScript's `Date` takes year 0000 and `Number()` takes words, fractions and counts past an integer, none of which the column takes, so a guard is tested by inserting its boundary values into the real column, both edges pinned. One shape found to stop the load is a class to enumerate from the catalogue, every column's type and every CHECK, unique key and primary key on the loader's tables: after the meter was fixed, sixteen more shapes still stopped the same three loaders, fifteen of them documents Firebase's rules admitted. In a store whose queries are the only way anyone sees a document, absence is a state: Firestore's `orderBy` leaves out a document without the field, so a message with no `sentAt` was in nobody's thread while a null or unreadable one was shown, and a decision about what a migration publishes asks what the old readers did with each of present, null, unreadable and absent. The writers a premise names are read from the rules as well as the code: that no code writes a field does not mean only a hand could, when the create rule does not list the keys it allows. A fallback on presence (`a ?? b`, then parse) and one on readability (`parse(a) ?? parse(b)`) differ exactly where a field is there and unreadable, so the sentence describing it names which. And a flag raised inside a chain of early returns counts only the rows that reach it: a message with no `sentAt` that carried a `deletedAt` left the chain at the deletion and was never counted as never shown, so a flag whose text names a population is computed from that condition alone.

## 2026-10-12 — A value the column refuses is fixed in the one reading every loader shares, and a field the old store sorted as text gave an unreadable value a place (mokawlon-2a's reviewer, LB-6c)

2026-10-12 — LB-6c, verified by mokawlon-2a's reviewer. A value the shared reader accepts and the column refuses stops the load wherever that reader feeds a column of that type, so the fix belongs in the one reader every loader calls, and its test sends every output of the reader to the column types themselves rather than to a list of what the function should return: `parseDate` handed Postgres a year 0000, a year past 9999 and a day the calendar lacks, and threw on an epoch past the Date's range, in every loader that reads a time, and one range check inside it closed them all. A field the old store sorted as text gave an unreadable value a place, not an absence: Firestore orders a string by its bytes, so a date in words sorted after every digit and stood first in every newest-first list and inside every `>=` filter, and last in an oldest-first queue, while an empty one stood at the other end and an absent one was in no list at all; a decision that moves undated rows asks, for each query and the direction it sorts in, where each of empty, words, null and absent stood, and tells the owner where each one moves. The sweep of what a load stamps includes what the load's writes set off: `plan_recount`, fired by a trigger on the milestones the loader writes and with no exemption for the load, stamped the load's clock as the completion time of the schedule, its hire, its request and the contractor's completed job, and a request it completes is one the requests verifier would refuse; so the sweep follows every trigger on every table the loaders write to the functions it runs, and every `now()` those write is a time the load sets. And a test that checks a flag's total pins the flag's condition only when the fixture gives each plausible wrong condition a different total: a flag raised on the field's presence and one raised on its readability each counted two requests, different ones, until the fixture was made uneven.

## 2026-10-13 — An account of what the old system did is read from every writer of that state, and a sweep of what a load stamps reads code, not comments, and the defaults of what it inserts (mokawlon-2a's reviewer, LB-6d)

2026-10-13 — LB-6d, verified by mokawlon-2a's reviewer. An account of what the old system did is read from every writer of that state, in both clients and on the server, not from the first one found: the decision to finish a project the old data left in progress with its schedule paid in full said a best-effort follow-on had failed to finish it, reading the app's newer builds, which finish a project at its last payment, while the website's last payment only tells the contractor and both clients leave the finish to the customer's own button, so such a project is one its customer had not confirmed, and the owner is told that the load confirms it for them. A claim that something can never happen is built before it is written: "those projects could then never be finished by anyone" fell to a scratch database holding the state a reversal would leave, where the contractor accepting the schedule again finished it at once. And a sweep of what a load stamps through its triggers reads code, not comments, in every language a trigger can call, until the chains stop growing, and adds the defaults of every row those functions insert without naming the column: the first sweep counted a guard written in a comment, read plpgsql alone, and could not see the `DEFAULT now()` on the criteria averages that two review triggers and the contractors loader insert, which no search of function bodies for `now()` finds.

## 2026-10-13 — A guard that keeps a value out is tested by the value, checks that share one detector are one check, and when two writers meet on one row each column names its winner (mokawlon-2a's reviewer, LB-6e)

2026-10-13 — LB-6e, verified by mokawlon-2a's reviewer. A guard whose job is to keep a value out is tested by the value — every script's digits folded, everything else dropped, the known secret looked for — and not by a recogniser of the spellings someone thought of; and checks that call one recogniser are one check: the completed-jobs loader's withholding, L18's re-derivation and P1 all asked P1's detector whether a title held a phone, and the round's own test looked for the number unspaced in the raw text, so a customer's number spaced by a no-break space, a bidi mark, an en dash or a newline, or written in fullwidth digits, passed all four, eighteen spellings of the twenty probed. The detector is chosen by what a false positive costs where it runs: P1 is narrow because there a false positive fails the load and a check that cries wolf gets switched off, while in a title it costs the title, so the title takes a wider rule of its own; and where the record itself names the secret, as a job's id names its customer's number, the check looks for that exact number among all the title's digits, which no spacing hides. When two writers meet on one row through `ON CONFLICT DO NOTHING`, the first writer wins every column, so the merge decides column by column whose value stands, and a test pins each column it decides: a finished schedule's row kept the project's trade where the owner had chosen the old title, under a test that asserted the row's key and time and a verifier that skipped the title on exactly those rows. A column left out for privacy hides nothing while another key on the row reaches the same fact: no `recorded_by` was said to keep who hired whom private, while `request:{uuid}` named the project and a finished project's customer is readable on the board. And what users saw is read from every reader of the state, as what happened is read from every writer: "both apps showed the list's length" was the app's reader, and the website counted only text entries and showed 0 for every list of records.

## 2026-10-14 — What a third party's page does is the third party's to change, a gate decides from what is pushed and not from the tree it stands in, and a control works when pressing it does (mokawlon-2a's reviewer, SBC-1, PP-1, HOOK-1, MAIN-1)

2026-10-14 — SBC-1, PP-1, HOOK-1 and MAIN-1, verified by mokawlon-2a's reviewer. What a third party's page does is the third party's to change, and it does: the Saudi Business Center redesigned its seal page overnight, so a privacy sentence written from the previous day's measurement, that the seal's page loads Google's fonts, was false by the release, and the open card grew from 288×511 to 322×625, past a bound of 600; a policy names what our page sends and leaves what the other page loads to the other party, a bound taken from someone else's output carries room and the date it was measured, and a release measures again on its own day. A gate that picks its mode from the tree it stands in describes that tree, not the push: the pre-push hook chose main's light mode from the absence of backend/ in the checked-out worktree, so a new-layout commit pushed to main from main's worktree ran no backend check and passed; the mode is decided from the commits git hands the hook, and the checked tree has to be the pushed one before its checks say anything about the push. A fixed overlay covers the end of every page, where no scroll moves anything out from under it: the badge sat over the footer's complaints link on every page, and `loading="lazy"` on a frame always in view changed nothing, the page's load event still waiting a second for it; an overlay is checked against the last row at the end of scroll at every width, and a performance attribute by the event it is meant to move. And a control works when pressing it does: «موقعي الحالي» was allowed by the new permission header and read the location when its handler ran, while Mapbox's zoom control sat over most of the button at every width measured.

## 2026-10-14 — A gate is tested through the door it is installed behind: what the caller exports is part of its input (mokawlon-2a's reviewer, HOOK-2)

2026-10-14 — HOOK-2, verified by mokawlon-2a's reviewer. A gate is tested through the door it is installed behind. The pre-push hook's main mode was proved twice, by the implementer's twelve cases and by the reviewer's own, and both ran the hook's file by hand with the lines git would hand it, so both agreed; the first real push of main, through git from a linked worktree, was refused, because git exports GIT_DIR to a hook there and every tool that runs a git of its own inherits it: Flutter read this repository instead of its SDK, called itself 0.0.0-unknown, and `flutter analyze` failed. A harness the implementer and the reviewer share agrees with itself and with nothing else; the artefact that verifies a gate is a real invocation by its caller — `git push` with the hook chosen per command, to a throwaway repository, from each kind of worktree and through each kind of link it can be installed as — and the variables the caller exports are input, measured and named, not environment. A link is followed until it is no longer a link: the hook resolves one step, so an absolute link worked only after this fix, and a link to a link still points its scan at the wrong directory.

## 2026-10-14 — Two readers of one declaration read all of it, a check that can refuse a commit runs against what it will meet, and a set is taken from the catalogue, not from a spelling (mokawlon-2a's reviewer, LB-6f)

2026-10-14 — LB-6f, verified by mokawlon-2a's reviewer. Two readers of one declaration read all of it: transitions.mjs holds three lists, the migrations' text parse read all three and verifier T two, so from 0318 T refused every full load's commit over the one trigger excused by name, while its unit tests fed it a stub drawn from the code it checks, which left that table out; a check that can refuse a commit is run, in the suite a push passes through, against the schema the migrations build, and the made-up export proved both arms, refused at origin's tip and committed at the fix. A set is taken from the catalogue's definition, not from a spelling of it: T's "seven UPDATE-only triggers" are the ones written UPDATE OF, while pg_trigger's bits name thirty-seven that fire on UPDATE and never on INSERT, three of them status transitions written with WHEN, which T cannot see; and a key is checked at every level it is claimed at: the exemption is keyed by table and trigger, but the loaders' plans are still keyed by table, so a second UPDATE OF trigger on a planned table passes both witnesses.

## 2026-10-15 — A privilege reaches a role by more than one path, a sweep sees only the paths its question folds, a population that cannot have a member checks nothing, and "nothing tests it" is one claim per way a thing can fail (mokawlon-2a's reviewer, LB-6g)

2026-10-15 — LB-6g, verified by mokawlon-2a's reviewer. A privilege reaches a role by more than one path — a whole-table grant, a column grant, PUBLIC, or a role it belongs to — and a sweep sees only the paths its question folds: information_schema.role_table_grants and has_table_privilege read whole-table grants alone, and column_privileges filtered on the app's name drops PUBLIC, so a column grant to the worker or to analytics on contractor_jobs_done, and to PUBLIC or the worker on trades, a table with no row security, each passed all 1,764 database tests on a database rebuilt from empty, while the app renamed a trade through the PUBLIC one; has_column_privilege folds every path for one column, and has_any_column_privilege every path for a table. A population that cannot have a member checks nothing: two schema-audit lock sweeps asked for a whole-table privilege and for that privilege's absence on one column, which the first makes impossible, so neither can ever have a member, and the four exemptions written under one of them, two naming this round's table, excused nothing; asked through the folding function, each sweep found its planted lock at once. Ask a privilege sweep through the function that folds every path for the role it names, print its population before any filter, and plant one grant per path to watch it go red. And "nothing tests it" is one claim per way a thing can fail: the reviewer's first report said nothing proved the payment schedule's path as the app, but a revoke that reached the completed job's insert would raise, and 0175's test, which completes a schedule through the app's doors, goes red for it; only an insert that silently wrote nothing passed all 1,764 tests, so mutate once per way of failing before saying which half is open.

## 2026-10-15 — A plan test asks whether an index can or whether the planner will: the first is settled by pricing out what the question excludes, the second only by a fixture that makes the other plan dearer, and ANALYZE settles neither (mokawlon-2a's reviewer, PT-1)

2026-10-15 — PT-1, verified by mokawlon-2a's reviewer. A plan test asks one of two questions, and only one has an answer statistics cannot move. Whether an index can give a page its order is settled by pricing out every other way to produce it: Postgres 18 counts a plan's disabled nodes before it compares costs, so with sequential scans, bitmap scans and sorts off, a plan with none wins at any price — measured in the state built to lose the closed tab, its ordered index at 64.88 chosen over the city index and a sort at 35.20 — while a page no index can order still plans a Sort, now marked disabled, which is what each new control shows. Pricing out covers only what the settings name: enable_sort leaves an Incremental Sort enabled and uncounted, and two indexes that both give the order remain a comparison of costs, which this batch carries for 0319's city pages and which also holds 0321's first pages, 1.8 to 4.2 per cent apart on a fresh build. Whether the planner will choose an index is that comparison, and ANALYZE does not settle it: after an ANALYZE over 0317's own rows the two plans stayed 0.01 to 0.02 apart at every heap size from 76 to 453 pages, so the reviewer's earlier diagnosis, a missing ANALYZE, named a cure that leaves the race a hundredth wide. Ask the capability question with everything it excludes priced out, assert the planner's choice only where the fixture makes the other plan dearer by a margin you have read, and read the margin before trusting a statistic to keep it.

## 2026-10-16 — A fold is as wide as what it inherits, a sweep built from what it judges cannot see that thing's absence, and a rule covers only the privileges it names (mokawlon-2a's reviewer, GR-1)

2026-10-16 — GR-1, verified by mokawlon-2a's reviewer. A fold is as wide as what it inherits: has_table_privilege and has_any_column_privilege fold a whole-table grant, a column grant, PUBLIC's and a membership the role inherits, but not one granted WITH INHERIT FALSE, SET TRUE, through which analytics still wrote a row after SET ROLE; the LB-6g lesson's "folds every path" was one path short, and the rule that closes it asks pg_auth_members whether a login belongs to any role at all. A sweep whose population is built from the thing it judges cannot see that thing's absence: the zero-read sweep took its tables from their policies, so a table with row security on and no policy at all, which shows every role but the owner nothing, stayed outside it until an arm asked for tables with none. And a rule covers only the privileges it names: the app's rules asked INSERT, UPDATE and DELETE, so with TRUNCATE on messages granted, the app emptied the table past row security and all 1,772 database tests passed, and GRANT ALL on a table the app already writes adds TRUNCATE, TRIGGER, REFERENCES and MAINTAIN without moving its declared surface. Name the paths a fold covers, build a sweep's population from something other than what it judges, and ask every privilege a relation can carry of every login, the one that faces the internet first.

## 2026-10-17 — An excuse is a claim about a body and about the source: pin the body it read, and look for the source's history in every document that copied the field (mokawlon-2a's reviewer, T-2)

2026-10-17 — T-2, verified by mokawlon-2a's reviewer. Verifier T now takes its set from pg_trigger's bits, thirty-seven triggers that fire on UPDATE and never on INSERT, and excuses thirty-one of them, each keyed by the function it names. A key on the function catches a trigger re-pointed at another one, but not an edit to the excused function itself: touch_updated_at, planted to write a second table, left T and every ETL test green. An excuse can also rest on a trigger outside the set it excuses: the moderators-told-again excuse rests on the INSERT trigger's function returning for the load, and re-pointing that INSERT trigger left T green. And "the source holds no history of the name" was false, because both clients copied the account's name into the verification request when it was submitted, so the checked name is loaded beside the current one. A load therefore keeps a badge under a name changed after verification, while a rename after cutover clears it. Pin the body of every function an excuse reads, and the INSERT-side triggers it rests on, as a written-out catalogue assertion. Before saying a source has no history of a field, find every document that copied that field at an event: such a copy is the history.

## 2026-10-17 — Two paths claimed to reach one state are compared on every column and every table either writes, with an instrument that sees trigger writes (mokawlon-2a's reviewer, VB-1)

2026-10-17 — VB-1, verified by mokawlon-2a's reviewer. The load now lifts a verified badge whose checked name folds differently from the account's, to "the state a rename after cutover leaves", and its test compared the two paths on the three columns the lift writes. A claim that two paths reach one state is a claim about every column and every table either path writes, and the second half cannot be read from the code of one path. Postgres counts it: pg_stat_xact_user_tables, read before and after a statement in one rolled-back transaction, lists every table the statement wrote, triggers included. With the request's own insert as the control, whose trigger updates accounts, it showed that the lift and a post-cutover rename each wrote one accounts row and nothing else, and that 36 account columns and 13 directory columns agreed. Compare the whole row less what differs by construction, and diff the write counters, rather than the columns the change was written to set.

## 2026-10-18 — Two things said to move together are two computed values, a threshold is a table over every input method, and a per-frame write belongs on the element that reads it (mokawlon-2a's reviewer, MAP-1)

2026-10-18 — MAP-1, audited by mokawlon-2a's reviewer. The wordmark was said to ride the sheet "with the sheet's own duration", but the sheet's class duration-medium generates no CSS in Tailwind 4 (the built stylesheet has no .duration-fast, -medium or -slow rule, 153 uses), so the sheet ran 150 ms and the corner 260 ms and the credit sank up to 173 px under the sheet on every rise; every probe read the settled state 700 ms after the gesture, which cannot see a gap that exists only in motion. Read the computed value at both ends of a pairing, and sample frames. A drag threshold of 4 px, picked for a mouse, narrowed a touch tap's tolerance from 15 px to 3, because the click that ends a drag is ignored: test a threshold as a table, 0 to 20 px, per input method, on both arms. A custom property written on the board's root every frame of a drag is inherited by the whole in-view list, so three drags cost 32 ms of style recalculation before and 1,216 ms at 400 listings after, and 58 ms with the property on the map's own element: scope a per-frame write to what reads it, and measure it with a realistic list, because the stub's empty one hid it. And an equivalent-mutant argument is a claim about an input domain: the corner never outgrew the zoom stack for the stub's one-line credit, and a wrapped credit opens a pill across the zoom control.

## 2026-10-19 — A probe that measures one thing against another cannot see the source they share fail, and a limit a measurement justifies is read from what the measurement saw, not from where the new code stops (mokawlon-55's reviewer, MAP-1b)

2026-10-19 — MAP-1b and MAIN-4b, audited by mokawlon-55's reviewer. MAP-1b keeps Mapbox's corner on the sheet's edge by making both read one pair of custom properties, and lag.mjs, the detector its mutants N4 and E6 are red in, measures the corner against the sheet. With the pair's definition deleted, both transitions fall to 0s together and the sheet jumps instead of easing, yet lag.mjs reads 0px in every frame in Chromium and WebKit, the same reading as a pass; only a probe of the sheet alone saw it, in motion for 0 frames against 7 or 8. The finger's allowance has the second shape. It was set at 12px on the ground that a tap drifting up to 10px still arrives as a click, but the jitter table behind that sentence shows the browser's click arriving at 12 and 15px, on both arms, and not at 20: 10 was where the new code stops toggling, read back as where the browser stops clicking. When a fix makes two things share a source, give the source a check of its own, because the comparison that motivated the fix goes blind to it. When a measurement justifies a limit, read the limit from the column for the thing measured, here whether a click arrived, and never from the column for the code's response.

## 2026-10-19 — A clamp keeps a value inside a range that moves, not on the point it was chosen at: when a bound starts to follow a new input, store the choice and derive the position, and test the input going back (mokawlon-55's reviewer, MAP-1c)

2026-10-19 — MAP-1c and MAIN-4c, audited by mokawlon-55's reviewer. MAP-1c made the sheet's highest rest follow the credit as it opens, so an opened five-link credit now moves the sheet from 126 to 133 and the corner clears the bar, in both engines on both branches. The measure that moves it only clamps the sheet into its new travel, so when the credit closes and the highest rest returns to 126 the sheet stays at 133, between rests, and the header's toggle, which asks whether the sheet is at the highest rest, nudges it up 7px instead of lowering it; with seven links the nudge is 27px. MAP-1b did the same after the window grew 40px, the sheet left at 126 while the highest rest moved to 115, so the clamp was older than the fix: the fix gave it a trigger one tap away. A position the reader chose by picking a rest is a rest, not a coordinate. Store which rest, derive its pixels at every measure, and clamp only what lies between rests. When a bound that was fixed starts to follow an input, test the input going back as well as forward.

## 2026-10-22 — A cost is attributed with the suspect absent: removing a step inside it only ranks its parts, and a cost that outlives its removal belongs to something wider, whose reach is the one to state

MAP-3's round 2 measured WebKit, at 1280, painting the first frame of a page's entrance about 35ms late, and put the cost on the Nafath prompt's mount, the new thing on the page it measured. The check stubbed one step of that mount, the dialog's focus(): the time stayed, so the step was cleared and the prompt kept the blame, its other parts left as the candidates. A subtraction made inside a suspect leaves the suspect in place, so it can rank the suspect's parts and never clear the suspect. The review mounted no prompt at all, its own «never again» key set before the hop, and the late frame stayed; given the other arm's fill mode at runtime, each build took the other's timing. The cost was the CSS line's, so it reaches every page's entrance in that engine, not one page once per visit after signing in. Before attributing a cost to a part, measure with the part absent and the rest of the change in place; a cost that survives the part's removal belongs to something else, usually wider, and the wider reach is the one the message has to state.

## 2026-10-22 — A module's memo is one per module instance, and a bundler can make several in one process: count the constructions where they happen before calling it a singleton

W-1a lent signed-in pages "the pool the startup check opened and asserted" through a module-level memo the startup hook fills, and the reader's header already said the same of public pages. On a production build one website process opened three pools: Next compiles instrumentation, server components and the proxy as separate layers, each with its own instance of the reader, so each layer's first read opened a pool of its own. None went unchecked, because the check lives in the open and not in the hook; the sentences were about a different object, and no unit test could see it, since a test has one instance. A memo is a claim about one module instance. Before a comment says once per process, count the constructions where they happen — here one labelled assertion per pool in the database's log, read after each layer's first use — or put the memo where the whole process shares it, on globalThis under a Symbol.for key.

## 2026-10-22 — Two automatic redirects that are each right alone are a loop wherever their tests disagree: make the tests disagree on purpose, count the round trips, and bound the one that bounces back

W-1d's /login asks the API for the next pair of cookies and, given a sign-in to resume, goes back where it was going without the person doing anything; the signed-in pages, once wired, will send a reader the website cannot verify to /login, the shape every Firebase page already has. Each half is right alone, and each was tested against the other's success. They test different things, though: the page checks the token with the website's own copy of the public key, the refresh asks the API about the session. On a production build with a stand-in for a wired page, the website given another key than the one the API signs with (a rotation that reached the API first) bounced between the two 344 times in ten seconds in Chromium, each bounce a new sessions row, while the API accepted the sign-in throughout; an mk_at another script wrote for the page's path did the same. Where a step redirects on its own, find what can send the person back and on what evidence, make the two readings disagree on purpose and count the round trips, and give the automatic half a bound: once per destination, then the form.

## 2026-10-22 — A request you stop waiting for still lands: a bound on a wait that does not cancel the work lets its answer arrive after whatever the person did meanwhile, and it lands on top

W-1d's round-2 fix gave /login's automatic resume a bound: the form after five seconds, while the refresh went on and was never aborted, because an answer the browser never took would end the sign-in. A refresh answers with Set-Cookie, and the browser applies it whenever it arrives, whether or not anything still waits for it. On production builds, with a stand-in proxy holding the refresh for forty seconds, a person who used the form to sign in by code with another number was that account at seven seconds and the first account again at forty-four, in Chromium and in WebKit; /join in a second tab lost a new account to the first the same way; and a held refusal deleted the new sign-in's refresh cookie. The wait it replaced had done a duty nobody had written down: nothing the person did could come after the answer. When a wait gets a bound, list what the person can now do before the answer arrives, put those actions behind it or cancel it, and test by holding the answer past each of them and reading whose state is left.

## 2026-10-22 — An abort cancels the wait, not the work: a request given up after it left may already have changed the server, and the client keeps what that change retired

W-1d's round-3 fix put the sign-in by code behind the refresh's lock and bounded every holder at fifteen seconds by aborting its fetch; the reviewer's design note had asked for that abort and named the refresh's cost without asking when it would fall. Aborting stops the browser from applying the answer, not the API from acting on the request. On production builds, in Chromium and WebKit, behind a proxy that forwards what was sent (round 3's forwarded nothing once the browser hung up, which hid this): a refresh held twenty seconds was given up at fifteen and rotated at twenty, the browser kept the retired token, and a refresh thirty-five seconds later was reuse and ended the sign-in; a code check given up the same way spent the code; an account step given up made the account and left the browser outside it. The API forgives a lost answer for thirty seconds, and /login resumes at most once a minute in a tab, so its own retry always comes after the grace. Before a bound aborts work that changes state, list what the server keeps when the answer is lost and what can recover it inside the server's window, and inject the delay after the server acts, or the test never sees the cost.

## 2026-10-22 — A harness's claims about itself are measured like the code's: a door's result is its own only if the tree held that door alone, and a fixture is declared only if it was looked up in the declaration

The verification of W-1's round-5 fixes ran eleven doors and controls through one tree, each removed after its run. One removal was a single rm whose last argument was a glob; after a door that had made no file the glob could match, zsh refused the whole command and removed nothing, so the previous door's two files stayed. The next door, a spelling the sweep was not expected to follow, came back red at the tip, and the red was the previous door's. It was caught only because green had been predicted; a red that had been predicted would have been accepted. Run alone, with the tree's changes printed first, it was green. The same harness had, in round 5, taken 590008020 as one more fixture after 590008019, where the declared list ends, and that round's report said "declared fixtures only", a sentence written from intent. Neither reached anyone (the codes went to a log, in the reviewer's own container), but a verification stands on both. Before each door, print what is in place and compare it with the door; write the cleanup so that it cannot fail quietly; and take each fixture from its list by lookup, when it is added.

## 2026-10-22 — A rule taken from another client is that client's set, read from its declaration: a port that names two of three members, with a test that files the third under "anything else", ships the gap as a decision

W-1f's sign-out on the website refreshes once and asks again when A5 refuses the access token, "the app's rule", and it named two codes, unauthenticated and token_expired. The app keeps that set in one declaration, ApiClient's _tryRefresh, with a third member, token_invalid, and a comment saying why: it is the verifier's catch-all, a signature from a key the server no longer lists included, and ending on it had turned "a key rotation or a stripped header into every user's sign-out". The port left it out, and its test listed token_invalid among the refusals that leave the person signed in, so the omission read as a choice. Measured on production builds in Chromium and WebKit, with the access cookie re-signed by a key the API does not list: «خروج» asked A5, was refused token_invalid, refreshed nothing and left «حسابي» on the page, and a second press did the same; that cookie lives fifteen minutes. When a rule is said to be another client's, read the set from that client's declaration, and hold the two to each other with a test that reads both, as the website's copy of the token check already is.

## 2026-10-22 — What a page downloads is set by the framework, the bundler and the visitor's scroll, not by the page file's imports: a walk from hand-named entries that stops at import(), and a measurement taken before scrolling, each saw part of the set and called it the page

W-1g took Firebase off the website's /login and /join and guarded that with a walk of four files' static imports, stopping at every import() on the reasoning that what one loads arrives only when it runs; the home page was measured downloading none. Measured on production builds with a marker on each road, in Chromium and WebKit, the set is wider on three sides. The framework's: the root error boundary downloads and runs on every page with no error thrown, a client part of the root not-found page downloads on every page, and a layout added for /join loads there and, through its prefetch, on /login; none of these files was an entry. The bundler's: a next/dynamic part rendered in the layout is named in the HTML and runs on every page although only an import() reaches it, and a require() written with a template literal is bundled with its caller. With Firebase on any of those five roads the guard stayed green. The visitor's: Next prefetches a link when it scrolls into view, so the home page that downloaded no Firebase at load downloaded 710 KB of it once the footer's link to /complaints came into view, and so does every page. A claim about what a page downloads names the state it was measured in, and a guard of it takes its entries from the framework's file conventions and its roads from what the bundler follows, each road shown by a build.

## 2026-10-23 — A finding is a sample of its set, and its fix answers the sample: verify a fix against the set re-enumerated from what defines it, or the members nobody listed stay open behind a green verification

Round 8 found five roads that load a module with the page and that W-1g's download guard could not see, and the fix made each of them visible, with React's lazy() as a sixth; re-run on both arms, each of those mutants went from green to red, which verified the list. The list was not the set. On the same production builds, in Chromium and WebKit, three more roads load a module with every page and leave the fixed guard green: Next's client instrumentation file, which sits outside app/ and is named in every page's HTML; an import() at a module's top level, which runs when the module loads; and an import() in a mount-time effect, which runs when its component mounts. The forms fetch their engines by that last kind, which the commit's claim excepts by name and the guard excepts along with every other import(). The review had enumerated from the examples it found, and the fix from the review. Verify a fix against the set re-enumerated from its definer, here everything Next runs with a page and every way code runs at load, and not only against the finding's own mutants.

## 2026-10-23 — An exception declared on a function is granted at every call to it: a fail-closed guard that excuses a loader by name passes whatever calls that loader, so its callers belong to the declaration

W-1g's guard now follows every import() but those inside four functions declared on demand: each form's loader of its engine, AccountMenu's signOut and the map's loader. That rule is right about where an import() sits and blind to where the function runs. Rendered by the layout, the sign-in form fetches its engine as it mounts, on every page: measured on a Firebase build, the home page then downloaded Firebase's app core, auth SDK and Firestore's, 710 KB, by that fetch, in Chromium and WebKit, and /contractors did in Chromium, while the guard stayed green; it passed a call to the loader at the header's top level as well. "On demand" was a property of the callers, and the declaration named none of them. When a guard excuses a function, pin who may call it, here that nothing the shell, / or /contractors loads reaches a declared loader or its form, or the exception travels with every new caller.

## 2026-10-23 — A check that excuses code by recognising a name must recognise the binding, not the spelling: the walk read every builtSignIn as the build's own, a local that shadowed it included, and skipped the branch that runs

W-1g-b taught the download guard to follow each declared function's api side in a build for the new backend, leaving out only what sits on the Firebase side of a `builtSignIn === "api"` test, read as one where the file imports builtSignIn. It matched the name's spelling. In a file that does import it, a parameter, an inner const, a destructured parameter or a block's let named builtSignIn was read as the build's own test, and a module whose path merely ended in lib/auth/builtSignIn as the build's own module; the fixture's shadowed case passed only because its file imported nothing. Built for the new backend with «خروج»'s branch decided by a local builtSignIn read from a cookie no script can see, «خروج» loaded Firebase's app core, auth SDK and Firestore's, 716 KB, and left the person signed in, in Chromium and WebKit, while the guard and the whole web suite stayed green. Matching a spelling is safe only where a mistake makes a check stricter; where recognising a name grants an exception, resolve the name to its declaration, or prove no inner scope rebinds it, and test the rebound case with the import present.

## 2026-10-23 — A writer reused from a best-effort caller brings its silent drops with it: the sign-up's trade helpers left out a twenty-first trade and any label the catalogue did not know, and the profile, which replaces the list and says «تم الحفظ», reported each drop as saved

W-2b's profile save reused two helpers W-1 wrote for the sign-up, where a dropped trade costs nothing because the sign-up promises none: putMyTrades sends at most twenty ids, and the lookup leaves out a label the catalogue does not know. The profile's B3 REPLACES the account's list and then says «تم الحفظ», so each silence became a loss reported as a save. Twenty-two trades chosen were saved as twenty, the two chosen last gone on reload while the form still showed them, in Chromium and WebKit; a catalogue that answered without the chosen labels (an empty list, the extreme) cleared nineteen trades under the same «تم الحفظ». The guard W-2b did write covered the one drop it had named, a catalogue that cannot be read, and none of the others. Before a writer is reused, list what it drops without saying (a slice, a dedupe, a value left out) and decide for the new caller whether each drop is a refusal: a helper's silence is a decision made for its first caller.

## 2026-10-23 — A harness that answers the browser does not answer the server: the W-2c review routed every browser request for the store's host and still sent one to the real host, from the site server's image optimizer

The W-2c review's probe answered each browser request to files.mokawlon.com itself, so the browser never left the machine. The page it opened draws the photo through /_next/image, which the SITE SERVER fetches, and that process had no map for the host. The real domain resolves (216.198.79.1 and .65 that day), so one GET of a random, non-existent photo path reached it and was answered 404. The peer's harness had preloaded a DNS map into its site server for exactly this; the reviewer's had not, because no earlier round's page fetched anything on the server. Every process a harness starts (the site, the API, a build) resolves names on its own. Preload into each a map that sends the production hosts to a local address and refuses the rest of the domain, and log each answer. Treat any page that draws a remote image as a server-side request until it is shown not to be.

## 2026-10-23 — Parity with the app is a property of its path, not of the function a port copies: the composer's draft and its edit read each matched the app's function field for field, and still missed a cap, a filter, a picker's words and a repeated address, each one step outside the function copied

W-2i ported propertyDraftToApi and W-2j ported propertyJsonFromMine, each exactly, each held by tests to the app's own table. Both missed what the app does on the same path outside that function: its form's _submit refuses a sixth waiting ad and runs ContentFilter before anything is drafted, SitePhotoPicker words a failed photo itself, and fetchMineDetail drops later repeats of a migrated address before the mapping runs. Measured on the new backend in Chromium and WebKit: six ads waiting where the app stops at five; and a migrated ad holding one address twice refused as «أحد الحقول غير صحيح», whose natural fix, removing one copy, took both out of the form and saved the ad without its migrated photo, where the app shows the address once and saves. A field-for-field match proves the copy, not the parity. Before writing "as the app does", walk the app's path from the person's action to the request (the caller's guards, the fetch's filters, the function, the words a failure is shown in) and mark each step ported or named outstanding.

## 2026-10-23 — A link is fetched before it is followed: a prefetched link to an address that answers with a redirect was fetched again without end, about 480 requests and 475 database statements a second from one open list

W-2n's project list linked each card's public page by the project's id (/requests/<id>), an address the new backend's public page answers with a redirect to the project's slug. Next prefetches every link in view, and that prefetch never settled: one /me/requests held open ten seconds in Chromium made 4,807 requests to the site and 4,756 database statements (request_shown by id, request_shown by slug and the detail read, about 1,580 times each), WebKit likewise, for as long as the tab stays open. A click on the link worked and nothing on the page looked wrong; the batch's tests and browser run passed, and my own counts had refused prefetches for a clean figure, which hid it. It showed only because a wait for the network to fall quiet never ended. Link the canonical address the row already carries, keep a link whose target may redirect out of the prefetch, and count a page held open with its prefetches running, as a visitor's browser runs them.

## 2026-10-23 — A field that saves on every change saves what is typed on the way: a due date typed into the payment plan was saved as year 0002, un-accepted the plan and told the contractor

W-2p's plan board saved a milestone's due date from the date input's onChange. Typed by keyboard, as a person enters a date, the input reports a whole date the moment the year's first digit lands, and the board saved it at once: 20/12/2026 went to E2 as 0002-12-20, E2 stored it, cleared the contractor's acceptance and sent them «خطة دفعات جديدة», and the input, disabled while it saved, dropped the rest of the year. Chromium did it in ar-SA and in en-US alike. The batch's browser run set the date with fill(), which writes the whole value in one event, and saw one clean save; the tests passed whole dates too. Save a field whose write has consequences when the person commits it (blur, Enter or a button), not on each change, and when a write has side effects, drive the form the way a person does, keystroke by keystroke.

## 2026-10-23 — A not-found page can carry the project's own title: the public project page answered every Arabic slug with «الصفحة غير موجودة», and three review rounds read it as shown

On the new backend, /requests/[slug] looked the project up with the raw route parameter. The page received it percent-encoded and found nothing, so it drew «الصفحة غير موجودة»; generateMetadata received it decoded and found the project, so the same response's <title> and description were the project's. Every link to a project landed there: the board's cards, «الصفحة العامة», «عرض المشروع», and the id's redirect. My W-2n review recorded notFound: true beside details: true and reported the projects as shown, because the brief it searched for sat in the page's meta description; W-2o and W-2p inherited the reading. The batch's own run could not see it either: its fixture slugs were ASCII, which percent-encoding leaves unchanged. Assert what the visitor sees (the visible heading, not a string anywhere in the bytes), and spell fixtures as production spells them, here in Arabic.

## 2026-10-24 — A cache is keyed by everything its answer depends on: the save toggle's list, kept per page, drew one account's saves for the next account to sign in on that page

W-2u's save toggle read the visitor's saved list once per page (L1) and kept it in its engine's module, keyed by the page's address so that a client navigation would read it again. But the answer depended on who was signed in as well as where, and on this site «خروج» and the sign-in form both end in router.replace: client navigations, which keep the module. One account saved a contractor on their page and signed out there; the next came back to that page by links and signed in from it, and the toggle drew «محفوظ» from the first account's list with no request at all, in Chromium and WebKit, until a reload. The unit test changed the address and never the account, and the batch's browser run made every page a document load, which starts a new module. Before keying a cache, list what its answer depends on (here the visitor and the page) and key it by all of them or keep nothing; then change each one alone, the way a person does: here by a client navigation, never a document load.

## 2026-10-24 — A recorded call is not a drawn sentence: every test of the ended-session teardown recorded `tell`, and the sentence it exists to show had never reached a screen since it shipped

When the API ends a session (signed out elsewhere, «sign out of all devices», a suspension, the ninety days), 58b's listener signs the device out, restarts it to the welcome screen and tells the person why. Every test of it injected `tell` as a recorder that wrote the word "tell", so the one step that puts the sentence on the screen ran in none of them. P-1's device run found that the production `tell` had never shown anything: it asked the toast for an overlay from the navigator's own context, which sits above every entry of its own overlay, so the insert threw, the sentence was lost, and four seconds later the toast's dismiss timer threw on an entry nothing had inserted. Until P-1 only a session opened by a cold start reached the listener at all, so nobody had looked. The recorder also hid the opposite failure: a listener that passed the wrong code told the person «انتهت الجلسة» instead of «تم تسجيل الخروج من هذا الجهاز» and stayed green, until the recorder kept the message. Where a feature ends in a step that shows the person something (a toast, a dialog, a route), keep one test that runs the production step and finds the drawn result on screen; and where a test does replace that step, record what would be shown, not that the step was called.

## 2026-10-24 — A check over something built on first use answers for whoever built it: the API build's first sign-in tap was refused because nothing had used the cubit yet

`AuthCubit.apiSignIn` was `authApi != null`, and the API clients are built on first use. The sign-in and sign-up pages asked it before anything else had touched the cubit, so on every API build the first answer was no: the tap went to the account-existence check that build refuses at its source, threw, and sent nothing — and the check had built the clients on its way to throwing, so a second tap worked. Small_Phone met it four times before anyone named it; no test could, because the one test that asked the question had injected `authApi` first. A presence check over a cache answers "has anyone built this yet?", not "which build is this?", and the first caller is the one it misleads. Ask the configuration the cache is built from, or build before answering, and test the question on a fresh object, the way a launch meets it. The fix's first tests then restated the pages' expressions instead of tapping the pages, so the same refusal could have come back at a page with every test green (rev2's P2-1) — batch 5d's shape again: test the call the production caller makes.

## 2026-10-25 — A port's test watches the door it closed, not only the one it opened: the resend's test recorded A1 alone, and a resend sent back to the Firebase function went red only because the test binding answered it

P-6 moved the code page's resend from the Firebase function to A1, and its test put a recording client on A1 alone. With the move reverted (rev2's R6a), the resend went out through the function's top-level `http.post` and the test went red only because the Flutter test binding answers every request with its own 400, which turned "a code is on its way" into the connection-error sentence. The kill was the binding's: nothing in the test said where the request had gone, and anywhere a 200 came back it would have read as a pass. A test of a call moved from one transport to another records both: the new one for what it sent, the old one for silence. The fix wraps each resend in `http.runWithClient` with a recorder that answers 599 and asserts that nothing went through it, so the same mutant is now red on "the resend went to the Firebase function"; the Firestore build's test of the same seam already did this. The finding's own premise was wrong too — it said the binding guarded the file only while the file declared a `testWidgets`, and `main()` installs it on its first line. Find where a guard is installed before calling it an accident.

## 2026-10-25 — Leaving a page does not cancel its request: the account-deletion code page could be left while B6 was in flight, and the delete it had sent landed with nobody left to hear it

P-8's code page told its opener the account was gone by popping `true` once B6 answered, and the opener ran this device's sign-out on that value. The page's app-bar arrow and Android's Back both stayed live while B6 was in flight. Leaving then popped `null`, which the opener read as a cancel, putting the profile back signed in; B6 went on to delete the account and end its sessions, and the page, no longer mounted, skipped its `pop(true)`. The device was left a signed-in shell on a dead bearer until a later call was refused and the ended-session teardown took over, with the one sentence that teardown exists to keep from a person who ended the session themselves (rev2's P8-1: red on both ways out before the fix, green after). A request you stop waiting for still lands. When its outcome travels back on the route that sent it, either that route cannot be left while the request is out (`PopScope(canPop: !_busy)`, the fix) or the outcome goes somewhere that outlives the route. Test it the way it fails: hold the answer, leave by every way out, then answer.

## 2026-10-25 — Agreed is not landed: a comment said the site's T1 engine already words the three refusals the app's way, while the site still started through the Firebase function

P-10's second amendment matched the app's three T1 refusal sentences to what the site lane said its engine words, and the comment above the code put it in the present tense: "The site's T1 engine words the same three the same way." No T1 caller existed in `webapp/src` at that commit or on `main`: the site's نفاذ panel still called the `nafathStart` callable, and the engine lived only in the site lane's unpushed work and in a message between sessions. A sentence about another lane's code is a claim about the tree it ships in, and a peer's description of work in progress is not that tree. Before writing "the site does X", run the grep that would find X at the commit being made; if it finds nothing, write the agreement as what it is — pending, whose, and agreed when (rev2's P10-1; the fold reads "its port to T1, the site lane's and not in the tree yet, is to word the same three the same way (agreed 25 Oct 2026)").

## 2026-10-25 — A key is an address only in the store that minted it: the contractor page asked the API for its reviews by phone, the API answered 404, and the page drew «التقييمات (1)» over an empty list

The contractor page's `_address` put the phone first — Firestore's key, which every Firestore model carries. On the API build, C2 and C3 resolve an account id or a slug. A phone resolves only where the migration recorded it as a contractor's old address (`legacy_slugs`), and then only as a 301 to the slug. A contractor who joined on the API has no such address, and a profile the API served carries a phone beside its id; so for those contractors the page asked C3 by phone and got 404 on every view of their own page, and on every directory card once its profile arrived. The page caught the failure and fell back to the legacy array, empty on that build, while the count above the list came from the profile: one review counted, none drawn, no reply button. The rows' ids were right throughout, and a review that checked only what comes back (rev2's pre-read of the reply) passed it; the device run found it. When a port moves a read between stores, check the key each call ASKS by against what the new store resolves, and keep a failed read visible: a fallback that turns a 404 into an empty list hides a wrong address.

## 2026-10-24 — A browser run that begins with a fresh sign-in measures a session's first fifteen minutes: past them the website's sign-in mark still opens the offer form, the save toggle and the view counter, and each request goes without a token

On public pages the website decides whether to draw its signed-in widgets by mk_in, the readable mark the API keeps beside mk_rt for as long as the sign-in lasts, while their requests carry mk_at, the access token, which lives fifteen minutes; only a /me page renews it, by sending the visitor through /login. The browser runs of W-2s, W-2u, W-2v and W-2x signed in at their start and drove each widget minutes later, so none reached the state most visits are in: the mark there and the token gone. There, with the token removed as its Max-Age removes it and with it left to expire, the save toggle drew nothing (L1 401) and the view counter's POST went without a token, which the API takes for an anonymous view with no key and answers counted:false, in Chromium and WebKit, while the counter marked the tab so the view never counted there; the offer form drew nothing either (D12 401, WebKit). The app never reaches this state: its client sends the token it holds and refreshes once on token_expired. Before calling a signed-in feature measured, list the credentials it rides on with their lifetimes, and drive it past the shortest: wait it out, or remove the cookie as its Max-Age would.

## 2026-10-25 — A late answer is checked against a generation, not a value that can come back: the site's sign-in sentence, told to drop itself once the page changed, compared pathnames and was said on a page left and returned to

The website's sentence for an ended sign-in loads its words by import(), so it can resolve after the person has moved on. N4/N5's fix kept the pathname in a ref, captured it when the end was told, and dropped the sentence if the pathname differed when the words arrived. A pathname is a value the page can return to. On production builds, with the sentences' chunk held six seconds, a person who followed the header's home link and came back to the same listing before it landed was told the sentence on the listing they returned to, a page drawn after the end with no sign-in, no cookies and no save toggle, in Chromium and WebKit; following the link alone was clean. The check passed because the state was the same again, not because nothing had changed. When a late result must still belong to the state it was asked for, capture a token that changes on every transition and is never reused (a visit or request counter) and compare that; and test it by leaving and coming back before the answer lands, not only by leaving.

## 2026-10-26 — A wrapper's exit line is the last command's: three gate runs printed "gates.sh exit 0" beside a red database, analyzer, Flutter or website stage

The phone lane's gate wrapper printed `gates.sh exit $?` after the twelve gates. gates.sh writes each gate's exit code on a line of its own, and it has no `set -e` and no final `exit`, so its status is its last command's: an `echo` of the API build's count, 0 on every run. Three of twenty-three runs printed it beside red stages (db:1; analyze:1 and flutter:1; web:1), and a status message opened its evidence with it. No push stood on it: the stage lines were read, and the pre-push hook exits on its own. A verdict line has never been seen red until someone shows it red. Compute it from the parts it summarises, name each part so a missing one fails rather than passes, and run it over a recorded red run before citing it. The fix reads the whole output file: exactly twelve named stages at 0, the tree unmoved and clean before and after, and the database suites run with nothing skipped.

## 2026-10-26 — A port owes what the old SDK did unasked: the ideabook mirror moved off Firestore, which queued a failed write and sent it later, to a plain request that dropped it

The app keeps its دفاتر أفكار on the phone and mirrors each edit. On Firestore the mirror was one `set()`, and Firestore's offline persistence queued a write that failed and sent it once the network came back, across restarts; no line of the app said so. P-18c moved the mirror to N3, a plain request. A failed edit, a guest's book given an id at sign-in, and a migrated book newer on the phone than on the server were each sent only at the book's next edit, so none followed its owner to another phone. The same port added a second clock: after a send the phone's copy took the server's stamp, and the next edit took the phone's. On a phone a few minutes behind, an offline edit was dated before the one it followed, and the next sync put the older copy back over it. The reviewer's probe, a fake server with a clock of its own, showed both before the fix and neither after. When a port replaces an SDK, list what the SDK did that nobody called (retry, queueing, whose clock), give each one a line of code, and stamp each edit after the stamp it builds on.

## 2026-10-26 — A field withheld takes its filters with it: the new backend's inbox leaves out who caused each notification, and the website's inbox on it draws the rows of a person the reader has blocked, with nothing to hide them by

Core's myNotifications (K1) does not return a row's actor_id, and rightly: before a hire it paired a customer with a project. Its comment says nothing read the field, and that was counted over the API's own clients. The store it replaces had a client that did read it. The app's inbox hides every row whose actorPhone is on the reader's block list (NotificationsCubit._visible) and counts its badge after that. A site build for the new backend, given K1's rows, draws a blocked person's notification in Chromium and WebKit, and it has nothing to filter by. Before withholding a field, list what each client of the old store does with it: draws, filters, sorts, counts. Move every use that is not display to the server. Here that means K1 leaves out rows whose actor the reader has blocked, inside the query, so a page of fifty stays fifty. Otherwise a disclosure decision becomes a behaviour change that no test names.

## 2026-10-26 — A form's default can bring back the fallback the backend removed: on the new backend a sponsored ad with no contact number shows no call button, and the site's composer filled the field with the publisher's login number, so an edit saved untouched published it

On Firebase an advert's empty contactPhone meant the live page dialled the publisher's login number. The Postgres schema (0100) dropped that fallback on purpose: a null contact is no call button. The owner's decision BC kept the typed number and no login number. The site's composer had defaulted the contact field to the visitor's own number since 9 September (`existing?.contactPhone || phone`), which on Firebase changed nothing a caller could reach. Ported to the new backend unchanged, it became the same fallback by another road. An edit of an advert with no number opened with the login number in the field, and a save that touched nothing wrote it onto the advert, measured in Chromium and WebKit. The app's form starts that field empty and sends none.

The transferable shape: a server-side fallback also lives in every client that pre-fills the fallback's value, and removing it from the server does not remove it from them. When a port changes what "none" means for a field, find each client default for it (`||`, `??`, a field's initial state) and ask what an untouched save sends. Then measure it: open the edit of a row holding none, save without typing, and read the row. (rev1, the W-5b round.)

## 2026-10-26 — A render mode is what the build makes, not what the file exports: six public detail pages declared `revalidate` and were rendered on every request

`/contractor/[address]` exports `revalidate = 3600`. Its header, the review form's header and a commit message all reasoned from "a shared hourly render that reads no cookies". In Next 16 a dynamic segment with no `generateStaticParams` builds as ƒ. The build's own route table said so, and so did the response: `cache-control: private, no-store`. Every guest view was a fresh render, three to six database transactions each on the new backend (14, then 30, per five views), and on Firestore a billed read per render, the very cost the header had set out to avoid. Adding only `generateStaticParams() { return []; }` built it as ●: MISS then HIT, `s-maxage=3600`, no transactions. Five more pages had the same shape (/ads, /marketplace, /requests, /properties, /ideas detail pages).

The transferable shape: a cache or render setting in source is a claim about the build, and the build can decline it without an error. Read the route table's symbol for the route, then the response's `cache-control` and `x-nextjs-cache` on a second request, before reasoning from "it is cached". The remedy carries its own question: a page that caches a 404 or a redirect keeps it for the whole window. (rev1, the W-6a round.)

## 2026-10-26 — A blank check is a character set, and a door behind trimming clients is never asked it: F3 took a reply of a newline and a tab, and answered three spaces with a 500

The reviewed contractor's reply door (`review_reply`, 0271) refuses blank words with `nullif(btrim(p_reply), '')`. One-argument `btrim` trims spaces only, so a reply of `"\n\t"` passed, was stored as the review's one reply, closed the right of reply for good (the next F3 answered 409), and told the reviewer «رد على تقييمك» with nothing after the name. Three spaces were refused by the door, but core's switch had no case for its constraint, so the API answered 500. The schema's `minLength: 1` let both through. Neither front end could show it: the site trims with JavaScript's `trim()` and the app with Dart's, both of which remove every whitespace character, so every test that drove a client sent the door only clean words. It took a direct call, made by the reviewer's harness to its own server.

The transferable shape: when every client normalises before it sends, the server's own check is reached only by a direct caller, so a test through a client proves nothing about it. Ask the door itself with what no client sends: a space, a tab, a newline, a no-break space. A "blank" test is a set of characters, and each check states its set. A refusal raised in the database needs its status mapped where the outcome is read, or it arrives as a 500. (rev1, the W-6b round.)

## 2026-10-26 — A sweep covers the directories it searched, and a cap is the smallest one on the way down: W-7a's text cut swept core and the API, while the database's doors still cut inside characters

W-7a replaced every `.slice(0, n)` over text in backend/core/src and backend/api/src with a cut at a grapheme boundary, under a title about "a cap on text in the new backend". The new backend also cuts text in its SQL doors. Nineteen excerpts that people read, in seven doors (notification titles and bodies, the chat push preview, a moderator's note quoted in a decision), are `left(x, n) || '…'`. Postgres counts code points, so these never write «�», but they still split what W-7a set out to keep whole: measured, `left()` at 60 keeps a flag's first regional letter alone, and at 61 a family's first member with its joiner. And one of the swept call sites was not the cap at all. The worker now cuts a dead token's reason to 200 at a boundary, then `push_token_bury` cuts it again to 60 by code point, as its column's CHECK requires.

The transferable shape: a sweep's set is bounded by where it searched, which is usually where the bug was found, while the claim it backs is bounded by its title. Enumerate the property from every layer that implements it (here the JavaScript, the SQL doors and the column CHECKs) before the title says "the backend". And for each cut, read the cap from the last layer that stores the value. A cut upstream of a smaller one decides nothing. (rev1, the W-7a round.)

## 2026-10-26 — A per-caller answer needs a caller who says who it is: G1 and G2 learned to leave out the caller's blocked advertisers, and the app asked them unsigned

W-8a made the property board (G1) and the home strip (G2) leave out an advertiser the caller had blocked, for the app's build for the new backend, whose own filter had no owner left to filter by. The server half was right, and its database tests proved it with a bearer. But the app asks both routes with `getJson` and neither `auth` nor `authIfSignedIn`, so it sends no token, and the server answers it as a guest. Measured with the app's own request (its build header, no Authorization) against the batch's API, the blocked advertiser's three adverts still came back; with the same account's bearer they did not. The request board, which met this shape first, had passed `authIfSignedIn: true` from the start. Every test of the property board asked it in a way the app never does.

The transferable shape: making a route answer per caller changes its contract with every client, including the clients that sent no identity because the answer never depended on it. In the same batch, grep each caller of the route for how it signs the request, and prove the filter with the client's own request, not a test's. (rev1, the W-8a round.)

## 2026-10-27 — A decision deferred to the next batch is owed by the batch that makes it reachable: P-22a left "may a guest block?" to P-22b, P-22b gave the menu an account, and a guest's block was later sent as whoever signed in next

P-22a moved the app's API build onto the new backend's block list and wrote that P-22b would decide whether a guest is offered a block on that build. P-22b let the menu name an account, which made a guest's block reachable, and its message said nothing about guests. A guest was offered «حظر», promised that the person's adverts and messages would disappear, and told «تم حظر». Nothing was sent and nothing was hidden, because the server keeps one list per account. The next account to sign in on the handset then sent the block as its own, and a block closes that account's thread with the blocked person. The same batch gave a report the optional sign-in that public reads use: when the session ended on the way, the report was sent again with no account. A read that falls back to a guest changes what is shown; a write that falls back changes who did it. The reviewer's probes showed both before the fold and neither after. When a message defers a decision to a later batch, review that later batch against the sentence, and above all the batch that makes the path reachable. Give a write its account or a refusal, never a silent fallback.

## 2026-10-27 — Reading as the caller opens every arm of every policy, not only the one the change was for: the directory and the gallery learned the caller's blocks, and a contractor whose suspension had just ended found themselves listed before the public did

C1 and C7 used to run on the pool as nobody. W-8b and W-8c moved them into the caller's own transaction so that `blocks` (`blocks_own`, the caller's rows) could be read, and the blocked contractor left out. But `contractor_directory` is a `security_invoker` view over `accounts` and `contractor_profiles`, and neither the view nor either query said what the public directory is. The view tests a suspension by its dates. The stored `owner_visible` flag, which no door writes (only the account's triggers and the sweeps), was read by row security alone, and as nobody that was the public set. For the caller, the own arms (`id = app_account_id()`, `account_id = app_account_id()`) and the elevated moderator's arms opened too. The dates and the flag disagree in one state: a suspension whose end date has passed, until the worker's next round ends it and the trigger restores the flag. Measured on my server in that state: a guest and A saw no B in C1 and none of B's photos in C7, while B, signed in after the end date, and A elevated to moderator saw B's card and all four photos. The same probe on the commit before showed B to nobody, B and the moderator included.

The transferable shape: moving a read from "as nobody" to "as the caller" is a change to its set through every permissive policy on every table it reaches, own and moderator arms included, not only through the policy the change was made for. Before the move, list each relation's arms and ask what each admits for the caller. Then state the public set in the query or the view itself, rather than inheriting it from row security that answers differently for each caller. (rev1, the W-8b/W-8c round.)

## 2026-10-27 — "Is this list on screen?" was answered twice from fields kept for other questions: P-22d read a list again only while it had rows, and its fix read the cache's freshness mark, which every failed read deletes

P-22d made the app's API build read a list again when the server's block list changes, because the server leaves blocked people out and the device has nothing left to filter by. The first test for which lists to read again was whether the list had rows, so a list whose every row was somebody blocked came back empty and stayed empty after the unblock. The fix asked whether the list had been read, by the cache's freshness mark, and that mark is deleted on every failed read so that the next attempt goes to the network: a directory whose load-more failed kept showing the person just blocked. Each field was right for the question it was kept for, and neither question was what is drawn. The same round found the signal firing on an edge nobody had listed — a sign-out, which restarts the app at once and throws every read away — and a sync comparing the server's list with the device's copy rather than with what the lists were read against. When a condition stands for what the user sees, write down every state the screen can be in — read with rows, read empty, rows left after a failed read, being read, left — and test the condition against each. When a fix replaces such a condition, run the probes that passed on the old one against the new one.

## 2026-10-27 — A condition one fix tolerates is a condition for everything it reaches: app_trim was made to work with standard_conforming_strings off, and under that setting the worker's own quoting runs a second statement

W-7c's first draft of `app_trim` wrote its set as `U&'…'` constants, and its author measured the draft refused when the caller has `standard_conforming_strings` off: a sql function's body is parsed at the call, under the caller's settings. The fix rewrote the set as `E'…'` escapes and added a test that calls `app_trim` with the setting off. Both are right, and both are about one function. Walked across every function body in the schema, the same setting refuses five more (`U&'…'` constants in `ar_digits`, `ar_fold`, `first_name_of`, `parse_loose_price` and `spec_count`, the directory's search among them; three measured), and, by reading, changes what three more mean without an error (`'\d'`, `'\s+'` and `'\.'` in plain constants read as escapes). And the worker builds its statements by quote doubling, which is safe only while a backslash is not an escape. Measured on my database with the setting off, a value passed through it ended the string and ran a second statement, and a push token is such a value. So the system already depends on the setting being on, at its most dangerous point, and nothing checks it.

The transferable shape: when a fix makes one member tolerate a condition, ask what else that condition reaches before testing the one member under it. If the rest cannot tolerate it, the condition is a precondition. Assert it once, where the connection is made (refuse to start without it), and the members need not each survive it. (rev1, the W-7c round.)

## 2026-10-27 — A guard that filters before it parses sees only what both halves see: 0339's walker stripped comments and quotes, and the raw-text filter in front of it had already decided

W-7c's first mend made 0339's list of space-only trims read every spelling: a walker that strips comments, empties strings and quoted names, and then counts a call's arguments. In front of it sat a pg_proc filter on the raw body, `~* '\m[blr]?trim\s*\('`, kept from the first form to narrow the rows. Each half was right about its own input. Together they missed `btrim/**/(x)` and a `btrim` with a `--` comment and a newline before its parenthesis: the filter met the comment between the name and the parenthesis and passed the function by, and the walker, which would have read the call once the comment was gone, never received it. The same walker emptied every quoted name so that `x AS "btrim(x)"` would not count, and so erased `"btrim"(x)`, a real call. And the round's own E'' negative, an escape string ending in a backslash, parses the same with the escape handling as without it; only `E'\''` and `E'it\'s …'` tell the two apart, and neither was in the round.

The transferable shape: a cheap filter followed by a careful reader is the intersection of the two, and the filter's spelling rules become the guard's. Before keeping a prefilter, ask whether the reader's normalisation (comments, quotes, case, whitespace) changes what the filter would match; if it does, filter after normalising, or read everything. When a normaliser erases a class to prevent false positives (strings, quoted names), ask whether the thing sought can itself be spelled inside that class. And a negative listed as covering a mechanism covers it only if it fails with the mechanism removed. (rev11, the W-7c round.)

## 2026-10-27 — A condition every reader wants belongs in the relation, not in the readers: W-8d's first form asked for owner_visible in three, and the four it did not name were safe only by the identity they read as

W-8d's first form appended `owner_visible` to the two project views and asked for it in D1, D2 and D8, the three readers that read as the caller, where row security's own arm admits a customer's hidden project and its moderator's arm every hidden project to an elevated moderator. The other readers of the same views (requestById, the website's saved list, the sitemap, H12's resolver) read as nobody, so row security held the condition for them, and nothing said they must stay nobody. Called through core as the customer and as an elevated moderator, all four handed over the hidden project; with the condition in the views' WHERE, none did, and requestById's one-statement window between D2's resolve and its read closed with them. No reader of either view wanted a hidden row, so a clause per reader was only a list of readers, and a reader left off it was correct by an accident of who it asked as. The same round found D13 reading `requests` itself, past both views, and filing a quote on a hidden project for an elevated moderator: the set of readers is the set of everything that reads the row, not of the relation the change was about.

The transferable shape: when every reader of a relation wants the same restriction, put it in the relation, so a new reader, or an old one moved to another identity, meets it without being told; keep it in the readers only when some reader genuinely wants the rows it removes, and say which one (the directory's own page, 0338). And a probe column that reads the same on both arms has proved nothing until it is shown true somewhere: H12 takes a legacy address, and asked by uuid it was false before the fix and after. (rev11, the W-8d round.)

## 2026-10-27 — A remedy is a function of the cause, and the fix that makes it right can make it say more: N1's printed ALTER ROLE undid three of six ways the setting gets turned off, and the version that undid all six put the database's name where the website prints whole

N1 made the API, the website, the worker and the loader refuse a session with `standard_conforming_strings` off, and printed one remedy, `ALTER ROLE <login> SET standard_conforming_strings = on;`. Run verbatim against each place the setting can come from, it fixed the role, the database and the server's file, and was refused again, word for word, for the role in one database and for the connection's own options (`DATABASE_URL`'s `options`, `PGOPTIONS`), which outrank it. The loader's own test turned the setting off through the URL's options, the one cause its printed remedy could not fix, and both were green. The database already said which cause it was: `pg_settings.source`, readable in the statement that read the value. The same round found the migrator unchecked, the one login whose settings are kept: a view's constants, a CHECK and a generated column are parsed when the migration runs, and with the setting off a "digits only" CHECK stored as `'^d+$'` accepted `'ddd'`, with a warning and no error. From empty, the migrations happened to stop at 0001 on a `U&'…'` constant, which is an accident of that file, not a check.

The fix that read `source` also read `current_database()` into every remedy, and so put the database's name into a `limits` refusal, a kind the website's strict printer prints whole because a comment two files away said only `unreachable` could carry a locator.

The transferable shape: a printed remedy is right for one cause, so test it once for every cause that can produce the refusal, and print the remedy for the cause the system reports rather than the commonest one. Check every login that writes, not only those that serve, and first the one whose writes are stored for good. And a change to what a message says is a disclosure change: before shipping it, read what each printer of that message publishes, and which invariant it branches on. (rev11, the N1 round.)

## 2026-10-27 — A LIMIT bounds what a query returns, not what it reads: W-8i1's muted types made the badge read every row it skipped, and the first fixture hid it

W-8i1 (0342) taught the unread badge to leave out the types a reader muted, as a filter `type <> ALL(p_muted)` on the rows of `notifications_unread (account_id, id DESC) WHERE NOT read`, inside the badge's `LIMIT 21`. The migration's header said the LIMIT "still bounds the count", and it did; what it no longer bounded was the read. The scan stops at the twenty-first row that passes the filter, so every unread row of a muted type is read past first, and those are the rows that pile up: nothing marks a muted row read (the app hides it, the badge no longer shows it, so nobody taps "all read") and notifications are never pruned. Measured through the function as the app role, one type muted: 1,546 buffers at 2,000 muted rows and 3,428 at 10,000 — every page of the table — against 14 to 21 with nothing muted; and K3 asks on every wake, so each muted notice that arrives pays for the whole backlog. Keyed `(account_id, type, id)` and asked for the types NOT muted, `type = ANY(...)`, the type became an index condition instead of a filter: 19 buffers at both sizes, the same answer. The first fixture understated it tenfold: the measured account's rows went in as one INSERT after everybody else's, so they shared their own heap pages — 446 buffers for 20,000 rows — where a year of real inserts lays them among every other account's.

The transferable shape: a LIMIT bounds the rows that match, so a filter added inside a capped query moves the cost onto the rows it removes, which nothing the LIMIT sees can bound. Ask what the filter skips and whether anything ever takes those rows away. Prefer a predicate the index can take as a condition (`= ANY` of what is wanted) to one it can only apply after the read (`<> ALL` of what is not). And measure with the measured rows interleaved in the heap as production lays them down: a fixture whose rows were inserted as a block counts their pages, not their rows. (rev11, the W-8i review.)

## 2026-10-27 — A retry built for reads re-sends writes: W-10a's signed report could be filed as nobody's, and the read added to stop it guarded the wrong door

W-10a's report menu promised that a signed-in visitor's report "goes signed, or not at all". Its first form read B1 (GET /me) before filing O1, on the reasoning that O1 takes guests, so a report sent after the fifteen-minute access cookie lapsed would arrive with no cookie and be filed as nobody's. The server already refused that case: a browser request carrying the sign-in's mark without its token is answered 401 `unauthenticated`, on which the site's door refreshes and sends again, signed. The road that did lead to a report filed as nobody's was the door's own. After a refresh the API refused — and that refusal clears the token, the refresh cookie and the mark — apiRequest asks once more unsigned, as it should for a read; for O1 that second request is a guest's report. B1 only moved the hole. A session ended between B1's answer and O1's arrival (signed out elsewhere, suspended) gave B1 200, O1 401, the refresh 401, O1 again 200 with the row's reporter NULL, and the menu said «تم إرسال البلاغ». The fix took the guest's road away on the write's own path (`signedOnly`: with no mark nothing is sent, and a refused refresh's refusal stands), and B1 went with it: one request instead of two.

The transferable shape: a client's retry and downgrade policy is part of the meaning of every request it carries, and one designed for reads ("ask again as a guest") changes a write's meaning when the route also takes guests — it changes who did it. Enforce a write's property on the write's own path, not by a read before it, which only narrows the race to the gap between the two. And before adding such a read, ask what the server already refuses, and measure the request the browser actually sends after each refusal. (rev11, the W-10a review.)

## 2026-10-27 — A test that crosses a time boundary in one long pump sees the timer fire but not what the timer starts: P-36's undo snackbar could close at two seconds instead of four, and its test stayed green

P-36 made the inbox's undo snackbar close after its own four seconds again — since Flutter 3.47 a SnackBar with an action stays until it is dismissed by hand — so that a notification swiped away is deleted when the window ends, not eighty seconds later. Its test pumped once across the window and asserted that the snackbar was still up before the four seconds and gone after them. The mutation round cut the window to two seconds and the test still passed. `tester.pump(d)` moves the fake clock by `d`, fires every timer due inside it, and then draws one frame. So the timer that starts the closing animation fired, and the animation it started got exactly one frame, its first, in which the snackbar is still fully drawn. "Still there at three seconds" was asserted on a frame that could not show an early close. The fix stepped the clock in 100 ms frames across each boundary the test asserts on, and the mutant died; a second mutant, on the unblock's window, was added with it and killed. When a test asserts "not yet" at a time, step the clock in frames up to that time, so that whatever a timer started has had frames to show itself. And run the mutant that moves the boundary EARLY: a test that watches and a test that only waits agree on every arm but that one.

## 2026-10-27 — A code that replaces before it is delivered: W-11a's failed resend killed the code the visitor already held, and an outstanding entry measured before a fix was false at the fix's own tree

W-11a gave the site the app's two-step deletion: BG sends a code by WhatsApp, and B6 deletes with it. BG, like the sign-in's code (0020) and the contact proof's (0222), writes the new code's hash over the old one and commits, and only then asks the sender. When the sender refused (502 `send_failed`), the page said the code could not be sent and kept the code step on screen, while the code the visitor already held in WhatsApp was dead. Typed, it read «الكود الذي أدخلته خاطئ» and cost one of five tries, with the next code sixty seconds away. Nothing in the page's diff was wrong. The defect is the order of two steps on the server, one inside a transaction and one outside it, and no unit test of either step sees it. It was found by driving the site's own code against the real API with a sender that could be made to fail. It is recorded as outstanding, for a backend batch that keeps the old code until the new one is sent, in all three doors.

The same round's fix made one of its own outstanding entries false. The message recorded the second finding, a deletion whose answer was lost and which is later told «سجّل دخولك للمتابعة», from the review's measurement at the first tree. A nit fixed in the same round (BG and B6 sent signed-only) changed that very sentence to «تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى». Re-running the outstanding cases on the final tree is what showed it.

The transferable shape: a write that replaces state and then performs a side effect outside its transaction turns the side effect's failure into a revocation of what it replaced. Commit the replacement only once the delivery has succeeded, or keep what it replaces until then. Ask of every "issue a new one" path: if the delivery fails after the commit, what does the person still hold, and does it still work? And an outstanding entry is a measurement of one tree. Measure it again on the tree the message ships with, because a fix to a neighbouring finding can change its symptom. (rev11, the W-11a review.)

## 2026-10-29 — Two reads mocked apart assert a state their definer cannot produce, and a surface is wired only with its doors: W-12's gate could not show its step-up form, and its hub linked to none of it

W-12 put the moderators' pages on the site's build for the new backend. Its one gate tells four states apart: signed out, not for you, prove it is you, and stepped up. It read the last two in one transaction as two questions: B1's `isModerator` for "on the list", and core's `amModerator` for "stepped up". Both are `app_is_moderator()`, which is the step-up. B1's field is named for membership and computed from the step-up (`app_is_moderator() AS moderator`). So a listed moderator who had not stepped up was told «هذه الصفحة للمشرفين», and the step-up form, the only way in, never drew.

The gate's unit test mocked the two reads separately and drove `moderator: true, elevated: false` to `needsElevation`. That branch was green in the suite and dead against the database. The mock gave two reads an independence their definer does not have. It was found by signing a listed moderator in afresh through the real API and opening /admin on the site's own build. The fix adds a second definer, `app_is_listed_moderator()` (0346), and one core read, `moderatorStanding`, which answers the three states from one statement.

The same review's first round said the range falsified nothing, and that was wrong. The hub, /me, is a file outside the diff. It said "No moderators' link yet: the console (/admin) is not wired for this build" and set `moderator: false`. W-12 wired the console and left its one door shut, so on that build a moderator reached /admin only by typing the address. The sweep had read the diff's own sentences. The deferral lived elsewhere, and its condition was spelled in words ("not wired", "yet"), not by a batch name anything would grep for.

The transferable shape is twofold.

First, when a guard tells states apart by several reads, resolve each read to its definer before trusting the branch between them. Two reads of one function are one read, and a test that mocks them apart tests a state production cannot reach. Name a read by what computes it, not by the field it arrives in.

Second, a surface is wired only when its doors are. When a feature makes a place reachable, list every link into it: grep the front end for the route's path and its title. Then grep the whole tree for deferrals whose condition the feature now meets ("not wired", "until", "yet", "no … link"), not only the sentences the diff carries. (rev11, the W-12 review.)

## 2026-10-29 — A meter taken inside the request's transaction counts only the calls that end in an answer, and a rule put inside a oneOf branch loosens the oneOf: J-2a's first fix opened the hole its second closed

J-2a lets J2 open a thread by advert. The server finds the advert's owner, and the call is metered at twenty an hour and sixty a day for each account, because `created: false` says which advertiser the caller already talks to. The meter is `rate_limit_take`, taken first, inside the request's transaction. A call that ends in an answer commits the take; a call that ends in a throw rolls it back with everything else.

So the meter counted answers, not calls, and two inputs the caller chose failed after the take. A `requestId` naming no request was refused by its foreign key, but only on a pair with no thread: an existing thread is returned before the insert. Seventy such calls gave seventy 500s and a meter that never moved, and the 500 for a pair without a thread, against a 200 for a pair with one, was the very handle the meter existed to bound. The fix's doc then said "nothing the caller chooses ends a call in a failure after the take". That was a claim over a set, written once one member had been found. A NUL in the summary was a second member: Postgres text cannot hold one, so the bind failed, a 500 on both arms, uncounted.

The first fix refused `requestId` beside an advert by writing `not: { required: ['requestId'] }` inside each advert branch of the body's `oneOf`. `oneOf` counts the branches that match. A body naming an account and an advert had matched two and was refused. With a `requestId` beside it, the advert branch now failed for its own reason, only the account's branch matched, and the body was valid: opened by account, the advert id ignored. Making one branch stricter made the schema looser. The tests listed the two-id bodies without a `requestId`, which were still refused. The second fix put the rule beside the `oneOf`, as a sibling `not`.

The transferable shape is twofold.

First, a meter, counter or limit taken inside the request's transaction counts only the calls that end in an answer. Every value the caller can choose that fails after the take is a free call, and a free failure that answers differently by state is an oracle. Enumerate that set from what the schema admits: the ids the type accepts, the text the column cannot store, the references that may not exist. Refuse each before the take, or take the meter where the request's rollback cannot reach it.

Second, a condition inside a `oneOf` branch changes what the `oneOf` counts. Tightening one branch can turn "two match" (refused) into "one matches" (accepted). Put a cross-field rule beside the `oneOf`, as a sibling `not` or `if`/`then`, and test the bodies that matched two branches before the change. A fix's verification re-runs the artefact that showed the defect, and adds the inputs the fix's own mechanism makes interesting: this hole was found by arms written for the new `oneOf`, not by the ones that showed F1. (rev11, the J-2a review.)

## 2026-10-29 — A guard that compares a row cannot see the tables beside it, and a value kept for one job is blind at another: W-13's "back into review" held for the words and not for the photographs

W-13b's page said a seller's edit re-enters review: "on the new backend `trg_listings_publish` does the same". That trigger decides what an edit is by comparing the `listings` row. The photographs are not in the row. They live in `listing_images`, written by `listing_photos_set` and `listing_photos_put`, and neither touched `status`. Measured through the site's own form: an approved listing with one photograph removed, or replaced by an upload no moderator had seen, answered "approved", stayed on the board, and showed the new picture to every guest. Properties and sponsored announcements had the same shape. Enumerating while fixing, the implementer found a fourth member, the announcement's trades, which core wrote directly. The round's control, a content edit, went back for review as it should. It could not have failed: it edited a column the guard already compared.

The first fix proposed comparing `was`, the upload ids each photo door already recorded so it could release them afterwards. `was` holds upload ids only, and in no order. It cannot see a photograph kept from the migration (an address with no upload) being removed or moved, or one kept address put in another's place. On the before arm, all three such edits made through the form stayed approved. A value collected for one job (what to release) answers a different question (what the moderator saw) only where the two happen to agree. The fix compares the gallery as it is shown: every row as (address, upload), in order, read before the rows are deleted and after they are written.

The edit also told the seller a status read from the row's own UPDATE, which runs before the gallery's door. A status read part-way through a transaction is the status before the writers that come later in it.

The transferable shape is threefold.

First, a protection stated over a thing ("an approved advertisement shows only what a moderator saw") covers every relation a public surface reads for that thing. Enumerate that set from the definer: the foreign keys into the parent, and what the public read selects. Then name, for each table, the writer that keeps the protection. A guard on the parent's row covers one member of the set. Here the set was four tables, and the fourth was found only by enumerating it.

Second, a control proves a guard only if it could fail. An edit to a column the guard already compares shows nothing about the columns and tables it does not. Take controls from the members the guard does not name.

Third, compare the value as it is shown, never a by-product kept for another purpose, and read an answer after the last writer that can change it. (rev11, the W-13 review.)

## 2026-10-29 — One state heard by stacked screens says which screen spoke last, not which one is seen: the chat's kept tab and its stacked rooms

2026-10-29 — the chat on the app's API build (P-37..P-44), verified by rev22. The app holds one `ChatCubit` for every chat screen. That means the chats tab, built once and kept under the shell's IndexedStack, and every room pushed over it: from the tab, a profile, a quote, an advert, or a chat push tapped inside another room. Three batches read that one state as if it said which screen the person sees. Each time it said only which screen spoke last.

P-37 redrew a block-list change only when `state is ChatThreadsState`, so it read "the list is the state" as "the list is on screen". The tab sits under every room, so a block made in a room never reached it (dev32's F2). P-42 keys the redraw on `_listShown`, the list as it was last drawn.

P-43 first let go of the live window by the conversation's id. A room that is uncovered watches again before the room over it is disposed. So when a room was pushed over its own conversation, its dispose would have closed the window the room beneath had just taken back. P-43 gives each watch a number, and only the newest may let go.

P-44's first draft carried a room's newest message into its row in the room's dispose. By then the room beneath had watched again and cleared the window, so a room left over another kept its old preview and its old place (rev22's F1: red at 4d9a024b, green once the window is carried as the next room takes it).

In each case the order is the whole cause. A screen beneath speaks again (it watches and emits) before the screen over it is gone, and a dispose runs last. So a dispose that reads shared state reads whoever holds that state at the time, not what its own screen held.

The transferable shape is twofold.

First, where several screens hear one state, key each reaction on something the screen itself holds: what it drew (`_listShown`), a token it was given (the attachment number), or its own id carried in the state (`ChatRoomState.chatId`). Never key it on which state happens to be current.

Second, carry a screen's last state out at the moment it loses the shared state (the hand-over), not in its dispose. The patch owed before a clear is owed at every clear of that state, including a clear another screen makes. Test it with the screens stacked, written in, and left in the order the framework disposes them, beside a control with one screen alone.

The end-to-end pass also found one more case of an older lesson, LB-5's "a stand-in is a value, and everything that computes with the column computes with it". The app maps a conversation nobody has written in to its creation time, which is when Firestore's opening dated it. J1 lists such conversations last (`NULLS LAST`), and the cubit's local sort computes with the stand-in. So a patch that changed nothing moved that row from where the server put it to its creation time. (rev22, the chat feature's review.)

## 2026-10-30 — One setting read by two servers is two rules: a page that "matches the server" has to say which server, on each build

2026-10-30 — W-3d, «توثيق الهوية عبر النفاذ» on the site's build for the new backend (676632ab, fixed at 96471d2f), verified by rev11. The stand-in consent screen `/nafath/mock` is gated by `NAFATH_ALLOW_MOCK` and sends the browser back to a callback. Its header said the gate was "the same environment variable the server uses … one name, one meaning on both sides", and it sent every press to Firebase's `nafathCallback`.

Both were true of one server. Firebase's `providerFor` takes any value as permission. The API's `providerFromEnv` takes only 1, true or yes, after trimming and lower-casing. Called over the values an operator writes, the two disagree on four: "0", "false", "off" and "on". On the build for the new backend the page drew for all four while the API refused to run its mock. And the press went to Firebase, so a verification T1 started never reached T2: with no Functions address the button was disabled, and with one the browser went to Firebase (F1).

The first remedy planned was the API's value check on both builds. That would have moved the Firebase build, whose truthiness was right. The fix reads the rule of the server each build starts on (`mockConsentAllowed`), and sends the press to T2 on the site's own origin only on the build for the new backend. The verification called the page with ten values on each build and compared it with each server's answer, taken by calling `providerFor` and `providerFromEnv`, never restated. On the new backend, four disagreements became none. On Firebase there were none before and none after, and its button went where it went before, byte for byte.

The same review found the pattern twice more, at a smaller scale. T1 was posted through a door that re-sends a refused request as a guest's, so an ended sign-in was asked again and answered «تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.» on every press (F2). And the test of "every word T2 sends is one the page says" read only the words spelled as literals, so it missed `back(claimed.problem)`, whose set belongs to core and the database. A mutant that removed `state_expired` from the page's sentences passed the page's test file before the fix and fails it after (F4).

The transferable shape is twofold.

First, when two readers hold one name, "the same meaning" is a claim about each pair, not about the name. Take each reader's rule from its definer, called over the spellings people write: the off-words and the near-misses, not only "1". Then prove a copy per build: each build against its own server, with the other build shown not to move.

Second, a scan of literals covers the words a function spells, not the words it passes through. Every non-literal argument at the door is a set with its own definer. Enumerate it from there, and assert that the literals and that set are the only things that reach the door. (rev11, the W-3d review.)

## 2026-10-30 — A check before a parser leaves the parser's refusals to whoever catches them; and a restatement is enumerated from its definer, the fallback included

2026-10-30 — J1, the new backend's chat list placing a conversation opened and not yet written in by when it was opened (7d2facad), with D-4 and D-5, the site's chat and marketplace specs restated (6c7ac3cb, c0deb1c4), reviewed by rev11 on 5efea248. J1 itself held. On a database built before 0348 and upgraded with `npm run migrate`, the list went from every never-written thread last to N13 W12 N11 W11 N08 U5…U1. Pages of 1, 2 and 3 each returned the ten threads once. The old tree's cursors into written threads landed where they did before, and a cursor with no time, the old tail's, went from 200 to 400.

A cursor's key is its route's to check: `decodeCursor` checks the sort name, the id and that the key is text, and J1 holds the text to a timestamp pattern (`AT_TEXT`) before the query casts it. The pattern admits a spelling, not a value. 30 February, month 13, hour 25, minute 61, offset +99 and year 0000 all match it, and Postgres refuses each of them in the cast (22008, 22009). That refusal is not a `BadCursorError`, so the global handler answers 500 `internal` and logs a failure. Measured over HTTP on both trees: «hello» 400; 30 February, hour 25 and +99 500. The set is wider than J1. Three moderator lists share J1's pattern (by reading), and five public lists — C3 reviews, C4 photos, the ideas, H1 listings, G1 properties — check no key at all, so «hello» reaches their cast too (22007, measured at core). `cursor.ts`'s header says "Anything unreadable is refused, never a 500". That is true of what `decodeCursor` reads and false of what its callers cast. (F1, which predates J1, for a change of its own.)

The specs showed the same shape in prose. D-4's header glosses J2 as "opening a conversation by the other party's account". That is true of the app, which uses only that form, but J2's schema is `oneOf` an account, a property or a listing: opening by advert is the owner's 27 Oct rule, and the site's port works from this file. D-5 names two sentences as "the exceptions to app copy = site copy" on the Firebase build. Both are among the cases P-45 changed. The two mappings have a third row, their fallbacks. Any other failure is «تعذر إرسال العرض، برجاء المحاولة مرة أخرى» in the app (`failureText`'s `otherwise`) and «تعذّر الحفظ، حاول مرة أخرى.» on the site (`SAVE_FAILED`).

The transferable shape is twofold.

First, a check that runs before a parser makes two refusals, and each has to reach the answer the route promises. The check refuses what it cannot match. The parser refuses what matches and is no value, and its refusal arrives as the parser's own error, which the route's mapping does not know. Test the pair with values the pattern admits and the parser refuses, not only with spellings the pattern refuses. Then parse the value where the check is, or map the parser's refusal to the same answer. The set is every caller of the shared decoder, not the route the finding came from.

Second, a restatement is enumerated from its definer, not from its use. A route is read from its schema, not from the one client that calls it. Two mappings are compared branch by branch, with each fallback as a branch. "The exceptions are two" counted the cases that changed, but the fallbacks differ on every case neither mapping names. (rev11, the J1, D-4 and D-5 review.)

## 2026-10-30 — A row's writers include the worker; and a sweep that picks its rows in a sub-SELECT re-checks only their ids

2026-10-30 — R22-W13-2, the sponsored-ad renewal: 0349's `ad_renew` and I12 (691f488e), and the site's «إعلاناتي الممولة» (9666cb5b), reviewed by rev11 on a3e57960. The door held. On a database built from empty at 9666cb5b, 0349's and 0252's tests and the schema audit passed 123 of 123, and the API's ad-write.db.test.ts 17 of 17. The notice's not-live set is the view's whole condition: RLS on `sponsored_ads` is not forced and `ad_review`'s owner owns the table, so the lookup sees what the view's WHERE leaves. The refusal set is complete over `moderation_status`'s three values. Both mutation rounds discriminate.

The renewal takes an approved row whose run has ended, and which the sweep has not yet reached, and makes it pending with no run, switched on. The batch raced it against a second renewal and against an edit. It did not race it against the worker. `retire_expired_ads` (0100) chooses its rows in a sub-SELECT: `UPDATE … WHERE a.id IN (SELECT q.id … WHERE q.status = 'approved' AND q.is_active AND q.expires_at <= now() …)`. Under READ COMMITTED, when it meets a row another transaction has changed, it re-evaluates its WHERE against the new version. The only condition on that row is `a.id IN (…)`, and the list came from the old snapshot. Measured (rev11-w13r-sweep-race.mjs): with the renewal holding the row and the sweep seen waiting on its lock, the sweep switched the renewed row off. Its approval then put it on no board and told the publisher «متوقف مؤقتًا». Renewal-then-sweep and sweep-then-renewal were both right. Repeating the predicate on the updated row made the waiting arm right too.

The transferable shape is twofold.

First, a race test's second writer is read from what writes the row, not from the doors a client calls. `git grep 'UPDATE sponsored_ads'` and a `prosrc` search find nine functions and two statements in core, and the worker's sweep is one of them. A new door that moves a row out of a sweep's set is a new writer for that sweep to meet.

Second, `UPDATE … WHERE id IN (SELECT … predicate …)` re-checks the id, not the predicate. The predicate held in the snapshot the sub-SELECT read, not necessarily for the row it updates. Wherever another writer can change a row between the choice and the write, repeat the predicate on the target row, or take the rows `FOR UPDATE SKIP LOCKED` inside the sub-SELECT. `retire_expired_listings` and `retire_expired_properties` have the same shape (by reading). (rev11, the R22-W13-2 review.)

## 2026-10-30 — A door placed inside another door's guard inherits that guard's precondition; and a sentence describing an absence is falsified by the door that fills it, in every lane that repeats it

2026-10-30 — J-2a (the app's half), chat by advert on the app's API build, reviewed by rev22 before it was pushed. Its first version (33cbf985) and its fixed version (450cb3be) were never pushed; the pushed J-2a commit carries the fixed version's mobile-app tree, bc6ba44d. The door held. `ChatApi.canOpen` names a property or a listing by its id. J2 is sent with that id and the advert's title, and J3 is read after it for the account the room names. Each J2 refusal is said in its own sentence, and the Firebase build draws what it drew before.

`_contactBar` on the property and listing pages began with `if (phone.isEmpty) return const SizedBox.shrink();`. That line was a precondition of the call and WhatsApp buttons: with no number there is nothing to dial. J-2a put «مراسلة» inside the same bar, below that line, so chat by advert took on a precondition it does not have. On the new backend, an advert names no publisher's phone (D1), and its contact number is only the one typed (BC). So the adverts with no number, where «مراسلة» is the only way to reach the publisher, were exactly the ones that drew no bar at all. The batch's tests opened the conversation from an advert with a number.

Measured with rev22's r22_j2a_no_contact_probe, on both pages, on the API's store, counting [«مراسلة», call, WhatsApp]:
- as first written (33cbf985, unpushed): [0,0,0] with no number, [1,1,1] with one;
- with the fix (450cb3be, unpushed; mobile-app tree bc6ba44d, the pushed commit's): [1,0,0] with no number, [1,1,1] with one.
The bar is now drawn wherever either door holds, and each door is guarded by its own condition.

The fix made a sentence untrue. The API build's property form said «اختياري — بدونه لا تظهر أزرار التواصل في الإعلان» (P23-1), which was true while the bar needed a number. The app now says «اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة». The site keeps P23-1's words, which are still true there because its chat opens nothing by advert.

The site's `contactHint.ts` and its test went further: they said the app's API build uses those same words, "agreed with" the phone lane. J-2a as first written did not touch those files, and no site-lane commit changed them, so that claim was false only in the pair (R22-J2a-3). The pushed commit restates both headers: the app's ad form keeps the agreed words, and its property form has its own.

The transferable shape is twofold.

First, a guard at the top of a container is a precondition of what was in the container when the guard was written, not of whatever is put in it later. Before adding a control inside an existing container, read each early return above it. Ask whether that condition is also the new control's own precondition. Then test the new control in the state the guard excludes, beside a control in the state the guard admits.

Second, a sentence that describes an absence ("no contact buttons", "no «مراسلة» there") is falsified by the door that fills it. Grep for the sentence, and for every claim that another surface says the same words, in both lanes, not only in the file the door is in. A claim of agreement between two front ends is a property of the pair. When one side's words change, the other side's "agreed with" claim breaks in a file that neither diff reaches. (rev22, the J-2a review.)

## 2026-10-30 — An answer built from two statements is read at two moments: enumerate its combinations from the statements' order, not from the states the doc names

2026-10-30 — J2-otherId (d4cf21f5), reviewed by rev11 on 4e532ccf. J2's 200 now names the other party, `otherId`, read through J3's own query after `conversation_open` has returned the thread, so that it is null exactly when J3 answers 404. That held everywhere it was probed. On a database built from empty, over HTTP, J2's `otherId` was J3's `thread.otherId` on every 200 that J3 also answered: a new pair, the pair from the other side, a suspended other party, by advert, and the pair's thread found again. It was null on each pair blocked after its thread existed, from either side and on both arms. Where the other party had been deleted since, J2 answered 404 and J3 still served the thread. With this commit's tests on the base's sources, 4 of 17 failed, the four written for it; at the commit, 17 of 17 passed.

The doc named the null set from the states it had found: "a pair blocked AFTER their thread exists, whose thread is found", which is `created: false`. But the call is two statements in one READ COMMITTED transaction, and each statement takes its own snapshot. A block that commits after `conversation_open` returns and before the thread is read lands inside one call. That was measured on core's `openThread` over an instrumented connection (rev11-j2o-set.db.test.ts, arm R1): the answer was `created: true, otherId: null`, and J3 then answered 404. The code was right, because J3 says the same thing at that moment. But the sentence a client builds against named only one of the two cases.

The transferable shape: when an answer is assembled from more than one statement, its possible answers include every commit that can land between them. Enumerate the combinations its fields can take from the order of the statements. Then say in the contract which of those combinations a client must accept, here null whatever `created` says. (rev11, the J2-otherId review.)

## 2026-10-31 — A retry count is reset by proof that the connection works, not by a payload a working connection may not send; and a state no widget reads tells nobody

2026-10-31 — the chat feature on the app's API build (41f76041 and 681c0766, unpushed), reviewed by rev22 before it was pushed. 681c0766 lets go of a J7 connection that has sent nothing for sixty seconds, and asks again.

The room waits longer after each failure in a row: three seconds, doubling, at most thirty (`ChatApi.backOff`). Its count of failures went back to zero only when a `snapshot` or a `message` arrived. A connection asked again with the last message's id gets no snapshot: J7 replays what came after that id, and on a quiet conversation it sends nothing but its keepalive. So a connection that opened and then went silent was counted as one more failure, although it had opened.

Measured with rev22's probe (r22_ch_room_probe_test, at 681c0766), five connections that each opened and then went silent:
- in a quiet conversation, the waits were 3, 6, 12, 24 and 30 seconds;
- with one message on each connection (the control), every wait was 3 seconds.
The site's room (W-14b) resets its count when a stream opens.

The same review found that the room's errors are recorded and never drawn. The cubit keeps each one in `ChatRoomState.error`, and the tests assert it there, but no widget reads that field. So a room a block has closed draws «ابدأ المحادثة برسالة» and a working composer, and each send says only «تعذر إرسال الرسالة، حاول مرة أخرى». The content filter's reason is not shown either. This is the 24 October lesson again ("A recorded call is not a drawn sentence"), reached through a field of the state instead of an injected function.

The transferable shape is twofold.

First, a retry count stands for "how long this has been failing". Reset it on the event that proves the thing works, here the server answering with a stream. Do not reset it on a payload that a working connection only sometimes sends. Before choosing the reset, list every shape success can take: here a fresh connection (a snapshot), a replay with messages, and a replay with nothing. Then test the empty one.

Second, a value a test reads from the state is not a value the person sees. For each error a feature says it "tells", find the widget that draws it. (rev22, the chat feature's review.)

## 2026-10-31 — A convention between two pieces of code has two sets, its writers and its readers: R22-RN-1 fixed every writer into one reader, and a second reader kept the same convention

2026-10-31 — the app's end of an advert's run on the new backend (R22-RN-1 in d9a04db6, R22-RN-3 in 41ae2b50), reviewed by rev22.

The app decides whether a run has ended by comparing two strings: the stored end against the device's `DateTime.now().toString()`. That is right only while both sides are the device's local stamp ('2026-10-31 12:00:00.000'). The new backend sends the end as an ISO instant in UTC ('2026-10-31T09:00:00.000Z'). Compared as it came, its 'T' sorts after the local stamp's ' ', and its hours are UTC's.

R22-RN-1 fixed the sponsored ads: their readers turn the wire's instant into the local stamp (`adEndFromWire`). Its review swept every converter that feeds `SponsoredAd.isExpired`, and called the set closed. `Property.isExpired` is a second comparator holding the same convention, and the reader of «عقاراتي» (`propertyJsonFromMine`) still passed the wire's string to it. The post-push check measured it: in Riyadh, a run that had ended read «منشور» for up to 21 hours; on a device at UTC+14, a running one read ended.

The transferable shape: a convention between two pieces of code has two sets — the code that writes the value, and the code that reads it under that convention. A finding names one pair. Its fix owes both sets. Enumerate the readers from the convention itself (here, a search for every text comparison against the local now, not for the name of the function the finding touched), then the writers into each reader. Sweeping the writers of the one reader the finding named closes half the set and reads as closing all of it. (rev22, R22-RN-3's review.)

## 2026-10-31 — A feed joined by reading the backlog and then subscribing loses what lands between the two; resumed by a cursor, the loss is permanent

2026-10-31 — W-14, the site's chat on the new backend (21fb72e8, dd9e12fa, 75340f48), reviewed by rev11. The site's room (W-14b) asks J7 again from the last message it holds after every outage, every stream the server ends, and every `reauth` (the access token's fifteen minutes). The API replays what came after that id (`Last-Event-ID`, at most 200) and then sends each new message live. Both clients rely on that one sentence. J7 reads its replay first and subscribes to the conversation's wakes after it (`stream-routes.ts`). So a message committed between the read and the subscription is on neither. Once a later message arrives live, the lost one sits below every later `Last-Event-ID`, and no reconnect replays it again.

Measured on a database built from empty, with the code unchanged and the window widened by load alone (rev11-w14-replay-race.db.test.ts). One writer sent sequentially, so commit order was id order. One reader asked J7 again every 5–40 ms from the last id it held, as the room does. A single long stream received 500 of 500, three times. The reconnecting reader lost 42, 46 and 39 of 1,500 over 63–76 reconnects. Every lost message was below the last id held, so none was ever replayed. That is about one millisecond of window per reconnect: rare at a conversation's pace, but silent and permanent. The server's own test of the replay (`streams.db.test.ts`) asks for it after the messages were sent, and the clients' tests stand in for the server. No test reconnected while messages were being written.

The transferable shape: joining a live feed by "read the backlog, then subscribe" has a gap between the two steps. When the reader resumes by a cursor, any gap that a later item gets past is below the cursor for good. Subscribe first and read second; queue what arrives behind the backlog and let the reader drop duplicates by id. And a backlog that fills its cap must say so, or the reader's cursor jumps over the rest. Test the reconnecting reader, not the stream. The control must read until a marker sent last has arrived, not until the writer stops: the first run of this control stopped with the writer and counted the server's lag as 289 lost. (rev11, the W-14 review.)

Correction to the J1, D-4 and D-5 round's lesson (50aa3b0b): its sentence "That is true of the app, which uses only that form" was true when written and is false since J-2a (0f24f495), which on the app's API build opens J2 by advert from a property's or a listing's page. The lesson's point stands: D-4's gloss was a restatement from one client's use, and the use moved. (Found by the phone lane, 30 Oct.)

## 2026-10-31 — A constant that stands for an event agrees with one of its values: R22-P47-1b made the app's two doors to an ended session say the same sentence, and the event carries two

2026-10-31 — the app's ended session on the API build (R22-P47-1b in a02472ec), reviewed by rev22.

The app reaches an ended session by two doors. The server's: a request is refused, the refresh is refused, and the request throws `session_revoked`. The clock's: the token is stale before anything is sent, the refresh is refused, and the request threw `unauthenticated`. R22-P47-1 found that the two doors said different sentences. R22-P47-1b made the clock's door throw `session_revoked` too, so both doors now say the same thing.

But a refused refresh is not one value. The API refuses a refresh with `session_revoked` (a sign-in revoked, expired or reused) or with `token_invalid` (a token the database never held). The app's sign-out, which runs after either door, reports the refusal's own code, and the site's door returns it. rev22's probe measured both refusals at both doors. For `session_revoked`, the page, the sign-out notice and the site all say «تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى». For `token_invalid`, the page says that sentence, while the sign-out notice and the site say «انتهت الجلسة، سجّل دخولك مرة أخرى». The finding's probe and the fix's tests both refused the refresh with `session_revoked` only.

The transferable shape: making two paths agree is not the same as making them right. When a fix replaces a value with a constant, list every value the replaced thing could carry (here, every code the refresh can refuse with). Then test each one against every other reader of the same event. A constant agrees with only one of them. A probe that feeds one value samples the set, and the fix inherits the sample. (rev22, the review of "a failure and an edit said in the right words".)

## 2026-11-01 — Closing the one difference a document names does not make "no difference" true: the J3 fallback matched the app's chat room to the site's on the difference the spec named, and the spec now names none while a second remains

2026-11-01 — the app's chat room on a server with no stream (the J3 fallback, d1b0ccc6), reviewed by rev22.

`webapp/spec/chat.md` said the site's chat room handles outages and refusals as the app's does "but for one" difference: on a server with no stream, a refused J3 read ended the site's room and not the app's. The J3 fallback made the app end its room too, and rewrote the sentence to say the two rooms now match, that read included. The change's own brief listed a second difference in the same area: the app drops the outage sentence («تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت») as soon as any message appears, the user's own from an answered send included, while the site keeps it until a stream opens. The spec says it stays until a stream opens. rev22's probe measured both rooms after an answered send: the site still shows the sentence and the app shows none — on the J3 path, and on the live-stream path a real phone reaches.

The transferable shape: a sentence that says two things now match is a claim about every way they could differ, not only the one that was fixed. Before writing "no difference", list the known differences — first the ones the change's author wrote down as weak points — and check each against the claim. Any that remain go into the document that makes the claim. A difference written only in a brief is gone at the next clear. (rev22, the review of the J3 fallback.)

## 2026-11-01 — A label that names a cause reads a flag; a flag with two writers carries two causes, and the label names the one it assumed

2026-11-01 — PILL-SIBLINGS, the owner's view of their own advert on the site (0586a887..d130e36e), reviewed by rev11.

The batch made «عروضي في السوق» read a seller's listing as the app's pill reads it: the review, the sale, the seller's pause, then a run that has ended («منتهي الصلاحية», with the app's notice under the card). It also gave the seller's and the owner's own pages a banner that says why the board does not show the advert, in the same order. All three read `is_active = false` as the owner's pause, «متوقف مؤقتاً». On the new backend `is_active` has more than one writer. The owner's pause door writes it. So do the worker's two sweeps: `retire_expired_listings` switches off an approved listing whose run has ended, to keep the partial indexes small, and `retire_expired_properties` switches off an ad whose licence has lapsed.

Measured on a database built from empty, with the sweeps run as the worker runs them (rev11-pill-sweep.mjs). Before the sweep, the ended listing read «منتهي الصلاحية» with the notice, in the list and on its page. After one sweep, all three read «متوقف مؤقتاً», the notice was gone, and «استئناف» was offered. Pressing it answered 200 and brought «منتهي الصلاحية» back until the next sweep took it off again. For the ad whose licence lapsed, «عقاراتي»'s own notice kept saying the licence had lapsed, while the chip and the owner's banner said the owner had paused it. The worker runs every 300 s by default, so on the new backend the ended state the batch adds is visible for at most one interval. The tests fed states written by hand, where `is_active` is whatever the fixture set, so no test ever met a row the sweep had written.

The transferable shape: before a label names a cause from a value, list every writer of that value, sweeps and workers included, and what each one means by it. A flag that two writers set for two reasons cannot name either reason. Read the condition that does explain it first (here the run's end, or the licence), or give the second writer its own column. Then test the label on a row the second writer actually wrote, by running that writer, not on a row a fixture shaped. (rev11, the PILL-SIBLINGS review.)

## 2026-11-01 — A permanent redirect is a promise about an address's future; an address that gains a second answer breaks it, and a harness can switch off the cache that keeps it

2026-11-01 — PILL-SIBLINGS (0586a887..d130e36e), reviewed by rev11.

The board answers a live advert's id address with a 308 to its slug, sent with no Cache-Control. That was harmless while nothing else lived at the id. The batch gave the id a second answer: once the advert leaves the board, it is the owner's own page, and «عروضي» and «عقاراتي» link it there. Measured in Chromium (rev11-pill-308.mjs). A fresh browser at the id of a paused advert reached the owner's page. A browser that had followed the same id while the advert was live went straight to the slug from its cache on a hard navigation (a new tab, a reload, history) and showed the 404. Clicking the card worked, because a soft navigation fetches by another URL.

The first run of that test was green, and wrongly so: Playwright turns the HTTP cache off whenever request routing is set, and the harness routed every request in order to block other hosts. The server answered 200 and the test believed it. Blocking other hosts at DNS instead (Chromium's `--host-resolver-rules`) keeps the cache on, and the same steps went red.

The transferable shape: when an address gains an answer that depends on the state or on who asks, every permanent redirect from it becomes false. Make that redirect temporary, or give the new answer an address of its own. And a test of a cache must show the cache was on, with an arm that hits it, because a harness can switch it off without saying so. (rev11, the PILL-SIBLINGS review.)

## 2026-11-01 — A remedy a notice prints is run from the row every writer leaves: the round named the second writer, and checked the remedy against the first

2026-11-01 — PILL-SIBLINGS, after its push (11662100..f0be8508), found by rev11 at the POST-PUSH check.

The round's fix made an ended advert keep saying so after the worker's sweep has switched it off, and its notice tells the owner what to do: «عدّله وأعد إرساله ليُعرض من جديد». The review that proposed those words (rev11's) and the fix both reasoned that an edit sent for review brings an ended run back, because the approval starts a new run. That is true of a row the sweep has not touched. It is not true of the row the sweep leaves: `listing_review` and `property_review` write the status and the run's end, never `is_active`, so the swept advert comes back approved, inside its new run, and off the board. Its owner is told «ظاهر الآن», and the site labels it the owner's own pause. Measured through the real doors (rev11-swept-remedy.ts): swept, edited, approved → not on the board; the same without the sweep → on the board; one press of the owner's switch → on the board. On the new backend every ended listing is swept within one interval, so every owner who follows the notice lands in the swept case.

The transferable shape: the round's own lesson was "a flag with two writers carries two causes", and the remedy was still walked only from the row the first writer leaves. A notice that prints a remedy is code (2026-09-28: a remedy is run in the topology it was written for). Run it once from the row each writer leaves, through to the state the notice promises, before it ships. A reviewer who proposes the words owes that run as much as the implementer. (rev11, the PILL-SIBLINGS POST-PUSH check.)

## 2026-11-01 — Zeroing one cache does not zero the stack: the queue's document reads kept no signed address, and the image cache above them drew the second look without the door that records it

2026-11-01 — contractor verification on the app's API build (V1–V4, 6a7c5d96..afc2465a), reviewed by rev22.

P6 records every look at a contractor's document. The API gives out the document's key only after writing a row that says who looked, at which document, and when. Migration 0284 says "a look without a row cannot happen through the API". V3's queue was built to keep that true: its `SignedReads` keeps no address (`keep: Duration.zero`). The page's comment says "each tap asks, and each look is the one recorded".

But the document is drawn through `PrivateImage`, and Flutter's image cache keeps the decoded picture under (account, address). The address is the API's own, and it is the same on every look. On the device, rev22 opened the same document twice, leaving the queue in between. The API received one P6 request, and the register held one row. The second look was drawn from memory without asking anything. The site sends each look through P6 in a tab of its own, so there every look gets a row.

The transferable shape: "every use passes the door" is a property of the whole path, not of the one layer you configured. Before claiming it, list every cache between the person and the door (the client's, the framework's, the platform's) and say what each is keyed on. A key that stays the same between uses means that cache answers the second use. Then test the claim by doing the thing twice and counting the door's answers, not by reading the setting you changed. (rev22, the review of contractor verification on the API build.)

## 2026-11-01 — A pattern that checks a printed value reads the printer's settings: a cast round-trips whatever the session prints, a pattern accepts only the format it was written against

2026-11-01 — F1's set (f0be8508..07b47757), reviewed by rev11.

The range made every paged order check its cursor's key before the query: an instant must have ISO's shape (`isInstantKey`), and a number must have the shape `numeric::text` prints. Each key is minted by the query itself as `col::text`, and a `timestamptz`'s text follows the session's DateStyle and TimeZone. Before the range, the boards handed the key back to `::timestamptz`, which reads its own session's output, so a page boundary round-tripped under any DateStyle. After it, the check accepts one output format. Measured on one database and one set of rows (rev11-f1-datestyle.ts): under DateStyle SQL, Postgres or German, 07b47757 refused its own second-page cursor on the goods and property boards' newest order, the requests board and the ideas gallery, where f0be8508 paged all of them. Under ISO, both paged. Under Asia/Riyadh, a timestamp from before 1947 prints its local-mean-time offset with seconds (`+03:06:52`), and the pattern refuses that shape too. The production configuration sets `datestyle = 'iso, mdy'` and `timezone = 'UTC'`, so nothing is broken today. But nothing ties the check to those two lines, and the app's own login can change both for itself.

The transferable shape: replacing a round trip (parse what you printed) with a pattern (accept what you expect) turns every setting the printer obeys into a precondition of the reader. Before the pattern ships, list the settings the printed form depends on. Then either assert them where the process starts, or mint in a form that no setting changes. A test run on the default settings cannot see this, because the default is the one value the pattern was written against. (rev11, the F1's set review.)

## 2026-11-01 — Evict by the key you stored, not one rebuilt at eviction: the queue let go of its documents under the account signed in when the page closed, and a session's end clears that account before the page closes

2026-11-01 — the post-push check of R22-V-2 (f720f23d), by rev22.

R22-V-2's fix made the moderators' queue evict every document it drew when the page closes, so the next look goes through P6 and is recorded. But the eviction does not use the key the image was cached under. It builds a new one, `PrivateImage(address).evict()`, which asks for the account signed in at that moment. The image was cached under the account signed in when it was drawn. When a session ends (signed out elsewhere, «sign out of all devices», a suspension, the ninety days), the app signs out locally first, which clears the tokens, and only then restarts the tree, which closes the page. So the eviction asks for the account after it has gone, builds the key ('', address), and misses. The restart keeps the Dart process, so the image cache keeps the document under (moderator, address). rev22's probe ran that order. With the session intact: two looks, two P6 requests. With the session ended first: the document was still cached after the page closed, and the same moderator, signed in again, looked a second time with no P6 request and no row. Taking the account once, when the page opens, and evicting under it closes both arms.

The transferable shape: an eviction is correct only if it rebuilds the same key the insertion used. If the key is derived from state that can change (who is signed in, the locale, the device's pixel ratio), store the key, or the inputs it was built from, at insertion time and evict with that. Teardown is the riskiest moment to rebuild a key, because teardown is usually what changed the state. Test it in the order the real teardown runs, not just by closing the page. (rev22, the post-push check of contractor verification on the API build.)

## 2026-11-02 — A condition written for one consumer carries that consumer's exclusions: the switch was hidden by the notice's predicate, and the notice rightly skips a sold listing

2026-11-02 — the review of PILL-SIBLINGS, the app's half (3170a990), by rev22.

PILL-SIBLINGS stopped «عروضي» and «عقاراتي» from offering «إعادة التشغيل» over an advert the worker's sweep had switched off, because the next sweep undid it. It hid the switch with the predicate it had just written for the notice under the card: `runEnded`, approved and not sold with the run over, and on properties `runOver`, approved and not closed with the licence lapsed or the run over. The "not sold" belongs to the notice, because a sold listing needs no "edit and resubmit". The switch has no reason to skip it, and neither does the sweep: `retire_expired_listings` and `retire_expired_properties` ask nothing about the deal. rev22 walked it on Mokawlon_Phone. A sold listing past its run still offered «إعادة التشغيل». The API answered 200 and the app said «تم تفعيل العرض». The worker's sweep switched it off again, and after a refresh it offered «إعادة التشغيل» again. That is the loop the batch closed, still open in the one case the borrowed predicate leaves out. On a closed property with a lapsed licence, the switch is offered and the server always refuses it (422 `licence_expired`), so the owner sees «تعذر تحديث الإعلان». The test that pins the batch built both rows and expected the switch to stay on them, "as the site keeps it", while its header says no switch is offered over an ended run or a lapsed licence. The borrowed exclusion was pinned as intended behaviour, copied from the site, where the same predicate gates the same switch.

The transferable shape: a predicate is named for the consumer it was written for, and it carries that consumer's exclusions. Reused as a second consumer's gate, it brings exclusions the second consumer never asked for, and they look deliberate because the name fits. Before reusing one, write down, for each consumer, which rows it must act on. Here, the notice acts on approved, unsold listings whose run is over, and the switch on every approved row the next sweep will switch off. Compare that set with the rows the writer acts on (the sweep's WHERE), not with the sibling condition or the other client. A test whose expectation is copied from the other client ("as the site keeps it") pins the exclusion instead of questioning it. Take each excluded row's expectation from the writer: a sold listing past its run, and a closed ad with a lapsed licence, are switched off by the sweep, so no switch should be offered over them. (rev22, the review of PILL-SIBLINGS on the API build.)

## 2026-11-02 — A sentence about the server's state needs a source in the server's answer: the approve toast said «ونشره» where the decision answers only its status, and «كل شيء تمت مراجعته» was counted from a list the moderator had emptied

2026-11-02 — the review of the API moderation queues, part 1 (3fc37b49..afe6a01f), by rev22.

The new API queues told the moderator two things about the server that no answer from it said.

The first was on approval. The property and marketplace pages said «تم اعتماد الإعلان ونشره لمدة 60 يوماً» and «تم اعتماد العرض ونشره لمدة 90 يوماً». The decision route answers `{status}` and nothing more. Whether an approved advert goes live depends on state the page does not hold: a property goes live only with a current licence (0350), and a listing its owner paused stays paused. rev22 walked it on Mokawlon_Phone:
- A villa whose licence lapsed in 2019 was approved with «…ونشره لمدة 60 يوماً». It was not in `properties_live`, and its owner was told «اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية».
- A paused listing was approved with «…ونشره لمدة 90 يوماً». It was not in `listings_live`, and its owner was told «اعتُمد، وهو متوقف مؤقتاً».

So the moderator and the owner were told opposite things about the same row.

The second was the page's end. Each page decided that its page of fifty was full with `list.length >= pageSize`, computed over the live list. The read happened once, and every removal after it was the moderator's own. After one decision, the "there may be more" line went. After fifty, the page said «لا توجد إعلانات بانتظار المراجعة. كل شيء تمت مراجعته.» while the database still held two pending, which a pull then showed. The site computes the same fact once, when it renders the page, and keeps it.

The transferable shape: a sentence that states the server's state is a read, and it needs a source. Before you write one, name the field of a server answer it comes from.
- «ونشره» named none. The request asked for a publication, but the answer confirms only the decision. The honest sentence states the decision: «تم اعتماد الإعلان».
- «كل شيء تمت مراجعته» named a real source, the read's length, but recomputed it after local removals. That turned a fact about the server's answer into a count of the moderator's clicks.

So fix a property of a read when the read returns, and never recompute it from a list the user has since shrunk. Where the sentence must stay true after local changes, read again before saying it.

Each half needs its own test:
- For the first, a fixture where the request and its effect differ: a lapsed licence, or a pause.
- For the second, a test that makes decisions and then checks the sentence, against a server that still holds rows.

A fixture where approving always publishes, and a page that always empties the server, confirm both sentences by accident. (rev22, the review of the API moderation queues on the API build.)

## 2026-11-02 — A pin by value over a grid is only as fine as its cells: a line that moves between two cells moves unseen

2026-11-02 — the post-push check of SWITCH-RUN b (35054dcd), by rev11.

SWITCH-RUN b held each switch's door equal to its sweep and its board by value. It used a grid of status × run × switched on or off, where the run was never ending, ended (2000-01-01) or going (30 days ahead). Every door, sweep and board agreed on every cell. Then a reviewer gave `retire_expired_ads` a day's grace in their own database. An approved ad that was switched on and whose run had ended an hour ago was hidden by the board and refused by the door, but the sweep left it switched on. The pin still passed 3/3, and so did the ad door's own suite. Every cell sat weeks or years from the line, so any line drawn between them agreed with all three. A fourth run, ended five minutes ago, failed the ads row under the same mutant and passed without it.

The transferable shape: a grid checks agreement at its cells, not at the threshold between them. For each threshold a pin claims to hold, put a cell on each side of it, as close as the clock or the data allow. Make that distance smaller than the smallest drift that would matter. A grace period or a day-granular comparison moves the line by less than any distant cell can show.

## 2026-11-02 — A set from the definer still needs the consumer's lookup: the members came from the route table, the property from a key we spell

2026-11-02 — FEATURE REVIEW 4, ISSUES-19 (0f786407), by rev11.

ISSUES-19 held every route's declared 400 to carry `issues`, and took the set from the definer: every route buildServer registers, as Fastify's onRoute hands it over, so no route could be missed. But it read each route's 400 at `response['400']`, the key this codebase happens to write. Fastify picks the schema it serialises a 400 through by its own lookup: the status, then `4xx` (keys lowercased, so `4XX` too), then `default`. In a copy of the tip, one route's 400 was respelled each of those three ways. Each time the pin passed 3/3, while that route's validation failure lost `issues` in the body the serializer wrote. Reading the schema in Fastify's order instead failed all three. No route uses those keys today, so the gap was in what the pin claimed: "however its schema is spelled".

The transferable shape: enumerating from the definer fixes WHICH members are checked, not HOW each one is read. Read each member's property the way its consumer resolves it, with its fallbacks, its case folding and its defaults. Or drive the consumer and read what it produces. A key you spell is a spelling, even inside a set that came from the source of truth.

## 2026-11-02 — A fact held correctly is only as true as the branches that read it: the reports queue kept O2's cursor, its list's footer read it, and its empty view did not

2026-11-02 — the review of Q-REPORTS, the API's reports queue on the app (327fbc41..5200a1cf), by rev22.

The fifth API queue kept the fact the first four lost. It stored O2's `nextCursor` when the read returned and never recomputed it from the moderator's removals. The list's footer read that cursor and offered «تحميل المزيد» while one existed. The page also had a second branch, drawn when the list is empty: «لا توجد بلاغات بانتظار المراجعة». That branch did not read the cursor. A moderator who decided every row of a page reached it with the cursor still in hand. rev22 walked it on Mokawlon_Phone. Twenty reports were dismissed one by one, and the page said there were none pending and offered nothing to load. The database held twenty-four, and a pull to refresh showed them. A widget probe on phone's harness gives the same result: one row with a next page, one dismissal, and the counts [more before, more after, "none pending" after] are [1, 0, 1].

The transferable shape: whether a source is right and whether every sentence uses it are two separate questions. A page that speaks about the server usually does so in more than one branch: the list, its footer, the empty view, the error view. The fix for the first defect made the source correct. Each branch that states the same fact must still read it. The empty view is the branch most likely to skip it. It is written for the first read, where an empty list and a missing cursor arrive together, so it looks correct until a local change separates them. Tests reach it the same way, with an empty first answer. So list every branch that states the fact, and for each one name the field it reads. Then test the branch in a state where local changes have separated the list from the source: empty locally, and more on the server. (rev22, the review of the API reports queue on the API build.)

## 2026-11-02 — Equal numbers are not equal bounds: the router counts UTF-16 units after a decode, the schema counts code points

2026-11-02 — FEATURE REVIEW 5, ENVELOPE-414 (88295b6b), by rev11.

ENVELOPE-414 set the router's bound on a path parameter to the widest bound any route declares, 900, "so each route's own schema is the bound". It held that by number: a pin read every route's declared maxLength and found none above the constant and one equal to it, and a behavioural pin sent 900 and 901 ASCII characters. find-my-way measures a parameter by the length of the decoded JavaScript string, in UTF-16 code units. ajv's maxLength counts code points. A character outside the Basic Multilingual Plane is two units and one code point. On the idea route, which declares 900, 450 astral characters reached the handler, but 451, 600 and 900 were refused by the router with a 414. The schema would have accepted every one of them. Every pin was green, because each one measured both bounds in ASCII, where the two units agree. With the router's bound at twice the widest declared length, the schema decided every value it accepts.

The transferable shape: when one layer's bound is set from another layer's, compare them in one unit, and find each layer's unit in the code that enforces it, not in its option's name. Length is not one number. It is bytes, UTF-16 units, code points or graphemes, depending on who is counting. A pin over a bound needs a value on which the two units disagree, at the line, or it holds only the values on which they happen to agree.

## 2026-11-02 — A list keyed to its address starts from the router's copy of that address: Back restores the first read, and the keyed list remounts from it

2026-11-02 — FEATURE REVIEW 6, PARITY-REPORTS (90f24c0a), by rev11.

PARITY-REPORTS keyed the moderators' reports list by its tab and cursor, so that a click on «الصفحة التالية» or a tab drew that page instead of keeping page one's rows. Its own decision opened «عرض الحساب» in a new tab, because Back to a page left by a client navigation draws the list as it was first read. But the new tabs and the page links were client navigations from the same list. Measured in a production build: a moderator resolved one report with a note and dismissed another, clicked a tab, and pressed Back. Both reports were drawn again as pending, with their verdicts, and the open counts were back at the first read. A dismissal pressed on the resolved one answered 200 and replaced the resolution and its note. Before the change, the same Back drew the list correctly, by accident: the unkeyed list kept its state across the navigation, which was the defect the key fixed. With plain links (a document load) for the tabs and pages, Back drew a fresh list. Every test passed with the defect and with the fix, because each pinned what a click draws and none what Back draws.

The transferable shape: a key makes a client component start again from the props it is handed, and on Back the router hands it the props of the first read. So a key that fixes forward navigation changes what Back draws. Walk Back after every navigation a fix touches. Where the list carries actions, make the navigation a document load, or re-read the list when it is restored.

## 2026-11-02 — A value means what every writer of it means, and a hand-off's limit is the receiver's: the complaints register nulled Q7's cursor when a page failed and then read null as Q7's end; and a five-minute address bounded the fetch, not the copy the phone's viewer kept

2026-11-02 — the review of Q-COMPLAINTS (6431599b..138472c6), by rev22.

The register read its own empty state from the right field. «لا توجد شكاوى مفتوحة» was drawn only when `_next` was null, and Q7's answer writes `_next`. But a second branch wrote it too. A next page that failed set `_next = null` so that the list would stop asking. On Mokawlon_Phone, the next read of page one was cut and the list ended at its twentieth case. Twenty closures later the page said «لا توجد شكاوى مفتوحة» while the database held nine open cases, which a pull then showed. The verification queue has the same branch, and its empty view does not read `_next` at all.

The transferable shape: before a sentence reads a field as the server's answer, list every branch that writes the field. If any writer means something else ("stop asking", "not loaded yet", "failed"), give it its own field, or have the sentence tell the writers apart. A test where every null came from the server confirms the sentence by accident. The red arm is a failed page while rows are still drawn, followed by the rows emptied.

The second half is the hand-off. A PDF's address was signed for five minutes and handed to the phone's own viewer. The test replaced the launcher with a recorder and checked the address it received. On the device, Chrome did not display the file. It saved it as Download/2.pdf in shared storage, where it outlives the address, the session and the app. The expiry bounds who can fetch the file, not where the fetched bytes go. When a feature hands something to another app, the property to test is what that app does with it, on the device. The recorded call only shows that the hand-off happened. (rev22, the review of the complaints register on the API build.)

## 2026-11-02 — A check placed before validation is paid on the whole request: measure the door against the parse it follows

2026-11-02 — FEATURE REVIEW 8, B-NUL (fc93f479), by rev11.

B-NUL refused U+0000 at one door, a hook that walks the parameters, the query and the body before validation. Its walk went through `Object.entries` and pushed every value. Validation had refused an oversized body of the wrong shape at its root, in constant time. The walk now visited every element first, allocating a pair for each, on any request to any route that takes a body, signed in or not. Measured on 1 MiB bodies: the walk cost up to nine times the JSON.parse it followed, and the API took up to four and a half times as long to answer the same 400 (13 ms where it had taken 2.9; 32 where 8.5). Walking arrays by index and objects by their keys, pushing only objects, brought the walk below the parse and the answer back to within 1.7 times of before. Every test was green on both versions, because each asked whether the walk finds a NUL, and none what it costs to find none.

The transferable shape: whatever runs before validation receives the request at its largest and in any shape, before any limit but the parser's has applied. Price such a door against the work it precedes, on the shapes that make it work hardest. When it walks, measure a body with no match, since that is the one it must walk to the end.

## 2026-11-02 — A door is as deep as its reader's decoding: a NUL matched in the address missed the NUL the page decoded

2026-11-02 — FEATURE REVIEW 9, B-NUL-SITE (b63404bf), by rev11.

B-NUL-SITE stopped U+0000 at the site's proxy, before any page ran. It looked for `%00` in the address and for a NUL in the decoded query, and its tests said, explicitly, that `%2500` is "an escaped percent sign", not a NUL. That is true of the address. But the five pages whose parameter reaches a bind decoded it again: Next hands a page its segment decoded once, and the pages' own decodeSegment decoded it a second time. So `%2500`, `%25%30%30` and their kin were a NUL at the page, which bound it. Measured each alone: every such address logged a failed bind, while answering the correct-looking 404 that made the gap invisible. A triple encoding did not, so the depth was exactly two. Decoding each segment twice in the proxy, as the pages read it, closed it.

The transferable shape: a filter in front of a reader holds only the values the reader ends with, and the reader decides how many decodes that takes. Find every decode between the door and the bind, and test the door against the value after the last of them. A test that asserts a spelling is "not the value" asserts the reader's decoding without having read it.

## 2026-11-02 — A reload repairs stale data, not a rule the client recomputes: a phone whose clock or zone disagrees with the server's offers again the switch the server just refused

2026-11-02 — the review of RUN-ENDED (f94e7d65..9919ea0a), by rev22.

RUN-ENDED answers a refused switch by reading the owner's list again. Its premise is that a fresh card offers no switch the server would refuse. On Mokawlon_Phone that held on all three pages: one refusal, one read, and the switch was gone. But the card is not given the server's verdict. It recomputes the verdict from the row, with the phone's clock. The server lapses a licence at the start of its expiry date in Riyadh (`ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date`). The app lapses it at the start of that date on the phone, because `DateTime.tryParse` reads a bare date as local midnight. So on a phone set to Cairo time, in the hour after 21:00 UTC, the server refuses with `licence_expired`, the list is read again, and the same card offers the same switch. A run's end has the same gap on any phone whose clock is behind the server's. The site reads that date as Riyadh midnight (`T00:00:00+03:00`) and decides on its own server, after a `router.refresh()`, so the visitor's clock and zone play no part. This is a reading of the code and of the installed trigger, not a walk: the window opens at 21:00 UTC, and the emulator cannot set its own clock.

The transferable shape: reading again cures a refusal only when the client's rule is the server's rule. When the client decides "is this allowed" from the row with its own clock or zone, a fresh read returns the same wrong answer. Either send the server's verdict with the row, or compute it in the server's terms: the server's zone, and an instant rather than a local date. A test run in the server's zone cannot show the gap. The red arm is the edge instant, run in a zone west of the server's.

The previous lesson came back on the same walk. «إعلاناتي» drew 50 of the owner's 52 adverts, then «لا توجد إعلانات أخرى». The reader writes `exhausted: true` because the route has no next page to ask for, and the page reads that as the server's end. That is the same value with two meanings, so the sweep that lesson asks for (every writer of the field) belongs on the owner lists too.

## 2026-11-02 — A fix made at the exits is a list: Back restores the router's copy after every client navigation, so re-read the copy, not each way out

2026-11-02 — FEATURE REVIEW 7, QUEUE-KEY + QUEUE-KEY-b (11041405), by rev11.

PR-a found that Back after a client navigation drew a moderator's decided reports again as pending, and fixed it by making the queue's tabs and pages plain anchors. QUEUE-KEY-b applied the same fix to the complaints and verification queues, and its pins said every way off the list is a document load. Counted from the page itself, each list had 59 more: the breadcrumb, eight links in the site's header, fifty in its footer, all client navigations. Measured in a production build, at both widths, on all three queues: decide, click the breadcrumb or the logo, press Back, and the decided row is drawn again with its buttons live. A press then wrote: a rejected contractor became verified, and a resolved report was dismissed and its note erased. Each exit the fix named was closed; the router does not ask which exit was taken. A half that adopts a new read, and asks for one after each decision, closed every exit at once. It also closed a second defect of the same cause: a request sent again stayed undecidable, because the refresh meant to show it arrived as props the half had already stopped reading.

The transferable shape: when a defect lives in what a reader restores, a fix at the ways in is a list of them, and the list is never the set. Count the set from the thing itself (here, every link on the page and whether the router handles it), then fix the reader: make it take the fresh copy whenever one arrives, and make one arrive after each change. rev11's own lesson for PR-a offered "make the navigation a document load" first; that is the list.

## 2026-11-03 — A token proves only what it carries: "a cursor this route did not mint" is refused only if the cursor names the route, and nine routes mint the same three fields (rev11, FR12 MC-a)

MINE-CURSOR's four owner lists said a cursor they did not mint is 400, and that one not the list's lands on page one. Each list's decoder checks the cursor's shape, `[null, an instant, a uuid]`. Nine routes minted exactly that shape: the four lists, the chats list, the complaints, reports and verification queues, and the requests board's open tab. So each list accepted the other eight's cursors, and drew a page from the middle of its own order. Its tests listed five cursors no route mints, and none a sibling mints.

A claim about where a token came from is only as narrow as the field that says where. Before writing "not ours", list every minter of the same shape. Then either put the minter's name in the token, or say "does not decode", which is all the check can prove.

This lesson's first version counted seven, from the routes its author remembered. It missed a queue whose id slot holds a different column, and a board that names its sort on one tab and not on the other. Count the minters from the minting call (every `cursorFor` and `encodeCursor`), not from the routes.

## 2026-11-05 — A remainder is honest only if it subtracts from the set the cap counts: the uploader drew «متبقية» from the documents listed, and the door capped every row it had signed (rev11, FR13 SI-a)

SITE-INTAKE's uploader counted what is left as five minus the documents the case lists. The register's door caps the rows it has signed. A row whose PUT never arrived stays signed until the sweep frees it an hour later, though its signature died after ten minutes. So after one dropped PUT, the uploader offered four, the door took three, and every later try was refused under «1 متبقية», after a sentence that said to try again. The happy path cannot show this: the two sets are equal until something is half done.

When a page shows how many are left, ask which set the cap counts, and whether the page can see all of it. Where it cannot, publish the cap's own remainder, or make the half-done member stop counting as soon as it can no longer complete.

## 2026-11-05 — A removal is proved on a key nothing reuses: the next file took the dead file's ordinal, so "still there" and "removed, then written again" read the same (rev11, POST-PUSH of FR13 SI-a)

SITE-INTAKE-b's Q6a deletes a dead file's object, then its row, and 0353 gives the next file the lowest free ordinal, which is the same store key. The walk counted the dead rows' objects after one more upload and read "still there 1 of 1" on the fixed build: the new file sat at the dead file's key. And S3's DeleteObject answers success for a key that is not there, so "the row was released after a successful delete" does not show that the right key went either.

When a fix removes something whose name is handed out again, measure the removal on a name the next writer will not take, with no write after it, and show the same probe red on the build before the fix.

## 2026-11-05 — A sentence kept past a redraw is said again: check it against every state its door refuses, not against the state it was lost from (rev11, SITE-INTAKE-c, F)

FR13's post-push found that a document refused on a case closed since the page was read lost its sentence when the page redrew the case, and asked for the sentence to be kept. It was the register's `case_closed` sentence, «هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.». The evidence door refuses a closed case only when it is withdrawn or past its appeal window, which are exactly the closed cases that take no appeal, and it takes the document on a case whose appeal is open. So on this door the kept sentence offered an appeal every time it was shown, beside a standing line that said there was none. The review's own by-reading claim, that an appealable closed case "said nothing at all", had the same root: on that case nothing is refused.

Before asking for a message to be shown in more places, or kept for longer, read the door's refusal condition and check the message against every state in that set. A message is written for one door's refusals, and another door can raise the same code over a different set.

## 2026-11-05 — A batch named for a set is held to the set: MINE-SET paged the two own lists that stopped at fifty, and a third, D11, said "every quote" above a LIMIT 50 (rev11, FEATURE REVIEW 14)

MINE-SET gave «عروضي» and «الإشعارات» their next pages and said the other own lists already paged. The customer's own project lists its quotes through core's listQuotes, whose comment says "Every quote on one of the caller's projects" and whose query ends `LIMIT 50` with no cursor; the API's D11 says the customer "compares every quote". With 53 quotes, three are never drawn, on the site or in the app, and none of them can be accepted. The batch's set was the lists its author had in mind, and the comment's "every" read as a promise the query keeps.

When a batch is named for a set, enumerate the set from what defines it — here, every read on an owner's page with a LIMIT and no cursor — and check each comment that says "every" or "all" against the bound in the query below it.

## 2026-11-05 — A page that holds two of a thing must let each control speak for its own: a credential picked by page state belongs to whichever instance set it last

2026-11-05 — the review of COMPLAINTS-INTAKE (12ed1634..e9b8bbb5), by rev22.

«الشكاوى» can hold two cases at once: the receipt of the case just filed, and a case looked up by number. Respond, appeal and withdraw send the phone typed for the lookup. Attach picks its phone by page state, `_receipt != null ? _phone : _trackPhone`, and writes its answer into every case the page holds (`if (_found != null) _found = now; if (_receipt != null) _receiptFiles = …`). On Mokawlon_Phone both went wrong in an ordinary sequence. With a receipt filed under one phone on the page, attaching to a case looked up under another was refused with «لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال», for the case the complainant was looking at. With both under the same phone, attaching to the looked-up case set the receipt to «4 متبقية» while the database held no file for it. Every test built one case at a time, and with one case on the page both rules are right.

The transferable shape: when a page can hold two instances of the same thing, a control must carry the identity of the instance it is drawn on, its key and its credential, and an answer must update only the instance it names. A choice made from which state is non-null is right exactly when one instance exists, which is the only case a single-instance test builds. The red arm puts both instances on the page under different credentials, presses the control on the one that was not set last, and asserts the other is unchanged.

A second shape from the same walk: a type read from a name describes the file before whatever sits between the pick and the upload. The picker re-encodes (JPEG, or PNG when the image has alpha) and keeps the name, so every opaque PNG and every WebP reached the store as JPEG bytes labelled png and webp. The server compares the store's type with the signature, which is the same label, so nothing in the chain could notice. Read the type from the bytes that are sent.

## 2026-11-05 — A stand-in for a property is true of the source it was measured on: deleting that source re-points it, it does not retire it

2026-11-05 — the review of API-ONLY (e9b8bbb5..acb352b0), by rev22.

API-ONLY deleted the Firebase build and kept the predicates that build had made true. `profileNeedsFetch` says a model that carries a phone "is already the whole profile". That held for a Firestore document, which was the profile. The one model that now carries a phone without being the profile is the account's own, built from `/me`, whose `projects` are always empty. So «صفحتي كما تظهر لطالب الخدمه» stopped fetching and drew «لم يضف المقاول أعمالاً بعد» while customers saw two projects. `_mirrorAskedServiceStatus` matches a request by `(customerPhone, date)`, Firestore's key. On the API that pair is shared by two requests posted in one transaction, so accepting a quote on one drew the other, a rejected request, «قيد التنفيذ» until the list was read again. Neither predicate's code changed in the range, and neither was dead: deleting their source pointed them at the survivor, where they are false. The range did rewrite the first one's comment, from "a Firestore document" to "a model that carries the phone", and the rewrite is what made the comment false.

The transferable shape: a cheap test that stands in for a property ("has a phone" for "is the whole profile", "same phone and stamp" for "same request") is a measurement of one source. When a source goes, every stand-in measured on it must be measured again on what remains. Grep for the property, not for the source's name, because the stand-in never names its source. The red arm builds the object the surviving source produces (the `/me` model; two requests sharing a stamp) and asserts the property itself.

A second shape from the same walk: a write's answer carries what the server did because of it, not only what was sent. Renaming a verified contractor un-verifies them on the server (0110, Decision Y). The new `_adopt` copies the seven fields the profile sheets edit and drops the rest of the answer, so the contractor's own page kept «توثيق الحساب: موثق» while customers already saw no badge. Adopt the answer whole, or read it again, wherever a trigger can move fields the request did not name.

## 2026-11-05 — A change that makes a path reachable owes that path's failure handling: a per-frame trigger must stop at the error, not only at the end

2026-11-05 — the review of OWNER LISTS PAGE ON + A CASE CLOSED SINCE READ (acb352b0..b8623539), by rev22.

Before MINE-CURSOR, «عقاراتي», «عروضي في السوق» and «إعلاناتي» read fifty rows and reported `exhausted: true`, so their scroll listeners never fetched a second page, and the failure path behind those listeners never ran. The range gave each list a real next page, and that path went live as written. A failed page emits an error to the screen, but the cubit's own `mineCompleted` stays false. The listener fires on every scroll frame near the bottom (within 300.h, or 400.h on «إعلاناتي») and checks only the end, not the error, so each frame asks again. On Mokawlon_Phone, with the API stopped, «عقاراتي» sent 13 GETs on the drag that reached the error and 19 more over three small drags; «عروضي في السوق» sent 11 and 28. Meanwhile the footer showed «تعذر تحميل المزيد» and its «إعادة المحاولة» button, as if it were waiting for the user. «طلباتي» was the control: its `_onScroll` returns while `_error != null`, and under the same outage it sent 1 GET, then 0.

The transferable shape: when a change makes a dormant path reachable (a second page, a retry, a branch that a constant used to short-circuit), the change owes that path's failure handling, because no run has ever exercised it. A trigger that fires per frame (scroll, resize, a timer) is a loop with the user's thumb as its clock. It must stop at the error as well as at the end, and the field the guard reads must agree with the state the screen draws. Here the emitted `completed: true` and the field `mineCompleted = false` were two copies of one fact, and they disagreed only on the error path. The red arm fails the next page once, drives the trigger several times the way the user does, and asserts that exactly one request left. The sibling that already guards it is the control.

A second shape from the same walk: a refused cursor re-reads page one and appends it with duplicates dropped. That keeps every row once, but it keeps them in arrival order rather than in the list's order: a row newer than page one, posted while the user scrolled, was drawn 51st of 57, between two old rows, until the next refresh. Deduplication preserves the set, not the order. Whenever an append can bring rows that belong above the ones already drawn, decide whether that order is acceptable or replace the list.

## 2026-11-05 — A component carries its sentences to every page it is mounted on: REPORT-BY-CONTENT put the block menu on four advert pages, and its note promised the advertiser would leave «المحفوظات», where a saved property or listing stays (rev11, FEATURE REVIEW 15)

REPORT-BY-CONTENT mounted the API build's report-and-block menu on the property, listing, sponsored advert and request pages. After a block the menu says «حُظر. لن تصلك رسائله ولا إشعاراته، ولن يظهر في محفوظاتك؛ الصفحات العامة تبقى كما هي.». The sentence was written when the menu stood on a contractor's profile, whose subject «المحفوظات» leaves out once blocked. On the new pages the visitor has just blocked the advertiser of the thing in front of them. /me/saved leaves out a saved request whose customer they blocked (W-8h), but reads saved properties and listings with no block filter, so the property or listing on the page stays saved. The diff did not touch the sentence, so a review of the diff alone would not have read it.

When a component is mounted on a new page, read each fixed sentence it carries as a claim about that page's subject, and check it against what the code does for that subject. It is the second shape of SITE-INTAKE-c's lesson the same day: there a refusal sentence was kept on a door that refuses a different set; here a promise moved with its component to subjects it was not written for.

## 2026-11-05 — A class pinned by its spelling is green whether or not the stylesheet has its rule: RBC-b's label kept overflowing, because Tailwind never extracted `[overflow-wrap:anywhere]` from a template literal, and the pin asserted that literal (rev11, FR15's re-run)

FR15's NIT RBC-b asked for the blocked list's label to break a long run. The fix wrote ``className={`min-w-0 [overflow-wrap:anywhere]${…}`}`` and pinned that exact string. The build has `.min-w-0` but no rule for the arbitrary class: Tailwind takes classes out of source text, and a class that runs straight into `${` is not taken. The page still overflowed at 390, by 139 px to 687 px against 278 to 827 before. The pin was green throughout, because it read the class's spelling in the source, not the stylesheet the build made from it.

A pin on a utility class proves only the spelling. Pin what the build makes of the class (the generated rule, or the computed style in a browser), or measure the layout, and keep Tailwind classes in plain string literals, where the scanner can see them whole.

## 2026-11-05 — Paging a list turns every reduction over it into a claim about one page: D11-PAGE paged the quotes and moved the count and the hire to the whole set, and left «الأقل سعراً» judging one page (rev11, FEATURE REVIEW 16)

D11-PAGE made every quote on a project reachable, fifty a page. The page's own reductions over the list moved to the whole set: the heading's count reads `applications_count`, and the plan button and the completion card read `approvedQuote`. The list component that each page is handed to kept its own reductions: `lowestPrice(offers)` for «الأقل سعراً» and `vatMixed(offers)` for the VAT note. On a project of 53 quotes, page one marked its own cheapest and page two marked its own, so two cards said «الأقل سعراً» and one of them was wrong. Before paging, the same badge was wrong only about quotes nobody could see.

When a list starts to page, list every reduction over it: count, any, find, min and max, sort, "mixed". Look in the page itself and in every component the list is handed to. Each one either moves to the whole set, or its words say it is about the page. The red arm is a fixture whose page one and page two disagree.

## 2026-11-05 — A rule about whose turn it is must hold over every kind of move, not only the one it names: PARITY-TURN refused a second counter in a row, and a decline of one's own counter between the two let it through; and the states it called open were the app's, not the door's (rev11, FEATURE REVIEW 17)

PARITY-TURN made the round door refuse a counter from the side whose counter was the latest round. The same door takes a decline from either side at any moment, a decline of one's own counter included, and after a decline nobody owes a reply. So "counter, decline it, counter" was three rounds by one side, and each was taken: on one quote the customer filed four counters and three declines of its own with nothing from the contractor, who was told seven times. Neither client offers that decline; only a direct call reaches it. The same change took the set of quote states open to a round from the app, pending or rejected, and the app had it from Firebase's rules. The new backend's door has refused every round on a rejected quote since 0262. So a rejected quote still said «بانتظار ردك» to its contractor and offered three buttons the door refused every time, while the approved quote beside it was fixed.

When a rule is about alternation, list every kind of move each side can file at the door, and ask of each: does it hand the turn to the other side? A move its maker can file alone, and that resets the turn, makes the rule one call wide. And read the states a client calls open from the door that answers them, build by build, not from another client.

## 2026-11-05 — A client that predicts a server's decision must ask the server's question, not one that sounds like it: «ملفي» re-reads after a rename by `trim() !==`, the server un-verifies by `ar_fold() IS DISTINCT FROM`, and the two disagree both ways (rev11, FEATURE REVIEW 18)

PARITY-APIONLY warns a verified contractor that a rename takes the badge away, and after the save it reads the page again when the name changed, so the page draws what the server then holds. The page decides "the name changed" by comparing trimmed strings. The server decides it by comparing folded names, and the fold trims a narrower set of spaces than JavaScript's trim, then turns the rest into a plain space. So a spelling the fold equates («مؤسسه» for «مؤسسة») is a rename to the page and not to the server: one harmless extra read. And a stored name ending in an em space is a rename to the server and not to the page: a save that changed nothing took the badge away, and by its own rule the page went on warning of a badge that was already gone.

When a client acts on its own guess of what the server decided, run both predicates over the same inputs — the edge characters, the folded spellings, the unchanged value — and list where they disagree. Better still, read the server's verdict back rather than predicting it.

## 2026-11-05 — Letting a long run break inside a clamped box spends the clamp's lines on the run: CARD-WRAP stopped the card overflowing, and the words after a pasted link stayed hidden, now under the run itself (rev11, FEATURE REVIEW 19)

CARD-WRAP let a long unbroken run in a request card break to the card's width, and nothing overflows any more, at 1280, 390 or 360. Its message also counted among what it fixed the words after a run in the details, which the two-line clamp cut off. They are still cut off. The run now breaks into five to seven lines, the clamp shows the first two, and every word after the run is below them. For a run at the start of the details, the words that used to stand on the second line, beside a clipped run, are now hidden too, so the card's two lines are the link alone.

When a fix lets text wrap inside a box that limits its lines, measure what the box shows, not only that nothing overflows: which words are inside the clamp, before and after. Wrapping trades width for lines, and a clamp has only so many lines to give.

## 2026-11-05 — A promise printed on a page is owed by that page's own lists first: a filter added list by list is a list, and a new door onto an unlisted one inherits a promise nobody kept

2026-11-05 — the review of REPORT-BY-CONTENT, the app's half (f92cbf92..52f0164c, on main2's c69ecd6c), by rev22.

The block confirmation says «لن تظهر لك إعلاناته أو طلباته أو رسائله», and «المحظورون» says «لا يظهر لك ما ينشره». The server made that true one board at a time: W-8a for the property board and its strip, then the directory, the gallery, the sponsored adverts and the request board, each by its own `NOT EXISTS (… blocks …)` and each read as the caller. The market board (H1) and its strip (H2) were never on that list. Both are still read as nobody, with no block clause, and the app reads them with no session, and ListingsCubit does not listen to `serverListChanged`. Before this range, nothing offered a block from a listing's page, so the gap had no witness. The range put «حظر هذا الحساب» on the listing page itself. On Mokawlon_Phone a viewer blocked a seller from that page and saw «تم حظر هذا الحساب». The page closed, and the market board behind it still drew the same listing, before and after a pull to refresh (GET /listings 200, no bearer, both of the seller's listings). The property, advert and request boards and the conversations all dropped the seller.

The transferable shape: when a rule is applied surface by surface, the surfaces that have it are a list, not the set. A feature that adds a door must check its promise against the set, enumerated from what defines it (every public list route and every reader of it), and above all against the list the new door stands on. Here that is the market board under the listing's own ⋮. The red arm is the user's own sequence: block from the page, then read the board that page came from, signed in, and assert that the content is gone. A unit test of the block call alone passes while the promise fails.

## 2026-11-05 — A client gate restates the door one arm at a time: aligning one arm leaves its siblings on the old rule, and a test's CONTROL must be a case the real door takes

2026-11-05 — the review of PARITY-TURN, the app's half (52f0164c..7d7f1b18, on main2's 124f867f), by rev22.

`UsersCubit.fileQuoteRound` decides, per round kind, whether to send a round at all. T-b brought the decline arm to the door's rule: a decline answers the other side's latest counter. The acceptance arm stayed `canCounter`, which needs no counter at all. The door has refused that since 0263: an acceptance answers the other side's counter, else 409 `nothing_to_accept`. Measured by curl on 124f867f, from both sides, on a quote with no rounds. The range's own test then pins the old arm as its CONTROL: a customer's acceptance with nobody's counter "is not an answer to one" and is filed, against a fake store that answers `agreed`. No screen offers that press, so no user meets it. But the test now certifies, as the baseline, a request the real door refuses, and the next change to the switch is measured against that baseline.

The transferable shape: a client gate that switches on a kind restates the door's rule once per arm. Fixing one arm to match the door is the moment to check every arm against the door, from the door's own source (here the function's three checks), not from the arm that was reported. A test's control is the case that shows the guard is not simply refusing everything. It must be a case the real door accepts, or it proves the fake and not the rule. Run each control once against the real door before calling it one.

## 2026-11-06 — An answer is judged against the latest round, not against the latest round of the kind it answers: the acceptance found "the other side's latest counter" wherever it stood, and took three sequences no client offers (rev11, FEATURE REVIEW 20, TURN-c)

0356 made a decline answer the latest round. The acceptance kept the older test, the other side's latest COUNTER with no decline after it, and that test does not look at what came after the counter. Run over every history of up to four rounds, it disagreed with "the latest round is the other side's counter" in 78 of 174 cases. They fell in exactly three classes: after one's own counter, after one's own acceptance, and after the other side's acceptance. The third moved an agreed price back to an older number, and five acceptances sent at once were all taken, each one telling the other side. The first test round missed the third class; a surviving mutant found it.

A rule that answers the other side reads the latest round itself, not the latest round that matches what it answers. Test it over the whole set of short histories against the predicted rule, and count the disagreements, so that the classes come from the enumeration and not from the cases someone thought of.

## 2026-11-06 — A duty moved up to an inherited layer makes every narrower copy's "without me" untrue: WRAP-SET put overflow-wrap on <body>, and the request card still says that without its own class a run widens the page (rev11, FEATURE REVIEW 21, WRAP-SET)

WRAP-SET set overflow-wrap: anywhere on <body>, and every element inherits it. It holds: over 220 page visits per arm (every route, /admin included, at 320, 360, 390 and 1280), 0 pages overflow sideways with it and 41 without. The request card and the blocked list kept their own wrap-anywhere and min-w-0. The card's comment still says that without its class a run widened the page at 390, and the commit says min-w-0 is still what lets them shrink. With both classes neutralised and the body rule kept, the board, «المحفوظات» and the blocked list overflow 0px at 320, 360 and 390. With the body rule also removed, they overflow 344–1042px. The sentences describe the layer the duty left.

When a duty moves to a wider layer, find the narrower layers that held it. Test each one's claim with its own piece removed and the new layer kept. And count a word as broken only when it would fit its box on a line of its own, splitting where the text may break (not at a no-break space). Otherwise the count reports the runs the rule exists to break.

## 2026-11-06 — An instrument that makes the event happen cannot see it fail to happen: the walk's setInputFiles fires `change` on every call, and the browser fires none when the same picture is picked again (rev11, FEATURE REVIEW 22, PORTFOLIO-site)

The portfolio's picture input never clears its value, so a contractor whose upload failed picks the same photo again and nothing is sent. Five of the site's pickers clear it, one with a comment saying why. The new one copied the profile's picker, which does not. The implementer's walk could not see this: Playwright's setInputFiles dispatches `change` itself on every call. Driven through Chrome's own path (DOM.setFileInputFiles, which fires `change` only when the selection changes, as the OS dialog does), the second pick of one file sent 0 uploads as built, and 1 with the value cleared after each change.

When a defect is an event that does not happen, check whether the instrument fires that event itself. If it does, drive the platform's own path, which can decline to fire it, and run a control arm in which it must fire. And when a component is copied from a sibling, compare it with all the siblings, not only the one it was copied from.

## 2026-11-06 — A fit is measured inside the box that bounds it, at the widest value it will hold, and "no exception" does not see an ellipsis

2026-11-06 — the review of HOME-LARGE-TEXT and STRIP-HELD, the app's half (31396b6e..2447a1e7), by rev22.

The range measured which home cards overflow at large text sizes and grew each fixed box by a measured step. Three of its claims did not survive the device (Mokawlon_Phone, 411 wide, Android's own text scaler). The sponsored card "fits at every size in the tests". The test drew it in an unbounded ListView, but on the home screen it sits in a pager of fixed height, (kSponsoredCardHeight + 2).h. On the device it overflows from 1.15 (0.857 px), by 12 px at 1.5 and 27 px at 2.0. The requests carousel was grown in height and passed its test at 2.0. That test's request had a budget of 5,000–15,000 and no views. A real one, 80,000–120,000 with one view, overflows to the right at 2.0 by 20 px in the budget chip and 8.8 px in the footer row. And the tests assert `takeException()` is null. A Text cut to one line with an ellipsis raises nothing, so a price of 2,500,000 drawn as «…2,500,0» on a strip card at the default size passed every one of them.

The transferable shape: a layout claim has three inputs, and a test that fixes any of them by accident proves less than it says. The bound is the parent that fixes the size, not the widget alone: measure the card inside the strip or pager the screen puts it in. The value is the widest one the field accepts, not a typical one: the largest budget and price, every optional chip present, and the longest name. The failure has to be visible to the assertion: overflow throws, but truncation does not. So where a cut changes the meaning (a number, a price, a date), assert the drawn text equals the value, or forbid the ellipsis.

## 2026-11-06 — "No client can reach it" is a claim about a page as it loaded, and a page stays open while the state moves: a form loaded while the request stood refused reaches the new refusal after the verdict lands elsewhere (rev11, FEATURE REVIEW 23, VERIFY-RESUBMIT)

VERIFY-RESUBMIT made P1 refuse a verified account, 409 `already_verified`, and gave the refusal no sentence on either client, because both offer the form only to an unverified or refused contractor. Both decide that from the status read when the page loaded. A contractor whose request was refused has the form open in the browser, asks again from the phone, and is verified while the tab stays open; the tab still offers the form. Walked through the site's own form on both arms: before the change that ask sent the verified account back to pending and took the badge off the public page; after it P1 refuses, and the page shows «حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى» under a «مرفوض» card, the same on every retry until a reload.

When a refusal is called unreachable because no client offers the action, ask what each client reads that offer from, and when. If that state can move while the page is open, the refusal is reachable from a page loaded before the move, and it needs a sentence and a next state like any other answer.

## 2026-11-06 — A loader that makes the state a door makes owes every column that door writes: ETL-CLOSEDAT took the closing time off a reopened case and kept the closure's verdict, and the تظلم clears both in one write (rev11, FEATURE REVIEW 24, ETL-CLOSEDAT)

A Firebase complaint moved back to an open status kept its `closedAt`, and ETL-CLOSEDAT now loads it without one, so that every door works on it: a move to «awaitingComplainant», refused by `complaints_check2` before, goes through. The one door here that reopens a case, the تظلم, writes `closed_at = NULL` and `met_sla = NULL` together; the loader dropped the first and kept the second. Q2 and Q7 gate the processing time on `closed_at` and select `met_sla` raw, so a reopened case was served as late and as having met its deadline at once, a pair neither Firebase nor any door here produces, and it stayed so through every decision until a closure.

When a loader reproduces a state that a door also produces, read the door's write and copy every column it sets, not only the one that broke a constraint. Then read each reader of the dropped column for the columns it does not gate on it.

## 2026-11-06 — A rule decided at one transition is lost when another guard blocks it there: PAUSED-RENEW switches a paused property back on at the approval that replaces an ended run, and when a lapsed licence blocks that, the next approval reads a run still going and the old pause stays (rev11, FEATURE REVIEW 25, PAUSED-RENEW)

0361 lets an approval switch back on a property its owner paused in a run that has since ended, reading the old run's end before the SET writes the new one, under the licence question `trg_properties_publish` asks. Walked at the database in both arms: paused, run ended, edited, approved, it is on the board and told «ظاهر الآن», where 0360 left it paused. But when the licence had lapsed too, that approval cannot switch it on, and it starts a new run all the same. The owner fixes the licence and resubmits; the next approval reads a run still going and no retirement, and the property comes back approved and paused, told «متوقف مؤقتًا», in both arms. The licence sweep would have marked it for 0350's path, but the sweep retires only advertisements that are switched on.

When a rule is decided at one transition, list the guards that can stop its effect at that moment, and ask whether the next transition still knows the effect was owed. If it reads only the state the first one left, record that the effect was owed, or apply it where the blocking guard is lifted.

## 2026-11-06 — A remedy offered in a review is a claim too: FEATURE REVIEW 25 recommended marking a paused property retired and said «عقاراتي» would read the mark, and nothing reads it; the fix copied the sentence into its header (rev11, FEATURE REVIEW 26, REVIEW-PR)

FEATURE REVIEW 25 found that a property paused in an ended run kept its pause when a lapsed licence blocked the approval's switch-on. Option a, which the fix took, was to mark it as the licence sweep marks a retired one, so that the next approval would switch it on by 0350's path, and it added that «عقاراتي» would then read it as retired for its licence. The fix works, walked in both arms. But nothing in core, the API, the site or the app reads `licence_retired_at`; 0080 calls the columns absent from every model. 0362's header now carries the sentence, and the catalogue's own comment on the columns still names two writers where there are three.

A remedy states consequences, and the implementer copies them as settled. Before sending one, check each "X then reads it" by finding the reader, and name the comments and catalogue text that list the writers the remedy adds to.

## 2026-11-06 — A counter shown is only as live as its writers: VIEW-COUNTS put the listing's and the advert's view count on the owner's screens and the listing's page, and no client on the new backend records either view (rev11, FEATURE REVIEW 27, VIEW-COUNTS)

VIEW-COUNTS reads `content_view_counts` onto /me/listings, /me/ads and the public listing, and every read is right: walked in a browser, the seeded 5 and 3 appear where they should and nowhere else. But the counter moves only when a client posts a view, and on the new backend the site's view engine posts properties and projects alone, and the app's API build posts projects alone. A listing or an advert opened on either reads 0 for ever, which the > 0 rule then hides, so the feature is invisible for two of its four kinds without a single wrong read.

Before surfacing a stored count on a new screen, list its writers per client and per build, and walk one real open on each client to see the number move. A read test that seeds the counter directly proves the read, not that the count is live.

## 2026-11-06 — Rows made children of a container widen every per-row door: PORTFOLIO-GALLERY made N one-picture projects one project of N pictures, and removing, hiding and reporting one picture became removing, hiding and reporting ten (main2's own review, reviewer agent's code half, PORTFOLIO-GALLERY)

When rows become children of a container (N project rows → one project of N photos), every per-row operation the old shape gave for free becomes a per-container one: remove, hide, report, reorder. Before shipping, list each door that took one old row and ask what it now does to one child. Here B5, the moderator's hide and the report all widened from one picture to ten, and none of them could narrow back. The migration was correct, and the capability loss was invisible in the diff because those doors did not change.

## 2026-11-06 — A container's liveness check says yes for a part that is gone: GALLERY-EDIT let one picture leave a live project, and an ideabook's copy of it stayed "published" over a deleted file (main2's own review, reviewer agent's code half, GALLERY-EDIT)

When the parts of a container become editable one by one, every "is it still there" check made on the whole container keeps saying yes for a part that is gone. `still_published` joins on the project's id; once one picture can leave a live project, an ideabook's copy of it is "published" and a 404. Before you make the parts editable, list every copy taken of a part (an address saved somewhere, a report's target, a cached cover) and say what its liveness check joins on. Do the same for every reader of the parts that did not lock the container (B5's `rest`): it was safe only while nothing changed them.

## 2026-11-10 — A test that reads the other stack's source makes the two pushes one: the calculator's app commit and the site's pin could not land in either order (general's pre-push hook, the build-cost calculator's removal)

A site test that reads the app's Dart (headerCta.test.ts reading home_page.dart) ties the two stacks together. The app's commit removed `openCostEstimator`; the site's commit rewrote the pin that asserted it. The agreed order was the app first, then the site, and the app's push was refused by its own hook, because the pin already on origin still asserted the removed line. The reverse was also true: the new pin is red on any tree without the app's change. The trial tree hid this. Stacking both and running the whole suite proved the pair, not either push alone. Before agreeing a push order, grep the other stack's tests for the lines your change removes. If a pin reads them, ship the two commits as one push, gated as one tree. To prove an order instead, gate each prefix on its own, or loosen the pin so it holds on both the old shape and the new.

## 2026-11-11 — A «once» has the grain of its dedupe key: 0400 said the reporter is told once, the key is the notice's destination since the report was filed, so six reports of one contractor gave three notices (mokawlon-25, app lane, NOTIFY-ALL D)

A sentence that says a person is told «once» (a header bullet, a helper's comment, a COMMENT ON FUNCTION) promises a count, and the count is whatever the dedupe keys on. 0400 keyed on title, target and place since the report was filed, so the unit was the tap, not the report and not the person: a reporter who filed two messages, two comments and two photos of one contractor before the first restore got three notices, one for each page a tap opens. Every sentence said «once», and the one test it had (one report, one restore) could not tell once-per-report from once-per-tap, because the causes equalled the keys.

When a sentence promises «once», name the key it is once per, and pin it with a case that has MORE causes than keys and more than one key, asserting the exact count (six filed, three told). One cause and one key proves the promise only at the point where every reading agrees. The finding had no artefact, so its verification was a reading, and said so.

## 2026-11-12 — A limit is a number AND a unit: the rating card's 400 was counted three ways, and every test typed one repeated letter, where the three agree (gen4's and mokawlon-25's reviewers, the property rating card)

A review's words are bounded at 400 on the server, where the schema counts CODE POINTS. The text field's own `maxLength` counted what a reader sees as one letter (a letter with its fatha is one), and three checks beside it counted UTF-16 units (`String.length`, where an emoji is two). Three units for one number: 300 letters typed with a fatha (600 code points) passed the field and were refused by the route with a 400 after the sheet had closed, the words lost; 250 emoji (250 code points, 500 units), which the server takes, were refused by a client check. The same flaw sat in three older forms for weeks because every test typed 'ا' * 450, a string on which all three units agree.

Write the unit next to every bound (in the constant's comment), count in the SERVER's unit at every door (the field's stop, the send check, the last line before the wire), and test each boundary with text on which the units DISAGREE (marks, skin tones, flags, 2-unit emoji), never with one repeated letter. A mutant that swaps the count for `.length` is the proof the test can see it.

## 2026-11-12 — A dialog that answers later must carry the id of what it was opened for, not ask the screen what is current: the rating went to the newer deal

The rating sheet handed back stars and words and the caller rated "the deal the strip shows now". The sheet is modal and the screen behind it keeps reading, so when the publisher confirmed another ad with the same person while the sheet was open, the rating went to the NEWER deal; with the flag off it went nowhere, in silence, and the sheet had already closed. RAN by the reviewer.

The id of the thing a dialog asks about is taken when the dialog opens and travels with the answer. The receiver compares it with the current one and, on a difference, sends nothing, SAYS so, and reads again; it never substitutes the current one. The test opens the dialog, moves the screen under it, then answers.

## 2026-11-12 — An assertion on "the last call" is true before the code under test runs: the re-read survived deletion because a read was already last

A cubit test asserted that the log's LAST entry was a read, to prove the strip is read again after a refused rating. The test had called `load()` a line earlier, so the last entry was a read whether or not the code re-read, and the mutant that deleted the re-read survived 52 kills around it. Assert a COUNT taken before and after (reads + 1), not a position in a log the setup already wrote to. A survivor on a guard that looks covered is how a mutation round finds this; it is the same family as "show the mechanism ran".

## 2026-11-12 — A pin on names does not pin text: a label, an option or a scope list edited in the Dart catalogue and not regenerated passed every suite, because the comparison read keys and the seed is generated from the mirror it should have caught (mokawlon-25, the project-type batches, mutation rounds)

The site's drift test for the project catalogue compared the generated mirror (`webapp/src/lib/generated/projectSchema.ts`) with the Dart on type keys, field keys, the enums, the entry ceiling, each type's trades and the section titles, and its header, like the generator's, said that a catalogue edited without re-running the generator fails the build. A mutation round on the three service types edited one question label of the mirror by hand: the site's tests stayed green, and only the database suite's "regenerating changes nothing" caught it. A second round edited a label, an option, a type's label and a scope list in the Dart ALONE: the site's tests (34), the whole of `backend/db/test/0010_reference.test.mjs` (35) and the app's tests were all green, because the seed is generated FROM the mirror, so a stale mirror gives a stale seed that matches itself. The server drops, without an error, a choice answer that is not among the options it was seeded with, so the failure is a form that posts and loses answers quietly.

The generator now takes `--check` (compare, write nothing, exit 1 when the committed mirror is not what it would write) and the drift test runs it. The same four Dart-only edits and the hand edit are red with it and green without it, controls first and last green (`project.test.ts`, "the mirror is exactly what the generator emits").

When a generated file is guarded by a comparison, write down the attributes the comparison reads, then mutate one it does not read (a label, an option, an order, a scope list) in the SOURCE and run every suite that could own it, before believing the claim in the file's header. Where the artefact is deterministic, compare the whole output with the generator itself instead of field by field. The property and listing generators (`generate_property_schema.mjs`, `generate_listing_schema.mjs`) carry the same kind of header and were not checked in this round.

## 2026-11-12 — A moved type moves every assertion that names it, and only the ones that read that writer: the «nobody was told» checks went blind and a neighbour's went red (general, M2/M3, the moderation notices)

Thirteen writers changed the TYPE of what they write and nothing else, and 39 tests went red. That was the easy half. The assertions that did not go red were the ones to read: `told(id, 'requestUpdate').length === 0` («a refused decision tells nobody», «the loader tells nobody») stays true when nothing writes that type any more, so it passes for the wrong reason. And a replace of the old name over the file also flipped the customer's own close-and-reopen test, which writes the same type from another door (`request_set_open`) and was right as it was; one of its four lines asserted «nobody» and would have stayed green with the wrong type.

Decide each assertion by the DOOR it reads, not by the string: a type is shared by writers. Move the «nobody» checks to the new type (now they prove something), leave the other doors' alone, run the touched files again, then read every line that stayed green. The same round retired a pin that compared the INSTALLED body with the previous migration's text plus one block (0400's): it is true only until the next restatement. Pin a migration against its own file and the file before it, and compare the installed body with the LAST file that defines the function, so the next migration edits its own test and nobody else's.
## 2026-11-12 — A band put above pages that each pad for the status bar insets them twice: take the inset once, and keep the widgets in the same places (the deal banner, phone lane)

The home shell has no SafeArea of its own on purpose (the feed's tinted header has to reach the status bar), so every tab carries its own. A banner added above the tabs took the status bar's room itself, and each tab below added it again: a white gap the height of the status bar between the banner and the page. The call that fixes it is `MediaQuery.removePadding(removeTop: bannerShown)` around the tabs; the SHAPE around the call matters as much. The banner slot and the tabs sit in a `Column` that is the same list whether or not the banner is drawn (the slot answers `SizedBox.shrink`), because `if (shown) Banner()` in that list moves every element after it and each tab is rebuilt from nothing: its scroll position and its loaded feed are gone.

Before putting anything above a set of pages, read who owns the top inset in each of them, take it once, and test both halves with a probe page that counts taps and writes the inset it was given, flipping the banner on and off under it: the inset is 24 without the banner and 0 with it, and the count survives.

## 2026-11-12 — A loop over every emulator inherits the slowest one: a console that stopped answering stopped an unrelated session's checks for fourteen minutes (phone lane, mokawlon-25's install)

The owner's other project runs a launchd job (`com.grably.emulator-milan-lock`, `~/.grably-emulator-milan/milan-lock.sh`) that pins every running emulator to Milan every 15 s with `adb -s <serial> emu geo fix`, and this repo's phone control scripts ask every emulator for its AVD name through `adb emu avd name`. One emulator's console stopped answering (the host was swapping 13 of 14 GB; its qemu sat at 100% with the guest alive): every console call to it waited for ever, the launchd job's loop sat on it, and another session's install stopped at its POST check.

A console call gets its own timeout (`perl -e 'alarm 15; exec @ARGV' adb -s … emu …`; macOS has no `timeout`), a script that loops over devices goes on after a timeout and names the one it skipped, and a wedged emulator is skipped by name, not restarted: the one that hung held a signed-in session. Someone else's launchd job is named to the owner, never unloaded.

## 2026-11-12 — "Wait until the other push has ended" waits on the pid, not on a grep of `ps`: the wait ended while the hook was eleven minutes in (phone lane)

A background wait written as `until ! ps -ax -o command | grep -E '^git push|pre-push' | grep -v grep …; do sleep 10; done` printed "ended" at the first check, with the other session's push still running its hook, and the step queued behind it ran against a push that had not finished. Take the pid from a foreground `ps -ax -o pid,etime,command` and wait on that: `while kill -0 <pid> 2>/dev/null; do sleep 10; done`; then read the push's own log for its exit line and `git fetch` before believing that origin moved.

## 2026-11-12 — Serialise with FOR NO KEY UPDATE, not FOR UPDATE: a foreign-key check is a lock too, and every notice takes one on the account (general, L1, N1 of the S-B audit as a class)

A deletion took `accounts` FOR UPDATE and then touched the owner's rows; a door that held one of those rows and then wrote a notice for the owner needed the account's row FOR KEY SHARE (that is how a foreign key is checked), which FOR UPDATE refuses: 40P01, three runs of three, and nothing in the API retries it. 0406 repaired two doors by having them take the account first. That is a rule for fifty doors and for every door written later, and it does nothing for two deletions that notice each other (A leaves and tells B, who is leaving and tells A) or for the worker's sweep. The cycle needed a FOR UPDATE on a row that every notice points at, and nine functions took one. When a deadlock is found in a door, ask which LOCK made the cycle possible before repairing the door: one rule on the lock replaced a rule for every door.

`FOR NO KEY UPDATE` still conflicts with itself, with SHARE and with UPDATE, so callers on one account queue exactly as before, and it does not conflict with the key-share a foreign key takes. Hold it with races that PROVE their overlap (the deletion is seen waiting while it holds the row; a probe that asks for KEY SHARE without waiting is refused or is not), with a control built from the OLD text that deadlocks in the same race, and with a scan of every function body so the next FOR UPDATE on that table fails where it is written. Two things the round showed: a test holder that stands for «somebody holds the account» must take the mode the function takes now, or it stops modelling it (a FOR UPDATE holder is also waited for by a function weakened to FOR SHARE, so the test stays green); and the pins that quote a body's text (four of them here, in three files) are the cost of the change, found by running the suite, and each moves with a counted substitution on the ORIGINAL text, never by loosening the pin.

## 2026-11-12 — A comment about what another layer provides rots: the chat room said it was «never handed an image URL» while the API's thread had named the other party's picture since the first chat route, and the app's mapper threw it away at the door (phone lane, the chat avatars)

The room's header carried the comment «An initial, not a photo: this screen is handed a name and two phone numbers, never an image URL, so a RemoteAvatar here would render the same generic placeholder for every conversation». The API's thread (J1 and J3) names the other party's picture beside their name (`otherImageUrl`: the response schema in `backend/api/src/chat-routes.ts`, the query in `backend/core/src/chat.ts`), and `ChatStore._thread` read the name and dropped the picture. Asked for «the avatar image beside each message», the first reading was a server change (a field, perhaps a migration); reading the route's response schema showed it was one line in the mapper.

The mapper now keeps the picture (`ChatThreadModel.participantImages`, asked as `otherImageUrl(me)`), and the room draws it from the thread read it already makes, so the feature costs no request. A store test feeds a thread row with an address (spaces around it) and one with none and asks both J1 and J3; a model test pins that the OTHER party's picture is the one asked for, never the caller's own.

A second trap in the same change: the room read the thread only when a `UsersCubit` was above it, by accident of where `BlocProvider.of` threw. Reading it unconditionally moved fourteen tests that count what a room reads (`['J1 first']` became `['J1 first', 'J3 …']`); the guard is now written down (`if (users == null) return;`) and a mutant that reads anyway is killed.

Before asking another layer for a field, read its RESPONSE SCHEMA and the query behind it, not the comment on the screen: a comment about what another layer provides is a claim nobody re-checks when that layer changes. Grep the wire name in the app; no hit in the mapper means the data is discarded at the door, and the cheapest feature is to stop discarding it. And when a behaviour was an accident of an exception's order, name it with a guard before moving the code that carried it.

## 2026-11-12 — A link you can build is not a link the destination accepts: the centre's certificate page sends a visitor without its one-time token to an inquiry form, and only the badge page mints the token (phone lane, «متجر موثّق» opens the verification page itself)

The owner asked that a tap on the green «متجر موثّق» band go to the verification page directly, «not another page to press on». The band opened the centre's seal page, a small badge that opens a card, whose «عرض التحقق» is the page that checks the store. The certificate's address looks constant (`/certificate-details/0000334048`), so the first plan was to open it. Asked as a stranger would ask (no cookies, no earlier page), that address sends the visitor on to the centre's inquiry form: the link in the card carries a one-time token (`vt`, good for about eight hours) that only the seal page mints on each look, and the page without it is not the answer.

So the app reads the seal page when somebody taps (never at launch), takes the card's link out of it and opens that one. The link is opened only if it is exactly the centre's: https, the centre's host, no other port, no credentials, this store's certificate path and a non-empty token (`sbcCertificateUriIn`), so a page that is not the centre's cannot send anybody anywhere. Every failure (no network, no answer in five seconds, a status other than 200, no such link) opens the seal page, as the app always did, so a tap is never a dead end; a second tap while the first is on its way opens nothing more, and the guard is let go on every exit (a mutant that never lets it go is killed).

Before wiring a «direct link» to a page you do not own, ask for the target the way a stranger would and look at where it sends you: an address that can be built by hand is not necessarily one the destination serves, and the token it wants may be minted only by the page you meant to skip. When the answer has to be taken out of another page, take it through a list of everything that makes it the right one (scheme, host, port, credentials, path, token) and not the first `href` that looks like it, test it against the real page's markup cut down (the fixture here is the card as the centre served it, with the token made up), and keep the longer route as the fallback.

## 2026-11-12 — A payload's keys are its reader's set: the FCM sender was written from what it meant to send, and dropped the one key the app reads to mute a banner and refresh the deal strip (general, P1)

The Firebase sender put the inbox document's `type` in every push's data. The FCM v1 sender that replaced it (fcm-sender.ts) was written from the other end: a title, a body, a target, and a comment saying «nothing is sent that the app does not read». The app read `data['type']` all along (push_service.dart, `_handleForeground`: the mute switch and, since the deal banner, the strip's refresh), so on the new server every push read as `system` — a muted type's banner still dropped in while the app was open, and a deal push never refreshed the strip. Nothing failed: the sender's tests pinned the keys the sender meant to send, and the app's tests built their own pushes with a `type` the server never sent. It was found by reading the receiver while the owner was asking why notifications do not work.

When a payload crosses a seam, its key set is the READER's: list what the receiver reads (grep the client for `data['` and `data["`) before writing the sender, and pin each key in the sender's test with the line of the receiver that reads it named beside it. A comment on the sender about what the other side reads is a claim about another stack that nobody re-checks when either side changes.

## 2026-11-12 — Read the recipient's name on the screen in the same check as the send: a crop that hides the header hides who the message goes to (mokawlon-25)

Asked by the phone lane for two test chat messages from an emulator to one account, the second went into another account's room. Between the two sends a BACK key was pressed, and before the second the screen was judged from a crop of the input bar alone (cropped so a personal photo stayed out of the screenshot), and an input bar looks the same in every room. How the room changed was not established; the server's message row showed where the message went.

Before any action that reaches another person (a message, a rating, a report), read the recipient's NAME on the screen in the same check as the send: crop the header's name, not the input. After any navigation key, treat the screen as changed until a screenshot of the header says otherwise.

## 2026-11-12 — A «nothing to draw into → return» guard hid a banner that could never draw: the push banner looked for an Overlay ABOVE the navigator's own context, and the navigator's overlay is BELOW it (phone lane, the first real push)

The in-app banner for a push heard while the app is open was handed `PushService.navigatorKey.currentContext` — the context of the Navigator itself — and looked up `Overlay.maybeOf(context, rootOverlay: true)`. That lookup walks the context's ANCESTORS; the navigator's Overlay is its DESCENDANT, and `MaterialApp.builder` wraps the navigator in `SealFrame` only, so the answer was always null and the guard «no overlay (a route in transition) → drop the banner quietly» dropped every banner. No real push had ever reached a phone (the shared server's worker ran `PUSH_SENDER: log`), and no test built the app's own wiring: the tests that send a push checked the inbox and the deal strip, never the banner. The first real push (12 Nov, 13:30) reached the owner's Pixel — its log has our process receiving it two seconds after the send — and drew nothing.

The banner now draws into the navigator's own overlay (`navigatorKey.currentState?.overlay`, passed as `PushBanner.show(overlay:)`), and `test/push_banner_foreground_test.dart` builds `MaterialApp(navigatorKey: PushService.instance.navigatorKey)` as `main.dart` does and sends the push through the door `onMessage` uses: red before the fix (no banner found), green after.

A guard that returns quietly when its precondition is missing is a place where a feature can be dead for its whole life without a sound. Test such a feature on the wiring the app really has, not on a context the test happens to hand it; and when a lookup starts from a GlobalKey's context, remember that it searches above that widget, never inside it.

## 2026-11-12 — A path that never wrote the row never met the table's checks: removing an early return before an INSERT can make the whole action fail (general, M-SELF)

The owner asked that a moderator deciding on their own listing be told too. The four decision doors returned before the notice for one's own item, and the obvious change was to delete that return. It would have broken the decision itself: `notifications_check` refuses a notice whose actor is its receiver (actor_id IS NULL OR actor_id <> account_id), every door named the moderator as the actor, and the own-item path had never reached the INSERT, so the check had never been met there. The approval would have failed with a check violation, inside the same transaction as the decision. The change carries `nullif(me, <the receiver>)` as the actor, and a mutant that restores `me` fails every own-item case.

Before opening a path to a write it never reached, read the constraints and triggers on the table it now writes (`pg_constraint`, `pg_trigger`) with the values that path carries: an early return also hid the rows it never wrote from the rules they would have had to pass.

## 2026-11-12 — A join added to a keyset page can turn the index's order into a sort: decorate the page per row, in the SELECT list (taker, «عقاراتي» names who took a property)

«عقاراتي» (core's `myProperties`) reads fifty rows in the owner index's order and the next page by cursor. To name who took a closed property and show the rating it earned, the first version added two `LEFT JOIN LATERAL` blocks under `FROM properties p`. Every test of the feature passed; `0321`'s plan test, which EXPLAINs the owner's page with sorts priced out, went red: the page had become a `Sort` over the joined rows instead of a read of `properties_owner` stopped at 51. The planner may move a LIMIT above a join it cannot prove harmless, and the order the index gave is then rebuilt by sorting.

The same values written as per-row subqueries in the SELECT list (`CASE WHEN p.deal_status = 'closed' THEN (SELECT json_build_object(…) … LIMIT 1) END AS taker`) run as SubPlans for the page's rows only, after the LIMIT, and the plan is the index scan again — the shape the query already used for its cover photo, its photo count and its views. Before decorating a paged list with data from another table, use the shape its neighbours use, and run the list's plan test (`0321`, `admin-lists`), not only the feature's: a correct page that is sorted is a cost that grows with the owner's history and no behavioural test sees it.

A second finding of the same batch, from its mutation round: a clause that row security already enforces survives every test written as an ordinary user (`r.deleted_at IS NULL` beside `property_reviews_read`). It is not dead — the policy's moderator arm reads taken-down rows, so an owner who is also an elevated moderator would have seen one. Kill such a mutant through the arm of the policy that does not enforce it, with a control that shows the policy really lets that caller read the row.

## 2026-11-12 — A failed check inside `runZonedGuarded` does not fail the test: it hangs it (phone, board hide)

Three shell tests draw `HomePage` inside `runZonedGuarded`, because the shell binds push on open and Firebase's refusal (core/no-app) escapes from a future nobody awaits. Only one of them (`home_deal_banner_test.dart`) held a failed `expect` and threw it again outside the zone. The other two let it reach the zone: the zone's handler takes the error, the body's future never completes outside that zone, and `await runZonedGuarded(...)` never returns. A broken screen then hangs the run until the framework's timeout, with no failure line. The new board test was copied from the tab-label test, the copy without the fix, and its first red case hung `flutter test` for five minutes with nothing printed. Measured on the tab-label test with one check broken on purpose: the old harness was still running after five minutes even under `--timeout 20s`; the fixed one failed in about a second with the check's own message (`Expected: exactly 2 matching candidates`). Both now wrap the checks in `try`/`catch`, put the tree away, and rethrow after the zone (`Error.throwWithStackTrace`).

When a test body runs inside an error zone, a failure in it is not a failure until something carries it out of the zone. Make the harness carry it, and see one check fail on purpose before trusting a green: a harness that cannot fail cannot pass either. When you copy a harness, copy the one that has already been seen to fail.

## 2026-11-12 — A soft delete ends nothing it does not name, and a race test that defends an order must say which lock the waiter queued on (general, NOTIFY-ALL E)

Deleting an account marks it and keeps every row (owner, 17 Sep), so nothing cascades: every row with a LIVE state that names the account stays live until something ends it by name. 0210 closed the leaver's open projects and nothing else; 0398 added notices and wrote down that it left the leaver's own quotes alone. From 17 September to 0428 those quotes stayed `pending`: the customer's list kept drawing them as live offers, and `application_decide` hired one, because it asks whether the PROJECT can hire and never whether the CONTRACTOR is still there. 0428 withdraws them at the deletion. One step over, a deleted contractor's REJECTED quote can be put back to pending and hired, but only at the definer door (`application_decide`): the API's decision route takes approved or rejected and nothing else, and a deleted account's token is refused before any door (`app_session_assert`). The guard is owed by the batch that puts un-hiring on the wire (corrected with W2, 0430: 0428's header still calls the hole open).

When an account is soft-deleted, list the tables that reference `accounts` with a live status (quotes, hires, deals, proposals, visits) and say for each what ends it, or which guard refuses it at every door that commits the gone party. «The account is marked deleted» ends nothing by itself.

The race test for it needed one assertion more than it first had. 0428's statement stands before 0398's hire notice so that a hire made while the deletion waits is read by that notice; the mutant that moves the statement after the notice is killed because the customer is then told by nobody. But that kill holds only while the deletion waits AT THE QUOTE, inside its own statements. If it ever waited one step earlier, at the account row (a door that started holding the contractor's account would do it), both orders would run after the hire committed, read the same hire, and pass the same assertions. So the test also asserts where the waiter is queued: a waiter holds the row's tuple lock while it waits on the holder's transaction, and `pg_locks` (locktype 'tuple', granted, `relation::regclass`) names the table. If the wait moves, that assertion fails first and says why, instead of the order test quietly passing for every order.

When a race test defends an ORDER of statements, assert the lock the waiter is queued on as well as the outcome: a wait one step earlier passes the outcome assertions for every order.

## 2026-11-12 — `findsNothing` on a lazily built list is true below the build line, whether the widget is there or not (mokawlon-25, S-C2 profile tabs)

The public profile's lists are slivers built as they scroll in (`SliverList.builder`, then a `SliverToBoxAdapter` holding «عرض المزيد»). The test of "no «عرض المزيد» after the last page" scrolled until the last card's title was visible and then asserted `findsNothing` on the button. The mutation round made the button always shown, and the test stayed green: the cards are tall, the test surface is short, and the button's sliver lay past the viewport and its cache extent, so it was never built and `find.text` saw nothing either way.

An absence check is only as wide as what the framework has built. Before asserting that something is NOT on a scrolling page, bring the place where it would be on screen (fling to the end, or `scrollUntilVisible` on a neighbour that sits right beside it) and assert the neighbour is found, then the absence. And show the check fail once with the thing put back, which is what caught this one.

## 2026-11-12 — A read-back compares in the reader's spelling, and the catalog leaves defaults out (general, W2)

The mutation harness for 0430 re-creates `accounts_related` from its `pg_get_functiondef` text with one change, reads the definition back, and requires it to equal the mutant, so a mutant that did not install can never be counted as «survived». For the mutant that turns `STABLE` into `VOLATILE` the check failed every time and stopped the round. The function had been installed exactly as meant: `pg_get_functiondef` prints only what differs from the defaults, and `VOLATILE` is a default (so are `CALLED ON NULL INPUT`, `SECURITY INVOKER`, `PARALLEL UNSAFE` and `COST 100`), so the word never comes back. The check compared against a spelling the catalog does not produce. For a mutant of an attribute the harness now reads the attribute (`pg_proc.provolatile = 'v'`); a mutant of the body keeps the text comparison.

When a check reads back what it wrote, compare in the form the reader returns: a catalog normalises, and an attribute set to its default disappears from the text.

## 2026-11-12 — An event row is a promise, not a delivery: «the owner was told» is asserted in the owner's inbox (general, F)

Three definers wrote an event meant for the owner: a suspension or its end by a moderator with a live link to the person (`account.moderated` with `conflicts`, 0165, restated by 0414), a complaint decided by a linked moderator because nobody else could (`complaint.decided_in_conflict`, since 0130), and a complaint no unlinked moderator may decide (`complaint.no_decider`, 0165). Their tests asserted the write: 0130's reads `count(*) FROM outbox WHERE event_type = 'complaint.decided_in_conflict'` and fails with «the owner was not told». Nothing read any of the three. The worker claims events by kind and named none of them (0228 wrote it down: «three moderator alerts with no handler yet»), and the sweep that raises the third was never scheduled. From September to 0431 the suite said the owner was told, and the owner was told nothing. Each test was true of the sentence it checked; the sentence it printed was about somebody else.

When a test says a person is told, assert in that person's inbox (or the push queued for their device), after the consumer has run, as the login that runs it. An outbox row is a promise to a reader, and while no reader exists the promise is the whole feature.

## 2026-11-12 — A walk that fills every parameter with ids tests the schema, not the handler: count the routes it READ (mokawlon-25, the contact-number sweep)

`no-contact-numbers-published.db.test.ts` walks every GET route the server registers and puts each id and slug of its fixture in every path parameter. Its header said a route is "swept the day it is registered". Measured: eleven of 83 routes answered 400 at every address. The five routes of the public profile were among them (`/profiles/:door/:key…`, whose `:door` is an enum), and so were the photo and document routes (`:ordinal` is an integer) and `/me/saved/:kind`. The schema refused the id before any handler ran, so a number leaking through those routes would have passed. The mutation round showed it. The login number put into the profile's name, the contractor's contact number put into its city, and a profile key that no address could match: the old walk stayed green on all three, and the new one fails on each.

The same walk had a second hole of the same shape: the fixture read its contractor's slug back as NULL (an account has none until one is given), and `encodeURIComponent(null)` is the word "null". So "every slug in every parameter" had never included a slug.

A walk is evidence only for the routes whose handler it reached. Fill each parameter from what the route's schema declares (every value of an enum, a valid integer), then assert it: the set of routes that answered nothing but a schema refusal is a named list, each entry with why no stranger reads a person through it, and a new one fails the test. A door that misses with an empty 404 proves nothing either, so a route the walk exists for gets a control that it answered 200. And a fixture value that is read back gets asserted non-empty where it is read.

One more trap, in the round's own script: `open(path, 'w').write(open(path).read().replace(…))` truncates the file BEFORE reading it, so the "mutant" ran an empty test file (one passing "test", 70 ms), and the check "the line is gone" passed because everything was gone. Check that a mutant is applied by what the file still holds as well as by what it lost, and read the run's test count.

## 2026-11-12 — A read again must not treat "nothing back" as "gone" when it cannot tell the two apart (phone, refresh batch B)

«المفضلة» reads each saved advert by its address, and the reader turns BOTH a 404 and a failed request into `null`, on purpose: a suspension answers the same 404 as a deletion. On the opening read that is fine: what answers nothing is left out, and its heart is kept. Reusing that read unchanged when the page is shown again would have made a weak signal on the way back empty a list the person was just looking at, every row turning into "nothing back" together.

When a read whose `null` means "gone OR failed" runs again over something already drawn, keep the drawn copy for a `null` and let only a fresh answer replace it. Leave the dropping to the next opening read. The same goes for a whole-list read that throws: a quiet read keeps the list and says nothing. A related trap on the same pages: a `TabBarView` leaves `TickerMode` ON for every tab it keeps alive, so a signal built on it fires for the tabs out of view too. Check the tab's own index before reading.

## 2026-11-12 — The pre-push hook tests the folder it runs from, not the sha it pushes (taker, an aborted push of 9b8d8210)

taker wrote a draft migration (0433, untracked) into `wt/taker` while `git push` of 9b8d8210 was running its hook from that folder. The hook's database container (`mk-pg-prepush`, 55499) was then read: its `pgmigrations` listed 0433. So that run's db, api and etl results described a tree that was not the one being pushed, though every gate would have printed green. The push was killed, and pushed again from a clean folder.

The hook does not check out the pushed sha in isolation: it builds its database, and runs every suite, from the working directory of the push. Anything written there while it runs, untracked or modified, joins what it tests. A green obtained that way is evidence about another tree.

While a push runs from a worktree, touch nothing in it: do the next batch in a separate worktree (`git worktree add --detach .git/mokawlon-2a/wt/<name> origin/backend-migration`). Before every push, `git status --short` is empty and the migrations directory matches git. If a file did leak in, kill the push's process group and push again; never keep that run's result.

## 2026-11-12 — A «tells nobody» test written in ETL mode stays green when the notice is added: read the new notice through a write that is not (general, G1)

The deal tests wrote each cause of a void in ETL mode, to step past the guards, and asserted «a void writes no notice». 0434 made the void tell the person named, and, like every notice writer, only outside ETL mode (`NOT app_is_etl()`). The six void tests written as the owner role outside ETL mode went red, as they should. The four written in ETL mode stayed green: 0396's two account marks, 0413's five causes in one loop, and the API's hidden-publisher case. They were now true for another reason, the ETL skip, while their titles still said the void tells nobody. Nothing in the run showed the difference: the same assertion, the same green.

When you add a notice to a path, grep its tests for «nobody» and «no notice», then look at HOW each one writes. A write in ETL mode is where notices are skipped by design, so it cannot show the notice is there or that it is missing. Retitle those to say ETL mode, and read the new notice in an inbox after a write that is not in ETL mode, as the role that makes it in production.

## 2026-11-12 — A deletion that ends rows by name ends the rows it can see: a door whose check takes no lock the deletion's conflicts with commits its row behind it (general, G2)

0435 made `account_delete` void every open deal proposal that names the leaver. Its own test then made the window the header names. With the deletion done but not committed, the publisher's propose door read the person named as live (the deletion was not committed), inserted the proposal and committed without waiting: its foreign-key check takes the account's row FOR KEY SHARE, and since 0412 every account path takes FOR NO KEY UPDATE, which KEY SHARE never waits for. The deletion's UPDATE had already read the table. When it committed, the new proposal named an account that had gone, and it stayed open.

0412's choice is right (a notice to an account being worked on must not wait for that work), and this is its other face: a lock that lets foreign-key checks through lets a racing insert through too. «End every live row by name» (0428) ends the rows that exist when the statement reads them. A door that creates such a row, guarded only by a read of «is the other party live», can still add one, and reading again after the insert does not help: the deletion is not committed yet, so every read inside the door still says live.

When a sweep must leave no live row behind, list the doors that create one and ask of each: does it take, before its check, a lock that the sweep's lock conflicts with? If not, either the door takes one (FOR SHARE on the named account, then the check), or the window is written down, with a test that makes it and a way out for the person it strands. 0435 did the second (the publisher can still withdraw such a proposal); closing it means changing the two propose doors, which is a batch of its own.

## 2026-11-12 — A wait loop that searches the process list finds itself (phone, two waits that never ended)

To wait for another session's push, phone ran `until ! ps -ax -o command | grep -qE 'push origin 14b5e4a2|hooks/pre-push'; do sleep 15; done` in the background. It never ended: the shell running the loop (`zsh -c '…'`) holds the pattern in its own command line, so `ps` always found a match, long after the push was done. Two such loops sat silent for over twenty minutes. The one-shot form of the same check had worked all day: there the only process carrying the pattern is the `grep` itself, which `grep -v grep` removes. The loop's own shell is not a `grep`.

A check that searches for a pattern must not be able to match its own text. Wait on the process id the first look found (`while kill -0 <pid>; do sleep 15; done`), or write the pattern so it cannot match itself (`'[p]ush origin|hooks/pre-pus[h]'`: the regex matches `push origin`, the command line holds `[p]ush origin`).

## 2026-11-12 — A ranked fallback is tested only where each rank disagrees with the next one (taker, chat per listing, 0436)

The thread a deal is shown in is one ORDER BY with three ranks: the pair's thread about that advert; else their oldest general or project thread; else their oldest thread (core's `dealThreadSql`). Its tests were green, and a mutation round still kept two mutants alive: rank 2 narrowed to the general thread alone, and rank 3 turned newest-first. Every fixture had at most one thread that rank 2 could pick, and at most one thread left for rank 3, so the order inside a rank, and the line between two ranks, were never tested. The two new tests build the case where the ranks disagree: a project thread that is NEWER than another ad's thread (rank 2 must win over rank 3's "oldest"), and two threads for rank 3 (the oldest must win).

For each rank of a fallback, and for each tiebreak inside one, write the fixture where the wrong choice is available and differs from the right one. A fixture with one candidate cannot tell an order from its reverse.

The same round's app half had the same shape one layer up: a field the page's read parsed (the poster's picture) was then dropped by the page's own merge, which copied eleven named fields into the card's row. The parser test was green. Test at the widget that draws the field, from the read the page makes.

## 2026-11-12 — An absence assertion is only as good as the filter it reads through: control the filter before you trust a «nobody was told» (general, G3)

0437's test read each inbox through one helper: the notices whose title is one of the two G3 titles, `title = ANY($2)`, the titles taken from the expected rows. One expected row was a function (`AGAIN(req)`, because its target is the project), so `AGAIN.title` was `undefined`, the array held one title and a NULL, and the helper could never return a «came back» notice. The positive tests went red and showed it. But every assertion of the form «a restore that put nothing back told nobody», «a project out of view is not told it came back», «a refused restore told nobody» was green through the same helper, and each would have stayed green with the notice written: they read through a filter that could not see it.

The shape is wider than a typo. A «nobody» assertion is a claim about a set, and it is only as strong as the query that draws the set. When the query's inputs come from the expectations (a title, a type, a target read off an expected object), a wrong input turns every absence check that uses it into a pass, and nothing else in the run disagrees unless a positive check reads through the same filter.

Two habits. Assert the filter's inputs before using them (here: each title is a non-empty string, a CONTROL at load). And let every absence check have a twin that reads through the same helper and must see something: the same file's positive arm, or a deliberate write the helper has to find. A «nobody» that has never been seen to be «somebody» through the same filter has not been tested.

## 2026-11-12 — A parser's fallback is a member of every set you test it against: match the value as sent (mokawlon-25)

The shell's deal banner had to read again on a `system` push, the type that tells someone a proposal made to them was withdrawn or voided. The first version added `NotificationType.system` to the set that `pushChangesDealTasks` tests, and pushed the parsed type through it. But `notificationTypeFromWire` returns `system` for a push with no type and for a type this build does not know. So both joined the set without anyone choosing them, and every unknown push read the banner. An existing test caught it («any other push does not»: expected 0 reads, got 2). The new test, which walked `NotificationType.values`, could not: the fallback is not a value you iterate, it is what every stranger becomes.

When a parser maps «anything else» onto a real member, a membership test on its output answers for that member AND for every input it does not know. Before adding the fallback member to a set, test the raw value instead (here, the `type` string as sent), and put the inputs the parser folds into it (none, '', an unknown word, a near-miss like 'System') in the test's no-list.

## 2026-11-12 — A row a backfill or a seed writes must be a row the door would write: compare them on every column a reader draws (taker, chat labels, 0439)

0436 filed the threads already there under the advert their pair's contacts named. Its tests checked the filing: the kind and the id came out right. But the card draws a thread about an advert as «بخصوص العقار: <label>», and the door that opens such a thread always writes the advert's title as its label. The backfill moved threads into that category and left their labels as they were, and the demo seed writes its advert threads with no label at all. Neither wrote a row the door ever writes, and the first look at the shared server (phone, on e3f33549) found two cards saying «بخصوص عقار», about A property, naming none.

When a migration moves rows into a new category, or a seed writes rows of one, list what the door writes for that category and check that every other writer writes it too: the backfill, the seed, the loader. The test compares a backfilled or seeded row with a row the door wrote for the same advert, on every column a reader draws, not only on the columns the migration added. Where the rule can live at the one place every writer passes (here a BEFORE INSERT trigger), put it there, so a writer added later is held to it without anyone finding it first.

## 2026-11-12 — A copy that names its fields drops every field added after it: copy with copyWith, pin its list to the constructor's, and build the fixture without it (taker, the chat card's walk back)

The chat list patches a row in place as a room is left (its preview and the unread count). The patch rebuilt the row from eight of its twelve fields, written before 0436 gave the model `advertKind` and `advertId`. So a card about an ad drew as a general conversation after its room was left, until the list was read again (phone's look at d19b1a4f: the owner's own new chat). The read was right, the parser was right, and the card test fed the list by hand, so nothing went red.

Give the model a `copyWith` that takes every field, make every in-place patch use it, and pin its field list to the constructor's by reading the source in a test, so a field added later fails there instead of on a phone. The round on that test found the second trap: the fixture was built THROUGH `copyWith`, so a `copyWith` that dropped a field built the expectation the same way and three of six mutants lived. Build the fixture with the constructor, and assert that no field it compares is at its default.

## 2026-11-12 — A guard against a stale answer is untested until two reads are in flight at once (phone, the quiet reads of batch D)

Each page that reads itself again quietly counts the reads it starts and drops an answer whose number is no longer the latest, so a slow read cannot undo a newer one. In the verification queue's mutation round, the mutant that removed that check from the answer's path SURVIVED (12/13). Every test ran its reads one after another, and with one read in flight the check is never false. The same check's mutant on the next-page path fired only because one test happened to hold a next page across a quiet read.

A guard that asks «is this still the latest» is a claim about two reads in flight, so its test needs two: hold the older one (a Completer the fake waits on), let a newer one land, release the older, and assert the newer rows are still drawn. The fake must answer what was true WHEN IT WAS ASKED (capture the rows at call time). Otherwise the late answer carries the new rows, and the test passes with or without the guard. The map's round wrote this test first, and its guard's mutant fired (7/7).

## 2026-11-12 — A race window written down in one order is open in the other too: the pair of locks decides both orders (general, 0440)

0435 wrote down a window: a deal proposal made while the person named's deletion is still open reads them as live, is written, and outlives the deletion. 0440 closed it, and its work showed the window was twice as wide as written. A proposal still open when the deletion ran was not waited for either: the deletion's sweep could not see it, and it outlived the deletion the same way (a probe on 0396's and 0413's locks, both boards: the deletion did not wait, and the proposal stayed `proposed` naming an account that had left). Nobody had tested that order, because the window was written as an order of events, and the test was written for that order.

The shape: whether two transactions can interleave on a row they share is a property of the PAIR of locks they take on it (here the door's KEY SHARE and the deletion's FOR NO KEY UPDATE, which do not conflict), and a pair that does not conflict lets either one through first. So «A while B is open» is, until shown otherwise, also «B while A is open».

Two habits. When you write down or close a race, name the lock each side takes on the shared row and read the conflict table once: it decides both orders together. Then test both orders, each side first, with the overlap proven (the second party seen queued on that row). The same round showed a second thing: a stronger lock added BELOW a weaker one that the same transaction already holds on the row is an upgrade, not a lock in order. The waiter skips the row's queue (it is already a member of the row's multixact, so «queued on accounts» could not be seen), and it waits holding the locks it took in between. Strengthen the first lock instead: 0413's KEY SHARE became SHARE.

## 2026-11-12 — A handoff between two layers is read on one clock, with both layers marked: the frames show only their sum (taker, the splash's green frame)

The splash was measured frame by frame (the lockup's brightness), and the OS launch screen's removal was called invisible because Flutter's first frame is the same picture. MainActivity's comment said a late removal "only keeps the same still up longer". Nobody had logged the order. A frame of bare green stayed (phone, splash-8770). Marked in the log on both sides, with the screen recorder's own clock on every frame (`screenrecord --bugreport`), three cold starts on Small_Phone said otherwise. The route had gone on to the first page 1.2 to 1.9 s before the system handed its launch screen over, so the cross-fade and the seal's band played unseen under it. The removal cut to a finished page, and it showed 38 to 88 ms of green, because the icon lives on a surface of its own and went first. The same log showed the icon wait reading a wall-clock start against uptime. Its clamp turned that into a constant second, which looked right because it was in range.

When two layers hand a screen over (the OS and the app, a view and a surface), a recording shows the picture, not which layer drew it. Put a mark in the log at each layer's step, put the recorder's clock on the frames, and read the ORDER before saying what the user sees. Make the layer that goes first wait for the other (here the route waits for "gone"). Make every in-between frame one that would look the same, by clearing the cover before removing what is on it. And a value clamped into range is no evidence that its inputs share a clock: log the raw inputs once on a device.

## 2026-11-13 — A guard behind another guard is tested only on the path that gets past the outer one (phone, the contractor's page reading again)

The contractor's page asks three things again on a push and skips any one already out (`if (!_hireOut && …)`), so nothing is asked twice at once. The mutant that removed the standing's «out» check SURVIVED, twice. The second time, the test held all three quiet reads and heard a second push, and it still passed. The reason: `ReadsAgainWhenShown` itself ignores a push while the page's `readAgain` is still running, so that test checked the mixin and never reached the page's check. The first read had the same blind spot: «only after the standing has answered» (`hireChecked`) stood in front of the check. The page's own check is reachable on one path only: a read asked again after a write, outside `readAgain`, still out when the next push comes. The test that killed the mutant holds exactly that read, lets the push's own read end first, and then pushes.

So before writing the test for a guard, list what else stands in front of it on every path (the mixin, a gate on the first answer, a flag set earlier), and build the fixture on the one path where all of them are open. A test that holds «everything» usually trips the outer guard first. Then the inner guard is never asked, and its mutant shows nothing.

## 2026-11-13 — A lock taken by appending a line after a check is not a lock: two sessions checked in the same minute and both appended (taker and general, two hooks at once)

At 09:58 general and taker each read the ledger's tail and `ps`, found no push lock and no running hook, and each appended «PUSH LOCK TAKEN» over the same origin. The check gated the write, as the lesson of 12 Nov asked, and it still let both through: the check and the write are two steps, and the other session's write landed between them. Both hooks ran for eleven minutes, and both reached backend/api's database tests against the one container the hook builds on 55499 under a fixed name, one tree's migrations under the other's tests. Neither result could be trusted. One push was withdrawn by killing its process group with SIGKILL, so that its hook's EXIT trap would not `docker rm -f` the container under the other.

A lock is one atomic step that only one caller can win: `mkdir` of a directory (it fails when the directory exists), or a file created with noclobber. Take that first, write the ledger line after it as the announcement, and remove it after the POST-PUSH line. A check of a shared log is a courtesy, not a lock. And a hook whose containers have fixed names is the one step every push runs through, so it is where the lock belongs in the end. Dual-homed with the memory entry lock-check-must-gate-the-lock-write.

## 2026-11-13 — What the user sees is measured in a state: a timing or a flicker read on one device, signed out, is that device's (taker, the splash's «2 s sooner»)

The Android 12+ splash fix of 12 Nov (977f1032) was measured on Small_Phone, fenced and signed out, in five cold starts: no green frame, the first page about 2 s sooner. Its commit message and `tool/native_splash/README.md` said so without naming the device. The phone lane recorded the same code on its own emulator, six cold starts: the same pixel_6 profile and API 36 image, but signed in. The first page came no sooner (held 9.3–9.4 s against 9.1 s), and one 18 ms green frame showed at the hand-over in 2 of the 6. Signed in, the first page is the home page, 1.2 s to its first frame on that debug build; signed out it is the welcome page, about 0.6 s. The fix had moved that frame from under the launch screen to after it, so the second it saved on the icon wait was spent again, on the home page only.

A claim about what the user sees names the device and the state it was read in: signed in or out, which first page, debug or release. Before it is reported as the owner's, read it again in the owner's state. And an intermittent frame needs more runs than the before-and-after pair that found the fix: 0 of 5 on one device was 2 of 6 on the other. Dual-homed with the memory entry a-handoff-is-read-on-one-clock.

## 2026-11-13 — A cut between two anchors takes whatever a tool has since moved between them: diff the file against origin (phone, the splash's launch styles)

`dart run flutter_native_splash:create` rewrites `values-night-v31/styles.xml`, and in doing so it put this lane's comment ABOVE five items that used to follow it. The next edit replaced "from the comment's first line to the icon's line", as it had in the day-time file, and in the night file that span now held the five items: the night launch theme lost its ground colour and three window flags, with nothing in the edit's own output to show it. A test that asserts the ground colour in BOTH files caught it.

So after a generator has touched a file, an edit anchored on two markers is a guess about what lies between them. Anchor on one line where you can, or rebuild the file from origin's copy with only the intended lines changed, and then read `git diff origin -- <file>` line by line: every removed line has to be one you meant to remove.

## 2026-11-13 — «The ground never changes» was measured where the ground was: fixed points between the passes, and a window that ended where the page began (phone, the splash)

The splash's background was checked at seven fixed points, ten times a second, from the launch screen to the moment the colour left the ground for good, and it read «one green». The owner watched the same build and wrote «the bg keeps changing colors». Both were true, of different things. The points sat where nothing is drawn, so a ring sweeping across the screen crossed each of them for one frame at most and passed as noise. And the window ended where the exit began, so the cross-fade, which washed the whole screen through mint and pale to white with the logo showing through it, was outside the measurement by construction. A whole-screen trace at 60 frames a second, from the tap to the settled page, showed both at once.

So measure a claim about the screen the way the person looking will state it: the whole screen, every frame, across the whole run including the way out, and report what changes and for how long, not whether a chosen sample stayed the same. A sample placed to avoid the moving parts cannot see the moving parts. Dual-homed with the memory entry a-recorded-call-is-not-a-drawn-result.

## 2026-11-13 — A notice with no name in it still names its cause when another surface changes at the same moment (general, 0441)

The owner answered «yes tell them» to «when one side of an open complaint deletes their account, should the other side be told?». Built as asked, that would also tell the account a complaint is against that the COMPLAINANT had left. The register is built so that the respondent never learns who complained: every notice to them says what happened in the case and carries no name (0373, 0375). But the owner's answer of the same morning makes a chat with a deleted account say «هذا الحساب غير موجود». A respondent told «the complainant has left» at 09:14 opens their chats and finds the one that started saying the account does not exist at 09:14. Neither surface discloses anything alone; together they name the person the register hides. Asked again with that stated, the owner chose to tell the complainant only (0441).

So when a notice is anonymous by design, the check is not «does it carry a name?» but «what else changes at the same moment, and who can see both?». List the surfaces the same event moves: the chat, a profile that goes blank, a list a row leaves, a counter. If the reader of the notice can see one of them, the timing is the identity. That makes it a disclosure question for the owner, not a wording question.

## 2026-11-13 — A rule about a kind of datum covers the catalogue's questions too, not only the model's named fields: «any licence» was seven more numbers in the specs table (taker, phone's crop)

The owner's «any licence don't show the number just show a badge» was built in 0384e99c over the licences the property model names: `adLicenseNumber`, `falLicenseNumber`, `extraLicenseNumber`. Each became a badge, and every test of the page asked about those three. But a property type's own questions hold licences too: seven of them over sixteen types, every one «رقم … رخصة/ترخيص» asked as text (the building permit of a villa, a shop's municipal licence, a clinic's health licence…). They live in the generic `specs` map and are drawn by the generic specs table, which prints whatever was written. phone found «رقم رخصة البناء 1111» on 5556 the same day. No test had asked, because the tests were written from the fields the code names, and the specs table names none.

So a rule about a kind of datum (a licence number, a phone number, an id) is swept by what the datum is: the catalogue's labels and kinds, every generic renderer (spec tables, catalogue-driven forms and lists, free-text fields), and not only the model's fields that carry the name. Then pin the set from both sides: a catalogue test that finds every question whose label names the kind (here `رخص|ترخيص|تصريح`) and holds it to the rule's own list, so a question added later cannot arrive unruled. Dual-homed with the memory entry a-rule-about-a-kind-covers-the-catalogue.

## 2026-11-13 — A null with two meanings: the board's read again took «read me again» for «never read», and skipped the one return that needed it (phone, the boards)

The property board's read again (f6ab6e8f) was guarded by `_boardLoadedAt == null`, meant as «the board was never read, so there is nothing to read again». But three writers clear that field, not one: the reset before a first read, a failed read, and every write of the viewer's own that changes the board (`resubmit`, `setOwnerFlags`), which clears it to say «read me again». So the return right after a person reserved their own advert, or sent it back to review, read nothing, and the board drew the advert as it was for up to five minutes. That round's mutant of the guard fired, because a test pinned «nothing before the first read»; no test asked about the other writers. It surfaced while copying the guard to the market board, and the two new tests were red on the old guard (`Actual: []`).

So before a guard reads a field, list every writer of the field (`git grep '<field> ='`) and say what each one means by the value it leaves. When two writers mean different things by one value (null as «never», null as «stale»), give the guard its own field for its own question (here `_boardOpened`, set when the board is first asked for), and give each writer a test that ends at the guard. Dual-homed with the memory entry first-writer-falsifies-nothing-writes-it.

## 2026-11-13 — A step a test takes before every action is a finding: the tab tests scrolled back up before each tap, because a tab chosen at the bottom of the page pulled the page up (taker, the contractor page on Small_Phone)

The contractor page's «إعلانات المقاول» (f753d180) ends a long page with three tabs. Its tests switched tabs, and before each tap they ran `scrollUntilVisible(<the next chip>, -200)`, because the chips had moved since the last tap. Nobody asked what moved them. On Small_Phone the answer was on the screen: a tab chosen with the chips near the top drew a spinner, or fewer rows, so the page got shorter than where it stood. The scroll was pulled back and the new rows landed below the screen. The re-scroll in the test was the defect's footprint, and it kept the suite green.

So when a test has to re-find or re-scroll to its target between two actions, ask what moved it, and assert that position across the action instead: `getTopLeft` before and after, on the frame where the read is still out and again once it lands. Two traps in writing that test. `scrollUntilVisible` ends with `ensureVisible`, so it leaves its target at the TOP of the screen, not where it first came into view. And a finder skips a sliver scrolled off the viewport, so `ensureVisible(find.text(...))` on one above the screen throws «No element». Dual-homed with the memory entry a-test-that-re-scrolls-hides-the-jump.

## 2026-11-13 — A list's place moves only on the answer: four API registries reset theirs before asking, the cubits kept their rows after a failure, and the next page came back as the first (phone, the lists' read again)

`ContractorsApi`, `RequestsApi`, `IdeasApi` and `QuotesApi` each keep a list's place (the cursor, and whether the list ended) per filter. A read from the top cleared that place first and then asked the server. `UsersCubit` keeps the rows it shows when a read fails: the top-rated list always, and the projects board and the ideas gallery when no round landed. That is the right policy for a refresh nobody asked for. Each half was right alone. Together, a failed refresh left page three's rows under a place that said «top», and the next «load more» added page one under them. On the top-rated list that drew the first 15 contractors twice. The gallery's seen-set hid the doubles, but it walked the pages again. It was found by reading every writer of the place before building the contractor lists' read again, which would have made the failure frequent (every return, every push).

The transferable shape: when two layers hold the halves of one fact (here the rows, and their place in the list), each half may move only when the other one can. A writer that resets first and then asks is safe only if every reader drops its own half on failure. A reader that keeps its half on failure needs every writer to move the other half only once the answer is in. So before a layer keeps something on failure, grep what the other layer changed BEFORE the request: a `reset()`, a `.remove(key)` or an `= null` above the `await`. The red arm is a walk of two pages, a read from the top that fails, and then the next page, which must ask with the second cursor.

The second half: a loop that asks «until N rows» must stop on a request that brings nothing new. A server that answers only rows already read, or a dedupe that eats a whole page, otherwise keeps it asking forever. `UsersCubit._readWorkersFromTop` ends the walk on such a request, and a test pins it.

## 2026-11-13 — A race sweep that lists the functions writing a table misses the plain INSERTs: core writes quotes, projects, ads and directory rows as the person, and only the table's triggers stand in the way (general, 0444)

The sweep after item 12 asked which writes could still land while their account was being deleted, rows the deletion would have ended had it seen them. The first enumeration was the catalogue's functions whose text inserts into those tables. It returned nine, and none of them wrote a quote, a project, a good, a property, a sponsored ad or a contractor's directory row. Core writes those as plain INSERTs, as the person, through row security, and the only database code on their path is the table's BEFORE triggers. Two of those triggers read another row without a lock. `trg_set_owner_visible` copied the owner's visibility from `accounts`, and `trg_applications_gate` never read the contractor's account at all. Measured in both orders on a fresh database: a directory row written during its owner's deletion stayed listed after it, and the leaver's own quote stayed pending with its customer never told.

So enumerate a write path by the TABLE, not by the functions that name it: its grants (`information_schema.column_privileges` for the app's INSERT columns), its row-security policies, and every trigger on it (`pg_trigger`). A BEFORE trigger that reads another row is a door into that row's races. Count as writes the UPDATEs that move a row back INTO the set the deletion ends, too: `application_requote` turns a rejected quote back into a pending one, and it was the second door to the same row, with the same gap and an unlocked read of the project besides. Then ask each one 0440's question, in both orders.

The second half: a value a trigger copies from another row at insert (`owner_visible` from `accounts`) is a cache of that row. The row's own writer refreshes every copy in one statement, here the accounts trigger. That statement cannot see a copy being written in the same moment, so such a copy keeps the old value for good. Read the source row under the lock its writers take (FOR SHARE against their FOR NO KEY UPDATE), and whichever comes second waits for the first.

## 2026-11-13 — A screen rendered in a test previews the phone only in the phone's face: no screen names a font, so Android draws the Arabic in Noto Naskh Arabic UI, and a button style built from a bare TextStyle drops even the theme's family (general, the chat room's top card)

To look at a screen without an emulator, render the real page in a widget test and write it to a PNG (`RepaintBoundary.toImage` inside `tester.runAsync`). What the PNG shows depends on the face it is drawn in. No screen of the app names a font family: lib has one `fontFamily`, the map pin's glyph, and the theme sets none. So a phone draws every Arabic word in the platform's face, Noto Naskh Arabic UI on Android. The repository's goldens load `assets/fonts/font.ttf`, which no screen uses, so they draw a face the phone never shows. Load the phone's own face instead. The Android SDK has it at `platforms/android-29/data/fonts/NotoNaskhArabicUI-{Regular,Bold}.ttf`: load it under `Roboto`, the family Material's typography names on Android. Add `MaterialIcons-Regular.otf` from Flutter's cache for the icons.

A button's label shows the trap. `ElevatedButton.styleFrom(textStyle: TextStyle(...))` replaces the theme's label style, family included, so the label falls to the engine's default face. On a phone that is the same system face, by luck; in a test render it is a box per letter. Build the label from `Theme.of(context).textTheme.labelLarge` and it draws in the face of the words beside it, on the phone and in the render.

## 2026-11-13 — A fast path whose guard includes the case it skips runs for something else, and its comment keeps promising the first (phone, the gallery's read again)

Opening «معرض الأفكار» calls `UsersCubit.paginateIdeas` with the filters the gallery holds, and the call site said: «When it matches, the TTL guard inside the cubit turns this into a free re-emit». The guard is `if (wantsFirstPage && !filterChanged && !reset && _isFresh(key))`, and `wantsFirstPage` is `reset || filterChanged || ideas.isEmpty`. With the same filter and no reset the guard is true only for an EMPTY list. So every opening over the photographs the home carousel held skipped it, fetched the next page and appended it, and page one was never read again. The fast path was not dead: it serves a gallery that answered nothing. It just never served the case its comment names. Found by recording what opening the gallery asks, while making it read again.

The transferable shape: a «free», «cached» or «no request» comment is a claim about a guard. Evaluate the guard for the exact case the comment names, conjunct by conjunct, before building on it. A conjunct that is a disjunction of the cases being skipped (`wantsFirstPage` here) is where it hides. The red arm is a fake that records every request: open over a held list and assert what went out (here a `from=24` page where the comment promised nothing). The same guard shape stands at `paginateAllAskedServices`; not changed here.

## 2026-11-13 — A tap that lands on nothing only warns: a test named for a button passed without pressing it, because what came after it reached the same end anyway (phone, the complaints' read again)

`tester.tap` finds the widget, takes its centre and taps there. If that point is off the screen or covered, it prints «would not hit test on the specified widget» and carries on. Only a later expectation can fail the test. In the complaint queue's new test, «إعادة المحاولة» (the list's end after a failed next page) sat 20 px below the 914 px screen, under a tall card. The test pressed it while a quiet read from the top was out, to prove no next page is asked meanwhile, then let the read land. A read that lands clears the failed page and draws the list's end again, so the next page was asked with the new cursor whether the button had been pressed or not. The test was green, and it never reached the guard it is named for. Its sibling, where the read fails instead, went red: on that path nothing else draws the end again. The request log showed no next page asked at all between the press and the read's end, and the warning was in the output.

The transferable shape: a test that presses something and then lets a second event happen that can reach the same end state must prove the press happened. Make a missed tap fatal: `WidgetController.hitTestWarningShouldBeFatal = true` in `setUp`, reset in `tearDown` (six test files set it; the suite as a whole does not). Scroll to what you press (`ensureVisible`) when it sits at a list's end. Then show the test red without the guard: the mutant that drops the guard (`N1` in `.git/mokawlon-2a/pshowd/mutate6.py`) is the arm that says the press reached it.

## 2026-11-13 — A mutant that kills forty tests was killed by something other than its mutation (general, 0445's round)

0445's mutation round installed each mutated propose door with `CREATE OR REPLACE`, and every mutant was KILLED, with green controls on both sides. The counts were wrong: any property door, whatever its mutation (the 24-hour block put back, or the pair's meter taken out), failed 41 or 42 of 63 database tests and 27 of 37 API tests, and any goods door failed 15 or 16. A mutation that touches one rule fails the few tests about that rule. Forty failures meant the door had stopped working altogether. Here a replaced security definer loses the app's `EXECUTE`, so every call was «permission denied» and the round measured nothing. The closing control was green only because it reinstalls the migration's own file, grants included. Installed with its `REVOKE`/`GRANT` restated, as the migration does, each mutant was killed by the tests written for it: 3 or 4 database tests and 0 to 3 API tests each.

The transferable shape: a kill is evidence only when you can name the test that killed it, and a kill count far beyond the tests aimed at the rule is a mutant that broke something else. Log the failing tests' names for every mutant, not only the exit code. Install a mutated definer exactly as its migration does, grants included. Then check that the app can still call it (`has_function_privilege`) before reading the verdict. This is the green twin of the red closing control the earlier lesson names.

## 2026-11-13 — A signal heard only in the foreground misses everything that happens while the app is away: a push that came in the background never reached the page left open (phone, E8)

Every page that reads again on a push hears it through `PushService`'s foreground handler (`onMessage`), and Firebase calls that only while the app is in the foreground. A push that arrives while another app is open, or while the screen is locked, is drawn by the system in the tray and never reaches the app's isolate. So the page left on screen (a deal's chat, an advert, «حسابي») kept what it showed until something else read it. E6 had found this for the chat room alone and patched it there (`didChangeAppLifecycleState`); every other page still had the gap, because each fix was made where the symptom was seen.

The transferable shape: an «on event» refresh is two paths, the event heard while running and a catch-up for what was missed while not running. Put the catch-up where the event path lives (here `ShownPageNudge`: back from hidden or paused, the page on screen reads once), not in the page where it was first noticed. Count «away» by the states that really leave the foreground (hidden, paused): inactive is a shade glance or a system dialog, the app still hears pushes then, and reading on it would read on every glance.

## 2026-11-13 — A CHECK passes on NULL: a rule written as «only these kinds may be closed» let the row with no kind be closed (general, closed chats B1, 0447)

The owner asked that a chat about no listing stay «a normal chat like any normal chat», and the rule handed over was `CHECK (closed_at IS NULL OR advert_kind IN ('property', 'listing', 'request'))`. It refuses a sponsored ad's chat, the kind it names. The general chat, the one the owner was talking about, has `advert_kind` NULL: `NULL IN (…)` is NULL, `false OR NULL` is NULL, and a CHECK refuses only `false`. As the owner role, a general chat took `closed_at = now(), closed_as = 'readOnly'` without a word. The test's first arm went red on exactly that row; the sponsored ad's arm and the property control were green, so a test written only for the named wrong kind would have passed. The constraint now says `advert_kind IS NOT NULL AND advert_kind IN (…)`.

When a constraint, a policy or any guard that fails open on NULL is written from a sentence about a set («only these may»), write out what NULL does, and test the member of the domain the sentence does not name: the row with no kind, no owner, no status. The named wrong value is the easy arm; the NULL is the one the sentence was about.

The same batch met the null probe's rule for a defaulted argument (`backend/db/test/null-probe-hook.mjs`): a writer's trailing `DEFAULT true` is held to «passing NULL writes exactly what omitting it writes», and a notice written with a fresh id each time can never pass that comparison. `report_resolve`'s `p_takedown` met it first (0387): declare the default `NULL` and let NULL be the default's answer (`advert_chats_sync(…, p_tell boolean DEFAULT NULL)`, where only `false` is silent).

## 2026-11-13 — A check called from two doors takes the row first on one path only: list every lock each path takes on the row before choosing the mode, and test the lock where it is first (general, closed chats B2, 0448)

The plan gave 0448's read-only question FOR NO KEY UPDATE, as «the fanout's own lock on the row, taken first: no upgrade later». That is true of the fanout and false of the doors. Both send paths write through message_post, which takes the conversation's row FOR UPDATE (0364). The words door asks the question inside the insert, after message_post already holds the row, so the question's lock does nothing there. The photo door asks before message_post runs, so its lock is the first one, and FOR NO KEY UPDATE would have been upgraded to FOR UPDATE later, while the picture's row was held: the shape 0440's lesson warns about. A third session's KEY SHARE passes NO KEY UPDATE (probed) and would hold that upgrade up. 0448 takes FOR UPDATE, message_post's own mode.

The same fact decides which tests can see the lock. On the words path the race with a close is settled by message_post's lock, so a mutant that drops the question's lock, or weakens it, stays green on every words test. Only the photo door with a bad picture shows it: with the lock the sender waits for the close and is refused `advert_closed`; without it the sender reads the old mark and gets `unknown_photo` at once, without waiting. In the round, the mutant that dropped the lock was killed by the three photo-door race runs and the lock probe, and by no words test.

So before choosing the mode of a lock a check takes, write down, for each path that calls the check, every lock that transaction takes on that row, in order (the photo door: the question, the picture, message_post, the fanout; the words door: message_post, the question, the fanout). The first lock on each path should be the strongest that path will take. Then test the lock on the path where it is the first one: on any other path, a stronger lock in front of it answers for it. Dual-homed with the memory entry a-checks-lock-is-first-on-one-path.

## 2026-11-13 — A catch-up for a missed event reaches the listeners of the signal it sits beside, not every listener of the event: E8's return read the pages again but not the open chat's stream (phone)

E8 made the app's return from the background read the page on screen again, because a push that arrives while the app is away is never heard. It put the catch-up in `ShownPageNudge`, the signal pages hear pushes through. A chat push is not told there: it goes to `ChatNudge`, and an open room's messages come on the room's own live stream (J7), not from a read. E8 left the stream alone, its comment saying the messages are `ChatNudge`'s, and `ChatNudge` fires only for a chat push heard in the foreground. So after a while away the room could sit on a quietly dead connection (the phone's network sleeps, the server gives up on a connection it cannot reach, the phone's end still looks open) until its 60-second silence limit, say the conversation was out of reach, and only then ask again. The case E8 was written for was the one case its delegation did not cover.

The transferable shape: when you add a catch-up for an event the app can miss, list every signal the event is told to (a push here goes to `ShownPageNudge` for pages and to `ChatNudge` for chats) and give each one its catch-up. A comment that hands a job to another mechanism («the messages are ChatNudge's») must name the case it hands over, and the catch-up's case must be one that mechanism covers. A page fed by a connection rather than a read needs the connection asked for again on return: a «read again» does not touch it.

## 2026-11-13 — A costly expression in the SELECT list of a query with a LIMIT is already computed after the sort: «move the card into the inner query» is an equivalent mutant, and the hazard a plan test must catch is the join under FROM (general, closed chats B3)

B3 gave J1 two levels, as its plan asked (§6.1; LESSONS 2771): the inner query cuts the page, the outer one reads the card for its rows. The mutation round's «move the decoration into the inner query» SURVIVED the plan test, in a custom and in a generic plan. It was on the code path (the statement core emitted carried it), and the plan showed why it changed nothing: Postgres evaluates a SELECT-list expression that costs more than ten operators AFTER the Sort when the query has a LIMIT (the planner's sort-input target, `make_sort_input_target`), so the card's SubPlans moved to a Result node between the inner Limit and its Sort and still ran once per row of the page (10 property reads and 11 profiles for a page of 21). LESSONS 2771's defect was a JOIN: two `LEFT JOIN LATERAL`s under FROM, which the planner may run for every row before it sorts. That mutant (the card joined LATERAL under the inner query's FROM) was killed by the plan test at once.

So do not expect a plan test to tell a SELECT-list decoration in the cut query from one in an outer query: it cannot, because the cost is the same. Write the mutant that is the hazard (the join under FROM, or the decoration in a WHERE or ORDER BY, or a query with no LIMIT), and keep the two-level shape for what it states, not for a cost a mutant could show. A survivor is evidence only with its mechanism printed: where its nodes hang and how often they run.

## 2026-11-13 — A plan check that searches the whole plan for a node finds it in the row policies' subplans: read how a table is read from that table's own scan, in the query's own tree (general, closed chats B3's EXPLAIN)

B3's §5 asked that every tab of J1 read the caller's threads «with the same BitmapOr as the legacy J1». The first reporter answered `BitmapOr: true` for all fifteen calls, because it searched every node of the plan, and `accounts_read`'s policy hangs SubPlans under each account the threads join, one of them a BitmapOr. The threads themselves were read by a Seq Scan of conversations (the party held 7.7% of that fixture's threads). The search would have said true with the BitmapOr gone from the very read it was asked about.

So when a check asks HOW a table is read, find that table's scan and walk only the query's own tree: every child except a SubPlan's or an InitPlan's, where row policies, scalar subqueries and EXISTS hang. Report the scan's node type, the indexes beneath it and its rows kept/read. A predicate may sit in the scan's Filter, in a bitmap's Recheck Cond, or, since Postgres 18, in an index condition by skip scan: `advert_kind = 'listing'` went into conversations_pair_advert's condition, behind its leading column. And a buffer total compared between two queries that share a read measures the planner's choices on that read as well: in one fixture the «مفتوحة» tab read 31% more than the call with no tab, because the planner stopped memoizing the caller's own account row (12,650 buffers), while the card the batch added cost about 450 in both. Compare the added nodes' own buffers, and time two statements interleaved, not one after the other on a machine other sessions share.

## 2026-11-13 — A test of state kept per key must use key B while key A still holds its own: once A's state is spent, a shared one falls back to the right answer (general, closed chats B6)

The chats cubit keeps a cursor per tab. Its test opened «الكل» (cursor A2) and «العقارات» (cursor P1), then read «الكل»'s next page, then «العقارات»'s, and asserted each asked with its own cursor. The mutant that read every tab's next page with «الكل»'s cursor (`_tabs[openAll]?.cursor ?? l.cursor`) SURVIVED: «الكل»'s next page was its last, so its cursor was null by the time «العقارات» went on, and the shared read fell back to «العقارات»'s own. The test was right about each step and blind to the bug, because its own order spent the state the bug would have read.

So when a test pins that state is kept per key (a cursor per tab, a draft per room, a filter per list), drive key B while key A still holds a value that differs from B's, and assert B's request carries B's. Read the steps for anything that empties A first (a last page, a reset, a dispose). The round's script is m2m3/closed-b67/mut67.py (B6-M4).

## 2026-11-13 — A widget test measures widths in the test's own face: a row that fits on the phone overflows there, and a fit is measured in the phone's face (general, closed chats B7)

The chats page's five text chips fit at text scale 1.0 on the phone: measured in the phone's face (Noto Naskh Arabic UI, LESSONS 2981's render), the row's scroll extent is 0, and at 1.3 it is 16.6 px. In every widget test the same row overflowed even at 1.0, because the test face draws each glyph a full em wide: «السلع» sat at x = -17 and a fatal-miss tap on it failed. The card's sponsored-ad line overflowed by 81 px at 1.3 the same way: a fixed lead and a status chip that fit in Noto.

So a widget test cannot say whether something fits on the phone; the render in the phone's face can, and its numbers go in the commit. In a widget test, bring what you press into view first (`ensureVisible`, as a person scrolls), and treat an overflow in the test face as a hint, not a verdict: a row whose fixed parts overflow there is one large text size away from overflowing on a phone, so give it one part that gives way (here the lead and title became one ellipsized text, and the role pill was capped at six tenths of its row).

## 2026-11-13 — What left a window is read by identity, not from where an anchor sits: a missing anchor has more than one cause (phone)

The open chat keeps a live window over the newest messages and moves what falls out of it into the scroll-back above it (`ChatCubit.watchRoom`). It decided what fell out by finding the new window's first message in the old one: everything before it had gone, and if it was not there at all, the window had slid past everything. A window also grows at its old end: a message older than all it holds arrives late (two people writing a chat's first messages at once, the other's answered after mine), sorts first, and is found nowhere in the old window. Read through the anchor, that was «slid past everything», so the messages still in the window were moved above it as well, and the transcript was drawn twice.

The transferable shape: when you reconcile two versions of a window, a page or a list, compute what left as the difference by id (in the old, not in the new), and say which place draws an item that both could hold; do not infer it from one element's position. An anchor that is missing has more than one cause, and the branch that reads it names only the one its writer pictured. The site's room never had the bug because nothing falls out of its one list by id (`chatRoomEngine.ts`): the cheapest reconciliation is the one that is not needed.

## 2026-11-13 — On the site an unlayered rule in globals.css outranks every Tailwind utility, whatever its specificity: `p, li { text-wrap: pretty }` makes a `<p class="truncate">` wrap, so a one-line row is a div, and a fit is checked in a render (general, closed-site W1)

The chats card (W1) drew a listing's title, its facts and the last message as paragraphs with `truncate`, the site's usual one-line ellipsis. Every test was green: they read the words, and the class was on the element. The render of the page in Chromium with the site's own compiled CSS (m2m3/closed-site/render) showed the facts on two lines and a project's title on two, where the app draws one line and an ellipsis. The cause is the cascade, not the class: Tailwind 4 puts utilities in `@layer utilities`, and globals.css's own `p, li { text-wrap: pretty; }` sits outside any layer, and an unlayered declaration beats every layered one whatever the selector. `text-wrap` is a shorthand whose `text-wrap-mode` is the half of `white-space: nowrap` that stops the wrap, so the paragraph wraps. A span or a div with `truncate` is unaffected, which is why a name in a flex row of spans did truncate on the same card.

So on the site: a line that must stay one line is a `div` or a `span` with `truncate`, never a `p` or an `li` (17 paragraphs with `truncate` remain across the site's cards today, each wrapping); any other property an unlayered element rule sets is out of a utility's reach the same way; and a claim that something fits, or stays on one line, is made from a render with the compiled CSS, not from the class list or a markup test. The test that holds the card to this reads globals.css for the rule as well, so the reason is pinned beside the fix (chatCard.test.ts). The fix site-wide is the rule's, not the cards': moving `p, li { text-wrap: pretty }` into `@layer base` lets every utility win again. Dual-homed with the memory entry an-unlayered-rule-beats-every-utility.

## 2026-11-14 — A taller test view does not build more of a ScreenUtil page: its `.h` heights grow with the view, so give ScreenUtil the phone's screen and the view the height (phone)

«حسابي»'s rows test (`profile_activity_rows_test.dart`) made the view tall so the lazy ListView would build the whole page, as `account_ad_case_reads_again_test.dart` does, and found the page's last row «الإعدادات» as its CONTROL. Under ScreenUtilInit every `.h` is the view's height over the design's 800, so the view's height stretched every padding and gap on the page with it: at 6,000 logical pixels a tile's `13.h` padding was about 97 pixels a side. The page grew with the view, the clean page fit just short of the edge, and one row more left «الإعدادات» unbuilt: two mutants that add a row (mutate17's Q8 and Q11) failed the CONTROL of a test they do not aim at, alongside the tests that do.

So when a widget test needs a ScreenUtil page built whole, do not keep ScreenUtilInit and grow the view: call `ScreenUtil.configure(data: MediaQueryData(size: <the phone's logical size>), designSize: <the app's>, minTextAdapt: false, splitScreenMode: false, fontSizeResolver: FontSizeResolvers.width)`, pump the app without ScreenUtilInit, and give the view the phone's width and many screens of height. The page is then sized as on the phone and the view outgrows it by screens. A CONTROL found by a small margin is a test that fails on the next row anyone adds: when a mutant fails a test it does not aim at, find out why before counting the kill.

## 2026-11-14 — The same fit rule fits differently per stack: a row the app keeps on one line wraps on the site at the site's own type and width, so a fit on the site is measured on the site (general, the chat card's one row)

The chat card's one row (phone's 050146be in the app, 73a57d97 on the site) has one rule in both: the price sits beside the title while the title keeps at least 30% of the row, else the price takes a line of its own under it. In the app that kept most sample cards on one line (12.5 px type, about 326 px of row on a 400 px screen). The site's twin, the same rule built in CSS, wrapped four of seven sample cards in a 400 px window: the site's type was 14 px and its row about 302 px, because its gutters and the card's padding are its own. Every test was green; only the Chromium render with the site's compiled CSS showed it (m2m3/tabs3/card/shoot.mjs measures each card into report.json: the price whole, on the title's line or not, the title cut). 13 px below `sm` brought the common prices back onto the line.

So a claim that something fits on the site is measured at the site's own type and width, in a render, and never carried over from the app's render, even when the rule is the same rule. The CSS shape of a Flutter measure-and-decide row: the panel is `@container`, so `cqw` is the row's width; the head (icon and title) has `flex-basis: calc(30cqw + <the icon>)`, `max-width: max-content` and `flex-grow: 1000` in a `flex-wrap` row; two zero-basis growing spacers put the price in the middle and let it start a line of its own; the status chip sits outside the wrapping row, so it stays at the end of the first line. Dual-homed with the memory entry an-unlayered-rule-beats-every-utility (its 14 Nov paragraph).

## 2026-11-14 — In the db suite a race test's waiter can be the null probe's call, not the door's: the hook runs each definer with one argument NULL first, on the same connection, so pass the racing call as a query object (server agent for general, 0450)

0450's race test holds the person named's account row, starts a proposal, waits until the door is seen queued on `accounts` in pg_locks, then deletes the pair's only chat and commits, to reach the proposal's fallback. The property door passed; the listing door answered `unknown` every time, though a dry run of the same call answered `proposed` and a replay of the race outside the suite answered `proposed` too. The suite loads `test/null-probe-hook.mjs`, which wraps `pg.Client.prototype.query`: before a text query that calls a definer, it calls that definer again with each required argument NULL, in a savepoint, on the same connection. `listing_deal_propose(NULL, g)` reads the chat first, so the PROBE was the call that waited at the account row; by the time the real call ran, the chat was gone, and it answered `unknown` at its first read. The property door reads its advert first, so its probes returned at once and the real call was the waiter.

So a test that makes an overlap on one connection's call, and acts while that call waits, must make sure the call it watches is the door's: pass it as a query object (`client.query({ text, values })`), which the hook passes through, and say why beside it. Any test that changes, during the wait, what the door's first reads see is exposed; one whose change only the door's later reads see (0440's deletion, read at `account_is_live`) is not, which is why 0440's races never showed it. When a race result disagrees with a replay outside the suite, look at what the suite loads with `--import` before looking at the SQL.

## 2026-11-14 — A fake that answers at once never draws the loading state: hold its answer on a Completer to see what the page draws while a read is out (phone)

«الأفضل تقييماً»'s filters (30f1c215) read a first page again each time a filter changes. With a fake directory whose `async` method returned its rows at once, the page went from the old list to the new one between two pumps, so the frame in between, the one a phone on a mobile network shows for a second or more, was never built, and every test was green. Holding the fake's answer on a `Completer` (`_Directory.gate`, test/rated_filters_test.dart) built that frame, and it was a crash: the page drew its loading skeleton, itself a ListView, as a row of its own ListView, and a list in a list's row has no height («Vertical viewport was given unbounded height»), so the phone showed an error box until the page landed. It was already on origin behind «إعادة المحاولة» after a failed first read, which reaches the same row, and no test had drawn that either.

So a page that reads gets one test with the read held open: gate the fake's answer on a Completer, pump, and assert what is on screen while it is out (the skeleton, no exception, no «nobody matches» text), then complete it and assert the rows. A fake that answers at once tests the before and the after, never the during. Dual-homed with a line in the memory's lessons catalogue.

## 2026-11-14 — Under `git -C <dir>`, a relative path argument is read from `<dir>`: `git -C wt/pd11 worktree add wt/punread …` put a new worktree inside the push folder (phone)

Run from `.git/mokawlon-2a`, it was meant to make a sibling of pd11 and made `wt/pd11/wt/punread`: `-C` moves git into the directory before it reads its arguments, so every relative path among them is read from there too. pd11 is the folder pushes run from, and the hook builds from that folder's working tree (the memory entry hook-builds-from-the-working-tree, 12 Nov), so a whole second checkout sat in it, untracked. Caught before any push ran there; moved with `git worktree move <absolute old path> <absolute new path>`, and the empty `wt/pd11/wt` removed with `rmdir`.

So give `git worktree add` an absolute path, never a relative one under `-C`, and read `git worktree list` after adding one. Dual-homed with a line in the memory's lessons catalogue.

## 2026-11-14 — The null probe has only probed what the database suite calls: the first db test to call a definer runs the probe over it for the first time, and can turn red on a write that was always there (server agent for general, 0452)

0452's test was the first in `backend/db` to call `nafath_bind`; the worker calls it in production, and the API's `nafath.db.test.ts` drives it through the worker, but that suite does not load `test/null-probe-hook.mjs`. On its first run the probe called `nafath_bind(txn, hmac, NULL, name)` beside the real call and reported «ONE NULL AMONG VALID ARGUMENTS — these definers WROTE»: a binding with no sealed identity bound one anyway, with no sealed copy, a property of 0293's door since it was written. Nothing in 0452's change caused it; the file only went red because it was the first to look.

So a red null probe on a definer nobody in `backend/db` called before is a finding about that definer, not about the batch that called it: read what the probe nulled and what it wrote, and decide it on its merits (0452 refuses the NULL by the name the settlement already uses, `nafath_identity_required`, since the worker never sends one). Passing the call as a query object to get past the probe would hide exactly what the hook exists to find; that escape is for a probe that changes what a race test watches (the entry above), never for a write it reports.

## 2026-11-14 — A notice's words are built all through its writer, not only in its INSERT: sweep the whole body for a cut, and tell a cut a notice shows from one that bounds what is stored (server agent for general, 0454)

Phone's walk found a deal notice quoting a title cut through a word, «… قريبة م». 0454 moved every cut a notice shows onto `notice_cut` (a whole word, then «…»): 48 cuts in 29 writers, and many were not in the INSERT at all. The four moderators' decisions and `plan_stage_move` cut into a variable first (an excerpt, a note); `plan_close_answer` cut its reason in a DECLARE; `trg_saved_person_or_project_tells_owner` built its body in a variable; `owner_alerts_sweep` cut the case number before its IF; and rating's `rating_reminders_sweep` (0453) cuts in a CTE ahead of its INSERT. A sweep that read the INSERT statements would have moved 26 of the 48 and called the defect fixed. And beside them sat `left()`s with the same spelling and another job: a stored note, a reply, a deal row's title bounded to its column, which no notice shows as cut, and one (`verification_decide`'s 500) that is the body's whole bound, where a mark would break the CHECK.

So read the writers from the catalogue (every function whose source inserts into `notifications`, with `pg_get_functiondef`), scan each whole body, and decide each cut by where its value goes, not by how it is spelled. 0454's test (`P the pin`) reads them so on every run: a `left(`, `substr(` or `substring(` in one of them is either named there by its text and count, with why no notice shows it as cut, or the suite is red.

That catalogue query does not reach everything a person reads. A chat message's push is built by `push_message_job` (0273), which writes no notice, so no query over `INSERT INTO notifications` finds it. It cut the message with `left(m.text, 120) || '...'`, mid-word, until 0455 moved it to `notice_cut(m.text, 120)`; 0455's own pin holds it there. A rule about what a person reads covers both the notices, which `push_job` turns into pushes as written, and the chat push.

## 2026-11-15 — `backend/api`'s `npm test` with a `DATABASE_URL` set runs the db files in parallel, and they collide: give that URL to `test:db` alone (general, 0454's gates)

A gate wrapper that exported the owner's `DATABASE_URL` for every command ran `npm test` in `backend/api` with it set: 1708 tests, 10 failed (sign-in over HTTP, the complaint intake ceiling, an address's share, the moderators' hub counts, a city's count, posting a project). Nothing was wrong with the code. `npm test` is `node --test "test/**/*.test.ts"`, which picks up the `*.db.test.ts` files too and, with no `--test-concurrency=1`, runs FILES IN PARALLEL. With no URL they skip (`MK_DB_OPTIONAL=1`); with one they run, at once, against one database, sharing its rate limits, sessions and counts. `npm run test:db` is the serial run (`--test-concurrency=1`) of the same files. The same tree, run the right way, was green: `npm test` with no URL, 792 pass, 0 fail, 916 skipped; `test:db` with the URL, separately.

So run `npm test` in `backend/api` with `DATABASE_URL` unset (`env -u DATABASE_URL npm test`), and give the URL to `npm run test:db` only. A red that names only tests sharing one database's meters and counts, after a run that had a URL it did not need, is this, not a defect: re-run it the right way before reading any failure.

## 2026-11-15 — Flutter reports a RenderFlex's overflow once per render object: a second pump in the same test, over the same tree, hides a new one, so draw each size in a test of its own; and a loose Flexible beside an Expanded never gets more than its flex share (phone, 0456)

The overall stars put a count in the directory card's pill, «★ 4.8 (12)». A layout test that pumped one card at 360, then again at 320 with large text, then with a four-figure count, saw no overflow; the same sizes, each pumped in a test of its own, overflowed in five of sixteen. The overflow is reported by `DebugOverflowIndicatorMixin` once for each render object, and a pump that only changes the widget's data keeps the render objects: the second overflow of the same `Row` is never reported, and `takeException()` returns null.

The same measurement found an older defect under it: the «busy» pill «غير متاح حاليًا» sat in the card's top row as a `Flexible` beside the name's `Expanded(flex: 5)`. Flutter gives each flexible child its flex share of the free width up front, and a loose child's unused share is not handed to its neighbour, so the pill never had more than a sixth: its words were cut to «…» on every phone, beside a short name too (a 5px box at 360). `find.text` found the words all along; a cut text is still a text.

So a layout test pumps each size in its own `testWidgets` (a loop that generates them), and a «the words show» test reads the paragraph, `tester.renderObject<RenderParagraph>(find.text(...)).didExceedMaxLines`, not `findsOneWidget`. A pill that must keep its words goes where it has a line, not into a row shared with an `Expanded` (it is under the name now, in a `Wrap` that gives it the next line when the city and it do not fit). Dual-homed with a line in the memory's lessons catalogue.

## 2026-11-15 — A native SDK that refuses before it starts can reach Dart as a plain «failed»: a plugin that catches the SDK's exception passes on its words and no code, so read the SDK's entry point for what it checks before blaming the provider (phone, SMS on iOS)

SMS sign-in had never sent a code on iOS, on any iPhone. FirebaseAuth 10.25's `verifyPhoneNumber` begins by checking that Info.plist registers a URL scheme it derives from GoogleService-Info.plist («app-» + GOOGLE_APP_ID with each ':' made '-', when the file has no CLIENT_ID), and raises when the scheme is missing. firebase_auth's iOS plugin catches the exception and reports a verification failure with its message and no code; Dart reads the missing code as `unknown`, and `smsErrorCode` turned that into the general `failed`. Nothing reached the network, so nothing showed in the Firebase console either, and the same Dart worked on Android, which has no such check. Everything pointed at the provider; the cause was one Info.plist key.

So when one platform's send fails with no code, read the native SDK's entry point (here `FIRPhoneAuthProvider.m`, in the build's `ios/Pods`) for what it checks before it starts, and pin each such precondition in a test that derives the expected value the way the SDK does, from the file the SDK reads (`test/ios_sms_return_scheme_test.dart` reads GoogleService-Info.plist, and never prints the id). The way back into the app needs the same reading: under the UIScene lifecycle a link reaches an app-delegate plugin only through Flutter's scene fallback (`sceneFallbackOpenURLContexts`, Flutter 3.47.2), and only when no scene plugin claims the link first (app_links 7.2.1 declines by default). Dual-homed with a line in the memory's lessons catalogue.

## 2026-11-15 — A native plugin that sets itself up on a launch notification never does under the UIScene lifecycle: this app registers its plugins after didFinishLaunching, so the plugin waits for a moment that has passed, and nothing fails (general, iOS push)

Push had never worked on iOS (the owner, 15 Nov 2026, first-hand: «ios notifcations does not work»). firebase_messaging 14.7.10 set itself up when `UIApplicationDidFinishLaunchingNotification` was posted. This app runs the UIScene lifecycle (Info.plist's `UIApplicationSceneManifest`) and registers its plugins in `didInitializeImplicitFlutterEngine` (`AppDelegate.swift`), which runs after that notification. So the plugin never set itself up. `getInitialMessage` never answered, and `main.dart`'s 5-second timeout logged «Push initialisation timed out» at every launch. On a simulator `getToken` failed («Invalid fetch response, expected 'token' or 'Error' key»), so no device was ever filed. The plugin was never the notification centre's delegate, so, by its source, a push drew no banner while the app was open and a tap reached no handler. No error reached Dart: everything waited.

firebase_messaging's CHANGELOG puts the fix in 16.7.0 («register for APNs when UIScene plugins miss launch callbacks»: a plugin that registers after a scene has connected sets itself up at once). 16.x needs firebase_core 4, so firebase_auth moved to 6 with it (Firebase iOS 12.19). FirebaseAuth 12's `verifyPhoneNumber` stops with a `fatalError` when the SMS return scheme is missing, so phone's 2999c31c had to land first. 12.19 derives that scheme as 10.25 did (`PhoneAuthProvider.swift`, `init(auth:)`). `test/ios_push_registers_late_test.dart` holds the version for as long as the scene lifecycle is on.

So when a native plugin does nothing on iOS and nothing fails, read where it sets itself up against where `AppDelegate.swift` registers plugins: `grep -n 'DidFinishLaunching\|addSceneDelegate\|connectedScenes'` in its `ios/` sources. And test push on a simulator, which a comment in `AppDelegate.swift` used to rule out. On an Apple-silicon Mac a simulator gets a real development APNs token. `xcrun simctl push <udid> com.mokawlon78.mokawlon payload.json` reaches the plugin as a push from FCM would, given an FCM-shaped payload: `aps.alert`, `gcm.message_id`, `google.c.sender.id`, and the data keys at the top level. Dual-homed with a line in the memory's lessons catalogue.

## 2026-11-15 — On an iOS simulator an SMS sign-in against the Auth emulator never sends while Firebase checks the app, and deleting the app does not sign it out: turn the check off only inside the emulator branch, and reset your own simulator's keychain for a fresh start (phone, the owner's «yes» to an agent-side iOS SMS test)

The send. A simulator gets no silent push, so FirebaseAuth checks the app with its reCAPTCHA page, and with the emulator it opens that page at `https://<the emulator's host>/__/auth/handler`. The emulator speaks plain http and serves no such page, so the send never comes back; FirebaseAuth 12 says as much in its own source (the reCAPTCHA config «is not implemented in emulator»). The SDK's switch is `appVerificationDisabledForTesting`, now set in `FirebaseSmsSignIn`'s emulator branch and nowhere else: only a debug or profile build given `FIREBASE_AUTH_EMULATOR` enters it, and the same switch in a real build would make Firebase refuse every real number, so `test/sms_emulator_skips_app_check_test.dart` holds where it may be. The walk still tests the URL scheme: the scheme check is the first thing `verifyPhoneNumber` does, before the switch is read, and the same build with only the scheme removed sent nothing.

The fresh start. `xcrun simctl uninstall` then `install` opened the app signed in: the session is in the keychain, and on iOS the keychain outlives the app. `xcrun simctl keychain <udid> reset` empties it, on your own simulator only, since it signs out every app on that device.

And a tap XCUITest reports is not a tap the app took. The first tap on «أو عبر رسالة نصية» was recorded on the right button and the code still went by WhatsApp. A toggle with a `selected` trait is read back after the tap (`isSelected`) and tapped again until it says so, and the code page's own words («برسالة نصية» or «عبر واتساب») say which way the code went.

## 2026-11-15 — Two scripts the hook runs in one environment must not read the same variable name: «IMAGE=» for the store ran MinIO as the hook's Postgres and hung its db tests for 50 minutes

The owner's cleaning agent removed the last local copy of the store's pinned image (`quay.io/minio/minio@sha256:14cea493…`), which quay has answered 401 for since 11 Nov, so every push failed at «object store build». The image was rebuilt from `backend/staging/Dockerfile.store` as `mk-store-local:01ce918d`, and pushes were told to run with `IMAGE=mk-store-local:01ce918d`, because `store-dev-up.sh` read `IMAGE`. But `backend/db/sql/dev-up.sh` reads `IMAGE` for its Postgres, and the hook passes one environment to both: `mk-pg-prepush` came up as MinIO (`docker inspect … {{.Config.Image}}` said so), «backend/db build» found no `psql`, and «backend/db tests» sat at 0% CPU until the push was stopped.

The store script now reads `STORE_IMAGE` only. So: before telling anyone to set a variable for one stage of the hook, `git grep -n '\${NAME'` across every script the hook runs; a generic name (`IMAGE`, `PORT`, `CONTAINER`) is somebody else's too. And a cleaning agent should leave Docker images alone: one that cannot be pulled again has to be rebuilt from source.

## 2026-11-15 — A guard that lets the loader through by the loader's declaration lets through every tool that borrows it: key the way in on what only the loader writes into the row, and hold every session that says who it is, not only a signed-in caller (phone, the owner's «add a constraint for this»)

0369 refused a project request for an account holding a contractor profile only when `app_account_id()` was set and `app_is_etl()` was not. The demo seed (`seeds/demo/seed.mjs --only`) writes as the owner and declares `app.role = etl`, the loader's own declaration word for word, so that the moderators are not told and no notice is written. It gave every guest ten projects, contractor guests too, and neither condition stopped it: there was no signed-in caller, and the seed said it was the loader. The owner found contractors' projects on the shared server's board.

0457 holds every session that says who it is: a signed-in caller, and the loader's declaration. It keys the way in on the row: the declaration AND the request's `legacy_key`, the Firebase id, which only the loader writes and the app role cannot even read. Because the fact lives in two tables, the guard is on both: a request is not written, handed over or put back for a contractor's account, and an account holding a live request is not given a contractor profile. A bare owner's session that declares neither is still not asked, as in 0369: a dozen suites set a scene that way. Four of them, whose helpers write «the way the loader writes it», now write the Firebase id too, as the loader does.

Before trusting an exemption, list who can satisfy it. `app_is_etl()` is true for any owner session that sets one setting, and every seed and backfill in this repo does.

## 2026-11-15 — Marking a project removed by hand tells its chat partners at COMMIT: `requests_chats_follow` is a deferred trigger, so count the notices after `SET CONSTRAINTS ALL IMMEDIATE`, and close the chats first with `advert_chats_sync(…, false)` when nobody is to be told (phone, the shared server's cleanup)

`UPDATE requests SET deleted_at = now()` writes no notice in its own statement. The deferred `requests_chats_follow` runs `advert_chats_sync` at COMMIT, which closes each chat about the project and tells the other party «تم إغلاق المشروع … وأُغلقت المحادثة بشأنه», and the worker pushes it. A count of `notifications` taken before the COMMIT reads zero and is wrong. For the cleanup of test data the owner asked to have removed: inside the one transaction, after the updates, `advert_chats_sync('request', id, false)` closes the chats the way the backfill does (its `p_tell` false tells nobody). Then `SET CONSTRAINTS ALL IMMEDIATE` fires the deferred triggers, which find nothing left to change, and `notifications WHERE created_at = now()` is counted before the COMMIT. Run it once with ROLLBACK in place of COMMIT. A hired project also takes `request_cancel`'s rows first, since the app never deletes one in progress. And a superuser session is not the loader: `app_is_etl()` reads `session_user`.

## 2026-11-15 — A worktree made for app work has no `backend/etl/node_modules`, and the pre-push hook installs nothing: the etl step and every db test that imports `../../etl/src` fail to load, which reads like a red suite (general, iOS push)

The first push of 90078c24, from `wt/nios` (a worktree added to change `mobile-app/` only), was refused:

- five etl test files each failed at `:1:1` with «'test failed'» and no assertion;
- five backend/db test files (0327, 0328, 0329, 0348, 0355) failed the same way;
- the etl loader suite failed on `1 !== 2`.

Nothing in the push touched either package. The failure was at the import: `npm ci` had been run in `backend/api` and `backend/db` there, for a local stack, but never in `backend/etl`. So every etl test file died while loading, and so did every db test that imports `../../etl/src/load/*.mjs`. `load.mjs` crashed with exit 1 where the test expects its refusal's 2. The hook runs each package's tests and installs none of them: `backend/infra/scripts/pre-push` has no `npm ci` or `npm install`.

Before pushing from a new worktree, run `npm ci` in every package the hook runs that has no `node_modules`, whatever the change touches. A test that fails at `file:1:1` with no assertion has not run. Read it as «it could not load», and look for a missing module before you read the diff. The retry added only `npm ci` in `backend/etl` (etl `npm test`: 202 pass, 0 fail) and passed the whole hook on the same sha.

## 2026-11-15 — In `backend/api`, a plain `npm test` with `DATABASE_URL` set runs every `*.db.test.ts` at once against one database: nineteen red tests across files the change never touched (general, 0458)

A gate script exported `DATABASE_URL` once at its top, for the db suite and the API's `test:db`, and then ran the API's plain `npm test` under it. That script sets `MK_DB_OPTIONAL=1`, which skips a db file only when there is no database, and it runs files at node's default concurrency. With the variable set, it ran the 919 db tests together over one database. Nineteen failed, in reports, sign-out, the worker and the moderators' hub, and the change touched none of them. On the same database `test:db` passed 922/922, and `npm test` with no `DATABASE_URL` passed 795/0 with the 919 skipped. That is the hook's own pair: `npm test` with no URL, then `test:db` with one, a file at a time.

So run the API's plain suite as `env -u DATABASE_URL npm test`, and its db files only through `test:db`. When failures are spread over files the change never touched, in a run that had a database it did not need, suspect a race. Read the command before you read the diff.

## 2026-11-15 — A future made in `setUp` never completes for an `await` inside `testWidgets`: make what the body awaits inside the body, on its fake clock (phone, the Nafath sheet's shell test)

`testWidgets` runs its body on a fake clock and drains only that clock's microtasks. A future completed in `setUp` belongs to the real zone, so an `await` on it inside the body is not resumed while the test runs. Here the shell's `NafathConfig.cached()` had been primed in `setUp` with a fake gate source. The shell waited on the gate forever, no sheet opened, and the failure read «Found 0 widgets with type NafathPromptSheet», which reads as a fact about the feature, not about the harness. Primed inside the body instead (`await NafathConfig.cached(source: …)` as its first line), the same test passed. Watch a cache a test primes: `setUp` looks like the place for it, and nothing errors.

## 2026-11-15 — A value added to an enum can be used in the same deploy only inside a function body: `npm run migrate` applies every pending file in ONE transaction, so a file of its own is not enough for a CHECK (general, 0459/0460)

The convention (0446 for 0447, 0449 for 0450, 0451 for 0452) puts `ALTER TYPE … ADD VALUE` in a file of its own, «because a value added to an enum cannot be used in the transaction that added it». It worked because each next file used the new value only inside plpgsql bodies, which Postgres parses when they run, not when they are created.

0460 also rebuilt `notifications_check1` with `CASE opens WHEN 'ratingGiven' …`. `npm run migrate` refused it with «unsafe use of new value "ratingGiven" of enum type notification_place» and rolled back both files. node-pg-migrate runs every pending migration in one transaction by default, and every path that migrates goes through it: `backend/db/sql/dev-up.sh`, the hook's database, and `backend/staging/deploy-staging.sh` on the shared server, where 0459 and 0460 arrive together. The separate file only helps a database that applies the two files one run apart, and no deploy does that.

So the constraint compares the place by its name, `CASE opens::text WHEN 'ratingGiven' …`, which names no literal of the enum. A CHECK, an index predicate, a column default or a plain statement that uses the new value needs the same treatment, or a later deploy. Only function bodies may name the value directly. Test the pair the way a deploy runs it: one `npm run migrate` on a database that has neither file (a fresh `dev-up.sh` does exactly that), never one file at a time.

## 2026-11-16 — A build's server address is checked by asking the build a question, not by reading the value: GET a page the app reads at `<API_URL>` for a 200 before the build, and find the same string in the built kernel after (phone, the owner's «both phones are not showing any data»)

The simulator builds installed on the owner's two iPhones on 15 and 16 Nov were made with `--dart-define=API_URL=` set to the shared server's address without `/api/v1`. `ApiConfig.baseUrl` takes the define as it is (its comment says the suffix belongs in the define, and `backend/staging/README.md` gives the full value), so every request answered 404 and no page had data. The build script printed the value after each build, and it was read twice as «the shared server», which it was. The memory held the right value all along. Nothing in the script could fail. rating found the cause.

Now the script asks two questions, and either answer can stop it. Before the build it requests `<API_URL>/places`, a page the app reads without a sign-in, and refuses unless the answer is 200. After the build it looks for the exact string in `Runner.app/Frameworks/App.framework/flutter_assets/kernel_blob.bin` with `LC_ALL=C grep -a -F` (a debug build carries its Dart code there), and the build is not installed unless it is found. After the rebuild, neither phone's log shows an `ApiException`. A printed value is checked by the eye, and the eye sees what it expects. Before an install, ask the build something it can answer wrongly.

## 2026-11-16 — In Postgres, `AT TIME ZONE '+01'` is a POSIX zone and means UTC−1: write `AT TIME ZONE INTERVAL '+01:00'` or a zone name. The `+01` inside a timestamp literal is ISO and means UTC+1, so one script can hold both meanings (phone, a read-only look at the shared server's pushes)

A read-only script converted the shared server's times with `AT TIME ZONE '+01'` and printed every one two hours early. A text zone that is not a known name is read as a POSIX zone, and in POSIX the sign points west, so `'+01'` is one hour behind UTC. The same script's filter `created_at >= '2026-11-16 08:00:00+01'` was right, because an offset inside a timestamp literal is read the ISO way, east positive. On Postgres 18, for 12:00 UTC:

- `AT TIME ZONE '+01'` gives 11:00;
- `AT TIME ZONE INTERVAL '+01:00'` gives 13:00;
- `AT TIME ZONE 'Asia/Riyadh'` gives 15:00;
- and the literal `'2026-11-16 12:00:00+01'`, read in UTC, is 11:00, as an ISO offset should be.

So convert with an INTERVAL or a zone name, never a bare signed text. Before reasoning from a printed time, check one row whose time you already know.

## 2026-11-16 — The test font draws every glyph as a full square, so Arabic measures far wider in a widget test than on a phone: hold a row whose fit depends on a label by capping that part's share of the row, never by widening the test's screen (phone, «عقاراتي» design C)

«عقاراتي»'s compact card (696f76e2) ends in one row: the ad's numbers, which take what is left, and its own actions («تعديل» and the menu) at their whole width. Under `flutter test` the text is drawn in the test font, where every glyph is a square one em wide; Arabic in the app's font is much narrower. So the actions, which fit on every phone, pushed that row past the card's edge in the test at 320 wide and 1.6x text.

A wider test screen would only hide that, and a taller one makes it worse: ScreenUtil's `.r` grows with the smaller of the two scales, so the text grows with the view. What holds in the test and on a phone at a large text size is a cap. The actions take at most 72% of the row (`LayoutBuilder`, then `ConstrainedBox(maxWidth: row.maxWidth * .72)`), and past that their label gives way with an ellipsis, never the row. So when a row overflows only in a test, the test font is usually showing a fit that a long label or a large text size would break on a phone too. Fix the row; leave the test's screen as it is.

## 2026-11-17 — A fixture helper that runs its own BEGIN/COMMIT, awaited while a statement's parameters are built inside another transaction on the same connection, commits that transaction early: the statement then runs signed out, and a test can pass for the wrong reason (general, 0477)

0477's test meant to show that a thread written for two people by a signed-in third person names no opener. Inside a transaction that had set `app.role` and `app.account_id`, the INSERT's parameter list held `await ad(r, …)`. The helper is `inEtl`: `BEGIN` on the same `pg` client (a warning, not an error, inside an open transaction), `set_config(…, true)`, its INSERT, `COMMIT`. That `COMMIT` ended the outer transaction, and its local settings with it, before the INSERT ran. So the INSERT ran as nobody, the trigger named nobody, and the assertion held whether the trigger checked the opener was a party or not. The mutation round showed it: removing that check failed nothing, though the CHECK refuses the row when the check is gone and the writer is signed in.

So write every fixture a statement needs before the transaction opens. Assert the transaction's own state just before the statement under test, for example `app_account_id()` is the writer. And read a surviving mutant as a possible broken test before calling it equivalent: here the "dead" guard was fine, and the test had never reached it.

## 2026-11-17 — A client that filters each page again on the device turns a server-side alias into an empty list: to rename a value an older build compares, keep the old value on the wire, not only in what the server accepts (phone, «عروضي»'s offer states)

The owner renamed «عروضي»'s chips on 17 Nov 2026: «نشط» is waiting only, so an older build's «نشطة» (`active`: waiting and accepted) and «مفتوحة» (`open`: waiting) became one chip. The first plan renamed the wire. `active` would mean waiting only, and `filter=open` would stay accepted as an alias of it for older builds. On the server that looked safe: every name an older build sends would still be answered.

But the app does not take the server's page as it comes. The cubit runs `wanted.matches(offer)` on every row (`paginateMyOffers`), and `matches` reads the offer's own `chip`. Under that plan, an older build's «مفتوحة» would ask for `open` and get rows marked `active`, and its `open.matches` would drop every one. Its «نشطة» would get the same rows, and its `active.matches`, which means «open or accepted», would drop them too. Both chips would show an empty list while their counts said otherwise.

So the wire kept its names. `open` is the new «نشط». `active` stays a filter and a count for older builds and is never an offer's chip. Only the new state got a new name, `cancelled`, which an older build reads by the offer's status, as accepted. Before you rename a value on the wire, find every place the client compares it, including a filter it runs again on rows the server already filtered. A value the client compares must keep its meaning for as long as older builds run.

## 2026-11-17 — A mark that describes a row's state goes with that state in a trigger, not in each door that changes it: clearing it by hand at the two doors you know leaves every other path holding a mark its CHECK refuses (phone, 0479's «لم يُختر»)

0479 marks a quote a hire turned out: `applications.lost_to_hire_at`, set by the hire's rival UPDATE, held by the CHECK `lost_to_hire_at IS NULL OR status = 'rejected'`. The first version cleared the mark by hand in the two doors that send a quote back to waiting: the re-quote and the customer's decision. The gates found a third path in a test of another migration. An owner UPDATE moved a turned-out quote straight to `approved`, and it hit the new CHECK (23514) before the unique index the test was about (23505). So the test failed with the wrong code.

The fix is one `BEFORE UPDATE OF status` trigger. It clears the mark whenever the status leaves `rejected` and a mark is set, so every path that changes the status, known or not, carries the mark with it. The two hand-written clears were dropped. Two more things a new trigger owes, both found by the gates: an UPDATE-only trigger on a table the loader writes needs an excuse in `backend/etl/src/transitions.mjs`, with the counts in the four ETL test files and its body's md5 pinned; and `schema-audit.test.mjs` lists every function, so the trigger's function needs its line there.

## 2026-11-17 — A device sweep is as old as its build: before saying today's app opens a push on the right page, list what moved a route since the build and what the test database lacks against origin, and sweep those kinds again (general, the owner's end-to-end notifications ask)

On 16 and 17 November every kind of push was tapped on seven Android versions and on iOS, from builds of 28a31f79 against a local database at 0461. By that afternoon origin was at 076ed50e. d77877eb had sent a customer's offer news to a page of its own («العروض على هذا المشروع») instead of the project, and 0479 had made the hired contractor's «تم قبول عرضك» open a chat, a type and target pair nothing had tapped. The PASS lines still read as current, and neither change had been seen on a device. Finding this is cheap. `git log <build sha>..origin -- mobile-app/lib/logic/push mobile-app/lib/ui/pages/notifications_page.dart mobile-app/lib/data/models/notification_model.dart` names the app commits that moved a route. The test database's last migration, compared with origin's, names the server half. Move the database (forward, in place, so the fixtures stay), the API and both builds to origin's tip, then sweep those kinds again.

The same round had two more ways to be wrong. First, a landing test that matches a label as a substring cannot tell two pages apart when one page's words contain the other's. The offers page's title is inside the project page's button «عرض كل العروض على هذا المشروع», so its test also names a label that must be absent. Second, on a loaded machine a late push or a slow cold start reads as a wrong route. Before calling a FAIL a routing bug, look at the screenshot taken just after the read window: B16's showed «إعلاناتي», the right page, a few seconds late. Also check the time between the notice and the stand-in's receipt, which was 24 s at a load of 30, against a 20 s wait.

## 2026-11-18 — A fixture's wrong pick must be one the reader under test can see: row security shows a contractor their own hires alone, so a card read only as the contractor stayed right with the filter that picks the pair's hire removed (phone, milestones batch 2)

A project chat's top card reads the milestones of this pair's hire: `engagements e WHERE e.request_id = rq.id AND e.contractor_id = <the chat's contractor>` (core/src/chat.ts, cardSql). The test planted the wrong pick, an earlier hire of another contractor on the same project, un-hired, and read the card. The mutation round removed the contractor filter and the test stayed green. It read the card as the contractor, and `engagements_party` shows a contractor their own hires only, so for that reader the filter changed nothing. The customer sees every hire of their project. Read as the customer, the mutant hands a scalar subquery two rows and the read fails, which is what the test now does.

So when a fixture plants the wrong pick, check which readers row security lets see it, and read as one of them. A wrong pick the reader cannot see is not in the fixture at all.

## 2026-11-18 — A finder scoped by a key never matches the keyed widget itself: `findsNothing` on a keyed `Text` passes whatever the screen says

Milestones batch 3a's page tests read words through one helper, `find.descendant(of: find.byKey(k), matching: find.text(t))`, and nine of twelve went red at once: the words were on screen, and the finder found none. `find.descendant` searches BELOW the widget that carries the key and never the widget itself (`matchRoot` is false by default), and the page put its keys on the `Text` widgets themselves (a milestone's days, its sub-line, a sheet's heading, an error). Under `findsOneWidget` that fails loudly, which is how it was met. Under `findsNothing`, the shape of every «this reader is not told X» check, the same finder is green on any screen, the one that draws X included.

So a helper that scopes words by a key passes `matchRoot: true`, or the key goes on the container and the words below it. And every «nothing here» check has a CONTROL that finds the same words, through the same finder, where they ARE drawn.

## 2026-11-18 — A widget test's teardown that awaits a stream's `close()` can hang the whole run, and `--timeout` does not end it (phone, milestones batch 3b)

The chat cards' tests feed the room through a fake chat store whose window is a `StreamController` the test adds messages to, and each test's `addTearDown` closed every window with `await c.close()`. Twelve tests passed. Then one test ended a window itself, an error and then `close()`, the way a block ends a conversation, and went on to open two more rooms. The run stopped there: no failure and no output for more than ten minutes, with `--timeout 120s` given. Markers (`debugPrint`) showed that every step of the test body ran; only the teardown never returned. Closing the windows without awaiting (`unawaited(c.close())`) ended it, and the same test passed in two seconds.

The likely mechanism: `close()` answers a future that completes once the done event has reached the listener, and under the test's fake clock that delivery waits for a pump the teardown never gives. Whatever the mechanism, the run's own time limit did not end it.

So a widget test's teardown never awaits a `close()`, or anything else that waits on a delivery: close without awaiting. And when a run goes quiet, put markers in the test body before suspecting the code under test: the body may already be done.

## 2026-11-19 — A gate whose image can no longer be pulled must build it, not ask every push to remember a setting: the store gate now builds MinIO from source by itself (new-name session, the owner's «2-a»)

From 15 Nov, every push had to carry `STORE_IMAGE=mk-store-local:01ce918d`, because quay.io answers 401 for the pinned MinIO digest and the last cached copy had been deleted. A push that forgot the setting passed every other step and was refused at «object store build» half an hour in. The rename push 843e7678 was refused exactly there first.

`backend/api/scripts/store-dev-up.sh` now defaults to `mk-store-local:01ce918d`, and builds it from `backend/staging/Dockerfile.store` when the machine has no copy: minutes, from GitHub, with no build context, so `backend/staging`'s `.env` is never sent. `STORE_IMAGE` still overrides it. The setting from the 15 Nov entry above is no longer needed. Shown on all three paths: the copy present (test:store 10/10), the copy absent (`STORE_LOCAL_TAG` set to a throwaway tag was built and run), and an override (pulled as named; quay's 401 surfaced). A cleaning agent should still leave Docker images alone: the rebuild costs minutes and needs the network.

## 2026-11-19 — A seed written as upserts adds and renames, and never takes anything away: a question taken off a type stays declared on every database seeded before, until the seed deletes what the catalogue no longer has (pfields, batch 3b)

The reference seed, `backend/db/seeds/0010_reference.sql`, is all `INSERT … ON CONFLICT DO UPDATE`, and `deploy-staging.sh` applies it to the shared server whenever the file changed. Batch 3b took 70 property questions off their types: the BUILT block's «حالة العقار», COMMON's «عمر العقار» and «الخدمات الواصلة», and 67 keys such as «عدد أدوار المبنى» on a flat. Every test was green on a fresh test database, because those rows never existed there. On the shared server they would have stayed declared. The server would go on publishing a stored answer to them, and an edit would drop that answer as one the form cleared (core `keptSpecs`) instead of keeping it unseen: the opposite of batch 3a.

The fix: after its rows, the generator writes `DELETE FROM spec_fields WHERE catalogue = 'property' AND (owner_key, key) NOT IN (…the rows above…)`, in the seed's own transaction, for the property catalogue only (the listing and project catalogues belong to other lanes). `backend/db/test/0010_reference.test.mjs` plants rows as an older seed left them, then applies the seed: the property rows go, a listing row stays. A second test reads the seed's text and finds no other statement that deletes rows, and one update, which moves listing and project questions only (the next entry), so no advert's answer is touched.

So when a catalogue change REMOVES something, a test on a fresh database proves nothing about the shared server. Plant the old rows first, then apply the seed the way the deploy does. `property_types` and `property_type_offers` are not pruned yet; this time no type or offer was removed.

## 2026-11-19 — A row a seed keeps also keeps its ordinal: when the rows after it move up one, a deferred UNIQUE on the ordinal fails at COMMIT and rolls the whole seed back (pfields, the deploy of 18c8665d1)

The site's regeneration of the reference seed (d00c0fff0) dropped three questions from catalogues that keep what an older seed left: listing SUPPLY «vatIncluded» and «hasInvoice», and project EXECUTION «invoiceRequired». The upserts left those rows on the shared server at the ordinals they had. In EXECUTION, «contractorRequirements» moved up from 8 to 7, onto «invoiceRequired». `UNIQUE (catalogue, owner_key, ordinal)` is DEFERRABLE INITIALLY DEFERRED, so every statement ran and the clash surfaced only at COMMIT, taking the whole seed with it. The deploy stopped with migration 0490 applied, the old API still running and the old catalogue in the database. Every test was green: a fresh database has no old rows, and the re-run test applies the same seed twice.

The fix: after the property prune, the generator writes one UPDATE. It moves every listing and project question the seed no longer declares to 10000 + its rank among its block's kept rows, in the order they had. The next run leaves them there and does not write them again. `backend/db/test/0010_reference.test.mjs` plants the three as the server had them, with «contractorRequirements» one further down. It shows the seed without the UPDATE failing on that constraint, then the seed committing with the kept rows at 10001 and 10002 and every asked question at its seeded ordinal.

So when a catalogue drops a row that a seed keeps, plant the old row at the ordinal it had, with the rows after it one further down, and apply the seed. Every reference table with a deferred `UNIQUE (…, ordinal)` has this trap. Across all twelve versions of the seed, only `spec_fields` has ever dropped a row (19 Nov), so only it moves. The failed deploy left the server consistent: the seed is one transaction, and the deploy stopped before it switched the API.

## 2026-11-19 — An escape written into a file through an agent's file tool can arrive as the character it names: scan a new file for invisible code points before it is committed (pfields, batch 4)

Migration 0490's readers spell JavaScript's white-space set inside SQL E-strings, and the two case tables beside it spell their inputs in JSON strings, all written as `\u00a0`, `\u2028`, `\ufeff`, `\u202e` and so on. Read back code point by code point, 107 of them had arrived as the characters themselves, while `\t`, `\n`, `\u000b` and `\u0001` in the same strings stayed escapes. Nothing failed: inside an E-string or a JSON string a character and its escape are the same value, so every case passed, as parameter and as literal. What the files then held was no-break spaces, line separators, a byte-order mark, the noncharacter U+FFFF and bidi overrides, none of them visible in an editor or a diff, and an override reorders the text around it on screen.

So after writing a file whose strings name characters by escape, list what cannot be seen before committing it:

    perl -CSD -ne 'while (/([\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}\p{Co}\p{Cn}])/g) { next if $1 eq "\t" || $1 eq " " || $1 eq "\n"; printf "%s:%d U+%04X\n", $ARGV, $., ord $1 }' FILES

and write each one back as its escape. A test can only tell you the value is right; whether a reader can see it is a separate question.

## 2026-11-19 — A door closed to its usual caller is still every test's fixture: find the tests that call it before closing it (phone, A-a part 2, 0491)

0491 made `request_complete` (D6, «تم إنجاز المشروع») refuse while the hired contractor can answer: the project closes when both agree. Forty call sites in twenty-five test files called that door only to get a finished hire for what they tested next (a review, a takedown, a closed chat), so the one refusal broke all of them at once. A grep for the door's name across every test suite (`backend/db/test`, `backend/api/test`), before the guard was written, is what sized the batch.

How such a test now finishes a hire, by what it tests:

* **What follows a finished hire, not how it finished:** `backend/db/test/finish-as-history.mjs`, the door's writes made in ETL mode (in API tests, the same three statements on the owner's connection). They are the rows the customer's door wrote before 0491, and no notice, since the door's own body writes none. Never where the test proves a notice: in ETL mode every notice is skipped (AGENTS.md).
* **The production path while the contractor can answer:** the customer's close request in the hire's chat and the contractor's yes (`closedByBoth` in the review API tests and in 0389's db test). It writes cards into the pair's chat, so it does not suit a test whose cleanup later drops that chat: messages are a record and refuse deletion (`message_record`).
* **The customer's door itself:** suspend the contractor for the call, and restore them after. A suspended account is still written notices (0464 leaves out only the deleted), so what the door tells stays measured, and so do its own older rules (the old plan's two refusals).

Grep the door's wrapper and the seeds too, not only the SQL name in the two suites. The first grep looked for `request_complete`; core's wrapper is `completeRequest`, and the demo seed (`backend/db/seeds/demo/seed.mjs`) drives the doors as its people. Two callers were found only when the whole db suite ran on the rebased batch: 0448's S4 (through core) and the seed's two guest packs (`--full`, `--only`). Both now close by both through 0481, as the app does; the main seed's hires stay in ETL mode, which is history.

## 2026-11-19 — A pushing worktree with SOME node_modules links is a new worktree with none: the hook enters four packages, so all four need theirs (site lane)

The site's push of d00c0fff0 was refused at «backend/db build», 19 minutes in, with `ERR_MODULE_NOT_FOUND: Cannot find package 'pg'` from `backend/db/sql/preflight.mjs`. «backend/db tests» and «etl loader tests (db)» failed after it, and the API's db suite then ran against a database no migration had built. Nothing was wrong with the change. Its worktree linked `webapp/`, `backend/api/` and `backend/etl/` node_modules to the main checkout's, because those were what the site's own gates had needed, but not `backend/db/`'s. The hook enters `backend/db`, `backend/api` and `backend/etl` (and, since the same push, `webapp/` for every lane). `backend/core` has no dependencies.

Linking the main checkout's `backend/db/node_modules` (the lockfile was the same) fixed it, and the same sha passed every step 16 minutes later. Before a push from any worktree: `ls -d webapp/node_modules backend/{api,etl,db}/node_modules`, four lines or no push. Stopping the doomed step's own `node --test` (not the hook) let the hook end early and its EXIT trap remove `mk-pg-prepush` and `mk-store-prepush`.

## 2026-11-19 — A server's cap on a set the client builds is held to the largest set the client can build, in a test that reads both sides (pfields, batch 5)

Batch 4 capped one property `spec` filter at eight questions, in core's `SPEC_FILTER_MAX` and in `property_map_pins` alike, and tested the cap the usual way: eight accepted, nine refused. Both numbers were right, and the cap was wrong. A batch later, the app's drawer turned out to be able to apply ten filters at once (a villa, a duplex or a palace for rent), so the ninth tap would have turned the board into a 400 with nothing on screen to say why. No test on either side could see it: the server's tests held eight against nine, and the app's tests held its table against the catalogue. It was caught only because the app half was written by the same lane, with the server's number still in mind.

The cap is now twelve, and the app holds itself to it from both ends. `board_type_filters_test.dart` builds, for every type under every tab, the largest set the drawer can apply (every yes, every option, the largest step) and asserts it fits the server's key count and `spec` length. It also reads those two bounds from the server's own files (core's `SPEC_FILTER_MAX`, the migration's `NOT BETWEEN 1 AND n`, and `maxLength` on both routes), so raising a list on one side or lowering a cap on the other fails one test, in the push that does it.

So, when a server bounds something the client composes (keys, items, length), the client's maximum is a fact to compute, not a guess. Pin the computed maximum against the server's constant, read from the server's source rather than copied into the test.

## 2026-11-20 — Under row security, an enum's `<>` on a column with one value is estimated at no rows, so a partial index that says `x <> 'v'` looks free to every reader it is implied for (pfields, batch 4b, 0492)

G1, the property board, read as `mokawlon_app`, walked the moderators' history index whenever a filter narrowed it: a price, an area, a room count, a date, a type's own question. On 50,000 adverts that cost 3,825–145,314 buffers and 9–159 ms a page; after the fix it costs 403–708 and under a millisecond. 0480 had taken the map out of the same trap with a definer function, and 0490's header named G1 as next. The cause was one conjunct: 0425 wrote the «المنشورة» index as `deal_status <> 'closed'`.

Under row security the planner reads a column's statistics only through a leakproof operator, and an enum's `=` and `<>` are not. So `x = 'v'` is estimated at 1/ndistinct and `x <> 'v'` at 1 − 1/ndistinct. While every advert's deal is open, the column has one distinct value, and 1 − 1/1 is no rows. A partial index's predicate counts in its cost, so walking every approved advert cost one row. Once a filter left the planner expecting fewer rows than a page, walking and sorting beat the ordered read of the board's own index. The goods board (H1) met `listings_history_published` (`<> 'sold'`) the same way. 0480's «estimated at ONE row for 28,000» and the note in core's header («one distinct value estimates no rows») were this same fact, seen from the query's side.

The fix names the states as an equality list, `deal_status IN ('available', 'reserved')`, as 0207 did for the views. A list is never estimated below 1/ndistinct per value. The rows are the same while the enum holds exactly the open states and the done one, and `admin-completed-tab.db.test.ts` now holds both enums to that.

How to see it: EXPLAIN as the app role, on data where the column holds one value (`SELECT n_distinct FROM pg_stats WHERE tablename = … AND attname = …`). The owner reads the statistics and never meets it. A fixture with mixed states hides it too: that is how a 55,000-advert fixture with three deal states once found G1 fine.

What it does not fix: a filter whose operators are not leakproof (jsonb, numeric, `<@`) still runs after the policy, and never reaches an index. Every row of the slice then pays `account_is_live` before the filter can drop it: a type's own questions cost ~20,500 buffers over 6,000 villas for rent, and a price bound read against the sort ~17,500. A definer function fixes that, as 0480 did for the map, and it is G1's next batch.

## 2026-11-20 — A definer that runs a dynamic statement hides its plan, so write the statement in a function of its own that a test can plan (pfields, batch 4b-2, 0493)

`EXPLAIN` of a call to a plpgsql function that does `RETURN QUERY EXECUTE` shows one Function Scan. The inner plan is the thing the function exists for, and it is out of reach. The test database's owner is not a superuser, so `auto_explain` cannot be loaded. 0493 therefore splits G1's definer in two: `property_board_sql` writes the statement as text and reads no table, and only the owner may call it; `property_board_page` binds the caller and runs it. `property-board-page.db.test.ts` plans the text as the owner with `PREPARE` and `EXPLAIN EXECUTE`. Two details trip on the way:

- `EXPLAIN EXECUTE name($1, …)` refuses bound values («bind message supplies 20 parameters, but prepared statement "" requires 0»). A utility statement takes no parameters, so the values go in as literals (`escapeLiteral`), typed by the `PREPARE`.
- A prepared statement belongs to the session, not the transaction: `ROLLBACK` leaves it, and the next `PREPARE` of the same name fails. `DEALLOCATE` it in the `finally`, and only if it was made (there is no `DEALLOCATE IF EXISTS`).

And the test pins the page function's `USING` list as text, because the plan test binds the same values in the same order: a reordered `USING` would plan one statement and run another.

The same batch kept `listProperties` beside the new path, for a reason that will recur. A site test (`webapp/src/lib/__tests__/propertyCardsPostgres.test.ts`) pins the text and the parameters of the statement core's G1 sends. While the site lane is stopped, a backend change to that statement cannot ship. So the API's route moved to `propertyBoardPage`, the site kept `listProperties`, and the new path's test holds the two equal, text for text and page for page. The site's switch is outstanding work for the site lane.

## 2026-11-20 — A clause the planner cannot estimate is fixed by its form: ask the column, with the values a constant, not a sub-select (pfields, batch 4b-3, 0494)

0493 gave G1's definer the table's statistics, and a pool still cost 40,394 buffers against 308. 0490's `yes` was `jsonb_typeof(p.specs -> k) IN (…) AND (p.specs ->> k) = 'true'`: two conjuncts over a value taken out of specs, which no statistics describe, so the planner multiplied two default selectivities, expected one row of 30,000 and read every match to sort them. Statistics only help a clause they describe. `p.specs @> ANY(<the answers as one-key objects>)` asks the column itself, whose most common values and histogram the operator's estimator tests the constant against, and the GIN index on specs (0080, unused until then) can answer it.

Two traps on the way:

- A sub-select is not a constant. `= ANY(ARRAY(SELECT jsonb_array_elements_text($20 -> i -> 'values')))` is planned as an init plan, so even a definer that binds `$20` with `EXECUTE … USING` gives the planner nothing to estimate with. Build the array in an IMMUTABLE function of the bound values: the planner evaluates it while it plans, and the plan shows the array, which is what the test asserts (`db/test/0494_…`, `api/test/property-board-page.db.test.ts`).
- Replacing a definer drops its grants. bootstrap.sql's event trigger (`mokawlon_functions_not_public`) revokes EXECUTE from the app and the worker on every `CREATE FUNCTION` of a definer, `OR REPLACE` included, so `CREATE OR REPLACE property_map_pins` came out callable by nobody. Write the GRANT again beside the replacement. The test that caught it was a CONTROL (the served case), not a refusal.

And the estimate is still the whole table's: each type has its own questions, so an answer common among villas is rare in the table, and with two boolean functions estimated at a third each, a multiChoice option held by 1 in 20 villas is expected at 68 of 1,500. That case went 308 → 5,239 buffers. The containment's cost is bounded by the matches; the old clause's was bounded by the type's slice.

## 2026-11-20 — An operator with a fixed estimate picks one plan for every value: count first, then say the answer to the planner by the operator you write (pfields, batch 4b-4, 0495)

`point <@ box` is estimated by `contsel` at a fixed 0.1% of the table, whatever the box. So every viewport the map was given went through the GiST and read every pin in the box: over the Kingdom, 228,859 buffers / 366 ms at 74,150 adverts, against 4,013 for the map with no viewport. Expression statistics on `location[0]` and `location[1]` do estimate a box (within 1% per axis), but only as two ranges no index answers, and multiplied by the other filters' under-estimates they still chose the wrong read. What worked: count the box's pins through the GiST first (an index-only read, capped where the two reads cost the same, `sqrt(limit x every pin)`), and past the cap write the box with `<@@`, an operator on the same function (`on_pb`) with `RESTRICT = neqsel` and no operator class. The same question, so the same pins; the planner reads it as the map without a viewport, newest first.

Three traps:

- A fixture's coordinates must not come from one counter. `point(46.5 + (g % 1000)/2000, 24.5 + (g % 997)/2000)` puts every pin on one diagonal band, so a box either holds a stripe of it or nothing. Measure a viewport over clusters (`pfields/b4b4/fixture-cities.sql`).
- `enable_indexscan = off` turns off index-only scans too, so "switch off every other read" cannot isolate an index-only one. On a test database's empty table every index costs nothing and the planner picks any of them, so a plan assertion there says nothing. Assert the catalogue instead: the index's definition and `pg_index_column_has_property(..., 'returnable')`, beside the statement's own text.
- Never remove a dev-up container by hand before dev-up: `docker rm -f` without `-v` leaves its database volume behind. dev-up removes its container with `-v` itself.

What it leaves: a box crowded with other adverts where the filter's own are few is past the cap, so it is read in order and the order walks the whole filtered slice (961 → 34,186 buffers in the measured case). That is bounded by the slice, read once; the old read was bounded by the box.

## 2026-11-20 — A new project question reaches the server only with the seed; before it, the answer is dropped, not refused (pform, batch 3)

A project write passes its `specs` through core's `filterRequestSpecs`, which keeps a key only when the type's `spec_fields` rows declare it and a number only inside the declared range. Everything else is left out without an error, and the project posts. So a phone that asks a new question, or accepts a wider range, before the server has the seed posts the project and loses the answer silently: the customer sees the project published, and no contractor ever sees the length or the depth. Batch 2's message said the server "refuses" an unknown answer. It drops it, which is worse, because nothing on the phone shows it. The order that holds is push, deploy (the seed runs when its file changed, and the API restart clears `loadProjectCatalogue`'s once-per-process cache), then the phones. To check a new question before any phone has it, run the server's own filter over the new seed on a local database (`.git/mokawlon-2a/pform/b3/probe-filter.mjs`). Every new answer must be kept, and a mobile number typed into a number field, or another type's question, must be dropped.

## 2026-11-20 — A gate the planner cannot see into is asked of the newest rows only: the filters as a materialized CTE, and a second arm that reads on when the gates leave the first short (pfields, batch 4b-5, 0496)

The map without a viewport (the app's path) read every match for some filters: villas for rent with floors ≥ 3 cost 64,418 buffers / 66 ms for 501 pins. Its gates pass almost every advert: `account_is_live(owner)`, a type's declared bounds for rooms, baths and floors (a sub-select per row) and a multiChoice's published options. But `account_is_live` is a definer the planner cannot inline, so it is estimated at a third, the bounds' sub-select at another third, and a type's answers at the whole table's frequency. So the planner expected few matches, read all of them through a bitmap, asked the gates of each (10,050 times for floors ≥ 3) and sorted. 0496 keeps one statement: `WITH c AS MATERIALIZED (<the filters alone> ORDER BY posted_at DESC, id DESC LIMIT 2 x limit)`, then c's rows with the gates in that order, `UNION ALL` the same filters and gates after c's oldest row only when c held 2 x limit, then `LIMIT limit`. Floors ≥ 3: 6,548 buffers / 5.6 ms.

Three findings on the way:

- A CTE is filled only as far as it is read. When the first arm fills the limit, the outer LIMIT stops and c has read only those rows. When the first arm runs short it has read all of c, so the second arm's `(SELECT count(*) FROM c)` reads c's stored rows, not the table. The first prototype, a probe statement followed by a continuation, read the newest rows twice whenever the answer was short (2x).
- Leave the outer ORDER BY off a UNION ALL whose arms are already in order. A sort or a merge over the arms starts every arm at once (a merge reads each arm's first row), so the second arm's scan runs on every call. Append runs them one after the other, and here they are in order: the first arm's rows are newer than c's oldest row, the second arm's older.
- Fixing one wrong estimate shows the next. With `account_is_live` out of c, 0495's `<@@` (estimated at 0.995) was no longer multiplied by a third. A wide viewport with a filter that has its own index then got slower: a sale from 900,000 in Jeddah's box went 4,681 → 24,926 buffers. A fixed estimate is wrong for some box either way (10% made the Kingdom's villas furnished 3.6 → 20 ms). After removing one estimate, measure again every case the statement's other estimates decide.

How it is held: the shape cannot be seen in the answer. The gates back in c, an outer ORDER BY, or `>=` for the count all give the same pins, so `db/test/0496_…` pins the statement's text. Its parity test against 0495's statement counts, from the data, that each path ran: c full and the first arm short, c's oldest row a pin, a tie running across c's last row. On a few rows a shape can stay green without its path ever running.

## 2026-11-20 — A SQL function is written into the statement only with no sub-select in its body, and only when no argument that holds one fills a parameter it reads twice (pfields, batch 4b-6, 0497)

`spec_choices_published` (0490), the gate a multiChoice filter asks of every advert it finds, was two sub-selects over the answer's elements: 7-8 µs an advert. The planner never writes such a function into the statement (inline_function refuses any body with a sub-select), so every row paid the SQL-function executor and two small queries. Read whole instead (`v - options`, jsonb's `-` with a text[], is the answer less its options; published when that is empty or one written «أخرى»), it costs 2.2 µs where it is still called and about 0.2 µs where it is written in.

Two traps:

- An argument can stop the inlining too. The map and the board pass the options as `ARRAY(SELECT jsonb_array_elements_text(...))`, a sub-select, and the body reads `options` more than once, so the planner calls the function rather than copy a sub-select into every place. Core's `listProperties` binds them (`$n::text[]`), a value the planner holds, and there the same function is written in. Read `EXPLAIN (VERBOSE)` at each caller, not one.
- A faster form must answer every input the old one did. jsonb's `-` refuses a text[] of more than one dimension ("wrong number of array subscripts"), and 0490's `x = ANY(options)` lets every text answer through when a NULL is among the options. No caller builds either, but the new body hands both to 0490's reading, kept word for word as `spec_choices_published_each`. `o @> o` is false exactly when a NULL is in `o`, whatever its shape. 148,485 answer and list pairs on the fixture and 34,917 in the test, against 0490's two sub-selects written out as the oracle: no pair differs.

What it leaves: the board through `property_board_page` asks the gates of every match before it sorts, as the map did before 0496, so its first page of villas for rent with gas takes 14.5 ms (21.4 before this) where the site's in-process `listProperties` takes 2 ms.

## 2026-11-20 — A guard's WHEN on a BEFORE trigger reads the row the earlier BEFORE triggers made, and they fire in name order (pform, Nafath gate N1, 0498)

The Nafath gate asks the owner of a good, a property advert or a sponsored ad again when their edit sends it back to review. Nobody sets `status = 'pending'` in that edit: `<table>_publish`, a BEFORE trigger, turns any change to what the advert says into `pending`. Postgres fires the BEFORE triggers of one event in the order of their names, and a BEFORE trigger's WHEN is read just before that trigger runs, on the row as the earlier ones left it. So a guard named `listings_nafath` ('n' before 'p') reads the status the edit came with and lets the edit through. The same guard named `listings_republish_needs_nafath` ('r' after 'p') reads the `pending` and refuses it.

How it is held: `db/test/0498_…` asserts the order from `pg_trigger` (each `_republish_` guard sorts after its table's `_publish`). It also makes a real edit by an unverified owner, which must be refused and leave the row `pending` when a verified owner makes it. The rule: before a guard keys on a value another trigger writes, list the table's BEFORE triggers for that event, `SELECT tgname FROM pg_trigger WHERE tgrelid = 't'::regclass AND NOT tgisinternal ORDER BY tgname`, and name the guard to sort after the writer.

Three more from the same batch:

- A new trigger that fires on UPDATE and never on INSERT is the ETL's business too: `backend/etl` pins that set (loaders, verifiers, load-plans) and refuses one that `src/transitions.mjs` neither plans nor excuses, with the excused function's body pinned by md5. The db and api suites cannot see it. The hook refused this batch's first push for it: after a migration that adds a trigger, run `npm test` and `npm run test:db` in `backend/etl` too.
- A refusal raised with no CONSTRAINT name falls through every core constraint switch to a 500. Give the raise a name, and have the API answer it once, in the error handler, as `isSessionEnded` does. Then a door that forgets to catch it still gives the right answer (`isNafathRequired`, server.ts).
- `CREATE OR REPLACE` of a definer takes its grant back: the bootstrap's event trigger revokes every definer it sees made. `contractor_contacted` gained its Nafath question that way and needed its `GRANT … TO mokawlon_app` again in the same migration. schema-audit's list of the definers the app may execute is what notices the missing grant.

## 2026-11-20 — Two ranges on two columns are estimated as independent, so a box over a city alone in its longitudes and latitudes is estimated at its share squared (pfields, batch 4b-7, 0499)

The map writes a wide viewport as `<@@` (0495), estimated as keeping 99.5% of the rows, and since 0496 it reads the filters' newest 2 x limit rows first. With the box taken as almost everything, a sale from 900,000 in Jeddah's box walked most of the Kingdom's sale adverts to find the 583 the box holds (25,174 buffers), where the price index reads the filter's 3,600 (4,692). 0499 writes the box's two sides beside it (`p.location[0] BETWEEN west AND east AND p.location[1] BETWEEN south AND north`, which every point in the box is within) and gives each its own expression statistics.

Two things this taught:

- The planner multiplies the two sides. Jeddah's box (12,535 pins of 74,150) is estimated at 3,128, because its latitudes also hold Makkah's. Abha's (2,080) is estimated at 41: its longitudes and its latitudes each hold Abha and almost nothing else, so each side alone is right (1,863 and 1,756) and their product is Abha's share squared. Multivariate statistics do not help: an MCV list needs repeated values, and no two coordinates repeat. At the app's limit no case read more; at limits 50, 2 and 1, where Abha's box counts as wide, 33 of 630 cases read more (at most 4,569 buffers, the table read in order, from 2,730). Before you add a range to fix an estimate, print the estimate beside the real count for the boxes that matter: a box over one city, a box over a city that shares its latitudes, and a sub-city box.
- A test that runs ANALYZE inside its transaction leaves the row counts behind. ANALYZE samples the transaction's own inserts and writes `pg_class.reltuples` in place, which a ROLLBACK does not undo (the statistics rows themselves are rolled back). The map's cap reads `properties_geo`'s reltuples, and 0495's test refuses a database holding more than 2,500 pins. So the 0499 test runs ANALYZE again after its rollback.

## 2026-11-20 — A Future kept in a static outlives the widget test that started it, and every later test in the file waits on it (pform, Nafath gate N2)

The app's Nafath guard first read the switch through `NafathConfig.cached()`, which keeps the run's first read as one Future in a static. In a widget test file, the first test to reach a door started that read inside its own test. When that test ended before the read settled, the static still held the Future, and it never completed. Every later test in the file that reached a door waited on it until the test timed out: 54 failures across 10 screen files, none of them about Nafath. The guard now reads the switch at each ask (`NafathConfig.fetch()`, reached only by an account not verified), and a test hands it a gate through `NafathConfig.debugSource`, reset in `tearDown`.

The rule: before a widget reaches a cache held in a static, give the cache a seam that each test sets and resets, or do not cache.

## 2026-11-20 — A planted state that changed nothing makes a comparison pass over nothing planted (pfields, batch 4b-8, 0500)

To prove 0500's board gave the same pages as 0494's, a script compared the two functions over 1,200 cases with a state planted first. One state suspended half the owners: `UPDATE accounts SET suspended_at = now() … WHERE abs(hashtext(id::text)) % 10 < 5 AND legacy_phone NOT LIKE 'pf4b8-%'`. It updated no row. Almost every account has no `legacy_phone`, and `NULL NOT LIKE 'x'` is NULL, so the WHERE was never true. The comparison then ran every case over the fixture as it was, with no owner refused, and reported 1,200 of 1,200 the same: the second arm, which that state was there to reach, never ran. It was caught only because the script printed whether its owner caller's account was live, and the line said true where the state should have made it false. The same file's set hash also matched the run with no state at all.

The rule: a planted state prints what it changed before the cases run, as a control the state must flip (rows updated, a caller's account now refused). Write an exclusion on a nullable column as `coalesce(col, '') NOT LIKE …` or `col IS DISTINCT FROM …`.

## 2026-11-21 — The planner never reads a partial index's statistics, and under row security a BETWEEN over a column with statistics is estimated at one row (pfields, batch 4b-9, 0502)

To read a number range from an index, 0502's first prototype indexed `spec_number(specs -> 'streetWidth')` with a partial index (live adverts that answer the question). The board then read every range through it. For villas for rent with a street of 10 m or more, a range every villa is in, it sorted all 30,150 matches: 11,346 buffers, where walking the page's order reads 25. The estimate was the planner's guess for a range (half a percent) whatever the range, because selfuncs.c reads an index expression's statistics from non-partial indexes only («partial indexes probably don't reflect whole-relation statistics»). A statistics object on the expression gives the estimate as well, but it is rebuilt at every plan that reads the table, with the function inlined each time: 0.012 ms each, on every statement that reads properties. So the nine indexes went in whole, an entry for every row.

Then the site's board (core listProperties as mokawlon_app) went from 550 to 93,232 buffers for any street range. Under row security the planner may not read a statistic through an operator that is not leakproof, and numeric's are not. Once the expression has a statistic, each side of the BETWEEN is read as half the answered rows. The two sides together with the null fraction then come to nothing, which clauselist_selectivity takes for roundoff and sets to one row. A price range does the same there today, with or without 0502: villas for rent priced 1,000 to 5,000,000 are estimated at one row and read at 93,232 buffers. The site's fix is the one already on its list: read the board through propertyBoardPage, as the API does.

The rule: an index meant to change an estimate must be whole. Check its estimate (EXPLAIN's rows for a range no answer reaches and for one every answer is in) before its plans. A statistic added for one reader is read by every reader of the table, so measure the reader under row security too: there, a range over a column with statistics is estimated at one row.

## 2026-11-21 — A simulator's debug app can hold one of the hook's fixed ports, and 59e then reads its 403 (donelabel, offer sheet A2)

The push of an app-only change was refused at «store box, proxy in front (59e)»: nine of the API's store tests through
the proxy answered 403 for 200 («a signed GET reaches a private object …»), every step before it green. The same script,
run alone on the same tree with `STORE_PORT=55897 PROXY_PORT=55896`, passed 16 of 16. On the hook's own proxy port
something else was listening: `lsof -nP -iTCP:55496 -sTCP:LISTEN` named `Runner`, the Flutter app a peer had just
installed on one of the owner's iOS simulators. A debug build's Dart VM service listens on a random localhost port, a
simulator shares the Mac's network, and this launch drew 55496. The test's requests reached the VM service, which
refuses anything without its token: 403, read as a signature the store refused.

The rule: before a push, `lsof -nP -iTCP:55496 -iTCP:55497 -iTCP:55498 -iTCP:55499 -sTCP:LISTEN` must print nothing. If
it names a process you do not own, do not stop it (a simulator's app is the owner's): give 59e two free ports of your own
in the push's environment, `STORE_PORT=<free> PROXY_PORT=<free> git push …`, which the script reads and the hook passes
through; 59c's port (55498) and the database's (55499) are the hook's own and cannot be moved this way. A 403 from 59e on
a change that touched no server code is a port before it is a signature.

## 2026-11-21 — A page pumped again in the same tree keeps its State: what a fake answers next is never read, so pump an empty tree between (donelabel, offer sheet A1b)

A test of the offer sheet's draft changed what the fake quote store returns (the offer now has a round), pumped the
section again with a new cubit, opened the sheet, and expected the draft to be dropped. The sheet opened on the draft.
Nothing was wrong with the code. `tester.pumpWidget` over a tree of the same shape updates the elements in place: the
section's State survived, `initState` (where it reads the offer) did not run again, and its cubit, captured there, was
still the first one. The page compared the draft against the offer it had read first, the same one the draft was begun
over, so the draft was correctly kept. A test asserting the opposite (that the draft is kept after a change) would have
passed for the wrong reason.

The rule: a test that changes a fake's answer and expects a page to read it again pumps `const SizedBox()` first, so
every State is built anew, or drives the page's own way of reading again (its push, its return, its pull to refresh).
Assert what the page read (a field the new answer carries) before asserting what it did with it.

## 2026-11-21 — A bottom sheet's text is found on the page under it too: an absence check scopes to the sheet, with a control inside the scope (donelabel, offer sheet A3)

The price-talk sheet lost its days field, and the test asserted `find.textContaining('مدة التنفيذ')` finds nothing. It
found one: the contractor's offer card, under the sheet, says its own period «مدة التنفيذ …». A uniqueness check on a
milestone's name (`find.text('الحفر')`, one widget) failed the same way, because the card lists the milestones too. A
modal bottom sheet is a route over the page, and the page stays in the tree: every finder that is not scoped reads both.
Here the failures were loud. An absence check written over a fixture whose card happened NOT to carry the words would have
passed whether the sheet drew them or not, a vacuous pass hidden behind an unrelated fixture.

The rule: a check of what a sheet shows, or does not, scopes to the sheet (`find.descendant(of: <the sheet's own scroll
view, found as the nearest ancestor of one of its fields>, matching: …)`), and the same scope holds a positive control (a
label the sheet always draws), so an empty scope cannot pass the absence check for it.

## 2026-11-21 — Grouping lengthens what a field holds: a box sized for the raw digits clips the grouped ones on a small phone (donelabel, offer sheet A3 follow-up)

A3 gave the price talk's amounts the offer sheet's GroupedDigitsFormatter, so «1250000» became «1,250,000» as it is typed.
The re-split's amount box sat beside the milestone's name, two fifths of the row, and the widget tests passed: a test face
draws every glyph as a square of the font's size, so a string that fits there says nothing about the phone's Arabic face.
Drawn in Noto Naskh Arabic UI at 360 px (x2), the box cut «1,250,000» to «1,250,00…»; at text x1.3 every amount ran into
«ريال». The digits had not changed; the separators added two characters to every million, and the box had no room left.

The rule: a change that lengthens what a field holds (grouping, a currency word, a longer unit, a translated label) is
drawn in the phone's own face before it is pushed, at 360 px and at text x1.3, the longest value the field accepts typed
into it (phone/offer-a3-render/tools/ holds the three render tests; the memory file render-a-screen-in-the-phones-face.md
says how). A fit claim comes from that render, never from a widget test.

## 2026-11-21 — A plan is done when each of its items is checked against origin, not when its batch list is pushed (donelabel, offer sheet plan)

Every batch of the offer-sheet plan's §10 was pushed, deployed where it had a server half, and installed, and the reply
said nothing in the plan was open. Asked «did you do the whole plan end to end», a sweep of the plan's own items against
origin's tree found three that no batch had carried: §9's device walk (the ledger itself said «NOT DONE» for A1 and A2,
and nothing after), §14.10's Riyadh day for the chat's own milestone sheet (a correction in the final check, never in any
batch's build notes), and three of §8's cases tested only as rules, not on the sheet. The batch list was complete; the
plan was not. A plan's corrections, proof section and case list live outside its batch list, and a «done» read off the
batch list never meets them.

The rule: before saying a plan is done, sweep every item of it (each section, each correction, each case, the proof
section) against origin's tree: a scripted `git grep -F` of each item's sentence, column or test title, every miss read by
hand (.git/mokawlon-2a/phone/plan-check/check.py is one), and the ledger's own NOT DONE lines. What the sweep does not find
is said in the reply as not done.

## 2026-11-22 — A toast that looks cut by the page is first a toast caught mid-animation: record the screen before calling it a drawing-order bug (donelabel, the offer walk's F1)

During the offer sheet's device walk, two screenshots of the welcome screen showed the red sign-in error toast cut off
where the logo began, its words unreadable, and it was written down as a finding: «a welcome-screen error toast drawn
partly under the logo». Reproduced on the same emulator with no server answering, a twelve-second screen recording cut
into quarter-second frames showed the toast whole, above the logo, for about three and a half seconds.
flutter_styled_toast opens and closes every toast with a 400 ms size animation that clips it from the bottom, and on a
software-rendered emulator both screenshots had landed inside it. The cut line was at a different height in each shot,
which a widget drawn over the toast would not do.

The rule: before filing a drawing-order or clipping defect from screenshots, record the screen
(`adb shell screenrecord --time-limit 12 /sdcard/x.mp4`) and look at its frames
(`ffmpeg -i x.mp4 -vf "fps=4,crop=…,tile=4x6"`). A cut that moves from frame to frame is an animation; one that holds
is a finding.

## 2026-11-22 — Closing a picker hands the focus back to the field that held it: unfocus the field before a picker opens, not its scope (donelabel, the offer walk's F2)

In the offer sheet, a day picked just after an amount was typed raised that amount's keyboard again as the picker
closed, over the sheet, hiding the day just picked; the chat's milestone sheet did the same. A route that pops hands the
focus back to the route under it, and that route's scope gives it to the last field focused in it, even when the
keyboard had been put away with BACK. `FocusManager.instance.primaryFocus?.unfocus()` before `showDatePicker` takes the
field out of its scope's history, so nothing takes the focus back (1e18f6ba2). The usual keyboard-dismiss idiom,
`FocusScope.of(context).unfocus()`, does not: it moves the focus off the scope but leaves the field in the scope's
history, and the mutant that used it was killed by the same test.

The rule: a sheet with typed fields and a picker unfocuses the focused field (`primaryFocus`) before the picker opens.
Test it after a control arm (the field holds the focus and `tester.testTextInput.isVisible` is true): after «تم», no
`EditableText` holds the focus and `tester.testTextInput.isVisible` is false.

## 2026-11-22 — A fit test measures the text size of whichever test first read the app's styles, and a text cut off by its box raises nothing: pin the style, and hold the paragraph to the height its lines need (donelabel, the hire question's late-start sentence)

The hire question («قبول المقاول») grew a sentence for an offer whose start has passed (df21c3a70), and a test measured its
longest form (milestones, the dates moving, the other offers declined) in a 360x640 window in the app's own font. Run
alone it passed at text 1.0, 1.3 and 2.0; in the full suite it failed at 2.0. `MyStyles`' styles are static fields
(`static TextStyle textsmall = TextStyle(fontSize: 15.r, …)`), computed once, at the first read in the run, from the
screen ScreenUtil has then. Alone, the test's own 360x640 window read it first: 12 px, and the question needed 340 px
of lines. In its file an earlier test at 400x900 had read it: 15 px, and the question needed 559 px where the dialog had
432. A phone does the same: the app keeps the size of the first screen it drew, so a window that shrinks later (split
screen) keeps the larger text.

What was cut raised nothing. An `AlertDialog` that is not `scrollable` gives its content the height that is left, and a
`Text` with no `maxLines` laid out shorter than its lines stops drawing them: 432 px drawn of 559 at text 2.0, the
test's own `tester.takeException()` check passing before its height check failed. With the question made eight
sentences long on purpose, 439.8 of 462.0 at 1.3 and 440.0 of 1054.0 at 2.0: `takeException()` null and
`didExceedMaxLines` false at both. `find.text` finds a cut text, as the 2026-11-15 entry says, and `didExceedMaxLines`
speaks only for a text that sets `maxLines` or an ellipsis, as that entry's pill did.

The rule: a fit test pins the styles it measures (`MyStyles.textsmall = style.copyWith(fontSize: 15)`, put back in a
`tearDown`), so its result does not hang on the tests before it, and pins them at their largest; an «it all shows» check
of a text in a bounded box holds `p.size.height >= p.getMaxIntrinsicHeight(p.size.width) - 0.5`, `p` its
`RenderParagraph`, in the phone's own font, each text size a test of its own (the 2026-11-15 entry); and a dialog whose
text can outgrow a small window is `scrollable: true`, its answers staying on the screen under it (the hire question,
df21c3a70; mobile-app/test/price_talks_test.dart, «THE LONGEST HIRE QUESTION CAN BE READ WHOLE ON A SMALL SCREEN»).

## 2026-11-22 — A picture that "differs between two phones" may be no picture at all: read the server's address first, and a stock picture is a claim about who someone is (fixD, the path walk's item 13)

The walk found «Mikael 2's photo differs between the two phones»: his own «حسابي» on one iPhone drew a cartoon worker
with plans, and the customer's offers on the Android drew a smiling man in a white thobe, so one side looked stale. The
plan's first suspect was a cached image under an unchanged address. It could not be: every upload is signed under a
fresh uuidv7 (`upload_sign`, 0295), so a changed photo is a changed address, and the disk cache never has a stale copy
of anything. The server answered the question in one read: the public contractor directory and his public profile both
gave `imageUrl` empty. He had no photo. Each phone drew a stock picture in its place, and they were different ones: the
profile header picks by role (`const.png` for a contractor), while the offers card named `owner1.png`, the CUSTOMER's
picture (the welcome screen's two roles), for every contractor. Two stock pictures for one person read exactly like an
old photo and a new one.

The rule: before blaming a cache for two pictures of one person, read the address the server gives each screen (a
guest-readable door is enough; here `/contractors` and `/profiles/by-contractor/<slug>`); an empty one means the
pictures are the app's own. A stock picture says who someone is, so it is chosen in one place by role
(`personPictureAsset` in `lib/ui/widgets/home/remote_image.dart`), and a pin (`test/person_picture_by_role_test.dart`)
refuses any page that names either picture's file, and any contractor avatar that draws without the contractor's.

## 2026-11-22 — A coalesced notice stands for its window only until it is read: a return to the queue is told on its own (fixB, pathwalk item 5, 0507)

The moderators' doorbells (0290, 0298, 0373) write one notice per moderator per kind per quarter hour, and «told already»
asks only whether a notice of that title EXISTS in the window. On the live server, 22 Nov, a moderator refused a project,
read the inbox, and the customer resubmitted it inside the same quarter hour: the digest he had already read stood for
the resubmission, so nothing new reached the inbox, no push went out, and the open «مراجعة المشاريع» (which reads again
on every push) stayed «لا توجد مشاريع بانتظار المراجعة» until he pulled it. A property the same (F32). Every test of the
digest had cleared the inbox first (`fresh()`, `forget()`), so «is the moderator told?» was only ever asked with no
digest in the window, and never after a read.

The coalescing was there for a by-system notice no push meter can count (0290: a stranger filing in numbers). A return to
the queue does not need it: each one follows a decision on that item (an approval, a refusal, an ended run), so the
moderators hear of it at most once per decision. 0507 tells every return on its own, naming the item, unread, opening the
queue; a new submission stays on the digest. A verification counts only after a MODERATOR's decision (`decided_by`): the
format check's own refusal is one the submitter can repeat at will.

The rule: a «told already» check is tested with the earlier notice READ and still inside the window, the case it exists
to swallow, not only with an empty inbox; and before coalescing a notice, name what bounds its writer. If something
other than the coalescing bounds it, the coalescing only hides news (backend/db/test/0507_*.test.mjs, «THE WALK»;
backend/api/test/resubmission-tells-moderators.db.test.ts).

The owner then took the other half the same way (23 Nov 2026, «alert again»; 0509): a NEW submission rides the quarter
hour's digest only while that moderator has not read it. Read, the next arrival writes a fresh unread notice, which the
ones after it ride. The bound is the moderator's own reading: at most one notice per kind per read. `read` is checked on
the few rows the index finds, not added to the partial index's predicate, which would make every «mark read» of any
notice a non-HOT update (backend/db/test/0509_*.test.mjs; backend/api/test/digest-read-tells-again.db.test.ts).

## 2026-11-23 — A rule that closes a door turns every test that used the door as SETUP red, and the red is not the rule's: rewrite each to what it was testing, never to the new answer alone (offrw, 0510)

0510 closed the re-file door for a refused or a withdrawn offer (the owner, 23 Nov 2026). Its own tests were a few lines.
What went red was twelve other files that used «withdraw, then re-file» or «refuse, then re-file» as a way to GET
somewhere: a pending quote again (0489's talk tests), a withdrawal budget to exhaust (0307: four withdraw-and-re-file
turns), a re-file to race against an account's deletion (0444's W9), a sheet whose draft a withdrawal should drop (the
app's offer draft test), a card to measure on a small phone. Each red says «the door refused», which is true and is not
what the test was about. Flipping each assertion to the new refusal makes the suite green and quietly deletes what it
held: the budget, the race, the draft. So each was read for its PURPOSE first: a setup that needed a pending quote again
uses the customer's own reconsidering (application_decide rejected -> pending, which 0510 keeps) or a fresh quote; a
property the door can no longer reach (four withdrawals of one quote) moves to the layer that still reaches it (the
database suite calls the metered door directly) and the API test says why; and a case the product no longer has (a
withdrawn offer's draft) is removed with a line saying where its replacement is held. The same day, a lazy `ListView`
whose card grew (the customer's card now draws its whole path) left a button past the list's built extent, and
`tester.ensureVisible` on it threw «Bad state: No element»: a finder for a child the list has not built is empty, not
off-screen. `tester.scrollUntilVisible(finder, delta, scrollable: …)` first, then `ensureVisible`
(mobile-app/test/accepted_offer_test.dart, «ON A SMALL PHONE WITH LARGE TEXT»).

## 2026-11-23 — A lock cycle rules out one placement of a lock, not the lock: read a row unlocked only after trying the other doors' order, and check the claim about "every closing door" door by door (offrw, 0510 request_invite)

0510 first read the contractor's quote WITHOUT a lock, in the invitation door, because a FOR SHARE on it would cycle with
application_decide (project FOR UPDATE, then the quote) once the invitation's insert waited on the project through its key.
That ruled out only one placement: the quote locked BEFORE the project. The comment then said every door that closes a
quote locks its project first, so the race left was an instant. Both were wrong: a withdrawal (0307) locks the quote alone,
never the project, so an invitation read the quote pending, the withdrawal committed, and the invitation went through
anyway; and a refusal's window was its whole transaction, since the invitation waited at its insert and then invited. The
fix is the other doors' own order, project then quote: the project FOR KEY SHARE (the lock the insert takes anyway, taken
first), read again under it, then the quote FOR SHARE. Found by the batch's review, which listed each closer's locks.

The rule: before reading a row unlocked to dodge a cycle, write down the lock order of every door that writes it, by
reading each door (here: decide, the withdrawal, the price talk, the hire trigger, an account that leaves), and take the
lock in that order; a claim about "the doors that close it" names them. A race test MAKES the overlap and PROVES it (the
second door seen queued in `pg_locks`, not granted, and on which table) before the first commits, for each closer and for
the other order too (backend/db/test/0510_*.test.mjs, «I (the race)»).

## 2026-11-23 — A row of a list is a card, and a page that draws a card shows a fraction of what the publisher typed (fixG, pathwalk items 18 and 20)

On the live server (22 Nov) the owner's own property page, opened from «عقاراتي», had no description, no specs, no
district, no «قابل للتفاوض» and one photograph, while the buyer's page of the same ad had them all. «عقاراتي»'s row (MY_PROPERTY)
is a list row: it carries the fields a card needs. Only the board's rows were marked `isCard`, so the page drew the owner's
row as if it were the advert. The viewer's page also lacked the area (typed at the top of «المواصفات», stored in `area`, not
in `specs`), said «عمر العقار 0 سنة» and printed «4722» for a number of thousands. Every test of the page had been written
with a whole advert in hand, so «the page draws what the form asked» was only ever asked of data that had everything.

The rules: a list row that is not the advert is a card (`isCard: true`), whoever reads it, and the page it opens reads the
advert whole — by the owner's own door first when it is theirs; and «every field the form asks is on the page» is held by a
walk of the CATALOGUE (every type under every offer, each question answered with a value that can be told by its words),
not by a handful of fixtures: `test/property_page_fields_test.dart`. The words live in one pure builder
(`lib/data/properties/property_facts.dart`), so a question added to a type is on its page the day it is asked.

### A sha of nine digits in a message is a phone number to the push scan, and a fixture phone must be a declared one

The hook's «numbers in the pushed range» reads a nine-digit run in a COMMIT MESSAGE or a comment as a phone number: a git sha prefix
that happened to be all digits refused a push. Name a commit in words, or by a sha with a letter in it. A fixture phone number in a
NEW test must be one already in `backend/etl/fixtures/known-numbers.txt` (the national number, without the country code): pick one
declared there, never invent one; an invented one refused the same push. Removing it in a later commit does not help, because the
scan reads every commit of the range, so the commit that added it has to be rewritten (and only over YOUR unpushed range).

### A test that must tell `context.select` from `context.watch` counts the button's own rebuilds, after pumping twice

It cannot ask the element's `dirty` flag between the emit and the pump (the provider scope marks its dependents inside the frame).
Count the button's own rebuilds with `debugOnRebuildDirtyWidget` after pumping, and pump TWICE after an emit: the cubit's stream is
asynchronous, so one pump sees nothing yet.

### A held control needs a timeout of its own

The ownership hold (a heart or a takedown kept off a page until the server has said whose item it is) must not outlive its
question: the client's request timeout is 20 s, 40 s with a token refresh, so a hold that ended only with the answer would leave a
stranger's advert without its heart for that long on a dead or hanging network. The hold ends by the answer or by its own, much
shorter limit (`kOwnHoldFor`, three seconds, in `lib/ui/widgets/own_hold.dart`), after which the page draws as for a stranger's, and
a late «it is yours» hides the controls again.

### Edit Arabic in byte mode: `perl -CSD -Mutf8` with a value from the environment double-encodes it

A one-line edit that took its Arabic replacement from an environment variable, with `perl -CSD -Mutf8`, wrote every letter twice
encoded: the shell hands perl bytes, `-Mutf8` and `-CSD` then treat them as characters and encode them again, and the file reads as
mojibake. Edit in byte mode (`perl -pi -e`, no `-C`, no `-Mutf8`): the bytes in are the bytes out. After any scripted edit of an
Arabic file, read the changed lines back before committing.

### Scan a range before handing it to the lane that pushes it

`node backend/etl/scripts/scan-pushed-range.mjs` answers what a PUSH will put into the history, not what the tip holds, and the hook
runs it only at the push. A lane that builds a range for another lane to push (the site's half of an app change, picked onto the
app's branch) runs it on that range first: revs as arguments (`<what origin has>..<the range's tip>`), or `--stdin` with the hook's
own lines. Otherwise the refusal comes at the moment of the push, with the lane that could have fixed it gone.

### A chunk that failed to load is not drawn again by pressing again: on the shipped site it is «cannot draw»

The site's Next 16 (Turbopack) never fetches a chunk again once it has failed, so a dynamic `import()` that rejected rejects the
same way on every later press. «Retry the import on the next press» therefore does nothing in the shipped site, and a unit test that
re-mocks the module (`vi.doMock`) and imports it again proves nothing about the runtime: it passes on a mock that the real loader
never behaves like. Design the control for the failure that will happen: a chunk that failed ends what needed it for the page
(say so, draw the fallback), and test THAT.

## 2026-11-23 — A definer that writes and then refuses is atomic only if it says so: wrap the writes in a sub-block, and a meter taken inside is given back with them (offrw B0, 0511 request_replace)

`request_replace` inserts the new project, its trades and photographs, then asks the photograph door, which may refuse. A refusal that is only a RETURNED outcome
leaves everything before it written, and the caller's SAVEPOINT is what rolls it back — which a test calling the definer directly, and any later caller, does not have.
The door's body after the checks is a `BEGIN … EXCEPTION` block: each refusal is `RAISE … USING ERRCODE = 'MK001', DETAIL = '<outcome>'` and the handler answers it by name, so
the sub-transaction rolls back the row, the trades, the notice the INSERT trigger wrote AND the `rate_limit_take` it took before them (a refused replace is not charged:
DB-REPLACE-METER makes three refused calls and then four replacements pass a four-an-hour meter, which only holds if the take came back). A unique violation is re-raised
unless it is the link's own key (`requests_replaces_key` is an answer, `requests_slug_key` is core's to retry).

The rule: a definer that returns an outcome after a write owns the rollback; test it by calling it as the app role with no savepoint around it and counting rows, notices and meter
rows afterwards. A raise meant for the caller still needs a CONSTRAINT name; a raise meant for the definer's own handler does not leave it.

Three smaller ones from the same batch. (1) The site's tests fake `tx` by the TEXT of a core statement: editing `myRequestById` for a read the offers and plan pages never need broke
15 of their tests; the statement stays and the new read is its own function (`myRequestOrTakedownById`) — grep webapp for a core function's name before changing its SQL
(the propertyCardsPostgres lesson again). (2) Stopping a core call to a definer makes schema-audit's «declared, and no writer calls them any more» list fail for it; take the name out
of that list with the reason. (3) `dart format` on a file you edit rewrites it (455 lines of someone else's layout): revert and make the edits without it; BSD `sed -i` needs `''`.

## 2026-11-24 — A lock written as a plain query does nothing when row security hides the row from the role that runs it; and a plan's «payload» is a column the table may not have (offrw B1, 0512)

Two things the plan said and the database did not.

(1) **The first-send deadlock fix, as written, locked nothing.** The plan (H-5) said: before the INSERT, take the caller's account `FOR SHARE`, then `requests … FOR UPDATE`, from core. As the contractor, on someone else's published project, that SELECT
returns NO ROW and takes no lock: `requests_own` is a `FOR ALL` policy on the customer's own rows, and `SELECT … FOR UPDATE` (and `FOR SHARE`) must pass the UPDATE policy's USING as well as the SELECT policy's (measured as the
app role on a fresh container: the project is visible, `FOR UPDATE` and `FOR SHARE` each count 0, the caller's own account `FOR SHARE` counts 1). The fix would have shipped green: two first sends still deadlocked, and a test that only
asserts «the code ran the query» passes. The lock is a lock-only definer, `quote_send_lock(request)` (0512), which takes the account `FOR SHARE` and then the project `FOR UPDATE` as the owner, only for a project that takes offers
and is not the caller's own; the tests prove the ORDER with a third connection that holds each row in turn (the sender must already hold the account while it waits for a project, and must hold nothing of the project while it waits
for an account) and prove the whole path with two HTTP first sends released together. **Measure a lock as the role that will take it, and test it by making the overlap and reading `pg_locks`.**

(2) **«The notice carries the offer's id in its payload» had no payload to carry it.** `notifications` has `target_id` (the PROJECT, which every client opens as one), `opens`, `legacy_target`, and no payload; the push reads `targetId`
from it. The offer's id is `notifications.application_id` (nullable, no key, no index, granted to the app by name: a new column is granted nothing, 0308), written by the definer that writes the notice, published as `applicationId`
on K1 and K3. A later batch's offer notice sets it the same way. **Read the table the sender writes before you write the sender (the payload's keys are its reader's set).**

Smaller, from the same batch. (3) A definer that RAISES for every refusal is atomic by itself (the statement aborts; the caller's savepoint takes the writes back), so the sub-block of the 2026-11-23 lesson is for a definer that RETURNS
an outcome after writing; `application_round` raises, and its amounts are written after every check and read back by the sum check, so a refusal after the write takes them with it (0512 test: a refused counter leaves the old amounts).
(4) A test that proves «written after the lock» needs the lock held, a sleep, and the release instant read from the clock, then `at >= release`: with `now()` in the INSERT the transaction's start is earlier than the release and the
test fails, which is how the mutant is shown to fire (0512 AT). (5) Core's belt-and-braces drop of a decline's price and lists before the call is an EQUIVALENT mutant (the door ignores them too): the test of the rule is at the
door (H2), and the core line is only the second layer; do not count a mutant there as a kill.

## 2026-11-24 — A counter kept on the project's row by a trigger on the offers' status deadlocks every door that takes the project first, because two writers of that status take only the quote (offrw B4a, 0513)

The plan asked for `requests.pending_offers_count`, «maintained by a trigger on every `applications` status change (+1 on pending, −1 when it leaves pending), backfilled, the loader sets it after load», and said to
check what the counter's UPDATE on `requests` wakes (none may write `applications`). That check was the wrong half. **The trigger's UPDATE takes the PROJECT's row lock, and it fires inside whatever statement changed the
status, so it takes the project AFTER the quote.** Two writers of the status hold only the quote: `application_withdraw` (0307: «never waits for a project while holding the quote, so no cycle», the sweep B1's review made)
and `account_delete`'s one statement over every pending quote of the leaver (0428 … 0454, six hundred lines restated five times). Every door built in the last two batches takes the project, then the quote (the round, the hire,
the refusal, the three of 0513). A withdrawal holds its quote and waits for the project; a refusal holds the project and waits for the quote: 40P01, a 500 (measured, `offrw-plan/b4/probe-pending-count-deadlock.out`: with the
trigger the withdrawal is done and the refusal dies of `deadlock detected`; the control, the same fixtures without the trigger, ends in a named refusal). A DEFERRED trigger does not cure it (the project row is still taken at
commit while the other door holds it and waits for the quote); only a counter on a row nobody locks first, updated last, or every writer taking the project first, does.

What 0513 did instead: **`pendingOffersCount` is counted** by `pendingOffersOf` (core/src/application-read.ts: `SELECT a.request_id, count(*) FROM applications a JOIN requests r ON r.id = a.request_id AND r.status = 'open' WHERE a.request_id = ANY($1) AND a.status = 'pending' GROUP BY a.request_id`, one query
for the page, which D9 and D10 call beside their readers; a CLOSED project reads 0, the review's LOW-5). The plan is MEASURED, not the one a comment once claimed: as the app's role (row security on) a 50-project page with 200 pending offers each reads
`applications_request_id_contractor_id_key` through a Bitmap Heap Scan and filters the status on the heap (6.9-8.7 ms, 482 buffers, 60,000 offers); the owner's plan, with no row security, is an Index Only Scan on `applications_for_request` (1.7 ms). Read the plan the ROLE gets. Nothing to maintain, backfill,
load, or go stale, and no writer's lock order changes. It is a function of its own and the route composes it, NOT a column in `MY_COLUMNS`: the site's tests fake core's statements by their text and one of them asserts that no
`FROM applications` statement is made for a taken-down project (`takenDownRead.test.ts`) and the owner's one-row read carries a typed `MyRequest` the site's fixtures build. The offers' steps (`changes`) ARE in the readers
(the plan's L-5, and `quote-read.db.test.ts` holds core and the route to one shape), so the two site tests that count a page's statements move with it (offrw-plan/B4A-SITE-HALF.md); the count is the one new field with a lighter touch.
The site adopts it beside its «مشاريعي» (B2+B5). The house habit «counters are maintained, never counted» is about not counting a collection to learn its size on a hot path; here the question is one project's pending offers, bounded by the offers a
project gets, and the maintained form costs a lock order the schema does not have. If the count ever matters, restate `application_withdraw` and `account_delete` to take the project first (one test per writer, both orders),
then keep it.

The rule: **before a trigger UPDATEs a parent row, list every writer of the column it watches and the lock each takes first; a writer that holds only the child is a cycle with every door that takes the parent first.**
The probe is twenty lines (a scratch database from the template, a trigger with a `pg_sleep` to widen the window, two sessions in the two orders); make it before building the counter, not after the review.

## 2026-11-24 — A merge that DELETES the row it empties destroys the evidence it was keeping; the bound on a log counts the hidden rows too; and a check on the SET of amounts passes a swap (offrw B4a, 0513 review)

Three defects in one door, found by running the three probes the review wrote (`offrw-plan/b4-review/`, re-run as red controls in `offrw-plan/b4fix/`):

1. **«A→B→A» deleted the step that carried B.** A details save that merges into the latest step and cancels its last field «deleted the emptied row» (case 5.5), and with it the only copy of B: a message the customer had read for ten minutes, withdrawn before a report
   could be filed. The notice says «عدّل … رسالة عرضه» and never says what. **When a merge may drop a row a person could have read, the row is HIDDEN, never deleted** (`offer_changes.void`, a row policy `NOT void` for the parties, `AND NOT void` in the party-facing reader), **and every message written is
   appended to a record of its own** (`offer_message_log`, one SELECT policy, `app_is_moderator()`): column grants cannot tell a moderator from a party, because both are `mokawlon_app`. A test names every role (customer, contractor, a rival, a stranger, a deleted party) and asks each for the rows by name, the whole table, and by filter; and a
   catalogue test pins that no view and no function but the writing door names the record.
2. **A hidden row is still a row.** The twenty-details cap counts the void ones (otherwise six change-and-change-back cycles a day grow the log without bound), the ordinals skip, and the new record has its own bound (60: five days of the meter's twelve a day), **refusing the next write rather than overwriting the evidence**. The meter still counts every save.
3. **«The same multiset of amounts» is a check that passes a swap.** Where the price stands the milestones' amounts are the talk's; comparing the sorted lists lets 120000/80000 become 80000/120000. Compare **per key**, and write the STORED list with only the new dates, so nothing else the caller sent can ride in. A call that does no more than its name says should hand back the stored rows, not the caller's.

Also from the same review: a once-door is once by its ROW, not by the columns it looks at (a re-file put the price back to zero and the door ran twice, spending an ordinal the cap's arithmetic did not have); a CHECK that is meant to be unreachable still gets a name core maps; a Nafath question belongs in the database helper too (core's check alone is a door that a second caller does not have); and a comment that names an index must name the plan the ROLE gets under row security.

## 2026-11-24 — A refusal of the app role says nothing about WHICH layer refused it; test a trigger as the owner carrying the identity; a row written in a savepoint carries the subtransaction in `xmin`; a meter's scope is letters and underscores (offrw B4b, 0514)

Three things that cost a round each, and would cost the next batch the same:

1. **«The customer is refused» is 42501 from more than one layer, and a test that does not read which one passes with the layer you meant deleted.** The exemption in `trg_proposed_stages_offer` is for a DEFINER run by the customer, and the forgery test first tried it as the app role: it stayed green with the exemption widened to anything (mutant S9 survived the first round), because it could not tell the layers apart. Measured afterwards (the review of 0514, LOW-5, `offrw-plan/b4b-review/probe-D-app-role-reaches-trigger.out`): row security does NOT keep a customer out of his contractor's milestones (`proposed_stages_party` is `FOR ALL` and admits both parties); the column grants stop only `ends_on` («permission denied for table proposed_stages»); for every other column (title, amount, note, `duration_days`, ordinal, key) and for INSERT and DELETE the app role's own write REACHES the trigger and is stopped by its sentence, so **the trigger is the only guard there**. Read the MESSAGE of the refusal, not the code (the test asserts «permission denied» for `ends_on` and the trigger's sentence for the rest), and **test a trigger as the table's owner carrying the user's identity** (`set_config('app.account_id', …)` on the owner connection, in a transaction), which is what a definer that wrote the table for that user is; that is where the exemption's own cases are asserted.
2. **A key that says «this transaction» cannot be `xmin`.** Core wraps every door in a savepoint, and a row written inside a savepoint carries the SUBtransaction's id in `xmin`; the top-level id (`txid_current()`, `pg_current_xact_id()`) is not it. The accepted row stores `txid_current()` in a column of its own (`schedule_rounds.xact`, never published: the readers name their columns and a test pins the keys), and the trigger compares to `txid_current()`. A setting any role can set would not do (`app_is_etl()` is guarded by `session_user` for that reason), and the exemption also checks the VALUES (the adopted date and the days it implies), so even the row's own transaction can write nothing else.
3. **`rate_limits.scope` is `^[a-z_]{1,40}$`**: `'schedule:customer'` is a CHECK violation on the first take, which the first test run showed as a 23514 on a table nobody named. The side and the quote go in the KEY (`'customer:<quote id>'`), the scope is `schedule`. Also: `account_delete` is not the app role's call (the tests run it on an owner connection that carries the account), so a race test that opens it as the app role is refused at once and its «other order» is vacuous: assert the first door answered before claiming an overlap (the file does).


## 2026-11-24 — A Mapbox map rebuilt before its native view exists forgets its opening camera: set the camera yourself when the style loads (dgeo, pathwalk item 16)

On the Android emulator, every location picker that mounted WITH a pin opened on the whole world, with the pin at the edge: a reopened draft, the form's location step coming back in its PageView, the full-screen map. Maps with no pin opened right, and the build before the district work (71a14f23) opened on the pin.

The cause is in the plugin, not in our camera code. In `mapbox_maps_flutter` 2.30 (`lib/src/map_widget.dart`), `didUpdateWidget` marks the state dirty and calls `_updateStateIfNeeded`. Its `_updateViewportState` returns early while there is no map yet, but `_needsStateUpdate` is set false anyway, so `onPlatformViewCreated` has nothing left to apply. One rebuild of the `MapWidget` before the platform view exists (hundreds of milliseconds on Android) loses `viewport`, and the map opens on the style's default camera. The district work made that rebuild normal: the credit chip's `setState` lands as soon as the district data is read, and that is at once on any map after the first in a run. Without a pin, `_followPlace(animate: false)` in `_onStyleLoaded` set the camera, so only maps with a pin broke.

The fix (`pin_map.dart`, `_onStyleLoaded`) is to set the camera on the pin on the FIRST style load, once per map, so that a later style reload keeps the camera the author moved. R9 (23 Nov) was very likely the same trap reached by another rebuild. The key on the PinMap still matters: without it the platform view itself is recreated.

The rule: **with mapbox_maps_flutter, `viewport` is a hint, not a promise. Any map that must open somewhere sets its camera in `onStyleLoaded`.** A widget test cannot see this, because there is no platform view, so prove it on a device. Mount the map with the state it opens on (a pin, a draft), leave the screen and come back, and look at the camera.

## 2026-11-25 — `copyright_headers.mjs` has no `--help`: any argument but `--check` runs the stamper over the whole tree; a guard raised at the UPDATE is ordered by when it fires; a mutant that replaces a definer must give its grants back (offrw B3, 0515)

Four things that cost a round each:

1. **`node backend/tools/copyright_headers.mjs --help` stamped 409 files in a second, `webapp/` among them.** The only flag it reads is `--check`; every other argument, a request for help included, is ignored and the stamper runs. Use `--check` and nothing else. If it ran by mistake, `git status` lists exactly what it touched (the files it stamps are the ones with no header); put them back with `git checkout --` and never commit them.
2. **A trigger on the move to `approved` fires BEFORE the refusals the decision door raises later, and a pinned test caught it.** 0498 pins that an unverified customer's hire is `nafath_required`; the refusal is raised late, by the chat the hire opens, so `answer_first` (a trigger at the UPDATE) answered first for a customer with a counter waiting. A guard that fires at the UPDATE has to ask first whatever the door means to ask first: it calls `nafath_gate()` before it reads a round. Core asks Nafath first too, so the route never showed it; the database's own order did.
3. **A mutant that REPLACES a definer must hand its grants back.** The event trigger `mokawlon_functions_not_public` strips every grant on a `CREATE OR REPLACE`, so the first run of «answer_first asked before project_open» replaced `application_decide`, and fifteen tests died of a permission error. It read as a superb mutant and was not one: the red list named tests that have nothing to do with the order of two refusals. Read WHICH tests died, and run the mutant's definer through the same `REVOKE`/`GRANT` its migration ends with.
4. **Removing a route's second door breaks every fixture that used it as a setup step.** Twenty API tests sent an offer twice (a first send, then «the real one» with milestones). The fix is in the fixture (open the project, send once, with what the test needs), not in the assertion. And a `once by its row` rule (`already_priced`) cannot say WHICH half an offer is missing, so an older build's re-file that blanked the period stranded it (review A, LOW-2, second round): the rule was dropped and the door's «once» is the offer's STATE, the price AND the period set; the ordinal CHECK is 1..23 for the second `priced` row, and the pins of the old number (22) moved to 23 in every place that said it (a comment in the restated body, core's comment and the app's `kMaxOfferChanges` were missed the first time).

## 2026-11-25 — a read a newer one overtook is not a read that failed; `dart format` rewrites whole files here; a pin on a read count can encode the redundant read (offrw B3, the fixes)

Three things the two reviews of B3 found or the fixes nearly did:

1. **A boolean «did the read run to its end» conflates two different endings.** `ApplicationsSection._load` answered false for a failed read AND for one a newer read overtook (a push heard while it was out). The hire's pre-hire check read the false as «could not check» and said «تعذر التحقق من العرض» at the one moment she commits money, though nothing failed and the newer read was about to bring the answer. `_load` now answers `_LoadResult` (read, failed, overtaken); an overtaken read waits for the NEWEST read and judges what it brought; and a read that must find one offer names it, so the walk goes on page after page (bounded) instead of stopping at the depth already drawn, where a new offer on top pushes the tapped one to page 2. Test it with reads HELD on the wire (`SchedStore.holds`) and released in the order the test chooses; the mutant «an overtaken read counts as a check» is the one that proves the test can see it.
2. **`dart format` is not this repo's formatter.** It reformatted 83 lines of a file it was pointed at (the code is written for ~150 columns, the tool's default is 80). Do not run it to «tidy»; if it ran, `git checkout --` the file and redo the edit.
3. **A pin on a read count can be the redundant read written down as correct.** `reads + 3` after `answer_first` held the page's read, the refusal's read and the sheet's own opening read, the same list asked twice in a row. A sheet opened right after its opener's read now skips its own (`readOnOpen: false`); the pins are `reads + 2` there and `reads + 1` in the moved-offer scenario, each with the reason in its message.

## 2026-11-25 — a migration that extends the reference catalogue runs BEFORE the seed on every fresh database, and a conflict reason shares its name-space with a code (goods B1, 0516-0517)

Three things that cost a round each, and one that did not because it was checked first:

1. **The reference catalogue is the seed's, not a migration's, and the seed is applied AFTER the migrations.** On the shared server the catalogue is loaded and a migration may extend it; on a database built from nothing (`dev-up.sh`, the hook's, a test's) it is EMPTY when the migration runs. 0517 adds `rent`, two units and a rent pair per rented type. Run naively on an empty catalogue it fails (`offer_groups` has no `rent` group yet, so the offer's foreign key refuses) or it silently takes the ordinals 1 and 2 and collides with the seed's own at COMMIT (the ordinal keys are DEFERRABLE, not absent). So each INSERT asks whether the catalogue is loaded and does nothing when it is not; the SEED then brings what the app's catalogue says. The consequence to remember: until the app's catalogue carries the new offer (B4), a fresh database has NO `rent` row, so a test that needs the shared server's state runs the migration file again over the seeded catalogue and removes what it added, and the migration's own test runs the file on scratch COPIES of the five tables (`LIKE … INCLUDING ALL` keeps the real DEFERRABLE keys), in the loaded and the empty state. A migration test that only runs on the database the suite builds proves the empty case and calls it green.
2. **`period_required` was already a code.** The goods plan named a refusal `period_required` («اختر مدة الإيجار»); `kApiMessages` already held that key for the offer sheet's own 422 («حدد السعر والمدة لتبقى المراحل، أو احذفها»), and the goods form reads a refusal's REASON through `writeFailureText`, which is `kApiMessages[reason]`. A conflict reason and a code share one table there, and a Dart map literal cannot hold the key twice, so the goods sentence could never have been read. The reason is `rent_period_required`. Before naming a refusal: grep the name in `api_messages.dart` (both tables) and in the site's `messages.ts`.
3. **An enum added to Postgres is added to the Dart enum in the SAME push.** `backend/db/test/0015_enums.test.mjs` holds `price_unit` to `ListingPriceUnit`, value for value and in order. The two new values arrive in the app's enum with their labels, and `isTimed` counts them. The form's «السعر لكل» row draws `priceUnitsFor(offer)`'s explicit lists (pathwalk's), which name neither, so today's form hides them by construction; `listing_price_unit_test.dart` pins that for all nine offers, and a widget test pins it on a hire's form, where a later «all the time units» edit would show them.
4. **Two lanes named the same refusal, and the second to land reconciles to the first.** pathwalk (pwK) and goods B1 each wrote `price_unit_not_for_offer`, with different sentences, in one push window; the map holds one value per key, so one of the two would have been unread, silently. The rebase kept pwK's reason, status, field and sentence, made its `TIMED_PRICE_UNITS` the one list of six periods (a six-months or yearly price on a non-hire is its refusal, with no rule of its own), and left only what it did not cover: a `rent` priced by anything that is not a period is `rent_period_required` («اختر مدة الإيجار»), not a time unit on the wrong offer. Consequence worth knowing: the four old rent offers are hires, so they accept six months and a year; only `sale`, `clearance`, `exchange` and `wantedBuy` refuse them. Before naming a reason: `git fetch` and grep the name in `origin`'s `api_messages.dart` and in the pending pushes' ledgers, not only in your tree.

## 2026-11-25 — a capture surface 9000 high makes every `.h` eleven times too tall; a pending periodic timer is a free pin on «the timer goes with the page»; a pin on a literal that moved says «gone» (offrw B6, Design A)

Three things from the app half of the path's redesign:

1. **`flutter_screenutil`'s `.h` scales by the SCREEN's height, so a render on a tall capture surface lies about every vertical gap.** The phone-face render tool sizes the test view tall (so a long path fits in one PNG) and pumped `ScreenUtilInit`; every `.h` was multiplied by 9000/800 and the first renders had 100-pixel gaps between lines. Configure ScreenUtil with the PHONE's screen and lay the page on the tall surface: `ScreenUtil.configure(data: MediaQueryData(size: Size(w / dpr, h / dpr), devicePixelRatio: dpr), designSize: const Size(400, 800), minTextAdapt: false, splitScreenMode: false)` (the last two are required: left out, the first `.r` throws `LateInitializationError`), then a plain `MaterialApp`. The same holds for the widget tests that set a 5000-6000 high view: their WIDTHS are the phone's, their vertical sizes are not, so they can say «does not overflow sideways» and nothing about a height.
2. **`flutter_test` fails a test that leaves a periodic `Timer` pending («A Timer is still pending even after the widget tree was disposed»), so «the timer is cancelled with the page» is pinned by every test that mounts the widget**: removing `_timer?.cancel()` from `MinuteClock.dispose` killed 73 tests, and the aimed one by name shows the reason (`Pending timers: Timer (duration: 0:01:00, periodic: true)`). The count is large because the mechanism is the framework's, not because the mutant did something else: name the aimed test and print the pending-timer line, as `offrw-plan/b6/mutants.log` does.
3. **When a literal MOVES, the site's pin on it reads «gone», not «changed».** `priceTalkWords.test.ts` pins `child: Text('«$note»',` in `path_step.dart`; B6 removed the quoted note for Design A, so that pin cannot be updated by editing a number: it has to be re-pinned on `step_comment.dart`. The site's tests that read the Dart were already red at the base (the site is paused): compare head against the base in a scratch worktree (`git worktree add --detach <scratch> <base>`, link `webapp/node_modules` and `backend/api/node_modules`, run the same files, remove it) before saying what a push turned red.

## 2026-11-25 — a test clock must count the minutes a covered page missed; the real clock does not move under a fake one, so count timers instead; a fold's memory is keyed by the step's identity, and a fixture that stamps «now» on every read gives each read a new identity (offrw B6, the review fixes)

Four things from the fixes to the offer path:

1. **A page's one minute timer must be counted, and a clock handed in by a test must count the minutes the page was covered.** The first `MinuteClock` added a minute to a given test clock only while the page was shown, so a test that covered the page for three minutes and asserted `isNot('الآن')` could not tell the right words from the wrong ones (the covered minutes were lost, and a reset in `didUpdateWidget` that nothing in production used survived its mutant). `MinuteClockScope` now counts every tick, redraws only while shown, and reads `TickerMode` in `build`, so a page shown again redraws at once; the test asserts the exact words («منذ 3 دقائق» at the moment it is shown, «منذ 4 دقائق» a minute on).
2. **`DateTime.now()` does not move under `tester.pump(Duration)`.** A page test that opens the real offers page cannot assert what a date says a minute later (the page reads the real clock), so «the page redraws each minute» is held on a widget with a given clock, and «ONE timer for N offers» is held by COUNTING the periodic timers a page makes: run the pump inside `runZoned(zoneSpecification: ZoneSpecification(createPeriodicTimer: …))` and count those whose period is `kMinuteTick` (the mutant «no scope above the list» then reads 3, not 1).
3. **State the reader built (an unfolded bubble) is kept by the step's IDENTITY, never by its place in the list, and the fixture must give a step the same identity on every read.** `OfferPathItem.id` is kind + ordinal + the step's own `at`. A test of the re-read that built its steps with `DateTime.now()` inside the fixture handed each read different `at` strings, so the unfolded bubble looked like a new step and the test, which was right, failed: take the moments from one base captured once. The test that catches a key by place is the one where a step arrives BEFORE the unfolded one, so both move down a place, and the other bubble must stay folded.
4. **A comment that gives a REASON (not a fact about the code) goes stale the day the decision changes; write the decision's date and source in it.** Four comments said the customer's photograph «is not a contractor's to see» and that nothing could ask the network for it: false the day they were written (the project page shows it to everyone), and then reversed by the owner («b real photo», 25 Nov). They now say what the code does and which decision it follows, so a change of the decision is one sentence and one test (the disclosure pin) and not a hunt. Also: a round's note is collapsed to one line by the parser, so a multi-line message in a test has to come through a details step (`changes`), and a fold's threshold is tested with EXPLICIT lines (`'\n'`-joined), which hold in any font.

## 2026-11-25 — a catalogue that STOPS OFFERING a pair must not stop SEEDING it; a page change needs two pumps; a chip two groups share is tapped by key (goods B4)

Three things that cost a round each:

1. **The app stopped offering `clearance`, `exchange`, the four old rents and the two time words as a sale unit, and the seed must still carry every pair of them.** A regenerated seed that listed only what the Dart lists would have removed 433 offer pairs and 433 unit pairs from every FRESH database (the hook's, a test's), while the shared server kept them (the seed only upserts): the old-build tests (`listing-write.db.test.ts`, «an old build publishes between pushes») pass on the server and fail on a fresh database, and a phone built before the batch is refused by the one and heard by the other. `backend/db/seeds/listing-pairs-before-b4.mjs` is the frozen record of each type's pairs before the batch; `gen-seeds.mjs` writes it first (each pair with the ordinal it had) and ADDS what the Dart lists, each next after them, so the diff of the seed is additions only (136 rows) and `rent` takes the ordinal 0517 gave it. B12 reads the record to mark the dropped pairs `retired`. `listing_pairs_kept.test.mjs` holds it; the 0010 test's counts are the union.
2. **`tester.pump(Duration(milliseconds: 400))` once after a «السابق» tap leaves the page it came from in the tree**, and a finder then reads the old step's chips beside the new one's header: a PageView animation needs a frame after the one that starts it. Two pumps, as `nextStep` does (`test/goods_form_harness.dart` has `prevStep` for the way back). The same file taps a chip by KEY where two chips share a label: an «أخرى» type is called «أخرى» like the family, so `find.widgetWithText(ChoiceChip, 'أخرى')` finds two and the test fails at the tap (`absence-check-on-a-lazy-list`: a question far down a step is built only when scrolled to, `scrollUntilVisible`).
3. **A model function that only a form read goes when the form stops reading it.** `priceUnitsFor`, `defaultPriceUnitFor`, `takesTimedPrice` and `ListingPriceUnit.label` existed for the «السعر لكل» row; B4 removed the row, and their tests pinned a screen that was gone. They were removed with it (nothing in `webapp/` or the backend reads those Dart names: grepped), and `listing_price_unit_test.dart` now holds what is left: the price line of each pairing, the server's sentence, and that step 3 has no such row.

## 2026-11-25 — goods B4 after its review: a number that separates «the same» from «a total» is written as the EXCEPTION; a draft's format is read from the key it always writes; a new rule that changes a pinned sentence changes its pin first (goods P4 fixes)

Four things the review of B4 (M1, M2, L1, L2, L3, N2) found, each one or two lines, each invisible to the tests written beside the code:

1. **`howMany > 1` is a rule about quantities, and the case that broke it had none.** An old total (`priceUnit = total`, a wish's old default) was emptied on edit only when the quantity was above one. An old wish has no quantity and no unit, and a lot sold by its price has quantity 0: both fell on the «keep» side and were sent back as «50,000 ريال / طن». The only lot whose total IS its unit price is exactly one, so the rule is written as that exception (`howMany != 1`), and `null`, `0` and `0.5` all take the other side. The test that pins it has the three shapes the old data had (no quantity, quantity 0, a fraction) and the one control (quantity 1). A threshold written as «more than one» tests only the data its author had in mind.
2. **An old draft and a new one can carry the same offer key.** `wantedBuy` and `wantedRent` are the same strings before and after the modes, so «this wish had no «السعر لكل» picked, so it was a whole» cannot be read from the offer. The format is read from a key the new form ALWAYS writes (`period`, null when none): a draft without it is an old one, and an old wish with no pick was priced as a whole (`defaultPriceUnitFor(wantedBuy/wantedRent)` was `total` in `47417af6c`). The control is a draft of today with `period: null` and a price, which must keep it. A discriminator is chosen among the keys of the thing, never among the values two versions share.
3. **A wish to rent that was budgeted as a whole has no period to be «per».** B4 opened it with the number kept and the period unpicked, so picking «بالشهر» made 30,000 into «30,000 ريال / شهر» without the seller having said so. It now opens with an empty budget and «كانت ميزانيتك محفوظة كمبلغ إجمالي (30,000 ريال). اختر المدة واكتب ميزانيتها». The old SELLER's rents keep plan §2.3's rule (the period their key is named for, the price they had): their price was always that period's. `ListingOpening.cleared` was computed and read by nobody but the tests that pinned it; it went, and those tests now assert what it stood for (the unit `''`, the offer `null`).
4. **A message that is a pin must be re-pinned when the rule it pins changes.** `listing_form_words_test` held `listingErrorMinOrder(2.5, 2, 'كيس')` as «أكبر من الكمية المتوفرة», the sentence a seller saw after typing 2.5 طن and switching the unit to bags (a lowest order of 2.5 against 10 bags is not larger, so the sentence was false). The fraction on a counted unit is now «اكتب العدد بلا كسور», said before the two are compared, and the pin's witnesses are whole numbers or a measured unit: a pin on a case the new rule makes unreachable is a pin on nothing. A `FormNumberFormatter` that read «,» as the point turned a pasted «1,500» into 1.5; «,» and «٬» are thousands marks (the app writes «1,500» itself) and are dropped, and the cursor is kept after the same characters by reading the text before it the same way.

## 2026-11-25 — ask a moderator for a number only where the door uses it; a definer that publishes one column takes the THING's id; a fixture that reuses one uuid makes «no id on the wire» vacuous (pathwalk batch M, 0518)

Four things from the sponsored-ad batch (items 37 to 39):

1. **Read the door's SQL before copying a sibling's question.** The owner said «approving an ad asks a duration, like properties and goods», and the property and goods queues ask a «مدة النشر» sheet because `property_review` and `listing_review` write `expires_at = now() + run` every time. `ad_review` writes `coalesce(expires_at, now() + run)` (0253, 0349): an approved advert its publisher edited goes back to review HOLDING its run, and its approval keeps it («a moderator cannot extend what was sold»). A sheet asked there would promise 180 days and the server would give the 12 that were left. The app asks only where the approval gives the run (`SponsoredAd.awaitsItsRun`: `expiresAt` empty, a first approval or a renewal) and sends no `runDays` otherwise; `ad-write.db.test.ts` holds both arms through the route (the days given, 1 to 365, and the held run unchanged).
2. **A definer that publishes one fact about a person should be keyed by the thing, not the person.** `ad_publisher_name(advert id)` returns the trimmed display name of a LIVE advert's publisher (read through `sponsored_ads_live`, so a paused, ended, pending or taken-down advert answers NULL) and nothing else; given an ACCOUNT id it answers NULL, so it is no oracle on accounts (`0518_….test.mjs` asserts that arm). The route test holds «nothing else is newly published» as the card's and the page's EXACT key set plus a search of the body for the account's login number, email, picture, «about me» text and id, as strings.
3. **A fixture that uses one uuid for the advert and for its publisher makes «the account id is not on the wire» pass whatever the code does.** The first draft of the no-database test searched the body for the id of an advert that is on the wire by design (`body.id === ID`). Give the publisher an id of its own (`ACCOUNT`) before searching for it.
4. **The mutation driver forgot what the schema's event trigger does, and only the closing control arm said so.** `bootstrap.sql`'s event trigger takes EXECUTE on a definer from the app each time the function is created or replaced, so a mutant that replaces `ad_publisher_name` (and a restore that replaces it back) leaves the app refused. The first pass restored the body without the GRANT: every later database mutant was «killed» by `permission denied`, not by its own change, and the closing arm (the 0518 test, the schema audit, the route tests) came back RED, 12 and 4 failures, which voided those kills. Each mutant's SQL and each restore now end in the grant, the arm was rerun green, and the six database mutants were rerun (`pathwalk/pwM/mutate.py`). This is the 15 Nov lesson again; a control arm is the only thing that saw it.

## 2026-11-26 — an owner's list served from its cubit's five-minute copy is stale after any action done on another page; one engine for the count words, with the fraction and the grouping outside it (goods batch GO)

Three things from the owner's path-walk fixes (F43 the seller's «نفاذ», F44 «8 متر طولي» / «4 يوم», F46 «عروضي» stale):

1. **«عروضي في السوق» opened a minute after the last time drew the last time, because the page's own first read was the cache's.** `MyListingsPage.initState` called `loadMine()`, which serves what the cubit holds for `cacheTtl` (five minutes) with no request, and a deal is answered in a CHAT: the push that says so is heard only by the page on screen (the chat), never by a list that was closed. `ReadsAgainWhenShown` leaves the first read to the page («only a return reads again»), which is right only when the page's first read asks the server. Now `ListingsCubit.openMine` draws what it holds at once and `readMineAgain` swaps the server's rows in (no skeleton; bounded to three pages; a failure keeps what was shown; an answer for another account is dropped). The return read used `loadMine(reset: true)`, which EMPTIES the list and shows the skeleton, so «quietly» was false for this page too. The test is the bug as it happened (`test/goods_go_test.dart`): a list read, the page left, the deal confirmed on the fake, the same cubit opened again; mutating `openMine` back to `loadMine()` turns it red. `PropertiesCubit.loadMine` has the same shape (`_mineFetched`, skipped on open): not examined here.
2. **`arabicCount` counts whole numbers and writes them bare, so a quantity needs a fraction rule and the grouping OUTSIDE it, and the thresholds stay in ONE place.** `listingCount` calls `arabicCount` for 1 / 2 / 3..10 / 11..99 / else and adds what it cannot carry: a fraction (digits and the bare singular) and «1,000». A mutant on its threshold is killed by both the projects' count tests and the 945 unit strings.
3. **Expectations written from a plan by an independent script found MY mistake, not the code's.** The 945 literals of `listing_count_words_test.dart` were expanded from the plan's §4 markdown by a throwaway script (not committed), and my hand-typed «1,234,567 كيس» was wrong (a count ending in 67 takes the accusative: «كيسًا»). A table the code is held to must not be typed from the code's own shape, and the one place it was typed by hand was the one that was wrong.

## 2026-11-25 — relaxing a door that refused a lone moderator changes what every «the only moderator is tied» fixture tests; a read named for a door's refusal keeps that meaning; a top-level `before` runs before the file's own consts exist; the strictest member of a bar is asked first; a stuck state needs a sweep; a shadowed guard is an equivalent mutant (pwP, 0519)

Seven things from giving the reports door the deadlock permit the complaints door has had since 0165, and from the party rule that came with it:

1. **A moderator who is tied and ALONE is now a deadlock, so every fixture that used a lone tied moderator to prove the refusal stopped proving it.** The moderators are global to the database and a deadlock is a fact about all of the live ones. 0399's fourteen tests went red (the card named nothing), not because anything broke but because the state they built is now the permitted one. The fix is a free moderator made FIRST and kept for the whole file (the refusal is what that file asks about); the deadlock has its own file (0519's test). The API file did the same with a standing second moderator and takes every other live moderator off, and puts them back, for the deadlock test. Grep every test that signs ONE moderator in, before the door is relaxed.
2. **A top-level `before` in a `node:test` file runs before the file's later `const`s exist.** A hook registered at the top that called `elevated()` (a function declaration) which used `account` (a `const` defined further down) failed with `Cannot access 'account' before initialization`, and took the whole file down as «cancelled». Put the fixture in the first suite's own `before`, where every const is initialised.
3. **A read that was «the door's refusal read ahead» keeps meaning exactly that when the door relaxes, and the new state gets a SECOND read.** `reports_routed_away` was the door's refusal for the card; after 0519 it names only where the door still refuses (tied and a free moderator exists), and `reports_decidable_despite_tie` names the permitted-anyway ones. They are disjoint and the test runs the door beside both, case by case. The app draws its warning from the server's word, never from «routed is false and the user is tied», which it cannot know.
4. **A pin that reads an installed body for two inline calls must follow them when they move into a shared predicate.** 0400 held `report_restore`'s refusal to `report_resolve`'s by finding the two `accounts_related(app_account_id(), …)` calls in both; the door now asks them through `report_conflict(moderator, report)`, so the pin reads that body (`p_moderator` first) and the door's one call. And the zero-live-moderators clause of the permit IS reachable through the door, across its own statements: `app_is_moderator()` is asked in the first, the press then waits on the report row (`FOR UPDATE`), and the permit is asked in a later one on a fresh snapshot, so a lone tied moderator taken off the list while he waits meets an empty bench. This item first said «unreachable through the door» and «killable only by asking the predicate itself», an argument from the caller being a live moderator at ONE statement of a plpgsql door whose statements each take their own snapshot; the review (P-1) showed a mutant that asked `report_has_decider` at the door (X4) decide a revoked moderator's report and survive all 124 tests of 0519, 0399 and 0400. It is now a door test: an owner connection holds the report row, the lone tied moderator's press is seen to WAIT (`pg_locks`), he is revoked, the row is released, and the door answers `report_routed` and writes nothing (with the same fixture, not revoked, as its control). Before calling a state unreachable through a door, list the door's statements and ask each on its own snapshot.
5. **The strictest member of a bar is asked FIRST, and a permit built for the others must not reach it.** The deadlock permit lets a TIED moderator decide when nobody is free; a moderator who IS the reported party or the reporter is tied too (the identity arm of `accounts_related`), so the permit alone would have let him decide his own report. `report_resolve` asks `report_is_party` before anything else (`report_party`, its own refusal name so the card can say «you are a party» and not «another moderator decides»), and `report_has_decider` never counted a party as a decider because identity makes him «not free». The complaints door (`complaint_decide`, 0352 line 73-74, through `complaint_conflict` 0165:222 and `accounts_related`'s identity arm, 0165:170, restated 0430:38) still lets a moderator who IS a party decide at deadlock: not changed, raised separately.
6. **A rule that can leave a case with nobody who may decide it owes a way to see that state in the same batch, and it cannot be the refusal.** A refusal rolls its outbox row back, so «every live moderator is a party» is read by a worker sweep (`reports_undecided_alert`, the fifth owner alert, once a rolling day per report), as 0165 does for complaints. Ask the net with its OWN predicate (`report_nobody_may_decide`: no live moderator who is not a party, with the existence clause), not with the permit's: the two are different questions («may a tied one decide?» and «may anyone?»), and tested on every bench of party, tied and free moderators against rules written in the test and not read from the SQL.
7. **A guard in a body that a GRANT already shadows, and a pre-filter's bounds, are equivalent mutants: say so, and show the effect.** Removing `app_is_system()` from the sweep changes nothing a test can see (the app and analytics logins have no EXECUTE, and the owner is a system caller), and `cardinality(live) BETWEEN 1 AND 2` plus the `ANY (live)` candidate filter only narrow what `report_nobody_may_decide` would refuse anyway. They are recorded as equivalent (Q5, Q8, Q12, Q13), not forced dead with a test that restates the SQL.

## 2026-11-25 — an open page that learns of a database state only through a push is not kept up to date: put the wake on the writer's STATE column, to the channel the page already holds; a notice is tied to its subject by an id the subject holds, never by type and recipient (goods-dn, 0520)

Two defects of the owner's walk (F45: the seller's open chat did not change when the buyer said «لا»; F59: «هل أخذت هذه السلعة؟» stayed unread after it was answered) were one fact seen from two places: the deal moved, and nothing that shows it was told by the database.

1. **A push is best effort, so a page that waits for one can be left behind.** The worker sends three a round to one person and sixty a day per sender, a phone with no permission or token gets none, and `ReadsAgainWhenShown` drops a push heard while its read is out. The room's own live stream (J7) carries the messages as they are sent, and a deal moving sent nothing down it; it is the channel an open room holds whether or not a push gets through. (F45 itself was NOT reproduced from origin: the walk's likely cause was F33's keyboard, which origin's 5bddc623f already stops; this batch closes the push gaps the finding names, and says «certain» only of what point 7 makes certain.) So the deal's tables got an `AFTER INSERT OR UPDATE OF state` trigger that `pg_notify`s `{"t":"deal","conv":<the chat the deal is shown in>}` at COMMIT, the hub turns it into `event: deal`, and the room reads its strip again. On the STATE column, not in each door: the answer, the withdrawal, both void triggers, `account_delete` and the answer door's own void for an advert gone by time all pass through it, and the goods propose and answer the next batch rewrites inherit it without being touched. The rating tables got the same, because the strip draws the rating and its reply (a rating's stars, its words, its reply, a takedown, a deleted row). Older readers (the site's room) ignore an event they do not know; their switch's `default` is what makes a new event safe to add.
2. **Tie a notice to its subject by an id the subject holds.** The first idea, «read every unread `dealProposed` of the person named», reads the question of a second open proposal to the same person. The proposal names its notice's id BEFORE either row is written (`uuidv7()`), the deal holds it (`proposal_notice_id`, no foreign key: a notice a person deleted leaves nothing to keep consistent), and the trigger reads that one notice, bound to the person named as well. The tests that decide it: two proposals open to one person on two ads, one answered; a deal with no notice (from before the column); a deal that names ANOTHER person's notice. The backfill links a deal only when exactly one notice has its person, publisher, title and MOMENT (one transaction wrote both, so `proposed_at = created_at`), and its statements are tested by running the migration's own text, cut at `-- marker:` lines, over rows made to look like the ones before.
3. **A proposal that ends only by TIME changes no row, so no trigger sees it.** Its notice stays unread until the person taps it in the inbox or taps its push: opening the chat from the list does not read it (only the inbox row and a push tap mark a notice), and a voided deal offers no answer to give (the strip draws nothing for it and the answer door says `voided`). Left as it is and said in the migration; closing it needs the sweeps that end a run to touch the deals, which is another batch.
4. **A mutant «killed» by twenty-one tests is killed by one and by the wreck it leaves.** The first round of the 0520 test killed a mutant of the trigger with 17 tests because the first failed test left its advert closed and a proposal open, and every later test failed on `not_live` or `already_proposed`. Reset the fixture in `beforeEach` (delete the deals, put the ads back), and the killers are the ones that aim at it.
5. **`pg`'s `notification` event reaches the client after the query that sent it returned.** A helper that empties the heard list straight after an action empties it before the wake arrives, and the next assertion reads the previous action's wake. Wait a moment first (`quiet()`), and read with the same wait (`wakes()`).
6. **Two runs of the test suite on one database lie (again).** The existing deal tests were run in a loop in the background while a second loop started in the foreground: two of 0396's meter tests failed, and passed alone. Look at `ps` for your own runs before reading a red.
7. **A signal lost across a reconnect is only found by a test that closes the wire.** A stream frame with no id cannot be replayed, so a room whose stream dropped and returned never learned of the `deal` that came while it was down. The cure is a mark («an event may have been missed») set where the connection is lost or asked again, and read when a connection is made: the room reads its strip once as it returns. The test ends the wire, emits while it is down, reconnects, and expects the room to have been told; a nudge and the app coming back are not marked, because they read the strip themselves.
8. **A read started by a signal, and the same read started by a push, are one read.** One decline heard by the stream and by its push read the strip three times and told the inbox twice. The room's reads are single-flight (the mixin's `_reading` stays true while a read it started is out) with ONE trailing read when another signal arrives meanwhile, and what is heard before the event loop turns is folded into one read before it starts (a zero timer: a stream controller hands its events on one microtask each, so a microtask folds nothing). A trailing read is the price of not knowing whether the second signal named a newer move than the read in flight.
9. **A trigger that marks rows another call also marks, in an order the other call does not share, deadlocks.** `account_delete` of a publisher with two proposals to one person marks that person's notices in the ads' order; `notifications_mark_all_read` locks the person's unread rows in scan order. Take the row `FOR UPDATE SKIP LOCKED` in the subselect of the mark: every holder of a notice's row marks it read or deletes it, so skipping loses nothing but a holder that rolls back. The test holds the second notice from a second connection, runs the first transaction's second move, and expects it NOT to wait (it is not a test that waits to see a deadlock reported, which is a timing).
10. **A quiet line drawn while the keyboard is up must say the outcome too, not only the wait.** The one line that said «بانتظار تأكيد …» went when the person named answered «لا», and nothing took its place while the publisher was typing. While the room hides the bands, the newest outcome the band draws (the refusal, the closing) is one line in the band's own words, with no button; a withdrawn or voided deal has no band, so it has no line.

## 2026-11-27 — a scroll to a field needs every field built, and `ensureVisible`'s alignment is not a fraction of the screen (goods batch B7)

Three things from marking every missing field of the goods form and scrolling to the first:

1. **A lazy `ListView` has no place for a field far below it, so a scroll to that field finds nothing.** `GlobalKey.currentContext` is null for a child outside the cache extent (250 px), and a form that scrolls to a field by its key is written against exactly that. The first run of the helper's own test read offset 0 for a row at 1000. The request form's step scroll is a column in a `SingleChildScrollView` for this reason (its comment says so). The goods form's `_stepBody` was one too for a while, and the review (M3) measured what it costs on the biggest step: about 4,800 elements built against about 850 lazy, so it is a lazy `ListView` again and builds every field only for the length of a scroll (see the entry below, «a lazy list needs…»).
2. **`ScrollPosition.ensureVisible(alignment: a)` puts the box at `a` of the room LEFT after the box is taken out, not at `a` of the view**: 100 px rows in a 400 px view with `alignment: 0.12` stood 36 px from the top, not 48, and a box taller than the view goes negative and is cut off at the top. `marked_field.dart` computes `getOffsetToReveal(box, 0).offset - fraction * viewportDimension` (clamped) instead.
3. **A test of «the new row is below the view» must tap the chip WITHOUT `ensureVisible`, and must pin the control first.** `tester.ensureVisible(chip)` scrolls the list to show the chip, which brought the quantity row into view with it, so the app (correctly) did not scroll and the test failed for the right reason. A draft-restored form also draws a ~95 px banner that eats the list, and the page's `Column` overflows below ~330 px when a banner is added. Each of these tests asserts that the target starts BELOW the view before the tap, so it cannot pass vacuously.

And one thing about the form itself: the buttons only let a seller forward through the gates, so a problem a SEND finds in a step already passed (S12) cannot be made by tapping. `ListingFormPage.openOnStep` (`@visibleForTesting`) opens the form on the last step for that one case; a server refusal that names a field takes the same path (S13) and is tested through the buttons.

## 2026-11-27 — a lazy list needs a plain key on its frames, `find` does not see what it built beyond the screen, and a stale mark must be re-checked (goods batch B7, review fixes)

1. **A `GlobalKey` on a child of a lazy `ListView` trips Flutter's own semantics check when a question above it comes and goes.** The goods form's frames carried a `GlobalKey` so a scroll could find the field (`currentContext`); once the step was a lazy list again, tapping a unit that REMOVES a question (paint: «برميل» then «ملليلتر») failed `_RenderScrollSemantics`: `child.isTagged(RenderViewport.useTwoPaneSemantics)` is not true, in `flushSemantics`, a debug-mode assertion that fires with semantics on. The same page with `key: null` on the frame passes, so it is the key: a global key is MOVED between the list's places when the children above shift, and the moved node was never tagged. The frames now carry a plain `ValueKey('goods-frame-$id')` and the form finds one by walking its own element tree (`_frameContext`), through `revealContext` / `scrollToNewContext`; `MarkedFrame.frameKey` stayed for the request form (a column). Do not put a global key inside a lazy list to find a field.
2. **`find` skips what a lazy list built beyond the screen.** A `SliverList` child outside the viewport but inside the cache extent is «offstage» to `find` (`debugVisitOnstageChildren`), so `find.byType(...)` and `find.descendant(...)` count only what is visible: «frames=4» while 34 were built, and an element count of 465 for a tree that held 4,816. Count by walking the tree (`tester.element(list).visitChildren`), and give the harness finders `skipOffstage: false` (`frameBuilt`, `frameRectOf`, `markUnder`). A control that says «the field starts below the view» is then `!frameBuilt || top > foot` (`startsBelowTheView`).
3. **A lazy list's `ensureVisible` can fall short, and `scrollUntilVisible` is how a test reaches a chip that is not built.** `bringIntoView` scrolls until the finder has an element, then repeats `ensureVisible` until the chip is hit-testable: the first move is made from the list's estimate of what it has not laid out.
4. **A mark states what was true when it was made, so a change to what it was about must re-check it, and must never add one.** A quantity marked «… بالطن» stayed «… بالطن» after the unit became the bag, and «(10 أكياس) أكبر من (5 أكياس)» stayed after the quantity became 20. `_rewordMarks` re-checks only the marks that EXIST (quantity, lowest order) against the step's own check: one that holds is reworded, one that does not is dropped. A mutant that lets it add marks is killed by «a lowest order that was not marked stays unmarked until التالي».
5. **A label that is already an order cannot be the object of the verb the sentence puts in front of it.** «حدد الصنف» (the «أخرى» type of every goods group) said «اكتب حدد الصنف». The guard walks EVERY required question of the three catalogues and fails on two orders in a row, so the next label that opens with an order is caught, not just this one.


## 2026-11-26 — restating a definer breaks the pins that read its OLD text; a rule that refuses a state breaks the tests that SET UP that state; a queued statement is found by its pid, not its query text; a trigger that ends rows takes the parents' locks over the whole pair (offrw B7, 0521)

Five things from the visit loop, the six closings and the verb-free notices:

1. **Fourteen definers restated at once break every pin that reads their old text, in three shapes.** (a) Exact words: 40-odd assertions across 19 db test files and 4 api test files held the old notice bodies; each is a one-line edit, found by running each file alone and reading the diff, not by `git grep` (the bodies are built from variables). (b) SOURCE-CHAIN pins (`0301`: «0264's text, with 0301's block, 0390's block and 0469's block»; `0307`: «0257's body with the two blocks 0307 inserted») compare the installed text with text derived from older migrations: the restatement needs an `undo` step in the test (the new blocks put back to what they replaced, by regex between the two markers), so the pin still says «nothing else moved» instead of being rewritten to say nothing. (c) INVENTORIES (`0339`'s list of functions that still trim by the space alone, `schema-audit`'s definer signatures and its «only the three doors name offer_changes»): a function that changed signature or started reading a table is named there in the same push.
2. **A rule that refuses a state breaks the tests that reach the state through the door the rule now guards.** `contractor_away` (a suspended contractor is not hired) broke two `as-the-app-role` tests that hired FIRST AND THEN needed the contractor suspended: 0491's customer door finishes alone only for a suspended contractor, and the tests suspended him before the hire. The fix is the order (hire, then suspend) in ONE transaction, which only the owner's connection can do: the app role cannot write `accounts`; a second connection's UPDATE waits on the hire's row locks until the 30-second timeout (a red that reads «connection error»); and `set_config('app.role','etl')` from the app role is not ETL (`app_is_etl()` asks the connection too).
3. **The owner cannot read another role's `pg_stat_activity.query`.** A race test that polled `pg_stat_activity` for «INSERT INTO blocks» to see its statement queued never saw it (the text reads «<insufficient privilege>»); take the waiting session's `pg_backend_pid()` first and poll `pg_locks WHERE NOT granted AND pid = $1`.
4. **A trigger that ends rows of a pair must lock the pair's PARENT rows first, all of them, not only the ones with something live on them.** `trg_blocks_tell` ends the visits of the pair's offers; a visit being proposed at that moment holds its project's row, so the block takes every project of the pair's live offers (`FOR NO KEY UPDATE`, id order), and the next statement (READ COMMITTED) reads what the visit wrote. A set chosen by the visits visible NOW would miss exactly that one. Both orders are one test (`VE-RACE`).
5. **A mutation harness whose red counts are all the same is reading the wrong thing.** The first app arm printed «2 of 20 red, killer APP-MSG-B7» for nine unrelated mutants: its regex read the last progress lines of `flutter test` as the failures. The fix reads the «Failing tests:» block; the same lesson as `a-mutant-must-be-shown-to-fire` (identical red counts across unrelated mutants), now for the Flutter arm.

## 2026-11-27 — a rule pinned at the unit and at the card is not pinned at the page that hands it down; a clause's words are not its joiner; the pid of a waiting statement is asked BEFORE it is sent; a sentence that names the viewer needs a fact only the viewer holds (offrw B7, fix round 1)

Four things from the two reviews of B7 and the owner's words:

1. **A rule pinned at the unit and at the card leaves the page's hand-off free.** `visitArrangeLock` had unit tests and card tests, yet four one-line mutants in the PAGES survived (the customer's tile drew «معاينة» over a closed project; either side's card was never handed its shut line; the blocked page said «تم إلغاء حظر» with «تراجع» over a lift the server refused). The pins that kill them mount the real section over a closed project with an open one as the control and read the key that is drawn (`offer_visit_shut_pages_test.dart`, one test in `blocked_users_api_test.dart`). A test of the rule says what the rule is; only a test of the page says the page asks it.
2. **`includes(clause)` pins the words and not how the clause is joined.** The owner worded the visit clause «، وأُلغيت المعاينة» (a comma) after a cancel, a deletion and a closing, and « وأُلغيت المعاينة» (a space) after a refusal and a withdrawal. Three mutants that dropped the comma survived every test that asserted the clause with `includes(CLAUSE)`; each closing now carries the exact text around its clause (`exact` in the closings table of the 0521 test).
3. **A `pg` client runs one statement at a time: ask `pg_backend_pid()` BEFORE the statement that waits.** A race helper that asked for the pid after sending the waiting INSERT queued the pid query behind it, and the test sat to its timeout and then failed with «current transaction is aborted». Take the pid, send the statement without awaiting it, poll `pg_locks` for that pid, then release the holder.
4. **A sentence that names the viewer («لأنك حظرت هذا الحساب») may be drawn only from a fact only the viewer holds.** The app knows its own blocks (the customer's list, the contractor's `customerBlockedByCaller`); a block the other side made is on no wire the page reads. The line is pinned on both sides: drawn over the viewer's own block, never over the absence of one (`offer_visit_shut_pages_test.dart`, «the block line names the VIEWER as the blocker»).

## 2026-11-27 — a sentence that names a path is built from the labels, an Arabic path in an English line is drawn in reverse, and `copyright_headers.mjs` stamps on ANY argument (pathwalk round 5, A2)

1. **A sentence that tells a person where something is must be built from the labels they tap, and a guard must read the files a person follows.** The block dialog said the unblock list was «داخل حسابي»; the list is a tile inside «الإعدادات», one hop below. The static support page, the App Review notes and the idea gallery's empty state carried the same shorthand. `kBlockedListPath` and `kMyWorkPath` (profile_page.dart) are the labels joined, so a rename reaches the sentence, and `mobile-app/test/blocked_path_sentences_test.dart` reads `lib`, `backend/tools`, `site`, `docs/submit` and `docs/APP_STORE_REVIEW_NOTES.md` for every path that ends in one of those labels. It does not read all of `docs/`: a lesson or a plan quotes what was wrong, and a guard that turns `flutter test` red over a quotation gets switched off.
2. **An Arabic path inside an English line is drawn in reverse to a left-to-right reader.** The App Review notes said «حسابي → الإعدادات → الحسابات المحظورة» in an English paragraph. «→» is a neutral character, and between Arabic words it takes the Arabic direction, so the whole run is one right-to-left unit: read left to right, its arrows go from the end of the path to its start (`fribidi --ltr --ltov` over the line shows it). A reviewer who reads no Arabic matches the labels against the screen in that order. The fix is the form the notes already used for «الدخول كزائر (Continue as guest)»: an English name beside each label, «حسابي (Account) → الإعدادات (Settings) → الحسابات المحظورة (Blocked accounts)», which fribidi draws in order. The guard accepts «→» in the notes only in that form. Check any Arabic path put into an English document with `fribidi --ltr --ltov`, not by eye in an editor that already draws it right to left.
3. **A guard that matches a path must match the WHOLE chain, quoted labels too, and be tested on fixtures of its own.** `endsWith` let an extra first hop pass; a pattern of bare words let «حسابي → «الحسابات المحظورة»» pass unread. The guard's `badPaths` takes the text, the fixtures in the test file say what it accepts and what it refuses, and a mutant of the function dies on them. A generated page that embeds the owner's policy text is read without that text (the `<pre>` body is cut out), or the guard sends the next agent to edit words no agent may edit.
4. **A path is not the same for a guest and a signed-in account.** The group that holds «الشكاوى» and «سياسة الخصوصية» is drawn on «حسابي» itself for a guest and inside «الإعدادات» for everyone else, so a sentence read by both names both paths, and one only a signed-in account can read (the blocked list, deleting the account) names the single signed-in path. The idea gallery's «أعمالي و مشاريعي السابقة» is a contractor's tile inside «ملفي الشخصي», so only a contractor is sent to it. The site's own hub is different again: there «الإعدادات» and «الحسابات المحظورة» are sibling rows of one group, so its path is not the app's.
5. **`node backend/tools/copyright_headers.mjs --help` is not a help command.** It ignores every argument but `--check` and stamps the three-line header into every source file that lacks it: 409 files in a clean worktree. Never run it to see its options; run it with `--check`. If it was run by mistake, `git diff --numstat` shows only added lines (three per file, none deleted): restore those files from git, and only those.

## 2026-11-27 — a catalogue that lists «أخرى» itself makes the shared check pass a bare one, the form's check narrows what the catalogue declares, and a test of the biggest step needs a view as tall as it (goods batch B5)

Four things from step 2 per mode, «أخرى» and the date pickers:

1. **`validateSpecField(allowOther: true)` tries the field's own options FIRST, so a question that LISTS «أخرى» (141 of the goods catalogue's do; the property catalogue has 2) accepts a bare «أخرى» as a good answer, and «a bare one is marked» is true only of the others.** An old row that answered «أخرى» must stay a good answer on an edit, and a seller who PICKS it in this form must write what it is: so the form keeps the questions whose «أخرى» it saw picked in this session (`_unwrittenOther`) and `listingAnswerProblem` checks those against the field WITHOUT its listed «أخرى». A stored answer is never in the set. Mutating the pick-tracking (not the check) is what the test «a bare «أخرى» of a question that LISTS «أخرى» itself» holds.
2. **Two goods answers cannot be written in: `condition` and `deliveryScope`.** The board filters on them through `conditionFromOption` and `deliveryScopeFromOption`, which fold an answer onto a stored enum, and one with no fold is stored as nothing, a listing invisible to the very filter it answered. `listing_schema_test.dart` («every list of choices offers «أخرى»») already said so for the declarations; the form's `allowOther` and the check follow it (`kListingFoldedKeys`). The owner's «add other with every select» is true of every other choice.
3. **What the form asks is a function of (type, mode) and the catalogue is its superset.** `askedFor` narrows `fieldsFor`; the form draws, checks and SENDS `askedFor` and nothing else (`specsToSend` filters on it), and `fieldsFor` stays for the server's per-group composition and for the page that labels a stored answer, which must still show what an old row answered. A new option is APPENDED to the declaration or put where the chips should read (nothing reads the options' order), and one the mode does not offer goes in the field's `retired` so a stored answer still passes the check and still shows. A test asserts `askedFor ⊆ fieldsFor` by key, kind and options, in the declaration's order, for every type in every mode it is offered in, so the narrowing can never invent a question.
4. **A lazy list builds only near the screen, and a field far below it is not found by `find` even with `skipOffstage: false`.** The first runs of the step-2 widget tests failed on «ساعات الوردية» and the chips of «أقل مدة إيجار» because the 800 x 2600 harness view is shorter than the step of a machine's hire (about 4,000 px): `_chips` returned an empty list and `findsOneWidget` found nothing, for a field that was perfectly asked. `goods_step_two_harness.dart` has `kTallStep` (800 x 6000) for a test that reads questions by their text.

## 2026-11-27 — an argument a script ignores is a way to run it, a mutation round restores from a copy, and «the moderator opens the page» is not «the moderator sees it» (goods batch B5, review fixes)

Four things the review of B5 and its fixes taught:

1. **`copyright_headers.mjs` and the three catalogue generators refuse unknown arguments (exit 2); test a script that acts on import by running a COPY in a throwaway tree, with checksums before and after.** `copyright_headers.mjs --help` stamped 409 files, `webapp/` among them, and `generate_listing_schema.mjs --out=/tmp/x.ts` (the `=` form, which `outPath` does not see) wrote the paused site's mirror and never the path. A script that does its work when it is loaded cannot be imported and asked, and must never be run with a bad argument in the real tree to find out: `backend/etl/test/copyright-headers-args.test.mjs` and `generators-args.test.mjs` copy the script (and, for a generator, its Dart) into `os.tmpdir()`, read every file of the copy before and after, and run a COPY WITHOUT the sources too, so a refusal that came after the read dies with another exit code. Every argument is written out by hand, `--out=` and a flag the other generators do not have included.
2. **A mutation round that restores with `git checkout -- <file>` destroys uncommitted edits to that file: commit first, or restore from a saved copy.** Two builders each lost and redid two files this way. The round's harness copies the file aside, applies the edit, runs the three arms (control, mutant with its diff printed and an empty diff refused, restored), copies the saved file back, `cmp`s it and checks `git diff --quiet`.
3. **"The moderator opens the page" is not "the moderator sees it": the goods review page read a pending good through two doors that answer 404 to a moderator and fell back to the queue row, which had no specs.** `readAgain` asks the seller's own copy (`/me/listings/:id`, the owner's alone) and then the public page (`listings_live`, approved goods only); for a good that is waiting and not his, both say not found, and the page keeps the row it was opened with. So a written «أخرى: …» and every text answer went public the moment the moderator approved, unread. Prove what a viewer sees with that viewer's OWN reads: `backend/api/test/listing-queue-specs.db.test.ts` reads the queue as an elevated moderator, asserts the two doors answer 404 first (the control that makes the gap real), and the app's `goods_b5_fix_pages_test.dart` taps the row, lets both doors answer «not found», reads the page again and finds the answers on screen.
4. **A unicode escape typed in the content of a file-writing call (backslash, `u`, four hex digits) can reach the file as the invisible character itself.** A test of the characters the server refuses in a written «أخرى» (RLM, LRM, the overrides, the isolates, a zero-width space) came back from the write with the characters inside the string literals, unseen on screen, and a replace by its escaped spelling then found nothing. Check such a file with `grep -c` for the character, and put the escapes in with a script that builds them from `chr()`, or build the strings with `String.fromCharCode` in the test.

## 2026-11-27 — a review card that carries part of what the page publishes lets the rest go public unread (goods batch B5, fix round 2)

One thing the re-review of B5's fixes taught:

1. **When a moderator approves from a card and the page publishes more than the card shows, the difference goes public unread: diff the page's published keys against the card's, and pin the difference as a LITERAL set.** The goods queue row (`LISTING_QUEUE_SELECT`, listing-write.ts) had no brand, model, lowest order, price flags, region, district, maps link or delivery, while the page (`listingById`, listing-detail.ts) publishes every one of them the moment he approves; a phone number written into the brand passes the app's word filter (it catches only obscene words) and went public unread, in a batch whose point was that a moderator reads what he approves. The pin is two lists written out in `listing-queue-specs.db.test.ts` (G1), never derived from the select or the schema: the keys of a queue row, and the keys the page has that the row does not, which must be exactly `images` (the row's `photos`), `views` and `sellerRatings` (the page's counters, not the seller's words). A column added to either side then fails the test until someone reads which side it belongs on. The same diff is owed to the other queues (properties, requests, ads); only the goods queue was checked here.
## 2026-11-27 — taking a field off a moderator's row (pathwalk round 5, item 43: report cards show names, not phones)

1. **A route's response schema strips every key it does not list, so a body-wide «no phone» test is green for a core that still reads the phone.** Mutant «core selects `reporter_phone` and returns it» was killed only by the test that calls core in process (as the website does) and compares the row's EXACT key set; the API body test never saw the key. Pin the key set at core AND at the wire, and read the whole body of every page for the numbers.
2. **A key a response schema requires and the row no longer has is a 500 on every route that shares the schema**, so that mutant «killed 16 tests»: the aimed ones and every other report test, by the same 500. Name the killer as the 500 and the aimed test as the key-set one.
3. **An account with no phone can only be made in ETL mode (`trg_accounts_identity`, 0020), with a `legacy_phone`.** A fixture for «a reporter with a name and no phone» is inserted that way and found by its name, since no phone can find it; `clean()` has to delete it by that name.
4. **The website reads `backend/core` in process, so a field taken off a core row type breaks the site's `tsc` with no site edit** (`reportQueuePostgres.ts` hands core's row to `reportRow`, whose type still asks for both phones) and the site silently loses the line at run time. The site half goes into the CATCH-UP entry together with that new type error.
## 2026-11-27 — a mute by TYPE cannot tell a doorbell from a welcome, and a list that depends on the role must leave the stored state alone (pathwalk r5, C1c, item 54)

1. **The moderators' doorbells share their type with the welcome note, so the mute is decided by WHERE THE NOTICE OPENS.** A doorbell (a report, a complaint, a submission waiting for review) is `system` by 0407's doctrine, the type «تحديثات أعمالك وعروضك» silences. The rule «a notice that opens a moderator queue is never muted» is `NotificationPrefs.allows(type, opens:)`, and every surface that applies a mute has to pass `opens`: the push banner (the push's `targetType`), the inbox row (`targetType`), and the bell. `notification_doorbell_rule_test.dart` holds each by its own door, and scans `lib` so that no `allows(` without `opens:` comes back.
2. **The bell is counted by the server, by TYPE, so the rule can only be approximated there.** K2's `muted=` names types and knows nothing of `opens`, so for an account on the moderators' list the app does not tell the server `system` is muted, and EVERY hidden `system` notice of that account (welcomes, identity results, licence and FAL reminders, deals withdrawn, rating reminders, blocks: about twenty server writers) is counted until read. An exact count wants the server to keep the doorbells when it leaves a type out (a migration and a function change, not an app one). Any new place that sends the muted set to the server inherits this: ask `typesToLeaveOutOfTheBell`, not `allows` over the enum.
3. **The standing that decides it can arrive after the inbox started.** `ModeratorSession.changes` moves with the elevation only, not with the place on the list, so a profile read that says «listed» while the elevation is unchanged told nobody. `listedChanges` is a notifier of its own, and the cubit asks the bell again on it.
4. **A list that is drawn by role must leave the stored state alone.** `visibleFor(contractor:)` decides what is DRAWN; `channelFor`, `isMuted` and `allows` stay pure on the type, so a customer whose storage still holds «مشاريع جديدة» muted breaks nothing and is not rewritten. The wrong-pick fixtures are mutants that make load or `isMuted` role-aware.
5. **The site's tests parse the Dart by shape, and an edit to a comment can break them.** `notificationPrefsCopy.test.ts` reads the `description` getter with `case NotificationChannel.x:\s*return '...';`, so a `//` line between the case and its `return`, or an apostrophe in a sentence, drops the row from the parse (the first build of this batch lost «تحديثات أعمالك وعروضك» that way). `notificationRouting.test.ts` reads `channelFor(` from its FIRST occurrence in the file and matches `case NotificationType.x:` and `return NotificationChannel.y;` on any line, comments included: do not write either shape in a comment, and do not write `channelFor(` above the function. Run the site's tests that read the file you changed (`grep -l notification_prefs webapp/src`) before you commit, and compare them with the base: three were red at the base already.
6. **A relative logdir from a subfolder lands in the wrong place.** `mkdir -p ../../pathwalk/<dir>` run from `mobile-app/` of a worktree under `.git/mokawlon-2a/wt/` made `wt/pathwalk`, not `.git/mokawlon-2a/pathwalk`. Write the logdir by its absolute path.
## 2026-11-27 — a quiet read of an own list, a sentence that belongs to its field, and a score read off a model that never carries the term (pathwalk batch Q1)

1. **A negative assertion on a cubit's stream is vacuous when the subscription is cancelled before the stream delivers.** `await reading; await sub.cancel();` dropped the event a mutant (the answer of another account landing) had emitted, so «nothing was said to the second account» was green with the check removed. Bloc's stream delivers on a later turn: drain (`await Future<void>.delayed(Duration.zero)` a few times) BEFORE `cancel()`, and keep the aimed mutant (`phone != reader` removed) in the round to see the test turn red. Found by mutant P11 of `my_properties_opens_fresh_test.dart`.
2. **The property and ad lists' quiet read is not goods' copy, and «a write made while the read is out» has two orders.** `PropertiesCubit` and `SponsoredCubit` make a reset wait on a completer where the goods cubit marks `_mineAgain` and returns, so the quiet read must HOLD the completer (`_mineLoad`) or a pull started over it runs on top of it. «عقاراتي» also reads under a chip: the answer is dropped when the chip changed while it was out, and the read asks for the chip it started under. The first page or the pull that is out when a write is made is dropped too (`writes` counted at the start of `loadMine`); the dropped page leaves the cursor where it was, so the next «more» reads the same page again. THE OTHER ORDER is the likely one on a slow network: the read asked first is answered first, so it LANDS, replacing every object of `mine`, and then the write's answer comes. The first version wrote a pause or a deal state onto the object the page had passed, which that read had just replaced, so the card kept saying «مفتوحة» although the server was right and no error was shown (review of Q1, M1; found by probes A1, A2, B1). The rule: **a write's answer is applied to the row by its id** (`renew` already did), and the test is a write that answers only after the read has landed (`_SlowWrites`: commit when called, answer when told), not only a write answered first. The same line was already wrong on the old return path (a reset read replaces the objects too), so one change closed both.
3. **A signal heard while a read is out must be read once more when it lands, not dropped.** `readMineAgain` returning at once on `_loadingMine` lost a moderator's decision made after the opening read was asked (probe C1): `ReadsAgainWhenShown` does not ask again. `_mineAgain` now also means «a push or a return came»: however many came, ONE more read, and none when nothing overlapped. The goods cubit has the same line (`listings_cubit.dart:616`), left to the goods lane.
4. **A required question's sentence belongs to the FIELD, not to its label or its key.** `SpecField.missingSentence` is the one place; `missingAnswerSentence` is the one door (`validateSpecField`) that every form, list and summary asks. The goods catalogue has a question of the same key and label, optional: a rule matched on either would have spoken for it too, and the guard test walks all three catalogues to show only `project|deliveryToSite` carries one. The site's mirror generator ignores an argument it does not know, so `--check` stays «current» until the site reads it: say the new field in the CATCH-UP, because nothing goes red.
5. **A score read off a model that does not carry a term counts «none».** The completeness card read the past works from `user.projects`, which the model built from `/me` never fills, so every percent was out of 100 with 10 that nobody could earn. On the phone that only moved the number every incomplete contractor saw (35 read 35, now 39): the card names only its top gap, which was never the works (it is the top gap only when the other four are done, and the card is then hidden), and which accounts see the card did not change. It is the SITE that draws the percent for every contractor with no cut and scores `projects.length`, so there «no contractor above 90» and «a contractor with a portfolio is told to add one» can really be seen: the CATCH-UP says so. A term the model cannot know is left out of what the percent is out of (and of the gaps), not counted short. The walk's «0%» on an account with «Nafath + FAL + name + photo» was the formula's honest answer for an account with none of its four terms: the photo it showed was the role's fallback avatar (`kContractorPictureAsset`, the worker with the plans), which an empty `imageUrl` draws. Before calling a score wrong, read what the account's own model holds, and what the page draws when the field is empty.
6. **A spelling guard exempts the owner's texts and stored values by REAL path, and pins that each exempt path exists.** The first version of the tanween guard named four legal files, three of which exist nowhere, and so would have refused a push on the day the owner's terms said «حاليا» and asked for an edit that moves `termsVersion` (everybody accepts again). The legal texts are `lib/data/privacy_policy.dart`, `lib/data.dart` (the terms, hashed), `lib/data/models/complaint.dart` (the complaints procedure and policy: «a change here is a change to a commitment») and `lib/ui/pages/complaints_policy_page.dart`. A stored option is exempt too: the project catalogue's «مسكون حالياً» is saved verbatim and the options are append-only, so the form says it as stored (the guard passes only that word, and a control pins that the option is still in the catalogue).
## 2026-11-27 — a group's «has rooms» reads the questions the SERVER matches, per param, and a spoken count is said once (pathwalk round 5, C1a: items 52 and 53)

1. **A derivation named for one param and reused for a second is a bug waiting for its first group.** `boardTypeHasRooms` («not land, not space») also drove the bathroom chips. `boardTypeHasCount(filter, offer, param)` answers once per param, and its memo key carries the param: a key without it answers the bathrooms with whatever the rooms cached first, which no test of one param alone can see.
2. **A group's «has this count» must read the questions the SERVER matches, never the hand list of filters.** The server's rooms threshold is `greatest(rooms, bedrooms) >= n` and the bathrooms threshold `bathrooms >= n`, each on the count the TYPE's form asks (`spec_fields`, which the app holds as the catalogue's `fieldsFor`), and once a count is chosen it leaves out every advert whose type states none. `kTypeFilters` is the hand-written list of what people filter a type BY (the owner's, plan §4), so a rule derived from it (the first rewrite, `typeFiltersFor`) withheld rooms and bathrooms from ترفيهي (a chalet and a rest house are asked `bedrooms` and `bathrooms`; a camp `bathrooms`) and bathrooms from تجاري (a clinic, an office and a gym are asked them), all of which the server answers (the reviewer ran it through G1: a chalet with three bedrooms is found by `rooms=3` under ترفيهي). The premises it was checked against were wrong: the plan's «leisure 0 of 4» counted `rooms` and `roomsCount` and missed `bedrooms`, and «commercial types ask no bathrooms» missed three. What the catalogue asks, by hand: rooms (`rooms`) in the residential homes, annex, hotelApartment, workerHousing, office and clinic; `bedrooms` in restHouse and chalet; `roomsCount` in hotel; `bathrooms` in those homes and studio, restHouse, chalet, camp, office, clinic and gym; nothing in صناعي, أراضٍ, مواقف ومساحات and قيد الإنشاء (the real win: their chips could only answer an empty board). It holds under all FOUR offer groups (sale, rent, wanted, other); the tests run each. So the counts are now derived inside `typeFiltersFor` from the catalogue (the hand entry only chooses the steps), one type alone offers every count it is asked, and `kCountFilterParams['bedrooms'] = 'rooms'` because the server has no `bedrooms` parameter and refuses it inside `spec`: the chip is labelled by the form's words («عدد غرف النوم») and sent as `rooms`.
3. **`find.bySemanticsLabel('…')` with a String is an EXACT match on the node's merged label, and a button's node merges the words of what it holds.** A badge or a button that should be read ONCE takes `Semantics(label: phrase, excludeSemantics: true, onTap: …)`: the exclusion removes the InkWell's tap action along with its text, so the tap must be put back on the node (a test performs `SemanticsAction.tap` on it). The first version of the buttons matched with `RegExp(RegExp.escape(words))`, which tolerated «الفلاتر، 3 فلاتر مفعّلة، الفلاتر، 3» (review L1): pin the label EXACTLY, and with nothing applied it is «الفلاتر» alone. An exact label is not enough either: with `onTap` on the Semantics and `excludeSemantics: false`, the InkWell's node is NOT merged into the label (two tap actions conflict, so it stays a separate node and the label stays clean) and a screen reader gets a second stop saying the word and the numeral again, so a mutant that dropped the exclusion stayed green (N12). The test also requires that NO node hangs under the button (`visitChildren`) and that ONE node carries the word. A `SemanticsHandle` must be disposed in the test body, not by `addTearDown`.
4. **A block moved UP in a lazy list reddens every test that read a block below it without scrolling, a scroll in a test is not finished until it settles, and an ABSENCE read where the lazy list has not built is vacuous.** Moving «المساحة» and «عدد الغرف» into the open section pushed «تاريخ النشر», the sorts and the price out of the 250 px cache (the drawer-order test, the hotel and villa test and board_ranges_test, each fixed by revealing the key first). A position read straight after `scrollUntilVisible` is stale until `pumpAndSettle`, so the order of two blocks is compared as content tops (screen top plus `ScrollPosition.pixels`). The mutation round drew «المزيد» under a group with nothing to hold and every test stayed green: its absence was read near the area block, not at the end of the list; `_toEnd` plus a control (the same scroll under a group that HAS the row) fixed it. And a field typed into must be followed by a pump before the button is tapped, because the board's «عرض النتائج» takes the draft as of the last build.
5. **A key is unique over everything that can be on screen together.** The goods drawer's header count and the goods page's «الفلاتر» pill were both `marketFiltersCount`: with the drawer open over applied filters a finder found two, and a missing header count would have passed on the page's pill (review L2). The header's is `marketFiltersHeaderCount`.
## 2026-11-27 — a notice that starts telling someone moves the old «tells nobody» pins of OTHER files, and an exclusion the first one implies is only testable where the first does not apply (pathwalk round 5, batch B1: complaint step notices, 0523)

1. **A test that asserts «nobody is told» of a step encodes the bug it pins, and it lives in the files that CALL the doors, not in the file that names the function.** 0373 held `[modA.length, modB.length]` equal to `[0, 0]` «of a reply», which was F57 itself. When the complainant's reply, attachment and withdrawal began to tell the moderators, four tests of 0373, one of 0375 (a moderator's inbox after a withdrawal) and the type pin in 0407 went red, and a grep for the new words finds none of them. Run every db file that calls the complaint doors before the push, and read each red as «a pin of the old behaviour» or «a regression» one by one.
2. **A second exclusion that the first already implies cannot be killed in an ordinary case.** A moderator who is the complainant or the respondent of a case is tied to it, so `complaint_conflict` already keeps him out of the moderators' notice, and dropping the explicit exclusions changes nothing in a case with a free moderator. The mutants that drop them (M9, X1) are killed only in an UNDECIDABLE case, where every live moderator is tied and the permit lets them all in. The fixture is three moderators, each tied by a different arm (the complainant, the respondent, one who filed against the complainant's number), and the file owns the live set for the run.
3. **0407's `[moderation, system, matchingProject]` pin counts the QUOTED names in the whole body, comments included.** One more doorbell with its dedupe is `[2, 4, 0]`; a comment that writes a type name in quotes moves the count without moving the code. Write the type in words in a comment inside a definer.
4. **The installed-text comparison would «kill» every mutant of a definer, and says nothing.** 0523's file-against-file test compares the installed body with the migration's, so any mutant is red there. The round runs each mutant against the AIMED behaviour test by name, shows the changed lines read back from the catalogue (a duplicate line removed does not show in a set difference: use `diff`), restores the migration's text through its own REVOKE, and runs the whole file as the closing control.
5. **The respondent's own notice and the moderators' doorbell share one title.** «رد جديد على الشكوى <n>» is the respondent's notice (`moderation`) and the moderators' plain-reply doorbell (`system`): the same words, two kinds. A respondent who is also a moderator holds ONE, his own, because his exclusion keeps the doorbell from him. The test counts by title for him and reads the type, so a doubled notice cannot hide behind a count of one kind.
6. **A window narrower than the stated one passes every test that checks only «at once» and «past it».** The first round of 0523's test had no case between them, so a quarter hour cut to a second (K1) or to five minutes (K2) survived. Pin each side: an unread notice 14 minutes old still stands for the next reply, one 16 minutes old does not. The digests' own windows (0298, 0509) have the same gap and were not touched.
7. **A plan test that EXPLAINs a copy of the function's query cannot go red when the function changes; read the INSTALLED statement, as the owner.** Dropping `type = 'system' AND by_system` from the definer's probe (K3) left the copy's plan on `notifications_system_recent`. The statement is cut from `pg_proc.prosrc` (the doorbell's INSERT, found by its `FROM moderators m,`), its plpgsql variables become the typed parameters plpgsql makes of them (`v_case $1` … `c.id $8`, each asserted present and none left over), and it is `PREPARE`d and `EXPLAIN (ANALYZE, BUFFERS) EXECUTE`d in a rolled-back transaction with `plan_cache_mode` forced to custom and then to generic (a pooled connection is on the generic plan by the sixth call; `auto_explain` in a fresh session reads only the first). `PREPARE` is the session's, so `DEALLOCATE ALL`. No superuser: the first version of this test logged in as the container's `postgres` for `LOAD 'auto_explain'`, which is refused to every other role, and a test that needs a superuser's password is a new dependency of every database the suite runs on. `enable_seqscan = off` because the property pinned is «the predicate can be served by the index», not a cost decision on 3,300 rows: on a database whose notifications indexes were bloated by earlier suites (9,146 pages holding 300 tuples) the planner rightly took a seq scan and the test went red with no mutant. And the index it pins is its FIXTURE's: at about 1% unread `system` notices the planner may take `notifications_unread` instead (an unparameterised scan of every unread `system` notice, once per moderator, 5 to 15 ms under the case's lock), and by 5% unread it is back; bounded, accepted.
8. **A plan's table of cases is a claim to test, not a source.** The plan said a file landing after a case closed is an internal line and tells nobody. That is true of a withdrawn case, or one past the 15-day appeal window; a resolved or rejected case INSIDE the window takes the file as a public line with the closed status, so it is an attachment and rings the free moderators (pathwalk's decision: the standing rule, as it has told the respondent since 0373). The test has all three. To age a closed case the intake date goes back too (`closed_at >= registered_at` is a CHECK), and `registered_at` is frozen outside ETL mode.
9. **A comment in a migration that names a rule of ANOTHER batch must say whether it exists yet.** 0523's header said «the app never mutes a notice that opens a moderator queue»; at that head `channelFor` mapped `system` to a switch that can be turned off. A migration's sha is locked once it is applied, so a sentence can only be contradicted later, never corrected.
## 2026-11-27 — dropping a call to a predicate drops every arm of it, and a named refusal's words are searched in every test (pathwalk batch A3, item 41, migration 0524)

1. **A bar that is a call to a shared predicate carries all of its arms, the identity included.** Decision W on `verification_decide` was one call, `accounts_related(app_account_id(), p_account)`, and that predicate's FIRST arm is `p_moderator = p_subject`, so the same call was what refused a moderator his OWN request (0351's header says so in words). Dropping the call for «any moderator verifies any user» would have let him approve himself. The refusal is restated as its own line (`verification_party`), before the verdict word and the lookup, and a test deciding his own request with a word that is no verdict pins the order. Before removing a call to a shared predicate, read its arms and say which you still want.
2. **`schema-audit` searches every test and source line for the WORDS of a refusal that carries a NAME, so the words must not be common ones.** The first message said «verification request»; `backend/api/test/verification-admin.db.test.ts:144` has a regex literal over a signed URL, `signed/verification/…`, and the audit read «verification» inside our message as a test matching a named refusal. A test that pins a migration's text must also not hold the message whole on one line: it assembles it (`['a moderator does not decide', 'the badge of his own account'].join(' ')`). Pick the words, then run the audit, before the test file is written round them.
3. **A plpgsql guard that compares a parameter with `=` fails the NULL audit; `IS NOT DISTINCT FROM` the (never-NULL) caller says the same and names the NULL.** `p_account IS NOT DISTINCT FROM app_account_id()` is false for a NULL account, which then falls through to `verification_missing` as it did before the bar was dropped.
4. **«Two stuck at once» may not be buildable, and then the once-a-day key's grain is pinned in time.** For reports two can wait on one bench (0519). For a verification request the stuck state is «the applicant is the ONLY live moderator», and a request is one row per account, so there is never more than one. The test raises one, takes that moderator off the list, makes another the only one with his own pending request in the same day, and expects a second event: a rule that forgot WHICH request it raised (one `verification.no_decider` row in 24 hours silences every request) raises nothing for him.
5. **`owner_alerts_sweep` is restated by every new kind, so its test is «the last body plus exactly the kind and its arm».** The sixth kind is 0519's body with one list entry and one `ELSIF`, written in the test apart from the migration and applied to 0519's text, with the index naming the same six kinds. The next kind's author changes both lines and the test, and nothing else may move.
6. **A fixture phone number is declared, never assembled.** The API test's second moderator was first written `['+966', '5524', '61001'].join('')` with the comment «built at run time: no number is written down». At run time it is a nine-digit Saudi mobile that is in no list, and splitting it hides it from the ratchet AND from the export-backed check, the one check that can tell a customer's number from a test one. A new fixture number is added by writing it whole in the test and running `cd backend/etl && npm run numbers:refresh`, so the change to `fixtures/known-numbers.txt` is a visible line in the diff. (The nine-digit numbers the db tests build as `+9665…${seq}` are the house convention of thirteen files and were left as they are.)
7. **A sentence that promises that someone else will act is true only if someone else exists, so the server says so, with the predicate the alert uses.** The moderator's own card said «يبت فيه مشرف آخر» in exactly the state the stuck-request alert exists for (he is the only moderator). The card now asks `verification_another_moderator()`, which is `app_is_moderator() AND NOT verification_nobody_may_decide(app_account_id())`: the promise is made exactly when the alert would not fire. Read in a CASE that is true only for his own row, it costs one point read of the live moderators, and not even that on a page without his request.
8. **A mutant that restores ONE arm of a shared predicate needs a fixture that has that arm alone.** The reverse review arm (`r.rater_id = p_subject`, they rated the moderator) was in no fixture, so only the body pin died when it was put back. Each arm of the old bar has its own tie in `TIES`, built so that no OTHER arm of the bar is also true where that is possible (a rating rides on a job, so the job's arm is not in the mutant).
## 2026-11-27 — a floating button over a list: the room is measured in the real button, a button on a route the list's page does not rebuild must be TOLD, and a callback asked for between frames never runs (pathwalk R5, batch C1b, item 51)

1. **A flat `90.h` is a guess about the button, and it is wrong in three places.** The extended button is 56 high with a 16 margin and does not shrink on a short phone, so `90.h` is 90 at the design's height, 72 at 640 (exactly the button's top) and 103 on the owner's phone; a gesture bar lifts the button by its inset and the flat number never knew. `floatingButtonRoom(context)` (`hides_while_scrolling_down.dart`) is `56 + kFloatingActionButtonMargin + 16 + MediaQuery.paddingOf(context).bottom`, and `test/floating_button_harness.dart` measures the real button on four faces, so a theme that changes the button's height is red there, not on a phone.
2. **The last row is the footer, not the last card.** `ListEndFooter` is under the last card, so the card cleared the old room by the footer's own height and only the footer (its «عرض المزيد» and «إعادة المحاولة» buttons included) stood under the button. A check on the last CARD passed the old layout on the face where it failed; assert the footer and the gap (16) too.
3. **A floating button whose route does not rebuild with the list must be told when the list changes with no scroll.** `HidesWhileScrollingDown` looks where the list stands when ITS wrapper rebuilds, and a Scaffold's button is not rebuilt by a search box or a filter inside the body. «مشاريعي» swaps its list for the empty state under a hidden button, and a list that is gone cannot be scrolled to bring it back: the page's only way to a first project stayed hidden. `HidesWhileScrollingDown.listChanged` (and `MyRequestsPage.listStand`, set after each frame to the row count, none being the empty state; a `ValueNotifier` tells only when the value changed) is the word. The test builds the button's widget ONCE, so a rebuild of the page does not rebuild the wrapper, as in the route; built inline it passes for the wrong reason.
4. **`WidgetsBinding.addPostFrameCallback` called from a listener, between frames, schedules no frame.** The callback ran only when something else drew a frame: in the test the button stayed hidden through every `pump` after the page's word, and on a phone it would have waited for the next touch. Call `ensureVisualUpdate()` beside it (the existing look was always called from `didUpdateWidget`, inside a frame, which is why it never showed).
5. **Measure a covered tap target with a grid and the hit-test path, never one point and never a tap.** The place a hidden button stood falls in a gap between cards, or on an advert, at some faces; one point read «no card there» and was wrong. The test scrolls on in small steps with the button hidden, probes a 5x5 grid of the old rect with `tester.hitTestOnBinding`, and requires that no touch reaches the button's render object and that some reach a card. `tester.tapAt` there opens the card's page and the test is then looking at another route.
6. **A sheet dragged by a finger lands short of where it was sent (the touch slop, about 20 px).** Read the sheet's top from its list and judge by what it reads; a test that sends 0.45 and expects 0.45 fails at 0.43 for no fault. Keep stops at least 0.02 away from a threshold (the button's «above half» rule), or either answer is right and the test says nothing.
7. **A card outside the viewport but inside the cache extent is offstage to `find`** (`docs/LESSONS.md`, goods B7): a geometry check over a lazy list's cards needs `skipOffstage: false`, or it measures the cards that happen to be visible.
8. **Mapbox's two marks stand where the PLATFORM puts them, and the first build measured one platform.** The map's «أضف عقارك» was built at the right, 16 above the sheet, on the premise that the wordmark and the «i» stand at the left. That is Android's layout. We set margins and never a position, so iOS' defaults stand: the wordmark `.bottomLeading` (85 x 21), the «i» `.bottomTrailing` (a 44 x 44 box that takes the touch over all of it), and the plugin's `OrnamentMargins` hands the SDK (left, bottom) to the first and (RIGHT, bottom) to the second, so `attributionLeft` is ignored there. Leading follows UIKit's direction, not Flutter's: on an iPhone in English the «i» is at the right where the button stood, on an iPhone in Arabic the wordmark is. A render in the phone's face with the marks drawn from the SDK values found it (the review of C1b, H-1). The button now stands at `MapOrnaments.clearOfMarks` (the marks' margin, the safe area's bottom inset under an iOS map that reaches the foot, the tallest mark, a gap): above both marks on both platforms, no platform branch, about 40 px of map. `test/add_button_map_marks_test.dart` builds the marks from LITERAL SDK sizes (read from the Swift sources and the maps-logo and maps-attribution 11.30.0 AARs, not from our constants) and holds the Android layout and iOS in both directions. When a widget of ours shares a corner with a platform view's ornaments, measure the ornaments on every platform before choosing a side.
9. **A hidden thing that follows its anchor is still on screen for the length of its fade.** The map button faded above half of the map but kept riding the sheet up to 0.8 and sat over the search row and «الفلاتر» for the 150 ms of a fast drag (review N-4). Park it where it was at the threshold (`math.min(fraction, _addButtonHidesAbove)`), and test the parked rect against the row it must not reach.
## 2026-11-28 — a choice nobody made is never sent, a count has three units, and a test that cannot rebuild the page cannot see a sync (pathwalk R5, batch B2: items 45, 47 and 48, found 1 and 2)

1. **A choice drawn as made before the person has made it files for them, and the tests that file on it pin it green.** The complaint type started on «إعلان عقاري», the report reason on «محتوى مسيء» and a moderator's closing action on the case's last action (a request for a clarification, which a reply leaves standing): every one sent a value nobody chose, and `_fillAndFile` asserted `'category': 'ad'` on the default. Start with nothing, say so under the picker when a send comes with none, and make the tests that file tap their choice. A sampled hunt for the same pattern found three; `RadioListTile`, `ChoiceChip` and enum-initialised state are the places to look.
2. **`RadioListTile.checked` under a `RadioGroup` is the constructor's argument (null), not the state.** The first "starts with no reason" test read it and could not fail; `tester.widget<RadioGroup<T>>(...).groupValue` is what a tile draws as selected. A test of a `RadioGroup` that never reads `groupValue` is vacuous.
3. **A name has three lengths and a mutant kills only one of them.** The server's `left(btrim(name), 80)` counts CODE POINTS. UTF-16 units (`substring`) and grapheme clusters (`characters.take`) each differ from it on a different input: an emoji at the limit splits under units and survives under graphemes, 80 letters each with a shadda keep 80 under graphemes and 40 under code points. Both fixtures are needed (M17 and M17b, each killed by one only); `cutTextToCodePoints` is the one that agrees with the server.
4. **A test of «a later load never overwrites typing» that does not rebuild the page cannot see a sync in `build`.** The first version emitted the cubit and pumped; a mutant that wrote the name in `build()` survived, because nothing set the page's state. The test now taps a card after each late load. Where the page does not listen to what changed, give the test its own reason to build.
5. **`tester.ensureVisible` on a card in a lazy form puts it at the TOP and unbuilds the fields far above it.** `_fillAndFile` filled the name after choosing the type and found no name field. Fill what is above the control first. And an ABSENCE assertion («the picker is not built at the phone's height») is the precondition of a scroll-back test, not a side remark: without it the test passes on a view tall enough to build everything.
6. **A pending `Timer` left by a disposed page is caught only by the test's own end, so the test must end before the timer fires.** The dedicated test pumped past the 30 seconds, the orphan timer fired harmlessly and the test passed; the same mutant died in nine other tests by the framework's «Timer still pending» check, which is the wrong test to find it in. End the test with the page closed and the clock where it is.
7. **`tester.tap(find.text(hint))` on a `DropdownButton` with no value warns «would not hit test» though the list opens.** The hint is not what takes the tap. Tap `find.byType(DropdownButton<T>)`, and run with `WidgetController.hitTestWarningShouldBeFatal = true` (not the bare `hitTestWarningShouldBeFatal`, which is not an identifier in this Flutter).
8. **A quiet read that shares a per-address meter with the person's own moves is spaced from the QUOTA, not from how slow it feels, and the signal that arrives inside the gap is owed, not dropped.** `/complaints/track` shares one meter (60 an hour, 200 a day, per address) with the complainant's reply, appeal, withdrawal and attachments; `ShownPageNudge` fires for every push (it carries no case, so «a push about this case» is not built and the gap is the only bound). The first gap, 30 seconds, was chosen by feel: a push every ten seconds made 120 reads an hour, twice the meter (the review's P1). The gap is now 120 seconds, at most 30 an hour, half. One read when it ends however many signals came; the person's own lookup, move or upload that answers the case clears what was owed (a read after it adds nothing); and a read owed while the page is covered, or the app is in the background, is NOT made then: it waits for the page to be shown (the mixin's own signal), and that read starts the next gap. A write counter (a lookup, a move and an upload each begin one) keeps an older read from landing over a newer answer.
9. **A failed golden run writes `test/failures/*.png`, and `git add -A` from `mobile-app/` takes it.** The four diff images were staged with the regenerated golden. Regenerate with `--update-goldens`, delete `test/failures/`, and add by path.
10. **A timer's callback has to ask whether anybody is looking.** The first gap's timer read whether the page was shown or not (a covered page, a background app) and spent the meter on a screen nobody saw. `ReadsAgainWhenShown` now exposes `shownNow` (the same TickerMode signal its own reads use) and the page adds the app's lifecycle; a test covers each (a pushed route, `handleAppLifecycleStateChanged` through inactive, hidden, paused and back).
11. **A sentence a refused send says must be put where the person can see it, with the keyboard in the test.** The type's sentence is the foot of a picker 430 px tall; the page brought the picker's TOP into view, and on a phone with the keyboard up the sentence was under it (the review's P4). A refused send puts the keyboard down (`FocusManager.instance.primaryFocus?.unfocus()`; a tap on a button does not) and brings the SENTENCE itself to the middle of the room. A test sets `tester.view.viewInsets` (an 800-high view, 300 of keyboard) and asserts the sentence lies inside the ListView's rect, and that no text field has focus. The first fix for the OTHER refusals moved them only if hidden and moved only forward: a lazy list moved the content up by 224 px when the sentence was inserted (the unbuilt rows above are re-estimated) and the sentence stood under the bar. One rule, always, no direction.
12. **A test that says «looks nothing up» must count the requests.** The first one handed the page no client, so a lookup failed in silence and drew nothing, and an automatic lookup on the way in left it green (the review's V1). The case page hands `ComplaintsPage` a client through `complaintsApi`, and the test asserts the register was asked zero times on arrival and once, with the filled number and phone, on the press.
13. **A put-away box keeps its text when the three boxes share one controller.** A quiet read that closed the reply box on a case that closed also cleared `_message`; switching boxes by hand keeps it, so the read must too (it cleared a long clarification the person was typing). The next box they open (the appeal) shows it.

## 2026-11-28 — a silent default hides in the restore as well as the initialiser, a day budget is the app's and the day is Riyadh's, and a mutation helper that restores with `git checkout` restores to the last COMMIT (pathwalk R5, batch Q2: «إعلاناتي», the property form's role, the ad queue's blank name, two of B2's nits)

1. **A silent default lives in four places, so make the field nullable and let the compiler list its readers.** The property form's `AdvertiserRole _role = owner` was the obvious one. The others: `_roleFromName` fell back to the owner for an empty or unknown name (a draft with no role came back as «مالك»); the restore turned the retired «مفوّض» into the owner (a role nobody picked, pinned by an existing test as a rule: grep the tests for «comes back as» when a default goes); and the preview card needs a role to draw, so it needs a placeholder that is never sent. Drafts saved by an earlier build hold the old silent `owner` and cannot be told from a pick, so this build writes `draftVersion: 2` in every draft it saves and restores a draft without it (or under it) with no role chosen; a role field whose old values include a silent default needs a version marker, because no test of the value can tell the two apart.
2. **A budget that must outlive the page is a static, and a static carries from one test of a file to the next.** `ComplaintQuietReads` counts 60 quiet reads per Riyadh day for the app; `complaints_reads_again_test.dart` makes 30 of them in its steady-stream test alone, and the others after it draw on the same count, so it would have gone red by growing, not by breaking. Every file that drives the page `setUp`s `ComplaintQuietReads.forget`. The day's key is `riyadhDate(clock())`, and the test's boundaries sit where Riyadh's midnight (21:00 UTC) and UTC's (00:00) and this Mac's (CET: 23:00 UTC) all differ, so each wrong key has a test that sees it.
3. **Ask the budget after the gap check, count it when the read is about to be made.** A push heard inside the gap is only OWED; spending the budget on it would pay for reads that were never made. The mutant that asks first is red because the alternating test pushes inside the gap on every second read.
4. **A mutation helper that restores with `git checkout -- <file>` restores the last commit, not your working tree.** The first mutant of item 3 ran on an uncommitted fix and its restore wiped the fix. Commit the fix before the first mutant, and run the control arm on the committed file.
5. **A comment that says a surface «keeps its place» is a claim: grep its readers before writing it.** The ad queue's comment, a CATCH-UP line and a commit message said the advert's number «keeps its own place, the call button of the advert's page». No such button has existed since 10 Nov (`sponsored_ad_page.dart` reads no number; `core/src/ads.ts` publishes it nowhere), and the site lane would have read the line and kept or put back a number. The queue row was the only place the app drew it, and only for a blank name; after the batch it draws it nowhere.

## 2026-11-29 — a code in a right-to-left hint is drawn in the bidirectional algorithm's order, not the string's: write the example with a Latin letter and read the glyph boxes to check it (goods, batch B8c)

1. **In a right-to-left Flutter paragraph, digits after Arabic letters are Arabic numbers, and what stands between two of them decides whether the code stays one run.** «.», «/» and «:» are common separators and keep the number in one run («42.5N», «3/4», «1.6» draw as written).
2. **«×» (U+00D7) is a neutral and «-» joins only plain numbers, so either one splits a code into runs that are laid out right to left.** «لكابل 4×16» drew «16×4» and the tyre size «17.5-25» drew «25-17.5»; a seller reads the example against the sheath or the sidewall, left to right, and learns the order backwards (for his 4x25 cable he types 4 as the section).
3. **A Latin letter starts a left-to-right run and keeps the whole code as printed.** «4x16», «17.5R25» and «E7018» draw as written. Write no bidi control characters to force an order (U+200E and its kin): nothing refuses one in a hint (`kOtherForbidden` cleans only a seller's written «أخرى»), and it cannot be seen on review.
4. **Check an example code by reading the DRAWN glyph order, not the string.** `getBoxesForSelection` one character at a time, sorted by `left` (`drawnLeftToRight` in `goods_hints_materials_widget_test.dart`). The order is the algorithm's, a property of the characters and not of the font, so a test in the test face holds; keep a control that reads the old «4×16» as «16×4», so the reader is known not to be blind.
5. **A size is not a code.** «40×20×20» and «120×60» draw reversed and read the same either way; only a code printed on the product (a sheath, a sidewall, a rod's box) is held to its order.

## 2026-11-28 — a box that starts from the last move's record sends the last move again, and a draft kept per case is spent by the send the door accepted (pathwalk R5, batch B4, item 01: the moderator's note box on «الشكاوى»)

1. **A field filled from the record is the last action's words in the next action's box.** The register's file carries `resolutionNote` (what the complainant is reading, «A move with no note keeps the note the complainant has been reading», 0352) and the page put it in the box when «ملف الشكوى» opened. After a clarification request the box held the request, the closing rule («write the reason for closing») was already satisfied by it, and «تمت المعالجة» sent the request as the closing words. The prefill is gone for an open case: the timeline already shows every stage's note, and the box is only what the moderator types for the move he is about to make.
2. **A per-key draft map outlives its send unless the send's success empties it.** `_notes` kept one controller per case and nothing cleared it; the push re-read and the file read both left it. `_spendNote` clears (not drops) the controller after a move the door ACCEPTED, so the field drawn keeps its place and no other case's draft or the keyboard focus moves; a refused move (the page's rule, 409 routed, no network, any failure) keeps the words, and a draft leaves with its case only when THIS page closed the case or got 409 closed / 404 for it. A case that leaves by a re-read (closed by another moderator, withdrawn) and comes back on an appeal still shows the moderator's own unsent draft: a quiet read replaces the rows with the first page, so dropping the drafts of cases it leaves out would erase those past page 1, and keying a draft to `appealCount` was not built (the lead's call, 28 Nov).
3. **Test «a refused send keeps the words» against every refusal, and the empty-after-accept test needs the case to still be there.** A closing move takes the case out of the open half, so the box is invisible; the test brings the case back through a second read (the tab, or a push) and reads the box then. A mutant that clears BEFORE the send is killed only by the refusal tests, not by the accept tests: the existing «last action is a request for a clarification» tests were the ones that caught it.
4. **Read a focus claim in a test with the field's own `EditableText.focusNode`.** `tester.enterText` focuses the field; the assertion that emptying another case's box left it focused is what kills a mutant that unfocuses on clear.
5. **A box that takes words while its move is out loses them to the accept.** The accept empties the box, so words typed while the request was in flight vanished without a sign (the review's S1). The box is `readOnly` while its case is busy (the site disables its box the same way), and a test holds the decision with a `Completer` and reads `TextField.readOnly` during the move and after it.

## 2026-11-28 — a heading beside a seal, the platform's own seal at nine places, and a row that fits at one text size only (pathwalk R5, batch A4: item 50)

1. **A rule two places must agree on is tested against the two DRAWN widgets, not against the getter both read.** `UserModel.showsOfficialMark` serves the header's seals and the verification card's heading; the agreement test pumps both over the same account and compares «a seal is drawn» with «the card dropped «غير موثق»», so a getter both got wrong the same way still fails. A mutant that made the header read «نفاذ» alone died there and in the card matrix.
2. **A field-by-field merge loses every field added after it was written.** `UsersCubit._takeInto` copied «نفاذ» and not «فال», so a licence granted or lapsed after the first read never moved the header's seal or the card's heading. The batch's test gives the two seal flags a different value in the held and the read account and nothing else: `_takeInto` copies fourteen fields, and the other twelve are checked by hand (none is dropped), not pinned. A merge that is edited again needs the held account and the read one to differ in the field it adds.
3. **A model reader fed only by an API mapper that already makes the value a bool cannot be mutated through the mapper's tests.** `publisherVerified != false` survived the queue tests because `_fromQueue` always handed the model an explicit bool. Test `Property.fromJson` and `Listing.fromJson` from raw JSON (absent, `'true'`, `1`, `''`) beside the mapper's own test.
4. **A card that fades in (`EntranceAnimation`) has NO semantics until it is opaque.** `find.bySemanticsLabel(meaning)` found nothing in the home strip's rated card until a second `pump(const Duration(seconds: 1))` had run. (The first version drew the seal as a `WidgetSpan` inside the name's rich text, where a screen reader read its words merged into the line's label; lesson 9 is why it no longer does.)
5. **A fit measured in the test font is a fit of the test font, and `getSize` is the size before a `FittedBox` scales it.** Three 16-px seals beside the role chip overflowed the chat card by 4.4 px at text ×1.3 on 360 wide, but only in the TEST face, which draws every glyph a full em wide; on the phone's own font (`assets/fonts/font.ttf`, as `contractor_card_response_words_test.dart` loads it) the cap never engages at 320, 360 or 400 wide up to ×2, the seals stay 16 and the long name keeps more than 20 px (the test's floor; `chat_card_seals_phone_face_test.dart`). The cap (`0.4 × row − 10`, so both caps binding sum to the row) stays as the guard for a wider face. The first test read `getSize` (always 16) and found the name only by presence; the tests now read `getRect`, the PAINTED size, in both faces, and the mutant that shows it is the cap cut to `0.15 × row − 10` (19 red, run 9 Dec). **Corrected 9 Dec (review of A4's second push, D1):** this lesson first said a `BoxFit.contain` mutant «that grew the seals to fill the cap» was killed by the change. It is not killed, and cannot be: under the loose constraints a Row and a `ConstrainedBox(maxWidth)` give, `RenderFittedBox` sizes `contain` and `scaleDown` alike from the child's own size (`constrainSizeAndAttemptToPreserveAspectRatio`), so `contain` never grows the seals here. It is an EQUIVALENT mutant (survives, 86 green, run 9 Dec), and the «grows to fill» it was named for was never shown to fire: aim at a mutant whose effect you have printed.
6. **A new row above a list's tabs moves them under the pinned bar, and `scrollUntilVisible` stops at «visible».** The public profile gained a marks row for a verified account and the tab tap landed on the app bar (a «would not hit test» warning, then a wrong read). Centre with `Scrollable.ensureVisible(element, alignment: 0.5)` before the tap.
7. **`numbers:refresh` reads TRACKED files only.** A new test file with fixture phones must be `git add`ed first, or the refresh reports a count and adds none.
8. **A repo guard that names `Icons.verified` lists each allowed file with its exact count, reads code lines only, and matches the whole word.** `verified_user`, `verified_outlined` and `verified_rounded` are other icons; a comment may name the icon; a second use in an allowed file is a new use. The guard has its own probe test, so a loosened regex fails.
9. **A seal that is the last span of a two-line, ellipsized rich text is cut off with the words.** The home strip's rated card put the platform's seal in a `WidgetSpan` at the end of `Text.rich(maxLines: 2, overflow: ellipsis)`: for a name that fills two lines the widget stayed in the tree and read 14 wide, but it was never placed (its painted rect is NaN), and the first test counted the widget and read `getSize`. Draw a mark BESIDE the text (a `Row` with `Flexible(Text)`), and assert the painted rect is finite and inside the card, in the app's own font, for a short name, two lines and more (the reviewer's S1). A repo test also reads every file that draws the seal and fails on one inside a `WidgetSpan`.
10. **A copy read earlier speaks only for a source that did not answer.** The property page OR-ed the profile door's answer with the queue row's `publisherVerified`, so a rename after the queue was read left the stale seal on a page whose profile already said «not verified» (the reviewer's N1). Read `profile?.flag ?? rowFlag`, never `(profile?.flag ?? false) || rowFlag`, and give the test a profile that says false over a row that says true, and the other way. The goods page had the same line and gets the same rule.

## 2026-11-29 — A coverage walk written as a list of what is covered skips the one nobody listed: the «أخرى» type of the general group sat outside the hint walk by two rules at once (goods, batch B8d)

1. **B8a to B8c walked `kHintedFamilies` (four of the five families) and skipped every «أخرى» type.** `otherMiscGeneral`, the one type of the fifth family, was outside the walk by the family list and by the «أخرى» skip together, and the counts printed in the walk's own test (119 types) agreed with the walk, because they were counted through the same filter.
2. **A list of what is covered fails silently for the entry nobody wrote down; a walk of everything with an exemption by name fails loudly.** B8d deleted the family set, the key set (`kSharedBlockKeys`) and the skip: the walk takes every type of `kListingTypes`, and a test holds `ListingFamily.values` to the five written out, so a sixth family is a red test and not a skipped one.
3. **A mutant that gives a walk back one of its skips shows who else sees the hole.** Re-adding the «أخرى» skip alone is refused by three tests that count what the walk covers (146 types written out, the five families, the 27 «أخرى» types); re-adding it with a hint removed is refused by those three and by the literal pins and the widget tests, and «EVERY question has a hint» is blind to it (`goods/b8d-mut/M4-A1`, `M4-A3`).

## 2026-11-29 — a notice about a block carries no actor, a new final refusal waits for the app that can read it, and a trigger that closes rows locks what the doors' in-flight inserts hold (offrw, the block batch: 0525, 0526, BL0 and BL3)

1. **A notice written because of a block carries NO actor, to both sides.** The inbox hides every notice whose actor the reader has blocked (`myNotifications` in `backend/core/src/notifications.ts`: `NOT EXISTS (… b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)`), and the badge leaves out what the list leaves out. A notice to the customer that names the contractor she just blocked as its actor is hidden from the very person it was written for; one to the contractor that names the customer is hidden too if he has blocked her back. `trg_blocks_tell` (0525) writes both with `actor_id` NULL and `by_system`. Before you write any notice from a block, a report or a moderator's move, read who the inbox filters it from.
2. **«Tell both sides» is the owner's exception to AGENTS.md's «the person who acted (they know)».** The owner, 27 Nov 2026: a customer's block that ends a contractor's waiting offer tells the contractor AND the customer. That notice goes to the customer once per block, whether one offer ended or several, and opens «طلباتي» when several did. It is an exception for this one action. It does not license a notice to the actor anywhere else.
3. **A local-first mirror turns a new refusal into a retry that never ends, unless the app learns the refusal is FINAL.** `BlockedUsers.block` held the block locally, hid the person at once and sent it later. `BlockedApi` treated only a 404 and a 409 `self` as a refusal, and anything else as «keep it and send again». A 409 `block_hired` from the new trigger would have hidden a hired contractor from his customer and sent the block again at every sync for ever. The fix had three parts:
   - The refusal is final, and the undo is complete: the mark is dropped, the id and the name are removed, the change is saved, the page is told, and the send is never retried.
   - A signed-in block by account asks the server FIRST, as the block by content always did.
   - The app that can read the refusal is INSTALLED before the server that sends it is deployed. BL0 went to both phones before BL1's deploy. A server batch that adds a refusal to a local-first door waits for its app batch, in that order.
4. **A put-back must know whose list it is putting back into.** A queued block refused while another account's list is loaded removed that account's own block of the same person and saved the removal. The edit check alone did not catch it, because a mark read from disk has no edit time, and `load()` clears them all. A generation counter that `load()` bumps guards it (`_putBack`). The first mutation round found nothing holding that guard (review L-2, R6).
5. **A wait that shows nothing invites a second press.** A server-first block takes up to the client's 20 s timeout, and a press that changes nothing on screen gets pressed again. Two PUTs were sent, `onBlocked` ran twice, and on a page whose `onBlocked` pops, the second pop closed the page beneath it (review L-1). The menu now guards each key (`account:<id>`, `content:<kind>:<id>`, `lookup:<kind>:<contentId>`) and shows a spinner while the server is asked.
6. **A trigger that closes rows locks what the doors' in-flight inserts hold, not only the rows it can see.** `trg_blocks_tell` ends the pair's pending offers. A first offer still in flight is not yet visible to the trigger's statement, so locking the projects with a pending offer misses it: it commits after the block and survives. What the in-flight door DOES hold is the contractor's account (`quote_send_lock` takes it FOR SHARE, and so does the deal's proposal for the person it names). So the trigger takes both accounts of the pair FOR NO KEY UPDATE, in id order, before anything else. Then it locks the projects, then it raises the two refusals before any write, then it writes. FOR UPDATE would also block every foreign-key check on the account (the house rule).
   - **The ads are NOT locked.** The deal doors lock the ad first, and the proposal takes the person it names after the ad, so an ad lock taken after the accounts can deadlock (40P01) with a proposal. Taken before them, it can deadlock with `account_delete` the other way. The account lock already serialises a proposal in flight.
   - `application_requote` was DROPPED. Nothing called it, and it was the one function that took a quote's lock before an account's. With it gone, «account first» holds for every function that locks an account.
7. **A liveness check read before the lock passes an account whose deletion is in flight.** `request_invite` asked the directory (`invitation_contractor_shown`) and only THEN took the contractor's account FOR SHARE. An invitation that arrived during `account_delete` passed the check, waited on the lock, and wrote an invitation row for a deleted account. The race script showed it (`races-invite.mjs`, case K2; review K10-1). 0526 reads the directory again after the lock. The house rule (0440, 0444) is «the account row FOR SHARE before the person is read as live». A check that comes before its lock is a check on the past.
8. **`\b` does not end a migration number: `_` is a word character.** `grep -E '\b0528\b'` matches nothing in `0528_a_….sql`, so a renumber check written that way prints clean whatever the tree holds. Write `(^|[^0-9])0528([^0-9]|$)`, or map the old and new names pair by pair. BL1 and BL2 were renumbered 0528/0529 → 0525/0526 that way: 118 lines, numbers only.
9. **A hint that grows must lose its line cap, and you check it at 2.0 text scale.** S19 more than doubled the «ملغي» chip's hint, from 32 to 63 characters. At 2.0 (Android 14's largest font size), `maxLines: 2` cut it just before «حظرك», which is the clause the batch added. It fitted at every scale up to 1.75, and the builder had measured only 1.0 (review L-1). The hint now has no cap. A refusal of two sentences (S6 + S7) gets 8 s instead of the SnackBar's default 4 s, for that refusal only (review L-2).

## 2026-11-28 — a door that waits for a row lock reads the clock AFTER the lock, and a race test finds its waiter in pg_locks (pathwalk R5, batch B3: the SLA-pause race, 0527)

1. **`now()` is the START of the transaction, so a door that reads it in DECLARE and then waits on `FOR UPDATE` computes with a clock older than whatever the winner of the lock committed.** `complaint_decide` and `complaint_respond` took `v_now := now()` and then banked `v_now - sla_paused_since`; a moderator's request for a clarification that committed in between made that negative and `complaints_sla_paused_check` refused it (23514, a 500 to the moderator, a failed reply to the complainant). The fix is one line per door, `v_now := clock_timestamp()` right after the lock. Whoever holds the lock reads a clock later than anything a transaction committed before it wrote, so no interval from a stored time is negative and every stamp the door writes on the case row is ordered by the lock (the timeline line, `updated_at` and the notices keep the request's start). Any new door that stamps a row it locks does the same.
2. **Sweep a clock fix by the TABLE, and say what is left alone.** The four functions that `UPDATE complaints` are the whole set (`0527`'s test pins it, so a fifth fails until it is classified). Three are changed: decide and respond (the fault) and withdraw, which could not be refused by the race but stamped `closed_at` with the request's start. **`complaint_appeal` is left alone, and a test pins that.** It subtracts no pause, so a negative `v_now - closed_at` is only «not past the window» and no CHECK can refuse it; read after the lock it would instead refuse an appeal pressed inside its 15-day window that waited for the case's lock past the window's end (`appeal_closed`). A fix that turns an answered press into a refused one is not a fix: a clock read after the lock moves every stamp AND every window test, so ask of each door which of the two it does. A compare-only read (`now() - closed_at <= window` in `complaint_takes_evidence`) reads a negative as «inside» and writes nothing, and was left alone too.
3. **A race test finds its waiter in `pg_locks WHERE NOT granted`, never in `pg_stat_activity`.** The owner is no superuser, so another backend's `wait_event_type` reads NULL to it and the first version polled for 15 seconds and reported «never queued». The racing call is still a query object (14 Nov), and the poll also fails at once with the call's own answer if it returns before it queued.
4. **The deterministic form of «4 refusals in 40 rounds»:** W's transaction BEGINs first (its `now()` is fixed there), H then takes the lock and writes, W makes the call and is seen queued, H holds 150 ms more, reads `clock_timestamp()` and commits. Red at base: 23514 on the reply, the decision and the closure. Assert every stamp W wrote against the clock H read just before it released (`closed_at >= released`), and the banked pause against the hold: that bound is what kills `statement_timestamp()` as a «fix», which has no negative interval in this fixture and a bank too short by the whole wait.
5. **The same fault that refuses nothing still stamps wrongly.** A moderator's second request for a clarification that queued behind the complainant's reply started its pause at its own start, before the reply's commit, so the pause overlapped the hour the reply had just banked. No CHECK sees it; only an ordering assertion does. The reviewer's three-way probe cannot see it either.
6. **A test file that takes locks on purpose must not be able to wait for ever on its own teardown.** A mutant that revoked the appeal's GRANT sat at 0% CPU for 7 h 22 min, and the push hook runs this file for every lane. The racing call was refused at once, the helper threw part-way with its holder, an OWNER connection, still inside a transaction holding the case's `FOR UPDATE` (no `finally` rolled it back), and `after()` then DELETEd that case and waited for the lock before it ever reached the `end()` that would have released it (`pg_stat_activity`: the DELETE «active, Lock», the holder «idle in transaction, Client»). The app role's `idle_in_transaction_session_timeout` (30 s) is why the same fault with an app-role holder ended by itself after 30 s; the owner has none. Now every client carries statement, lock and idle-in-transaction timeouts, the teardown puts the request connections away FIRST (the server rolls back what is open on a connection that is gone), and the suite and both hooks have a deadline. The same mutant on the old file with the new teardown exits red in 2 s; a leaked owner lock exits red in 11 s («canceling statement due to lock timeout»). `node --test` runs each file in a child that outlives a killed parent: a watchdog on the parent leaves the child holding its lock (it blocked the next run for two minutes), so kill the child too. The other test files that take `FOR UPDATE` and clean up in `after()` were not audited.

## 2026-11-30 — a gate that runs a generator and then diffs its output must stop on the generator's exit code (goods, catalogue batch C2)

1. **`npm run seed:gen` refuses a comment holding an apostrophe inside a type's `fields:` list, and writes nothing.** A line `// the piece's own size` inside a type's list made it throw `unrecognised field entry: ],` and exit 1 (probed 30 Nov in a scratch worktree, restored byte-identical). `backend/tools/lib/dart_catalogue.mjs` says, above `stripLineComments`, that stripping comments first removes the apostrophe hazard; for this line it does not.
2. **A seed check written `seed:gen; git diff --exit-code backend/db/seeds/0010_reference.sql` then passes on the old file.** The generator wrote nothing, so the diff compares the committed seed with itself and exits 0: a batch that DID change a seed row would pass the «seed unchanged» gate. Chain the two with `&&`, and count the check only when the output holds the generator's line «wrote seeds/0010_reference.sql — N tables, M rows».

## 2026-11-29 — a flag about the CALLER is tested with two callers of one page, a mutation round on a loaded machine needs a hard timeout, and `String.replace` eats `$$` (pathwalk R5, batch B4b: a tied moderator is told up front that another decides a complaint)

1. **A field that is about the caller, not the row, is only tested by asking the SAME page as two callers.** `routed` (0529) is true for the moderator tied to a party and false for the free one, on the same row. A test that asks one moderator passes a function that returns a constant. The db test asks the tied moderator, the free one and a stranger of every kind on the same ids, and the API test reads one page as both moderators in one test.
2. **A read-ahead of a door is pinned by running the door beside it on every case, and its one divergence is written down as a test.** `complaint_routed_away` is `complaint_decide`'s own two questions (`complaint_conflict(me, case)` and not `complaint_undecidable(case)`) plus is-a-moderator and is-open. The door asks the tie BEFORE it asks whether the case is open, so a tied moderator pressing a move on a closed case is still told `complaint_routed`; the card offers no move there, so the function says false. The test asserts both (function false, door still refuses), so a later change to the door's order fails there, deliberately. Pin the door's text too (`conflicted := complaint_conflict(app_account_id(), c.id)` and `IF conflicted AND NOT complaint_undecidable(c.id)`), so the two cannot drift unseen.
3. **A db test that files complaints leaves them in a GLOBAL queue, and the API suite after it pages that queue ten pages deep.** The six-cases-one-microsecond-apart walk reads at most 20 rows; forty leftover open complaints from a db test pushed its six out of reach and it failed for a reason that was nobody's change. Delete your own at `after`, in ETL mode, by a prefix only your file uses (its phone prefix), outbox rows first.
4. **A new read function a WRITER file calls must be declared in schema-audit's «result the database keeps» list in the same commit as the call.** `complaints-admin.ts` also calls `complaint_decide`, so the audit counts every definer it names as kept, and fails with «declared, and no writer calls them any more» if the entry is there before the call and «not declared» if it is after. The other two lists (the app's definers and the census) take the entry with the migration.
5. **`String.prototype.replace` treats `$$` in the REPLACEMENT as a single `$`.** A SQL mutant that rewrote `AS $$` through `replace(from, to)` became `AS $` and died on a syntax error, so the mutation helper crashed instead of reporting a mutant. Pass a function: `replace(from, () => to)`. And `name.startsWith('S1')` also matches `S10`: select a mutant by its first word.
6. **On a machine at load average 150 a test can stall for 24 minutes, and the stall is not a failure of the code.** The API suite's first test took 1,448 s waiting on `WalSync` commits, its access token (15 minutes) expired, and every test after it read `token_expired`: three closing controls went RED on restored source. Run `uptime` before a round; give every spawned test a hard timeout (`spawnSync(..., { timeout, killSignal: 'SIGKILL' })`) and print a timeout as a timeout; re-run a red control alone on the clean tree before believing it. A control that is red once and green alone is the machine's, and the log should say both.
7. **A 409 that flips a row is recorded in the page's change list, or the read that was out when it landed undoes it.** The card flips to routed at once, and `_changedHere` lays the flip over a quiet read asked BEFORE it (a read asked after is newer and says what is true). The reads-again test holds the read with a completer, presses, and completes the read with the older, free row.

## 2026-12-01 — the seed gate test file REWRITES the seed file, and its later tests apply that file to their database (goods, catalogue C4)

1. **A seed-only mutant is healed by the seed gate before the API arm sees it.** `backend/db/test/0010_reference.test.mjs` rewrites the seed file: its test «regenerating changes nothing» (:85-91) runs the generator over the Dart IN PLACE, and later tests in the same file (:325, and «a second application changes no counts» at :507) apply that file to the database they are given. A mutant that edits only `seeds/0010_reference.sql` (a chip reworded, a row deleted) and is applied to the test database is therefore put back by that test, and an API or db arm run AFTER it judges the restored database and reports a survivor (C4's first `c4-2b` round: «hammerDrive reworded in the seed alone» survived for this reason). Run the API/db arm first and the seed gate last, and save a copy of the seed on EVERY run that reads the gate, not only on the runs that edit it: the gate dirties the file whenever the Dart is mutated.
2. **After such a mutant, restore the seed file AND re-apply it to the test database before the closing control.** Restoring the file from its copy is not enough: the database still holds the mutated rows (or the rows the gate wrote), and a closing control green against that database proves nothing. Re-apply the original seed (`psql … < seeds/0010_reference.sql`) and compare a fingerprint of the listing `spec_fields` rows before and after (C4's driver: `md5(string_agg(…))`, identical for every round after the first, which had started from a database the gate had already written).

## 2026-12-02 — a fixed «future» date in a test is a bomb for every lane's hook, a migration number is taken at landing, and a wrong-receiver mutant must aim at a third account (offrw: the 1 Dec date fix, BL5a, S2)

1. **A fixed date that a rule compares with `now()` goes red on that day, in every lane's pre-push at once.** `0262_a_quote_is_negotiated.test.mjs` and `negotiation-write.db.test.ts` proposed a visit for «1 Dec 2026 09:30 Riyadh». On that morning the door refused it (`visit_in_future`), so every push hook was red at d5f44563a for reasons nobody's change had touched. They moved to 2030 with a hand-written label (1d469e51c). Before writing a fixture date, ask whether any check, view or trigger compares it with today. If so, put it years away, and keep the label written by hand, not derived from the formatter. The next one was found by a sweep: property fixtures whose `ad_license_expiry` is `2027-01-01` fail the board's «licence not expired» rule (`ad_license_expiry > Riyadh today`, 0204/0207/0361/0362) on 1 Jan 2027.
2. **«Hold my migration until the next claimed number deploys» is not enough when several lower numbers are claimed and unlanded.** BL5a was 0531, held until pathwalk's 0527 deployed, but 0528-0530 were still unbuilt. Deployed, 0531 would have made the shared server refuse each of them (node-pg-migrate's checkOrder: «Not run migration 0528… is preceding already run migration 0531…», proved on a local database). The only remedy on the box is `--wipe-db`. Take the number at LANDING (origin's highest + 1), agree it with whoever holds an unlanded claim, and let the unlanded claims move up. A test finds its own migration by NAME SUFFIX (`endsWith('_<name>.sql')`), never `startsWith('05NN_')`, so a renumber touches only names.
3. **A «told the wrong account» mutant that tells the ACTOR proves nothing: `notifications_check` (receiver ≠ actor) refuses it, so the database kills it, not your assertion.** Aim the mutant at a THIRD account, a rival offer's contractor on the same project, and the assertion has to catch it (S2, mutants Y3d-f).
4. **A regex that reads `COMMENT ON FUNCTION … IS 'a' 'b';` must join the adjacent string literals,** or a «the comment is unchanged» pin compares only the first fragment and passes whatever the rest says (S2).

## 2026-11-30 — a «SURVIVED» is first a question about the aim, a guard's two halves need a fixture where only one holds, an equivalent mutant is shown and not forced, and a stale-answer guard that drops without drawing strands the list that replaced it (pathwalk R5, batch A5: item 41, the badge removal, migration 0531)

1. **Read a survivor's killers before you write a test for it.** The first mutation round logged S11 (`decided_by` left NULL) and S16 (the request lock dropped) as SURVIVED while four tests and one test, respectively, failed on them. The script counts a kill only when a test named in the mutant's `aimed` list fails, and the names had been guessed. Print every failing name, then decide: a survivor with NO failing test (S4) needs a test; a survivor with killers needs a corrected aim.
2. **A guard's two halves need a fixture where only one is true.** S4 dropped `was <> 'verified'` (the request's state) and survived all 20 cases, because every fixture that reached the guard had an account and a request that agreed. The doors cannot make the disagreement; the owner's `UPDATE accounts SET verification_status = 'verified'` over a pending request does (a legacy mark). The control twin is the same account given a verified request through the verdict door (`verification_decide`), which IS removed. A direct `UPDATE verification_requests SET status = 'verified'` is refused by `verification_requests_check` (a verified request carries its decider and its date), so make the verified request through the door.
   Example (offrw B-NAV, 6 Dec): with the mark in place, the contractor's page (pushed from the offers page, so under no mark) pushes whether or not the `kind == offer` clause is there, so the row on the real page cannot kill «every menu goes back» (RC1, M14b); only a seam row that puts a profile menu UNDER the mark does (no page does this today, and the row says so). For each guard, name the row that is red when ONLY that guard is gone.
3. **An equivalent mutant is shown, not forced.** S2 (`IS NOT DISTINCT FROM` → `=` on the party line of `verification_remove`) differs only when both sides are NULL, and after the elevation gate `app_account_id()` is never NULL (`app_is_moderator()` joins `s.account_id = app_account_id()`, which is NULL when no account is named). `pathwalk/r5A5-logs/s2-equivalence-probe.mjs` shows the gate refusing a live elevated session that names no account. No input tells the two apart; the log says why. Move the party line before the gate and the same mutant becomes killable, so the order is part of the argument.
4. **A mutant CHECK is installed `NOT VALID`.** `account_moderation` is append-only, so the rows carrying the word the mutant drops stay behind from the earlier mutants' runs. `ADD CONSTRAINT … CHECK (action IN ('suspend','unsuspend'))` validates them, is refused, and crashed the script (C2). `NOT VALID` enforces new rows only, which is what the test needs; the restore is a full, validating `ADD CONSTRAINT`.
5. **A stale-answer guard that returns without drawing strands the list that replaced it.** `_more` kept `_loadingMore` set while a next page was out and dropped the answer of a replaced walk (`read != _listReads`) without a rebuild. The replacing list's end, drawn meanwhile, had asked and been told to wait, so it stayed a spinner until something else rebuilt the page. It was reachable before (a pull); with two tabs one tap away it is easy. The page now draws again when it drops such an answer. Any flag that stops a fetch from starting twice needs the test «the list that replaced the one that set it still asks» (red before, `A NEXT PAGE of the tab left`).
6. **A «decided since this read began» window is per read AND per list, and the test that crosses the tabs must make the OTHER list's read the one that is out.** `_decided` holds `(list left, id)`, and a read hides only what left ITS list while it was out. The first version had the per-read window and one set for both tabs, and its test (a decision made BEFORE the other tab's read began) could not see the fault: a badge given on the waiting tab while the verified tab's first read was out was dropped from that read, and the page said «لا توجد حسابات موثّقة حتى الآن» with the badge standing (review MEDIUM-1). The order that reaches it is: verdict out, the other tab's read out, the verdict answers, then the list answers. The mirror order (the list is drawn, then the verdict answers) took the row off the list on screen through `_without`, which is now told the list the row leaves. Both orders for each way a row leaves (an approval, a request refused as gone, a removal, a badge refused as `not_verified` or gone) are `A DECISION MOVES A ROW OFF ITS OWN LIST ONLY`, mutants N1 to N8 of the fix round; N9 and N10 (reading `_tab` instead of the tab captured at the start) are equivalent, because every tab change bumps `_listReads` and the stale read returns first. A refusal reads the list again by itself, which heals the «drawn» order, so that arm is left to the removal that succeeded.
7. **Scratch mutation scripts name the migration by number.** `mutate-sql.mjs` held `0529_…` in two paths, so the renumber to 0530 would have mutated a file that no longer existed. After a renumber, grep the scratch scripts as well (`(^|[^0-9])0529([^0-9]|$)`, never `\b`: lesson 8 of the 29 Nov block batch).
8. **One bound, three units: the removal reason's 300.** The dialog's field counted what a reader sees as one letter (`maxLength`), `takedownNote` and the route count code points, and `remove()` cut in UTF-16 units. 300 emoji went out as 150, and 200 letters with marks passed the field under «200/300» and lost 50 in silence (review LOW-1). The field now stops with `CodePointLimit` and draws its own counter (`buildCounter`, which works with no `maxLength`), and `remove()` cuts with `cutTextToCodePoints`. «Sent whole» is only what the field let in: 200 marked letters are 400 code points, which the route would refuse, so the field keeps 150 and the counter says 300 / 300. The takedown dialog (`moderator_takedown.dart`) still has the `maxLength` field; it is another page's and was not changed.
9. **A guard that reads a row another writer can change without touching the row you locked must lock THAT row for the read.** `verification_remove` locked the request and then read the account's badge with a plain SELECT. A rename (its trigger takes the badge on the account and leaves the request `verified`) that was still OPEN held the account's row: the plain read saw the committed `verified`, the badge trigger's UPDATE then waited for the rename, and when it committed the removal went on, told the person «removed» and left the account `rejected` instead of `unverified` (delta LOW-1; read at head, `rename-race3.out`). The read is now `FOR NO KEY UPDATE`, after the request's lock: the order the trigger already took, the mode its UPDATE takes anyway, and never `FOR UPDATE` (0412). The race test cannot tell the two doors apart by WHERE they wait (both wait for the rename's transaction at the account's row, a granted tuple lock on `accounts`, `pg_blocking_pids` = the rename's pid): only the outcome after the commit does, so assert the outcome, and assert the wait as the proof that the race was made. A second test pins the weight of the lock (a `FOR KEY SHARE NOWAIT` probe passes while the removal is open, `FOR NO KEY UPDATE NOWAIT` is refused 55P03): the `FOR UPDATE` mutant keeps the race test green and is killed only by it, and `FOR SHARE` is equivalent for every caller the schema has (the badge trigger's UPDATE ends on NO KEY UPDATE whatever the read took, and none of the 16 definers that take `FOR SHARE` on an account UPDATEs that account in its body: probed on a scratch database, `pathwalk/r5A5-logs/fix2/f3-probe.log`). It is not equivalent for a hand-built caller that takes `FOR SHARE` on the row and then UPDATEs it: the two upgrade into each other and one is refused 40P01 (case 4 of the probe: the removal under `FOR SHARE`, refused; under `FOR NO KEY UPDATE` it waits and then removes). A mutation round that calls it «equivalent» says «for the doors that exist».
10. **A stop that cuts the NEW text to its first N code points drops the END of what was already there when a letter goes in at the front; a full field must refuse.** `CodePointLimit` (the shared stop) does exactly that, so a moderator who typed a letter into a full removal reason lost its last letter without a word, where the field's old `maxLength` refused the letter (delta LOW-2, D8 against D9). The rule of a `maxLength` field and of the offer's message (`QuoteMessageLimit`): a text that fits is let through, one that would not fit typed into a field that is already full changes nothing, and a paste into a field with room is cut at N between characters. Three consequences the tests had to learn. A longer text pasted over a FULL field is refused whole **at a bare caret** (as `maxLength` refuses it, so a test that typed one text over another through `enterText`, whose old selection is a bare caret, and expected the cut must empty the field first); with the whole text SELECTED, a select-all paste over a full field is refused silently by `_ReasonLimit` where `maxLength` takes it cut at N, because Flutter's own rule refuses only when the old selection is collapsed (delta 2, NIT-A: «the same as `maxLength`» is true only at a caret). **Still open, carried (delta 2, LOW-B; the lead's decision): an insert that is not at the end and is bigger than the room still pushes out the reason's tail.** The third branch cuts the whole new text at N wherever the insert was, so a paste at the start, or a keyboard suggestion longer than the word it replaces, in a reason that holds 290 code points loses its last letters without a word (the same fault as the full field's, reached with room; `maxLength`, `QuoteMessageLimit` and `CodePointLimit` do the same). It is fixed by goods' IN-1 (the shared `CodePointLimit`, an anchored diff that cuts the INSERT to the room, never the existing end), and A5's `_ReasonLimit` is swapped for `CodePointLimit` after IN-1 lands. And the stop is written for the removal field only (`_ReasonLimit`): the shared `CodePointLimit` has the same fault for its other users (the request details, three offer-sheet fields, the milestone title, the review fields) and is the CP-UNITS batch's.
11. **A sentence in a frozen migration may be DATA.** 0180's «appended by account_suspend and account_unsuspend» is a row of `app_write_surface` (twelve later migrations update such rows), so the first review's «cannot be edited» was wrong: 0531 corrects it with an UPDATE, and the test holds the sentence to the SET of definers whose body inserts into `account_moderation` (a fourth fails until it is named). Before calling a sentence frozen, ask whether it is a comment or an INSERT.
12. **A lock order written in a header is held by a probe taken while the calls wait at the FIRST lock: the second row must still be free.** 0531's header says «the request row, then the account row … so the pair cannot deadlock», and nothing tested it: a badge read moved above the request lock passed all 25 cases and deadlocks against `verification_decide` (40P01, a 500 for the moderator who pressed a verdict beside it; delta 2, LOW-A). The test is one assertion in the race of two removals, right after the proof that both calls are queued behind the held request row: from the owner, in a transaction that is rolled back, `SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE NOWAIT` must be answered, not refused. With the order reversed the first call holds the account and waits at the request, the second queues behind it (both are still «queued» in `pg_locks`, so the earlier proof stays green) and the probe is refused 55P03. A probe taken AFTER the door has run cannot see the order (the badge trigger has taken the account by then, whatever the read took).

## 2026-12-02 — a refused character is silent and the next digit lands after it: name, do not refuse; a limit is a number and a unit (goods, IN-3: the number boxes)

1. **A box that REFUSES a character tells nobody, and the next digit is added after the gap.** Three boxes did it on the phones: the integer and decimal catalogue boxes filtered with `[0-9.]`, which dropped «٫» (the Arabic decimal mark) and every Arabic-Indic digit, so «4500٫5» became 45005 and «1٫5» became 15 (58 decimal questions); a counted unit's quantity and minimum order refused the point, so typed «2.5» became 25; and every Persian digit emptied every number box, the price included. The plan's first pick («refuse at entry») would have kept the ×10 for a typed number: a refused point is silent too. The fix is two verbs, in this order: READ what has a reading (the digits of every script as 0-9, «٫» as the point), KEEP the point and NAME the state under the box («{السؤال}: أدخل رقمًا صحيحًا بلا كسور», or the gate's own «تُحسب الأكياس بالعدد الصحيح…»); refuse only what has no reading (a second point, a 13th character, a 4th decimal, a text that holds «،»).
2. **Test TYPED and PASTED, and type key by key against the box's own value.** A paste is refused whole and a typed key is refused alone, so a paste-only test passes the very bug (the reviewer's probe: pasted «4500٫5» was refused whole, typed it was 45005). A refused key leaves the box as it was, and the next key is committed against THAT: build each edit from `controller.text + key`, not from the string typed so far.
3. **A limit is a number and a unit, and the unit is the box's own reading.** The number boxes' «12» was Flutter's `maxLength`, which counts what a reader sees as one letter and is checked after the formatters, so the old limit cut a PASTED 13-digit number to its first 12 digits, a silent ÷10; it is twelve characters of the box's own reading now (after «٫» became «.» and the digits became ASCII), a pasted 13-digit text is refused whole, and «3» is decimals, not characters. Said with the number in the code and the tests (`FormNumberFormatter(places: 3, maxLength: 12)`), and R49 checked the 3: no goods decimal question needs a 4th place (the finest example any hint gives is «0.035», the thermal conductivity).
4. **A sentence under a box and the form's mark under the same question are ONE sentence.** The box hides its own while the form marks the question (`alreadyMarked`, and the goods count boxes read `_markOf` themselves); the tests count the identical sentences INSIDE the question's frame (the banner repeats the first mark, by design, and is not in it). And the box must keep its place in the tree when the sentence comes and goes: a box returned bare, then wrapped in a Column when the sentence appeared, would be recreated mid-typing and lose its editing state and its keyboard connection (the focus node belongs to the form, so the focus itself survives: measured, same editor false, focus true); it is always the Column with the sentence as a later child, and a test holds the same `EditableTextState` across the change.
5. **«،» (U+060C) is not a grouping mark, so it is not dropped.** Dropped silently, a pasted «4،5» is read as 45: the class this entry is about. It is refused whole (typed, it is refused alone, as it always was), and a test says so. «,» and «٬» stay grouping marks by the rule the P4 review's L3 set (goods/review-p4/REPORT.md:26, commit f204fa994: «1,500» is fifteen hundred); it did not come from the owner, whose 25 November item 29 is about the comma in displayed prices.
6. **A test of a DEFAULT leaves the argument out, and a probe of a mutant runs both arms.** The mutation round found two tests that did not aim where they said: W8 («property and project keep null») built the box through a helper that passed `sendsFraction: false` EXPLICITLY, so the mutant «the default is true» survived it and was killed only by the forms' own `q.sendsFraction` reads; and the effect probe showed «the whitespace dropper removed» as NOT FIRED because it typed «4 500» (a typed space is refused alone and the digits go on) where only the PASTED text differs. A helper that forwards a parameter takes `null` to mean «do not pass it»; a probe has a typed row and a pasted row for every character a mutant touches.
7. **The sentence has two copies on purpose, and each is pinned by a literal.** The box (`SpecFieldInput`) and the goods gate (`listingAnswerProblem`) each build «{السؤال}: أدخل رقمًا صحيحًا بلا كسور»: the shared `validateSpecField` is the property and project lanes' to change, so the goods lane cannot add a helper there. W1 and W4 hold both to the same hand-written words, so one copy cannot drift from the other unseen; when the property and project lanes move the whole-number check into the shared one, the goods line goes and the box's stays.
8. **A digit after the point is a fraction even when it is a zero.** «10.000» is very often ten thousand written with a dot, and «4500.0» reads the same way to the box; answering either as the whole number published 10 hours for ten thousand (the IN-3 review, N1). So the integer box names any value with a digit after its point, the goods gate refuses a double in an integer question even when it is whole-valued, and only a bare trailing point («4500.») is whole (goods DECISIONS R54).

## 2026-12-01 — a reader batch for a mark nothing writes yet is proved by planting the state, and a mutation tool must restore from the migration's own text (offrw MOD-CANCEL, MC-S1: migration A)

1. **`REVOKE UPDATE, INSERT (col) ON t FROM r` revokes UPDATE on the WHOLE table.** The column list binds to the one privilege it follows, so `UPDATE` carried no list. The mutation tool's restore of a «GRANT UPDATE on the mark» mutant used it, stripped every column UPDATE the app holds on `requests` and `applications`, and the mark's own privilege matrix still read identical: the damage showed only in `0180_grants.test.mjs` («every table the app can write is declared»), run beside the round. One privilege per statement, and a restore is checked against EVERY column of the table (a digest of `has_column_privilege` over `pg_attribute`), not only against the column the mutant was about.
2. **`ALTER FUNCTION` fires `mokawlon_functions_not_public`, which strips EXECUTE, so a mutant made by ALTER cannot be undone by ALTER.** `ALTER FUNCTION … SECURITY INVOKER` and its inverse left the app without EXECUTE, and the four mutants after it ran against a function nobody could call (35 killers each, none of them the mutant's). The restore is the migration's own block for the function, `DROP` and `CREATE` with its `REVOKE`/`GRANT`, and a facts table taken before the first mutant (definition digest, owner, ACL, config, comment, constraint text, trigger text, each role's privileges) is compared after EVERY mutant: that comparison is what found both.
3. **A `timestamptz` equality asserted through a JavaScript `Date` is false by a few microseconds.** `my_content_taken_down` compares the project's mark with its `deleted_at` by value; the test read the time into a `Date` (milliseconds), sent it back, and got `false` for a row that is a takedown. Read the time as text (`col::text`) and send the text; make the off-by-one cases in SQL (`$3::timestamptz + $4::interval`, `'1 microsecond'`).
4. **A batch that adds readers for a mark no door writes yet is tested by PLANTING the state the writer will leave** (ETL mode, one clock for the three columns, the CHECK as the gate: a planted row the CHECK refuses is a fixture that is not the writer's), and each reader is read through the route (`app.inject`), because the response schema is part of the contract: `additionalProperties: false` strips a key the schema does not name, and so does a missing entry in `properties`. «Changes nothing an old build draws» is then proved, not argued: one fixture, run at origin's tip with a database built from origin's migrations and at the head with the new migration, each answer normalised (ids by fixture name, times, slugs), and diffed with the new keys removed (52 answers identical; `cancelledByModerator` false on all 62 places it appears).
5. **A SQL arm that turns a row into a LISTED status makes a lost allowlist strip fail OPEN, and a survivor that is «equivalent on the wire» is that arm.** The chat card's SQL read a marked row as `cancelled` before it read it gone, and `aboutOf` then wrote the stripped card's status itself, so mutant CARD-2 (the arm's order) survived and was named «equivalent». The review (LOW-2) ran the other mutant, the strip lost with the arm kept: every chat partner read the project's type, trades, budget, city and applications count, and the hired contractor's card added the quote, the price and the milestones. With the arm dropped the row falls into the gone branch and a lost strip reads `{status: 'removed', title}`; the wire is unchanged (28 of 28 cards identical), and a source pin holds that no arm of the status reads the mark. Before naming a survivor equivalent, run the mutant that removes its twin.
6. **A new trigger that fires on UPDATE and never on INSERT moves three pinned counts in `backend/etl/test`, and the db gates do not run them.** `load-plans.test.mjs` (the database arm: seventy and sixty-four), `verifiers.test.mjs` (`ALL`, with the same words in its title) and `loaders.test.mjs` (the title; the list beside it is written out and was already in the plan) all hold the number the migrations declare. The db `npm test` and the api `test:db` were green with all three stale; `etl npm test` and `etl npm run test:db` were the red ones. The plan's ETL list (excuse, body hash, the loaders list) is short by those two counts.

## 2026-11-30 — a queue row is held against its page by two literal sets and a rename table, and a licence number leaves the page by name, not by script (pathwalk R5, batch PQ)

1. **A moderator queue row is held against the page it is the only door to by a TWO-sided literal set, and a written rename table.** The row's 43 keys are written out; the page's keys the row lacks are written out with the reason beside each (`images` = `photos`, `advertiserName` = `ownerName`, `advertiserImageUrl` = `ownerImageUrl`, `adLicenceChecked` and `falVerified` = `checks.*`, `extraLicensed` true exactly when `extraLicenseNumber` is not empty, `specLicences` = the badges of the numbers the row carries, plus counters and a viewer flag); and the row's keys the page lacks are written out too (the four counts the page merges into `specs` are there). A page-only set that does not name the renames passes by accident. The goods lesson «the moderator opens the page is not the moderator sees it» held for the property queue: seven values the page publishes (`specs`, `nationalAddress`, `locationUrl`, `priceNegotiable`, `extraLicenseNumber`, `districtRaw`, `regionId`) were on no door a moderator could read.
2. **A `text` question passes the page's spec filter unchecked, so a licence number was published to anyone with no token.** The seven licence questions are `text` in the catalogue; `filterSpecs` keeps any string, and only the app hid the number. The strip takes each answer that holds a digit out of `specs` and names the question in `specLicences` (the 0484 shape: number blanked, mark sent). The rule is ANY NUMERAL, `\p{N}`, on both sides (the first version was `\p{Nd}` on the server and three scripts' digits in the app, and `①②③`, `¹²³` and `Ⅻ` went through both: the create door stores them and the facts table drew them to every viewer; the review found it by trying characters). It is one pattern, `LICENCE_NUMERAL` in core and `RegExp(r'\p{N}', unicode: true)` in `property_schema.dart`, and a test reads the app's pattern and flag from the source and holds them equal to the server's. The set of seven is held to the app's `kLicenceSpecBadges` as text and to the catalogue's labels.
3. **A strip that the page needs must ship with the build that draws the badge from the NAME.** Once the number is gone the page has only `specLicences`; an old build badges from the answer and loses the spec badges until it is installed. The queue row needs no build (the app already read every key); the public strip does.
4. **A strip applied one layer too far hides the numbers from the people the rule gives them to.** Moderators read the licence numbers on the queue row, and the strip must not be applied there; a mutant that wraps the queue's `specs` in the strip is killed by the first test that reads the number as the moderator.
5. **A re-read through the public door replaces the row a moderator was handed.** For a live advert opened from «المنشورة» or «الكل» the only door that answers is the public one, which serves no FAL, extra licence or spec number, so the page's quiet re-read took the numbers off the screen. `Property.keepModeratorFields` puts the row's back where the copy has none, and only for the answers the copy names; the test opens the row, covers and uncovers the page, and finds the numbers, with a copy that carries `''` as the wrong-pick fixture.
6. **`location_raw` cannot be planted on a row that has a city** (`properties_check`: a city and a raw place exclude each other), so the marker that proves the private column is in no body goes on a legacy row with no city. The app role cannot read the column at all, so a mutant that selects it is killed by every queue read, not by the key set: the grant is pinned by its own test (`has_column_privilege`), and the key-set test is aimed at a column the role CAN read.
7. **A page the queue pushes (`openPropertyPage`) is a route of the navigator, outside `home`.** A widget test that puts the cubits inside `home` finds the review page but not the published page (no `ChatCubit`); put the providers above `MaterialApp`, as the real app has them.
8. **A rule that two stacks must agree on is ONE pattern held equal, not one class held inside another.** The first test held «the app's class is inside the server's», which is silent when the pair is too narrow together. Now the pattern and its flag are read from both sources and compared, and each side has its own arms over the same hand-written characters (a numeral of any kind is a number; `لا يوجد`, `قيد الإصدار` and `رخصة بناء` are not). A number spelled in words is out of reach of any rule: say so in a comment, never in code.
9. **A property escape needs its flag, in Dart as in JavaScript.** `RegExp(r'\p{N}')` without `unicode: true` stops reading as a category (the mutant fails seven app tests), and `/\p{N}/` without `u` matches nothing a licence holds (it fails 25 tests, every arm of the strip: a kill that wide is the rule gone, not a lucky test). The flag is part of what the cross-stack test pins.
10. **A form opened through «عقاراتي» in a widget test needs the default 800 x 600 surface.** The test font is as wide as it is tall, so at a phone's 400 the form's last button («إعادة الإرسال للمراجعة») overflows by 143 px and the failure reads like a layout bug in the form. `my_property_edit_door_test.dart` leaves the surface alone for this reason, as the other form tests do.
11. **«تعديل» feeding the form from the owner's own copy is a safety property, so it has its own test.** The public door has no licence answers since this batch, and the server's `keptSpecs` reads a declared key absent from an edit as cleared: a form fed the public copy erases the building permit on the first save. The test goes through the real page and form, with the public door answering a copy without the numbers (the wrong-pick fixture), and asserts the owner's door was asked, the public one never, and the send carries both numbers.
12. **A guard that finds a label by its words needs the predicate tested over written labels.** Today's catalogue has no «تصريح» question, so dropping the word from the guard is an equivalent mutant against the catalogue; only a case over written labels (`رقم تصريح البناء` in, `رقم القطعة` out) kills it.
13. **The queue's seven added columns do not move its plan.** EXPLAIN (ANALYZE, BUFFERS) at 30,000 rows as `mokawlon_app` and an elevated moderator (`pathwalk/r5PQ-logs/fix1/explain-pq.log`, probe `explain_pq.mjs`): the same scans and the same buffers on every tab, with and without the seven; only the select list widened.

## 2026-12-02 — a tester's fixed code belongs to the tester's own account, not to the number (testnums)

1. **A fixed code keyed on a NUMBER becomes that number's secret at every door that stores its hash.** The contact
   proof was made to give a tester number its fixed code (`DEMO_ACCOUNTS`) whoever asked, so an account that was not
   a tester's could type a tester number as its contact number and use the proof's verify as a guess at the tester's
   SIGN-IN code: five attempts per ask, and none counted by `otp_demo`, the meter A2 keeps for exactly those guesses
   (opus review of ce27d90cb, probe `.git/mokawlon-2a/testnums/review2/`). Fixed in 8bf2f6d04 (the caller's own login
   number must be a tester number too) and dfe9faaa9 (the code is then the CALLER'S OWN, or one tester account could
   still guess another's). **How to apply:** before a fixed or stored secret is accepted at a new door,
   name who may reach that door with it, and meter the door as the secret's first door is metered
   (the memory note «an unmetered secret is an oracle»).
2. **The mutation helper's `git checkout --` restore wiped an uncommitted fix again** (this file, 1 Dec item 2 and 28
   Nov): a one-off mutant run by hand, between an edit and its commit. Commit, then mutate — every time, including the
   one mutant run outside the script.

## 2026-12-02 — a formatter that cuts the new text from its end drops the wrong letter: anchor the edit on the selection (goods, IN-1: the shared `CodePointLimit`)

1. **Cutting the NEW text to its first N loses the letter the person did not type.** `CodePointLimit` (the stop of 13 boxes: the goods brand and model, the request's details, three offer-sheet boxes, three milestone boxes, the review words and the reply to a rating) kept the first N code points of whatever arrived. In a full box a letter typed in the middle was kept and the box's LAST letter went; a shadda typed after the 40th letter made «letter + shadda» (one character, two code points) cross the cap, so the whole character was left out and the LETTER was deleted; a paste in the middle cut the box's own tail; and a text merely loaded over the limit lost its end on the first edit, even a deletion. A text field's own `maxLength` refused a letter typed into a full box (on Android, whose default is `enforced`, its limiter returns the old value at a collapsed caret: `text_formatter.dart:579-581` in Flutter 3.47.2, re-read) and counts letters as a reader sees them, so each swap from `maxLength` to this stop (the review's words, then goods brand and model in C3) changed what a full box does without a line saying so. The rule: judge the edit by what was ADDED, and give back what was there.
2. **Anchor the edit on the old selection; compare the two texts only when the edit is not the selection's.** A plain diff (longest common start, then longest common end) is wrong exactly where Arabic is ordinary: «ab|الحفار» with «الشيول» pasted, and the paste's «ال» is swallowed by the common end, so the cut eats the box's «ال» (the reviewer's probe gave «abالشيحفار»). So the formatter takes the OLD SELECTION as the replaced part and the text up to the new selection's END (`TextSelection.end`, the larger offset: the `extentOffset` of a reversed selection is its START and would send the edit to the plain diff) as the inserted part, and trusts it only when the edit is consistent with it: the text before the selection untouched, the text after it untouched, the end where the insertion ends (and no offset between the two halves of an emoji). An autocorrect of an earlier word, dictation, a selection that was never set (`tester.enterText`: the caret goes to the end, the old selection is wherever) is not consistent, and then the texts are compared, in code points. The consistency test is not a nicety: without it (mutant M12) an autocorrect before the caret at the cap, `x teh y` -> `x there y` with the caret at the end, is read as an insertion at the old caret and the whole edit is REFUSED (the probe: the old value comes back), where the right answer keeps the box's tail and takes two letters of the correction, `x the y`.
3. **The rules, in this order, and what each returns.** (a) What fits passes as the very same value (composing range kept). (b) An edit that does not grow the text passes (a deletion, a shorter replacement, an undo that does not grow it): a loaded text is never cut for the person; undoing a deletion in a loaded text is refused, as it would grow it. (c) An insertion of which no whole character fits is REFUSED: the OLD value comes back, composing range and all (Flutter sends the platform its old state, the path of its own Android limiter), so a person who selected text and pasted something too big keeps the selection. (d) Otherwise the insertion is cut to the room left, which counts the code points the selection gives back, between characters as a reader sees them (never a letter without its mark, never half an emoji, a flag or a family), and the composition ends. The caret is the KEPT part's: before the edit or inside the kept part it stays, inside the part cut away it goes to the end of what was kept, after it moves back by what was cut (a first rule that sent every caret inside the inserted part to the end failed the test that put the caret at 10 of a 450-letter paste).
4. **A test of a formatter must drive the selection a keyboard drives, or it reaches only the fallback.** `enterText` puts the caret at the end whatever the old selection was, so a test written with it never takes the anchored branch and the anchored branch can be broken, or deleted, with every test green. The widget tests set the controller's selection and send the edit with `testTextInput.updateEditingValue`; the unit tests build the old selection and the new caret by hand. And a control that never reaches the code under test is not a control: «😀» replaced by «😁» is rule (a) and never reaches the diff, so a mutant that diffs in UTF-16 units survived it; the test that kills it is the emoji pasted before an emoji at a box with room, with the old caret NOT at the edit (`a😀` + `😁😁` at 3 of 3).
5. **The five boxes that keep Flutter's own `maxLength` after the stop still cut a loaded text that is over their limit IN LETTERS.** The request's details, the three review boxes and the reply keep `maxLength` and its grapheme counter. Flutter's limiter runs after the caller's formatters and counts letters as a reader sees them (`newValue.text.characters.length`, `text_formatter.dart:567`, Flutter 3.47.2), not code points. So a text loaded over their limit in LETTERS is cut by it on the first edit, while one that is over only in code points is not. Probed with the real `CodePointLimit` and `maxLength: 400` on one box (`.git/mokawlon-2a/goods/catalogue/in1-mut/zz_in1_probe_k_test.dart`, `.git/mokawlon-2a/goods/catalogue/in1-logs/r59-probe-k.out`): 450 «ا» loaded and one deletion gives 400 (Flutter cut it); 300 «بَ» (600 code points, 300 letters) loaded and one deletion gives 598 code points, 299 letters, whole (Flutter leaves it alone and rule (b) keeps it). Not reachable today (their loaded texts are within the limit); it goes when those lanes drop `maxLength` for a counter in code points.
6. **A guard written three times for three offsets was one guard, and a mutant of a redundant check survives by construction.** The first version refused an edit when any of three offsets (the old selection's start and end, the new caret) lay between the two halves of an emoji. The mutation round showed the old selection's END needs no check: the text after it is the text after the new caret, so one is inside a pair exactly when the other is (for a valid string). The check was removed, not tested; the two that remain each have a test with a selection no keyboard sets (one that starts on the second half of an emoji, a caret between the halves) and a mutant of its own that those tests kill. And a «killed but NOT FIRED» is not a kill: two of those mutants first passed with no printed line explaining them, because the probe never ran the two helper calls their tests make; the probe was extended and they were run again.

## 2026-12-02 — the old tests of a door pin the flow the new rule removes, and a takedown that cancels changes what every «open, take down, put back» fixture can do (offrw MOD-CANCEL, MC-S2: migration B)

1. **A takedown that CANCELS can never be put back, so every old fixture that takes an open project down and restores it is a hide-only test in disguise.** About twenty db tests (0264, 0377, 0384, 0400, 0407, 0437, 0447, 0452, 0466, 0511) opened a project, took it down, and put it back, and went red at once: `report_restore` refuses a marked project BEFORE its UPDATE (`restore_cancelled`) and the project CHECK holds the mark hidden. The honest move is not to loosen the refusal: the fixture that tests a hide-only takedown takes down a project the cancel does not take (a COMPLETED one: `published_at` set, `cancelled_at` null, status not in open/pending/closed/inProgress), and the fixture that wants a published refusal PUTS BACK plants the legacy row (`rejected` with `published_at`, written in ETL mode) the way no door makes one now. One shared helper per file (`HIDDEN_ONLY`, `refused({ published: true })`) moves them all at once.
2. **A test that opened with `BEGIN` and failed before its `COMMIT` left the shared connection in an aborted transaction, and the next five tests of the file went red for a reason that was nobody's change.** 0377's «a restore that puts nothing back» un-hid a marked project in ETL mode, the CHECK refused, and `report_restore`, `review_delete`, the deleted-owner test and the grants test all failed with «current transaction is aborted». Read the FIRST red test of a file, not the count.
3. **An OUT parameter named like a retired word breaks a pin that greps function bodies for it.** `project_cancel_by_moderator(…, OUT hire_cancelled boolean)` failed 0389's «`hire_cancelled` is gone from every function», a test about an old column. Name the OUT parameters of a new definer by a grep over `backend/db/test` first (`hire_ended`, not `hire_cancelled`).
4. **`now()` in a CTE of a definer is the TRANSACTION's, so a project that the report door hid (`deleted_at = now()`) and the cancel then marks (`cancelled_by_moderator_at = now_`) agree to the microsecond with no clock passed between them; a test must read the three stamps in SQL or as text.** The project CHECK (mark = `cancelled_at` = `deleted_at`) is what makes a second clock fail loud (mutants MC-10, MC-11 die on a 23514, not on an assertion), and `my_content_taken_down` compares by equality, so the customer's row stays a takedown. A JavaScript `Date` is milliseconds: `getTime()` equality is a weaker proof than the CHECK, and passing a read Date back into `my_content_taken_down` returns false for a row that IS a takedown (MC-S1's lesson 3, again).
5. **The saver's notice reads the offers at the moment of the project's UPDATE, so the order of the cancel's statements is observable only by a saver who ALSO holds a pending offer.** `trg_saved_project_tells_savers` skips a saver with a pending or approved offer; an UPDATE of the offers first removes that skip, and the saver is told twice (W2 and the saver's notice). The fixture of «the project first» (mutant MC-1) needs that one account: a plain saver, an invitee and a holder are three different rows (RP-25 holds all three at both doors).
6. **Planting an `approved` offer with `UPDATE … SET status = 'approved'` fails `applications_check2` (`decided_at` is required).** Plant it in the INSERT, with `decided_at`, as the loader does, and the engagement beside it; a hired fixture that skips the engagement tests nothing about the engagement's stamp.
7. **A direct call of a notice helper in a test needs the account the cancel names.** 0437 called `report_tells_owner` as the owner with a role and no account; the helper now cancels a published project and `a_cancellation_names_its_actor` needs a moderator, so the definer raises `cancel_required` (22023) for a NULL moderator before it writes anything. The test sets `app.account_id` to a moderator and uses a project the cancel does not take for its «today's words» control.
8. **A set defined by an exclusion needs a fixture on the excluded side of EACH condition, or the mutant that drops the exclusion survives.** W3 goes to «invited AND never quoted»; the cast had an invitee who never quoted and offer-holders who were never invited, and the round-1 mutant that dropped the «never quoted» test (WR-4) survived: nothing in the cast was invited AND quoted. RP-28 holds it at both doors (an invitee who quoted is told W2 once, one who quoted and withdrew is told nothing).
9. **A race test is two pg connections and `pg_locks WHERE NOT granted`, and the first one's own notices are in the inbox too.** RP-26 holds a visit proposal open, queues the review door behind it (seen in pg_locks, so a pass is the lock order and not the timing), commits the proposal, and reads that the cancel ended the visit it had just committed: the customer's inbox then holds the proposal's notice beside W1, so the assertion filters by title.
10. **`CREATE DATABASE … TEMPLATE` copies the schema and the rows, NOT the database's own privileges, so a scratch copy fails the seven tests of 0411 for no reason of the code.** A copy made for a mutation round or a second suite run had an empty `pg_database.datacl`, and `H1` to `H3` («TEMPORARY is the owner's alone», `REVOKE TEMPORARY ON DATABASE`) went red (3935 tests, 7 red, none of them the batch's). Compare `pg_database.datacl` of the two before reading a red, and copy it (`REVOKE TEMPORARY ON DATABASE <copy> FROM PUBLIC; GRANT ALL ON DATABASE <copy> TO mokawlon_owner`), or run the suite on a database the migrations built.
11. **A refusal that reads a MARK must be tested on the state where only its look-alike column is set.** `report_restore` refuses `restore_cancelled` on `cancelled_by_moderator_at`; `cancelled_at` (the customer's own cancel) is the column that looks like it. Every test of the refusal set both, so the mutant that reads `cancelled_at` instead (FX-8) survived the 0533 file and the 15 files that restore, and only the static line-diff pin killed it. RP-37 restores a project the customer cancelled and a report hid, and reads the project and her notice by value.
12. **The text a refusal tests and the text a notice shows must be trimmed by the same function, or the raw-API case shows what the refusal hid.** W1 cut `note_` (`btrim`: spaces only) while the refusal tested `app_trim` (every Unicode white space), so a note of a full stop and a new line passed the refusal and read «.\n. يمكنك» in the notice; neither client can send it (both trim first), a raw call can. RV-17 sends tabs, new lines, no-break and em spaces around a note, and one long note behind new lines (the trim comes before the cut), and reads W1 by value.

## 2026-12-04 — a reworded chip is a rename: the old chip stays an option and is retired, after the live ones; the fold is proved through BOTH doors of the form; a benign arm that feeds a generator must be one the generator can read (goods, catalogue C5b: eleven Arabic chips)

1. **A reworded chip is a rename, never an edit.** Eleven chips in eight questions («ذراع طويل (Long Reach)» → «ذراع طويل (لونج ريتش)» and ten more) keep their old text as an option AND in `retired`, and the old chips sit just before «أخرى», after every live chip. The form's tests, and a seller's first tap, answer a required choice with `options.first`, so a retired chip first of a required question is a form that answers itself with a chip nobody is shown (mutant r5, craneKind with its two chips swapped, failed 15 tests; the order guard is a test over the real catalogue, R43). The seed row carries both texts, so an old app, an old row and a draft keep their answer; the server's `filterListingSpecs` drops a choice that is not among the options without a word, so **the seed goes to the server BEFORE the app that holds the new chips**.
2. **The fold ships inert one batch before it is used, and the batch that uses it flips its tombstones; it does not delete them.** C5f shipped `kRenamedChips` and the fold against a written literal (`_c5b`, «today's catalogue plus the 11 new chips») so the fold was proved before anything used it. C5b makes that literal the real catalogue: group 1b now says «equals the real catalogue, question by question», group 2 says «the fold is live on the real catalogue» (38 openings, 38 folds), and the «rest of the opening is untouched» arm compares against a spec in which the new chips are undeclared, because the real spec folds. A tombstone deleted instead would leave the live fold with no pin of its own.
3. **A property stated over a set must be true of the whole set: the plan's «no Latin letter in any offered chip of these eight questions» was false.** «بدون غرفة ماكينة (MRL)» (elevator `driveSystem`) is offered and Latin, a device acronym kept on purpose. A test written from a literal failed on its first run and found it; a test derived from the code would have passed. The test names the one exception, checks it both ways (the chip IS offered, the chip IS Latin) and has a control that the exception was met. The Latin guard walks every type, mode, step 2, step 3 and the step 4/5 words, and holds each Latin-bearing string to a written literal with its reason (79 chips = 68 offered + 11 retired, 4 labels, 9 hints, 5 step words); a planted chip shows the guard fires.
4. **The fold is held by the form drawn, through each door, for each chip.** `openListingInForm` is called by the edit door and by the draft door, and the page does `_specs.addAll(opening.specs)` after each. A mutant that feeds the raw answers at either door (D1: the draft's own `d['specs']`; D2: `existing.specs`) leaves the fold function right and every plain-function test of it green. It is killed only by drawing the real page, where the old chip is drawn beside the new one and the old text is sent. Each of the 11 old chips has its own EDIT DOOR and DRAFT DOOR test (plus an excavator hire each) that reads the chips drawn, the chip selected and the wire body: 24 tests. Alone in `goods_arabic_chips_test.dart`, D1 and D2 each fail 12 of them by name; across the five files, 26. A probe written for two chips would not kill a per-type mutant, so the test loops over the pairs.
5. **A db describe that writes about a hundred listings meets the upload meter.** `rate_limit_take('uploads', …)` allows 100 per account per RIYADH DAY (its fifth argument is `p_per_day`, counted over `(now() AT TIME ZONE 'Asia/Riyadh')::date`, 0020_identity.sql; the API answers 429 `daily_limit`). This line said «100 an hour» until 5 December (corrected on pathwalk's word, checked at 0295 and 0020). The describe failed from the scaffold question onward with `Cannot read properties of undefined (reading 'object_key')`: the upload step came back with no object. `beforeEach` deletes the seller's `rate_limits` rows. A failure that begins at the same place on every run, with a message that is not the assertion's, is a meter and not a catalogue.
6. **`0010_reference.test.mjs` needs `--import ./seeds/ts-alias-hook.mjs`.** Without it the file exits 1 with «Cannot find package '@/lib'» and the counts read «pass 0 fail 0». A runner that parses counts treats `pass 0` as red; mine printed «exit 1, pass 0 fail 0» on its first control and was fixed there.
7. **`npm run seed:gen` reads the Dart with a hand-written reader that does not take adjacent string literals.** `'ذراع طويل ' '(لونج ريتش)'` is valid Dart (one string) and makes `backend/tools/lib/dart_catalogue.mjs` throw (probed 4 Dec: exit 1, nothing written, restored byte-identical). The first round's r1 arm B used it as the «benign» rewrite, the generator died, the seed stayed as committed, and «identical to the committed seed: True» was green for the wrong reason; only the Dart and API halves of that arm were real. Two rules: a benign rewrite whose output a generator reads is a line reflow (r3/B's), and the runner counts the seed half only when the generator printed «wrote seeds/0010_reference.sql — 25 tables, 5713 rows» (point 2 of the C2 entry, applied to the mutation runner). r1 was re-run alone with both fixes: arm B green with the line printed.
8. **Pins that moved are found by a red run, not by the plan's line numbers.** C5a moved the lines, so the plan's pin list was right by file and wrong by line. Three files held them (`goods_retired_chips_test.dart`, `goods_catalogue_c4_test.dart`, `goods_hints_tools_test.dart`): the `byKey` literal gained the Breaker chip and seven new keys, the single-type expectation covers the seven keys, the hammer's retired list has three, and the drawn hammer lists read «مطرقة كبيرة (بريكر)». The new tests against the old catalogue (C5f's `listing_schema.dart` swapped in, restored by cmp) were red: +148 -59.
9. **The mutation round (goods/catalogue/c5b-mut/run.out, runner run_mutants.py).** r1 (a new chip misspelled in the Dart, the seed regenerated from it), r2 (an old chip left out of `retired`), r3 (an old chip removed from `options`), r4 (SEED-ONLY: a new chip missing in the seed row; the API arm killed it with the Dart arm green, the seed gate last healed the seed and was restored from the saved copy and re-applied), r5 (a retired chip first), r6 (a Latin chip added outside the eight), r7 (one fold row removed), D1, D2: all KILLED, each with its benign arm green and its effect printed. The closing control, read before any total: Dart +231 -0, db 52 pass, seed gate 38 pass, the fingerprint of the listing `spec_fields` rows back to its baseline.

## 2026-12-04 — a separator dropped at the key is as silent as a refused character, a box that may hold what it cannot read has ONE reader, and a limit counts the reading's own characters (goods, IN-4: the number boxes)

1. **A separator dropped at the key is as silent as a refused character, and the next digit lands after the gap.** IN-3 fixed the point; IN-4 the marks. Typed «4,5» was 45 (a decimal comma is how many locales write 4.5), a price «12,345.75» was 1234575, a price «10.000» and a hire deposit «10.000» were ten riyals, «1.2.3» was 1.23: every one of them a number the seller did not write, sent with no word. The goods boxes now KEEP what they cannot read and NAME it under the box in one of six sentences, the gate refuses it with the same words, and the answer is the raw text, so nothing is sent as a different number. A clean grouping is read («10,000», «4 500»); everything else with a mark in it is named and never guessed at (a decimal comma is not read as a point: «4,50» would be 4.5 and «4,500» 4500).
2. **A box that may hold what it cannot read needs ONE reader.** `readFormNumber(text, kind)` is the box's answer, the box's sentence, the step gate's refusal, the spec gate's refusal and the wait of the preview and the total: five callers that each parsed the text would disagree on the first odd row. The sentences come from one function and each site is pinned by hand-written literals, so one copy cannot drift from another unseen. `kind` is a required argument of `parseFormNumber`: the same text is ten riyals in a price and ten thousand in a whole box, and a caller that forgot to say would read one as the other.
3. **Name what has two readings, and ask every money box, not only the one called «price».** «10.000» is ten or ten thousand. A money box names a third decimal of any digit; a measure box names «a.bc0» (three decimals, the last one 0: «2.500 طن»), and reads «1.125». The kind is decided by the question's UNIT, not its name: seven questions carry «ريال» (goods `rentDeposit`; property `annualIncome`, `weekendPrice`, `holidayPrice`, `currentRent`, `deposit`; project `solarMonthlyBill`), and a test holds the seven so an eighth asks its lane. The shared check passes «10.000» in a «ريال» question and «2.500» in a measure question (both parse), so the goods line is the ONLY refusal there: those rows are held at publish, and the mutant that removes that layer alone dies by name.
4. **A limit counts the reading's own characters, not the text's.** 15 digits and the point in a goods box (12 in a spec box), marks and spaces free, the whole text at most twice that: «1,234,567,890,123» is 13 digits and 17 characters, so it fits a box of 15 and a 16th digit does not. The field's own `maxLength` is gone (it counts the marks). A mutant that counts characters dies only on a row where characters and digits disagree, and the whole-text bound only on a paste of marks and spaces with at most 15 digits (31 characters): a limit needs a row for each of its two halves.
5. **A rule that only one form refuses belongs to that form (R66).** The box is shared by goods, property, project and request, but only the goods form refuses what the box names. So the new behaviours (keep a mark, a second point, a «ريال» third decimal, «a.bc0», «،», the sentences) apply only where `sendsFraction` is true, and the formatter's flag defaults to today's box. The flag is pinned the way it is used: through the REAL property and request pages, holding the box, the absence of the sentence AND the answer the page keeps, and the six mutants that drop it (the formatter branch, the answer, the sentence, the default, and the goods form's two call sites) each die by name. The first pins held the box and the sentence but not the answer, and the mutant «the answer is the kept answer whatever the form says» was killed by the unit rows only.
6. **A keep-its-place test needs a host that rebuilds on every key.** The first «same editor» test pumped the box in a tree that never rebuilds, and the mutant that re-keys the box's column by what the box says survived it (the goods form's tests, which rebuild, killed it by luck). The box is now also hosted as the forms host it, in a `StatefulBuilder` that feeds the answer back, and typed key by key: a box recreated mid-typing loses the keys typed before the sentence came, which a paste test cannot see.
7. **A mutation probe prints rows, and a row the mutant cannot reach prints nothing.** Four mutants (a mark after the point, the whole-text bound, the sentence said twice in the frame, the re-keyed column) printed «0 lines differ» from the first probe because the rows that tell them apart were missing (`1,234.5,6`, a 31-character paste, a count of the sentence inside the frame, a hosted box). A zero first arm is a question about the probe's aim and not a result: they were killed all the time, and the probe grew a row until each one printed its effect. One mutant (the 4th-decimal rule also after a second point) stayed at zero because it was equivalent, since an all-digit tail has no second point: the clause that said so was removed instead of tested.
8. **A text the box names is not a number anywhere on the page.** The preview («10,000 ريال») and the total line wait while the price or the quantity is named, because they would say «السعر عند الطلب» or ten riyals for a price the seller wrote as «10.000»; and a draft saved before IN-4 holds the already-dropped number («45»), which no build can repair: say so in the push line.

## 2026-12-04 — a switch's default names the wrong cause, a digest makes «told nobody» vacuous, only the recorder sees a position, and a CHECK mirrored in the server asks the database (goods, E6S P1 and P2: E1, S7)

1. **A switch whose `default` answers a cause makes every NEW outcome lie, and the status stays right.** `draftRefusal` (listing-routes.ts, and its twins in the request and property routes) answers `409 conflict unknown_photo` for any outcome with no `case`, so an outcome added to the core and not to the switch tells a seller their photograph failed, with the status a refusal has. A test that checks the status, or the reason is «a conflict», passes. Assert the WHOLE body of the new refusal (`deepEqual(res.json(), {error:{code:'conflict', reason:'price_text_disagrees', field:'price'}})`); the mutant that drops the case is then killed with its effect printed (`reason: unknown_photo, field: uploadIds`). Read the `default` of every switch an outcome passes through before adding one.
2. **A moderator digest is deduped by title + 15 minutes + UNREAD (0509), so a «tells nobody» assertion is vacuous without a positive control on the same trigger.** A new good's digest is not written to a moderator who already holds an unread one inside 15 minutes, so an inbox found empty after a refusal may be empty because of the dedupe. Each refused arm of the E1 test empties the moderator's inbox, asserts it empty, refuses, asserts it empty; and after the refusals a valid write of the same body shows the very notice the refusal would have caused (one digest on a create; one «عرض أُعيد إرساله للمراجعة» on the edit of an approved good, which is never deduped, `v_back`, 0507). The controls run AFTER the refusals, and the inbox is emptied again before each arm that needs a clean count.
3. **A check's POSITION is invisible through rows and notices; only the statement recorder sees «refused before the savepoint».** `withActor` rolls the transaction back on a throw, and a refusal that RETURNS inside the savepoint, before the INSERT, writes nothing either: moving the E1 question to just after `SAVEPOINT listing_write` (mutants E1-m, E1-mp) leaves every db test green, and only `listing-write.test.ts`'s recorder (no SAVEPOINT, no INSERT, no UPDATE, and the raw parameters asked) kills it. A mutant that puts the question AFTER the write (E1-q, E1-qp) dies as a 500, not as a leaked row, because the table's own CHECK refuses the INSERT first: for a refusal the table also enforces, the door cannot be built to leak a row, so do not count it as a proof of the notice assertion.
4. **A CHECK mirrored in the app server must ask the database's own function and be held to the CHECK by a differential grid.** `priceTextDisagrees` runs `parse_loose_price` (never a TypeScript or Dart copy of its digit folding and comma rules) and rounds both sides to two places as `listings_check5` does. The grid writes each pair of words and price at the table with the owner role (a savepoint per cell, the constraint named) and compares «the table refused it» with the answer of the question, run as the app's own role (so its EXECUTE on the function is exercised). Cells that matter are written out by hand beside the grid, each worked out on paper: `4500.454 / 4500.455 / 4500.456` against the words «4500.46» and «4500.456» (a `round()` dropped on the PRICE side, E1-d, refuses «4500.46» beside 4500.456 and «4500.456» beside 4500.455, which the table accepts; dropped on the PARSE side, E1-dp, refuses «4500.456» beside every price and flips no «4500.46» cell, so the grid needs both texts), a null price beside words that parse (kills `<>` where `IS DISTINCT FROM` is needed: `NULL <> 5000` is NULL, and a CHECK passes on NULL), and words that parse to nothing («عند الطلب», «0», «1.2.3») beside any price (kills a dropped `IS NOT NULL` arm, E1-k). An empty-words question is skipped before the round trip, and only the recorder can tell (E1-e2): the database answers false for `''` too.
5. **For a `numeric(…,2)` column fed by JSON doubles the schema floor is `minimum: 0.01`, never `multipleOf: 0.01`.** The failure was a price of 0.004: it passed `exclusiveMinimum: 0`, was rounded to 0.00 by the column and failed `listings_price_check` as a 500. `multipleOf: 0.01` over doubles refuses real prices (0.07, 19.99, measured with the repo's ajv) and also the third decimal the column rounds without error (4500.456); the floor refuses only what the column cannot keep. Pinned by rows on both sides of the floor: 0.004, 0.0099 and 0.005 are `400 validation_failed` with the issue `/price must be >= 0.01`; 0.01, 0.07, 19.99 and 4500.456 (stored 4500.46) are accepted. Mutants: back to `exclusiveMinimum: 0` (500 at 0.004), `multipleOf` (400 at 0.07), floor 0.02 (400 at 0.01), floor 0.005 (200 at 0.0099).
6. **When the app's own form can send the pair the server now refuses, the app half is part of the fix, and its test proves the precondition first.** The opener empties the price box of an old total, of a time unit on a sale and of a wish budgeted as a whole, and the form kept the old words, so an untouched edit sent no price beside words that parse to one. The fix clears the words when the opener emptied the price and it is still empty (`_emptiedTotal != null`); the test asserts the box IS empty before it judges what is sent, with a control for a price the opener kept (words kept, they agree) and a typed price (words cleared, as before). The wish-to-rent arm is a control, not a killer: picking its period already touches the price, so reverting the fix leaves it green.

## 2026-12-04 — a fixed «future» date in a test is found by a past-date probe, not by a grep, and a probe that shifts nothing is green (pathwalk R5, DATES-2027)

The 1 Dec date fix (`1d469e51c`) was a grep for one string. The next bomb, the ad licence `2027-01-01` (`properties_licence_current`, 23514, and the write door's `licence_expired`), fires on 1 Jan 2027 and turns every push hook red. The batch looked for it by behaviour.

1. **The numbers.** 1,054 fixed dates from 2026-12-01 to 2030-11-30 in the files the hook runs (`scan-dates.mjs`: every spelling, 1,623 files). A grep for the one string `2027-01-01` finds 10 of the bomb files (5 database, 5 API). The family it never finds is the phone's test token, `accessExpiresAt: DateTime.utc(2027)`: the year is an argument, there is no date string, and `api_client.dart` compares it with `DateTime.now()` (`accessStaleAt(_clock())`), so from 1 Jan 2027 00:00Z every call in 50 test files (52 uses, 795 tests) finds the session stale and fails as a network error. It moves to `2030-12-31` in one rule for every test token. The phone's property tests (5 more files) hold the ad licence expiry in a card, a detail and an edit, read by `isLicenceExpired` against `DateTime.now()`: moved too.
2. **The probe.** Move ONE occurrence 28 years back (the tool shifts every spelling: ISO, `DateTime.utc(...)`, `make_date`, Arabic day labels), run the file by name, read the failure. Red with the clock's reason (`23514 properties_licence_current`, `ApiException(0 network)`, a card not live) is a bomb. Run it again on the NEW date: red when moved back, green on the new date. The tool is in `.git/mokawlon-2a/pathwalk/r5dates-logs/tools2/` (`shift.mjs`, `probe.sh`, `mobchunk2.sh`).
3. **A probe that shifts nothing is green, so print how many it shifted.** The new date `2030-12-31` is outside the scanner's own range (it ends 2030-11-30), so the second probe needs `DATES_WORLD=1`; and the prefix filter reads the text BEFORE the span, which ends at `accessExpiresAt: ` and not at `DateTime.utc(`: the first regex shifted 0 and would have reported «green».
4. **The «everything moves together» probe must leave the clock-bearing token ahead.** With the token in the past too, every file turns red from the token alone, and round 1 read 21 of those as «real clock involved» for the wrong cause. Leave the token ahead, move every other date: green means the token was the file's only bomb. Of the 73 phone test files left open by round 1, 44 closed this way, 5 were real bombs (the property files), 22 are not bombs, and 2 read the real clock by a road no date probe sees (point 5).
5. **A test that injects its own clock is safe only if EVERY reader on its path takes that clock, and only a moved process clock proves it.** The phone's schedule and hire tests set `quoteNow = () => …2026-11…`, and the round filed them «injected clock, not a bomb». The Opus review moved the test process's own wall clock (an interpose library over `gettimeofday` / `clock_gettime` in `flutter_tester`, `.git/mokawlon-2a/pathwalk/plan-r5/review-dates/faketime/`) and found 17 tests red from 2026-12-31 21:00Z (midnight in Riyadh): `ApplicationsSection` builds `MinuteClockScope` with no `now`, so the page reads `DateTime.now()` (`minute_clock.dart`), and once Riyadh's year is 2027 the day label adds the year («5 ديسمبر 2026») that the tests pin without it. A date probe could not see it: moving every date moves the injected clock too, and the red reads «against the clock it pinned». Moving the dates cannot fix it either (a 2030 fixture prints «2030» until 2030): the fix is one clock for the page, in the source. Where a test does take the clock as an argument (the site's pure functions given `now` / `today`, `listingDayProblems(…, today)`), its red under the probe is against the clock IT pinned: read the red, not the colour. The readers that make a date a bomb are `DateTime.now()` reached through the app: `isLicenceExpired`, `visitIsUpcoming` (`service_application_model.dart:815`, a visit moment), `accessStaleAt`, a card's `isLive`, a minute clock.
6. **Test expecteds the scanner does not read.** `<int>[2026, 12, 1]` (a list of three ints) is not a date to the scanner, so the all-dates-back probe moves the input and leaves the expected: red, and nothing to do with a clock. A pure parse test (`offer_changes_model_test`) is the example.

## 2026-12-05 — a box moved to code points can leave a second cut in the old unit behind its send, the counter goes with the `maxLength`, and a render on a surface taller than a phone lies about every gap (goods, IN-2: the title, the description and the moderators' note)

IN-1's entry (2 December) already holds the formatter's rules (anchor on the selection, the composing range, a loaded text is never cut, a test must drive the selection), that every swap from `maxLength` changes what a full box does, and the mutation-round habit of «killed but NOT FIRED». IN-2 only moves three more boxes onto that stop. What it adds:

1. **A box moved to the server's unit may still have a second cut in the OLD unit behind it, and no test of the box sees it.** `ListingQueueApi.decide` cut the moderators' note with `cutText(note.trim(), 300)`, which counts UTF-16 units (pinned by `listing_queue_api_test.dart:164`: «each emoji is two units»), so a note of 151 to 300 emoji that the new box accepts (300 code points) went out as 150. Every IN-2 test of the box was green; the wire test for letters with a fatha cannot see it either, because a letter with its fatha is two code points AND two units, so only an emoji can show the unit of a cut. Before a box is moved, grep the SEND path for a second limit and say what it counts. It is fixed in the same batch: `decide` cuts with `cutTextToCodePoints`, the old test line expects 300 emoji now (it expected 150), and a test types 301 emoji into the refusal dialog, expects the box to keep 300, taps «رفض العرض» and reads the NOTE THAT WAS SENT (G11; red against the old cut). The title, the description, brand and model are sent as `.trim()`med text with no cut (`listingModelSent` trims too), so for them the box and the gate are the whole story. Another trap in the same fixture: a token's `accessExpiresAt` of `DateTime.utc(2027)` is read against the REAL clock by the API client (pwR5-DATES, 86745aa55), so a fixture dated near today goes stale as the clock moves; give a fixture's access token a date far ahead (2030-12-31) and leave `refreshValidUntil` alone.
2. **`maxLength` takes its counter with it, and where the counter goes decides how it looks: give it the field's own counter slot.** `CustomField` draws Flutter's own counter only for `maxLength != null && maxLines > 1`, so the title never had one and the description's went when the `maxLength` did. `CodePointCounter` is a `ValueListenableBuilder` on the controller, so it reads a text SET from outside the box (a restored draft, an old row) and is red past the limit. The first placement drew it under the box in the form's own column, and that was wrong: `CustomField` wraps its field in `SizedBox(height: 130.h)` and the border hugs the text, so under a SHORT description the counter sat at the foot of that 130 dp region, about 70 dp below the box at text x1.3, where Flutter's own hugged it. The fix is one additive optional parameter, `CustomField.counter` (a `Widget?`, handed to `InputDecoration(counter: …)`; `counterText` is left null beside it; Flutter does not assert on both, it ignores `counterText` when a `counter` is given, so a mutant that keeps the old `counterText` beside the counter is EQUIVALENT, not a survivor to chase). The description passes its `CodePointCounter` there and the Column, Padding and Align are gone. Measured on the render (counter top minus the text's bottom): 16.5 dp (x1.0) / 13.0 dp (x1.3) under a short text and under an empty box, 9.0 dp under two lines and under a full six; in a full six-line box at x1.3 the counter's bottom is 4.1 dp below the 130.h region and is drawn whole. G10 holds it: the counter's top is at or below the bottom of the description's `EditableText` and within 24 dp of it, for an empty box, one short line, 300 letters with their fatha and 2000 letters, inside the frame (no over-limit row: G4 and G6 hold the red counter of a text set over the limit). The moderators' note puts its counter in `decoration.counter` too, which shares the row with the two-line error sentence (`maxLength` stays null).
3. **The gate counts the TRIMMED text in the server's unit, the minimum too.** `title.length < 5` passed «😀😀😀» (3 code points, 6 units) and the server refused it with «أحد الحقول غير صحيح»; the max and the min are one count. The sentences are functions of the limit (`listingTitleTooLong(80)`), so the number and the words cannot drift apart, and each expectation is a literal written out beside the server's limit. Mutants that matter, with their effect printed: the untrimmed title (a full title with spaces round it is refused), the untrimmed description, `>=` at the boundary, `<=` on the minimum (five Arabic letters refused), the model read while the form does not draw it, a draft restore that cuts silently (the gate then has nothing to refuse and the person never learns that text went).
4. **A literal «é» in a test's source is ONE code point.** An editor saves it precomposed (U+00E9), so `'é' * 80` is 80 code points, passes an 80-code-point box whole, and the test that expected the cut failed for a reason that looked like the box's. Write `'e\u0301'` (the escape: a precomposed «é» and a decomposed one look the same on the page).
5. **A render of the phone's face on a surface TALLER than the phone inflates every `.h`.** The app is laid out with `flutter_screenutil` at a 400x800 design, so a 360x1500 surface makes `130.h` 243 dp and every gap 1.9 times the phone's: the first «after» render showed the counter 180 dp below the description's box which is about 2.5 times the real gap (the 70 dp of point 2's first placement). Set the design height to the surface's height in the scratch test (`designSize: Size(400, height)`) so `.h` stays 1.0, as on a 360x800 phone. Two more render traps in the same scratch: the Naskh UI face has no Latin glyphs, so the counter's «/» drew as a box (load the SDK's `DroidSans.ttf` as a family and put it in `textTheme.apply(fontFamilyFallback: …)`, the fallback is per glyph); and the form's first render in a process throws a `MissingPluginException` from the image cache (a photo thumbnail asks `path_provider` and `sqflite`), which fails the FIRST test of the file after its PNG is written, so the exit code is 1 with every picture complete.

## 5 December: the page's clock is now the app's clock, and a guard against a date bomb is red TODAY (offrw CLOCK-2027)

The cause is in pathwalk's DATES-2027 section above (review-dates F1). What the fix adds:

1. **A pin on `quoteNow` reaches only what reads `quoteNow`.** `MinuteClockScope.nowOf` and `_MinuteNow.read()` fell back to `DateTime.now()`; they fall back to `quoteNow()` now (`DateTime.now` in production, so no product change). Every `DateTime.now()` that a test's pin does not reach is a date bomb on the day the year turns. One still stands: `OfferCard._at` (`quote_widgets.dart:56`), whose «offerPeriod» chip keeps the phone's year. No row pins that text, so nothing goes red, but do not write «no year anywhere on the page» in a row until it reads `quoteNow` too (offrw OPEN-ITEMS CLOCK-OFFERCARD).
2. **A guard against a date bomb must be red TODAY, without a fake clock.** Pin `quoteNow` to a year no real clock stands in (2031) and give the page a period in that year. «من 5 يونيو إلى 25 يونيو», with no year, is true only if the page counted «today» from the pin. Put a CONTROL beside it: a period in another year keeps its year, so the year rule was not simply switched off. A row that is green today and red in 2027 is a clock, not a guard.
3. **Prove the fix with the fake clock anyway** (pathwalk's `faketime/ft.sh`, which moves only `flutter_tester`'s wall clock). Run the touched files at 21:30Z on 31 December 2026 (1798752600) and at 00:30Z on 1 January 2027 (1798763400), RED at the base so the probe is shown to fire, then the full suite in 2027. A 2027 full run on a base without pathwalk's DATES-2027 batch fails 482 rows on token expiries: rebase first.

## 2026-12-05 — a count question's stored fraction is answered but not shown, a describe appended to a file inherits its owner's spent upload quota, and a «0 or one» pin is tightened in the batch that wires the door (pathwalk R5, PROP-NUM-S)

1. **A COUNT question (`rooms`, `bedrooms`, `bathrooms`, `floors`; a hotel's `roomsCount`) holding a stored fraction is ANSWERED by the page and the queue, not SHOWN.** The brief and goods' hand-off both said a stored `bathrooms: 2.5` «still shows 2.5» on the public page, the owner's copy and the queue. Measured: `withPublishedCounts` publishes the GENERATED column (`spec_count()`, NULL for a fraction: «a fraction is no count», `backend/db/test/room-count-cases.json`) and deletes the key when it is NULL, so the page and the queue answer 200 WITHOUT `bathrooms`; only the owner's copy (`myProperty` reads the raw `p.specs`) shows 2.5. A reader test that asserts the fraction on the page for a count question is red on correct code. Use a non-count integer for the SHOWN fraction (`kitchens` on a villa, 0..20) and the count question for the answered-not-refused arm; a flagged reader (a mutant that passes the flag at `propertyById` or `queueSpecs`) is killed by the reader test, which asserts 200 on the page, the owner's copy and both queue tabs.
2. **A describe appended to a file whose tests all sign in ONE owner inherits that owner's spent upload quota.** `property-write.db.test.ts` signs nearly all of the 100 photographs a Riyadh DAY its one account may (`rate_limit_take('uploads', me, NULL, NULL, 100)` at 0295:76: the fifth argument is `p_per_day` over the Riyadh date, 0020; the API answers it as 429 `daily_limit`) across its tests, so a describe added at the end failed inside the helper `uploaded` with `Cannot read properties of undefined (reading 'object_key')` (the sign was refused, `rows[0]` was undefined): a quota that reads like a broken fixture. A `beforeEach` that deletes the owner's `rate_limits` rows (as the file's `clean()` does once at the start) starts each new test from an unspent day. A mutation round over only the new describes runs by `--test-name-pattern='<a token in their names>'`: 6 of 30 tests, 14 s against 65 s, with the file's own `before` hooks still run.
3. **A pin that allowed «0 or one» is tightened in the batch that wires the door, and its plants match the wiring.** Until this batch `spec-whole.test.ts` allowed `property-write.ts` `[[], ['check']]` and `property-detail.ts` «absent or the pair», so dropping the flag from `check()` left the pin green and the db arm the only killer. With the wiring in, the doors table is `[['check']]`, the wrapper is exactly the declaration plus the forwarding line, the real-tree test counts both by name, and five plants each assert a breach: the door dropped, `{ wholeIntegers: 1 }`, a second door in a reader of the same file, the forwarding line removed, and the default flipped to `!== false`. A plant that edits the wiring's own line fails «the plant changed nothing» on a tree without the wiring, which is why they could only be written in the batch that lands it.

## 2026-12-04 — a late press on a queue item is refused by the server in the same step as the write (pathwalk R5, batch Q3-a)

1. **A guard that must be ONE step with the write takes the row lock itself.** `moderation_state_holds` (0535) reads the item with
   `FOR UPDATE`, on the same table and predicate as the door that writes next, so under READ COMMITTED a late press waits for the colleague's commit and then reads
   HIS status; there is no window between the check and the write, and no lock order inverts because the helper takes the row the door takes first. A helper that only
   read would pass both racers and the second would overwrite the first. Held per kind in the db test (`L`) and over HTTP on every queue: two moderators released
   from an owner's row lock give exactly one 200 and one 409, and the owner is told once. The waiter is the racing call itself, seen in `pg_locks`.
2. **«Same» is the caller's OWN decision, not an equal one.** A late press that asks for exactly what the row now holds is the quiet success (an answer lost on the
   wire) only when the caller made that decision: the door's decider column (`reviewed_by`, `resolved_by`, `decided_by`; the complaint has none, so the latest public
   platform stage's `by_id`). Status equality alone turns a COLLEAGUE's equal decision into a success and tells the second moderator his press landed. The
   wrong-pick (the same words from the other moderator) is in every queue's test, and the two `by_ = me` clauses each have their own mutant.
3. **The guard is the field, and the field is opt-in.** A press with no `seenStatus` keeps today's door (the paused site, old builds); the route that forgets to
   forward it leaves every stale test red and every no-field control green, which is how a mutant tells the guard from the route. The routes are
   `additionalProperties: false`, so a server without the field answers 400 to any body that carries it: the server is deployed BEFORE the app that sends it.
4. **A new body field goes where the site's text pins cannot see it.** The site's tests read the route files as text. `seenStatus` sits after `note`/`takedown`
   (report), before `note` (complaint) and in a `patternProperties` entry on the line ahead of the pinned `properties:` line (verification), so every pinned span is
   byte-identical; the first placement broke two site tests, found by comparing the site run test by test against the base's 124 failures, not by the count.
   The one pin that had to move (`adQueueApi.test.ts:95`, the `decideAd(...)` call) is in a test already red at the base and is in the CATCH-UP draft.
5. **A named refusal's message must not carry a word a test regex matches** (`schema-audit`: «no test matches the WORDS of a refusal that has a NAME»): the first
   message said «verification» and collided with a regex in `verification-admin.db.test.ts`. The audit's other lint on plpgsql: no `IF` on a PARAMETER without
   an `IS NULL` named (the helper dispatches the kind with `CASE`, and tests the NULL member: a NULL kind must RAISE, never read as «no row»).
6. **An inbox proof needs one owner per item, and only moderators need a sign-in.** A shared owner's inbox accumulates across tests (`6 !== 1`), and a second
   OTP sign-in inside the cooldown is refused. Insert the owner, reporter, contractor and complainant directly; sign in the moderators once. A complaint row cannot
   be deleted by the table owner (`complaints_guard`): the cleanup runs under `app.role = etl` in one transaction, children first.
7. **EXPLAIN against a copy: an override that never mentions the series variable is evaluated once.** `jsonb_populate_record(... || jsonb_build_object('id',
   gen_random_uuid()))` made 150,000 identical ids (the primary key refused); `md5('r'||g)::uuid` is per row. Generated columns cannot be inserted from a record, so the copy
   lists the plain columns. The whole probe (templates, scratch schema, copies) lives in one transaction that ROLLS BACK: `pathwalk/r5Q3-logs/explain.mjs`.
8. **A helper that reads a row through a door's «hidden» test is wrong the day another lane invents a new way to hide a row.** MC-S2 (0533) cancels a PUBLISHED project by
   setting `deleted_at` (with `closed` and the mark `cancelled_by_moderator_at`), so the helper's `deleted_at IS NULL` made a cancelled project «no row» and the stale press
   fell through to the door's 404 instead of `state_changed`. Found at the rebase by reading the three restated functions on a fresh database, not by a failing test; the
   mark is what tells «a moderator cancelled it» (a row that moved) from «its customer withdrew it» (still no row). The request kind's `seenStatus` enum gets no value for it:
   no tab lists a cancelled project. And a case written before that change (a takedown leaves «rejected») failed only in the WHOLE file's run, not in the by-name run of
   the new cases: run the whole file before the first mutant.
9. **«Same» keyed on «the row holds what he asked for» cannot see a decision whose RESULT is another status, and the key built in its place is only as good as the list of the columns' writers.** A moderator's refusal of a PUBLISHED project is a cancel (0533): the row is `closed`, never the `rejected` he asked for, so the generic test (`status = asked AND decider = me`) was never true and his own refusal sent again was `409 state_changed`. The key for that decision is read from what the door itself writes: the mark `cancelled_by_moderator_at`, `reviewed_by` = the caller, and `reviewed_at` = the mark (`request_review` writes `reviewed_at = now()` and `project_cancel_by_moderator` writes the mark from the SAME `now()`, one transaction), and the press is the refusal. Before trusting it, every writer of its three columns was listed from `pg_proc.prosrc` (definers, the report door's dynamic `format('UPDATE …')`, the loader, the app role's grants): the mark has ONE writer, called by two doors; only the request door writes `reviewed_at`; the report door writes `deleted_at` alone for a project (its `report_targets` row has no actor column), so a project it cancelled carries the earlier APPROVAL's review time and the pair never meets, even for the moderator who approved it or resolved the report. That case, not the colleague's, is what the mutant that drops `reviewed_at = mark` dies of (D2); the colleague's kills the one that drops `reviewed_by = me` (D1), and his own approval after his cancel the one that drops the decision (D3). A NULL in any leg falls to `changed`, which is the safe side; the schema audit still wants `p_want IS NOT NULL` spelled in the guard.
10. **A run that fails 32 of 41 with `token_expired` and test durations in millions of milliseconds ran across the machine's sleep.** The API db test signs its moderators in once and holds their access tokens for the file's run; the laptop slept 2 h 13 min in the middle of one (`date` before and after: 15:36, then 17:50), every token had expired, and the log looked like a regression in the batch that had just passed in the db arm. Read `date` and the `duration_ms` before reading the failures, and run the file again; keep the failed log under another name (`green-api-stale-press-slept.log`), not overwritten.

## 2026-12-04 — a box that keeps what it cannot read needs a gate that reads the SAME drawn set as the screen, and tests that count sends and fold nothing (offrw MONEY B1a: the offer sheet's four boxes of riyals)

1. **The gate and the screen must ask one list.** The sheet's four boxes of riyals are drawn only in some modes (the total only in «سعر إجمالي»; the rows of parts and of stages only where the price is owed), and the send refuses by name for the FIRST drawn box that holds what it cannot read. The list is written once (`_totalDrawn`, `_rowsDrawn`, `_drawnBoxes()`) and the build and the gate both ask it. A named total that «سعر بالبنود» hides refuses nothing, and the footer shows the parts' sum, never «—»: the footer, the send-once note and `_stuck` read only the drawn set. In the first-send sheet `_priceEditable` is always true, so the two mutants that make the gate ask a box the screen does not draw SURVIVED every row written for it; only a sheet that sets the dates of an offer whose price stands (`QuoteSheetMode.setPrice`, `SetPriceNeeds.price == false`) draws no box at all, and a text restored into a box nobody can see must not refuse the send. A «drawn set» pin needs the mode where the sets differ, not the mode where every box is drawn.
2. **«No number» is not «the number 0».** A text the box cannot read has NO value (`readAmountBox` gives `value: null` for every state but `readable`), and the sheet's values carry 0 for it only so the send can be refused by name BEFORE any number is used. A draft therefore keeps the TEXT (`named`, one key, only when something is named), never the 0 and never a re-read number: a restore that came back empty would send a priceless offer, and one that restored a number would send a number nobody wrote. Every send assertion in the rows is a COUNT (`onSend` called 0 times), because «the value is empty» is also true of a send that went out priceless.
3. **Goods' reader gives a value for «10.000» and for «4500.0».** `readFormNumber` returns the number AND the problem, so a caller that takes `value` first sends the ÷1000. The value is taken only where `problem == null`, and the mutants that take it while the reader says `fraction` die by name; those for `mark` and `point` find no value to take (the reader gives none), so they fall through to «not a number» and die on the SENTENCE, not on the send. The arm for `thousandDot` is EQUIVALENT in a whole-riyal box: that problem exists only for the `money` kind, and `whole` names «10.000» a fraction. It belongs to the milestone box's round (B2), where it can be killed.
4. **A formatter that never refuses a key still has to place the caret.** The box keeps every key, folds the digits of every script and «٫» one to one, regroups only a text goods' reader reads cleanly, and counts the digits left of the caret to put it back. A digit string that starts with 0 is never regrouped (backspacing the «1» of «1,000» leaves «,000» for one key, and the next «2» must make «2,000», never «20»), and a space at either end is not eaten («4 5» typed key by key must not read 45). All of it is decided on the DIGIT STRING: no `int.parse`, no `toInt`, so 25 digits typed or pasted end named and never throw.
5. **Two tooling traps, both met here.** (a) The Write tool decodes `\uXXXX` in the text it is given into the literal character: a bidi mark or «﷼» written as an escape in a file arrives as an invisible character and the analyzer reports `text_direction_code_point_in_literal`; write such a character in a Dart string through a script that emits the escape, and check the file with the analyzer. (b) `tester.enterText` fires the formatter and `onChanged` only when the text CHANGES: two rows that end as the same text leave the first row's footer error on screen (a test artefact that looks like a product bug), so clear the box between rows; and a tap on a widget scrolled off the sheet misses without an error, so `ensureVisible` first.
6. **A mutation harness restores by the PATH the tool was given, and checks it.** The first harness restored with `git checkout -- lib/...` from the worktree root, where that path does not exist; the restore failed silently and the next mutant ran on top of the last one (an effect row from mutant O1 showed under mutant O2). The harness now restores from the directory the paths are relative to and stops when `git status` shows the tree dirty.
7. **A rule that asks only the OLD text lets a paste through (fix round 1, 5 Dec).** The formatter regrouped a text as a digit edit when the box's OLD text was canonical and the new text had the same marks. A select-all paste over «1,000» of «4,5» has the same marks, so it was regrouped («45») and sent; «10,50» became 1,050 and «3,8000» became 38,000. The edit rule must also say that ONE place changed: take the common prefix and suffix of the old and the new text, and both middles must be digits only (`_onlyDigitsChanged`). Every paste row before the review began from an EMPTY box, where the old text is blank and no rule applies, so the test named «PASTED 3,8000 is kept and named» was true only there. A paste row starts from a non-empty box (a price the box wrote), at every box the sheet draws, and again from a sheet that OPENS on a price (the draft or the stored offer puts the text there with no key typed). The mutant is the check reverted, and it must be killed by the paste-over rows by name.
8. **A scroll started in a post-frame callback is not finished by one `pump(400ms)`.** `Scrollable.ensureVisible` runs in the frame after the `setState`, and its animation starts on the frame after that, so a test that sends and pumps once still sees the box out of view. `pumpAndSettle` after the send, then measure the box against the scrollable's rect.
9. **A judgement made from the two texts alone does not know what the platform replaced (fix round 2, 5 Dec).** `_onlyDigitsChanged` found the place of an edit from the common prefix and suffix of the old and the new text, so «4,5» pasted over a SELECTED «4,500» shared the prefix «4,5», read as a backspace of «00», and was written 45 (and «4,50» was 450, «1,0000» over «1,000» was 10,000, «٤,٥» was 45): through Flutter's own select-all and toolbar paste, at the total, a part and «حدد السعر». The platform hands the formatter the old value WITH its selection, and a key, a paste or a cut replaces exactly that selection; the rule now asks it (`_oneDigitsEdit`: what the selection held and what came in must both be digits only), and with a bare caret it keeps the text-only rule. An IME's composing range is read the same way, which errs toward naming: a keyboard that composes across the box's own commas has its next digit named, never guessed at, and nothing here is proven on a device.
10. **`enterText` is a bare caret and can select nothing, so a paste row that must prove a selection says how it selected.** Use Flutter's own `EditableTextState.selectAll(SelectionChangedCause.toolbar)` and `pasteText(SelectionChangedCause.toolbar)` with the clipboard mocked on `SystemChannels.platform` (`Clipboard.getData` answers `{'text': …}`), or set `controller.selection` after a tap and then `testTextInput.updateEditingValue`; assert the selection is REALLY there before the paste. And choose inputs that share the old price's start («4,5» over «4,500»): a row that cannot be mistaken for a backspace passes the text-only rule for the wrong reason (fix round 1's rows all did).

## 2026-12-05 — an opener that writes `toInt()` cuts a stored fraction without a word, a layer of defence is tested with the other layer removed, and a form with a banner and no marks counts its sentences by scrolling (pathwalk R5, PROP-NUM-A: the property form's number boxes)

1. **An EDIT opener is read on the wire, not in the box.** The property form opened a stored 4500.46 as `existing.price.toInt()` («4500») and an untouched save sent 4500: no error, no word, a price changed. The box showed a clean number, so a test that only reads the box passes. The proof is the REQUEST of an untouched edit (`"price":4500.46`, `"area":120.5`), read through the real `PropertiesWritesApi` over a recording `MockClient` (`property_form_numbers_test.dart`), with a whole control (`180`, never `180.0`: `plainBoxNumber`). Goods' listing form had it right since `_plain(existing.price)`; grep the OPENER of every form for `toInt()` / `round()` when a column holds places.
2. **Flipping `sendsFraction` for a form breaks that form's old pin in goods' test.** `spec_whole_number_forms_test.dart` held «`sendsFraction` is false for the property form, byte for byte» and a «4,5 is 45» test, both written to pin the OLD state until the property lane flipped it. A lane that flips a flag greps the flag in `test/` first (`grep -rn sendsFraction test`) and moves the pin in the same commit (here: `isTrue`, and the «4,5» pin to the new file). The shared check also reads «4.000» in a whole question as 4.0 and passes it: the property gate (`propertyAnswerProblem`) says a DOUBLE is a fraction there, and «10.000» in a «ريال» question parses as 10.0 and passes `validateSpecField` too: both are named BEFORE the shared check.
3. **A layer of defence is tested with the other layer removed.** The licence boxes fold twice: `LatinDigitsFormatter` as typed, `_licenceOf` at the check and the send. With both in place a mutant that removes ONE of them stays green (the other still folds), so a first version of the page that also folded at the opener made the use-site fold unreachable and its mutant equivalent. The opener and the restore now show what was stored, so a draft or an advert that holds «٧٠٠…» reaches the check and the send only through `_licenceOf`, and each layer has a test the other cannot answer (typed: the box shows 0-9; stored: the check call and the request carry 0-9).
4. **The measure reader allows three places, a two-place column does not.** `readFormNumber(…, measure)` reads «120.555» as a number; `area` is `numeric(12,2)`. The area box names its third decimal with the money kind's existing «خانتان على الأكثر بعد النقطة…» sentence (`propertyBoxSentence(…, twoPlaces: true)`), never a new sentence. If a box ever needs a sentence that does not exist, stop and ask: the owner approved S1, S3 and S5 word for word.
5. **A form with a banner and no per-box mark says each sentence twice, and a test counts them by scrolling.** The property page has one `_error` banner at the top of a lazy list; the kept text is named under its box too. `findsNWidgets(2)` is true only while both are built, so a test that revealed a box far down the list counts ONE (the box) until it scrolls to the top. `toTop` before counting the banner, `reveal` for the box; do not widen to `skipOffstage: false`, a lazy list builds only what is near the viewport.
6. **The form's tests keep the default 800 x 600 surface.** A phone-sized surface (1080 x 4800 at 2.625) made the EDIT path overflow a row by 97 px: the test font is as wide as it is tall (the comment in `my_property_edit_door_test.dart`), and the real error was buried under a flood of «Looking up a deactivated widget's ancestor is unsafe» from the inspector. Read the FIRST exception in a flutter test log, not the last. The kept pages stay in the PageView beside the current one, so `find.byType(Scrollable).first` is a page off to the side: pick the list whose left edge is on screen, and jump it to the top before scrolling to a box ABOVE the last one.

## 2026-12-05 — a reader that answers a state and no reason cannot feed a sentence table, a lone point is named with no problem, and a box that only folds needs no digit-edit rule (offrw MONEY B2: the milestone sheet's amount box)

The milestone sheet's «المبلغ (ريال)» keeps what it cannot read, names it in the owner's words and never sends it, and keeps the halalas (owner, 4 December 2026: «1-a 2-yes 3-a 4-yes approved»). B1a's lessons, for the offer sheet's boxes, are in the 4 December section above.

1. **A reader that answers a state and no reason cannot feed a sentence table; give it ONE more answer, not a second reader.** B1a's `readAmountBox` says `named` and not WHY, so B2 could not tell «4,5» (S1) from «1.2.3» (S3) from «10.000» (S5). A second parse in the sheet would have been two readers that drift. `readAmountBoxWhy` is the single reading (it returns `problem`), and `readAmountBox` is a one-line wrapper that drops it. The sentence table is then one exhaustive `switch` over `NumberTextProblem` (no `default`), so a new problem is a compile error and not a silent S1; a test maps each problem, and null, to exactly one sentence.
2. **A lone point is `named` with NO problem: its sentence is S1 by decision, written down.** goods' reader has no problem for «.» (it is not a mark, a point or a third decimal), and `readAmountBoxWhy` names it with `problem: null`. The switch's `null` arm is therefore reachable and says S1; `fraction` and `trailingZero` are unreachable in a money box and say S1 too, so no state of the box ends with no sentence. The mutant «a lone point says row 2» is the one that proves the null arm is read.
3. **A box that only folds keeps marks as typed, so it has no digit-edit rule, and its rows say so.** The offer sheet's whole-riyal box (K1) regroups and so needs B1a's selection rule (B1a's lessons 9-10). The milestone box only folds digits and «٫» one to one, so a selection of «500» in «4,500» typed over with «5» gives «4,5» (named), where K1 gives 45. That is not a bug in either; the rows pin both, so the next change that makes this box regroup meets the selection rule on purpose and not by accident (mutants F-regroup and F-regroup-sel).
4. **The Write tool, and the shell tool too (a quoted heredoc included), decodes `\uXXXX` in the text it writes, and the analyzer does not warn inside a test's string.** The test file's right-to-left mark (`\u200F`) and no-break space (`\u00A0`) arrived as the literal characters: invisible in an editor, and different to the reader of the diff. After writing a file that carries one, search it for the literal characters and put the escapes back with a script, then re-run. (B1a's lesson 5 (a); met again, and met a third time writing THIS lesson through a quoted heredoc: build the escape from character codes, `chr(92) + "u200F"`, and check the bytes after.)
5. **A `TextField`'s `errorText` is read after a `pump()`, and `enterText` fires `onChanged` only when the text changes.** `tester.enterText` sets the value and returns; the `setState` of the live sentence shows on the next frame, so a read straight after it returns the PREVIOUS text's sentence (the effect probe printed the door's sentence under «4,5» and S1 under «45», one row late, until a `pump()` was added). And entering the text the box already holds fires nothing, so clear the box between rows that repeat a text.
6. **A fit claim made under the test font is not a fit claim.** `flutter test` draws every glyph one em wide (Ahem), so `didExceedMaxLines` is true for a sentence that is one line on a phone, and the line count means nothing. B2's committed fit rows assert only that nothing overflows and that the sentence's rect is inside the screen at 400 and 360 dp with text x1.3. The line count and the picture come from the phone-face render (Noto Naskh Arabic loaded under the family the app asks for), scratch, not committed. Measured: at 400 dp every sentence is one line; at 360 dp x1.3 the third-decimal sentence (S5) is two lines, inside the screen, under an `errorMaxLines` of 3.
7. **A live sentence and a send sentence are one function of the text, or the box says two things.** The box's sentence is `milestoneAmountSentence(text)`, computed on every change into the same `_errors['amount']` slot that `_check` writes at the send, so the box never shows two sentences and a stale one dies with its text. The over-range sentence is live too (a 10th digit typed key by key is named at once, and nothing is refused at the key); the send still refuses. Mutant L-nooverlive pins it. The sheet's FOOT line is a separate slot that only the send clears, so «لم تغيّر شيئًا في المرحلة» can outlive an edit; that was so before B2, for every field, and is the next batch (B2b).

## 2026-12-05 — a box that keeps what it cannot read is neither applied nor empty, a «no filter» apply asks the board for nothing, and a mutation runner whose probe did not run reports every plant as equivalent (goods, IN-5: the goods filter's two price boxes)

Only what offrw's B1a entry above does not hold (its points 1-4 and 7-10 apply to these two boxes unchanged: one drawn list, `value` only where the reader gave no problem, the caret, a paste over a selection; its points 5 and 6, the `\uXXXX` decode of the Write tool and a harness that restores by the wrong path, were met again and are not repeated).

1. **A held box is neither applied nor empty, so every «is there something here» question asks the TEXT and every «what does it apply» question asks the READER.** The sheet had five readers of one price text: the typed ranges, the backwards line, the apply gate, the count and «مسح الكل». Moving the boxes to K1 moved four; «مسح الكل» read `result != result.cleared()`, which is the READ ranges, so a held «4,5» (reads as nothing) and a typed «0» (reads as no filter) left it dead with a red line on screen. It now also asks `_priceMin.text.isNotEmpty` (mutants F6, X4). The count stays on the read ranges on purpose: a held box is no applied filter (a held «10.000» over a readable «5,000» counts 1, the max, while the button waits). H3 pins that count (a plant that took one off it while a box was held stayed green until the head review found it). The sixth asker is the press itself: the button's callback was built for the frame it was drawn in, so a key that made a box held and a tap in the same frame applied the rest with the held box silently dropped; the press asks `_valid` again, and H3b sends the key and taps with no pump between.
2. **The comparison that says «من above إلى» is a reader too, and it needs a row where the two readers disagree.** `_priceError` computed the pair from the dropped-mark numbers, so a HELD «10.000» (10,000 to the old reader) over «5,000» said «الحد الأدنى للسعر أكبر من الحد الأعلى» beside a line that said «اكتب المبلغ بالريال الكامل…». The plan found it while folding, not the review. Nothing but the pair «10.000» + «5,000» kills the mutant that puts `_number` back there (F13); a pair of readable boxes or a pair of two held ones does not.
3. **A readable text that is «no filter» applies nothing, and the board is not asked again.** «0» is readable and means no price filter, so «عرض النتائج» pops a set equal to the one the board shows and `ListingsCubit.loadBoard`, which returns from its cache when the set is unchanged and the board is fresh, reads nothing (`reads.asked` does not grow). A row that asserts «one more read» for every readable text is red on «0» for the right reason; the assertion is the COUNT before and after (`+1` for a number, `+0` for zero), and the applied ranges are `MarketRanges.none`.
4. **The widest text a box can be given costs a widget test nothing.** A 100,000-digit paste ends named in the drawer inside the file's normal ~22 s run (K1 decides on the digit string and the TextField scrolls), so the «any length» row is written at its true size, not cut to 10,000 to be safe. The same holds for 25 digits typed key by key.
5. **A held line and the backwards line never show together, so a render row that asks for both asks for something that cannot exist.** The plan listed «a held line beside the backwards line»; the backwards line needs two READABLE boxes. The render shows them as two states and H3 pins that the pair is never both. A render in the phone's face loads Noto Naskh Arabic UI as the only font, which has no Latin letters: a held «abc» is drawn as three boxes in the PNG. That is the render font, not the app; type a held text of digits and marks (`4,5`, `10.5`) in a render you mean to read.
6. **A mutation runner that prints a probe's rows must refuse to go on when the probe printed none.** The first runner started with `CONTROL probe: 1 lines` (the probe crashed on `find.byKey('price-min')` for a box the lazy list had scrolled away, a `StateError` from `Iterable.single`), and kept going: every later plant would have read «0 of 16 rows differ», which is exactly the answer of an EQUIVALENT mutant. It now stops unless the control prints its 16 rows and says so when a mutant's probe prints fewer. The probe also read its state AFTER the tap that pops the sheet (every line was «-»): read first, tap last.
7. **A mutant that gives two widgets the same key corrupts the run, and its victims pass alone.** Drawing the max line at the min's key (F15b) left two `ValueKey`s equal in one frame; the framework state went bad and 14 tests went red where the plant's real killers are 6 (the other 8, in groups H4, H6 and H7 among them, were victims). Each victim passes by name on a clean tree, so the kill list of such a plant is not the list of tests that notice the effect. A second plant that keeps the keys apart while it breaks the same thing (F15c: the min's key only while the min has no line of its own) names the 6 real killers; keep both rows and say which is which.

## 2026-12-05 — a refusal's own re-read starts AFTER the decision it must not undo, a fake that lists the row for every read hides that, and a site pin that cuts a method by `indexOf` decides where a new branch may go (pathwalk R5, batch Q3-b: the app meets `409 state_changed`)

1. **The «decided here» list only protects the reads that began BEFORE the decision.** `_decided.skip(decided)` is taken when a read STARTS, so the quiet read a refusal asks for (`_load(quiet: true)`, started after the row was recorded) trusts what the server says. That is right (a colleague's item is no longer in `pending`), and the read that was out when the press landed is dropped by the numbering (`read != _reads`) when it was QUIET; a non-quiet read out (`_loading`, which makes the refusal's own quiet read stand down) is let finish, and it is the list (`_decided.skip(decided)`, taken before the refusal) that keeps the row out of it. A fake that lists the row for EVERY read, as the older «a row decided while the read again is out stays out» tests do, would bring the row back through the second read and call it a page defect: `reads_again_queues_test.dart` models the server (`n < 3` lists the row) so the test says what the page promises and not more.
2. **A refusal inside an OPENED page makes two reads, not one.** The decide callback answers `true`, the bar pops the detail page, and `ReadsAgainWhenShown` reads the queue again as the page comes back, so the refusal's own `_load(quiet: true)` and the mixin's both run (the first is superseded by the second if still out). `stale_queue_opened_page_test.dart` pins `>= 2` there, and each queue's own suite pins exactly 2 for a press made from a ROW, where only the refusal's read exists: a mutant that drops the refusal's read survives the first and dies in the second.
3. **A site pin that cuts a Dart method by `indexOf` decides where a new branch may go.** `moderatorTakedownAfter.test.ts` slices `_hide` from its signature to the first `"\n  }\n"` and demands `showDoneToast` BEFORE `_load(_cursor)`; a `changed` branch written `_load(_cursor);` in the catch (above the success path) is found first and reds the site test for a reason nobody on the site wrote. The branch reads `_load(_cursor, quiet: true)`, which is also the right behaviour (the rows stay drawn), and does not contain the pinned substring. Read the site's pin for the method you edit before choosing the spelling.
4. **The four public pages build their client from the build's address, so a plain `flutter test` cannot send their takedown.** `ApiClient.fromEnvironment()` refuses with `no_api_url` before sending, so what each page passes as `seen` is pinned as source (`moderator_takedown_test.dart`: each page's `seen: <model>.status.name`, and no `seen: '…'` literal anywhere in `lib`), the client's body is held by its own test, and the shared widget's two refusals are driven with a `hide` that throws. An end-to-end run needs an API-URL build.
5. **`note_required` cannot come from this app.** The project queue's refusal dialog stops a blank reason (`trim().isEmpty`, Dart's trim set is `app_trim`'s, migration 0339), the shared takedown box wants three characters, so MC-S2's 422 for a published project's refusal is unreachable from a phone; no sentence was added.
6. **A move on a complaint needs its action picked first.** A test that presses «تمت المعالجة» on a row whose last action is `none` is refused by the page's own rule («لا يوجد إجراء») and sends nothing, so the next assertion reads an old list and fails far from the cause; the fixtures set `action: 'adCorrected'`.
7. **A test that reads the page AFTER the refusal's own re-read landed cannot tell «left at once» from «left when the read came back».** The mutation round left four mutants alive for exactly that reason (the verification page keeping the refused request drawn, the complaint page dropping the case or laying its old row over a read that began earlier, the property page leaving its waiting count): the fake server's second read already omitted the row, so the end state was the same with or without the line. Hold the read open (a `Completer`) and look at the page in the window, and for «a read is already out, so the refusal asks for none» go to the other tab and back while the press is held, so the read that is out began before the decision. A mutation round is not finished at the first green control arm: a mutant that survives names a window no test looked into.

## 2026-12-05 — a box that moves to K1 leaves its other readers on `num.tryParse`, a live line in a frame with no error slot is said once by a pure union, and a mutant that is equivalent as worded is re-aimed, not counted (goods, B20: the project form's two budget boxes)

1. **K1 makes the box write «38,000», and every reader that still calls `num.tryParse` reads it as 0.** The project form's budget text is read by the step's rules, by the send (`num.tryParse(_budgetMin.text.trim()) ?? 0`), by the draft's restore and by the opener. The old box was `digitsOnly`, so a grouped text never reached them; with the formatter regrouping as it is typed, a reader left on `tryParse` passes the step as «no budget» and publishes `budgetMin: 0`, with no error and no word. B1a's item 1 holds the gate and the screen on one list of boxes; this is the other half: every reader of ONE box asks ONE reader of its text (`readBudgetBox` and `budgetBoxValue`, plain functions over `readAmountBox`). The rows that show it type through the formatter, key by key, and read the `AskedService` the form hands to a fake `UsersCubit` (`uploadAskedService` and `updateAskedServiceFromCubit` record it; no request body is read here), and mutants B1 and B2 die there; a unit row that hands the rules «38000» passes for the wrong reason. Grep the controller's `.text` and read every hit, and say for each whether it reads a NUMBER (it asks the reader) or only the TEXT (the compare key and the draft: they do not).
2. **A live line in a frame with no error slot is composed once, and deduped by the problem's own equality.** `CustomField` has no error or helper slot, so the held line lives in the budget frame (`MarkedFrame`, key `request-error-budget`) and nowhere else (it can still be made to draw a copy inside the box, through `perText` or through its `counter:` slot, custom_textformfield.dart:72-75 and :101), and the same line arrives again at «التالي» as a summary row and as a shown problem of that frame. `requestBudgetFrameProblems` is the union: the live held problems first (min, then max), then what the page already shows for the frame and the live set does not hold (`RequestProblem ==` is field, key and message, which is why the dedupe is safe). The test counts the sentence, not its presence: ONE in the frame before «التالي», TWO after it (the frame and the summary row), none inside the box. The «second copy» mutant is planted through `perText:` (B22; `counter:` would do the same), and the union without the dedupe (B20) dies on the sentence counts and one rules row. The count has to be asked BEFORE «التالي» too (`_expectOnlyInTheFrame`: once on the page, and in neither box): the first rows asked it only after «التالي», and a copy drawn only while the line is live (M3, `perText: _shownThrough < _step ? …`) survived 55 test files until the live rows asked.
3. **The backwards line and a held line never coexist, and that is pinned, not assumed.** The backwards line is judged only between two READABLE boxes with both above 0, and only at «التالي» (live it would flicker while the second box is typed; B21 plants it live and one test dies). A mutant that judges it from goods' lenient reader (`readFormNumber(...).value`, where «10.000» is 10) needs a row that tells the two apart: min «500000», max «10.000» must say the max's line alone (B15b). The mutant the plan worded as «backwards from the box's value, a held box is 0» is EQUIVALENT: `min > 0 && max > 0` already excludes 0 (B15 printed «0 lines differ» and 0 red, as did B6, `zeroValid`, whose flag changes no sentence for a whole box). An equivalent mutant is a question about the aim: re-aim it at the next way to make the same mistake and give that one a row of its own.
4. **Typing «4,500» by hand shows the line for the keys in between, and that is accepted and pinned.** «4,», «4,5» and «4,50» are each a mark that is no clean grouping, so K1 names them and the frame is red until the last key clears it. Do not hide it behind a blur: the owner asked for the line from the first held key. The test types the five keys one at a time and asserts the sequence (none, line, line, line, none).
5. **An old draft holds digits only, and its restore may touch nothing else.** The previous box was `digitsOnly`, so every draft saved before this change holds «38000». `requestBudgetDraftText` regroups a text only when it is ALL digits and the digit string is regroupable; any other text reopens exactly as saved (a named «4,5» is named again on arrival at step 5, and a «4500.» is not turned into «4,500»). B1a's item 2 says the draft keeps the TEXT; the new trap is that old drafts exist and must reopen grouped, and mutant B13 (no regroup) and B14 (a re-read number) each die on one of the G5 rows.
6. **A door written once per box is pinned once per box.** The opener (`existing?.budgetMin` / `existing?.budgetMax`) and the restore (`budgetMin` / `budgetMax` of the draft) are two lines each, one for each box, and the first rows ran them for the min box only: a mutant that truncated the MAX opener (4500.5 opened as «4,500», no line, re-sent as 4500) and one that left the MAX restore ungrouped («38000» kept) both survived 55 test files. The stored-fraction and old-draft rows run through the `_boxes` loop, with an ordinary number in the other box that does not turn the retyped row into «backwards» (min 1000 under a max of 4500.5, not 750000).
7. **A render of the project form through its city step needs `MapsConfig.debugCanRenderMaps = false`.** Without it the Mapbox platform view throws `MissingPluginException(flutter/platform_views)` on create and on dispose, every test is red, and the printed text is still right: read the prints, then fix the setup, not the rows. Why the form's other tests do not need it was not found.
8. **Print before pinning a literal the plan does not hold.** Grouping is from the right: «٩٨٧٦٥٤٣٢١٠» pasted is «9,876,543,210», and the first literal («987,654,321,0») was a guess that failed.

## 2026-12-06 — a halala sum is tested by an amount whose own rounding differs, a held box is `readOnly` and a typed row into it is a silent no-op, and a refusal is counted over the whole sheet (offrw MONEY B2b: the milestone amounts drawn with their halalas, and the sheet's stale lines)

The page card, the chat cards and the sum line say a milestone amount with its halalas (`priceLabelOf`, the sum added in whole halalas), and the milestone sheet's foot line and its title/details refusals leave with the next edit; its three boxes are held (`readOnly`) while a send is in flight (the owner, 4 December 2026, D2: the milestone amount keeps halalas).

1. **A sum pinned «3,000.30» for 1000.10 + 2000.20 cannot tell halalas from doubles when the label rounds at the end.** `priceLabelOf` does `(price * 100).round()` itself, so the double sum 3000.3000000000002 reads «3,000.30 ريال» too, and a mutant that sums in doubles survives the brief's own row. Only an input whose per-amount rounding differs from the rounding of the sum tells them apart: two milestones of 0.006 say «0.01 ريال» each (a halala each), so the sum must say «0.02 ريال», where doubles give 0.012 and «0.01 ريال». The door never lets such an amount in (two decimals), so the row is a pin on «the sum is the sum of the figures the cards say», not on a reachable state. Run the mutant before believing a sum row guards the sum.
2. **A Material date picker builds the neighbouring months too: `find.text('26')` finds two Texts and `tap` throws «ambiguously found multiple matching widgets».** Pick a day with `find.text('26').hitTestable()` (only the month on show can be hit). The sheet's `_pick` is then really exercised (the day moves), instead of only confirming the day it opened on with «تم».
3. **Count what is in view over the WHOLE sheet against a hand-written catalogue of the sheet's refusals, not a `findsNothing` on the one line you expect gone.** A foot line and a box's `errorText` are both a `Text` anywhere in the sheet, so `expect(_inView(), <String>[_s1])` fails on two lines at once (the stale foot beside the box's live sentence) and on none, where `find.text(foot)` alone fails only on one of them.
4. **`readOnly` is the hold, and `tester.enterText` into a `readOnly` TextField is a silent no-op on Android and iOS, not an error.** `EditableText.updateEditingValue` returns early when `!_shouldCreateInputConnection` («readOnly» off web and macOS), so the test's simulated keyboard changes nothing, exactly as a real keyboard cannot. A row that types into a held box therefore asserts the TEXT STAYED (and pins `readOnly` for the three boxes), and the mutant that drops `readOnly` dies by that assertion, not by an exception. Use `readOnly`, not `enabled: false`, where the box must keep its look.
5. **A truncation slip (`.round()` to `.toInt()`) in a halala sum survives every sum row whose `a * 100` lands at or above the integer.** `4500.4 * 100` is 450039.99999999994, `0.29 * 100` is 28.999999999999996, `1.15 * 100` is 114.99999999999999: put one such amount the box accepts in the sum table (4500.40 reads «4,500.39» under the slip), do not lean on a sub-halala row the door never admits.

## 2026-12-06 — a box that stops grouping must open on plain digits, a model's rows are replayed against the NEW box's reader, and a ×1.3 fit check needs the platform's own text style (pathwalk R5, PROP-FILTER-NUM: the property drawer's price and area boxes)

Only what goods' IN-5 entry above does not hold (its points 1-3 and 5-7 apply to the two price boxes unchanged: the held box is neither applied nor empty, the backwards line is a reader too, a «no filter» apply asks the board for nothing, a held line and the backwards line never show together):

1. **A box that no longer groups must be OPENED on plain digits.** The area boxes moved from `GroupedDigitsFormatter` to the forms' `FormNumberFormatter`, which writes no commas; the drawer still seeded an applied area as `groupDigits(1200)` («1,200»), so deleting the last digit left «1,20», which the reader names as a mark: a held box nobody typed a mark into. `_field(value, grouped: false)` seeds `'$value'` and test A5 deletes a digit of an opened text. The price boxes keep the grouped seed because their formatter writes the same grouping back.
2. **A formatter folds digits, not marks, so a row cut from the old box's table can have the wrong «what the box shows».** The area row «١٬٢٠٠» (Arabic digits, U+066C) is kept as «1٬200» (readable, 1200), not «1,200»; the price box's K1 regroups it, the area box does not. Each new box's table is written from what THAT box shows, never copied from the sibling's.
3. **Two builders, not one with a `formatters` parameter.** The digits guard (`test/digits/every_number_box_reads_arabic_digits_test.dart`) judges a helper that passes its formatters as a parameter only if it is listed in `kForwardingCalls`; the sheet has `_priceField` and `_areaField`, each naming its converter inline, and they share only `_boxDecoration`. A parameter would have meant a guard entry for a helper that gains nothing from one.
4. **`scrollUntilVisible` straight after `enterText`, with no frame between, throws `Bad state: No element` from `Iterable.single`.** The drag that scrolls to the top of the drawer lands on a tree the typing has not rebuilt; `await tester.pumpAndSettle()` first. The failing line is in the framework, far from the cause.
5. **A ×1.3 fit check made with a bare `TextPainter` under-reports by about 10 px.** A `TextField` merges the theme's `bodyLarge` (letter spacing 0.5), and the caret takes 2 px; the width to compare with the box is the `RenderEditable`'s `maxScrollExtent` plus its size, read from the live field, and the face must be the bundled one loaded as `Roboto` (`assets/fonts/font.ttf`, as `step_comment_test.dart` does), because `flutter test` draws every glyph one em wide. Measured: at ×1.3 on a 400 dp phone a 12-digit price (`100,000,000,000`) is 9.2 px wider than the box (10.1 px at 360 dp; a 13-digit one 24 px); the 8-digit area ceiling and a 12-digit area text fit at both sizes. The box scrolls inside itself, there is no overflow error, and the row was not redesigned (goods' OPEN E13).
6. **An area past the ceiling cannot be given a line nobody has decided.** The price over-range line is goods' sentence with the board's ceiling; no sentence named 10,000,000 m². The builder stopped that case on purpose and asked for words rather than hold a box with nothing under it (a held box with nothing said is a silent block, the same defect as the silent drop, only louder). The lead decided «اكتب مساحة من 0 إلى 10,000,000 م²» (`kBoardAreaRangeSentence`, board_ranges.dart), and the same push names that area under its box and holds «عرض النتائج».

## 2026-12-06 — a pin that counts a function's text moves with the function, one sentence on screen is counted by TEXT as well as by key, a plan's «named» table is checked against the reader, and a red run of a commit that adds a function reverts only its caller (goods, E10: the project form's spec number boxes, and E8)

The project form's `solarMonthlyBill` («ريال»), measure questions and whole-number questions now keep what they cannot read and name it in the owner's sentences, through ONE shared `specAnswerProblem` (pathwalk's `propertyAnswerProblem` body, moved verbatim; the property one is a one-line delegate). PROP-NUM-A, IN-4 and B20 hold the box, the reader, the sentences and the budget boxes; these are the traps they do not hold.

1. **Moving a rule out of a file breaks the pins that COUNT its text in the old file, and the plan's list of callers does not show them.** Every test that CALLS `propertyAnswerProblem` stayed green; `spec_other_answer_test.dart` went red at the second commit, because it reads `property_schema.dart` as TEXT and counts `allowOther: true)` there (once). R57 wants every commit green, so the commit was redone before any push (the first version, f9767d8f9, survives only in the reflog): the pin moved with the function (once in `spec_answer_problem.dart`, none left in `property_schema.dart`, both forms' calls pinned by their literal). PROP-NUM-A item 2 says grep the FLAG before you flip it; this is the other half: before moving code, grep `test/` for the FILE (`File(` beside its name) and for the literal you move, and read the hits that COUNT, not only the ones that call.
2. **A pin that says «this form stays as it was» is replaced by the commit that moves it, never deleted.** `spec_whole_number_forms_test.dart` held «`sendsFraction` is false for the project form» and IN-4's «4,5 is 45» test. The flag flips to `isTrue` and the old pin is REPLACED, in the page's commit, by `request_form_spec_numbers_test.dart` (53 rows through the real page): a deleted pin leaves nothing that says what the box does now.
3. **One sentence on screen is counted by TEXT as well as by key.** The box says its sentence under itself (`spec-marks-{key}`, or `spec-whole-{key}` for a fraction) until the form's frame carries a message for the question (`request-error-spec:{key}`), then the box is silent: the SAME string under two keys. A count by key finds one in each state and passes with two copies on screen (M3, `alreadyMarked: false`, prints `text=2 boxKey=1 frame=1`: each key once, the sentence twice; M2, `alreadyMarked: true`, prints `text=0` before «التالي»), so the rows count `find.text(sentence)` too: 1 before «التالي» (the box), 1 after it (the frame; the banner row says the same words in «الخطوة 2 · …»), 0 once mended. B20's live line is one widget; here two widgets agree on the words and not on the key. `_marked(id)` reads `_shownNow`, not `_problems()` (M2b): the problems of a step not yet shown must not silence the box.
4. **A plan's «kept and named» table is checked against the reader before it is written; a clean grouping is READ.** The first table named «4 500» and «10,000». The reader reads them (the numbers 4500 and 10000), so the box names only a mark that is no grouping; «4،500» is read in a whole or «ريال» box and named in a measure box. The gate therefore never receives «10,000» as a TEXT from the page: a text of that shape comes from an old or hand-made draft and gets the shared generic sentence («…: أدخل رقمًا صحيحًا»); the NUMBER 10000 passes. The first gate test expected null for the TEXT and was wrong. Print the reader's row for every text of the table, and write the NUMBER row and the TEXT row apart.
5. **The red run of a commit that ADDS a function reverts its caller and keeps the function.** Against the old tree a new test file for a new function is a compile error («no such file»), which says nothing about whether it tests anything. The informative runs: the rules' call put back to `validateSpecField` is 1 red (T1d), and the page put back is 47 red and 8 green (the 8 are 6 controls that do not change, and 2 rows the rules commit carries alone: T2g's stored 4.0 and T2h's hidden follow-up). Say what each red run reverted.
6. **A mutant on a shared function or box is killed by the other forms' suites, and a mutant of a move is aimed at the line the SEND reads.** M4 (the gate skips a kept text) was killed by 44 tests, 8 of them pathwalk's (`property_form_numbers_test.dart` 7, `property_number_boxes_test.dart` 1); M6 (`_keptAnswer` returns the number) by 92, 64 of them in other lanes' files (`spec_number_marks_test.dart` 56, `property_form_numbers_test.dart` 7, `goods_number_boxes_test.dart` 1). That proves the box is shared; it does not prove the new rows catch it, which the selective control (T1 and T2c rows that stay green: 33 under M1) and the count in the new files say. Name the killers by file, as here. For E8 the price is drawn twice from the box, the step-3 preview and `listingSentShape` (`listing_form_plan.dart:910`), which the request is made from: E8-M4 truncates in the SENT shape (the box says 4500.46, the wire 4500), and a mutant on the preview survives every wire row. E8-M3 (`toStringAsFixed(2)` in `_plain`) was killed by 11 tests because `_plain` also opens the quantity and the minimum order elsewhere in the file.
7. **A render shows the box's own sentence only when nothing has marked its frame yet.** The first render typed «2.5» into a required question after an earlier «التالي» on the same step: the frame already marked the question, the box was silent, and the print read `sentence rect=-` with one copy by text, which looked like a missing sentence and was the frame's. Draw a required question BEFORE the first «التالي», and print both rects (the box's sentence and the frame) in the «before» row. And a review's output file must come from the same probe version as the probe you diff it with: the review's base print had `frame=«»` on 20 held rows (an older probe), and all 80 rows matched once that one field was masked.
8. **A whole-number question's fraction re-prints as the double it is held as, and that is pinned, not fixed.** «4.000» typed is held as the double 4.0; after a trip to another step the box re-prints «4.0» (the sentence and the refusal are the same). Left on purpose as E11 and pinned by T2e, so the next agent who changes it changes the row on purpose; a test that expects «4.000» back would be red today for the right reason.

## 2026-12-06 — a tap on a button drawn off proves nothing about the send behind it, a named box has no number (null, never 0), and a foot line is a fact about the values the last send checked (offrw MONEY B1b: the counter, accept-with-amounts and re-split boxes of riyals on K1)

1. **A tap on a button that is drawn OFF proves nothing about the send behind it.** Every row that types a named text and then taps a disabled `ElevatedButton`
   passes whatever the send does, because the tap is swallowed. The guard that matters is the one INSIDE `_send` and `_sendResplit`, and the only row that reaches
   it types and taps in the SAME frame (`enterText`, then `tap`, no `pump` between): the button the tap hits is the one drawn a frame before. Goods met this in
   IN-5; here the row (`A KEY AND A TAP IN THE SAME FRAME`) is the one that kills the removal of the in-method gate, and the O4 arm (a named price reaching
   `priceConfirm`) is reachable by NO other row. `_send` asks the named set first (it also says the sentence in the footer), then `if (!_canSend) return;`.

2. **Layers of defence overlap, so a mutant on one layer is killed only on a surface where that layer stands alone.** The named price on the plain counter is
   stopped by `_canSend`'s `_firstHeld == null` and by nothing else (no list, so `_stagesOk` and `_partsOk` are true); a named ROW is stopped as well by
   `_stagesOk` / `_partsOk` (a sum of nulls is null). So «`_canSend` ignores the named set» dies on the price rows and «`_canSend` ignores a named row» is equivalent
   (868 states brute-forced: 14 boxes of 6 surfaces x 22 shapes x typed, pasted and same-frame; the same probe sees a 54-state difference in the real mutant).
   Name the surface where each layer is the only one before writing its row.

3. **A named box has no number: say so with `null`, and let every consumer ask.** `_numberOf` is null for a named box and 0 for a blank one; a getter that
   reads a named box as 0 does not break the send (the gate stops it) but it DOES draw lines: the amber `_partsGap` line («25,000 of 0») and the sum line show
   from a 0 that was never typed. The lines `kStageAmountLine`, `kPartsAmountLine` and the amber line are the ones that would have shown; each has its own arm.

4. **`enterText` over a written value is read as a keystroke, not as a paste.** `enterText('19,00')` over `19,000` is a one-digit backspace to the formatter
   (a bare-caret edit that looks like a deletion regroups): it gives `1,900`, a readable box that completes a sum. To type a text that LOOKS like a deletion of the
   box's own text, paste `''` first, then the text. Same for any row that asserts «named» after retyping a prefix of what the box held.

5. **`errorText` is drawn by an `InputDecorator` that fades for ~167 ms.** The sentence it replaces is still in the tree for the first frames after a key, so
   a `find.text` count of the four sentences made right after the key sees two. Count only after `pump(const Duration(milliseconds: 400))` (`_frames` /
   `_settle` in `price_talk_amounts_test.dart`).

6. **A named text is NOT refused at the key any more, so the old pin of a nine-digit cap is a wrong pin, not a regression.** `price_talks_test.dart` «a tenth
   digit is refused, not clamped» held `38,000` after ten digits; K1 keeps them (`1,234,567,890`) and names them with row 4. Flipped, with a retype to go on.

7. **The footer and the box never both say the sentence.** The footer says it once the send is attempted (`_gate` names the box); that box's own copy steps aside
   (`errorText: footId == id ? null : sentence`); the next edit of ANY box takes the footer's sentence away and gives the box its copy back (`_edited`).
   Two arms: the box keeps its copy (two sentences in view), and the edit leaves the footer.

8. **Not checked, not changed:** `_AmountList` opens a row with `quoteAmountText` (`groupDigits(v.round())`), which rounds a stored amount with halalas to
   whole riyals; the halala mismatch line (`_halalaMismatch`) is the only thing that speaks of them. Out of B1b's scope; the B1b review (F1) found it re-files a stored split rounded with no key typed, and offrw MONEY B1c opens such an amount WITH its halalas so the box names it.

9. **A fit claim made under the test font stops where the font does.** `didExceedMaxLines` is false for the longest sentence at 400 and 360 dp x1.3 (so the real
   font, about half as wide, shows it whole in at most three lines) and TRUE at 320 under the test font (a fourth line is needed): 320 is claimed for «nothing
   overflows» and «inside the screen» only. `errorMaxLines: 3` is what keeps the sentence whole; `errorMaxLines: 1` survived the first version of the fit row
   (it asserted only the rectangle), and died once `RenderParagraph.didExceedMaxLines` was asserted.

10. **A mutant that does not compile is not a kill.** An arm that gave the weights a nullable type made the whole file fail to load: the log said «failed 1», and
    the killer was `loading test/...dart`. Read the killer's name, not the count; rewrite the arm and run it again (M21 here).

Fix round 1 (the review's F2 and F3):

11. **A foot line is a fact about the values the last send checked, so any edit of those values clears it, in the same `setState`.** `_edited` cleared only the gate's own sentence, so «price 0», «the price already on the
    table», «write a message» and a door's refusal outlived the price they were about, beside the box's own live sentence (two sentences about one box). The one line it keeps is a 429's wait while it runs: it says the
    door waits, not what is in a box, and the send stays off for it (clear it and the send is off with no reason in view). Count over the WHOLE sheet (`find.text(line)` is nothing, `_sentencesInView()` is the box's one).

12. **`ApiException(422, 'same_price')` does not say «same price»: it says the generic line.** `same_price` is a 409 conflict REASON (`kApiConflictMessages`), and a 409 closes the sheet anyway. A refusal row that must STAY and
    be read needs a CODE of `kApiMessages` with a 400/403/422 status: `ApiException(400, 'invalid')` is «أحد الحقول غير صحيح». Find the sentence by running the door once, then write it by hand into the row.

13. **A held box is `readOnly` and the row asserts the TEXT STAYED** (B2b lesson 4 again, on the counter): `enterText` into it is a silent no-op, so the assertion is `_box == before`, and the mutant that drops `readOnly` dies by that
    assertion. Hold the door with a `Completer` awaited BEFORE the refusal is thrown (`fileRound`: `await hold; throw refusal`), so a refusal can be chosen while the send is in flight. One mutant per list of rows
    (milestones, parts) as well as the price and the message: a `held:` passed to one list and forgotten on the other is a real slip.

14. **A new parameter on a shared widget defaults to today's behaviour.** `OfferMessageField(readOnly:)` defaults to false: the accept and decline sheets (which share it) keep their look and their keys; only `_AmountsSheet` passes `_sending`.

## 2026-12-06 — a box that names what it cannot read must also be OPENED on the number as stored, and halalas are decided in whole halalas (offrw MONEY B1c: a stored amount with halalas opens WITH them, from the B1b review's F1)

1. **A box that cannot read a number must be given the number as stored, or «names it, does not send, never guesses» is only true of what a person types.** B1a and B1b put
   K1 behind every key; the OPENERS wrote `v.round()` before K1 ever saw the text, so a stored 4500.40 came in as a readable «4,500» and was re-filed. The question to ask of
   every box that names a text is not «what happens when a person types it» but «who else writes into this controller»: grep the `.text =` and `TextEditingController(text:`
   of the file, then classify each as a stored value (write it exactly) or a value the app computed (a whole number, rounding is its own business).

2. **Decide halalas in whole halalas, `(v * 100).round()`, never on the double.** The server keeps `round(x, 2)`: a stored 4500.004 is 450000 halalas, a whole 4,500, and
   `v != v.round()` calls it a fraction and names a box that holds nothing the server keeps. The other way round is a trap as well: `.floor()` or `.truncate()` of `v * 100`
   loses a halala on doubles that sit a hair under their count (1.15 * 100 is 114.99999999999999, 4.35 * 100 is 434.99999999999994), so write the pure row with those inputs.

3. **A split that adds up to the halala never opens a sheet.** 4500.40 + 4499.60 against a 9,000 on the table sums to exactly 9,000 and the accept goes straight through,
   filing no amounts; the sheet (and the box that names the halalas) rises only when `stagedTotal != standing`. A row that needs the named box must pick a total that
   does not match, or it tests a sheet that never opens.

4. **The hidden twin of a box keeps its controller.** In «حدد السعر» over an offer whose price stands, the milestones' amounts are drawn as text and the controller still
   holds the opener's text; the send files the offer's own amounts, not the controller's, so a halala text there is named by nobody and used by nobody. A new opener must be
   checked against the sheets that draw the same rows read only.

## 2026-12-06 — a sentence guard belongs inside the shared writer, a unit-skipping reader is wrong for a box with no unit, deleting a guard's PENDING line also deletes the box from its «the scan sees it» list, and a refit is unobservable unless a milestone is undated (offrw MONEY B3: the schedule sheet's days box)

The schedule proposal sheet's days box reads whole numbers only: a text it cannot read is kept, says «المدة بالأيام: أدخل رقمًا صحيحًا بلا كسور» (the owner, 4 December 2026: row 7), moves nothing and turns the send off; a date pick replaces it (the owner's «1-a 2-yes 3-a 4-yes approved»).

1. **Put the named guard in the writer every path reaches, not in the listener that happened to be the first to call it.** `_syncLength` is called by the blur listener, by both date picks and by `_send`, which calls `setState(_syncLength)` BEFORE `_canSend`. A guard in the blur listener alone keeps the text on blur and lets a send through on a period nobody typed. The date picks are the one caller that must write over a named text, so they pass `force: true`: the guard is the default and the exception is named at the call.
2. **A key and a tap in one frame is a path of its own, and `enterText` is not it.** `WidgetTester.enterText` pumps once BEFORE the text goes in (`showKeyboard`) and not after, so `await tester.enterText(f, t); await tester.tap(send);` taps the button as it was last BUILT, still enabled. That is the path an accessibility action or a fast thumb takes; a test that pumps between the key and the tap never reaches `_send` with a named text. Answer the confirm if one opens and count `store.sent`, because «no send» is also what a send that stopped at the confirm looks like.
3. **`readAmountBox` is a money reader: it skips a unit word of riyals.** A days box that used it would read «5 ريال» as 5 days. A box with no unit takes goods' `readFormNumber` after `stripBidi`, which reads nothing it was not given. Say which reader and why in the hand-back, and pin the unit row.
4. **Deleting a PENDING line deletes the box from the digits guard's «the scan sees it» list too** (`...PENDING.keys` is spread into it), so the box can stop being scanned and the guard stays green for the wrong reason. Name the file in that list in the same commit.
5. **A fit from a named text is unobservable on a normal offer: the fit is a pure function of the period, so a second fit of the same period changes nothing.** The mutant «refit from a named text» is equivalent there. Only a legacy offer with an UNDATED milestone shows it (the fit dates it), so the row that pins «a named text fits nothing» opens the sheet over one.
6. **Typed key by key, «5.5» moves the period at «5» and at «5.» (both readable) and is named only at the third key.** The named text keeps the period where its readable prefix left it; it moves nothing FROM the named text, and a test written as «the end is where it was before the text» must paste the text whole.
7. **The brief's «1,000 (ignored above 3650)» is a slip: 1,000 is a clean grouping, 1000 days, inside the ceiling, and moves the end (as it did before). The row for «ignored» is «10,000».** Write the row from the rule, not from the brief's parenthesis.

## 2026-12-06 — a line cleared only by a send is permanent while the send is off, a stuck line follows the BODY and a text the body does not hold cannot un-stick it, and the same refused send says a different sentence to each side (offrw MONEY B3, fix round 1)

The review's F1: the schedule sheet's footer kept «حدث خطأ غير متوقع…» beside row 7 for as long as the days box held «5.5».

8. **A foot line that only a send clears is permanent while the send is off.** `_error` was cleared at one place, the line after `_canSend` and the checks, and a named text turns `_canSend` off, so no key could ever reach it. B1b's rule (a foot line is a fact about the values the last send checked) holds here too, and the helper is called INSIDE each edit's `setState`: the days box, both date picks, a milestone's pick, «وزّع تلقائيًا» and the message. The one line that stays is a 429's wait while `metered`. Pin both ways: «stays during the wait» and «goes with the first edit once `kMeterWait` is over» (`tester.pump(kMeterWait + 1s)` fires the timer in fake time), or a helper that never clears passes the first and a helper that always clears passes the second.
9. **The stuck line («تعذر حفظ هذا التعديل») is a function of the BODY (dates, milestones, message), so a text the body does not hold (a named days text) cannot un-stick it.** Gate it by the named state (`!_lengthNamed && isStuck(...)`) and pin that it comes back when the same period is typed again: the gate is the text, not a permanent clear. To make the line in a test, make the real thing: a 409 `schedule_moved` closes the sheet and remembers the send; open the sheet again over the SAME cubit (`_open(again: first)`) and type the same message and length. Seeding the memory by hand would test a state production does not make that way.
10. **The same refused send says a different sentence to each side.** Length 1 over the offer's two milestones says «المدة أقصر من عدد مراحل العرض» to the customer and «تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد» to the contractor, whose sheet refits its milestones first. Write the sentence per side from a first run, and assert the footer's own text (`priceSheetError`), not only a count of the sentence, so a red row shows what the sheet said.
11. **A mutant that holds a box for good (`readOnly: true`) kills 190 rows through the controls that type into it, and that is not an aim.** The aimed killers of the hold are the two held rows by name (`readOnly` true while the send is held on the wire, the text stayed after `enterText`, `enabled ?? true`); `enabled: !_sending` dies on `readOnly` being false. Hold the door with a Completer in the store's `moveSchedule`, and complete it at the end so the sheet closes and no future outlives the test.
12. **When a parameter you need is being added by a lane whose push is not yet on your base, add it byte for byte as that lane has it** (`OfferMessageField(readOnly:)`, 5ab3e0511): the rebase then meets identical hunks, and `git merge-tree --write-tree <their sha> HEAD` says so before anybody pushes.

## 2026-12-06 — a reader that drops marks is deleted when its last caller goes, and its absence is pinned by a scan shown to find a planted copy (offrw MONEY QUOTE-AMOUNT-OF-DELETE)

`quoteAmountOf` (quote_form.dart) read «4,5» as 45 and «5.5» as 55 by keeping only the digits. B1b and B3 moved its last callers to readers that name what they cannot
read, and it was then deleted with its two test lines.

1. **Delete it, do not leave it callable.** A reader nobody calls today is the first thing the next box reaches for, because it is short and already imported. Its
   absence is pinned by `test/no_mark_dropping_amount_reader_test.dart`, which walks `lib` for a call or a definition of the name.
2. **Show the pin finds a planted copy before trusting its green.** Planting `num quoteAmountOf(String text) => 0;` failed it by file and line, and the control passed:
   a walk that read no files would pass just as green. The pin also asserts it read more than 300 files.
3. **The site keeps its own twins** (`quoteAmountOf` in `webapp/src/components/offers/priceTalkRules.ts` and `webapp/src/components/quote/quoteSheetModel.ts`). The site is paused; the entry in CATCH-UP.md
   says so, so phase 2 deletes them with their callers rather than finding them again.

## 2026-12-06 — a money door that rounds refuses only what rounds to zero, one refusal code can name a different field on two routes, a CREATE OR REPLACE mutant loses its GRANT, and a mutation script that applies nothing is green (offrw MONEY B5: LINE-AMOUNTS-PIN)

API rows on the offer round (`application_round`) and the one re-split (`quote_amounts_resplit`): a part that rounds to no halala is 422 `line_amount` with nothing written; 0.01, 0.07 and 19.99 are stored exactly.

1. **«Below one halala» is not where the door refuses: it ROUNDS, then refuses what rounds to zero.** `application_round` (0521:1124) and `quote_amounts_resplit`
   (0521:1887) test `round(amount, 2) <= 0`, so a part under 0.005 is `line_amount` and a part from 0.005 to 0.0099 rounds UP to 0.01 and is stored (200). A brief or a
   test that says «0.0099 is refused» is wrong and, written as a row, goes red against the real door for the right reason. The pin is two rows: 0.004, 0.0049 and 1e-7
   are 422; 0.0099 and 0.005 are stored as `0.01`. A mutant that swaps `round` for `trunc` kills the second row on both doors (shown, 6 Dec). If the owner ever wants
   0.0099 refused, that is a migration (check the RAW amount against 0.01), not a test.

2. **The same refusal code names a different field on two routes.** `line_amount` on the rounds route is `{ field: 'lineAmounts' }` (request-routes.ts, its own switch), on
   the re-split it is `{ field: 'priceLines' }` (`quoteRefusal`'s shared case, which hands every `line_amount` the field D13's price lines use). A brief that says
   «field lineAmounts» for both is a mis-read of two files; the rows pin each as it is. The app keys its sentence on the code only (`api_messages.dart`, `line_amount`),
   so nothing a person sees depends on the field today. Changing the re-split's field is a route change and the rows then say so by failing.

3. **A mutant made with `CREATE OR REPLACE FUNCTION` loses its GRANT here, so carry the migration's own `REVOKE ALL` / `GRANT EXECUTE` lines in the same file.** An event
   trigger (`mokawlon_functions_not_public`) resets a function's ACL on every DDL; the first identity re-apply of `application_round` (unmodified text, no grant lines)
   left `proacl` without `mokawlon_app`, and every row would have died `permission denied`, a kill that names the grant and not the check. Extract the door from the
   migration THROUGH its two grant lines, apply it, and print `md5(prosrc)` and `proacl` from `pg_proc` in the log: the mutant's md5 must differ from the original's,
   the restore's must equal it, and the ACL must be the same before and after.

4. **A mutation script that applies nothing is green, and it looks exactly like a mutant nobody can kill.** Under zsh `set -- $m` with `m="round M1-removed"` does not split,
   so `apply.sh` was handed one file name that did not exist, printed an error to stderr, and the loop went on to run the rows against the untouched database: seven of
   seven green, four times. What showed it was the apply's own error line and the unchanged md5 in the identity check; the fix is that the script exits non-zero when the
   apply fails and prints the live md5 each time (`one-mutant.sh` does). Pass the two words as two arguments.

5. **Read a numeric(12,2) back as text and the expected text from a literal.** `amount::text` is `0.07`, `19.99`, `100.00`; read through `::float` or a JS number the same
   column would show `0.07` for a stored `0.0700000001` if the column were ever widened. The rows write each expected text out by hand (`'0.07'`), never `a.toFixed(2)`,
   so a mistake in the loop's own expectation cannot agree with the mistake it checks.

## 2026-12-06 — a sum of money belongs in the model in whole halalas because only a COMPARISON shows the double, a source pin that reads nothing is green, and a pin on a fragment misses a tear-off (offrw MONEY B4: every stored offer amount drawn as stored)

51 call lines in 14 offer files draw a stored amount through `priceLabelOf` («1,000.50 ريال»; a whole amount exactly as before); `stagedTotal`, `breakdownTotal` and the price-talk sheet's parts sum add in whole halalas (`sumOfAmounts`); the offer card reads `quoteNow()`.

1. **A sum computed on doubles and then drawn through a halalas label is an EQUIVALENT mutant for display.** `priceLabelOf` rounds to whole halalas before it
   decides, so 1000.20 + 2000.40 = 3000.6000000000004 still draws «3,000.60 ريال». The double only shows where the sum is COMPARED (`acceptNeedsResplit`:
   `stagedTotal != price`), so the sum belongs in the model getter (`sumOfAmounts`, whole halalas, one division) and the rows that kill the double are
   equality rows, not drawing rows. A mutant round that only looks at the screen will call the double harmless and be right about the screen and wrong about the sheet.
2. **A source pin that cannot read anything is green.** A scan over an empty file list, or over files that came back empty, passes every «never draws X» test.
   The pin asserts it read every listed file, that each is longer than a stub and holds the replacement call (`priceLabelOf(`), and its allowlist is stale-checked
   (each entry names a fragment that matches exactly one line, and fails when it matches none), and a self-test shows it fires on planted lines. Allowlist by
   FRAGMENT of the line, never by line number: numbers decay on the next edit (`cross-file-line-numbers-decay`).
3. **Classify a call by what its number IS, not by what it is next to.** `formatRiyals(x)` on a stored offer amount rounds away its halalas, so it moves;
   on a value TYPED in a whole-riyal (K1) box it is whole by construction and moving it changes nothing a person can see, so it stays with its reason
   in the pin; on a computed value (the platform's commission), whether a «1,000.50» is wanted is the owner's call, not the sweep's.
   Four classes: (a) stored, move; (b) sum or difference of stored, add in halalas then move; (c) typed in K1, leave; (d) not an offer (plan pages, share text, budget chip), not this lane's.
4. **A site test that reads a Dart file pins the call, not the words.** Eleven site pins were of the form `toContain("'… ${formatRiyals(x)}'")`, so swapping the
   function for `priceLabelOf` breaks them although the Arabic did not move. Before attributing a red site pin to a batch, check the string against the base
   (`git show <base>:<file>`): six pins in `priceTalkWords.test.ts` were already absent from the Dart at the base, left by earlier app batches while the site is paused.
5. **A heavy step is gated by a script that WAITS, not by a `ps` line you print and then ignore.** A command that prints the running push and goes on is not a gate
   (the first mutation arms ran beside another lane's push, under a load of 7 to 8; harmless here, but not the rule). `gated.sh` (b4/) polls `^(git push|bash .*pre-push)` and the
   1-minute load, and only then runs its argument.
6. **Never leave a line that RUNS a script in the same call that writes it.** A trailing `./arms1.sh &` after the heredoc started a second mutation run on the same
   tree; killing it by `pkill -f` on the path did not match (`/bin/bash ./arms1.sh` is how a relative start shows in `ps`), the runner was killed mid-arm and left two mutated
   files behind. Kill by pid, restore by path (`git checkout -- <file>`), confirm `git status --short` is empty, and only then go on. Two mutation runs on one tree lie to each other.
7. **A killed mutant is only a kill by name.** Print the killers: an arm that is killed by the pin alone proves the pin, not the rows; the rows are proved by the arms
   the widget and page rows kill without the pin (the log lists both).

8. **A pin that matches a FRAGMENT of an allowed line cannot see a second, stored amount added to that line, nor a tear-off** (`.map(formatRiyals)`). The B4 review planted both (M1, M5): the pin stayed green and rows on screen killed them. A source pin is a tripwire for the obvious case; the rows that read the screen are the guard. Queued (OPEN-ITEMS, Batch A): the three «within one riyal» checks still subtract on doubles (display only), and one card row (lines 1000.20 + 2000.40 under 2,999.60) that kills `breakdownTotal` put back on doubles.

## 2026-12-06 — a flag every caller passes the same way is dead the day the last caller flips, a fold is proven by the old body beside the new one, an allowlist is the tripwire for a removed parameter, and a `truncate()` of a value that is already an `int` is an equivalent mutant (goods, E12: one number gate for every form)

Goods' `listingAnswerProblem` now calls the shared `specAnswerProblem` for the number gate, the shared sentences and the whole-number fraction gate, and keeps its own two «أخرى» rules (E12b); `SpecFieldInput` lost its `sendsFraction` parameter and the box that dropped a comma, a space and a second point (E12a). E10, B20, IN-4 and PROP-NUM-A hold the box, the gate and the pins that count text; these are the traps they do not hold.

1. **A flag whose every caller passes the same value is dead the day the last caller flips, and the push that flips the last caller owns taking it out.** `sendsFraction` was `true` in the goods, project and property forms from E10 on, so the `false` mode (a formatter list with a space filter, two arms of `onChanged`, two helpers, a build arm, eleven lines of doc) was code nobody could reach, and two test groups (S4, 48 rows, and W8, 2) held a box nobody builds. Before a lane flips the last caller: `grep -rn 'sendsFraction' lib`, read every hit, and if they all agree say so in the push line and take the mode out in the same push, or log it.

2. **A fold that must change no answer is proven by the OLD body copied verbatim into a probe beside the new function, not by a green suite.** Both versions were already green, so the suite could not tell them apart. The probe (scratch, not committed) compares the body copied from the base with the real function over every goods question x a value table x `unwrittenOther` (61,536 cells: 0 differences) and prints the MECHANISM before the verdict (2,706 cells fired the number gate, 994 the blank guard, 568 the folded arm, 310 the tail, 486 the fraction sentence), so a zero cannot come from a table that never reached the branches. Run it at the base first and then at the fold. The base run's 0 is by construction (there the copy IS the function), so it proves the table, not the aim; the control that shows the probe reads the real function is the synthetic rows of item 3, which go from 0 differences at the base to 110 at the fold (180 in the review's wider table). What is committed is the 68-row characterization written and green at the base BEFORE the fold (`listing_answer_problem_test.dart`).

3. **The fold's one premise is a fact about the catalogue, and it gets its own row.** A number question keyed `condition` makes the folded arm differ (the probe's synthetic questions: 110 differences; the folded arm says the plain choice's «أدخل رقمًا صحيحًا» where the old function said the box's own sentence). No folded key is a number question today, so the fold changes nothing; R9 of the new file scans every question (more than 100) and asserts `specNumberKind(f) == null` for both folded keys, so the day one becomes a number question a row says why instead of the mirror silently changing a sentence.

4. **A shared function does not grow a parameter for one caller's two keys.** The two folded keys stay a branch in goods' own function (`validateSpecField(..., allowOther: false)`), and the shared body stays as pathwalk wrote it: the code of `spec_answer_problem.dart` with its comments stripped has the same sha256 at the base and at the head, and the diff holds no line that is not a comment. N5 (the tail's `!other ||` dropped) is equivalent on today's catalogue, so it is re-aimed at a synthetic row (key `condition`, options `['x', 'أخرى']`, a bare «أخرى» picked in this form): the mutant says «الحالة: اكتب ما تقصده في «أخرى»», the function says null, and that one row is the only test that dies (E10 item 6: a mutant that is equivalent as worded is re-aimed, never counted).

5. **To remove a parameter every caller passes: the tests first, green at the base, then the lib.** The tests commit rewrote the two box tests to hold only the keeping box and built it with `sendsFraction: true` (the parameter still existed), so every row was green at the base; the lib commit then deleted the parameter, its argument in three pages and the helper's. No commit is red (R57), and the middle one proves the rows were true of the box the pages build. The rows that were true only of the dropped box MOVE to the keeping box instead of going with it (W2 «1,500» is kept and read as 1500, a second point is kept and named, S3 gains «1.234,5», the one row S4 held alone): a row that disappears with its box is a behaviour nobody checked moved.

6. **A default arm hides in a helper that «omits the argument», and the tripwire for a removed parameter is an ALLOWLIST.** Seven calls in the box tests ran the dropping mode without saying so; they were found by listing the calls that carry no flag, not by grepping the flag. The tripwire in `spec_whole_number_forms_test.dart` pins the constructor's whole parameter set (key, field, value, onChanged, enabled, allowOther, optional, alreadyMarked), read from the source with comments stripped, plus ONE `FormNumberFormatter(` with `keepsMarks: true`: M9 (the parameter comes back, unused) and M9b (an unused `refusesMarks`) both die of that one test, where a denylist of the one name would kill only M9. The test file itself names the old word, so the «no `sendsFraction` in lib» arm reads `lib` and not `test`.

7. **A `truncate()` of a value that is already an `int` is an equivalent mutant; aim at the arm that has a reader.** M10 as the plan wrote it (the `truncate()` on the integer arm of `_keptAnswer`) printed 0 lines differ with 542 green, and reading agrees: `readFormNumber` reads a clean whole text as an `int` (`num.tryParse` of digits with no point left; a text with a point is `fraction`, not a null problem), so `.truncate()` returns its argument. That `truncate()` stays, unreachable as a change to any answer; the mutant that has a reader is the fraction arm (`value?.truncate()`: «4.000» becomes 4 and «4500.5» becomes 4500, 39 red in five files).

8. **A count of killers is a count over the files run: say which set.** In the builder's 20-file round M5 (a text question through `_keptAnswer`) and M8 (the number formatter on every kind: «نص حر» typed into a text question is refused and the box ends « » with no answer) each had ONE killer; over the review's 58 gate files each has 4, in 4 files: `spec_whole_number_test.dart` «A TEXT QUESTION IS UNTOUCHED», `goods_part_number_test.dart` «A HELD NUMBER may be changed…», `goods_b5_fix_form_test.dart` F3 and `listing_form_modes_test.dart` «SIX PERIOD CHIPS». So the text question does not ride on one test, and «one killer» written from a narrow round would have asked for a row nobody needs.

9. **A wait loop that names its own process matches itself (held in memory since 3 Oct, `a-pattern-copied-is-not-a-pattern-described.md`; it bit again).** `until ! pgrep -f run_mutants` run inside a shell whose command line names the runner hung twice, and made the runner itself report «another runner is running». Save the pid of what you start and wait on `kill -0 <pid>`; the runner's own check filters to python processes only.

## 2026-12-06 — a box that counted in letters and a cut that counted in UTF-16 are two different faults, a private stop swapped for the shared one is not a rename, and a counter makes a card taller than a test's face (pathwalk pwR5-CPM: the six moderator queues' notes)

1. **A note has THREE places that count, and each can use a different unit.** The box (a text field's `maxLength`: what a reader sees as one letter), the client's cut
   (`cutText`: UTF-16 units, an emoji is two) and the route (Ajv `maxLength`: code points). Fixing the box alone left the cut behind it: 300 emoji typed in a box that now accepted them
   went out as 150 (goods IN-2 found it, this batch did the other six). Grep every `cutText(` that sits behind a box before calling a box fixed, and give each client one body test:
   five spaces, the cap in emoji, one more, expect exactly the cap in the body (the six were red at 150, 500, 150, 150, 250, 250).
2. **A private stop swapped for the shared one is a behaviour change, not a rename.** A5's `_ReasonLimit` cut the END of the whole new text (a paste at the caret ate the text after it)
   and refused any text typed over a full box; the shared `CodePointLimit` judges the edit by the old selection, so it keeps the text on both sides of a paste and gives back the room of a
   replaced selection. `tester.enterText` sends the whole new text with the caret at its end, and the stop reads it against the old selection: an append when the new text extends the old one, a whole
   replacement when the two share nothing (A5's case), never a paste at the caret: the old test that called it «a paste over a full box is refused»
   pinned the private class's quirk. Make the paste a keyboard edit at the caret (`updateEditingValue` with the old selection set) when the case is a paste, and say which case changed.
3. **A literal that differs from its client's constant may be a decision, not a slip.** The verification refusal box said `maxLength: 300` where its route and its cut take 500
   (`VerificationQueueApi.noteMax`); the site's `VERIFICATION_NOTE_MAX` comment says «the app's field stops at 300, and so does this one (the parity sweep of 9 Nov)». Before replacing a
   literal by a constant, grep the sentence on the other stack. This batch followed the lead's «a literal becomes the client's constant» (the box is 500 now) and wrote the site's half
   (constant 300 to 500, two site pins that read the removed Dart line) in the CATCH-UP draft.
4. **A counter in a card that had none moves everything under it, and a test that reaches for the second card by index can lose it.** The complaint note box hid its counter
   (`counterText: ''`); with a counter, each card is one row taller and `find.byType(TextField, skipOffstage: false).at(1)` threw `No element` (the second card fell out of the list's
   cache), and the list's end «إعادة المحاولة» was not built. Seven tests that are about drafts and a retry, not layout (three in `complaint_queue_api_test.dart`, four in `complaint_queue_reads_again_test.dart`, which a
   per-file run of the six queue tests did not include: only the full `flutter test` found them), ask for a taller face (`pump(..., size:)`); the layout is the
   render's to judge, not those tests'. Run the whole suite, not the files you edited, before saying a box change is green.

## 2026-12-06 — a door that pops must ask which page it is leaving, `ModalRoute.of` asked from a page's State rebuilds the page, and the mark, not the stack, says who opened a page (offrw B-NAV: «فتح المشروع» goes back to the project page underneath)

The block refusal's «فتح المشروع» on an offer card goes back to the project page that itself opened the offers page (the project page marks the two pages it opens, `OpenedFromProjectPage`; the accepted-offer page passes its mark on); opened any other way (a chat's offer row, a notice, another project's pages), it pushes the project page as before. A per-project route registry (`project_page_routes.dart`, held by a small `ProjectRouteHolder` around the Scaffold) answers which route that is. App only.

1. **A door that pops must ask WHICH page it is leaving, not only where it goes.** «فتح المشروع» went back to the project page from EVERY menu that can draw
   the refusal, because the lookup only asked "is there a project page underneath?". From the hire's chat (opened by «قبول» over the offers page) it closed
   the chat with the message the customer had typed and not sent, and Back from the project no longer returned to it (review F1, probe P1 on the real
   `ChatRoomPage`: `chat=0 offers=0 draft=0`). Round 1 took the pop only from an OFFER card's menu (`kind == ReportedContentKind.offer`); round 2 narrowed it
   to a page the project page itself opened (lesson 7). Ask the same two questions of any `popUntil` door: what is between here and the target (a draft, a
   sheet with a pending Future, a flow with a result), and is the target the page that does what the sentence on the button promises (F2: a board-row copy
   of the customer's own project draws no «إلغاء المشروع», the button the dialog names). Test it on the REAL host that sits in between (the chat), not on a
   bare menu, and on a target that is the wrong copy (the board row).
2. **`ModalRoute.of(context)` subscribes the context to the route's scope, which changes on every cover and uncover; asked from a page's own State it
   rebuilds the whole page.** First build: the registry took the route in the page State's `didChangeDependencies`, so every page, dialog, sheet or popup
   menu opening over the project page and closing again rebuilt it (probe P4: 511 element rebuilds on a push against 271 at the base, the page itself
   `page=1` each step). Fix: a tiny holder widget around the Scaffold asks from its own context and returns the SAME `child`, which the framework does
   not rebuild (272 on the push, `page=0` on all six steps; one element more than the base). Record the route ONCE: the scope changes on every cover, and a
   second take is a leak (mutant M13).
3. **A site test reads a State class's declaration word for word, so a new mixin is a site change.** `webapp/src/lib/__tests__/projectPagesReadAgain.test.ts:48`
   matches `class _FullAskedServcePogeState extends State<\w+> with ReadsAgainWhenShown<\w+>(?:, OwnHold<\w+>)? \{` on ONE line. Hold the thing as a widget in
   the tree (`ProjectRouteHolder`), not as a mixin on the State. Before touching a class line of any page a site twin is pinned to, grep
   `webapp/src/lib/__tests__` for the class name.
4. **A lookup that filters by `Route.isActive` hides a registry that is never cleared.** A disposed route is no longer active, so a behaviour test ("press, a page
   is pushed") stays green when the entry is never removed. Assert the registry's own state after the pop (`ProjectPageRoutes.count`, and `projectsHeld`
   for an emptied id, mutant M17), and test the mid-pop frame too: the page is still built, its entry still held, and `isActive` is already false, so the
   lookup must not answer it (mutant M6). A registry row that removes the LOWER of two copies (`removeRoute`) pins "removes exactly its own entry" (M18);
   no production path removes a non-top route today, so that row guards the contract, not a screen.
5. **`Navigator.popUntil` to a route that is not in this navigator pops EVERYTHING it can.** The predicate is never satisfied, so it walks to the bottom. Check
   `identical(route.navigator, Navigator.of(context))` and `route is PageRoute` before the pop, and give the other-navigator test a route ABOVE the project
   page in its own navigator: a lone route is that navigator's current route, which the "not on top" check already refuses, so the navigator check alone would
   never be tested (the first build of the test let mutant M7 survive for this reason).
6. **A probe can carry a singleton's queue between tests.** At the base the reviewer's probe printed `asked=[] dialog=false` for its third host
   (`AcceptedOfferPage`), where the first two asked the server once each: `BlockedUsers` runs each send behind `_sending`, and the second test chained on a
   turn Future created in the FIRST test's fake-async zone, whose callback never runs, so the server is never asked and no dialog is drawn. `clearInMemory()`
   and `await load(owner:)` in EVERY `setUp` reset `_sending` (with `ModerationMenu.forgetBlocksOut()` and `ProjectPageRoutes.clearForTesting()`).
7. **A registry that answers «a page of this id is somewhere below» does not answer «it is DIRECTLY below», and the mark, not the stack, says who opened the page.**
   Round 1 let an offer card's menu go back to the newest project page of the id anywhere under it, because an offers page "always" sat on the project page. It does
   not: a chat's «عرض المقاول» row and an old offer notice open the same offers page over a chat, over the notices, or over another project's pages (the same
   contractor hired on two projects: the refusal names the first hire, by `hired_at, id`, 0525), and `popUntil` closed everything between, the chat with the
   message the customer had typed (re-check R2a, R2b, R2c; a regression against the base, where it always pushed). The fix is not a better lookup but a fact the
   opener writes: the project page wraps the two pages it opens in a small `InheritedWidget` naming its project (`OpenedFromProjectPage`), the accepted-offer page
   passes the mark it holds to the offers it opens, and the door goes back only when the mark read from ITS OWN context names the refused project. Whoever opens a
   page any other way writes no mark, and the door pushes, which is what it did before. Read the mark from the menu's context, not a dialog's: a dialog route is not
   under the page's widgets and inherits nothing of the page's (it does inherit what is above the navigator; mutant N4 reads it from the navigator's context). Read
   it with `getInheritedWidgetOfExactType` (no dependency, no rebuild) and `updateShouldNotify` false: a mark never changes.
8. **A test that pushes a page the way a button would must push the mark the button writes.** `block_refusal_hosts_test.dart` pushed the offers page bare, which
   now means «a chat or a notice opened it»: six rows went red under the re-check's sketch, and others would have stayed green for the wrong reason (a row about
   the registry passing because the mark was missing, not because the registry was empty). Use one helper (`pushOffers`) that wraps the page as the project page's
   own `_openAllOffers` does, and leave a bare push only where the row is about a page a notice or a chat opened. A row that is green under both is not pinning the
   thing its name says.
9. **A holder that returns its `child` is pinned by identity, not by a rebuild count.** Counting rebuilds of the page above a holder cannot see the holder
   re-creating what is below it (`KeyedSubtree(key: UniqueKey(), child: widget.child)`: the page's Scaffold and everything under it is rebuilt from scratch on
   every cover, at least one quotes read per step, the page's own count stays 0). Hold `identical(tester.element(scaffold), before)` after every cover and
   uncover (a page, a dialog, a sheet).

## 2026-12-06 — a «same» that compares the RESULT misses the flag the press carried, a flag that is the row's HISTORY is not the decision's, and a replaced definer is held by a diff of its bodies (pathwalk R5, batch Q3a-N1, with fix round 1)

1. **A press that carries a flag the row records (a report's `takedown` and its `took_down`) is not «the same» unless the row shows the flag.** 0535's `same` for a report compared the status and the decider only, so the caller's own earlier resolve WITHOUT a takedown made a later press WITH one answer `same`: 200 `tookDown: false`, nothing written, the listing live. The fix passes the flag as the helper's existing `p_action` (`'takedown'`, or NULL) and adds one leg to the generic test (0536; its key is item 6, not the bare flag); a press that asks no flag keeps its old answer, and so does every other kind. Look for the same shape wherever a door has an optional side effect (a flag, a second write) that the stored decision records: the comparison must include it.
2. **The row records what happened, not what was asked.** `took_down = took_down OR hidden > 0`: a takedown press on content already hidden (by someone else, by another report, or by this report's own earlier decision before a reopen) hid nothing in THAT decision, so its lost-answer replay answers `changed`, not `same`. That edge is accepted (the lead, 6 Dec, and widened in fix round 1: nothing is written either way, the content is down, only the sentence is less exact) and is WRITTEN in the migration header and pinned by tests (`E`, `Q4`), so the next reader finds a decision and not a drift. The helper does not read the target table to close it.
3. **A NULL parameter in an `OR` leg must say what NULL means.** `p_action <> 'takedown'` is NULL for a press that asks nothing, so the whole `same` test stops being true and a replay with no takedown turns `changed`; `p_action IS DISTINCT FROM 'takedown'` is true. Mutant M6 (`<>`) is killed by every row that asks NO takedown (R3, R1's no-takedown control, E's no-takedown control) and by the body diff, not by the takedown cases (the log shows four failures: R1, R3, E and the diff). The same line keeps `p_kind <> 'report'` so the leg never reaches another kind (mutant M4, killed by the five kind rows of `K`).
4. **«Byte for byte» about a replaced definer is a test, not a promise.** The 0536 body is 0535's, copied; the db test cuts both bodies, drops comment lines and runs a line diff (longest common subsequence), and asserts the removed and added lines are exactly the declared flag, the report's SELECT (key included: it is what pins `took_down AND took_down_at = resolved_at`) and the one `same` test. A fourth changed line, a dropped `FOR UPDATE` (mutant M8: killed by this diff and by 0535's own lock row for the report) or a restated grant that differs fails by name. The REVOKE and GRANT are restated and compared word for word with 0535's, because a replaced definer loses its grants (M5 left the app role without EXECUTE and killed 19 of 20 rows, all for that one cause).
5. **Mutating a migration on a live container: replay the file, do not rebuild.** `psql -f` of the mutated 0536 on the owner login applies the `CREATE OR REPLACE`, the `COMMENT`, the `REVOKE` and the `GRANT` in a second (the event trigger strips the grants exactly as in a deploy); print `pg_get_functiondef` lines for the effect, restore the file with `git checkout --`, replay it again, and only then run the control arm. A rebuild per arm is a minute each; the replay is the same SQL the migration runs.
6. **A column that records «this ever happened» is not the decision being replayed.** The first cut read `reports.took_down` as «this decision took the content down». It is the report's HISTORY: `report_restore` (0533) un-hides the content and dismisses the report but never clears `took_down` or `took_down_at` (the CHECK at 0120 ties them together, and a second restore needs `took_down`). So after takedown -> restore, or takedown -> restore -> reopen -> resolve without a takedown, a stale takedown press answered `same`: 200 `tookDown: true`, nothing written, the listing LIVE, the very symptom the batch removed. The Opus review found it by RAN probes at the route, not a test of mine: my rows covered resolve-without and resolve-with, never a restore. The key is whether THIS decision hid the content, `took_down AND took_down_at = resolved_at`, the pair the door writes from one `now()`, which a restore, a reopen or a later resolve breaks by writing `resolved_at` alone (0384, 0447 and 0532 already say «only the hiding this report did» this way; a NULL in either column reads as not taken). When a test plan lists the states of a flag, grep every WRITER of its columns (here `report_resolve` sets it and `report_restore` leaves it), not only the door under repair. Mutants (fix round 1): `took_down` alone (M9) is killed by Q1, Q2, Q4, the body diff and the route's restore case; `<>` for `=` (M10) by R2, R5, Q1-Q4, E, the body diff, the replay route case and the route's restore case; and `took_down_at = resolved_at` without `took_down` (M11) is EQUIVALENT by the CHECK (`took_down` is false exactly when `took_down_at` is NULL, and a NULL pair reads as not taken), so only the body diff's text pin sees it: do not plant it as a behavioural kill.

## 2026-12-06 — Isolating a name inside a builder keeps the pinned CALL SITES green, not the pinned LITERALS; and a binding that feeds a builder which now isolates by itself draws two pairs (offrw A1, R4 + NAME-SWEEP)

1. **Count the site's red pins by what each pin BUILDS, never by searching for the lines you removed.** The first scan for the removed Dart lines in `webapp/src` found two pins. Reading the site tests found twelve: `chatRoomMilestones.test.ts` builds each expected Dart literal from the site's own function (`asDart(closeWaitsLine(..., "X"))`, `X` -> `$otherName`), so it pins the text of the interpolation itself. «Inside the builder, so the pinned call site stays» is true of a call-site pin (`confirmCloseAsk(... approved.contractorName)`) and false of a literal pin: the literal is where the isolate goes. Read each test that opens a changed Dart file and ask what string it assembles.
2. **A name that is isolated at its binding must not reach a builder that isolates.** The completion card bound `name` once and used it in seven literals AND in `closeWaitsLine(closing!, otherName: name)`; once `closeWaitsLine` isolates, passing the isolated `name` draws two nested pairs (U+2068 U+2068 name U+2069 U+2069). The card now hands the builder the raw `approved.contractorName`, and every row counts exactly one U+2068 and one U+2069 per name, so a second pair is a red row. (A site test pins that call-site line: it moves with it.)
3. **The sweep's blast radius is the screens that draw the sheet, not the sheet's own test.** Six test files drew a changed sentence: the three the survey named, `chat_milestone_cards_test.dart` (a whole file of sentences spelled with `$_name`), `project_milestones_page_test.dart` (the sheets opened from the page) and `project_offers_page_test.dart` (the hire card on the project page). The full suite found the last three; a grep for the builders' names would not have (the page opens `showMilestoneSheet`, which is a builder in another file).
4. **A summary cut in the wrong unit only under-uses the door.** `cutText` (UTF-16 units) against a door that counts code points never exceeds the door, so nothing refuses and nothing is reported; an emoji-heavy label is simply cut to half. Test the count at 150 and at 250 emoji, on the door's own limit read from the route file, so the unit is what the row proves.
5. **`dart format` is not this repo's style: run it on a NEW file only, never on a tree you have edited.** `mobile-app/lib` and most of `test` are hand-wrapped to long lines; `dart format` (default width) rewrote four lib files whole (about 1,900 changed lines for 42 intended ones) and one existing test's old rows. The recovery that kept the work: save the formatted copies, `git checkout --` the originals, re-apply the edits by script, then compare token for token (whitespace and commas stripped) against the saved copy. For the analyzer's `curly_braces_in_flow_control_structures`, fix the one line by hand.
6. **To stop a harness, kill the process that RUNS it, not the first `pgrep -f` hit.** `pgrep -f 'node mutants.mjs' | head -1` returned the `zsh -c ...` wrapper whose command line contains the same words; killing it left the node harness running, a second harness was started beside it, and both wrote one log and mutated the same files at once (arms 3 went red for a reason that had nothing to do with the code). Save the pid at launch (`echo $$ > pidfile; exec node mutants.mjs`) and signal that. To pause for a peer's push, `kill -STOP` the harness and its flutter descendants (collect them with a recursive `pgrep -P`; in zsh keep them in an array, a newline-separated string is one illegal pid) and `kill -CONT` afterwards: no arm went red from the pause.

## 2026-12-06 — a fixture with an emoji at a cap pins the unit it was written in, a loop of sends needs one form per case, a page-wide «no counter» finder is red for the wrong box, a length-keeping formatter has no observable place in a list, and the property form's step 5 overflows only in the test font (pathwalk, pwR5-CPP: the property form, the queue's search word and the report sheet count code points)

The property form's six text boxes, its two minimums, the property queue's search word and a user's report (the box and the three cuts in `ReportsApi`) moved from a text field's own `maxLength` and UTF-16 `cutText` to `CodePointLimit`, `CodePointCounter`, `codePointCount` and `cutTextToCodePoints`, the server's unit (goods' IN-1 and IN-2 are the model).

1. **A fixture with an EMOJI next to a cap pins the unit it was written in.** `'${'ب' * 499}😀'` is 501 UTF-16 units and 500 code points, so «cut to 500 between characters» was true of the old cut and false of the new one: `moderation_api_test.dart` and `report_block_by_content_test.dart` went red the moment `ReportsApi` changed unit, and the new code was right. To say «the character across the cut is left out whole» in BOTH units, put a letter with its fatha there (`'${'ب' * 499}بَ'`: two units and two code points). Before the first run of a unit change, grep the tests for an emoji beside the cap.

2. **A loop of sends cannot share one form: a send that passes closes it.** The first version looped the title cases through one form; after the first case that passed (5 emoji) the form had popped, the next `show` found no `ListView` and threw `Bad state: No element`, and every case after it was red for a reason that was not the rule. One case, one `testWidgets`, generated from the table. The cases the old count already got right (4 plain letters refused, 5 letters taken) are the controls; only the ones with an emoji carry the red (24 of 41 red at the base).

3. **A page-wide finder for «Flutter's own N/max counter is gone» is red at the base for the wrong box.** The step holds two multi-line boxes with a counter each, so «no counter under the single-line title» matched the description's and the rights notes' (`37/2000`, `13/500`) and failed for every box. Scope the finder to the box (`find.descendant(of: boxKey, ...)`); then the single-line boxes' «no counter» is a pin that passes at the base, as it should, and the counted boxes carry the red.

4. **A length-keeping formatter has no observable place in a list.** `[LatinDigitsFormatter(), CodePointLimit(40)]` and the reverse give the same text for every input (every digit folded is one code point in and one out), so no test can pin the ORDER; the test pins that the fold is still there (a box that loses it is killed), and the order stays a convention written in the comment. Say so in the report instead of claiming the order is held.

5. **The property form's step 5 overflows in the 411-wide face under the test font** (`profile_section.dart:140`, the `Row` inside `ProfileActionButton`: the step's SEND BUTTON, label «إعادة الإرسال للمراجعة», `property_form_page.dart:1184`: 97 px over), which a phone's real font does not: the reviewer rendered step 5 with the real font (Noto Naskh Arabic UI) at 411 x1.0 and x1.3 and at 360 2x, and none of the four faces overflows, so it is the test font only. Every test of that form draws it on the default 800 x 600 surface for that reason (`property_form_numbers_test.dart` says so); a first version in the Small_Phone's face failed all of its tests on that row. A fit claim for those boxes (the counter's place, the box's height) is made from a render in the phone's face, not from this file; its geometry rows only say «under the text, within 24 logical px».

## 2026-12-06 — a column added to a function's RETURNS TABLE moves every pin on its result type, a RETURN QUERY one column short fails for every caller, a required `T | null` field lets tsc find every sender, and a key sent only when set is pinned absent (offrw Batch C, R1: a push about an offer carries the offer's id)

Migration 0537 restates `push_job` with `application_id` as its last column and comments the column; the worker, `PushMessage` and `fcmMessage` carry `applicationId` (sent only when set); the app's push tap passes it, if `isApiId`, so the tray, banner and launch taps open the offers list at that offer over the notifications page. Server + app; database deploy after the push.

1. **A column added to a function's RETURNS TABLE moves every pin on that function's result type, and the old test of the PREVIOUS
   restatement is one of them.** 0416's test pinned the exact key list and the result type of `push_job`; adding `application_id` made two
   of its six rows red (proved: the HEAD copy of the 0416 test, run against the new database, failed 2 of 6) while 0294 and 0374, which
   read columns by name, stayed green. The pins that move in the same commit are the ones that spell the whole row.
2. **`CREATE FUNCTION ... RETURN QUERY` with one column too few does not return NULL for the missing one: it fails at run time (42804),
   for every caller.** The mutant «select without n.application_id» therefore kills every consumer of `push_job` (15 of 17 rows of the worker's
   db suite, 5 of 8 of the new file), which says «the function is called» and nothing about «the offer is answered». The aimed mutant is
   `NULL::uuid` in that place: it killed exactly the three rows about the offer (two in the new test, one in the worker's db test) and the
   two «installed text is the last migration's body» rows. Run both, and name which one proves which.
3. **A `PushMessage` field that is `T | null` and REQUIRED turns every test literal of the message into a tsc error**, which is the point:
   `tsc --noEmit` lists every sender and fake that builds the message (18 sites here) before a test run does. An optional field would have
   let a sender forget it, and `undefined` would then have read as «absent» in FCM's data without anyone deciding it.
4. **A push key that is sent only when set must be pinned absent, not just present**: the row that holds the project notice and the chat
   message deep-equals FCM's `data` (so a `''` or a `'null'` sent for an absent offer fails), and the mutant that sends `''` killed 6 of 17 rows
   of the db suite, all of them rows about notices with no offer.
5. **The app takes the key only if `isApiId`**, as the notice's own id does (`_markTheNoticeRead`): the test row list has eight junk values
   (blank, a space, a space either end, one hex digit too many, the old short id, words, a path); the mutant that removes the check killed the
   one row that holds them, and no other.

## 2026-12-06 — An equivalent mutant is equivalent for one reader, a pin on a line counts its calls, and a skip rule is a hole with a shape (offrw A2: a stored budget is drawn as stored, and the three «within one riyal» checks compare in halalas)

A budget with halalas is drawn with them on the budget chip, the chat card's price, the project card's price box and sentence, and the verdict «أعلى من الميزانية بـ …» (its excess taken in whole halalas: 1000.50 over 1000 says «0.50 ريال», never «1 ريال»); a whole budget reads byte for byte as before. The offer card's three «within one riyal» checks compare in whole halalas through `amountsWithinOneRiyal`. The price pin counts the rounding labels on each allowed line and flags a tear-off. App only; the owner's rule of 4 Dec 2026: money is never guessed, amounts keep their halalas.

1. **An equivalent mutant is equivalent for ONE reader of the thing mutated; list the readers and probe each before you say «for every drawn text».** B4's
   review asked for one card row (lines 1000.20 + 2000.40 under 2,999.60) so that «`breakdownTotal` back on a plain double fold» would die. That was
   true at the B4 head, where the card compared `(total - price).abs() <= 1` on doubles. Once the comparison itself rounds each side into halalas
   (`amountsWithinOneRiyal`), the double fold gives the same halalas FOR THAT COMPARISON, so the mutant survives every row about the card's red line
   and the amber line (probe, 399,641 random lists of one to four two-decimal amounts: the halala comparison of the double fold and of the halala
   sum disagree in 0; `probe/fz.dart` asked only that question). I wrote «equivalent for every drawn text», and that was false: `breakdownTotal` has other
   readers, and «مسار عرضك» divides each line by it (`quote_journey.dart`, `(l.amount * 100 / total).round()`). Lines 2.97 + 10.23 draw «23%» and «78%» over
   the halala total 13.20 and «22%» and «77%» over the double fold 13.200000000000001. The Opus review's probe row found it; F3c is that row. Two
   rounding layers cover each other only where the outer one is the reader. Mutate each layer with the other intact, name the readers
   (`grep -rn breakdownTotal lib`: the comparison, the amber line's text, the shares, and the bar's width, which draws no text), probe each reader with the inputs that reader is sensitive to
   (a share needs a total whose half-way case flips, not a pair within 1.50), kill the inner layer with a row on its own exactness (`breakdownTotal ==
   3000.60`, F3a) and with one row per reader that is NOT covered by the outer layer (F3c for the shares).
2. **A pin on a line is a pin on a fragment until it counts.** The allowlist matched «a line containing this fragment», so a second `formatRiyals(`
   planted on an allowed line passed (the stored price back on the rounding label beside the typed sum). Each entry now says how many rounding
   labels its line holds, and a line that holds a different number fails. A line that holds three legitimately (the typed milestones against the
   typed price) says `calls: 3`, so «exactly one» was the wrong rule and «exactly the entry's number» is the right one.
3. **A syntactic pin on a call misses the same name without its parenthesis.** `map(formatRiyals)` and `final f = formatAmount;` round all the same.
   The scan reads a second pattern (the name not followed by `(`) and skips whole `import` / `export` statements to their `;`, so a `show formatAmount`
   list on its own line is not a finding. Counting the two patterns together is what lets an allowed line carry a tear-off by saying so.
4. **A figure that rounds belongs to a type, not to a call site.** `formatAmount` (the figure) and `formatRiyals` (the figure and the unit) are
   rounding labels; the budget was the one stored amount still drawn through them after B4 (its chip, its card, its verdict). The cheap way to find
   the next one is the pin: a file that draws a stored amount joins a scan with an allowlist, instead of a survey that is true on the day it is written.
5. **A scanner that skips a statement «to the next `;`» is the 4 Oct lesson again (a check that exempts a line stops looking at it).** The pins skipped an `import` until a line ended with `;`, so `import 'x.dart'; // why` swallowed every line after it up to the next `;`, and a rounding call there went unread. Both scanners now drop a trailing `//` comment before the test (`_endsStatement`), with a row that plants the shape. The re-check found the next shape at once: a `/* … */` comment before or after the `;` still hides the line after it (planted in the real `talk_header.dart`, both pins stayed green; nothing in `lib` has that shape today; a follow-up adds the skip). Generate the shapes, as the 4 Oct entry did, instead of planting one at a time.

## 2026-12-06 — glue an arrow to ONE side only: no-break spaces on both sides join a path into one piece that a narrow box cuts mid-word; an escape typed into a tool call can arrive as the raw character; and a guard that reads comments flags a comment that quotes a path (pathwalk, pwR5-L8: «حسابي ← الإعدادات ← …» never begins a line with an arrow)

1. **U+00A0 on both sides of each arrow (the first build) turned «حسابي ← الإعدادات ← الحسابات» into one piece with no break opportunity, and the engine
   breaks a piece wider than its box at a CHARACTER, wherever the line is full.** In the phone's face that piece was 349 wide at text x2.0, and the block
   confirmation's box is 315 on a 411 dp phone and 264 on a 360 dp one: the path was cut mid-word («الحسابا» / «ت المحظورة»), worse than the break it
   fixed. **Shipped: U+00A0 BEFORE each arrow, a plain space after it** (the lead, before the push). The arrow stays with the label it follows, a line may end
   with it (it points on to the next line) and never begins with one, and the widest piece is a word and an arrow (133 at x2.0), which every box holds. The
   render test refuses a frame whose box is narrower than its widest piece, so the both-sides shape is red there. Before gluing text with no-break spaces,
   measure the widest piece it makes against the narrowest box at the largest text size.
2. **The tools decode `\u00A0` into the raw character here too (the 5 Dec lesson on the Write tool holds for a python heredoc and for an Edit).** A raw NBSP
   in Dart source looks like a plain space to a reader and to a diff. Build the escape in the script (`chr(92) + 'u00A0'`), or fix it after, and check with
   `LC_ALL=C /usr/bin/grep -c -a $'\xc2\xa0' file` that the count is 0. `dart format` leaves an escape as it is.
3. **`blocked_path_sentences_test.dart` reads comments too**: a doc comment that quoted «← الحسابات المحظورة» in `profile_page.dart` was reported as a path
   with a skipped hop. Say «a line would end, or begin, with the arrow» instead of quoting the labels beside an arrow.
4. **A fit claim for a path needs the box AND the piece**: the render test writes `lines.txt` (box, widest piece, lines per frame) and asserts the box holds
   the widest piece in every frame, so no word is cut, before it asks where the lines break.

## 2026-12-06 — A sentence that nothing can open is not a defect; a getter that hands the isolated name keeps a pinned title line byte for byte; the sweep's scanner cannot see a binding (offrw N2, NAME-SWEEP-2)

1. **Before you touch a sentence, walk its door chain; a widget nothing builds is not on anybody's screen.** The review's list named `plan_widgets.dart` :236 and :239 («وافق … على هذه الخطة», «بانتظار موافقة … على الخطة»). The widget that draws them, `PlanAcceptanceBanner`, is built only by `ProjectPlanPage` (project_plan_page.dart:624); that page is opened only by `PlanEntryCard` (plan_entry_card.dart:80); and `PlanEntryCard(` is built nowhere in `mobile-app/lib` since 55877fb5c took it out of `applications_section.dart` («the old payment plan's card is gone»). Only tests build it. Isolating those two lines would have added two rows and a red site pin (`planFlow.test.ts:832-833`) for words nobody reads. `grep -rn "PlanAcceptanceBanner" lib`, then the same for its page and for the card that opens the page, before you write a row. Evidence: `followups/n2/plan-reachability.out`.
2. **Where the title line is pinned by a site test and the name comes from a getter, isolate in the getter.** The invite sheet's title is `'دعوة ${widget.contractorName} للتقديم'`, and `inviteToBid.test.ts:82` pins that exact text; its doc comment already says the site reads it. `contractorName` is a getter on the widget and nothing else says it, so `String get contractorName => isolatedPersonName(contractor.name)` isolates once and leaves the pinned line, and the site test, untouched. The same rule had no such option in `review_widgets.dart`: the customer's box title was an inline `'قيّم ${widget.contractorName}'` inside the very block `ratingBoxHead.test.ts:61` pins, and `rateCustomerBoxTitle`'s body is pinned at :42, so those pins go red whatever you do; there a named builder per sentence is the cleaner choice. Decide by reading the pins, not by taste.
3. **A page that says a name in sixteen places wants TWO getters, the raw one and the isolated one, and the raw one must stay.** `ProjectMilestonesPage._name` is handed to `showMilestoneSheet` and `showMilestoneReasonSheet`, which isolate the name inside themselves; the page's own sentences use the new `_who`. Replacing `_name` everywhere would have passed the page's tests and drawn two nested pairs in both sheets (mutant M6 puts `_who` into one of them; the page test that opens the add sheet dies by name).
4. **A scanner that reads the interpolated identifier cannot see a binding.** `name_sentences.py` lists `applications_section.dart` :2044-2058 as BARE because the identifier is `name`; that `name` is `isolatedPersonName(approved.contractorName)` bound at :1994 (A1). A BARE line is a lead, never a verdict: read the binding. The scan also lists role words (`who`, `other` = «العميل» / «المقاول») and stage names; none of those is a person.
5. **A row that says a name twice must count twice.** The milestones page's two confirm dialogs say the name twice in one sentence. `_holds` counted one pair per name; it takes `times:` now, and a row says how many occurrences it holds (`_Line(..., times: 2)`). A row that counted one pair against a sentence with two would fail for the wrong reason, and a loosened count (`>= 1`) would pass a nested pair.
6. **`find.textContaining` with a lead is how you reach a sentence that holds a name, and a name's marks break an `_inAny(key, 'مقترحة من $name')` written with the bare name.** `_inAny` matches by `contains`; with the marks in the sentence the bare spelling is not a substring. Spell the expectation with the escapes (`const _nameIso = '\u2068…\u2069'`, escapes, never `isolated()`), the way `chat_milestone_cards_test.dart` already did.
7. **To draw the moderator's offer page in a test you need a real `ReportQueueApi` over a `MockClient`, a `UsersCubit` and a `NotificationsCubit` provider; there is no seam under the header.** `_header` is private to the state. The rows in `name_isolation_test.dart` copy the trimmed answer of `moderator_offer_path_test.dart` and only vary the two names; keep the copy that small, or the next change to the answer's shape has two files to follow.

## 2026-12-06 — a text box scrolls, it never overflows: size a number box's digits from its widest LEGAL text, measure the room the decorator really leaves, write every digit as the face's widest, and know which geometry a harness draws (goods E13: seven number boxes drew a cut number at the phone's large text)

1. **A box that is too narrow for its number does not overflow; it scrolls, so the cut is silent, and a cut number reads as another number.** At text
   ×2.0 the goods price «100000000000» drew «100000000» (a hundred million for a hundred billion); the market box, typed and left at ×1.5, drew
   «0,000,000,000». No overflow stripe, no error, nothing in a widget test unless it reads the live `RenderEditable` (`maxScrollExtent`, `offset`). A fit
   claim for a box is `maxScrollExtent == 0` with its widest legal text in it, at the largest text scale, not «it renders».
2. **Size the digits from the widest LEGAL text the box may hold, never from the typed text** (`NumberBoxFit`, `lib/ui/widgets/number_box_fit.dart`).
   Decided from the ceiling, nothing moves per key and nothing jitters while the user types, and if the widest fits every shorter value does. The
   field multiplies the size by the user's scale itself, so the size goes in as `TextStyle.fontSize`; a `FittedBox` cannot do this inside a `TextField`
   (it scales the cursor and border with the digits and hands the field an unbounded width it refuses). Bounds: the design size while it fits, so
   every phone at ×1.0 draws what it drew (it is not even measured there), and never below the size the user's scale draws at the design size.
3. **A width is not proportional to a size, nor a straight line of it.** The theme's 0.5 letter spacing does not grow with the size, and Android 14's
   text scale grows a large size by less than a small one. `fitNumberBoxSize` halves between the floor and the design size, which needs only that a
   larger size is never narrower; one ratio (the home bar's `homeBarLabelSize`) or a line through two sizes picks a size that does not fit.
4. **The room is what the decorator leaves, and Material 3 adds to it.** Measured to 0.00 px against the live `RenderEditable`: the content padding
   PLUS a 4 px gap on each side (`OutlineInputBorder.gapPadding`, or the filled field's extra padding), a `suffixIcon` REPLACES the end padding
   (its own 4 px gap after it), a `suffixText` is laid out and counted even while it is hidden, and the caret keeps 3 px (gap 1 + cursor 2).
   Nothing in the app said so; a render row now holds the estimate within 1 px of the live room both ways (it shrinks more than needed: red; it
   overflows: red).
5. **A face's digits need not be one width, so a ceiling is not always its own widest value.** The repo's test face draws «0» at 11.1 px, «9» at
   9.7 and «1» at 6.1 at size 17: the legal quantity «90,000,000,000.000» is wider there than the ceiling «99,999,999,999.000». `widestOfItsShape`
   writes every digit as the face's widest before measuring. Its cost: a power-of-ten ceiling («100,000,000,000») is measured as if its «1» were a
   «0» (5 px at 17 in that face). Roboto's digits are one width, so on Android none of this moves a pixel; iOS's system face may draw proportional
   digits (not checked on a device).
6. **The goods form harness draws the design at the view's own size** (`designSize: screen`), so a 360-wide view there is NOT a 360 dp phone: a
   phone scales the whole 400-dp design to its width (`.r` is `.w` on both the Pixel and a 360x800). A row at a «360» view there was a geometry no
   phone has (the widest shape missed the floor by 1 px). A width-limited phone is the 400-dp design; the sheets and the project form, pumped
   with `designSize: 400x800` at the phone's own size, are their real geometry.
7. **The mutants found the one rule no row could reach: the floor.** 12 mutants on the lines E13 adds (the pill or the unit or the caret or the gap
   left out of the room, one halving step over the edge, the typed shape instead of the widest, the theme's spacing or the user's scale left out
   of the measure, a box without `wholeText`, every box sized): 11 killed. A floor halved survived, because in every real box the widest text
   fits above the floor, so the floor never decides. A row where not even ×1.0's size fits (a 340-wide box with the widest pill at ×2.0) now
   kills it, and a row on a flattening text scale kills the straight line through the base and the floor (M13). 13 of 13, controls green before
   and after (`goods/catalogue/e13-build/mutants*.out`). A bound that the real boxes never reach needs a box built to reach it.

## 2026-12-06 — A mutant aimed at an expression the header quotes lands in the comment; a pin on the LIVE comment goes red the day a later file writes one; the rounding lived in the tests too (offrw S1, NOTICE-MONEY: the new-project announcement and the new offer's notice say an amount as stored)

1. **A mutant on a bare expression can land in a comment.** The migration's header quotes `notice_money(r.budget_max)` in prose, so the first occurrence by text was the comment: the «tier 1 back to round()» mutant survived (19 of 19 green) because it changed a comment, and the next one («tier 2») changed tier 1's code line. Aim a mutant at the WHOLE code line (`THEN ' ... ' || notice_money(r.budget_max)`) and let the mutator refuse any diff whose changed lines start with `--` (S1's `mutate.py` asserts it). A survivor is first a question about the mutant.
2. **A comment pin reads the LIVE comment, so «the last comment before this file» goes red the day a later file writes one.** 0452's test compared `obj_description` (the database, after every migration) with the last COMMENT written BEFORE 0452. A survey said a later COMMENT could not break it; it did (red until the reader took the last comment of all files; «this file writes none» is the neighbouring test's job). The same shape is 0533's M-1 (installed body against its own file) the day 0538 restated `request_review`. And 0437's test pins `report_tells_owner`'s comment with `LIKE '%G3 (0437): for a project it also tells the contractors%'`: a new comment keeps that substring. Before adding a COMMENT or a restatement, grep `backend/db/test` for the function's name AND run the older files' tests by name (here `0307`, `0437`, `0452`, `0533`).
3. **`array_agg(x ORDER BY 1)` orders by the constant 1, and a `name[]` comes back from the driver as a string.** For a grantee list, select from a subquery and cast with `::text` in the column and in the ORDER BY.
4. **The rounding lived in the tests as well as in two functions.** 0307's two rows (420000.4 -> «420,000», 1500.5 -> «1,501») pinned the old rounding by value; they now hold the stored amounts («420,000.40», «1,500.50»). A survey for a rule in the code is also a survey of the tests that pin the old rule by value: grep the old outputs, not only the old expression.

## 2026-12-06 — An absence check spelled with the bare name goes vacuous once the name is isolated; when another stack pins the builders' lines, isolate once where the name enters (pathwalk NAME-ISO)

1. **Move the absence pins with the presence pins.** `moderation_api_test.dart` held «no block is offered after a guest's report» with `find.text('حظر $_name')` and `findsNothing`. Once the dialog's title isolates the name, that bare spelling can never be found, so the check passes whether the dialog opens or not. Every `findsNothing` that spells a sentence carrying a name moves to the escapes together with the `findsOneWidget` ones: grep the bare sentence in both before calling a pin move done (two of the 66 moved here were absence checks; three of the 66 were found only by the full run, in a test that reaches the page through a notification and names no file this push changed).
2. **When a site test pins the builders' source lines, isolate at the one binding that feeds them, and hold the sheets it also feeds against a second pair.** The deal strip's ten builders are read line by line by `chatDeal.test.ts`; `dealSaidName` (the strip's `_name` and the answer dialog's name) isolates once and the builders keep their lines byte for byte (offrw N2 item 2 did the same with a getter). The same binding feeds the rating sheet's `dealReviewTitle`, which must therefore never isolate again: the test walks the drawn title and fails when a pair opens inside a pair (depth above 1), which is what killed the nested mutant.
3. **A mutant that does not compile kills nothing.** Two of this round's first sixteen used `isolated()` in files that import only `isolatedPersonName` and «died» at `loading … [E]`: the killer was the compiler. Rewrite such a mutant so it compiles (here the escapes inline) and name the tests that kill it.

## 2026-12-06 — What a row WAS is read by the UPDATE that changes it (`RETURNING old.col`), unless the rows are locked in an earlier statement; a restated body that grows moves the tests that measure it; and a comment added inside an old comment block breaks a line filter (offrw D, R8: an account that leaves ends the live visits of the offers it withdraws or closes, and the notice says so)

1. **When a notice depends on what a row WAS, take it from the UPDATE's own `RETURNING old.…` (PostgreSQL 18), or lock the rows in an EARLIER statement; a read beside the UPDATE in the same statement is a second read.** `account_delete` withdraws the leaver's pending offers on OTHER people's projects without locking those projects first. The first shape that comes to mind, `was AS (SELECT id, visit_status IN ('proposed','confirmed') AS live …)` then `UPDATE … FROM was`, reads the statement's snapshot. When a visit is being proposed in that moment (`application_visit` locks the project, then the offer), the UPDATE waits at the offer's row, re-checks its WHERE on the NEW version and updates it: the visit ends while `was.live` still says «none», and the customer's notice leaves the clause out. The visit ended in silence, the very thing the owner's «2-a» forbids. `RETURNING old.visit_status` returns the version the UPDATE really changed (the image, the hook's database and the box are 18). Proof: row D4 of `0539_…test.mjs` holds the customer's proposal uncommitted, sees the deletion queued on that row in `pg_locks`, commits the proposal and reads the customer's inbox; mutant M7 (the CTE read) is killed by D4 alone. **0525's two `was` blocks (a block) have the same text but not the hole:** 0525 locks every project holding an offer of the pair FOR NO KEY UPDATE in an earlier statement (:93-99), and the visit door's FOR UPDATE on the project conflicts with it, so no proposal is in flight when `was` reads; and its SET reads `w.live` too, so the SET and the notice always agree. The shape is safe exactly when the rows it reads are locked by an earlier statement. Test a race with a waiter seen queued on the row (`pg_locks`), never with a sleep.
2. **A restated function that grows a block moves the tests that isolate that block by SIZE and by DECLARE.** 0175's «the door deletes from no table» lists the tables `account_delete` UPDATEs (a second statement on `applications` is a second entry); 0398's «0210's body with exactly one block inserted» isolates the 0398 block and 0428's statement by length ceilings (3200 and 2400 characters; the block grew from 2080 to 3374, the statement from 1543 to 2627) and then removes the pieces to get 0210 back, so a new `DECLARE` variable is one more difference. Both moved by the counted amount, with a comment saying so. When you add to a restated body, run every test that names the function by name BEFORE you commit (`grep -l account_delete backend/db/test`), and read each failure for what it counts.
3. **A restatement test that compares code line by line must treat comments apart.** The «body equals the last one with these changes» tests swap exact strings in the earlier body. A new comment inserted inside an old comment block breaks a filter that drops «lines starting with the new tag», because a multi-line comment leaves its continuation lines. 0539's own pin compares the CODE lines (every line that is not a `--` comment) for equality, and the old comment lines as an ordered subsequence of the new ones: a comment may be added; none may be dropped or reworded.
4. **macOS `head -n -1` exits 1 with no output («illegal line count»), and a `diff` against that empty file prints the whole function as added.** It is GNU only. Compare byte for byte in Python (read, strip the one trailer, `==`) and print only `True` or `False`. For 0539: `pg_get_functiondef('account_delete(uuid)')` on a database built through 0537 is byte for byte 0454's statement.

## 2026-12-06 — A number box's room is its width less the suffix AS DRAWN at the user's text size; where even the smallest size its digits may take cannot fit, it needs its own line, not a smaller font; and a test pump that fixes the text scale cannot change it with the screen open (offrw NUMBER-BOX-FIT: the offer form's line and stage amounts)

1. **Take the suffix out of the box's room at the user's text size, not at the design size.** The offer form's amount box draws «ريال» after the digits. With `InputBorder.none` and `isDense` the field's width less the box's width less the suffix's width is 0.0 px at every scale (measured through the sheet at ×1.0 to ×2.0), so the room for the digits is exactly the field's width less the suffix less the caret. The suffix grows with the text (14.1 px at ×1.0, 24.7 at ×2.0 on 360 dp): a fit that reserved only the caret drew the digits too large and the box scrolled its front digits away (mutant M2, killed by the four sheet rows and the stacked-line row).
2. **A floor cannot fit once the row is too narrow: move the box, do not shrink it further.** goods' `NumberBoxFit` never draws below the size text ×1.0 draws (base / scale), on purpose: smaller digits than a ×1.0 phone draws defeat the user's large text. A line's amount has 4/9 of a row beside its name and a 40 px delete button, and at 360 dp ×1.3 (411 dp ×1.5) even that floor cannot hold «100,000,000»; the line's amount now goes under its name, the row's whole width. The rule measures the widest text of the ceiling's shape AT THE FLOOR against the row's share: measured at the design size it stacks where shrinking would do (mutant M7, killed by the exact set of scales that stack per phone), and leaving out the delete button's width lets a row stay side by side and cut (M5).
3. **A sheet test whose `MaterialApp.builder` sets the `MediaQuery` text scale hides `platformDispatcher.textScaleFactorTestValue`.** To change the text size with the sheet open (×1.0, 1.3, 1.5, 2.0 and back, as a user does), pump with no override and set the platform value; `set_price_sheet_test.dart`'s `_pump(textScale: null)` does that. The live change is what proves a `LayoutBuilder` that reads the theme and the text scale through its builder's context lays out again when the scale moves (the rows stack at ×2.0 and come back side by side at ×1.0).

## 2026-12-06 — A box that keeps the grouping mark a person typed has one widest legal text per mark: measure every mark its reader takes (pathwalk BOARD-NUM-FIT)

1. **«The widest legal text» of a box that writes no grouping of its own is not the ceiling written with «,».** The property board's area boxes keep what the person typed, and the shared reader (`readFormNumber`) takes a clean grouping by any ONE of «,», U+066C «٬», U+060C «،» or a whitespace («10 000 000»). In the repo's face «10٬000٬000» draws 74.1 px at 13 where «10,000,000» draws 66.4: 12% wider, so a box fitted to the comma's spelling alone still cut the Arabic mark's at text ×2.0. The area box's whole text is the ceiling under whichever of the six marks a keyboard or a copied number writes (`,`, U+066C, U+060C, space, U+00A0, U+202F) draws widest on this phone (`_areaWholeText`), measured only where the box can shrink. A box that REWRITES what it reads (K1's price box regroups every readable text with «,») has one spelling, and goods' shape is enough there.
2. **Before copying a fit, ask what the box keeps as typed.** The question is per box, not per ceiling: list what its formatter writes through (marks, spaces, a trailing point) and what its reader still reads as the value; the widest of those is the text to fit. Some legal spellings stay out on purpose and are named so: leading zeros and padding spaces, which no keyboard writes for a number and which the reader also accepts.
3. **A render row that walks a lazy step should read the boxes ON SCREEN, a screen at a time.** `find.byType(CustomField, skipOffstage: false)` handed back a box scrolled past whose `InputDecorator` the same finder no longer reached («Bad state: No element»), on the property form at 400x800. Jumping the step's list down 300 dp at a time on an 800-dp screen and checking what is on screen at each place passes every box through the screen; a taller view instead grows every `.h` (LESSONS 13 Nov), and the test's own face overflowed the edit's «إعادة الإرسال للمراجعة» button at 400 dp (load `assets/fonts/font.ttf`).

## 2026-12-06 — Whether a statement ends on a line is a question about the whole text: read it once as the language does, and run one generated grid through every scan that shares the reader (offrw A2 follow-up: the price pins' scanner)

1. **A line-by-line «does this line end the import?» test is a parser with no memory, and each fix to it met the next hole.** The A2 entry's item 5 taught `_endsStatement` to drop a trailing `//`; the re-check then planted `show formatRiyals /* see https://… */;`, whose URL `//` read as a line comment, so the `;` was lost and the pin skipped the next line (a `formatRiyals` tear-off planted there in the real `talk_header.dart` left both pins green). A comment across lines, a `;` inside a comment or a path, and code after the `;` on its own line were each another hole. The pins now read the code through `mobile-app/test/dart_code_lines.dart`: one pass over the whole text, comments out (`//`, and `/* */` nested and across lines), strings kept (escapes, raw, triple quotes, the code inside `${}` with its own strings), each `import` / `export` out to its own `;` and the code after it kept. `_endsStatement` is gone.
2. **A reader shared by two pins gets one grid, run through EACH pin's own scan, and each cell expects exactly the planted line.** `scannerGrid()` generates 97 cells ({import, export} x 11 ways a statement ends x {a call, a tear-off} x {the next line, after the `;` on its own line}, and 9 code-only shapes), so a reader that hides a line and one that names the import's own `show formatRiyals` both fail it. Nine reader mutants (block comments ignored, nesting ignored, the code after the `;` dropped, strings not followed, escapes, interpolation, triple quotes, the word boundary on «import», a `;` inside a comment ending the statement) each fail both grid rows. The word-boundary mutant first SURVIVED: its cell put the label after a `;`, which the mutant reads too. A cell must hold its label where only the right reading reaches it.
3. **A string the reader mistakes for code can hide code; one it mistakes for a longer string cannot**, because the scan keeps a string's text. So the cells that matter are those where a misread string would expose a `//`: an escaped quote, a string inside an interpolation, a quote inside a triple-quoted string. A raw string misread as a plain one only makes a string longer.

## 2026-12-06 — A retired feature's tests can hold the only guard of shared code it called: move those rows to a live caller before the deletion

1. **Deleting the payment plan's app half (pathwalk D3), two of its test files were the only guards of code that stays.**
   `evidence_uploads_test.dart` held every refusal of U1/U2's private kind (a type U1 does not sign, a file past the ceiling, an upload not
   completed, the day cap's sentence, no bearer on the store's PUT), which chat photographs and verification documents also go through; and
   `signed_reads_test.dart` drew `PrivateImage`'s signing and caching guards through the plan's `StageTile`, at the plan's photo address. Deleted
   with the plan, every suite stays green and those rules are held by nothing. The plan's review found the same three times on the server
   (`0387`'s report notices, `0376`'s quote door, the ETL witnesses in `load-plans.test.mjs`).
2. **How to apply: sort a retiring feature's test rows by the code they ASSERT, not by the file they sit in.** A row whose subject survives (a
   shared helper, a shared widget, an allow list) moves first, onto a live caller (here `uploadChatImage`, `SitePhotoStrip`, a chat photograph's
   address), in a commit of its own that is green on the old code; the deletion commit then removes only rows whose subject is gone. A
   feature's entry in a shared allow list (the plan's signed-read path) goes with the feature, so a test sample that used it moves to a live kind
   first.
3. **A test in another stack that reads the deleted file refuses the deletion's push, not the next layer's.** `backend/db`'s `0015` (enum ports
   found by walking `mobile-app/lib`) and `0060` (a ledger read from the Dart model) failed on the app-only deletion. Before deleting app
   files, grep every stack's tests for the paths AND the names (an enum found by a walk names no path), and carry those edits in the same push.

## 2026-12-06 — `dart format --set-exit-if-changed` is not a check: it WRITES the file, and the exit code only says that it did; and a constructor's named parameters are one top-level part (offrw E15-GUARD)

1. **`--set-exit-if-changed` changes the exit code, not what the tool does.** Run as a «does this need formatting?» check on a hand-wrapped test file, it rewrapped about 55 existing lines and exited 1. A check that writes nothing is `dart format --output=none --set-exit-if-changed <file>`. This adds to the 25 Nov and earlier entries (`dart format` is not this repo's formatter): even its check flag rewrites. Recovery that kept the work: rebuild the file as origin's text plus only the new blocks, by line range from the hunks, and check that `git diff -U0` shows only those hunks.
2. **Split at the top-level commas, `FormNumberFormatter({required this.places, this.keepsMarks = false})` is ONE part**, `{required this.places, ...}`, because the braces sit inside the parentheses. A rule that asks whether a part STARTS with `required` or `this.` missed the declaration, and the guard first reported the constructor's own declaration as a build without `keepsMarks: true`. The rule now looks for `required`, `this.` or `super.` at the start of the list, after a comma, or after a `{` or `[`, with strings blanked first. The grid has a cell for each shape: `this.` first, inside the braces, `super.`, and the two that must stay builds (`this.` inside a nested call, and inside a string).

## 2026-12-07 — The server half of a removal is a database-suite change too: the schema audit reads `api/src` and `core/src` for who calls a door (pathwalk D4)

1. **Deleting a door's only caller turns the audit red while the door still exists.** D4 deleted `backend/core/src/plan.ts` and left the
   database's plan doors for D5. `schema-audit.test.mjs`'s «every function whose result the database keeps is declared here» walks
   `backend/db/seeds`, `backend/etl/src`, `backend/core/src` and `backend/api/src` for the writers that call each function, and it refuses a
   name declared in its lists that no writer calls any more. Six plan doors (`plan_stage_move`, `plan_close`, `plan_close_ask`,
   `plan_close_withdraw`, `plan_close_answer`, `plan_stage_photos_set`) were declared there because core called them. Once core stopped,
   the audit said «these are declared, and no writer calls them any more». The three doors the plan's loader still calls stayed green.
2. **The pin list for each layer comes from that layer's run, not from the plan's grep.** The plan said that D4 needed no `backend/db`
   change, and the review simulated D4 with the API's `tsc` and `core-coverage` only. Neither runs the database suite, which is the one that
   reads the server's files. **How to apply:** for a batch that deletes `api/src` or `core/src` code, run `backend/db`'s full `npm test`
   on its tree before writing the pin list. Then drop the audit's entries for names the deletion leaves uncalled, in the same commit as
   the deletion.
3. **A deleted test file can leave a declared fixture number used by nothing, and the loader's ratchet refuses that.**
   `backend/etl/test/known-numbers.test.mjs` holds `backend/etl/fixtures/known-numbers.txt` to the numbers the tracked files still use
   («the list has not outlived the fixtures it describes»). The two plan API tests were the only users of six declared numbers. The
   hook refused the first push for it, and `etl npm test` (no database) is where it runs. `etl test:db` is a different gate: running
   only `test:db` missed it. **How to apply:** when a deletion removes a test file, grep its phone-shaped fixtures in
   `known-numbers.txt` and drop the lines no other file uses. Run `npm test` in all three backend packages, not just their `test:db`.

## 2026-12-07 — Retiring a feature whose rows are kept: a kept row still gates a live door, a replaced definer loses its grant, and a `default:` that names an outcome mislabels the next one (pathwalk D5, 0544)

1. **A kept row is not inert until every live body that reads its table says so.** 0544 dropped the payment plan's doors and kept its
   five tables. Two live definers still read them: `request_complete` refused a finish while a kept plan had an unpaid or unaccepted
   stage, and `trg_application_approval` refused an un-hire once a kept stage had started, and re-pointed a kept plan to the next
   contractor on a re-hire (REVIEW-D S6). Nothing calls a plan door any more, and a customer would still have been stopped by a plan
   nobody can see. **How to apply:** before keeping a table whose feature goes, grep `pg_proc.prosrc` for the table's name, with
   comments stripped, and give every hit outside the feature its own case. 0544's guard pins the answer: only `uploads_detached`
   (a kept photo is never swept) still names a plan table.
2. **Replacing a definer here strips its grants** (event trigger `mokawlon_functions_not_public`). A migration that rewrites a live
   body re-grants it in the same file, and its test pins the ACL: `request_complete` is the app's alone, and `trg_application_approval`
   is nobody's. A grant left out is a 42501 on the finish button for every customer, and only the app role's own call shows it.
3. **A `default:` that answers for an outcome is the wrong answer for the next one.** The finish route ended
   `default: return … { reason: 'plan_unaccepted' }`, so a refusal added later would have been told as an unaccepted payment plan.
   It now ends `const never: never = out`, and `plan-retired.test.ts` refuses a default that names an outcome.
4. **A review's fix can be overtaken by another lane's migration.** REVIEW-D B2c said to keep 0376's test of the re-filed quote's door
   and drop only its plan lines. offrw's 0534 had since dropped that door and taken its test, with its own guard that it is gone, so
   0376 was plan-only by the time D5 reached it and went whole. **How to apply:** before following a review's "keep this part", run
   `git log -S` on the function it names.

## 2026-12-07 — An expression index over a leaky comparison is never searched under row security, and an index on a SQL function is built under pg_catalog alone (goods B9)

1. **The 9 October lesson holds for an expression too.** B9's «مدة الإيجار» filter is `listing_rent_period(price_unit, offer_type) = $p`, and
   its function compares an enum, whose `=` is not leakproof. A partial index on that expression (`listings_board_period`) was never
   searched by the period for the app login: the planner read it as a bitmap of the WHOLE rent group (6,007 entries, no Index Cond),
   filtered 2,800 rows and sorted, so every period got slower (23-32 ms where the plain filter over `listings_board` took under 2 ms on
   20,000 listings). B9 ships without it: the filter rides `listings_board` in order. Its cost is an empty period: «بالساعة» with no hourly
   hire reads every live hire (6,000 rows, 32 ms at 6,000 hires). **How to apply:** before indexing an expression for a board the app
   login reads, check `pg_proc.proleakproof` for every function the expression reaches (an inlined SQL body included). A comparison on
   text or an integer is leakproof; one on an enum or a `numeric` is not. The cures are a stored TEXT column (texteq is leakproof) or
   a definer function that reads the board below the policy (0480, the properties board's page).
2. **An index on a SQL function is built under a search_path of pg_catalog alone (Postgres 17).** The planner inlines the body while
   building it, so a type the body names without its schema («'perDay'::price_unit») failed «type "price_unit" does not exist» in the
   migration, though the same body parsed at CREATE FUNCTION. **How to apply:** name every type and function in such a body with its
   schema (`public.price_unit`).

## 2026-12-07 — A database copied from a template has no database ACL: 0411's «no temporary tables» is gone from the copy (goods B11)

To test a migration without putting it into the shared local database, B11 copied that database with `CREATE DATABASE … TEMPLATE
mokawlon` and migrated the copy. The full db suite on the copy failed 7 tests, all in 0411's file: every login could create a temporary
table again. The copy's `pg_database.datacl` was NULL, Postgres's default, under which PUBLIC holds TEMPORARY. `CREATE DATABASE` copies the
template's objects, their grants included, but never the database's own ACL, and 0411 ran its `REVOKE TEMPORARY ON DATABASE` on the
original only. Nothing in B11 was wrong: with 0411's two statements replayed on the copy the file passed 10 of 10. **How to apply:** after
`CREATE DATABASE x TEMPLATE y`, replay y's database-level grants on x before trusting a suite there (`REVOKE TEMPORARY ON DATABASE x FROM
PUBLIC` and `… FROM mokawlon_app, mokawlon_worker, mokawlon_ro`, as 0411 does), and compare `datacl` of the two. On a copy without the replay, 0411 is red
whatever the change does, so its red says nothing; replay first, and a red 0411 means something again.

## 2026-12-07 — A migration that replaces a trigger body the ETL excuses is red in `backend/etl`, not in `backend/db` (goods B11)

B11's 0550 replaced `trg_advert_reserved_tells` and `trg_saved_advert_tells_savers` with new words only. The db suite, the api's
`test:db` and fourteen mutants were green, and the push was still refused, at the hook's «etl loader tests (db)». The cause:
`backend/etl/test/transitions.db.test.mjs` pins the md5 of every function body an ETL excuse in `src/transitions.mjs` rests on (its
`BODIES`), so any change to such a body is red there until the excuse is re-read and the pin moved. The gates had run every DB stage but
that one. **How to apply:** before a push that replaces a function, grep its name in `backend/etl/test/transitions.db.test.mjs`. If it
is pinned, re-read the excuse naming it against the new body; if the excuse still holds, write down why beside the new md5 (read
on a copy with the migration, `SELECT md5(prosrc) FROM pg_proc WHERE proname = …`). Then run `npm run test:db` from `backend/etl` with
that copy's URL. Count it among the gates with `backend/db`'s `npm test` and the api's `test:db`: the hook runs all three on a database.

## 2026-12-07 — A publish trigger that reads another table to decide must be a definer, and its column list must stay a chain of `- 'name'` (goods PT1b)

PT1b's 0554 gave `trg_listings_publish` one way out of the review reset, a part take proven by a confirmed deal in `listing_deals`.
Its own 12 tests and 29 mutants were green, and the full db suite failed two schema-audit rules. (1) «no guard decides a refusal
from a table its caller may not see»: the function was INVOKER, as 0198 left it, and it now read `listing_deals`, a table under row
security. That rule has no exemptions on purpose (`MAY_BE_INVOKER` is empty, and eight such triggers were made definers), even
when the read can only fail safe, as this one did: it only ever KEEPS an approval. (2) «a BEFORE trigger never reads a stored
generated column out of NEW»: the shape check was written `to_jsonb(NEW) - ARRAY['search', …]`. The audit recognises a row
comparison only in 0198's form, `to_jsonb(NEW) - 'a' - 'b' …`; anything else counts as a use of the whole row, and each generated
name inside the ARRAY counts as reading that key. **How to apply:** before replacing a trigger function, run `schema-audit.test.mjs`
on the migrated copy, not only the migration's own test. A trigger that reads any RLS table (`SELECT relname FROM pg_class WHERE
relrowsecurity`) to decide anything is written `SECURITY DEFINER SET search_path = public`. A trigger function needs no EXECUTE grant
to fire, so the event trigger revoking the definer's app and worker grants changes nothing. Write every `to_jsonb(NEW|OLD)` comparison
as a chain of `- 'column'`, with the table's stored generated columns on both sides.

## 2026-12-08 — A notice to people other than the caller reads `blocks` itself: `blocked_between` answers false for a pair its caller is not in (goods PT1c-a)

0555's answer door tells third parties about a part take: each saver and contact of the good, and on the sell-out each earlier
buyer, «never a pair blocked with the seller». It was first written `NOT blocked_between(s.who, d.owner_id)`, and the test's
blocked saver was told anyway. `blocked_between` is a definer that AUTHORISES ITS CALLER (mokawlon-90: a definer anybody may call
with two ids would hand out the whole block graph): unless `app_account_id()` is one of the two, or the caller is the worker, it
answers false. Inside the door the caller is the buyer, so every pair of the seller and someone else read «not blocked». The
function is right; the call was wrong, and it failed open, silently. **How to apply:** `blocked_between(me, x)` only, with `me` the
session's own account. A definer deciding about two OTHER people reads the table itself, both directions, as `advert_chats_sync`
does: `NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.blocker_id = a AND k.blocked_id = b) OR (k.blocker_id = b AND k.blocked_id = a))`.
And a «never a blocked pair» clause gets a test with a blocked receiver who is NOT the caller: one in the caller's own pair passes
either way.

## 2026-12-08 — A signature change by DROP + CREATE takes the function's COMMENT with it, and its pins are found by NAME, not by the old signature's text (goods PT1c-b)

0556 gave `listing_deal_propose` a third argument the way 0487 did: DROP the two-argument function, CREATE the three-argument one,
REVOKE and GRANT again. Two things went with the DROP that nobody wrote down. First, the function's COMMENT (0413's duty and 0440's
lock): a new function starts with none, and three earlier tests (0440's, 0445's, 0450's) read it as installed. Second, the pins: a
search for the text `listing_deal_propose(uuid` found four, and the gates found three more that BUILD the signature,
`` `${name}(uuid,uuid)` `` over a list of door names, which no search for the old signature can match. **How to apply:** before a
DROP + CREATE, read `obj_description(oid, 'pg_proc')` and `proconfig` of the old function and restate the comment (word for word,
if earlier tests hold it «as 0440 left it»); search the tests for the function's NAME and keep every hit that resolves it to an oid
(`::regprocedure`, `to_regprocedure`, `has_function_privilege`, `obj_description`); then run the WHOLE db suite before the
mutation round, not only the suites the search named.

## 2026-12-08 — A query that names a function the role may not execute is refused whole, even where a CASE never calls it (goods PT1c-c)

The deal strip's candidates (core deals.ts) call `listing_free(l.id)` only inside `CASE WHEN p.part THEN …`, on the goods branch
only. 0557 grants it to the app. The mutant that took the grant back did not fail the goods tests alone: it failed every strip read,
16 tests, property threads included, with `42501`. Postgres checks EXECUTE when it builds the expression, at executor start, for
every function the statement names, whether or not a row ever reaches it, and a `CASE` or a branch of a `UNION ALL` that returns no
rows changes nothing. **How to apply:** a query that names a function needs the grant in place before the code that sends it runs,
on every path, not only the path that calls it: the migration lands before (or with) the API, and the deploy applies migrations
before it swaps the API (deploy-staging.sh, steps 4 and 5). When you write the grant's test, revoke it on a copy and count what
fails: the count tells you how far the dependency reaches.

## 2026-12-09 — A `ps | grep -q` gate whose pattern is spelled out in its own command line matches itself and never opens (legal)

The push-lock gate `! ps -ax -o command | grep -qE '^git push origin|pre-push origin' && mkdir PUSH.lock` failed with no push
running, and two `until` waiters built on the same test never ended. The grep is itself a process: its argv holds the text
«pre-push origin», `ps` lists it, and the grep finds its own line, so the test reads BUSY every time. (The `^git push origin` half
was safe only because the anchor needs the line to START with git.) The same class as «A wait loop that names its own process matches
itself» (the `pgrep -f run_mutants` waiter, an earlier entry's item 9). **How to apply:** write a pattern the argv cannot satisfy: `'^git push origin|[p]re-push origin'` (the
class `[p]` matches «p», the argv holds «[p]»), or wait on a saved pid with `kill -0`. Show the gate opening once, on an idle
machine, before trusting it in a loop. AGENTS.md's `ps … | grep -E 'git push|pre-push'` is for a person to READ; as a `! -q`
gate it always closes.

## 2026-12-09 — A box that READS a number must be checked against what it DRAWS: the bidi algorithm and the single line move or hide digits the reader takes (offrw AMOUNT-BIDI-DRAW)

The money boxes write left to right inside a right-to-left page, and the reader took «ريال 4 500» as 4500 while the box drew it
«500 4 ريال»: a space between two numbers turns right to left after an Arabic word or U+200F, so the two groups swap. Every reader
test was green, because each compared a TEXT with a NUMBER and none looked at the screen. The oracle that found it draws the text in
the box's own field (its formatter, `textDirection: ltr`, `textAlign: right`, inside an RTL `Directionality`) and reads each digit's
x from `RenderEditable.getBoxesForSelection`. Its first run also found what no hand-written row had: a form feed (or U+2028, U+2029,
CR) in a one-line field leaves every digit after it with NO box at all, so «4», a form feed, «500» showed «4» and sent 4500.
`enterText` strips only `\n` (EditableText's single-line formatter), so the other breaks reach the box. **How to apply:** for a box
whose text becomes a value, test «what is sent» against «what is drawn», not against a second reading of the text. Count an
EMPTY box as a failure, never skip it (`place.single` threw, and that crash was the finding). And check that the catalogue holds
texts that ARE drawn reversed and hidden, so the check is seen to bite. The rule is `amountTextDrawnOtherThanRead` in
`mobile-app/lib/data/amount_box_text.dart`, and the oracle is `mobile-app/test/amount_box_bidi_draw_test.dart`.

## 2026-12-09 — A plan pin over an empty table is decided by its page counts: a gate database copied from a used base flips it (goods B10)

`0447_a_chat_closes_with_its_listing.test.mjs` pins `conversations_about` for the sync's read (`enable_seqscan = off`) on a table
the suite leaves empty. On the goods gate container every database is a copy of a base `mokawlon` that had been migrated and used:
its `conversations` held 0 rows in 5 pages, its two indexes 30 and 33 pages, and with those page counts the planner chose
`conversations_pair_advert`. The full suite failed that one test on the head with migration 0568. It failed the same way on a copy
of the head before the rebase, which is how it was told apart from the change. After `VACUUM FULL conversations` in a copy (0
pages, as a database built from scratch has) it passed 34/34. The hook builds from scratch and passes it. **How to apply:** when a
plan pin fails on a copied gate database, run it on a copy of the previous head first, and compare `relpages` with a fresh build
(or `VACUUM FULL` the table in a copy) before reading it as your change. Never move the pin to the plan a bloated base produced.

## 2026-12-10 — A value the loader sends, compared with what the table stores, must be stated as the column stores it: `insertRow` leaves a NULL to the DEFAULT (goods B12c)

The listings loader now folds each good by `listing_mode_folded` before its insert, and two things compare the fold's input with
its output: the loader's `mode_folded` flag (did the fold change anything?) and L5 (is the stored row the fold's answer?). The
first version stated an absent `specs` as NULL and an absent quantity or lowest order as NULL, which is what the loader had always
sent. But `insertRow` (`backend/etl/src/insert.mjs`) drops a NULL so the column's DEFAULT fills it, and `specs` is
`NOT NULL DEFAULT '{}'`, `quantity` and `min_order` `NOT NULL DEFAULT 0`. So the first run read `{}` where the test expected
NULL, and a rental with no quantity would have counted as folded (NULL in, 0 out) when nothing about it changed. **How to apply:**
before comparing what a loader sends with what the database holds, state every absent value as the column's own default (read
`information_schema.columns.column_default`), so the comparison sees the row the insert really writes, not the sender's NULL.

## 2026-12-11 — Three mutants that could not fail, in one round (goods E2a)

Three of the four first mutants of E2a "survived", and none of them had changed what it was aimed at. (1) `specs: {} && f(x)`
is `f(x)`: an object is truthy, so the mutant was the original. Empty a value with `{} || f(x)`, or replace the call. (2) A
substitution with no `/g` replaces the FIRST match: `specs: { type: 'object', additionalProperties: true }` was written the same way
800 lines earlier in the same file, so the "schema drops specs" mutant edited another route and the queue's schema never changed.
Aim a mutant by text unique to its place (a comment line beside it) and print the line NUMBER it changed, not only the text. (3)
The fixture could not tell the read filter from no filter, because the create door had already dropped the stray key the filter
exists to drop; the test now writes the stray key into the STORED answers, as the loader would. **How to apply:** before reading
a survivor as a weak test, show the mutant changed the code path the test runs (the right line, a real change in value), and
that the fixture holds a value the mutated code would treat differently.

## 2026-12-11 — A push started from a session dies with it, and leaves the push lock held (legal, issue 17)

legal took `PUSH.lock` at 12:12 Riyadh and started `git push` (the full hook, about 25 minutes) as a background tool call. The
owner closed the session by mistake. The hook died at «flutter tests», nothing reached origin, and the lock stayed held until
19:21 with no push running, so no lane could push for seven hours. The steps after a push (the LANDED line, removing the lock)
belong to the session, so they died with it. **How to apply:** start a push through a wrapper in its own process session
(`perl -e 'use POSIX qw(setsid); fork and exit; setsid; … exec "/bin/bash", $script'`). The wrapper pushes, compares
`git ls-remote` with the sha, writes LANDED or FAILED to STATE.txt and removes the lock itself. The session only waits on the
wrapper's log (template: `.git/mokawlon-2a/legal-audit-2026-12-07/notes/issue17b/push-detached.sh`). After any resume, a
`PUSH.lock` whose owner has no running `git push` or pre-push process is a dead push: write a NOTE, then restart the push or free
the lock.