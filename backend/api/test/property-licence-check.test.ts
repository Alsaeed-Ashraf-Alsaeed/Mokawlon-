// منصة مقاولون — «إعلان موثّق» on a property CARD stands on the REGA check, asked once for the page (pathwalk F31, the owner on
// 25 Nov 2026: «ad should be verified to display it is verified»), without a database.
//
// What a card said before: a typed licence number that had not lapsed read «موثّق» on the board while the moderator's own line said
// «✗ ترخيص الإعلان لدى الهيئة». The fact is `properties.ad_licence_check_id IS NOT NULL` (0484), which `properties_live` does not carry
// and which is NOT a column of CARD_COLUMNS (property_board_page's statement restates that text, and a test holds the two together).
// So every producer of a card page asks it once for the page's ids (`withLicenceChecks`): the board both ways, the strip, the similar
// rail, and the saved and profile lists. What these hold, producer by producer:
//   - a card whose id the check names is `adLicenceChecked: true`, one the check does not name is false (the mark is withheld by
//     silence, never granted by it);
//   - it is ONE read for the page, with exactly the ids that name a licence number, never one per card, and none at all when no card
//     names one (a «مطلوب» ad has no licence);
//   - what it asks is the table's column, by primary key, not a restated rule.
// The SQL itself against the real schema is properties.db.test.ts's, over real rows.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Queryer, listProperties, propertyBoardPage, withLicenceChecks,
} from '../../core/src/properties.ts';
import { propertyStrip, similarProperties } from '../../core/src/property-related.ts';
import { propertyCardsByIds } from '../../core/src/saved-cards.ts';

const A = '01890a5d-ac96-774b-bcce-b302099d0001';
const B = '01890a5d-ac96-774b-bcce-b302099d0002';
const W = '01890a5d-ac96-774b-bcce-b302099d0003';

const row = (over: Record<string, unknown> = {}) => ({
  id: A, slug: 'villa-sale-riyadh-malqa-7h3k9q', title: 'فيلا للبيع', description: 'وصف', property_type: 'villa',
  offer_type: 'sale', offer_group: 'sale', advertiser_role: 'owner', city_id: 3, region_id: 1, district_id: 42,
  district_raw: null, area: '400.00', price: '2500000.00', price_negotiable: true, deal_status: 'available',
  ad_license_number: '7200012345', cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  posted_at: new Date('2026-03-04T09:00:00Z'), sort_key: '2026-03-04 09:00:00.123456+00', ...over,
});

/** A page of three: A and B name a licence, W (a «مطلوب» ad) names none. The fake database says only [checked] were checked. */
function spy(checked: readonly string[], rows: Record<string, unknown>[] = [
  row({ id: A }), row({ id: B }), row({ id: W, offer_group: 'wanted', ad_license_number: '' }),
]) {
  const cards: { sql: string; params: readonly unknown[] }[] = [];
  const checks: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      if (sql.includes('ad_licence_check_id IS NOT NULL')) {
        checks.push({ sql, params });
        return { rows: (params[0] as string[]).filter((id) => checked.includes(id)).map((id) => ({ id })) };
      }
      cards.push({ sql, params });
      return { rows };
    },
  };
  return { db, cards, checks };
}

type Producer = readonly [string, (db: Queryer) => Promise<{ id: string; adLicenceChecked: boolean }[]>];
const PRODUCERS: readonly Producer[] = [
  ['the board (listProperties)', async (db) => (await listProperties(db, {})).items],
  ['the board through property_board_page', async (db) => (await propertyBoardPage(db, {})).items],
  ['the home strip', (db) => propertyStrip(db)],
  ['the similar rail', (db) => similarProperties(db, '01890a5d-ac96-774b-bcce-b302099d00ff')],
  ['the saved and profile lists', (db) => propertyCardsByIds(db, [A, B, W])],
];

describe('every card page says which of its adverts were checked at REGA', () => {
  for (const [name, read] of PRODUCERS) {
    test(`${name}: a checked advert is true, an unchecked one false, a licence-less one false`, async () => {
      const { db } = spy([A]);
      const byId = new Map((await read(db)).map((c) => [c.id, c.adLicenceChecked]));
      assert.equal(byId.get(A), true, 'the checked advert was not marked');
      assert.equal(byId.get(B), false, 'an advert with a typed number and no check was marked (the very defect)');
      assert.equal(byId.get(W), false, 'a «مطلوب» advert was marked');
    });

    test(`${name}: ONE read for the page, with exactly the ids that name a licence number`, async () => {
      const { db, checks } = spy([A, B]);
      await read(db);
      assert.equal(checks.length, 1, 'the check was asked once per card, or not once for the page');
      assert.deepEqual([...(checks[0].params[0] as string[])].sort(), [A, B].sort(),
        'the read named a card that has no licence, or left one out');
      assert.deepEqual(checks[0].params.length, 1, 'the read carries more than the ids');
      // By primary key, over the table's own column: not a rule restated here.
      assert.match(checks[0].sql, /FROM properties WHERE id = ANY\(\$1::uuid\[\]\) AND ad_licence_check_id IS NOT NULL/);
    });

    test(`${name}: nothing is asked when no card of the page names a licence`, async () => {
      const { db, checks } = spy([A], [row({ id: W, offer_group: 'wanted', ad_license_number: '' }), row({ id: B, ad_license_number: '   ' })]);
      const cards = await read(db);
      assert.equal(checks.length, 0, 'a check was read for a page nobody could have checked');
      assert.ok(cards.every((c) => c.adLicenceChecked === false));
    });
  }

  test('an empty page asks nothing, and the helper leaves the cards it is given untouched', async () => {
    const { db, checks } = spy([A], []);
    assert.deepEqual(await withLicenceChecks(db, []), []);
    assert.equal(checks.length, 0);
  });
});
