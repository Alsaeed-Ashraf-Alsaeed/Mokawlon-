// منصة مقاولون — record what each applied migration actually said.
//
// Run by `npm run migrate` itself, so recording follows MIGRATING rather than
// the environment.
//
// It used to be a separate line in `dev-up.sh`, which meant only developer
// laptops and CI recorded anything — and those are precisely the two
// environments the freeze rule says do not need it. Its words: in-place
// editing is survivable "while every database is one ./sql/dev-up.sh away from
// being rebuilt from empty, and is data corruption once one of them holds the
// only copy of anything." The db box will hold the only copy. It is the one
// database that cannot be rebuilt to settle a disagreement, and it was the one
// the checksum would never have been recorded on. (`mokawlon-40`.)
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
// No default: a URL guessed here was `mk-pg`, and this script WRITES. `npm run
// migrate` is how it runs, and node-pg-migrate has already required the variable.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required: this never guesses a database');
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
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
