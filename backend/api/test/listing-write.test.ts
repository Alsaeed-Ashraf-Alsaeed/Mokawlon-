// منصة مقاولون — createListing without a database: what it refuses before it writes anything.
//
// The database half is `listing-write.db.test.ts`. This one holds the ORDER: a draft that
// cannot be published must be refused before an INSERT is ever issued, because the insert is
// what a savepoint then has to undo, and because a refusal that has already written a row is
// how the first version of this code produced a 500 (see the savepoint comment in the module).
//
// The connection is a fake that records every statement, so "did not write" is a fact about
// the statements issued rather than about the rows left behind.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createListing, editListing, MAX_PENDING, priceRefusal, priceTextDisagrees, takesTimedPrice, TIMED_PRICE_UNITS, type ListingDraft } from '../../core/src/listing-write.ts';
import { PRICE_UNITS } from '../../core/src/listings.ts';
import { resetListingCatalogue } from '../../core/src/listing-detail.ts';
import { SpecNotWhole } from '../../core/src/spec-filter.ts';

/** Answers the catalogue lookups from a table, and records everything it is asked. */
function fakeDb(known: {
  offers?: Record<string, string>; types?: string[]; pairs?: string[]; cities?: Record<number, number>;
  /** The live (type, unit) pairs, as `type/unit` (goods B12a: a sale and a wish to buy are in a unit of the type's list). */
  units?: string[];
  /** How many of the seller's listings are waiting (H4a's cap). */
  waiting?: number;
  /** The spec catalogue the filter reads (`spec_fields`, the types' groups, the groups' families): none, and the filter keeps nothing. */
  catalogue?: { fields: Record<string, unknown>[]; typeGroups: Record<string, unknown>[]; families: Record<string, unknown>[] };
  /** What the database answers to the question «do the seller's words and the number disagree?» (E1), as the row `disagrees` of that one query; omitted: false. */
  disagrees?: boolean | null;
} = {}) {
  const offers = known.offers ?? { sale: 'sale', wantedBuy: 'wanted', dailyRent: 'rent' };
  const types = known.types ?? ['cement'];
  const pairs = known.pairs ?? ['cement/sale', 'cement/wantedBuy'];
  const units = known.units ?? ['cement/كيس', 'cement/طن', 'excavator/وحدة'];
  const cities = known.cities ?? { 7: 3 };
  const sql: string[] = [];
  const writes: unknown[][] = [];
  const updates: unknown[][] = [];
  /** The parameters of every question about the seller's words (E1): the raw words, then the price as sent. */
  const asked: unknown[][] = [];
  const db = {
    async query(text: string, values: unknown[] = []) {
      sql.push(text.trim().split('\n')[0].trim());
      if (/parse_loose_price/.test(text)) { asked.push(values); return { rows: [{ disagrees: known.disagrees ?? false }] }; }
      if (/^(INSERT INTO listings|UPDATE listings)/.test(text.trim())) writes.push(values);
      if (/^UPDATE listings/.test(text.trim())) updates.push(values);
      if (known.catalogue !== undefined) {
        if (/FROM spec_fields/.test(text)) return { rows: known.catalogue.fields };
        if (/^SELECT key, group_key FROM listing_types/.test(text.trim())) return { rows: known.catalogue.typeGroups };
        if (/FROM listing_groups/.test(text)) return { rows: known.catalogue.families };
      }
      if (/FROM listing_offer_types/.test(text)) {
        const g = offers[String(values[0])];
        return { rows: g === undefined ? [] : [{ group_key: g }] };
      }
      if (/FROM listing_types/.test(text)) {
        return { rows: types.includes(String(values[0])) ? [{ ok: 1 }] : [] };
      }
      if (/FROM listing_type_offers/.test(text)) {
        return { rows: pairs.includes(`${String(values[0])}/${String(values[1])}`) ? [{ ok: 1 }] : [] };
      }
      if (/FROM cities/.test(text)) {
        const r = cities[Number(values[0])];
        return { rows: r === undefined ? [] : [{ region_id: r }] };
      }
      if (/FROM districts/.test(text)) return { rows: [] };
      if (/FROM listing_type_units/.test(text)) {
        return { rows: units.includes(`${String(values[0])}/${String(values[1])}`) ? [{ ok: 1 }] : [] };
      }
      // The seller's queue (H4a): a count always answers one row, so the fake does too.
      if (/SELECT count\(\*\)::int AS n FROM \(SELECT 1 FROM listings/.test(text)) return { rows: [{ n: known.waiting ?? 0 }] };
      // The row the insert answers with. Without it the module reads `row.id` off nothing,
      // which is a TypeError rather than the refusal each test is about.
      if (/^INSERT INTO listings/.test(text.trim())) {
        return { rows: [{ id: '01890a5d-ac96-774b-bcce-b30209a00001', slug: 'a-slug-abc123' }] };
      }
      if (/listing_photos_set/.test(text)) return { rows: [{ outcome: 'set', photos: 1 }] };
      // The catalogue the spec filter reads, and anything else: empty is enough here.
      return { rows: [] };
    },
  };
  return {
    db, sql, asked, wrote: () => sql.some((s) => /^INSERT INTO listings/.test(s)),
    /** The `specs` the last INSERT or UPDATE of a listing carried (a JSON text: the INSERT's last parameter, the UPDATE's $25, which the
     *  amount the form read follows since goods PT1c-d), or null when nothing was written. */
    specsWritten: (): unknown => {
      if (writes.length === 0) return null;
      const last = writes[writes.length - 1];
      return JSON.parse(String(updates.includes(last) ? last[24] : last.at(-1)));
    },
  };
}

/** A sale in its mode (goods B12a, the contract): a unit of the type's list and a quantity, and no price, so no «per». */
const draft = (over: Partial<ListingDraft> = {}): ListingDraft => ({
  title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', unitKey: 'كيس', quantity: 10, uploadIds: ['x'], ...over,
});
/** A good with nothing counted (no unit, no quantity): what a rental and a wish to rent send. */
const bare = (over: Partial<ListingDraft> = {}): ListingDraft => ({
  title: 'حفار للإيجار', categoryKey: 'excavator', offerType: 'rent', uploadIds: ['x'], ...over,
});
/** A price as the app sends one: per one unit. */
const priced = (price: number): Partial<ListingDraft> => ({ price, priceUnit: 'perUnit' });

describe('createListing refuses before it writes', () => {
  test('a full queue — ten waiting — is refused before any row is written or any savepoint opened (H4a)', async () => {
    const f = fakeDb({ waiting: MAX_PENDING });
    assert.equal((await createListing(f.db, draft())).outcome, 'too_many_pending');
    assert.equal(f.wrote(), false, 'the eleventh was written before it was refused');
    assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)));
    // Nine waiting: the tenth goes through.
    const g = fakeDb({ waiting: MAX_PENDING - 1 });
    await createListing(g.db, draft());
    assert.equal(g.wrote(), true);
  });

  test('an offer nobody lists, a category nobody has, and a pair that is not in the catalogue', async () => {
    for (const [what, d] of [
      ['unknown_offer', draft({ offerType: 'nothingLikeThis' })],
      ['unknown_category', draft({ categoryKey: 'nothingLikeThis' })],
      ['offer_not_for_category', draft({ offerType: 'dailyRent' })],
    ] as const) {
      const f = fakeDb();
      const out = await createListing(f.db, d);
      assert.equal(out.outcome, what);
      assert.equal(f.wrote(), false, `${what} was decided after the row was written`);
      // And nothing was even opened: a refusal this early needs no savepoint to undo.
      assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), `${what} opened a savepoint it did not need`);
    }
  });

  test('THE FOUR MODES (goods B12a): every old offer is refused as one the type is not listed under, before its pair is asked, whatever the flag says', async () => {
    const known = {
      offers: { sale: 'sale', clearance: 'sale', exchange: 'sale', dailyRent: 'rent', weeklyRent: 'rent', monthlyRent: 'rent', withOperator: 'rent' },
      types: ['cement'],
      // Every old pair is in the catalogue here, as on a database seeded before the retired flags: the door refuses it all the same.
      pairs: ['cement/sale', 'cement/clearance', 'cement/exchange', 'cement/dailyRent', 'cement/weeklyRent', 'cement/monthlyRent', 'cement/withOperator'],
    };
    for (const offerType of ['clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator']) {
      for (const [door, run] of [
        ['create', (f: ReturnType<typeof fakeDb>) => createListing(f.db, draft({ offerType }))],
        ['edit', (f: ReturnType<typeof fakeDb>) => editListing(f.db, '01890a5d-ac96-774b-bcce-b30209a00001', draft({ offerType }))],
      ] as const) {
        const f = fakeDb(known);
        assert.equal((await run(f)).outcome, 'offer_not_for_category', `${door} ${offerType}`);
        assert.ok(!f.sql.some((s) => /FROM listing_type_offers/.test(s)), `${door} ${offerType}: its pair was asked, so a database seeded before the flags lets it through`);
        assert.equal(f.wrote(), false, `${door} ${offerType}: written before it was refused`);
      }
    }
    // The four modes go on to their pair: a sale is asked about and written.
    const f = fakeDb(known);
    assert.equal((await createListing(f.db, draft())).outcome, 'created');
    assert.ok(f.sql.some((s) => /FROM listing_type_offers/.test(s)));
  });

  test('a place that is not a real city, and a district without one', async () => {
    const f = fakeDb();
    assert.equal((await createListing(f.db, draft({ cityId: 999 }))).outcome, 'unknown_city');
    assert.equal(f.wrote(), false);
    // A district with no city named is not a place either: `(district_id, city_id)` is a
    // composite foreign key, so the district alone says nothing.
    const g = fakeDb();
    assert.equal((await createListing(g.db, draft({ districtId: 4 }))).outcome, 'unknown_city');
    assert.equal(g.wrote(), false);
  });

  test('a listing that is not `wanted` needs a photograph, and `wanted` does not', async () => {
    const f = fakeDb();
    const out = await createListing(f.db, draft({ uploadIds: [] }));
    assert.equal(out.outcome, 'needs_a_photo');
    // THE POINT OF SAYING IT HERE: the photo floor is a DEFERRED constraint, so without this
    // the row would be written, the route would answer 200, and the COMMIT on the way out
    // would raise — a 500 after a success.
    assert.equal(f.wrote(), false);
    // `wanted` reaches the insert with no pictures at all.
    const g = fakeDb();
    await createListing(g.db, draft({ offerType: 'wantedBuy', uploadIds: [] }));
    assert.equal(g.wrote(), true, 'a wanted listing was refused for having no photograph');
  });

  test('the offer group is READ, and the row never names a column the seller may not set', async () => {
    const f = fakeDb();
    await createListing(f.db, draft({ offerType: 'wantedBuy', uploadIds: [] }));
    const insert = f.sql.find((s) => /^INSERT INTO listings/.test(s));
    assert.ok(insert, 'no insert was issued, so this measures nothing');
    // The group is asked for, not taken from the draft.
    assert.ok(f.sql.some((s) => /FROM listing_offer_types/.test(s)));
    // The whole statement, not just its first line: the column list is what matters.
    const whole = (await (async () => {
      const g = fakeDb(); const seen: string[] = [];
      const spy = { async query(text: string, v: unknown[] = []) { seen.push(text); return g.db.query(text, v); } };
      await createListing(spy, draft({ offerType: 'wantedBuy', uploadIds: [] }));
      return seen.find((s) => /INSERT INTO listings/.test(s))!;
    })());
    for (const forbidden of ['status', 'expires_at', 'posted_at', 'owner_visible', 'migrated',
                             'review_note', 'reviewed_at', 'reviewed_by', 'legacy_slug', 'deleted_at']) {
      assert.ok(!new RegExp(`\\b${forbidden}\\b`).test(whole.split('VALUES')[0]),
        `the insert names ${forbidden}, which the app role may not write`);
    }
    // And it does name the owner as the database's own answer, never as a parameter.
    assert.match(whole, /app_account_id\(\)/);
  });
});

