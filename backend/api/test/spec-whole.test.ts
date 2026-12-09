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
//   * the two wrappers and the two direct callers: a caller that passes nothing keeps a stored fraction;
//   * THE CALLER PIN: who may pass the flag, by exact count and enclosing function, with the scan itself shown to fire on planted
//     sources (an exception on a function covers its callers: pin who may reach it).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  test('a property: the same, through filterSpecs (pwR5-PROPNUM)', () => {
    const fraction = { bathrooms: 2.5 };
    const call = (opts?: { wholeIntegers?: boolean }) => filterSpecs(propertyCat, 'apartment', 'sale', fraction, opts);
    assert.deepEqual(filterSpecs(propertyCat, 'apartment', 'sale', fraction), fraction, 'no fifth argument');
    assert.deepEqual(call({}), fraction);
    assert.deepEqual(call({ wholeIntegers: false }), fraction);
    assert.deepEqual(call({ wholeIntegers: 1 as unknown as boolean }), fraction, '`=== true`: a truthy non-true is off');
    assert.deepEqual(call({ wholeIntegers: 'true' as unknown as boolean }), fraction);
    assert.throws(() => call({ wholeIntegers: true }), (e: unknown) => e instanceof SpecNotWhole && e.field === 'bathrooms');
    assert.deepEqual(filterSpecs(propertyCat, 'apartment', 'sale', { bathrooms: 2 }, ON), { bathrooms: 2 });
    assert.deepEqual(filterSpecs(propertyCat, 'apartment', 'sale', { bathrooms: 100.5 }, ON), {}, 'above the maximum 100: dropped, not refused');
    assert.deepEqual(filterSpecs(propertyCat, null, 'sale', fraction, ON), {}, 'no type: nothing to refuse');
  });

  test('THE OFF-BOARD PAGE KEEPS A STORED FRACTION: a stranger reads an off-board project with one, shown and never refused', () => {
    assert.deepEqual(
      publicOffBoardSpecs(projectCat, new Map(), 'bathroom', null, { bathroomCount: 2.5 }), { bathroomCount: 2.5 },
      'a stranger reads an off-board project with a stored fraction: shown, never refused');
  });
});

// ------------------------------------------------------------------------------------------------ the caller pin

const HERE = dirname(fileURLToPath(import.meta.url));
const CORE_SRC = resolve(HERE, '../../core/src');
const API_SRC = resolve(HERE, '../src');

/** Source with full-line comments removed (the shape of core-partition.test.ts's `code()`): these files argue in prose about the flag. */
function code(src: string): string {
  return src.split('\n').filter((line) => {
    const t = line.trimStart();
    return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
  }).join('\n');
}
const sourcesOf = (dir: string): Record<string, string> => Object.fromEntries(
  readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));

/** The top-level declaration a position sits in: the last one at column 0 before it — a `function name(`, and also a `const`, `let`,
 *  `var` or `class` (pwR5-PROPNUM review N3, closed 9 Dec 2026). A finder that knew only `function` credited an ARROW function to the
 *  function declared above it: in property-write.ts `const values = (…) =>` sits between check() and createProperty, so a door moved
 *  out of check() into it would still have read as check's. Any declaration at column 0 ends the one before it. */
function enclosing(src: string, at: number): string | null {
  let name: string | null = null;
  for (const m of src.slice(0, at).matchAll(/^(?:export\s+)?(?:(?:async\s+)?function\s*\*?\s*|(?:const|let|var|class)\s+)(\w+)/gm)) name = m[1];
  return name;
}

const DECL = /wholeIntegers\?: boolean(?![\w$])/g;
const FORWARD = /wholeIntegers: opts\.wholeIntegers === true(?![\w$])/g;
const DOOR = /wholeIntegers: true(?![\w$])/g;
const BARE = /\bwholeIntegers\b/g;
const where = (src: string, re: RegExp) => [...src.matchAll(re)].map((m) => enclosing(src, m.index ?? 0));

/**
 * WHO MAY PASS THE FLAG, as the list of every breach found. `files` maps `core/<name>` and `api/<name>` to source text.
 *   * a FORWARDING site (`wholeIntegers: opts.wholeIntegers === true`, the boolean and nothing else) belongs to a wrapper, once,
 *     with its declaration (`wholeIntegers?: boolean`): listing-detail.ts, request-detail.ts and property-detail.ts, each EXACTLY the
 *     pair (pwR5-PROPNUM wired the property's: it was «0 or the pair» until then, and a «0 or the pair» stays green if the option is
 *     later removed);
 *   * the literal `wholeIntegers: true` belongs to a WRITE DOOR, in the function that is the door: listing-write.ts `createListing`
 *     and `editListing` (one each; the reader `queueFilter` in the same file passes none), request-write.ts `check` (once, for the
 *     create and the edit), and property-write.ts `check` (EXACTLY once, for the create and the edit: it was «0 or once» until
 *     pwR5-PROPNUM, and a «0 or 1» stays green if the flag is later dropped; `queueSpecs`, the property queue's reader in that file,
 *     never carries it);
 *   * every mention of the word that is not one of those forms is a breach (a spread, a shorthand, `wholeIntegers: 1`, an alias);
 *   * spec-filter.ts, which declares and reads the option, is the one file left out; the behaviour table above holds it.
 */
