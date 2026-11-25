// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS CATALOGUE'S PAIRS: what the app offers, and what it stopped offering but the database keeps (goods plan B4; PLAN.md §2.2, §5.1, §7.8).
//
// The app's catalogue now lists, for each of the 146 types, the MODES it has («للبيع» and «مطلوب للشراء» for every type; «للإيجار» and «مطلوب للإيجار» for the 74 that were
// hired) and the units it is sold in (no time word, no «وحدة» except where nothing better exists). The old keys (`clearance`, `exchange`, the four old rents) are in no type's list. But a
// phone built before that batch still publishes them, and every row written under them keeps its foreign key to the pair (plan review-1 b1, b7): so the seed ADDS the pairs the app lists
// now and REMOVES NONE. The frozen record of what each type had before (`seeds/listing-pairs-before-b4.mjs`) is what keeps them, and this file holds the three claims that follow:
//
//   1. the seed's pairs are exactly the frozen record plus the app's: nothing the app lists is missing, nothing it stopped offering has gone, nothing else is there;
//   2. what the app lists is what the plan says, written out here by hand and not read from the generator that reads the Dart (the mode counts, the units of the witness types, the
//      two new units at the ordinals the server has);
//   3. a pair a database already held is not changed by the seed: every frozen pair keeps the ordinal it had, and `rent` takes the ordinal migration 0517 gave it (the next one).
//
//   DATABASE_URL=postgres://mokawlon_owner:dev@localhost:<your port>/mokawlon npm test
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { loadListingCatalogue } from '../seeds/listing-catalogue.mjs';
import { PAIRS_BEFORE_B4 } from '../seeds/listing-pairs-before-b4.mjs';

const OLD_RENTS = ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator'];
const OLD_OFFERS = ['clearance', 'exchange', ...OLD_RENTS];
const TIME_UNITS = ['ساعة', 'يوم'];

let db, list;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  list = await loadListingCatalogue();
});
after(async () => { await db?.end(); });

const rows = async (table, col) =>
  (await db.query(`SELECT type_key, ${col} AS key, ordinal FROM ${table} ORDER BY type_key, ordinal`)).rows;
const byType = (rs) => {
  const m = new Map();
  for (const r of rs) m.set(r.type_key, [...(m.get(r.type_key) ?? []), r]);
  return m;
};

// FROZEN means checkable: the record is the whole of what the reference seed gave the types at 47417af6c (790 offer pairs, 991 unit pairs, 146 types, in the order they were
// ordinalled), and nothing here reads it from the seed it is compared with. The digest is of the record as the file writes it; an edit to a type, a pair or their order changes it,
// and a count check alone does not (a pair swapped for another leaves both counts as they were). Re-recording it is a decision, not a fix: it says the past changed.
const FROZEN_SHA256 = 'ceb19c93aa81d442955703d7e546f305e3fdc6bb0a8e08033ca87f111d958268';

describe('the frozen record is what it says it is', () => {
  test('the pair lists of listing-pairs-before-b4.mjs are the ones pinned: 146 types, 790 offer pairs, 991 unit pairs, byte for byte', () => {
    const types = Object.keys(PAIRS_BEFORE_B4);
    assert.equal(types.length, 146);
    assert.equal(types.reduce((n, t) => n + PAIRS_BEFORE_B4[t].offers.length, 0), 790);
    assert.equal(types.reduce((n, t) => n + PAIRS_BEFORE_B4[t].units.length, 0), 991);
    assert.equal(createHash('sha256').update(JSON.stringify(PAIRS_BEFORE_B4)).digest('hex'), FROZEN_SHA256, 'the frozen record was edited');
  });
});

describe('the seed keeps what the app stopped offering and adds what it lists', () => {
  for (const [kind, table, col, key] of [['offers', 'listing_type_offers', 'offer_key', 'offerTypes'], ['units', 'listing_type_units', 'unit_key', 'units']]) {
    test(`${table}: the frozen record, then the app's own, and nothing else`, async () => {
      const held = byType(await rows(table, col));
      assert.equal(held.size, list.LISTING_TYPES.length, 'every type has pairs');
      let kept = 0;
      let added = 0;
      for (const t of list.LISTING_TYPES) {
        const before = PAIRS_BEFORE_B4[t.key][kind];
        const wants = [...before, ...t[key].filter((k) => !before.includes(k))];
        assert.deepEqual(held.get(t.key).map((r) => r.key), wants, `${t.key}: the pairs, in the order they were ordered`);
        kept += before.length;
        added += wants.length - before.length;
      }
      // The record is the whole of the old seed, which the app's own lists do not overlap by accident: counted, so a record emptied or a seed that dropped the old ones shows.
      assert.equal(kept, kind === 'offers' ? 790 : 991, `${kind} the types had before`);
      assert.equal(added, kind === 'offers' ? 83 : 51, `${kind} the app adds`);
    });
  }

  test('a pair the database held keeps its ordinal; `rent` takes the next one, as migration 0517 gave it (so the seed changes no row it already had)', async () => {
    const offers = byType(await rows('listing_type_offers', 'offer_key'));
    for (const t of list.LISTING_TYPES) {
      const before = PAIRS_BEFORE_B4[t.key].offers;
      before.forEach((offer, i) => {
        assert.equal(offers.get(t.key).find((r) => r.key === offer).ordinal, i + 1, `${t.key} ${offer}`);
      });
      const rent = offers.get(t.key).find((r) => r.key === 'rent');
      if (rent) assert.equal(rent.ordinal, before.length + 1, `${t.key}: 0517 gave «للإيجار» the next ordinal after the ${before.length} it had`);
    }
    const units = byType(await rows('listing_type_units', 'unit_key'));
    for (const t of list.LISTING_TYPES) {
      PAIRS_BEFORE_B4[t.key].units.forEach((unit, i) => {
        assert.equal(units.get(t.key).find((r) => r.key === unit).ordinal, i + 1, `${t.key} ${unit}`);
      });
    }
  });

  test('every old key stays a pair of the type it was a pair of: a phone that publishes it is still heard', async () => {
    const offers = byType(await rows('listing_type_offers', 'offer_key'));
    let oldPairs = 0;
    for (const t of list.LISTING_TYPES) {
      for (const offer of PAIRS_BEFORE_B4[t.key].offers.filter((o) => OLD_OFFERS.includes(o))) {
        oldPairs += 1;
        assert.ok(offers.get(t.key).some((r) => r.key === offer), `${t.key} ${offer}`);
      }
    }
    assert.ok(oldPairs > 400, `the old keys the types had: ${oldPairs}`);
  });
});