// THE MODE RULES OF THE DOOR (goods plan B1b, and the four modes of B12a: goods/b12 PLAN v2 §4). `priceRefusal` is pure, so each rule is
// a row; the createListing/editListing tests below hold WHERE it runs (before any row is written, and before the unit is looked up), and
// the database half proves the status and the field. 0574's `listing_mode_problem` holds the same rules under the door, in the same order.
describe('what the door holds a rent, a long period and a lowest order to', () => {
  const rent = (over: Partial<ListingDraft> = {}): ListingDraft => bare(over);

  test('the six periods are the enum\'s time members, in the order a reader counts them', () => {
    assert.deepEqual([...TIMED_PRICE_UNITS], ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear']);
    for (const p of TIMED_PRICE_UNITS) assert.ok((PRICE_UNITS as readonly string[]).includes(p), `${p} is not a price unit`);
  });

  test('a rent: each period passes, with a price and without one', () => {
    for (const unit of TIMED_PRICE_UNITS) {
      assert.equal(priceRefusal(rent({ priceUnit: unit, price: 450 })), null, `${unit} with a price`);
      assert.equal(priceRefusal(rent({ priceUnit: unit })), null, `${unit} with no price: «السعر عند الطلب» still says its period`);
      assert.equal(priceRefusal(rent({ priceUnit: unit, price: null, quantity: 0, minOrder: 0, unitKey: null })), null, `${unit}, zero and null are none`);
    }
  });

  test('a rent with no period is refused by name — none, null, `unstated`, with or without a price', () => {
    for (const over of [{}, { priceUnit: null }, { priceUnit: 'unstated' }, { price: 450 }, { price: 450, priceUnit: null }, { price: 450, priceUnit: 'unstated' }] as Partial<ListingDraft>[]) {
      assert.deepEqual(priceRefusal(rent(over)), { outcome: 'rent_period_required' }, JSON.stringify(over));
    }
  });

  test('a rent priced by anything that is not a period is the SAME refusal as one with no period, and the period is asked before the quantity', () => {
    // Not pathwalk's `price_unit_not_for_offer`: that is a time unit on an offer that is NOT a hire. A rent priced `total` or `perUnit` is a
    // rent with no period (the lead's decision, 25 Nov 2026), and «اختر مدة الإيجار» is what tells its seller what to do.
    for (const unit of ['total', 'perUnit', 'unstated', 'perFortnight', '']) {
      assert.deepEqual(priceRefusal(rent({ priceUnit: unit })), { outcome: 'rent_period_required' }, JSON.stringify(unit));
    }
    assert.deepEqual(priceRefusal(rent({ unitKey: 'وحدة', quantity: 3 })), { outcome: 'rent_period_required' }, 'no period, a unit and a quantity: the period is first');
    assert.deepEqual(priceRefusal(rent({ priceUnit: 'total', unitKey: 'وحدة' })), { outcome: 'rent_period_required' });
    assert.deepEqual(priceRefusal(rent({ priceUnit: 'perUnit', unitRaw: 'رول', minOrder: 2 })), { outcome: 'rent_period_required' });
  });

  test('a rent has no unit and no amount: the unit is named as the unit, the quantity and the lowest order as the quantity', () => {
    const day = { priceUnit: 'perDay' };
    for (const unitKey of ['وحدة', 'قطعة', 'not-a-unit', '']) {
      assert.deepEqual(priceRefusal(rent({ ...day, unitKey })), { outcome: 'rent_has_no_quantity', field: 'unitKey' }, `unitKey ${JSON.stringify(unitKey)}`);
    }
    assert.deepEqual(priceRefusal(rent({ ...day, quantity: 1 })), { outcome: 'rent_has_no_quantity', field: 'quantity' });
    assert.deepEqual(priceRefusal(rent({ ...day, quantity: 0.001 })), { outcome: 'rent_has_no_quantity', field: 'quantity' });
    assert.deepEqual(priceRefusal(rent({ ...day, minOrder: 1 })), { outcome: 'rent_has_no_quantity', field: 'quantity' });
    // The seller's own unit words are a unit too (`unitRaw`): the same refusal, on the same field, the empty string included; null is none.
    for (const unitRaw of ['رول', 'x', '', ' ']) {
      assert.deepEqual(priceRefusal(rent({ ...day, unitRaw })), { outcome: 'rent_has_no_quantity', field: 'unitKey' }, `unitRaw ${JSON.stringify(unitRaw)}`);
    }
    assert.equal(priceRefusal(rent({ ...day, unitRaw: null })), null, 'a null unitRaw is none');
    assert.equal(priceRefusal(rent({ ...day, unitKey: null, unitRaw: null, quantity: 0, minOrder: 0 })), null);
    // The unit is looked at first when both are there, and the unit words before the amount.
    assert.deepEqual(priceRefusal(rent({ ...day, unitKey: 'وحدة', quantity: 2 })), { outcome: 'rent_has_no_quantity', field: 'unitKey' });
    assert.deepEqual(priceRefusal(rent({ ...day, unitRaw: 'رول', quantity: 2 })), { outcome: 'rent_has_no_quantity', field: 'unitKey' });
  });

  test('THE FOUR MODES (goods B12a): a sale and a wish to buy are in a unit, with a quantity, priced per unit or not at all; a wish has no lowest order', () => {
    const wish = (over: Partial<ListingDraft> = {}) => draft({ offerType: 'wantedBuy', ...over });
    // What the app sends passes: a unit, a quantity, a price per unit or none (null and `unstated` are both «no per»).
    for (const d of [draft(), draft(priced(22)), draft({ priceUnit: 'unstated' }), draft({ minOrder: 10 }), draft({ quantity: 0.001 }),
      wish(), wish(priced(20)), wish({ minOrder: 0 }), wish({ priceUnit: 'unstated' })]) {
      assert.equal(priceRefusal(d), null, JSON.stringify(d));
    }
    for (const [d, outcome] of [
      [draft({ unitKey: null }), 'unit_required'],
      [draft({ unitKey: undefined, unitRaw: 'شيكارة' }), 'unit_required'],
      // A unit of the list AND words beside it (goods E18): a row holds one or the other (listings_check1), the empty words included.
      [draft({ unitRaw: 'شيكارة' }), 'unit_words_beside_unit'],
      [draft({ unitRaw: '' }), 'unit_words_beside_unit'],
      [wish({ unitRaw: 'رول', price: 20, priceUnit: 'total' }), 'unit_words_beside_unit'],
      [wish({ unitKey: undefined }), 'unit_required'],
      [draft({ quantity: 0 }), 'quantity_required'],
      [draft({ quantity: undefined }), 'quantity_required'],
      [wish({ quantity: 0, price: 20, priceUnit: 'total' }), 'quantity_required'],
      [wish({ minOrder: 1 }), 'wish_has_no_lowest_order'],
      [wish({ minOrder: 0.001, price: 20, priceUnit: 'total' }), 'wish_has_no_lowest_order'],
      [draft({ price: 18000, priceUnit: 'total' }), 'unit_price_required'],
      [draft({ price: 500 }), 'unit_price_required'],
      [draft({ price: 500, priceUnit: 'unstated' }), 'unit_price_required'],
      [draft({ priceUnit: 'perUnit' }), 'unit_price_required'],
      [draft({ priceUnit: 'total' }), 'unit_price_required'],
      [wish({ price: 20, priceUnit: 'total' }), 'unit_price_required'],
      [draft({ price: 500, priceUnit: 'total', minOrder: 11 }), 'unit_price_required'],
      // A time unit on either is the time-unit rule's, which the door asks first (below); alone, this rule calls it not a unit price.
      [draft({ priceUnit: 'perDay' }), 'unit_price_required'],
    ] as const) assert.deepEqual(priceRefusal(d), { outcome }, JSON.stringify(d));
  });

  test('an old offer is not this rule\'s: priceRefusal says nothing of it, because the door refuses it as an offer first (above)', () => {
    for (const offerType of ['clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator']) {
      for (const priceUnit of [...TIMED_PRICE_UNITS, 'total', null]) {
        assert.equal(priceRefusal(draft({ offerType, priceUnit, price: 900, minOrder: 11 })), null, `${offerType} ${priceUnit}`);
      }
    }
  });

  test('pathwalk\'s time-unit rule: the six periods count as time, and `rent` is a hire like the four old ones and a wish to rent', () => {
    // [offer, the group the catalogue gives it, whether its price may count time]: the nine of the app, and the tenth that 0517 adds.
    for (const [offerType, group, timed] of [
      ['sale', 'sale', false], ['clearance', 'sale', false], ['exchange', 'sale', false], ['wantedBuy', 'wanted', false],
      ['dailyRent', 'rent', true], ['weeklyRent', 'rent', true], ['monthlyRent', 'rent', true], ['withOperator', 'rent', true],
      ['wantedRent', 'wanted', true], ['rent', 'rent', true],
    ] as const) assert.equal(takesTimedPrice(offerType, group), timed, offerType);
  });

  test('createListing and editListing refuse a time unit on an offer that is not a hire, all six of them, by pathwalk\'s one reason', async () => {
    const known = {
      offers: { sale: 'sale', rent: 'rent', wantedRent: 'wanted' }, types: ['excavator', 'cement'],
      pairs: ['cement/sale', 'excavator/rent', 'excavator/wantedRent'],
    };
    for (const unit of TIMED_PRICE_UNITS) {
      const f = fakeDb(known);
      assert.equal((await createListing(f.db, draft({ priceUnit: unit }))).outcome, 'price_unit_not_for_offer', `create sale ${unit}`);
      assert.equal(f.wrote(), false, `${unit}: written before it was refused`);
      assert.ok(!f.sql.some((s) => /FROM listing_type_units/.test(s)), `${unit}: the unit was asked about first`);
      const g = fakeDb(known);
      const edited = await editListing(g.db, '01890a5d-ac96-774b-bcce-b30209a00001', draft({ priceUnit: unit }));
      assert.equal(edited.outcome, 'price_unit_not_for_offer', `edit sale ${unit}`);
      assert.ok(!g.sql.some((s) => /^UPDATE listings/.test(s)), `${unit}: the edit wrote before it refused`);
      // A hire takes it: `rent` and a wish to rent are past that rule (and write).
      const h = fakeDb(known);
      assert.equal((await createListing(h.db, bare({ priceUnit: unit }))).outcome, 'created', `rent ${unit}`);
      const w = fakeDb(known);
      assert.equal((await createListing(w.db, bare({ offerType: 'wantedRent', priceUnit: unit, uploadIds: [] }))).outcome, 'created', `wantedRent ${unit}`);
    }
  });

  test('THE EDIT KEEPS NO OLD TIME UNIT (goods B12a, D2): the row is not read for one, and an edit keeping it on a sale is refused like a create', async () => {
    const known = { offers: { sale: 'sale' }, types: ['cement'], pairs: ['cement/sale'] };
    for (const unit of TIMED_PRICE_UNITS) {
      const f = fakeDb(known);
      assert.equal((await editListing(f.db, '01890a5d-ac96-774b-bcce-b30209a00001', draft({ ...priced(45), priceUnit: unit }))).outcome, 'price_unit_not_for_offer', unit);
      assert.ok(!f.sql.some((s) => /FROM listings\b/.test(s) && /price_unit/.test(s) && !/^UPDATE/.test(s)), `${unit}: the row was read for the price unit it already holds`);
    }
  });

  test('a lowest order above the quantity is a sale\'s refusal, by a thousandth too; a wish has none at all, a rental counts nothing', () => {
    assert.deepEqual(priceRefusal(draft({ quantity: 10, minOrder: 11 })), { outcome: 'min_order_above_quantity' });
    assert.deepEqual(priceRefusal(draft({ quantity: 0.5, minOrder: 0.501 })), { outcome: 'min_order_above_quantity' }, 'by a thousandth');
    assert.equal(priceRefusal(draft({ quantity: 10, minOrder: 10 })), null, 'equal is fine');
    assert.equal(priceRefusal(draft({ quantity: 10, minOrder: 1 })), null);
    // A sale with no quantity is that refusal now (goods B12a), not a lowest order the table's CHECK lets stand.
    assert.deepEqual(priceRefusal(draft({ quantity: 0, minOrder: 5 })), { outcome: 'quantity_required' });
    assert.deepEqual(priceRefusal(draft({ quantity: undefined, minOrder: 5 })), { outcome: 'quantity_required' }, 'quantity not sent');
    assert.deepEqual(priceRefusal(draft({ offerType: 'wantedBuy', quantity: 10, minOrder: 11 })), { outcome: 'wish_has_no_lowest_order' });
    for (const offerType of ['rent', 'wantedRent']) {
      assert.deepEqual(priceRefusal(bare({ offerType, priceUnit: 'perDay', minOrder: 1 })), { outcome: 'rent_has_no_quantity', field: 'quantity' }, offerType);
    }
  });

  test('a draft that earns two refusals gets pathwalk\'s first: a time unit on a sale, then a lowest order above the quantity', async () => {
    const known = { offers: { sale: 'sale' }, types: ['cement'], pairs: ['cement/sale'] };
    const both = draft({ priceUnit: 'perYear', quantity: 1, minOrder: 2 });
    assert.deepEqual(priceRefusal(both), { outcome: 'unit_price_required' }, 'this rule alone would say the price is not per unit');
    assert.equal((await createListing(fakeDb(known).db, both)).outcome, 'price_unit_not_for_offer', 'create');
    assert.equal((await editListing(fakeDb(known).db, '01890a5d-ac96-774b-bcce-b30209a00001', both)).outcome, 'price_unit_not_for_offer', 'edit');
    // And with the time unit gone, the lowest order is what is said.
    assert.equal((await createListing(fakeDb(known).db, draft({ quantity: 1, minOrder: 2 }))).outcome, 'min_order_above_quantity');
  });

  test('createListing and editListing refuse by name before any write, and before the unit is looked up', async () => {
    const known = {
      offers: { rent: 'rent', sale: 'sale', wantedBuy: 'wanted' }, types: ['excavator', 'cement'],
      pairs: ['excavator/rent', 'cement/sale', 'cement/wantedBuy'],
    };
    for (const [what, d] of [
      ['rent_period_required', rent()],
      ['rent_period_required', rent({ priceUnit: 'total' })],
      ['rent_has_no_quantity', rent({ priceUnit: 'perDay', unitKey: 'a-unit-the-catalogue-does-not-have' })],
      ['rent_has_no_quantity', rent({ priceUnit: 'perDay', unitRaw: 'رول' })],
      ['min_order_above_quantity', draft({ quantity: 1, minOrder: 2 })],
      // goods B12a: the unit's absence is said before the unit is looked up, so it is never called unknown.
      ['unit_required', draft({ unitKey: null })],
      ['quantity_required', draft({ quantity: 0 })],
      ['wish_has_no_lowest_order', draft({ offerType: 'wantedBuy', minOrder: 1 })],
      ['unit_price_required', draft({ price: 500, priceUnit: 'total' })],
    ] as const) {
      const f = fakeDb(known);
      const made = await createListing(f.db, d);
      assert.equal(made.outcome, what, `create ${what}`);
      assert.equal(f.wrote(), false, `${what}: written before it was refused`);
      assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), `${what} opened a savepoint`);
      assert.ok(!f.sql.some((s) => /FROM listing_type_units/.test(s)), `${what}: the unit was asked about first, so a rent's unit would be called unknown`);
      const g = fakeDb(known);
      const edited = await editListing(g.db, '01890a5d-ac96-774b-bcce-b30209a00001', d);
      assert.equal(edited.outcome, what, `edit ${what}`);
      assert.ok(!g.sql.some((s) => /^UPDATE listings/.test(s)), `${what}: the edit wrote before it refused`);
      assert.ok(!g.sql.some((s) => /FROM listing_type_units/.test(s)), `${what}: the edit asked about the unit first`);
    }
    // The pair is asked BEFORE the rent rules: a rent of a type that is never rented is that type's refusal, not the rent's.
    const f = fakeDb(known);
    assert.equal((await createListing(f.db, draft({ offerType: 'rent' }))).outcome, 'offer_not_for_category');
  });
});

