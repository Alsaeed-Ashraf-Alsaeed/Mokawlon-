// منصة مقاولون — run a loader, in a transaction, and refuse to leave it
// half-done.
//
//   node src/load.mjs accounts            # dry run: loads, reports, rolls back
//   node src/load.mjs accounts --commit   # keeps it
//
// Dry by default, following `backend/tools/migrate_reviews.js:15`. A migration you can
// run and inspect without deciding anything is a migration you will run before
// you decide, which is the point.
//
// The whole loader is ONE transaction. `migration_runs_check` is
// `source_rows = loaded_rows + quarantined`, so closing the run asserts that
// every source row was either loaded or explicitly parked — and because that
// CHECK is inside the same transaction, a loader that lost rows cannot commit.
// The arithmetic is the gate, not the log line.
import { sweepExpired } from './sweep.mjs';
import pg from 'pg';
import { EXPORT_DIR, DB_VERIFIERS, manifest } from './verifiers.mjs';

// Several loaders, one transaction. The plan groups them that way — steps 1-4
// together, 5-10 together — because a half-migrated contractor is worse than
// none: a profile row with no trades appears in the directory and matches no
// filter. Either the whole group lands or none of it does.
import { cataloguePairsExist } from './verifiers.mjs';
import { refuseNonstandardStrings } from '../../core/src/connection.ts';

const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const COMMIT = process.argv.includes('--commit');
if (!names.length) { console.error('usage: node src/load.mjs <loader…> [--commit]'); process.exit(2); }

const mods = [];
for (const n of names) mods.push(await import(`./load/${n}.mjs`));
// A loader that declares `after` must not run before what it names. Stated in
// the loader rather than in the caller, so the order cannot be got wrong by
// typing the arguments in a different sequence.
const done = new Set();
for (const m of mods) {
  for (const need of m.after ?? []) {
    if (!done.has(need)) {
      console.error(`${m.id} must run after ${need}, which is not in this run`);
      process.exit(2);
    }
  }
  done.add(m.id);
}
// No default: a URL guessed here was `mk-pg`, and the loader WRITES — a run with the
// variable forgotten loaded into a database nobody had offered.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required: the loader never guesses a database');
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
// STANDARD STRINGS ON, OR NO LOAD (the review of W-7c, N1): the schema's functions are parsed under this session's
// settings, and the load writes what they compute — parse_loose_price feeds a generated column — which with the
// setting off would be computed wrong and say nothing. Core's check, the one the API, the website and the worker make.
{
  const { rows: [s] } = await sql.query(`SELECT current_user AS who, current_setting('standard_conforming_strings') AS v,
    (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS source, current_database() AS db`);
  try { refuseNonstandardStrings(s.v, { role: s.who, source: s.source, database: s.db, act: 'load' }); }
  catch (err) { console.error(`refusing to load: ${err.message}`); await sql.end(); process.exit(2); }
}

const log = (s) => console.log(s);
let ok = false;
// The export's own record of what it exported, counted against Firestore's
// server-side count at export time. Read once: it is the denominator for every
// loader, and no loader may influence it.
const mf = manifest(EXPORT_DIR);

// Which loaders actually completed in this run.
//
// A verifier that finds its table empty has two very different situations to
// tell apart: the loader that fills it has not gone yet — a partial run, and a
// legitimate skip — or it HAS gone and the table is still empty, which is the
// finding. `L17` opened with `if (!n.n) return skipped`, and an empty
// `legacy_slugs` is the exact catastrophe that verifier exists for: every
// published address 404ing on day one, reported as "not applicable".
//
// Same shape as the target check that could skip itself. A skip looks like a
// pass. (`mokawlon-90`, who also pointed out that `if (!count) return skipped`
// is the natural first line of ANY of these, so the inversion is available
// everywhere rather than in one place.)
const ran = new Set();

/** Total rows across a loader's target tables, read from the database. */
async function countTargets(sql, targets) {
  let n = 0;
  for (const t of targets) {
    const { rows: [c] } = await sql.query(`SELECT count(*)::int n FROM ${t}`);
    n += c.n;
  }
  return n;
}

