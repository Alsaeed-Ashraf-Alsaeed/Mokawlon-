// منصة مقاولون — 0516 and 0517: the price units for a long rental, «للإيجار» as an offer, two more units, and the `retired` mark on a catalogue pair (goods plan B1a + B1b).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT THIS FILE HOLDS, because the migration cannot be checked by running it once on the database this suite builds: that database is migrated BEFORE the reference seed, so
// 0517 ran over an EMPTY catalogue and (by design) added nothing. The shared server is the other case: the seed was loaded, and 0517 extended it. So the file is run here on
// COPIES of the five catalogue tables, in a scratch schema inside a transaction that is always rolled back, in both states:
//
//   LOADED   the catalogue as the seed leaves it, minus anything 0517 adds: `rent`, the two units, and a `rent` pair for exactly the types that had an old rent offer, each at
//            the next ordinal; `retired` added with every row false; and a second run changes nothing (every statement is idempotent).
//   EMPTY    the catalogue before the seed: the file adds NOTHING and raises nothing, and the seed's own rows then land without an ordinal collision at COMMIT — the reason each
//            insert asks whether the catalogue is loaded (`offer_groups` has no `rent` group yet and the offer's foreign key would refuse; units at ordinals 1 and 2 would meet
//            the seed's own).
//
// The copies are made with `LIKE … INCLUDING ALL` from the real tables, so the ordinal keys are the real DEFERRABLE ones (asserted below, not assumed); `retired` is dropped from the
// copies so the file's ADD COLUMN is what is tested; the three foreign keys that make a guard matter are added back. The REAL tables are asserted separately.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const migration = (prefix) => {
  const name = readdirSync(MIGRATIONS).find((f) => f.startsWith(prefix));
  assert.ok(name, `no migration ${prefix}* where this test reads it`);
  return readFileSync(join(MIGRATIONS, name), 'utf8');
};
/** The SQL with its `--` comment lines gone: what a statement is, not what a comment says. */
const code = (sql) => sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');

const S = 'mk_scratch_0517';
const OLD_RENTS = ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator'];
const NEW_UNITS = ['ملليلتر', 'برميل'];
let db;
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); });
after(async () => { await db?.end(); });

/**
 * A transaction holding scratch copies of the catalogue, with `search_path` on them, so the file's unqualified names resolve to the copies. `rows`: load them with what the real
 * catalogue holds, less what 0517 adds. The caller rolls back (always, in `finally`).
 */
async function scratch({ rows }) {
  await db.query('BEGIN');
  await db.query(`CREATE SCHEMA ${S}`);
  for (const t of ['offer_groups', 'listing_offer_types', 'listing_units', 'listing_type_offers', 'listing_type_units']) {
    await db.query(`CREATE TABLE ${S}.${t} (LIKE public.${t} INCLUDING ALL)`);
  }
  for (const t of ['listing_type_offers', 'listing_type_units']) await db.query(`ALTER TABLE ${S}.${t} DROP COLUMN retired`);
  await db.query(`ALTER TABLE ${S}.listing_offer_types ADD FOREIGN KEY (group_key) REFERENCES ${S}.offer_groups`);
  await db.query(`ALTER TABLE ${S}.listing_type_offers ADD FOREIGN KEY (offer_key) REFERENCES ${S}.listing_offer_types`);
  await db.query(`ALTER TABLE ${S}.listing_type_units ADD FOREIGN KEY (unit_key) REFERENCES ${S}.listing_units`);
  if (rows) await seedRows();
  await db.query(`SET LOCAL search_path = ${S}, public`);
}
/** What the reference seed puts there: the real rows, less anything 0517 adds (so the real database may or may not already carry them). */
async function seedRows() {
  await db.query(`INSERT INTO ${S}.offer_groups SELECT * FROM public.offer_groups`);
  await db.query(`INSERT INTO ${S}.listing_offer_types SELECT * FROM public.listing_offer_types WHERE key <> 'rent'`);
  await db.query(`INSERT INTO ${S}.listing_units SELECT * FROM public.listing_units WHERE key <> ALL ($1)`, [NEW_UNITS]);
  await db.query(`INSERT INTO ${S}.listing_type_offers (type_key, offer_key, ordinal)
                  SELECT type_key, offer_key, ordinal FROM public.listing_type_offers WHERE offer_key <> 'rent'`);
  await db.query(`INSERT INTO ${S}.listing_type_units (type_key, unit_key, ordinal)
                  SELECT type_key, unit_key, ordinal FROM public.listing_type_units WHERE unit_key <> ALL ($1)`, [NEW_UNITS]);
}
const inScratch = async (opts, fn) => {
  try { await scratch(opts); return await fn(); } finally { await db.query('ROLLBACK'); }
};
const all = async (sql, params) => (await db.query(sql, params)).rows;
const snapshot = async (retired = false) => ({
  offers: await all(`SELECT key, group_key, label, price_unit_label, ordinal FROM ${S}.listing_offer_types ORDER BY key`),
  units: await all(`SELECT key, ordinal FROM ${S}.listing_units ORDER BY key`),
  pairs: await all(`SELECT type_key, offer_key, ordinal${retired ? ', retired' : ''} FROM ${S}.listing_type_offers ORDER BY type_key, offer_key`),
  typeUnits: await all(`SELECT type_key, unit_key, ordinal${retired ? ', retired' : ''} FROM ${S}.listing_type_units ORDER BY type_key, unit_key`),
});

