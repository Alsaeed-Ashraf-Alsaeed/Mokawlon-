// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-PQ, THE STRIP — without a database. The public property page carries no licence NUMBER (the owner, 13 and 18 Nov 2026: «any
// licence don't show the number just show a badge»; the one number every viewer reads is the REGA ad licence, `adLicenseNumber`). The
// seven licence questions of the spec catalogue are `text`, so `filterSpecs` kept their answers and the page published them to anybody
// who called `GET /api/v1/properties/:id` (the Opus review of the plan, HIGH-1, measured it with no token). The strip takes each answer
// that holds a number out of `specs` and names the question in `specLicences`, the way 0484 blanks the FAL and extra licence numbers and
// sends their marks.
//
// Held three ways: the RULE over answers written out by hand (a digit of any script strips; an answer with none stays), the SET
// against the app's own map (`kLicenceSpecBadges`, read from its source) and against the catalogue's labels, and the WIRE (the
// schema names the key; a body is the page's). The database arms, with a real create and every reader, are in
// `property-licence-strip.db.test.ts`.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type Queryer } from '../../core/src/properties.ts';
import {
  LICENCE_SPEC_KEYS, LICENCE_NUMERAL, licenceNumberGiven, withoutLicenceNumbers, resetSpecCatalogue, propertyById, PROPERTY_DETAIL_SCHEMA,
} from '../../core/src/property-detail.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';
// Written out by hand, in the app's order (`kLicenceSpecBadges`). Never read from the constant under test.
const SEVEN = ['buildingPermit', 'industrialLicense', 'tourismLicense', 'wellLicense', 'municipalLicense', 'healthLicense', 'educationLicense'];

beforeEach(() => { resetSpecCatalogue(); });

