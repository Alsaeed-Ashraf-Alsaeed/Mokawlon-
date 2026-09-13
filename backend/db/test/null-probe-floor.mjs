#!/usr/bin/env node
// منصة مقاولون — did the one-NULL probe watch anything at all?
//
// `null-probe-hook.mjs` fails the file it is running in when it finds a
// definer that wrote. What it cannot do from inside that file is answer the
// other question — whether it is still MATCHING the calls the suite makes —
// because `node --test` gives each test file its own process and each one sees
// only its own calls. A floor of twelve, checked there, fired in all
// twenty-seven of them.
//
// That question has to be asked once, over the union, which is what this is.
// It is the same check as `found.size >= 100` in the phone ratchet and
// `seen >= 8` under the plpgsql lint: an instrument that has stopped matching
// reports exactly what a clean schema reports, and this repository has now
// shipped that state once and nearly shipped it twice.
//
// RUN WITH `;` AND NOT `&&` in the `test` script, and passed the suite's exit
// code as an argument. With `&&` it would be skipped on a red suite — which is
// precisely when a broken recogniser is easiest to miss, because the red is
// already explained by something else.
import { readFileSync, existsSync } from 'node:fs';

// THE FLOOR IS ON WHAT THE RECOGNISER MATCHED, NOT ON WHAT IT PROBED, and that
// distinction is `mokawlon-90`'s, who caught the first version pointing a
// tripwire at my own progress.
//
// The probe skips an argument whose author declared NULL meaningful — a
// DEFAULT, or a `coalesce`/`IS NULL` naming it in the body. So every
// NULL-hardening removes its function from the PROBED count: `otp_verify` and
// `plan_save_structure`, the two the whole instrument was built for, are both
// gone from it now, because both now refuse a NULL outright and there is
// nothing left to learn by nulling an argument a function already refuses.
// Eight of the twelve definers the suite calls but does not probe are excluded
// for exactly that reason, and all eight were repaired this week.
//
// A floor on the probed count would therefore fall as the code improves, and
// would eventually say «ONLY 24 DEFINERS WERE PROBED» when 24 is all that is
// left to probe — sending whoever reads it to look for a bug in the hook.
//
// MATCHED is the number that answers the question the floor is actually
// asking. It counts definer calls the recogniser understood, before any filter,
// so it does not move when a function is hardened and goes to zero the moment
// the recogniser stops matching. That is the same separation as the plpgsql
// lint's `seen`, which is counted before its clearance clauses for the same
// reason. (The other half of 90's point stands and is worth keeping in view:
// this is not a coverage hole, because deleting a precondition puts the
// argument straight back in the population.)
const FLOOR = 25;

const log = process.env.MK_PROBE_LOG;
const suiteExit = Number(process.argv[2] ?? 0);

if (!log) {
  console.error('null-probe: MK_PROBE_LOG is unset. The `test` script must export it for');
  console.error('  BOTH the suite and this check — an inline `VAR=x node …` reaches only the');
  console.error('  command it prefixes, which is how this first went silently unchecked.');
  process.exit(1);
}
if (!existsSync(log)) {
  console.error('null-probe: no run log at all, so the hook never ran. That is a different');
  console.error('  fault from "it ran and matched nothing", which reports zero below.');
  process.exit(1);
}
const lines = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const fns = new Set(lines.flatMap((l) => l.fns));
const matched = new Set(lines.flatMap((l) => l.matched ?? []));
const findings = lines.flatMap((l) => l.findings);

console.log(`null-probe: ${matched.size} definer calls recognised, ${fns.size} probed, `
  + `across ${lines.length} test files.`);
if (matched.size < FLOOR) {
  console.error(`\nONLY ${matched.size} DEFINER CALLS WERE RECOGNISED, and the floor is ${FLOOR}.`);
  console.error('The call recogniser has probably stopped matching the shapes the suite');
  console.error('emits. A probe that watches nothing reports what a clean schema reports.');
  console.error('It has failed that way here before: requiring every argument to be a bound');
  console.error('placeholder took it from 41 functions to 1, and the suite stayed green.');
  process.exit(1);
}
if (findings.length) process.exit(1);      // the hook already said so, loudly
process.exit(suiteExit);
