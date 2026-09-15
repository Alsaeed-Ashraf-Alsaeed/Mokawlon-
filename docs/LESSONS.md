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