describe('0516: two more words for what a price is per', () => {
  test('the enum reads in the order a reader counts them, the two new ones after perMonth', async () => {
    const [{ v }] = await all("SELECT array_agg(e::text ORDER BY enumsortorder) AS v FROM unnest(enum_range(NULL::price_unit)) WITH ORDINALITY AS t(e, enumsortorder)");
    assert.deepEqual(v, ['total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear', 'unstated']);
  });

  test('the file is the vocabulary and nothing else (it cannot be used in the transaction that adds it), and 0517 names neither word outside a comment', () => {
    const statements = code(migration('0516_')).split(';').map((s) => s.replace(/--.*$/gm, '').trim()).filter(Boolean);
    assert.deepEqual(statements, [
      "ALTER TYPE price_unit ADD VALUE 'perSixMonths' AFTER 'perMonth'",
      "ALTER TYPE price_unit ADD VALUE 'perYear' AFTER 'perSixMonths'",
    ]);
    // Every pending file runs in ONE transaction, so a value added by 0516 may be named only in a function body, and by nothing in this deploy.
    assert.doesNotMatch(code(migration('0517_')), /perSixMonths|perYear/);
  });
});

describe('0517 over a LOADED catalogue (the shared server\'s case)', () => {
  test('the copies keep the real ordinal keys DEFERRABLE, so the test can see a collision where the seed would', async () => {
    await inScratch({ rows: false }, async () => {
      for (const t of ['listing_offer_types', 'listing_units']) {
        const [real] = await all("SELECT condeferrable, condeferred FROM pg_constraint WHERE conrelid = $1::regclass AND conname LIKE '%ordinal_key'", [`public.${t}`]);
        const [copy] = await all("SELECT condeferrable, condeferred FROM pg_constraint WHERE conrelid = $1::regclass AND conname LIKE '%ordinal_key'", [`${S}.${t}`]);
        assert.deepEqual([real.condeferrable, real.condeferred], [true, true], `${t}: the real key is not deferred any more`);
        assert.deepEqual(copy, real, `${t}: the copy is not the real key`);
      }
    });
  });

  test('`rent`, the two units and the rent pairs arrive at the next ordinals, for exactly the types that had an old rent offer', async () => {
    await inScratch({ rows: true }, async () => {
      const pre = await snapshot();
      const rented = [...new Set(pre.pairs.filter((p) => OLD_RENTS.includes(p.offer_key)).map((p) => p.type_key))].sort();
      assert.ok(rented.length > 0 && rented.includes('excavator'), 'the seed has rented types, so the derivation below says something');
      assert.ok(pre.pairs.some((p) => p.type_key === 'cement') && !rented.includes('cement'), 'and one that was never rented');
      const offerMax = Math.max(...pre.offers.map((o) => o.ordinal));
      const unitMax = Math.max(...pre.units.map((u) => u.ordinal));

      await db.query(code(migration('0517_')));
      const post = await snapshot();

      assert.deepEqual(post.offers.filter((o) => o.key === 'rent'),
        [{ key: 'rent', group_key: 'rent', label: 'للإيجار', price_unit_label: '', ordinal: offerMax + 1 }]);
      assert.deepEqual(post.units.filter((u) => NEW_UNITS.includes(u.key)).sort((a, b) => a.ordinal - b.ordinal),
        [{ key: 'ملليلتر', ordinal: unitMax + 1 }, { key: 'برميل', ordinal: unitMax + 2 }]);

      const rentPairs = post.pairs.filter((p) => p.offer_key === 'rent');
      assert.deepEqual(rentPairs.map((p) => p.type_key).sort(), rented, 'the rent pairs are the types that had an old rent offer, and no others');
      for (const p of rentPairs) {
        const own = pre.pairs.filter((q) => q.type_key === p.type_key);
        assert.equal(p.ordinal, Math.max(...own.map((q) => q.ordinal)) + 1, `${p.type_key}: rent is not at the type's next ordinal`);
      }
      // Nothing else moved: every other row is as it was (a `retired` of false added to each), and no unit pair was made for the new units.
      assert.deepEqual(post.pairs.filter((p) => p.offer_key !== 'rent'), pre.pairs);
      assert.deepEqual(post.offers.filter((o) => o.key !== 'rent'), pre.offers);
      assert.deepEqual(post.units.filter((u) => !NEW_UNITS.includes(u.key)), pre.units);
      assert.deepEqual(post.typeUnits, pre.typeUnits);
      // The deferred ordinal keys hold at the end of the transaction the file ran in.
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
    });
  });

  test('`retired` is a boolean NOT NULL DEFAULT false on both pair tables, and every row starts not retired', async () => {
    await inScratch({ rows: true }, async () => {
      await db.query(code(migration('0517_')));
      for (const t of ['listing_type_offers', 'listing_type_units']) {
        const [c] = await all("SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 AND column_name = 'retired'", [S, t]);
        assert.deepEqual([c.data_type, c.is_nullable, c.column_default], ['boolean', 'NO', 'false'], t);
        const [n] = await all(`SELECT count(*)::int AS rows, count(*) FILTER (WHERE retired)::int AS retired FROM ${S}.${t}`);
        assert.ok(n.rows > 0, `${t} copy is empty, so "none retired" says nothing`);
        assert.equal(n.retired, 0, `${t}: a row started retired`);
      }
    });
  });

  test('each of the four old rent offers ALONE makes a type rentable, and no other offer does (the seed has no type with exactly one, so the derivation is shown on made ones)', async () => {
    await inScratch({ rows: true }, async () => {
      // Types made for the purpose, in the copy only: one with each old rent offer beside `sale`, and one never rented.
      for (const offer of OLD_RENTS) {
        await db.query(`INSERT INTO ${S}.listing_type_offers (type_key, offer_key, ordinal) VALUES ($1, $2, 1), ($1, 'sale', 2)`, [`zz_only_${offer}`, offer]);
      }
      await db.query(`INSERT INTO ${S}.listing_type_offers (type_key, offer_key, ordinal) VALUES ('zz_never_rented', 'sale', 1), ('zz_never_rented', 'wantedBuy', 2), ('zz_never_rented', 'wantedRent', 3)`);
      await db.query(code(migration('0517_')));
      const got = await all(`SELECT type_key, ordinal FROM ${S}.listing_type_offers WHERE offer_key = 'rent' AND type_key LIKE 'zz\\_%' ORDER BY type_key`);
      assert.deepEqual(got, OLD_RENTS.map((o) => ({ type_key: `zz_only_${o}`, ordinal: 3 })).sort((a, b) => a.type_key.localeCompare(b.type_key)),
        'each old rent offer alone must make its type rentable, at the type\'s next ordinal, and `wantedRent` (a wish) must not');
    });
  });

  test('a second run changes nothing', async () => {
    await inScratch({ rows: true }, async () => {
      await db.query(code(migration('0517_')));
      const once = await snapshot(true);
      await db.query(code(migration('0517_')));
      assert.deepEqual(await snapshot(true), once);
    });
  });
});

