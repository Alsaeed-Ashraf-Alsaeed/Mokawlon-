// منصة مقاولون — place names to ids and back (core/src/places.ts), over a written-out catalogue.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { placeCatalogue, tradeCatalogue, placeFilter, placeNamesOf, NO_PLACE, type PlaceCatalogue } from '../../core/src/places.ts';

// A seat (the region and its capital share a name), an ordinary city in that region,
// a second region, and a district name that repeats in two cities — the shapes the
// Firestore board's tag rules turn on.
const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: 'الرياض' }, { id: 2, name: 'الشرقية' }],
  cities: [
    { id: 10, name: 'الرياض', regionId: 1, isRegion: true },
    { id: 11, name: 'الخرج', regionId: 1, isRegion: false },
    { id: 20, name: 'الدمام', regionId: 2, isRegion: false },
  ],
  districts: [
    { id: 100, cityId: 10, name: 'العليا' },
    { id: 101, cityId: 10, name: 'العزيزية' },
    { id: 200, cityId: 20, name: 'العزيزية' },
  ],
};

describe('placeFilter keeps the Firestore board\'s meaning', () => {
  const cases: [string, string | null | undefined, string | null | undefined, unknown][] = [
    ['no place is no filter', undefined, undefined, {}],
    ['a blank place is no filter', '  ', 'العليا', {}],
    ['a region name is the whole region', 'الشرقية', undefined, { region: 2 }],
    ['a seat, with no district, is the province — the wider default', 'الرياض', undefined, { region: 1 }],
    ['a seat with a listed district of its city narrows to the district', 'الرياض', 'العليا', { district: 100 }],
    ['an ordinary city is that city', 'الخرج', undefined, { city: 11 }],
    ['a district that is not listed for the city is ignored', 'الخرج', 'العليا', { city: 11 }],
    ['a repeated district name resolves within ITS city', 'الدمام', 'العزيزية', { district: 200 }],
    ['surrounding spaces are not part of a name', ' الدمام ', ' العزيزية ', { district: 200 }],
    ['a place in no catalogue matches nothing, never everything', 'أتلانتس', undefined, NO_PLACE],
  ];
  for (const [name, place, district, want] of cases) {
    test(name, () => assert.deepEqual(placeFilter(CAT, place, district), want));
  }
});

// F-sweep F03 (0564): the catalogue names «مكة المكرمة» and «الجوف» bare; the paused site's canonical spelling still
// stretches them with a tatweel (U+0640). The tatweel is the ONE difference forgiven, either way round.
describe('placeFilter forgives the tatweel and nothing else (F03)', () => {
  const MECCA: PlaceCatalogue = {
    regions: [{ id: 2, name: 'مكة المكرمة' }, { id: 13, name: 'الجوف' }],
    cities: [
      { id: 30, name: 'مكة المكرمة', regionId: 2, isRegion: true },
      { id: 31, name: 'جدة', regionId: 2, isRegion: false },
      { id: 40, name: 'الجوف', regionId: 13, isRegion: true },
    ],
    districts: [{ id: 300, cityId: 30, name: 'العزيزية' }, { id: 301, cityId: 31, name: 'الروضة' }],
  };
  const cases: [string, string, string | undefined, unknown][] = [
    ['the bare name is the region', 'مكة المكرمة', undefined, { region: 2 }],
    ['the site\'s spelling, with the tatweel, is the same region', 'مكـة المكرمة', undefined, { region: 2 }],
    ['the second one too', 'الجـوف', undefined, { region: 13 }],
    ['and its district narrows within it', 'مكـة المكرمة', 'العزيزية', { district: 300 }],
    ['a catalogue still spelling the tatweel answers a bare name', 'جدة', 'الروضة', { district: 301 }],
    // WRONG PICK: the forgiveness is the tatweel only. An alias spelling is the caller's to canonicalise (canonicalCity),
    // so a broader fold (ة/ه) here would be a second, drifting copy of it.
    ['an alias spelling still matches nothing', 'مكه المكرمه', undefined, NO_PLACE],
    ['a tatweel inside an unknown name does not make it known', 'أتلانـتس', undefined, NO_PLACE],
  ];
  for (const [name, place, district, want] of cases) {
    test(name, () => assert.deepEqual(placeFilter(MECCA, place, district), want));
  }
  test('CONTROL: the old catalogue, still spelled with the tatweel, answers the bare name the app now sends', () => {
    const OLD: PlaceCatalogue = {
      regions: [{ id: 2, name: 'مكـة المكرمة' }],
      cities: [{ id: 30, name: 'مكـة المكرمة', regionId: 2, isRegion: true }],
      districts: [{ id: 300, cityId: 30, name: 'العزيزية' }],
    };
    assert.deepEqual(placeFilter(OLD, 'مكة المكرمة'), { region: 2 });
    // The CITY is found too, not only the region: its district narrows the filter.
    assert.deepEqual(placeFilter(OLD, 'مكة المكرمة', 'العزيزية'), { district: 300 });
  });
});

