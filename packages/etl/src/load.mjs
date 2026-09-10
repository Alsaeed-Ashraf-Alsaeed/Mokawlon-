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
import { EXPORT_DIR } from './verifiers.mjs';

const which = process.argv[2];
const COMMIT = process.argv.includes('--commit');
if (!which) { console.error('usage: node src/load.mjs <loader> [--commit]'); process.exit(2); }

const mod = await import(`./load/${which}.mjs`);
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

  const { rows: [run] } = await sql.query(
    `INSERT INTO migration_runs (collection) VALUES ($1) RETURNING id`, [mod.source]);
  log(`\n${which}: ${mod.source} → ${mod.targets.join(', ')}   run ${run.id.slice(0, 8)}`);

  const t0 = Date.now();
  const r = await mod.run({ sql, dir: EXPORT_DIR, runId: run.id, log });
  const notes = [...(r.flags ?? new Map())].map(([k, n]) => `${k}=${n}`).join(' ');

  await sql.query(
    `UPDATE migration_runs
        SET finished_at = now(), source_rows = $2, loaded_rows = $3,
            quarantined = $4, notes = $5
      WHERE id = $1`,
    [run.id, r.sourceRows, r.loaded, r.quarantined, `flags: ${notes || 'none'}`]);

  log(`  ${r.sourceRows} source → ${r.loaded} loaded + ${r.quarantined} quarantined` +
      `  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  ok = true;
} catch (e) {
  console.error(`\nFAILED: ${e.message}`);
  if (e.detail) console.error(`  ${e.detail}`);
} finally {
  // A dry run rolls back even on success — that is what makes it dry.
  await sql.query(ok && COMMIT ? 'COMMIT' : 'ROLLBACK');
  log(ok && COMMIT ? '  COMMITTED' : (ok ? '  rolled back (dry run — pass --commit to keep it)' : '  rolled back'));
  await sql.end();
  process.exit(ok ? 0 : 1);
}