describe('the rule: an answer that holds a number is taken out, one that holds none stays', () => {
  const WRITTEN: [unknown, boolean, string][] = [
    ['12345', true, 'Western digits'],
    ['١٢٣٤', true, 'Arabic-Indic digits'],
    ['۱۲۳۴', true, 'Persian digits'],
    ['PERMIT-4455', true, 'a digit among letters'],
    ['رقم ٧ لعام 2025', true, 'a digit in a sentence'],
    ['１２３', true, 'full-width digits: no list of scripts has to be complete for a number to leave'],
    // Any NUMERAL, not only a decimal digit (review LOW-1): the create door takes each of these, and the facts table drew them to every
    // viewer as the number. Superscripts and subscripts (No), circled, parenthesized and dotted forms (No), Roman numerals (Nl).
    ['رقم ¹²³⁴⁵', true, 'superscript numerals'],
    ['₁₂₃', true, 'subscript numerals'],
    ['①②③④⑤', true, 'circled numerals'],
    ['⑴⑵⑶', true, 'parenthesized numerals'],
    ['⒈⒉⒊', true, 'numerals with a full stop'],
    ['Ⅻ', true, 'a Roman numeral (Nl)'],
    ['ⅣⅩ', true, 'Roman numerals, two'],
    ['½', true, 'a vulgar fraction (No): the strip errs towards taking out'],
    ['𝟏𝟐𝟑', true, 'mathematical bold digits (Nd, outside the BMP)'],
    // A number spelled in words is out of reach of any rule (no character class finds «سبعة آلاف»); that is accepted, and it is NOT held here.
    ['لا يوجد', false, 'no number written'],
    ['رخصة بناء', false, 'letters only, a word that names the licence is no number'],
    ['x ـ y', false, 'a tatweel and a space are no numeral'],
    ['قيد الإصدار', false, 'no number written, a state'],
    ['', false, 'nothing'],
    [12345, true, 'a stored number'],
    [0, false, 'a stored zero is no licence'],
  ];
  for (const [answer, given, why] of WRITTEN) {
    test(`${JSON.stringify(answer)} is ${given ? 'a number' : 'no number'}: ${why}`, () => {
      assert.equal(licenceNumberGiven(answer), given);
    });
  }

  test('the three scripts the app and the site have always read as digits are still numbers here, every one of the thirty', () => {
    // Written out by hand: Western 0-9, Arabic-Indic U+0660-0669, Persian U+06F0-06F9.
    const starts = [0x30, 0x660, 0x6f0];
    let n = 0;
    for (const start of starts) {
      for (let c = start; c < start + 10; c++, n++) {
        assert.equal(licenceNumberGiven(`x${String.fromCodePoint(c)}`), true, `U+${c.toString(16)} is a digit and the server does not strip it`);
      }
    }
    assert.equal(n, 30);
  });

  test('the app\'s numeral rule IS the server\'s: the same pattern and the same flag, read from property_schema.dart (review LOW-1)', () => {
    // `licenceNumberGiven` in property_schema.dart: RegExp(r'\p{N}', unicode: true). The first version of this rule was a class of three
    // scripts' digits inside the server's wider one; the lead widened both sides to any numeral, so the two are now ONE pattern, and a
    // change to either side alone fails here as well as in each side's own arms (the server's above, the app's in
    // property_deal_outcome_test.dart and property_queue_specs_test.dart).
    const dart = readFileSync(new URL('../../../mobile-app/lib/data/properties/property_schema.dart', import.meta.url), 'utf8');
    const m = /bool licenceNumberGiven\(Object\? answer\) =>[^;]*?RegExp\(r'([^']+)'(, unicode: true)?\)\.hasMatch\(answer\)/s.exec(dart);
    assert.ok(m, 'the app\'s licenceNumberGiven was not found in property_schema.dart: this test reads nothing');
    assert.equal(m[1], LICENCE_NUMERAL.source, 'the app\'s pattern is not the server\'s');
    assert.ok(m[2], 'the app\'s pattern is a class property escape: it needs unicode: true, or \\p{N} reads as the letter p');
    assert.ok(LICENCE_NUMERAL.unicode, 'the server\'s pattern needs the u flag, or \\p{N} reads as the letter p');
    assert.equal(LICENCE_NUMERAL.source, '\\p{N}', 'the rule is any numeral (Nd, Nl, No): not only a decimal digit');
  });

  test('withoutLicenceNumbers takes out each of the seven keys that holds a number, and names it, and leaves every other key as it was', () => {
    for (const key of SEVEN) {
      const out = withoutLicenceNumbers({ [key]: 'N-4455', finishing: 'لوكس', paymentPlan: 'دفعة 20% ثم أقساط', bedrooms: 3 });
      assert.deepEqual(out.specs, { finishing: 'لوكس', paymentPlan: 'دفعة 20% ثم أقساط', bedrooms: 3 }, `${key} was not taken out, or took a neighbour with it`);
      assert.deepEqual(out.specLicences, [key]);
    }
  });

  test('an answer with no number stays, and is no badge', () => {
    const out = withoutLicenceNumbers({ buildingPermit: 'لا يوجد', municipalLicense: 'قيد الإصدار' });
    assert.deepEqual(out.specs, { buildingPermit: 'لا يوجد', municipalLicense: 'قيد الإصدار' });
    assert.deepEqual(out.specLicences, []);
  });

  test('a digit in a question that is NOT a licence stays: the strip is the seven keys, not every text answer', () => {
    const out = withoutLicenceNumbers({ paymentPlan: 'خطة 12345', parcelNumber: '٤٤٠١', planNumber: '2201/ب' });
    assert.deepEqual(out.specs, { paymentPlan: 'خطة 12345', parcelNumber: '٤٤٠١', planNumber: '2201/ب' });
    assert.deepEqual(out.specLicences, []);
  });

  test('the input is not changed, and the badges come in the app\'s order whatever order the keys were stored in', () => {
    const input = { healthLicense: '9', buildingPermit: '8', finishing: 'لوكس' };
    const out = withoutLicenceNumbers(input);
    assert.deepEqual(input, { healthLicense: '9', buildingPermit: '8', finishing: 'لوكس' }, 'the caller\'s object was mutated');
    assert.deepEqual(out.specLicences, ['buildingPermit', 'healthLicense']);
  });
});

describe('the set: the server\'s seven are the app\'s seven and the catalogue\'s', () => {
  test('LICENCE_SPEC_KEYS equals kLicenceSpecBadges in property_schema.dart, read as text, in its order', () => {
    const dart = readFileSync(new URL('../../../mobile-app/lib/data/properties/property_schema.dart', import.meta.url), 'utf8');
    const block = /const Map<String, String> kLicenceSpecBadges = <String, String>\{([^}]+)\}/.exec(dart)?.[1];
    assert.ok(block, 'kLicenceSpecBadges was not found in property_schema.dart: this test reads nothing');
    const keys = [...block.matchAll(/'(\w+)':/g)].map((m) => m[1]);
    assert.deepEqual(keys, SEVEN, 'the app\'s map is not the seven this test names: change both, with the site\'s licenceBadges.ts');
    assert.deepEqual([...LICENCE_SPEC_KEYS], keys, 'the server\'s set drifted from the app\'s map');
  });
});