describe('0517 over an EMPTY catalogue (a database built from nothing: migrations first, the seed after)', () => {
  test('it adds nothing and raises nothing, and the seed\'s rows then land — the ordinal keys hold at the end', async () => {
    await inScratch({ rows: false }, async () => {
      await db.query(code(migration('0517_')));
      const n = async () => (await all(`SELECT (SELECT count(*) FROM ${S}.listing_offer_types)::int AS offers, (SELECT count(*) FROM ${S}.listing_units)::int AS units,
        (SELECT count(*) FROM ${S}.listing_type_offers)::int AS pairs, (SELECT count(*) FROM ${S}.offer_groups)::int AS groups`))[0];
      assert.deepEqual(await n(), { offers: 0, units: 0, pairs: 0, groups: 0 }, 'the file wrote into a catalogue that is not loaded');
      // `retired` is added all the same: the columns are the schema's, not the catalogue's.
      assert.equal((await all("SELECT count(*)::int AS c FROM information_schema.columns WHERE table_schema = $1 AND column_name = 'retired'", [S]))[0].c, 2);
      // THE SEED, as the deploy runs it next: SET CONSTRAINTS ALL DEFERRED, then its rows. A `rent` at ordinal 1 or units at 1 and 2 would collide here, at COMMIT.
      await db.query('SET CONSTRAINTS ALL DEFERRED');
      await seedRows();
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
      assert.ok((await n()).offers > 0);
    });
  });
});

