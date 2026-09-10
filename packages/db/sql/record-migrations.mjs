// منصة مقاولون — record what each applied migration actually said.
//
// Run by `dev-up.sh` after the migrations, and by any deploy that runs them.
// `ON CONFLICT DO NOTHING` is the entire mechanism: a hash is written the
// first time a migration is applied and never updated, so a database that ran
// an older version of a file keeps the old hash and `schema-audit` can name it.
//
// Updating instead would make every run agree with itself, which is the
// failure this exists to prevent.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, '../migrations');
const sql = new pg.Client({
  connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon',
});
await sql.connect();

const { rows: applied } = await sql.query('SELECT name FROM pgmigrations');
const names = new Set(applied.map((r) => r.name));
let recorded = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.sql'))) {
  const name = file.replace(/\.sql$/, '');
  if (!names.has(name)) continue;
  const hash = createHash('sha256').update(readFileSync(join(DIR, file))).digest();
  const { rowCount } = await sql.query(
    `INSERT INTO migration_files (name, sha256) VALUES ($1, $2)
     ON CONFLICT (name) DO NOTHING`, [name, hash]);
  recorded += rowCount;
}
process.stderr.write(`==> recorded ${recorded} migration checksum(s)\n`);
await sql.end();
