// منصة مقاولون — insert a row without arguing with the schema's defaults.
//
// The schema is deliberately wide and deliberately strict: 305 columns are NOT
// NULL, and most of those carry a default — `location_url text NOT NULL
// DEFAULT ''`, `budget_min numeric NOT NULL DEFAULT 0`. A loader that passes
// `null` for a field the source did not have is not saying "no value", it is
// overriding a default with something the column refuses, and the error names
// one column at a time so the fix arrives three iterations later.
//
// So: omit. A key whose value is `null` or `undefined` is left out of the
// statement entirely, and the column takes its default. A column that is NOT
// NULL with no default still fails, which is right — that one really is
// missing data and the loader has to decide about it.
//
// The column list is read from `information_schema` once per table, so this
// cannot drift from the schema the way a hand-written list would.
const cache = new Map();

async function columnsOf(sql, table) {
  if (!cache.has(table)) {
    const { rows } = await sql.query(
      `SELECT column_name, is_nullable = 'YES' AS nullable,
              column_default IS NOT NULL AS has_default
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1`, [table]);
    cache.set(table, new Map(rows.map((r) => [r.column_name, r])));
  }
  return cache.get(table);
}

/**
 * `insertRow(sql, 'requests', { customer_id, slug, budget_min: null }, 'id')`
 *
 * `casts` names columns whose parameter needs a type — enums and arrays, where
 * Postgres cannot infer from a bare placeholder.
 */
export async function insertRow(sql, table, values, returning = null, casts = {}) {
  const cols = await columnsOf(sql, table);
  const use = [];
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) {
      const c = cols.get(k);
      // A column that is NOT NULL and has no default cannot be defaulted, and
      // silently dropping it would produce a confusing error further down.
      if (c && !c.nullable && !c.has_default) {
        throw new Error(
          `${table}.${k} is NOT NULL with no default, and the source gave nothing.\n` +
          '  This is a decision, not an omission: either the loader derives a value ' +
          'or the row is quarantined.');
      }
      continue;                       // let the default do its job
    }
    use.push(k);
  }
  const params = use.map((k) => values[k]);
  const holders = use.map((k, i) => (casts[k] ? `$${i + 1}::${casts[k]}` : `$${i + 1}`));
  const sqlText = `INSERT INTO ${table} (${use.join(', ')}) VALUES (${holders.join(', ')})`
    + (returning ? ` RETURNING ${returning}` : '');
  const { rows } = await sql.query(sqlText, params);
  return rows[0];
}

/**
 * The source paths this entity has already loaded.
 *
 * Resume is explicit rather than `ON CONFLICT DO NOTHING` on the insert.
 * Two reasons, and the second is the one that matters.
 *
 * A conflict clause makes the loader silent about what it skipped, so a re-run
 * that quietly does nothing looks identical to one that had nothing to do —
 * and the run's arithmetic then reports a source count it did not process.
 * Skipping here instead means the loader knows, and can say.
 *
 * And a mapped insert with `ON CONFLICT DO NOTHING` is exactly what reopens
 * the gap L1 and L2 now guard: the identity-map row lands, the domain row
 * silently does not, and an inner join through the map drops it without
 * failing. Making resume explicit keeps the two writes together.
 */
export async function alreadyLoaded(sql, entity) {
  const { rows } = await sql.query(
    'SELECT source_path FROM migration_id_map WHERE entity = $1', [entity]);
  return new Set(rows.map((r) => r.source_path));
}
