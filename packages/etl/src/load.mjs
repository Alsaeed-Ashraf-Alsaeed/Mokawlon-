// منصة مقاولون — run a loader, in a transaction, and refuse to leave it
// half-done.
//
//   node src/load.mjs accounts            # dry run: loads, reports, rolls back
//   node src/load.mjs accounts --commit   # keeps it
//
// Dry by default, following `tools/migrate_reviews.js:15`. A migration you can
// run and inspect without deciding anything is a migration you will run before
// you decide, which is the point.
//
// The whole loader is ONE transaction. `migration_runs_check` is
// `source_rows = loaded_rows + quarantined`, so closing the run asserts that
// every source row was either loaded or explicitly parked — and because that
// CHECK is inside the same transaction, a loader that lost rows cannot commit.
// The arithmetic is the gate, not the log line.
import pg from 'pg';
import { EXPORT_DIR, DB_VERIFIERS } from './verifiers.mjs';

// Several loaders, one transaction. The plan groups them that way — steps 1-4
// together, 5-10 together — because a half-migrated contractor is worse than
// none: a profile row with no trades appears in the directory and matches no
// filter. Either the whole group lands or none of it does.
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
const sql = new pg.Client({
  connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon',
});
await sql.connect();

const log = (s) => console.log(s);
let ok = false;
try {
  await sql.query('BEGIN');
  // `app_is_etl()` is the owner login AND this declaration — neither half is
  // sufficient, which is what 032fd57 fixed. The triggers that let a phoneless
  // account load, and a legacy review exist, both key on it.
  await sql.query("SELECT set_config('app.role','etl',true)");

  for (const mod of mods) {
    const { rows: [run] } = await sql.query(
      `INSERT INTO migration_runs (collection) VALUES ($1) RETURNING id`, [mod.source]);
    log(`\n${mod.id}: ${mod.source} → ${mod.targets.join(', ')}`);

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
    const { rows: [landed] } = await sql.query(
      'SELECT count(*)::int n FROM migration_id_map WHERE run_id = $1', [run.id]);
    if (landed.n !== r.loaded) {
      throw new Error(
        `${mod.id} reported ${r.loaded} loaded but wrote ${landed.n} identity-map rows.\n` +
        '  Either the loader is miscounting, or it loaded something it did not map.\n' +
        '  Both are bugs; neither is a number to write into migration_runs.');
    }

    await sql.query(
      `UPDATE migration_runs
          SET finished_at = now(), source_rows = $2, loaded_rows = $3,
              quarantined = $4, notes = $5
        WHERE id = $1`,
      [run.id, r.sourceRows, r.loaded, r.quarantined, `flags: ${notes || 'none'}`]);

    log(`  ${r.sourceRows} source → ${r.loaded} loaded + ${r.quarantined} quarantined` +
        `  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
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
      try { r = await v.run({ sql, dir: EXPORT_DIR }); }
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
