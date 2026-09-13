// منصة مقاولون — one NULL among otherwise valid arguments.
//
// `mokawlon-90` named the class after the two worst findings of the migration
// both turned out to sit inside it:
//
//   otp_verify(<a real phone with a pending code>, NULL)  -> ok, and verified
//   plan_save_structure(<a real plan>, NULL)              -> schedule deleted
//
// Neither is reachable by the all-NULL sweep in `schema-audit`, and both were
// invisible to the plpgsql lint. `otp_verify(NULL, NULL)` finds no row and
// answers `no_pending_code`; `plan_save_structure(NULL, NULL)` bounces off the
// party check. The bug appears only when a REAL first argument meets a NULL
// second one, and that needs a fixture.
//
// A replay after the fact cannot have one: tables are truncated between files
// and the pending code is gone. So the probe runs BESIDE the real call, while
// the fixture the test has just built is still alive — which is why this is a
// hook rather than a test file. The suite spends 826 tests constructing exactly
// the states these functions are meant to be called in, and this borrows every
// one of them rather than inventing 55 more.
//
// THE INVARIANT IS "MUST NOT WRITE", not "must raise", for the same reason as
// the all-NULL sweep: it needs no allowance list. A definer answering `false`
// to a NULL argument may be perfectly correct; one that deletes rows is not,
// whatever it returns. A list of who may legitimately raise is a list that
// grows, and every entry on it is somewhere a real bug can hide.
//
// AND ONLY WHEN THE CALL ANSWERED. A raise shows a write too — the counter
// records the attempt — but PostgreSQL undoes the statement, so nothing
// survives it. The distinction matters: `otp_verify` and `plan_save_structure`
// both ANSWERED and wrote, which is the whole shape of both bugs.
//
// AND ONLY ARGUMENTS THE AUTHOR MADE REQUIRED — those without a DEFAULT. The
// first version nulled every position and immediately reported `ad_review`,
// whose third argument is `p_note text DEFAULT NULL`: the function wrote, and
// writing was the correct answer, because a NULL note there means «keep the
// empty one» and somebody wrote that down. `DEFAULT NULL` IS A DECISION THAT
// NULL IS MEANINGFUL HERE, which is exactly the kind of statement the whole of
// today has been about making instead of assuming. `pronargdefaults` is where
// it is recorded, so the population is the first `pronargs - pronargdefaults`
// positions and nothing else.
//
// That rule keeps both real findings: `otp_verify(p_phone, p_hash)` and
// `plan_save_structure(p_plan, p_stages)` each have two arguments and no
// defaults at all.
//
// Loaded with `--import` beside the alias hook, so it is on for every run of
// the suite rather than behind a flag that turns out to run nowhere.
import pg from 'pg';
import { appendFileSync } from 'node:fs';

const findings = [];
const matched = new Set();         // definer calls the recogniser understood
const probed = new Map();          // fn -> how many argument positions were tried
const skipped = new Map();         // why a call could not be probed -> count
// PER CLIENT, NOT PER MODULE. A module-global flag meant a query arriving on
// ANY client while a probe was in flight on another was passed straight
// through, saying nothing — and the suite runs an owner client, an app client
// and a worker client side by side. `mokawlon-90` could probe `outbox_ack`
// every way they could write it in isolation and never in the suite, with no
// note emitted, and reached this as the only silent path left. It was.
// Re-entrancy is a property of one connection, so the flag is too.
const busy = new WeakSet();
let required = null;               // fn -> argument positions worth nulling