// THE CATALOGUE PAIRS, BEFORE A SINGLE INSERT (batch 21, `mokawlon-a0`).
//
// `listings` and `properties` carry VALIDATED composite foreign keys whose values come
// verbatim from the export, and this file runs everything in ONE transaction with no per-row
// savepoint — so a pair today's catalogue does not list does not quarantine a row, it aborts
// the whole load at whatever row it reaches, after however long it has been running, with
// nothing written. Asking first costs three queries and turns that into a list somebody reads.
//
// It runs HERE as well as in `verify.mjs` because a load can be started without running the
// verifier, and the failure it prevents is measured in hours.
if (mods.some((m) => ['listings', 'properties'].includes(m.id))) {
  const pairs = await cataloguePairsExist.run({ dir: EXPORT_DIR, sql });
  if (pairs.skipped || !pairs.ok) {
    log(`\nC1 ${pairs.skipped ? 'could not run' : 'FAILED'}: ${cataloguePairsExist.name}`);
    for (const d of pairs.detail ?? []) log(`   ${d}`);
    log('\nREFUSING TO START. Nothing has been written.');
    await sql.end();
    process.exit(1);
  }
}

try {
  await sql.query('BEGIN');
  // `app_is_etl()` is the owner login AND this declaration — neither half is
  // sufficient, which is what 032fd57 fixed. The triggers that let a phoneless
  // account load, and a legacy review exist, both key on it.
  // AND THE THIRD PARAMETER IS `is_local`, SO THE SCOPE IS THIS TRANSACTION —
  // which makes the load-bearing property "one transaction wraps every loader",
  // not "this line exists" (`mokawlon-2f`). It holds because `BEGIN` is above,
  // the loaders run on this same handle, and the single COMMIT-or-ROLLBACK is at
  // the end of the file. Anything that later gives a loader its own transaction
  // — a per-collection commit for resumability, a retry that reopens, a dry-run
  // arm that commits early — takes the role away from every `SECURITY DEFINER`
  // door without touching this line. The first symptom was to be
  // `42501 drafting the schedule belongs to the customer` on the first plan
  // loaded, at cutover: `plans.mjs` was the only loader that called such a door,
  // and it went with the payment plan (pathwalk D5a). Every loader left does
  // plain owner INSERTs and would not notice, so the trap is unarmed, not gone:
  // the next loader that calls a door re-arms it.
  //
  // The same trap is already recorded one level down in this migration: a
  // `SET LOCAL` outside a transaction meant a test about the ETL ran as an
  // ordinary owner session, which is one of the findings behind schema-audit's
  // rule about a test that cannot occupy the position it asserts about. The
  // declaration was there; the scope was not.
  await sql.query("SELECT set_config('app.role','etl',true)");

  for (const mod of mods) {
    const { rows: [run] } = await sql.query(
      `INSERT INTO migration_runs (collection) VALUES ($1) RETURNING id`, [mod.source]);
    log(`\n${mod.id}: ${mod.source} → ${mod.targets.join(', ')}`);

    // A DERIVED loader reads no export collection — `legacy-slugs` projects
    // addresses out of rows other loaders wrote. It has no source documents to
    // count and writes no identity-map rows, so neither of the two independent
    // measurements above applies to it. The runner counts its target tables
    // instead, before and after, which is the same principle: the number of
    // record comes from the database, not from the loader.
    const before = mod.derived ? await countTargets(sql, mod.targets) : 0;
    const t0 = Date.now();
    const r = await mod.run({ sql, dir: EXPORT_DIR, runId: run.id, log });
    const notes = [...(r.flags ?? new Map())].map(([k, n]) => `${k}=${n}`).join(' ');

    // COUNT WHAT LANDED. Do not take the loader's word for it.
    //
    // `migration_runs_check` is the strongest control in this pipeline and it
    // was checking a number the thing being checked reported about itself.
    // `contractors` returned `docs.length - quarantined`, which satisfies the
    // CHECK for every possible input; `accounts` counted honestly; both were
    // trusted identically. With a dozen loaders still to come, that is not
    // where the gate should rest.
    //
    // So every loader writes one `migration_id_map` row per source document it
    // loaded, and the runner counts them here — from a table the loader wrote
    // but did not get to summarise. A self-report that disagrees with what
    // actually landed is a bug worth seeing rather than papering over, so the
    // mismatch refuses the run rather than silently preferring one number.
    //
    // This makes the tautology unwritable rather than merely detectable, which
    // is the difference between the `USING (true)` allowlist and remembering
    // not to write `USING (true)`. (`mokawlon-40`, who also named the habit:
    // ask what would make this unwritable, not only what makes it right.)
    const { rows: [mapped] } = await sql.query(
      'SELECT count(*)::int n FROM migration_id_map WHERE run_id = $1', [run.id]);
    const landed = mod.derived
      ? { n: (await countTargets(sql, mod.targets)) - before }
      : mapped;
    if (landed.n !== r.loaded) {
      throw new Error(
        `${mod.id} reported ${r.loaded} loaded but wrote ${landed.n} identity-map rows.\n` +
        '  Either the loader is miscounting, or it loaded something it did not map.\n' +
        '  Both are bugs; neither is a number to write into migration_runs.');
    }

    // AND COUNT WHAT WAS THERE. The fix above left the other operands alone.
    //
    // `source_rows = loaded_rows + quarantined` has three terms. Making
    // `loaded` independent killed the tautology in one and left it living in
    // the other two. `sourceRows` was `docs.length` — the length of whatever
    // the loader chose to read, so `contractors` filtering to `wasCustomer ===
    // false` made `2521 = 2518 + 3` balance regardless of what the filter
    // dropped, and five documents matching neither branch of a strict equality
    // were on neither side of the equation. (`mokawlon-3a`.)
    //
    // The denominator now comes from the export manifest, written by the
    // exporter against Firestore's own server-side count. A loader declares
    // WHICH collections it consumes; it does not get to say how many documents
    // are in them.
    const consumed = mod.sources ?? [mod.source];
    // A derived loader's denominator is what it derived, and the runner has just
    // measured that as `landed`. Asserting it against a manifest would be
    // asserting it against collections it never read.
    // A DERIVED loader declares `denominator({ sql })`, and the runner calls it.
    //
    // This read `mod.derived ? r.sourceRows`, which made the comparison below
    // `r.sourceRows !== r.sourceRows` — a check that cannot fail, three lines
    // above the message saying a loader may not choose its own denominator.
    // Reproduced: a loader with an injected `continue` dropping every second
    // address reported `sourceRows=5 loaded=5` from ten, and both controls
    // passed. The row-delta cross-check cannot see it either, because the drop
    // is upstream of both numbers.
    //
    // `ADDRESSES` is SQL, so the denominator is computable by Postgres over the
    // union of those queries — independent of the JS loop that produces the
    // numerator, which keeps the rule intact rather than exempting the one
    // loader from it. (`mokawlon-40`, three rounds running.)
    const inSource = mod.derived
      ? await (async () => {
          if (typeof mod.denominator !== 'function') {
            throw new Error(
              `${mod.id} is derived and does not export denominator({ sql }).\n` +
              '  A derived loader has no manifest to check against, so it must offer an\n' +
              '  independent count — computed from the same source its rows come from,\n' +
              '  not from the loop that produced them.');
          }
          return mod.denominator({ sql });
        })()
      : consumed.reduce((n, c) => {
      const entry = mf.collections[c];
      if (!entry) {
        throw new Error(
          `${mod.id} declares source '${c}', which is not in the export manifest.`);
      }
      return n + entry.count;
    }, 0);
    if (inSource !== r.sourceRows) {
      throw new Error(
        `${mod.id} reported ${r.sourceRows} source rows; the manifest says ` +
        `${inSource} across ${consumed.join(' + ')}.\n` +
        '  A loader may not choose its own denominator. If it legitimately reads\n' +
        '  only part of a collection, the rest still has to be accounted for:\n' +
        '  record it with q.expected() rather than filtering it away.');
    }

    // A loader may not map an entity it did not declare.
    //
    // `covers` is loader-level, so a loader writing two entities satisfies the
    // coverage test with a verifier for one of them: `requests` carried unchecked
    // application prices behind `covers: ['requests']`, and `chats` carried
    // unverified message bodies behind `covers: ['chats']`. Fixing each instance
    // leaves the third to arrive the same way. (`mokawlon-40`.)
    //
    // So entities are declared, `loaders.test.mjs` requires a verifier for each,
    // and this refuses a write that was never declared — the half that stops the
    // declaration quietly falling behind the code.
    const { rows: wrote } = await sql.query(
      'SELECT DISTINCT entity FROM migration_id_map WHERE run_id = $1', [run.id]);
    const declared = new Set(mod.entities ?? []);
    const undeclared = wrote.map((w) => w.entity).filter((e) => !declared.has(e));
    if (undeclared.length) {
      throw new Error(
        `${mod.id} mapped ${undeclared.join(', ')} without declaring it in `
        + '`entities`.\n'
        + '  An undeclared entity is one nothing is required to verify.');
    }

    // And the third term, from the register rather than a counter in memory.
    // `migration_quarantine` is the same kind of table as `migration_id_map` —
    // written by the loader, summarised by nobody — and until now it was the
    // one the CHECK trusted a self-report about. A run could close saying five
    // documents were parked with nothing parked. (`mokawlon-90`, who tried it.)
    const { rows: [parked] } = await sql.query(
      `SELECT count(*) FILTER (WHERE kind = 'blocked')::int  AS blocked,
              count(*) FILTER (WHERE kind = 'expected')::int AS expected
         FROM migration_quarantine
        WHERE run_id = $1 AND counts_as_document`, [run.id]);
    const parkedTotal = parked.blocked + parked.expected;
    if (parkedTotal !== r.quarantined) {
      throw new Error(
        `${mod.id} reported ${r.quarantined} quarantined but wrote ${parkedTotal} ` +
        'register rows that count as documents.\n' +
        '  Part-of-document rows are excluded from both sides by ' +
        '`counts_as_document`, not by a `#` in the path.');
    }


    await sql.query(
      `UPDATE migration_runs
          SET finished_at = now(), source_rows = $2, loaded_rows = $3,
              quarantined = $4, notes = $5
        WHERE id = $1`,
      [run.id, inSource, landed.n, parkedTotal, `flags: ${notes || 'none'}`]);

    // The two kinds separately. "556 quarantined" reads as a disaster when
    // three rows need a person and 553 are the data being correct.
    log(`  ${inSource} source → ${landed.n} loaded + ${parked.blocked} blocked` +
        (parked.expected ? ` + ${parked.expected} expected` : '') +
        `  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      // This loader completed. A verifier finding its table empty can now tell
      // "not loaded yet" from "loaded, and empty".
      ran.add(mod.id);
  }
  ok = true;
} catch (e) {
  console.error(`\nFAILED: ${e.message}`);
  if (e.detail) console.error(`  ${e.detail}`);
} finally {
  // A dry run must test what a commit would, and it did not.
  //
  // The photo floor on `properties` and `listings` is a CONSTRAINT trigger
  // with `DEFERRABLE INITIALLY DEFERRED`, so it fires at COMMIT — and a
  // ROLLBACK skips it. So a dry run could report every advertisement loaded
  // cleanly and the same load could fail the moment somebody typed --commit.
  // Forcing the deferred checks first means the dry run either fails or is
  // worth trusting.
  // The three expiry sweeps, once, on what was loaded (`sweep.mjs` says why: a board's
  // partial index keeps every expired-but-active row until a sweep retires it).
  if (ok) {
    try {
      const retired = await sweepExpired(sql);
      log(`  swept: ${Object.entries(retired).map(([fn, n]) => `${fn} ${n}`).join(', ')}`);
    } catch (e) {
      ok = false;
      console.error(`\nFAILED at the expiry sweeps: ${e.message}`);
    }
  }
  if (ok) {
    try { await sql.query('SET CONSTRAINTS ALL IMMEDIATE'); }
    catch (e) {
      ok = false;
      console.error(`\nFAILED at the deferred constraints: ${e.message}`);
      if (e.detail) console.error(`  ${e.detail}`);
    }
  }

  // And the fidelity checks, INSIDE the transaction, before it is decided.
  //
  // Without this a dry run proved: the loader finished, the arithmetic held,
  // the runner's independent count agreed, and no constraint — immediate or
  // deferred — was violated. It did NOT prove that the loaded rows match the
  // documents they came from, because L1 and L2 live in `verify.mjs` and
  // `verify.mjs` runs against a database that has already been committed to.
  //
  // So the order was: dry run looks clean, type --commit, run the verifiers,
  // discover the rows are wrong — now committed. Resumability makes that
  // recoverable rather than fatal, and it is still backwards for the one thing
  // a dry run exists to do. The verifiers take `{ sql }` and the transaction's
  // own client is right here, so they see the uncommitted rows on the same
  // connection. (`mokawlon-40`.)
  if (ok) {
    console.log('\n  verifying, inside the transaction:');
    for (const v of DB_VERIFIERS) {
      let r;
      try { r = await v.run({ sql, dir: EXPORT_DIR, ran }); }
      catch (e) { r = { ok: false, detail: [`threw: ${e.message}`] }; }
      const state = r.skipped ? 'SKIP' : (r.ok ? 'ok  ' : 'FAIL');
      const counts = r.counts ? Object.entries(r.counts).map(([k, n]) => `${k}=${n}`).join(' ') : '';
      console.log(`  ${state} ${v.id.padEnd(3)} ${v.name.padEnd(52)} ${counts}`);
      for (const d of r.detail ?? []) console.log(`         ${d}`);
      // A skip is not a failure here: L2 legitimately skips when this run
      // loaded no contractors. A FAIL is, and it stops the commit.
      if (!r.ok && !r.skipped) ok = false;
    }
    if (!ok) console.error('\n  the rows do not match their source; refusing to commit');
  }
  // A dry run rolls back even on success — that is what makes it dry.
  await sql.query(ok && COMMIT ? 'COMMIT' : 'ROLLBACK');
  log(ok && COMMIT ? '  COMMITTED' : (ok ? '  rolled back (dry run — pass --commit to keep it)' : '  rolled back'));
  await sql.end();
  process.exit(ok ? 0 : 1);
}
