// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0208_properties_room_statistics.sql`.
//
// A CATALOGUE PIN, because nothing behavioural can see statistics go missing: every
// result is the same with or without them, and only a plan on a large table differs.
// The expression must be exactly the one G1's filter writes, or the planner does not
// match them — so both are asserted, the second by reading the filter core emits.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { listProperties } from '../../core/src/properties.ts';

let db;
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); });
after(async () => { await db?.end(); });

test('properties carries expression statistics on greatest(rooms, bedrooms)', async () => {
  const { rows } = await db.query(
    `SELECT s.stxname AS name, pg_get_statisticsobjdef_expressions(s.oid) AS exprs
       FROM pg_statistic_ext s WHERE s.stxrelid = 'properties'::regclass`);
  const found = rows.find((r) => r.name === 'properties_rooms_greatest');
  assert.ok(found, `no properties_rooms_greatest statistics: ${JSON.stringify(rows)}`);
  assert.deepEqual(found.exprs, ['GREATEST(rooms, bedrooms)']);
});

test('and G1 writes the same expression, over the raw columns, when asked for rooms', async () => {
  let sql = '';
  await listProperties({ query: async (text) => { sql = text; return { rows: [] }; } }, { rooms: 3 });
  assert.ok(/greatest\(p\.rooms, p\.bedrooms\) >= \$1/.test(sql),
    `G1 no longer filters on greatest(p.rooms, p.bedrooms), so the statistics describe nothing it asks: ${sql}`);
});
