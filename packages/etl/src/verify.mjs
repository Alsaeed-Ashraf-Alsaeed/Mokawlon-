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

let failed = 0;
for (const v of ALL) {
  let r;
  // A verifier that throws must not be mistaken for one that passed, and must
  // not stop the others — the whole list is more useful than the first failure.
  try { r = await v.run({ dir: EXPORT_DIR, sql }); }
  catch (e) { r = { ok: false, detail: [`threw: ${e.message}`] }; }
  const mark = r.ok ? 'ok  ' : 'FAIL';
  const counts = r.counts ? Object.entries(r.counts).map(([k, n]) => `${k}=${n}`).join(' ') : '';
  console.log(`${mark} ${v.id.padEnd(3)} ${v.name.padEnd(58)} ${counts}`);
  for (const d of r.detail ?? []) console.log(`       ${d}`);
  if (!r.ok) failed++;
}
await sql?.end();
console.log(`\n${ALL.length - failed}/${ALL.length} passed`);
process.exit(failed ? 1 : 0);