describe('the wire: the page names specLicences, and a body built by propertyById has no number in it', () => {
  const CATALOGUE = [
    ...SEVEN.map((key) => ({ owner_key: 'villa', key, kind: 'text', options: null })),
    { owner_key: 'villa', key: 'finishing', kind: 'choice', options: ['superLux', 'lux', 'standard'] },
    { owner_key: 'villa', key: 'paymentPlan', kind: 'text', options: null },
    { owner_key: 'villa', key: 'bathrooms', kind: 'integer', options: null, min_value: '0', max_value: '100' },
  ];
  const row = (specs: Record<string, unknown>) => ({
    id: ID, slug: 'villa-sale-7h3k9q', title: 'فيلا', description: '', property_type: 'villa', offer_type: 'sale', offer_group: 'sale',
    advertiser_role: 'owner', city_id: 3, region_id: 1, district_id: 42, district_raw: null, national_address: '', location_url: '',
    lat: null, lng: null, area: '400', price: '2500000', price_negotiable: false, deal_status: 'available',
    ad_license_number: '7200012345', ad_license_expiry: '2030-12-31', extra_license_number: '', has_disputes: false, rights_notes: '',
    specs, rooms: null, bedrooms: null, bathrooms: null, floors: null, images: [], posted_at: new Date('2026-03-04T09:00:00Z'),
  });
  const db = (specs: Record<string, unknown>): Queryer => ({
    query: async (sql) => {
      const outer = [...sql.matchAll(/\bFROM\s+([a-z_]+)/gi)].at(-1)?.[1];
      if (outer === 'properties_live') return { rows: [row(specs)] };
      if (outer === 'spec_fields') return { rows: CATALOGUE };
      if (outer === 'property_types') return { rows: [{ key: 'villa', group_key: 'residential' }] };
      throw new Error(`unexpected query on ${outer}`);
    },
  });

  test('the schema names specLicences as a list of strings, and requires it', () => {
    const schema = PROPERTY_DETAIL_SCHEMA as unknown as { properties: Record<string, unknown>; required: string[] };
    assert.deepEqual(schema.properties.specLicences, { type: 'array', items: { type: 'string' } });
    assert.ok(schema.required.includes('specLicences'));
  });

  test('every one of the seven reaches propertyById as a badge and not as a number', async () => {
    for (const key of SEVEN) {
      resetSpecCatalogue();
      const page = (await propertyById(db({ [key]: 'LIC-4455', finishing: 'lux', paymentPlan: 'دفعة أولى 10%' }), ID))!;
      assert.deepEqual(page.specLicences, [key], key);
      assert.ok(!JSON.stringify(page).includes('LIC-4455'), `${key}: the number is in the page`);
      assert.deepEqual(page.specs, { finishing: 'lux', paymentPlan: 'دفعة أولى 10%' }, `${key}: the neighbours changed`);
    }
  });

  test('an answer written in superscripts, circled or Roman numerals reaches propertyById as a badge and not as a number (review LOW-1)', async () => {
    for (const written of ['رقم ¹²³', '①②③', 'Ⅻ']) {
      resetSpecCatalogue();
      const page = (await propertyById(db({ buildingPermit: written, finishing: 'lux' }), ID))!;
      assert.deepEqual(page.specLicences, ['buildingPermit'], written);
      assert.ok(!JSON.stringify(page).includes(written), `${written}: the number is in the page`);
      assert.deepEqual(page.specs, { finishing: 'lux' }, `${written}: the neighbours changed`);
    }
  });

  test('a page whose answers hold no number carries an empty list, never a missing key', async () => {
    const page = (await propertyById(db({ buildingPermit: 'لا يوجد', finishing: 'lux' }), ID))!;
    assert.deepEqual(page.specLicences, []);
    assert.deepEqual(page.specs, { buildingPermit: 'لا يوجد', finishing: 'lux' });
  });
});