describe('a fraction in a whole-number question is refused BEFORE anything is written (goods E6S, the position of the check)', () => {
  // `cement` is for sale, in a materials group, so its questions are its own plus COMMON, UNIT and SUPPLY: `packSize` is a UNIT
  // integer, 1 to 10000 (the catalogue's own row, written out here). The position of the check is not observable through rows or
  // notices (`withActor` rolls the whole transaction back on a throw), so the statement recorder is the only thing that can say
  // «refused before the SAVEPOINT and the INSERT»: it is the named killer of a filter moved after the write.
  const catalogue = {
    fields: [{ owner_key: 'UNIT', key: 'packSize', kind: 'integer', options: null, min_value: '1', max_value: '10000' }],
    typeGroups: [{ key: 'cement', group_key: 'binders' }],
    families: [{ key: 'binders', family_key: 'materials' }],
  };
  const known = { catalogue, offers: { sale: 'sale' }, types: ['cement'], pairs: ['cement/sale'] };
  const ID = '01890a5d-ac96-774b-bcce-b30209a00001';
  const refusedWhole = (e: unknown) => e instanceof SpecNotWhole && e.field === 'packSize';

  test('createListing: a fraction is thrown by name before the savepoint and the INSERT; the same body with a whole number writes', async () => {
    resetListingCatalogue();
    try {
      for (const fraction of [12.5, '12.5']) {
        resetListingCatalogue();   // it is read once per process, and this fake must be asked
        const f = fakeDb(known);
        await assert.rejects(createListing(f.db, draft({ specs: { packSize: fraction } })), refusedWhole, JSON.stringify(fraction));
        assert.equal(f.wrote(), false, 'the row was written before the fraction was refused');
        assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), 'a savepoint was opened for a draft that could not be written');
        assert.ok(f.sql.some((s) => /^SELECT owner_key, key, kind/.test(s)), 'the catalogue was never read, so this refused nothing');
      }
      const g = fakeDb(known);
      assert.equal((await createListing(g.db, draft({ specs: { packSize: 12 } }))).outcome, 'created');
      assert.equal(g.wrote(), true, 'a whole number was refused');
      assert.deepEqual(g.specsWritten(), { packSize: 12 }, 'the answer was not kept: the catalogue did not apply');
      // A fraction below the minimum is the silent drop, not a refusal (range first): written, and the key is not in it.
      const h = fakeDb(known);
      assert.equal((await createListing(h.db, draft({ specs: { packSize: 0.5, other: 1 } }))).outcome, 'created');
      assert.deepEqual(h.specsWritten(), {}, 'range first: dropped, and not refused');
    } finally { resetListingCatalogue(); }
  });

  test('editListing: the same, before the savepoint and the UPDATE', async () => {
    resetListingCatalogue();
    try {
      const f = fakeDb(known);
      await assert.rejects(editListing(f.db, ID, draft({ specs: { packSize: 12.5 } })), refusedWhole);
      assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), 'a savepoint was opened for an edit that could not be written');
      assert.ok(!f.sql.some((s) => /^UPDATE listings/.test(s)), 'the edit wrote before it refused the fraction');
      assert.ok(f.sql.some((s) => /^SELECT owner_key, key, kind/.test(s)), 'the catalogue was never read, so this refused nothing');
      const g = fakeDb(known);
      await editListing(g.db, ID, draft({ specs: { packSize: 12 } }));
      assert.ok(g.sql.some((s) => /^UPDATE listings/.test(s)), 'a whole number was refused');
      assert.deepEqual(g.specsWritten(), { packSize: 12 }, 'the answer was not kept: the catalogue did not apply');
    } finally { resetListingCatalogue(); }
  });
});