describe('placeNamesOf prints what a card shows', () => {
  test('ids to names', () => {
    assert.deepEqual(placeNamesOf(CAT, { cityId: 20, districtId: 200 }), { city: 'الدمام', district: 'العزيزية' });
  });
  test('the chosen district wins over what was typed', () => {
    assert.deepEqual(placeNamesOf(CAT, { cityId: 10, districtId: 100, districtRaw: 'حي آخر' }),
      { city: 'الرياض', district: 'العليا' });
  });
  test('the typed district when none was chosen, and nothing when neither', () => {
    assert.deepEqual(placeNamesOf(CAT, { cityId: 11, districtId: null, districtRaw: ' حي النرجس ' }),
      { city: 'الخرج', district: 'حي النرجس' });
    assert.deepEqual(placeNamesOf(CAT, { cityId: null, districtId: null, districtRaw: '  ' }),
      { city: null, district: null });
  });
  test('an id the catalogue does not hold is no name, not a crash', () => {
    assert.deepEqual(placeNamesOf(CAT, { cityId: 999, districtId: 999 }), { city: null, district: null });
  });
});

test('placeCatalogue maps the rows it is given, and reads only reference tables', async () => {
  const seen: string[] = [];
  const db = { query: async (sql: string) => {
    seen.push(sql);
    if (/FROM regions/.test(sql)) return { rows: [{ id: '1', name_ar: 'الرياض' }] };
    if (/FROM cities/.test(sql)) return { rows: [{ id: 10, name_ar: 'الرياض', region_id: '1', is_region: true }] };
    return { rows: [{ id: 100, city_id: 10, name_ar: 'العليا' }] };
  } };
  assert.deepEqual(await placeCatalogue(db), {
    regions: [{ id: 1, name: 'الرياض' }],
    cities: [{ id: 10, name: 'الرياض', regionId: 1, isRegion: true }],
    districts: [{ id: 100, cityId: 10, name: 'العليا' }],
  });
  assert.equal(seen.length, 3);
  assert.ok(seen.every((s) => /FROM (regions|cities|districts)\b/.test(s)), seen.join('\n'));
});

test('tradeCatalogue maps id and label, in the catalogue\'s own order, and reads only `trades`', async () => {
  const seen: string[] = [];
  const db = {
    query: async (sql: string) => {
      seen.push(sql);
      return { rows: [{ id: 3, label: 'سباك' }, { id: '1', label: 'مقاول عام' }] };
    },
  };
  assert.deepEqual(await tradeCatalogue(db), [{ id: 3, label: 'سباك' }, { id: 1, label: 'مقاول عام' }]);
  assert.equal(seen.length, 1);
  assert.ok(/FROM trades\b/.test(seen[0]) && /ORDER BY ordinal, id/.test(seen[0]), seen[0]);
  // Reference tables only: a trade catalogue that read a request would be a different
  // thing with a different audience.
  assert.ok(!/requests|accounts|contractor/.test(seen[0]), seen[0]);
});