// FINDING THE CALL, AND TAKING ONE ARGUMENT OUT OF IT.
//
// The first version matched only `fn($1, $2)` — every argument a placeholder —
// and nulled the VALUE. It found neither of the two bugs it was built for, and
// the reasons are both about the suite rather than the schema:
//
//   `SELECT outcome FROM otp_verify($1, sha256('right'))`   <- nested parens,
//        so the pattern did not match the call at all and the whole function
//        went unprobed. Thirteen call sites in `0020_identity` are this shape.
//
//   `SELECT plan_save_structure($1, $2::jsonb)`             <- matched, but the
//        FIRST such call is the fixture creating the schedule, where nulling
//        the list deletes nothing because there is nothing yet. One witness per
//        function meant the interesting states were never reached.
//
// So: a balanced scan for the call, a split on TOP-LEVEL commas, and every
// witness rather than the first. An argument that is a placeholder is nulled by
// VALUE; anything else is nulled by rewriting its TEXT to `NULL`. Both, because
// rewriting `$2` out of the SQL leaves a value bound to nothing and Postgres
// refuses the statement — «bind message supplies 2 parameters, but prepared
// statement requires 1» — which would have read as the function refusing.
export const LOOKS_LIKE_A_CALL = /^\s*SELECT\b[\s\S]{0,400}?\b([a-z][a-z0-9_]+)\s*\(/i;
const PLACEHOLDER = /^\s*\$(\d+)\s*(::\s*[A-Za-z_][A-Za-z0-9_ ]*(\[\])?)?\s*$/;

/** Split an argument list on commas that are not inside parens, brackets or a
 *  string. `make_interval(days => 5)` and `'a, b'` are one argument each. */
export function splitArgs(text) {
  const out = [];
  let depth = 0, quote = null, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) { if (text[i + 1] === quote) i++; else quote = null; }
      continue;
    }
    if (c === "'" || c === '"') { quote = c; continue; }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; }
  }
  out.push(text.slice(start));
  return out;
}