describe('what the app lists, written out by hand (PLAN.md §2.2, §5.1)', () => {
  const types = () => new Map(list.LISTING_TYPES.map((t) => [t.key, t]));

  test('every type is offered «للبيع» and «مطلوب للشراء»; the 74 that were hired are offered «للإيجار» and «مطلوب للإيجار»; no old key is offered by anything', () => {
    const rentable = list.LISTING_TYPES.filter((t) => OLD_RENTS.some((r) => PAIRS_BEFORE_B4[t.key].offers.includes(r)));
    assert.equal(list.LISTING_TYPES.length, 146);
    assert.equal(rentable.length, 74);
    assert.equal(rentable.filter((t) => t.key.startsWith('other')).length, 27, 'the «أخرى» types are among them');
    for (const t of list.LISTING_TYPES) {
      const isRentable = rentable.includes(t);
      assert.deepEqual(t.offerTypes, isRentable ? ['sale', 'rent', 'wantedBuy', 'wantedRent'] : ['sale', 'wantedBuy'], t.key);
    }
  });

  test('the units of a witness of each kind, and no time word anywhere', () => {
    const t = types();
    assert.deepEqual(t.get('cement').units, ['كيس', 'طبلية', 'طن']);
    assert.deepEqual(t.get('readyMixConcrete').units, ['متر مكعب']);
    assert.deepEqual(t.get('paint').units, ['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة']);
    assert.deepEqual(t.get('constructionChemicals').units, ['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة', 'كيس', 'كرتون']);
    assert.deepEqual(t.get('rebar').units, ['طن', 'كيلوجرام', 'قطعة']);
    assert.deepEqual(t.get('excavator').units, ['وحدة']);
    assert.deepEqual(t.get('generatorSet').units, ['وحدة']);
    assert.deepEqual(t.get('elevator').units, ['وحدة']);
    assert.deepEqual(t.get('scaffoldFrame').units, ['قطعة', 'متر مربع', 'طقم']);
    assert.deepEqual(t.get('powerTool').units, ['قطعة', 'طقم', 'كرتون']);
    assert.deepEqual(t.get('filtersOils').units, ['قطعة', 'لتر', 'جالون', 'برميل', 'كرتون']);
    assert.deepEqual(t.get('otherMiscEquipment').units, ['وحدة', 'قطعة']);
    assert.deepEqual(t.get('otherTools').units, ['قطعة', 'طقم', 'كرتون', 'وحدة']);
    assert.deepEqual(t.get('otherSpareParts').units, ['قطعة', 'طقم', 'كرتون', 'وحدة', 'لتر']);
    for (const x of list.LISTING_TYPES) {
      for (const time of TIME_UNITS) assert.ok(!x.units.includes(time), `${x.key} sells in ${time}`);
      assert.equal(new Set(x.units).size, x.units.length, `${x.key} lists a unit twice`);
      // «وحدة» is for what is counted by the machine: the 37 machines, the lifts and generators, and the «أخرى» types that list it. A material never.
      if (x.units.includes('وحدة') && !x.key.startsWith('other')) assert.deepEqual(x.units, ['وحدة'], x.key);
    }
    assert.equal(list.LISTING_TYPES.filter((x) => x.units.length === 1 && x.units[0] === 'وحدة').length, 38, 'the 36 machines, the generator and the lift');
  });

  test('the two new units come last, at the ordinals the server gave them (20 and 21)', async () => {
    assert.deepEqual(list.LISTING_UNITS.slice(-2), ['ملليلتر', 'برميل']);
    assert.equal(list.LISTING_UNITS.length, 21);
    const got = (await db.query("SELECT key, ordinal FROM listing_units WHERE key IN ('ملليلتر', 'برميل') ORDER BY ordinal")).rows;
    assert.deepEqual(got.map((r) => [r.key, r.ordinal]), [['ملليلتر', 20], ['برميل', 21]]);
  });
});