describe('the seller\'s words and the number are asked BEFORE anything is written (goods E1, the position of the check)', () => {
  const ID = '01890a5d-ac96-774b-bcce-b30209a00001';
  const asksWords = (sql: string[]) => sql.filter((q) => /parse_loose_price/.test(q)).length;

  test('empty words ask nothing at all: no round trip on the common path, however the price is', async () => {
    for (const over of [{}, { priceText: '' }, priced(500), { priceText: '', price: null }]) {
      const f = fakeDb();
      assert.equal((await createListing(f.db, draft(over))).outcome, 'created', JSON.stringify(over));
      assert.equal(asksWords(f.sql), 0, `${JSON.stringify(over)}: the database was asked about words that are not there`);
      const g = fakeDb();
      await editListing(g.db, ID, draft(over));
      assert.equal(asksWords(g.sql), 0, `edit ${JSON.stringify(over)}`);
    }
    // And the function itself, with nothing to ask.
    const h = fakeDb({ disagrees: true });
    assert.equal(await priceTextDisagrees(h.db, {}), false);
    assert.equal(await priceTextDisagrees(h.db, { priceText: '', price: 1 }), false);
    assert.equal(h.asked.length, 0);
  });

  test('createListing: words the database says disagree are refused by name before the savepoint and the INSERT; agreeing words write', async () => {
    const f = fakeDb({ disagrees: true });
    assert.deepEqual(await createListing(f.db, draft({ priceText: '5000', ...priced(4000) })), { outcome: 'price_text_disagrees' });
    assert.equal(f.wrote(), false, 'the row was written before the words were refused');
    assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), 'a savepoint was opened for a draft that could not be written');
    assert.equal(asksWords(f.sql), 1, 'the words were never asked about, so this refused nothing');
    const g = fakeDb({ disagrees: false });
    assert.equal((await createListing(g.db, draft({ priceText: '5000', ...priced(5000) }))).outcome, 'created');
    assert.equal(g.wrote(), true, 'agreeing words were refused');
  });

  test('editListing: the same, before the savepoint and the UPDATE', async () => {
    const f = fakeDb({ disagrees: true });
    assert.deepEqual(await editListing(f.db, ID, draft({ priceText: '5000', price: null })), { outcome: 'price_text_disagrees' });
    assert.ok(!f.sql.some((s) => /^SAVEPOINT/.test(s)), 'a savepoint was opened for an edit that could not be written');
    assert.ok(!f.sql.some((s) => /^UPDATE listings/.test(s)), 'the edit wrote before it refused the words');
    assert.equal(asksWords(f.sql), 1);
    const g = fakeDb({ disagrees: false });
    await editListing(g.db, ID, draft({ priceText: '5000', ...priced(5000) }));
    assert.ok(g.sql.some((s) => /^UPDATE listings/.test(s)), 'agreeing words were refused');
  });

  test('the database is asked with the RAW words and the price as sent (null when there is none), and its answer is only ever `true` for a refusal', async () => {
    const f = fakeDb();
    await createListing(f.db, draft({ priceText: ' ٥٠٠٠ ', ...priced(4000) }));
    await createListing(f.db, draft({ priceText: '5000' }));
    await editListing(f.db, ID, draft({ priceText: 'من 500 إلى 1000', price: null }));
    assert.deepEqual(f.asked, [[' ٥٠٠٠ ', 4000], ['5000', null], ['من 500 إلى 1000', null]]);
    // A NULL answer, or no row, is never «disagrees»: nothing here may fail closed on a fake that answers nothing, and nothing may refuse on a NULL.
    for (const disagrees of [null, undefined, false] as const) {
      assert.equal(await priceTextDisagrees(fakeDb({ disagrees }).db, { priceText: '5000', price: 1 }), false, String(disagrees));
    }
    assert.equal(await priceTextDisagrees({ query: async () => ({ rows: [] }) }, { priceText: '5000', price: 1 }), false, 'no row');
    assert.equal(await priceTextDisagrees(fakeDb({ disagrees: true }).db, { priceText: '5000', price: 1 }), true);
  });

  test('the pure refusals come first: a lowest order above the quantity is that refusal, and the words are not asked about', async () => {
    const d = draft({ priceText: '5000', ...priced(4000), quantity: 1, minOrder: 2 });
    const f = fakeDb({ disagrees: true });
    assert.equal((await createListing(f.db, d)).outcome, 'min_order_above_quantity');
    assert.equal(asksWords(f.sql), 0);
    const g = fakeDb({ disagrees: true });
    assert.equal((await editListing(g.db, ID, d)).outcome, 'min_order_above_quantity');
    assert.equal(asksWords(g.sql), 0);
  });
});
