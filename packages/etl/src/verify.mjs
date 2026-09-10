// منصة مقاولون — run every verifier and refuse to be quiet about a failure.
//
//   node src/verify.mjs
//
// Exit 1 on any failure, so this is usable as the ETL's own gate rather than
// as something a person reads and interprets.
import pg from 'pg';
import { ALL, EXPORT_DIR } from './verifiers.mjs';

const url = process.env.DATABASE_URL;
let sql = null;
if (url) { sql = new pg.Client({ connectionString: url }); await sql.connect(); }
else process.stderr.write('no DATABASE_URL: running export-side checks only\n\n');

// Three states, not two. A check that could not run has not passed, and
// counting only `!ok` is how `5/5 passed` was printed above a check that never
// touched a database. `--export-only` is the one way to say a skip is expected,
// and it has to be typed.
const EXPORT_ONLY = process.argv.includes('--export-only');
let failed = 0, skipped = 0;
for (const v of ALL) {
  let r;
  // A verifier that throws must not be mistaken for one that passed, and must
  // not stop the others — the whole list is more useful than the first failure.
  try { r = await v.run({ dir: EXPORT_DIR, sql }); }
  catch (e) { r = { ok: false, detail: [`threw: ${e.message}`] }; }
  const state = r.skipped ? 'SKIP' : (r.ok ? 'ok  ' : 'FAIL');
  const counts = r.counts ? Object.entries(r.counts).map(([k, n]) => `${k}=${n}`).join(' ') : '';
  console.log(`${state} ${v.id.padEnd(3)} ${v.name.padEnd(58)} ${counts}`);
  for (const d of r.detail ?? []) console.log(`       ${d}`);
  if (r.skipped) skipped++;
  else if (!r.ok) failed++;
}
await sql?.end();
console.log(`\n${ALL.length - failed - skipped} passed, ${failed} failed, ${skipped} skipped`);
if (skipped && !EXPORT_ONLY) {
  console.log(`\nREFUSING: ${skipped} check(s) did not run. A load must not be accepted on`);
  console.log('a report that has holes in it. Set DATABASE_URL, or pass --export-only to');
  console.log('say out loud that this run is not deciding whether a load is good.');
}
process.exit(failed || (skipped && !EXPORT_ONLY) ? 1 : 0);
