// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A fraction in a whole-number question, without a database: «the server names a number it will not keep» (goods E6S, P1).
//
// `filterValues` kept 4500.5 for an `integer` question (only the range was tested). A caller that WRITES `specs` can now ask for
// that to be refused by name (`FilterOptions.wholeIntegers`: `SpecNotWhole`, answered 400 `spec_not_whole` by the API's one error
// handler), and every READER still shows what is stored. What is held here, with every expected value WRITTEN OUT (never read from
// the code under test: a table derived from the declaration it guards can never go red when that declaration changes):
//   * the table: what each input does with the flag off (today, unchanged) and on, including `-0`, numeric strings, the range
//     coming first and `decimal` never being touched;
//   * the error and its recogniser: `isSpecNotWhole` is by CODE and field TYPE, total, and never an `instanceof`;
//   * the two wrappers and the two direct callers: a caller that passes nothing keeps a stored fraction.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterValues, isSpecNotWhole, SpecNotWhole, SPEC_NOT_WHOLE, type Catalogue, type SpecField,
} from '../../core/src/spec-filter.ts';
import { filterSpecs } from '../../core/src/property-detail.ts';
import { filterRequestSpecs, publicOffBoardSpecs } from '../../core/src/request-detail.ts';
import { filterListingSpecs } from '../../core/src/listing-detail.ts';

const integer = (min: number | null, max: number | null): SpecField => ({ kind: 'integer', options: [], min, max });
const decimal = (min: number | null, max: number | null): SpecField => ({ kind: 'decimal', options: [], min, max });

const FIELDS = new Map<string, SpecField>([
  ['hours', integer(0, 200000)],
  ['year', integer(1950, 2100)],
  ['dec', decimal(0, 100000)],
  ['a', integer(0, 10)], ['b', integer(0, 10)], ['c', integer(0, 10)],
  ['tone', { kind: 'choice', options: ['x', 'y'], min: null, max: null }],
]);
const ON = { wholeIntegers: true };
/** The flag-off spellings: absent, an empty object, false, and undefined. */
const OFF: Array<{ wholeIntegers?: boolean } | undefined> = [undefined, {}, { wholeIntegers: false }, { wholeIntegers: undefined }];

/** What the flag-on call refused, or null when it did not refuse. */
function refused(specs: unknown, opts: { wholeIntegers?: boolean } = ON): string | null {
  try { filterValues(FIELDS, specs, opts); return null; } catch (err) { return isSpecNotWhole(err); }
}

