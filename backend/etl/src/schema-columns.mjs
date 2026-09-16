// منصة مقاولون — every column the schema actually has, read from a live database.
//
// The other half of `profile.mjs`. That one says what Firestore holds; this
// says what Postgres can accept. Read from `information_schema` rather than by
// parsing the migration files, because the migrations are 18,000 lines with
// `app_lock_cols` and generated columns and inheritance in them, and a parser
// would be a second, wrong account of the schema.
//
//   node src/schema-columns.mjs > out/schema-columns.json
import pg from 'pg';
// No default: a URL guessed here was `mk-pg`, a container no live session has claimed.
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required: this never guesses a database');
const c = new pg.Client({ connectionString: url });
await c.connect();
const { rows } = await c.query(`
  SELECT c.table_name, c.column_name, c.data_type, c.is_nullable = 'YES' AS nullable,
         c.column_default IS NOT NULL AS has_default,
         c.is_generated = 'ALWAYS' AS generated,
         c.character_maximum_length AS maxlen
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
   WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
   ORDER BY c.table_name, c.ordinal_position`);
const out = {};
for (const r of rows) {
  (out[r.table_name] ??= {})[r.column_name] = {
    type: r.data_type, nullable: r.nullable,
    ...(r.has_default && { hasDefault: true }),
    ...(r.generated && { generated: true }),
    ...(r.maxlen && { maxLen: r.maxlen }),
  };
}
// Constraints matter as much as columns: a NOT NULL the real data violates and
// a CHECK it fails are both "the schema does not fit", and neither shows up in
// a column list.
const { rows: checks } = await c.query(`
  SELECT rel.relname AS table_name, con.conname, pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
   WHERE n.nspname = 'public' AND con.contype = 'c'
   ORDER BY 1, 2`);
const byTable = {};
for (const r of checks) (byTable[r.table_name] ??= []).push({ name: r.conname, def: r.def });
console.log(JSON.stringify({ tables: out, checks: byTable }, null, 2));
await c.end();