function callerBreaches(files: Record<string, string>): string[] {
  const out: string[] = [];
  /** file -> the allowed ALTERNATIVES for the functions holding a door, each the full list (one entry per door). */
  const doors: Record<string, string[][]> = {
    'core/listing-write.ts': [['createListing', 'editListing']],   // one each
    'core/request-write.ts': [['check']],
    'core/property-write.ts': [['check']],   // exactly one, inside check (see above): the empty alternative is gone
  };
  const wrappers: Record<string, string> = {
    'core/listing-detail.ts': 'filterListingSpecs', 'core/request-detail.ts': 'filterRequestSpecs', 'core/property-detail.ts': 'filterSpecs',
  };
  for (const [name, text] of Object.entries(files)) {
    if (name === 'core/spec-filter.ts') continue;
    const src = code(text);
    const bare = [...src.matchAll(BARE)].length;
    const decl = where(src, DECL), fwd = where(src, FORWARD), door = where(src, DOOR);
    const accounted = decl.length + 2 * fwd.length + door.length;
    if (bare !== accounted) out.push(`${name}: ${bare} mention(s) of wholeIntegers, ${accounted} of them in an allowed form`);
    const wrapper = wrappers[name];
    if (wrapper !== undefined) {
      const want = [wrapper];
      const ok = decl.length === 1 && fwd.length === 1 && decl[0] === want[0] && fwd[0] === want[0];
      if (!ok) out.push(`${name}: the option must be declared and forwarded once, inside ${wrapper}`);
    } else if (decl.length + fwd.length > 0) out.push(`${name}: declares or forwards the option, which only a wrapper may`);
    const allowed = doors[name];
    if (allowed === undefined) {
      if (door.length > 0) out.push(`${name}: passes wholeIntegers: true, and no door of it is declared`);
    } else {
      const sorted = [...door].sort().join(',');
      const fits = allowed.some((w) => [...w].sort().join(',') === sorted);
      if (!fits) out.push(`${name}: wholeIntegers: true in [${door.join(', ')}], allowed ${allowed.map((w) => `[${w.join(', ')}]`).join(' or ')}`);
    }
  }
  return out;
}

const realSources = (): Record<string, string> => {
  const files: Record<string, string> = {};
  for (const [f, t] of Object.entries(sourcesOf(CORE_SRC))) files[`core/${f}`] = t;
  for (const [f, t] of Object.entries(sourcesOf(API_SRC))) files[`api/${f}`] = t;
  return files;
};
/** The real sources with one planted edit; fails the test when the edit did not change anything (a plant that fires nothing proves nothing). */
function planted(file: string, edit: (s: string) => string): Record<string, string> {
  const files = realSources();
  const before = files[file];
  assert.ok(before !== undefined, `${file} is not in the scan`);
  files[file] = edit(before);
  assert.notEqual(files[file], before, `the plant changed nothing in ${file}`);
  return files;
}