describe('THE TABLE: flag off is today, flag on refuses a kept fraction in an `integer` question', () => {
  test('a fraction is KEPT with the flag off, in every spelling of off: a JSON number, a numeric string, a year', () => {
    for (const opts of OFF) {
      assert.deepEqual(filterValues(FIELDS, { hours: 4500.5 }, opts), { hours: 4500.5 });
      assert.deepEqual(filterValues(FIELDS, { hours: '4500.5' }, opts), { hours: 4500.5 }, 'a numeric string becomes the NUMBER');
      assert.deepEqual(filterValues(FIELDS, { year: 2018.7 }, opts), { year: 2018.7 });
      assert.deepEqual(filterValues(FIELDS, { hours: '00012.50' }, opts), { hours: 12.5 });
    }
  });

  test('the same fractions are REFUSED with the flag on, naming the key', () => {
    assert.equal(refused({ hours: 4500.5 }), 'hours');
    assert.equal(refused({ hours: '4500.5' }), 'hours', 'a numeric string is how a loader or the site sends it: leaving it out is a bypass');
    assert.equal(refused({ hours: ' 4500.5 ' }), 'hours');
    assert.equal(refused({ year: 2018.7 }), 'year');
    assert.equal(refused({ hours: '00012.50' }), 'hours');
    assert.equal(refused({ hours: 0.5 }), 'hours', 'a fraction below one, inside the range, is a fraction');
    assert.equal(refused({ hours: 4500.000001 }), 'hours');
  });

  test('a number that is whole once parsed is KEPT with the flag on: a server cannot see how it was typed', () => {
    for (const v of [4500, '4500', ' 4500 ', 4500.0, '4500.0', ' 4500.0 ', '4500.00000000000001', '00012', 0, '0']) {
      assert.deepEqual(filterValues(FIELDS, { hours: v }, ON), { hours: Number(String(v).trim()) }, JSON.stringify(v));
    }
  });

  test('-0 is kept as -0 by both settings (asserted with Object.is: deepEqual calls it 0) and is stored as 0', () => {
    for (const opts of [{}, ON]) {
      for (const v of [-0, '-0']) {
        const out = filterValues(FIELDS, { hours: v }, opts);
        assert.ok(Object.is(out.hours, -0), `${JSON.stringify(v)} with ${JSON.stringify(opts)} is not -0`);
        assert.equal(JSON.stringify(out), '{"hours":0}');
      }
    }
  });

  test('what is not a number stays dropped, with the flag on and off, and is never a refusal', () => {
    for (const v of ['4500.', '4,500', '٤٥٠٠', '1e3', '+5', '', ' ', 'abc', true, false, [4500.5], { a: 1 }, NaN, Infinity, -Infinity, null, undefined]) {
      for (const opts of [{}, ON]) {
        assert.deepEqual(filterValues(FIELDS, { hours: v }, opts), {}, `${String(v)} with ${JSON.stringify(opts)}`);
      }
    }
  });

  test('RANGE FIRST: an out-of-range fraction is the silent drop it always was, on both sides of both bounds', () => {
    for (const opts of [{}, ON]) {
      assert.deepEqual(filterValues(FIELDS, { year: 1949.5 }, opts), {}, 'below the minimum');
      assert.deepEqual(filterValues(FIELDS, { year: 2100.5 }, opts), {}, 'above the maximum');
      assert.deepEqual(filterValues(FIELDS, { hours: 200000.5 }, opts), {});
      assert.deepEqual(filterValues(FIELDS, { hours: -0.5 }, opts), {}, 'below zero');
      assert.deepEqual(filterValues(FIELDS, { hours: '200000.5' }, opts), {});
    }
    // And the neighbours inside the range ARE refused by the flag: the edge pairs, written out.
    assert.equal(refused({ hours: 199999.5 }), 'hours');
    assert.deepEqual(filterValues(FIELDS, { hours: 200000 }, ON), { hours: 200000 }, 'the maximum itself, whole');
    assert.equal(refused({ year: 1950.5 }), 'year');
    assert.deepEqual(filterValues(FIELDS, { year: 1950 }, ON), { year: 1950 });
    assert.equal(refused({ year: 2099.5 }), 'year');
    assert.deepEqual(filterValues(FIELDS, { year: 2100 }, ON), { year: 2100 });
    // The refusal is for what would have been STORED: a bad key later in the body does not matter, an earlier range drop is not named.
    assert.equal(refused({ year: 1949.5, hours: 4500.5 }), 'hours');
  });

  test('a `decimal` question is NEVER touched: any fraction in its range is kept with the flag on (the control for the whole-number test)', () => {
    for (const v of [450.5, '4500.5', 0.001, 99999.999, '0.5']) {
      assert.deepEqual(filterValues(FIELDS, { dec: v }, ON), { dec: Number(v) }, JSON.stringify(v));
    }
    assert.deepEqual(filterValues(FIELDS, { dec: 100000.5 }, ON), {}, 'out of range is still dropped, so the range test stays honest');
    assert.deepEqual(filterValues(FIELDS, { dec: 450.5, hours: 3 }, ON), { dec: 450.5, hours: 3 });
  });

  test('every other kind, and every key the catalogue does not declare, is unchanged by the flag', () => {
    assert.deepEqual(filterValues(FIELDS, { tone: 'x' }, ON), { tone: 'x' });
    assert.deepEqual(filterValues(FIELDS, { tone: 'z' }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { nothing: 4500.5 }, ON), {}, 'an undeclared key is dropped, not refused');
    assert.deepEqual(filterValues(FIELDS, { hours: null, year: undefined }, ON), {});
    for (const specs of [null, undefined, 'x', 5, [4500.5]]) assert.deepEqual(filterValues(FIELDS, specs, ON), {});
  });

  test('the first refusal is the first KEPT fraction in the sender\'s key order, and nothing partial comes back', () => {
    assert.equal(refused({ a: 3, b: 4.5, c: 5.5 }), 'b');
    assert.equal(refused({ c: 5.5, b: 4.5, a: 3 }), 'c');
    assert.equal(refused({ a: 3.5, b: 20.5 }), 'a', 'b is out of range, so a is the only fraction that would have been kept');
    assert.deepEqual(filterValues(FIELDS, { a: 3, b: 4, c: 5 }, ON), { a: 3, b: 4, c: 5 }, 'all whole: everything comes back');
  });
});

describe('THE ERROR: one class, its code spelled once, its recogniser by code and field type', () => {
  test('SpecNotWhole carries the literal code and the key, and its message holds the key and never the value', () => {
    const e = new SpecNotWhole('operatingHours');
    assert.ok(e instanceof Error);
    assert.equal(e.code, 'spec_not_whole', 'the wire code, written out');
    assert.equal(SPEC_NOT_WHOLE, 'spec_not_whole');
    assert.equal(e.field, 'operatingHours');
    assert.equal(e.name, 'SpecNotWhole');
    for (const sent of [4500.123456, '4500.123456']) {
      let caught: unknown;
      try { filterValues(FIELDS, { hours: sent }, ON); } catch (err) { caught = err; }
      assert.ok(caught instanceof SpecNotWhole, `${sent} was not refused`);
      assert.equal(caught.field, 'hours');
      assert.ok(!/4500|123456/.test(caught.message), `the message echoes the value: ${caught.message}`);
      assert.ok(caught.message.includes('hours'));
    }
  });

  test('isSpecNotWhole: the class and a structurally equal object answer the key', () => {
    assert.equal(isSpecNotWhole(new SpecNotWhole('hours')), 'hours');
    assert.equal(isSpecNotWhole({ code: 'spec_not_whole', field: 'hours' }), 'hours', 'by name, never instanceof (a second copy of the class)');
    assert.equal(isSpecNotWhole(Object.assign(new Error('x'), { code: 'spec_not_whole', field: 'a' })), 'a');
  });

  test('isSpecNotWhole: another code, a missing field and a field that is not a string are NOT this refusal', () => {
    assert.equal(isSpecNotWhole({ code: 'other', field: 'x' }), null, 'the code check');
    assert.equal(isSpecNotWhole({ code: 'spec_not_whole' }), null, 'no field');
    assert.equal(isSpecNotWhole({ code: 'spec_not_whole', field: 5 }), null, 'the field-type check');
    assert.equal(isSpecNotWhole({ code: 'spec_not_whole', field: null }), null);
    assert.equal(isSpecNotWhole({ field: 'x' }), null, 'a field alone');
    assert.equal(isSpecNotWhole(Object.assign(new Error('x'), { field: 'x' })), null);
  });

  test('isSpecNotWhole is total: whatever it is given, it answers null and never throws', () => {
    const hostile = new Proxy({}, { get() { throw new Error('boom'); } });
    for (const v of [new Error('x'), null, undefined, { code: '23514' }, Object.create(null), 'a string', 42, hostile, [], () => 1]) {
      assert.equal(isSpecNotWhole(v), null, String(typeof v));
    }
  });
});

