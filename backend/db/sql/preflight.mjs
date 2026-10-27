// منصة مقاولون — refuse to migrate unless standard_conforming_strings is on (the review of N1, F2).
//
// Run by `npm run migrate` itself, before node-pg-migrate, so every path that migrates — dev-up.sh, the pre-push hook's
// database build, an operator by hand — asks first. A migration parses its string constants when it runs, under the
// migrating session's settings, and stores what it parsed for good: a view's constants, a CHECK, a DEFAULT, a generated
// column, an index expression, a policy. With the setting off '\d' is stored as 'd' and nothing errors — measured by the
// reviewer: a "digits only" CHECK made so accepted 'ddd'. The API, the website, the worker and the loader refuse the
// setting at start (N1); this is the same check for the login that writes the schema, core's, its remedy for where the
// setting came from.
import pg from 'pg';
import { refuseNonstandardStrings } from '../../core/src/connection.ts';

// No default, as record-migrations.mjs: a URL guessed here would migrate somebody else's database.
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required: this never guesses a database');
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
try {
  const { rows: [s] } = await sql.query(`SELECT current_user AS who, current_setting('standard_conforming_strings') AS v,
    (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS source, current_database() AS db`);
  refuseNonstandardStrings(s.v, { role: s.who, source: s.source, database: s.db, act: 'migrate' });
} catch (err) {
  console.error(`refusing to migrate: ${err.message}`);
  process.exitCode = 2;
} finally {
  await sql.end();
}
