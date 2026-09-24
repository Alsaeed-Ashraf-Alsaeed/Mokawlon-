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
import { createListing, MAX_PENDING, type ListingDraft } from '../../core/src/listing-write.ts';

/** Answers the catalogue lookups from a table, and records everything it is asked. */
function fakeDb(known: {
  offers?: Record<string, string>; types?: string[]; pairs?: string[]; cities?: Record<number, number>;
  /** How many of the seller's listings are waiting (H4a's cap). */
  waiting?: number;
} = {}) {
  const offers = known.offers ?? { sale: 'sale', wantedBuy: 'wanted', dailyRent: 'rent' };
  const types = known.types ?? ['cement'];
  const pairs = known.pairs ?? ['cement/sale', 'cement/wantedBuy'];
  const cities = known.cities ?? { 7: 3 };
  const sql: string[] = [];
  const db = {
    async query(text: string, values: unknown[] = []) {
      sql.push(text.trim().split('\n')[0].trim());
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
  return { db, sql, wrote: () => sql.some((s) => /^INSERT INTO listings/.test(s)) };
}

const draft = (over: Partial<ListingDraft> = {}): ListingDraft => ({
  title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: ['x'], ...over,
});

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