// ------------------------------------------------------------------------------------------------ the wrappers and direct callers

const machine = new Map<string, SpecField>([['operatingHours', integer(0, 100000)]]);
const listingCat: Catalogue = { byOwner: new Map([['MACHINE', machine]]), groupOf: new Map([['excavator', 'heavy']]) };
const families = new Map([['heavy', 'equipment']]);

const bathroom = new Map<string, SpecField>([['bathroomCount', integer(1, 100)]]);
const projectCat: Catalogue = { byOwner: new Map([['bathroom', bathroom]]), groupOf: new Map([['bathroom', 'improve']]) };

const apartment = new Map<string, SpecField>([['bathrooms', integer(0, 100)]]);
const propertyCat: Catalogue = { byOwner: new Map([['apartment', apartment]]), groupOf: new Map([['apartment', 'residential']]) };

describe('THE WRAPPERS: a caller that passes nothing keeps a stored fraction, and only an explicit true refuses', () => {
  test('a good: kept with no sixth argument, {} and false; refused with {wholeIntegers: true}; a truthy non-true is OFF', () => {
    const fraction = { operatingHours: 4500.5 };
    const call = (opts?: { wholeIntegers?: boolean }) => filterListingSpecs(listingCat, families, 'excavator', 'sale', fraction, opts);
    assert.deepEqual(filterListingSpecs(listingCat, families, 'excavator', 'sale', fraction), fraction, 'no sixth argument');
    assert.deepEqual(call({}), fraction);
    assert.deepEqual(call({ wholeIntegers: false }), fraction);
    assert.deepEqual(call({ wholeIntegers: 1 as unknown as boolean }), fraction, '`=== true`: a truthy non-true is off');
    assert.deepEqual(call({ wholeIntegers: 'true' as unknown as boolean }), fraction);
    assert.throws(() => call({ wholeIntegers: true }), (e: unknown) => e instanceof SpecNotWhole && e.field === 'operatingHours');
    assert.deepEqual(filterListingSpecs(listingCat, families, 'excavator', 'sale', { operatingHours: 4500 }, ON), { operatingHours: 4500 });
  });

  test('a project: the same, through filterRequestSpecs', () => {
    const fraction = { bathroomCount: 2.5 };
    const call = (opts?: { wholeIntegers?: boolean }) => filterRequestSpecs(projectCat, new Map(), 'bathroom', null, fraction, opts);
    assert.deepEqual(filterRequestSpecs(projectCat, new Map(), 'bathroom', null, fraction), fraction, 'no fifth-after-specs argument');
    assert.deepEqual(call({}), fraction);
    assert.deepEqual(call({ wholeIntegers: false }), fraction);
    assert.deepEqual(call({ wholeIntegers: 1 as unknown as boolean }), fraction);
    assert.throws(() => call({ wholeIntegers: true }), (e: unknown) => e instanceof SpecNotWhole && e.field === 'bathroomCount');
    assert.deepEqual(filterRequestSpecs(projectCat, new Map(), 'bathroom', null, { bathroomCount: 2 }, ON), { bathroomCount: 2 });
    assert.deepEqual(filterRequestSpecs(projectCat, new Map(), 'bathroom', null, { bathroomCount: 0.5 }, ON), {}, 'below the minimum 1: dropped, not refused');
  });

  test('THE TWO DIRECT CALLERS KEEP A STORED FRACTION: property filterSpecs (pathwalk wires its door later) and the off-board page', () => {
    assert.deepEqual(filterSpecs(propertyCat, 'apartment', 'sale', { bathrooms: 2.5 }), { bathrooms: 2.5 });
    assert.deepEqual(
      publicOffBoardSpecs(projectCat, new Map(), 'bathroom', null, { bathroomCount: 2.5 }), { bathroomCount: 2.5 },
      'a stranger reads an off-board project with a stored fraction: shown, never refused');
  });
});