describe('THE CALLER PIN: only the write doors pass the flag, and only a wrapper forwards it', () => {
  test('the real tree: no breach, and the scan really found the doors (exact positive counts, so an empty scan cannot pass)', () => {
    const files = realSources();
    assert.ok(Object.keys(files).length > 60, `only ${Object.keys(files).length} files were scanned`);
    assert.deepEqual(callerBreaches(files), []);
    const at = (name: string, re: RegExp) => where(code(files[name]), re);
    assert.deepEqual(at('core/listing-write.ts', DOOR).sort(), ['createListing', 'editListing']);
    assert.deepEqual(at('core/request-write.ts', DOOR), ['check']);
    assert.deepEqual(at('core/property-write.ts', DOOR), ['check']);
    assert.deepEqual(at('core/listing-detail.ts', FORWARD), ['filterListingSpecs']);
    assert.deepEqual(at('core/request-detail.ts', FORWARD), ['filterRequestSpecs']);
    assert.deepEqual(at('core/property-detail.ts', FORWARD), ['filterSpecs']);
    assert.deepEqual(at('core/property-detail.ts', DECL), ['filterSpecs']);
    // Not a door, not a wrapper: nothing in the API's own files, the routes and the server included.
    for (const name of Object.keys(files).filter((n) => n.startsWith('api/'))) {
      assert.equal([...code(files[name]).matchAll(BARE)].length, 0, `${name} mentions wholeIntegers`);
    }
  });

  test('the scan FIRES on a planted breach: a door added to a reader, a truthy non-true, a forwarding line weakened, a spread', () => {
    // M4b: the flag passed from the queue's reader, which sits in the same file as the two doors.
    assert.ok(callerBreaches(planted('core/listing-write.ts', (s) => s
      + '\nconst sneaky = async (tx: unknown) => filterListingSpecs(a, b, c, d, e, { wholeIntegers: true });\n')).length > 0, 'a door in a reader');
    assert.ok(callerBreaches(planted('core/listing-write.ts', (s) => s
      + '\nasync function sneakyReader(tx: unknown) { return filterListingSpecs(a, b, c, d, e, { wholeIntegers: true }); }\n')).length > 0, 'a door in another function');
    // M13c: a truthy non-true at a door (the flag is silently off).
    assert.ok(callerBreaches(planted('core/listing-write.ts', (s) => s.replace('{ wholeIntegers: true }', '{ wholeIntegers: 1 }'))).length > 0, 'wholeIntegers: 1');
    assert.ok(callerBreaches(planted('core/request-write.ts', (s) => s.replace('{ wholeIntegers: true }', "{ wholeIntegers: 'true' }"))).length > 0, "'true'");
    // M1: a door dropped.
    assert.ok(callerBreaches(planted('core/request-write.ts', (s) => s.replace(', { wholeIntegers: true }', ''))).length > 0, 'the check\'s door dropped');
    // M5b: the default flipped inside a wrapper.
    assert.ok(callerBreaches(planted('core/listing-detail.ts', (s) => s.replace('opts.wholeIntegers === true', 'opts.wholeIntegers !== false'))).length > 0, 'a wrapper defaulting on');
    assert.ok(callerBreaches(planted('core/request-detail.ts', (s) => s.replace('opts: { wholeIntegers?: boolean } = {}', 'opts: { wholeIntegers?: boolean } = { wholeIntegers: true }'))).length > 0, 'a wrapper default of true');
    // A reader that forwards a spread, or a shorthand, or an alias.
    assert.ok(callerBreaches(planted('core/request-detail.ts', (s) => s.replace('wholeIntegers: opts.wholeIntegers === true', '...opts'))).length > 0, 'a spread');
    // The door in the API's own files, and in a reader of core.
    assert.ok(callerBreaches(planted('api/server.ts', (s) => s + '\nconst x = { wholeIntegers: true };\n')).length > 0, 'server.ts');
    // pwR5-PROPNUM: the property door DROPPED (the writer's `check` no longer passes the flag: a fraction is stored again, silently), the
    // door weakened to a truthy non-true, a second door in the queue's reader of the same file, and the wrapper's forwarding line removed.
    assert.ok(callerBreaches(planted('core/property-write.ts', (s) => s.replace(', { wholeIntegers: true }', ''))).length > 0, 'property check()\'s door dropped');
    assert.ok(callerBreaches(planted('core/property-write.ts', (s) => s.replace('{ wholeIntegers: true }', '{ wholeIntegers: 1 }'))).length > 0, 'property check(): wholeIntegers: 1');
    assert.ok(callerBreaches(planted('core/property-write.ts', (s) => s
      + '\nasync function sneakyQueue(tx: unknown) { return filterSpecs(a, b, c, d, { wholeIntegers: true }); }\n')).length > 0, 'a second door in a reader of property-write.ts');
    assert.ok(callerBreaches(planted('core/property-detail.ts', (s) => s.replace(', wholeIntegers: opts.wholeIntegers === true', ''))).length > 0, 'the property wrapper no longer forwards');
    assert.ok(callerBreaches(planted('core/property-detail.ts', (s) => s.replace('opts.wholeIntegers === true', 'opts.wholeIntegers !== false'))).length > 0, 'the property wrapper defaulting on');
    // A door MOVED out of check() into an arrow function declared below it, before createProperty (pwR5-PROPNUM review N3): one door,
    // so only the finder's NAME for it can tell. A finder that knew only `function` named it check, and this passed.
    assert.ok(callerBreaches(planted('core/property-write.ts', (s) => s
      .replace(', { wholeIntegers: true }', '')
      .replace('export async function createProperty(',
        'const sneakyBetween = (x: unknown) => filterSpecs(a, b, c, x, { wholeIntegers: true });\n\nexport async function createProperty('))).length > 0,
      'a door moved into an arrow function between check() and createProperty');
    // A property reader that always refuses. APPENDED, not a replaced line: a plant that matched a line the wiring may rewrite would stop firing
    // (and fail «the plant changed nothing») the day that line moves. (The four plants above DO match the property wiring's lines, since
    // pwR5-PROPNUM landed it: they are the ones that go red the day it is taken out.)
    assert.ok(callerBreaches(planted('core/property-detail.ts', (s) => s
      + '\nconst sneakyProperty = (allowed: Map<string, SpecField>, specs: unknown) => filterValues(allowed, specs, { allowOther: true, wholeIntegers: true });\n')).length > 0, 'a reader that always refuses');
  });
});