describe('0517 over a HALF-loaded catalogue (the groups are there, the offers are not yet)', () => {
  test('it still adds nothing: a `max(ordinal) + 1` over no offers is NULL, and the offer\'s ordinal is NOT NULL', async () => {
    await inScratch({ rows: false }, async () => {
      await db.query(`INSERT INTO ${S}.offer_groups SELECT * FROM public.offer_groups`);
      await db.query(code(migration('0517_')));
      assert.deepEqual(await all(`SELECT (SELECT count(*) FROM ${S}.listing_offer_types)::int AS offers, (SELECT count(*) FROM ${S}.listing_units)::int AS units,
        (SELECT count(*) FROM ${S}.listing_type_offers)::int AS pairs`), [{ offers: 0, units: 0, pairs: 0 }]);
    });
  });
});

describe('0517 over a catalogue with offers and no `rent` GROUP (the group the offer\'s foreign key points at)', () => {
  test('it adds nothing and raises nothing: the offer\'s foreign key would refuse', async () => {
    await inScratch({ rows: false }, async () => {
      // Groups and two offers of OTHER groups: the offers are loaded (so there is an ordinal to take) and the `rent` group is not.
      await db.query(`INSERT INTO ${S}.offer_groups SELECT * FROM public.offer_groups WHERE key <> 'rent'`);
      await db.query(`INSERT INTO ${S}.listing_offer_types SELECT * FROM public.listing_offer_types WHERE group_key <> 'rent' AND key <> 'rent'`);
      assert.ok((await all(`SELECT count(*)::int AS n FROM ${S}.listing_offer_types`))[0].n > 0, 'no offers were copied, so this is the empty case again');
      await db.query(code(migration('0517_')));
      assert.deepEqual(await all(`SELECT count(*)::int AS n FROM ${S}.listing_offer_types WHERE key = 'rent'`), [{ n: 0 }]);
    });
  });
});

describe('the real tables', () => {
  // WHAT is retired is the contract's since 0574 (goods B12a): the reference seed retires the pairs the app's catalogue no longer lists, and
  // 0574's test (R) holds those flags by key. Until then this test held that nothing was retired yet; the shape is all that stays here.
  test('`retired` is on both pair tables, boolean NOT NULL DEFAULT false (what the seed retires is 0574\'s, and its test holds it)', async () => {
    for (const t of ['listing_type_offers', 'listing_type_units']) {
      const [c] = await all("SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'retired'", [t]);
      assert.deepEqual([c.data_type, c.is_nullable, c.column_default], ['boolean', 'NO', 'false'], t);
    }
  });

  test('the app role reads the mark, with the table grant it already had, and writes none of this catalogue', async () => {
    const app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
    await app.connect();
    try {
      for (const t of ['listing_type_offers', 'listing_type_units']) {
        assert.equal((await app.query(`SELECT count(*) FILTER (WHERE NOT retired)::int AS live FROM public.${t}`)).rows[0].live > 0, true, `${t} unreadable or empty`);
        for (const priv of ['INSERT', 'UPDATE', 'DELETE']) {
          assert.equal((await app.query('SELECT has_table_privilege(current_user, $1, $2) AS ok', [`public.${t}`, priv])).rows[0].ok, false, `${t} ${priv}`);
        }
      }
    } finally { await app.end(); }
  });
});