/** The first call to `fn` in `sql`, as {before, args, after}, or null. */
export function findCall(sql, fn) {
  const at = new RegExp(`\\b${fn}\\s*\\(`).exec(sql);
  if (!at) return null;
  const open = at.index + at[0].length;
  let depth = 1, quote = null, i = open;
  for (; i < sql.length && depth > 0; i++) {
    const c = sql[i];
    if (quote) { if (c === quote) { if (sql[i + 1] === quote) i++; else quote = null; } continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
  }
  if (depth !== 0) return null;                         // unbalanced: not ours to edit
  return { before: sql.slice(0, open), args: sql.slice(open, i - 1), after: sql.slice(i - 1) };
}

const note = (k) => skipped.set(k, (skipped.get(k) ?? 0) + 1);
/** Enough of a result to compare and to read. A set-returning definer can
 *  answer with the whole outbox, and a finding nobody can read is a finding
 *  nobody acts on. */
const brief = (rows) => {
  const t = JSON.stringify(rows);
  return `${rows.length} row(s) ${t.length > 120 ? `${t.slice(0, 120)}…` : t}`;
};
const silences = new Map();
const silent = (k) => silences.set(k, (silences.get(k) ?? 0) + 1);

const raw = pg.Client.prototype.query;
const rows = async (c, sql, v) => (await raw.call(c, sql, v)).rows;

/** Which argument positions of each definer are worth nulling.
 *
 * Two filters, and both are things the AUTHOR wrote down rather than things
 * this probe inferred:
 *
 *   1. NO `DEFAULT NULL`. `p_note text DEFAULT NULL` is a statement that NULL
 *      is meaningful at that position — the first version of this probe nulled
 *      every argument and immediately reported `ad_review`, whose third is
 *      exactly that: the function wrote, and writing was the correct answer.
 *      A default that is a VALUE says nothing about NULL, though, and the first
 *      version of this filter cleared those too, which took `outbox_claim` out
 *      of the population entirely. Omitting an argument and passing NULL for it
 *      are different acts. (`mokawlon-90`.)
 *
 *   2. THE BODY DOES NOT HANDLE NULL THERE. `coalesce(p_note, '')` and
 *      `p_per_window IS NOT NULL` are the same statement made in the body
 *      instead of the signature, and it has to be available there because
 *      PostgreSQL only allows TRAILING defaults — `rate_limit_take`'s
 *      `p_per_window` cannot be given one without also defaulting the
 *      `p_per_day` that the function raises on. This is the same clearance the
 *      plpgsql lint in `schema-audit` uses, and it is per-ARGUMENT rather than
 *      per-function: `verification_record_scan` coalesces `p_note` and says
 *      nothing about `p_matched`, and only `p_note` is cleared.
 *
 * What is left is "a position the author required and never considered empty",
 * which is where both of the motivating bugs were.
 */
async function probeable(c) {
  const r = await rows(c, `
    SELECT p.proname AS fn, p.prosrc AS body, p.proargnames AS names,
           coalesce(array_length(p.proargtypes, 1), 0) AS nargs, p.pronargdefaults AS ndefaults,
           pg_get_expr(p.proargdefaults, 0) AS defaults
      FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public' AND p.prosecdef`);
  const out = new Map();
  for (const x of r) {
    const names = x.names ?? [];
    const nargs = Number(x.nargs), ndefaults = Number(x.ndefaults);
    // `DEFAULT NULL` IS A STATEMENT ABOUT NULL; `DEFAULT 30` IS NOT.
    // `mokawlon-90`'s refinement, and the distinction is exact: omitting an
    // argument and passing NULL for it are different acts, and only a default
    // that IS null says the author considered the second. `outbox_claim(p_limit
    // int DEFAULT 10, p_lease interval DEFAULT interval '60 seconds')` was
    // cleared entirely by the first version — every argument defaulted, nothing
    // probed — while nothing in the repository said what it does when handed a
    // NULL limit, which is the function whose LIMIT was the subject of a
    // correction two days ago.
    const exprs = x.defaults ? splitArgs(x.defaults).map((e) => e.trim()) : [];
    const defaultIsNull = (i) => {
      const k = i - (nargs - ndefaults);
      return k >= 0 && /^NULL(\s*::.*)?$/i.test(exprs[k] ?? '');
    };
    const positions = [];
    const defaulted = new Set();
    for (let i = 0; i < nargs && i < names.length; i++) {
      const a = names[i];
      if (!a || defaultIsNull(i)) continue;
      if (i >= nargs - ndefaults) defaulted.add(i);
      const handled = new RegExp(
        `coalesce\\s*\\([^)]*\\b${a}\\b|\\b${a}\\b\\s+IS\\s+(NOT\\s+)?NULL`, 'i').test(x.body);
      if (!handled) positions.push(i);
    }
    out.set(`${x.fn}\u0000defaulted`, defaulted);
    // A function may be overloaded; keep the narrower answer, since probing a
    // position one overload defaults would be a false positive on that one.
    const prev = out.get(x.fn);
    out.set(x.fn, prev ? positions.filter((i) => prev.includes(i)) : positions);
  }
  return out;
}

/** Rows this transaction has inserted, updated or deleted. Accumulates per
 *  session rather than per transaction, so only the delta means anything — and
 *  it counts a write a later ROLLBACK discards, which is the point: the
 *  question is whether the function tried. */
/** Which tables this transaction has written to, and how much. The per-table
 *  form of `touched`, so a probe can checksum exactly what a call changed
 *  rather than every table in the schema. */
const touchedTables = async (c) => new Map((await rows(c, `
  SELECT relid::regclass::text AS t, (n_tup_ins + n_tup_upd + n_tup_del)::bigint AS n
    FROM pg_stat_xact_all_tables WHERE n_tup_ins + n_tup_upd + n_tup_del > 0`))
  .map((r) => [r.t, Number(r.n)]));

/** A checksum of the contents of `tables`. Two calls that write the same number
 *  of rows are not the same call if they write different VALUES — which is the
 *  entire difference between `property_review(…, p_run_days => NULL)` leaving a
 *  licence that never expires and `report_resolve(…, p_takedown => NULL)` doing
 *  exactly what omitting the argument does. Counting rows cannot see it. */
const contentOf = async (c, tables) => {
  const parts = [];
  for (const t of [...tables].sort()) {
    const r = await rows(c, `SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h
                               FROM ${t} x`);
    parts.push(`${t}:${r[0].h}`);
  }
  return parts.join(' ');
};

const touched = async (c) => Number((await rows(c,
  `SELECT coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::bigint AS n
     FROM pg_stat_xact_all_tables`))[0].n);

/** Does `fn` declare a DEFAULT at position `i`? (A default that is NULL never
 *  reaches here — those positions are filtered out entirely.) */
const isDefaulted = (fn, i) => required.get(`${fn}\u0000defaulted`)?.has(i) ?? false;

async function probe(client, sql, values, fn, call) {
  const parts = splitArgs(call.args);
  const positions = required.get(fn).filter((i) => i < parts.length);
  if (!positions.length) { note(`${fn}: every argument is defaulted or NULL-handled`); return; }
  probed.set(fn, (probed.get(fn) ?? 0) + positions.length);

  let opened = false;
  try {
    await rows(client, 'SAVEPOINT __nullprobe');
  } catch (e) {
    if (e.code !== '25P01') { note(`${fn}: could not open a savepoint (${e.code})`); return; }
    // Not inside a transaction. Open one for the probe and discard it; the real
    // call proceeds afterwards exactly as it would have.
    try { await rows(client, 'BEGIN'); await rows(client, 'SAVEPOINT __nullprobe'); opened = true; }
    catch { note(`${fn}: could not open a transaction`); return; }
  }
  try {
    for (const i of positions) {
      const ph = PLACEHOLDER.exec(parts[i]);
      let probeSql = sql, probeValues = values;
      if (ph) {
        const k = Number(ph[1]) - 1;
        if (k >= values.length || values[k] === null || values[k] === undefined) continue;
        probeValues = values.map((v, j) => (j === k ? null : v));
      } else {
        if (/^\s*null\s*(::|$)/i.test(parts[i])) continue;            // already NULL
        probeSql = call.before + splitArgs(call.args)
          .map((a, j) => (j === i ? ' NULL ' : a)).join(',') + call.after;
      }
      const before = await touched(client);
      let outcome = 'raised', answer = null;
      try {
        const r = await raw.call(client, probeSql, probeValues);
        outcome = 'answered'; answer = brief(r.rows);
      } catch { /* refusing is fine, and is not what is under test */ }
      await rows(client, 'ROLLBACK TO __nullprobe');
      const after = await touched(client);

      // A DEFAULTED ARGUMENT IS JUDGED AGAINST OMITTING IT, not against writing.
      // `DEFAULT 60` says «60 is the answer when the caller says nothing», and
      // the only honest reading of a NULL there is «did the caller saying
      // nothing and the caller saying NULL get the same thing». Asking "did it
      // write" instead reports every function whose job is to write:
      // `report_resolve(…, p_takedown => NULL)` and `push_quota_take(…,
      // p_by_system => NULL)` both write, and both do exactly what omitting the
      // argument does, because NULL and `false` are the same to an `IF`.
      // `property_review(…, p_run_days => NULL)` does not, and that is the one
      // worth knowing. Only a TRAILING argument can be omitted, so the rest are
      // noted rather than guessed at. (The distinction between `DEFAULT NULL`
      // and `DEFAULT <value>` is `mokawlon-90`'s; this is what it turned into.)
      if (isDefaulted(fn, i)) {
        if (i !== parts.length - 1) { note(`${fn}: argument ${i + 1} is defaulted but not last`); continue; }
        // Re-run the NULL variant to checksum WHAT it wrote, not just how much.
        const nullTables = await (async () => {
          const b = await touchedTables(client);
          try { await raw.call(client, probeSql, probeValues); } catch { /* noted above */ }
          const a = await touchedTables(client);
          const changed = [...a.keys()].filter((t) => a.get(t) !== (b.get(t) ?? 0));
          const h = await contentOf(client, changed);
          await rows(client, 'ROLLBACK TO __nullprobe');
          return { changed, h };
        })();
        const without = call.before + parts.slice(0, i).join(',') + call.after;
        const beforeB = await touched(client);
        let outcomeB = 'raised', answerB = null;
        try {
          const r = await raw.call(client, without, values);
          outcomeB = 'answered'; answerB = brief(r.rows);
        } catch { /* same */ }
        const omitHash = await contentOf(client, nullTables.changed);
        await rows(client, 'ROLLBACK TO __nullprobe');
        const afterB = await touched(client);
        if (outcome === 'answered' && nullTables.h !== omitHash) {
          const key = `${fn}: argument ${i + 1} is DEFAULTed, and passing NULL WRITES SOMETHING `
            + `DIFFERENT from omitting it (${nullTables.changed.join(', ')})`;
          if (!findings.includes(key)) findings.push(key);
          continue;
        }
        // A RAISE IS NOT A DIVERGENCE, IT IS A LOUDER ANSWER. `app_batch` makes
        // `outbox_claim(NULL)` raise rather than fall back to the default, and
        // that is the decision this repository keeps making: a caller who
        // supplied NULL where a batch size goes has a bug, and substituting 10
        // for it hides the bug. Requiring NULL to EQUAL omission would report
        // all four batch functions for being careful. What is left is the case
        // that matters — NULL quietly answered, and answered differently.
        if (outcome === 'answered'
            && (outcome !== outcomeB || answer !== answerB || after - before !== afterB - beforeB)) {
          const key = `${fn}: argument ${i + 1} is DEFAULTed, and passing NULL is not the same `
            + `as omitting it — NULL: ${outcome} ${answer}; omitted: ${outcomeB} ${answerB}`;
          if (!findings.includes(key)) findings.push(key);
        }
        continue;
      }
      // ANSWERED AND WROTE. A call that RAISED also shows a delta — the counter
      // records the attempt, which is the property that makes it useful — but
      // PostgreSQL rolls the statement back atomically, so nothing survives.
      // `complaint_register` is the witness: with a NULL category it raises
      // 23502 having already taken a number from `complaint_counters`, and the
      // number is not burned. Measured, because the REGA register is required
      // to be gapless and nothing asserted that across a FAILED registration.
      // That assertion now lives in `0130_complaints.test.mjs` rather than only
      // in this comment.
      if (outcome === 'answered' && after !== before) {
        const key = `${fn}: required argument ${i + 1} set to NULL — `
          + `answered, and changed ${after - before} row(s)`;
        if (!findings.includes(key)) findings.push(key);
      }
    }
  } catch (e) {
    note(`${fn}: probe aborted (${e.code ?? e.message})`);
  } finally {
    try {
      await rows(client, 'ROLLBACK TO __nullprobe');
      await rows(client, opened ? 'ROLLBACK' : 'RELEASE SAVEPOINT __nullprobe');
    } catch { /* the caller's transaction is its own affair */ }
  }
}

pg.Client.prototype.query = function query(sql, values, cb) {
  // COUNTED, NOT SILENT. Every failure INSIDE `probe()` notes and every skip
  // before it used to be silent — four notes against four silences, so the
  // floor could catch a collapse from 40 to 0 and could not see 40 that should
  // have been 43. (`mokawlon-90`, who measured the denominator: ten call sites
  // across six functions arrived with no values array, and three functions were
  // reachable ONLY that way — including `outbox_claim`.)
  if (typeof sql !== 'string' || typeof cb === 'function') { silent('not a plain text query'); return raw.apply(this, arguments); }
  if (busy.has(this)) { silent('a probe was already running on this connection'); return raw.apply(this, arguments); }
  if (!LOOKS_LIKE_A_CALL.test(sql)) return raw.apply(this, arguments);
  // `undefined` MEANS NO ARGUMENTS, NOT «CANNOT PROBE». `client.query(sql)` is
  // how the suite calls anything whose arguments are literals, and the
  // text-nulling route was built for exactly those: `outbox_claim(50, interval
  // '5 min')` rewrites to `outbox_claim(NULL, …)` perfectly well. Requiring an
  // array threw those calls away before the capability that handles them.
  if (values !== undefined && !Array.isArray(values)) { silent('values is neither an array nor absent'); return raw.apply(this, arguments); }
  const vals = values ?? [];
  busy.add(this);
  return (async () => {
    if (required === null) {
      try { required = await probeable(this); }
      catch (e) { note(`could not read the catalogue (${e.code})`); required = new Map(); }
    }
    // EVERY WITNESS, not the first. The first call to a function is often the
    // one that builds the state the later ones act on, and nulling an argument
    // against an empty table writes nothing whatever the function does.
    let seen = false;
    for (const fn of required.keys()) {
      const call = findCall(sql, fn);
      if (call) {
        seen = true; matched.add(fn);
        try { await probe(this, sql, vals, fn, call); }
        catch (e) { note(`${fn}: probe threw (${e.code ?? e.message})`); }
        break;
      }
    }
    // A CALL THE PRE-FILTER RECOGNISED AND THE SCAN DID NOT. Without this,
    // `outbox_ack` disappeared from both the probed list and the skipped one —
    // present in neither, and therefore invisible. `mokawlon-90` found the
    // absence and could not explain it, which is the point: a probe that did
    // not run must say so, or its silence reads as a pass. This is the floor's
    // question asked per call instead of per suite.
    if (!seen) note(`${LOOKS_LIKE_A_CALL.exec(sql)?.[1] ?? '?'}: recognised as a call, `
      + 'but no definer of that name — probably not a definer at all');
  })().catch(() => {}).finally(() => { busy.delete(this); })
    .then(() => raw.apply(this, arguments));
};

process.on('exit', () => {
  const tried = [...probed.keys()];
  // ALWAYS A LINE, even from a file that called no definer and even when the
  // recogniser matched nothing. Returning early here made the two
  // indistinguishable downstream: breaking the pattern produced no lines at
  // all, and the floor then reported «the hook did not load», which is a
  // different fault with a different fix. A message that points away from the
  // cause is the thing this file exists to stop.
  const quiet = !tried.length && !skipped.size;
  const out = [];
  if (findings.length) {
    out.push('', 'ONE NULL AMONG VALID ARGUMENTS — these definers WROTE:',
      ...findings.map((f) => `  ${f}`), '',
      'A caller who supplied one fewer value than it meant to changed the database.',
      'This is the class that produced the login bypass and the schedule wipe.');
  }
  // NO SILENT CAP, and a floor under it: a probe that watched nothing looks
  // exactly like a probe that found nothing, which is the state the plpgsql
  // lint shipped in and had its green read as coverage.
  const unprobed = [...matched].filter((f) => !probed.has(f)).sort();
  out.push('', `null-probe: ${matched.size} definer calls recognised, ${tried.length} probed, `
    + `${[...probed.values()].reduce((a, b) => a + b, 0)} argument positions nulled.`,
    `  ${tried.sort().join(' ')}`);
  // RECOGNISED AND NOT PROBED IS ITS OWN LINE. Every one of these is a function
  // the recogniser found and then did not test, and the reason is in the skip
  // list below — «every argument is defaulted or NULL-handled» is the common
  // and correct one. It is printed separately because `mokawlon-90` found
  // `outbox_ack` in neither list and could not say why, and a function that is
  // in no list at all is the one shape this report must not have.
  if (unprobed.length) out.push(`  recognised, not probed: ${unprobed.join(' ')}`);
  // 40 WITH A DENOMINATOR. These are the calls that never reached the
  // recogniser at all, which is the one number the floor above cannot see.
  if (silences.size) {
    out.push('  never reached the recogniser:');
    for (const [why, n] of [...silences].sort((a, b) => b[1] - a[1])) out.push(`    ${n}x  ${why}`);
  }
  if (skipped.size) {
    out.push('  not probed:');
    for (const [why, n] of [...skipped].sort((a, b) => b[1] - a[1])) out.push(`    ${n}x  ${why}`);
  }
  // NO RUNTIME FLOOR HERE, and the reason is worth the line: `node --test`
  // gives each test FILE its own process, so this handler runs once per file
  // and can only ever see that file's calls. A floor of twelve fired in all
  // twenty-seven of them. The question a floor answers — "is the pattern still
  // matching the calls this suite makes" — is answered statically instead, in
  // `test/null-probe.test.mjs`, which greps the suite for definer call sites
  // and requires this module's own regex to match them. Same question, no
  // dependence on how many files happened to run.
  if (!quiet) console.log(out.join('\n'));
  // ONE LINE PER PROCESS, because `node --test` gives each test FILE its own,
  // and "did the probe reach anything" is a question about the whole run. The
  // floor is checked by `null-probe-floor.mjs`, which the `test` script runs
  // after the suite whatever the suite's exit code — see the script for why
  // that is a `;` and not an `&&`.
  if (process.env.MK_PROBE_LOG) {
    try {
      appendFileSync(process.env.MK_PROBE_LOG,
        JSON.stringify({ fns: tried, matched: [...matched], findings }) + '\n');
    } catch { /* the report is a nicety; the findings above already failed */ }
  }
  if (findings.length) process.exitCode = 1;
});
