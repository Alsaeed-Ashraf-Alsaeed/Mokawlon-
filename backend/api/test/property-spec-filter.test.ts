// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's filter on one type's own questions (pfields batch 4), without a database:
//
//   1. the two tables 0490's SQL readers are held to, run here through `filterValues` — the code G5 publishes
//      with — so the pair cannot drift: the db suite runs the same files through spec_number and
//      spec_choices_published (backend/db/test/0490_*.test.mjs);
//   2. `parseSpecFilter` against a catalogue written out here: what it builds, and everything it refuses;
//   3. `specFilterClause`: a key and its values reach SQL only as bound values.
//
// Every expected value is written out by hand, never read from the catalogue or the code under test.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterValues, type Catalogue, type SpecField } from '../../core/src/spec-filter.ts';
import { parseSpecFilter, BadSpecFilterError } from '../../core/src/property-spec-filter.ts';
import { specFilterClause, boardFilterWhere, type SpecFilter } from '../../core/src/properties.ts';

const table = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../db/test/${name}`, import.meta.url), 'utf8'));

describe('the readers 0490 writes in SQL are the page\'s own rule, case for case', () => {
  test('spec-number-cases.json through filterValues: a number field the page publishes', () => {
    const NUMBERS = table('spec-number-cases.json') as { cases: { value?: unknown; json?: string; number: number | null; why: string }[] };
    assert.ok(NUMBERS.cases.length >= 40, `only ${NUMBERS.cases.length} cases were read`);
    // A range wide enough that only the READING decides: magnitude is the declared range's job, on both sides.
    const field: SpecField = { kind: 'decimal', options: [], min: -1e15, max: 1e15 };
    const wrong: string[] = [];
    for (const c of NUMBERS.cases) {
      // A `json` case is the raw text a parser would change: read it the way node-postgres reads jsonb.
      const value = c.json !== undefined ? JSON.parse(c.json) : c.value;
      const out = filterValues(new Map([['n', field]]), { n: value });
      const got = Object.hasOwn(out, 'n') ? out.n : null;
      if (got !== c.number) wrong.push(`${JSON.stringify(value)} → ${String(got)}, the table says ${c.number}: ${c.why}`);
    }
    assert.deepEqual(wrong, []);
  });

  test('spec-choices-cases.json through filterValues with «أخرى» allowed: a multiChoice the page publishes', () => {
    const CHOICES = table('spec-choices-cases.json') as {
      options: string[];
      cases: { value?: unknown; repeat?: { text: string; times: number }; published: boolean; why: string }[];
    };
    assert.ok(CHOICES.cases.length >= 30, `only ${CHOICES.cases.length} cases were read`);
    const field: SpecField = { kind: 'multiChoice', options: CHOICES.options, min: null, max: null };
    const wrong: string[] = [];
    for (const c of CHOICES.cases) {
      const value = c.repeat !== undefined ? ['أخرى: ' + c.repeat.text.repeat(c.repeat.times)] : c.value;
      const out = filterValues(new Map([['k', field]]), { k: value }, { allowOther: true });
      if (Object.hasOwn(out, 'k') !== c.published) wrong.push(`${JSON.stringify(value)}: ${c.why}`);
    }
    assert.deepEqual(wrong, []);
  });
});

// ---------------------------------------------------------------------------

const f = (kind: SpecField['kind'], options: string[] = [], min: number | null = null,
  max: number | null = null): SpecField => ({ kind, options, min, max });

/** Two real types and the three pseudo-groups, the shape `readCatalogue` builds. */
const CAT: Catalogue = {
  byOwner: new Map([
    ['apartment', new Map<string, SpecField>([
      ['furnished', f('choice', ['مفروشة', 'غير مفروشة'])],
      ['amenities', f('multiChoice', ['مسبح', 'ملعب'])],
      ['elevator', f('boolean')],
      ['maidRoom', f('boolean')],
      ['floorNumber', f('integer', [], 0, 200)],
      ['streetWidth', f('decimal', [], 0, 100)],
      ['buildingPermit', f('text')],
      ['rooms', f('integer', [], 0, 20)],
      ['bathrooms', f('integer', [], 0, 20)],
      ['openEnded', f('integer')],
      ['halfOpen', f('decimal', [], 0, null)],
      // Four more a filter may ask, so twelve distinct questions (the most) and a thirteenth can be written out.
      ['balcony', f('boolean')],
      ['driverRoom', f('boolean')],
      ['parkingCount', f('integer', [], 0, 50)],
      ['finishing', f('choice', ['سوبر لوكس', 'عادي'])],
    ])],
    ['hotel', new Map<string, SpecField>([['roomsCount', f('integer', [], 1, 5000)]])],
    ['plot', new Map<string, SpecField>([['facing', f('choice', ['شمال', 'جنوب'])]])],
    ['BUILT', new Map<string, SpecField>([['condition', f('choice', ['جديد', 'مستعمل'])]])],
    ['COMMON', new Map<string, SpecField>()],
    ['RENT', new Map<string, SpecField>([['billsIncluded', f('boolean')], ['deposit', f('decimal', [], 0, 100000000)]])],
  ]),
  groupOf: new Map([['apartment', 'residential'], ['hotel', 'hospitality'], ['plot', 'land']]),
};

const parse = (spec: unknown, q: { type?: string; types?: string[]; offerGroup?: string } = { type: 'apartment', offerGroup: 'rent' }) =>
  parseSpecFilter(CAT, { ...q, spec: typeof spec === 'string' ? spec : JSON.stringify(spec) });

describe('parseSpecFilter builds a filter only from what the type declares', () => {
  test('one of each kind, in key order, the number bounds closed by the declared range', () => {
    assert.deepEqual(parse({
      streetWidth: { min: 15 }, furnished: ['مفروشة'], elevator: true, floorNumber: { max: 3 }, amenities: ['مسبح'],
    }), [
      { key: 'amenities', op: 'choices', values: ['مسبح'], options: ['مسبح', 'ملعب'] },
      { key: 'elevator', op: 'yes' },
      { key: 'floorNumber', op: 'between', lo: 0, hi: 3 },
      { key: 'furnished', op: 'choice', values: ['مفروشة'] },
      { key: 'streetWidth', op: 'between', lo: 15, hi: 100 },
    ]);
  });

  test('both bounds, the declared ends themselves, and every option at once', () => {
    assert.deepEqual(parse({ floorNumber: { min: 0, max: 200 }, furnished: ['غير مفروشة', 'مفروشة'] }), [
      { key: 'floorNumber', op: 'between', lo: 0, hi: 200 },
      { key: 'furnished', op: 'choice', values: ['غير مفروشة', 'مفروشة'] },
    ]);
    assert.deepEqual(parse({ floorNumber: { min: 4, max: 4 } }), [{ key: 'floorNumber', op: 'between', lo: 4, hi: 4 }]);
  });

  test('the rent block only under rent, the built block only on a built type', () => {
    assert.deepEqual(parse({ billsIncluded: true }), [{ key: 'billsIncluded', op: 'yes' }]);
    assert.deepEqual(parse({ condition: ['جديد'] }, { type: 'apartment', offerGroup: 'sale' }),
      [{ key: 'condition', op: 'choice', values: ['جديد'] }]);
    assert.deepEqual(parse({ facing: ['شمال'] }, { type: 'plot', offerGroup: 'sale' }),
      [{ key: 'facing', op: 'choice', values: ['شمال'] }]);
    for (const [label, spec, q] of [
      ['the rent block under sale', { deposit: { min: 1 } }, { type: 'apartment', offerGroup: 'sale' }],
      ['the rent block with no offer group', { billsIncluded: true }, { type: 'apartment' }],
      ['the built block on land', { condition: ['جديد'] }, { type: 'plot', offerGroup: 'sale' }],
      ['another type\'s question', { facing: ['شمال'] }, { type: 'apartment', offerGroup: 'sale' }],
    ] as const) {
      assert.throws(() => parse(spec, q), BadSpecFilterError, label);
    }
  });

  test('twelve questions is the most', () => {
    const twelve = { furnished: ['مفروشة'], amenities: ['مسبح'], elevator: true, floorNumber: { max: 3 },
      streetWidth: { min: 1 }, billsIncluded: true, deposit: { max: 9000 }, condition: ['جديد'], maidRoom: true,
      balcony: true, driverRoom: true, parkingCount: { min: 2 } };
    assert.equal(parse(twelve).length, 12);
  });
});

describe('and refuses, by name, everything it would have to guess at', () => {
  const refused = (label: string, spec: unknown, q?: { type?: string; types?: string[]; offerGroup?: string }) => {
    try {
      parse(spec, q);
    } catch (e) {
      assert.ok(e instanceof BadSpecFilterError, `${label}: threw ${String(e)}`);
      assert.equal(e.code, 'bad_spec_filter', label);
      return;
    }
    assert.fail(`${label} was accepted`);
  };

  test('without exactly one type', () => {
    refused('no type', { elevator: true }, { offerGroup: 'rent' });
    refused('a group of types', { elevator: true }, { types: ['apartment'], offerGroup: 'rent' });
    refused('a type AND a group', { elevator: true }, { type: 'apartment', types: ['apartment'], offerGroup: 'rent' });
    refused('a type that is not one', { elevator: true }, { type: 'spaceStation', offerGroup: 'rent' });
    refused('a pseudo-group as the type', { condition: ['جديد'] }, { type: 'BUILT', offerGroup: 'rent' });
    refused('the common block as the type', { elevator: true }, { type: 'COMMON', offerGroup: 'rent' });
  });

  test('a spec that is not one small object', () => {
    refused('not JSON', '{elevator:true}');
    refused('a list', '[]');
    refused('null', 'null');
    refused('a string', '"elevator"');
    refused('a number', '3');
    refused('an empty object', {});
    const thirteen = { furnished: ['مفروشة'], amenities: ['مسبح'], elevator: true, floorNumber: { max: 3 },
      streetWidth: { min: 1 }, billsIncluded: true, deposit: { max: 9000 }, condition: ['جديد'], maidRoom: true,
      balcony: true, driverRoom: true, parkingCount: { min: 2 }, finishing: ['عادي'] } as Record<string, unknown>;
    assert.equal(Object.keys(thirteen).length, 13);
    refused('thirteen questions', thirteen);
    // CONTROL: each of the thirteen alone is accepted, so the thirteen are refused for their number and nothing else.
    for (const k of Object.keys(thirteen)) assert.equal(parse({ [k]: thirteen[k] }).length, 1, k);
  });

  test('a question the type does not ask, a text answer, and the four counts', () => {
    refused('an unknown key', { pool: true });
    refused('a key shaped like SQL', { "elevator' OR true --": true });
    refused('the prototype key', '{"__proto__": true}');
    refused('written text: a licence number is never a filter', { buildingPermit: ['123'] });
    refused('rooms has its own filter', { rooms: { min: 2 } });
    refused('bathrooms has its own filter', { bathrooms: { min: 2 } });
    refused('a hotel\'s rooms have the rooms filter', { roomsCount: { min: 10 } }, { type: 'hotel', offerGroup: 'sale' });
  });

  test('a choice that is not a list of its own options, each once', () => {
    refused('an option it does not have', { furnished: ['مفروشة جزئيًا'] });
    refused('one good, one not', { furnished: ['مفروشة', 'x'] });
    refused('an option twice', { furnished: ['مفروشة', 'مفروشة'] });
    refused('an empty list', { furnished: [] });
    refused('a bare string', { furnished: 'مفروشة' });
    refused('a written «أخرى» is not a filter', { furnished: ['أخرى: مفروشة جزئيًا'] });
    refused('a multi-choice option it does not have', { amenities: ['جاكوزي'] });
    refused('a number in the list', { amenities: [1] });
  });

  test('a yes/no that is not true', () => {
    refused('false', { elevator: false });
    refused('the string "true"', { elevator: 'true' });
    refused('1', { elevator: 1 });
    refused('an object', { elevator: { is: true } });
  });

  test('a number filter outside its declared range, or not a range at all', () => {
    refused('below the declared floor', { floorNumber: { min: -1 } });
    refused('above the declared ceiling', { floorNumber: { max: 201 } });
    refused('min above max', { floorNumber: { min: 5, max: 3 } });
    refused('no bound at all', { floorNumber: {} });
    refused('a bound as a string', { floorNumber: { min: '3' } });
    refused('a null bound', { floorNumber: { min: null } });
    refused('a bound it does not know', { floorNumber: { min: 1, step: 1 } });
    refused('a bare number', { floorNumber: 3 });
    refused('a list', { floorNumber: [1, 3] });
    refused('a question with no declared range', { openEnded: { min: 1 } });
    refused('a question with half a range', { halfOpen: { min: 1 } });
  });
});

describe('specFilterClause binds the key and every value; none is text in the statement', () => {
  test('each op, rendered with a recording push', () => {
    const KEY = 'مفتاح_لا_يظهر';
    for (const filter of [
      { key: KEY, op: 'choice', values: ['قيمة_أولى'] },
      { key: KEY, op: 'choices', values: ['قيمة_أولى'], options: ['قيمة_أولى', 'قيمة_ثانية'] },
      { key: KEY, op: 'yes' },
      { key: KEY, op: 'between', lo: 13579, hi: 24680 },
    ] as SpecFilter[]) {
      const bound: unknown[] = [];
      const sql = specFilterClause(filter, (v) => { bound.push(v); return `$${bound.length}`; });
      assert.equal(bound[0], KEY, `${filter.op}: the key is the first bound value`);
      for (const text of [KEY, 'قيمة_أولى', 'قيمة_ثانية', '13579', '24680']) {
        assert.ok(!sql.includes(text), `${filter.op}: ${text} is written into the statement: ${sql}`);
      }
      assert.ok(/\$1::text/.test(sql), `${filter.op}: the key is not read as a bound text value: ${sql}`);
    }
  });

  test("0494: a choice's and a multiChoice's options are bound as ONE JSON list, as the definers read them out of $20", () => {
    const boundBy = (filter: SpecFilter) => {
      const out: unknown[] = [];
      specFilterClause(filter, (v) => { out.push(v); return `$${out.length}`; });
      return out;
    };
    assert.deepEqual(boundBy({ key: 'furnished', op: 'choice', values: ['مفروشة بالكامل', 'غير مفروشة'] }),
      ['furnished', '["مفروشة بالكامل","غير مفروشة"]']);
    assert.deepEqual(boundBy({ key: 'utilities', op: 'choices', values: ['ماء'], options: ['كهرباء', 'ماء'] }),
      ['utilities', '["ماء"]', ['كهرباء', 'ماء']]);
    assert.deepEqual(boundBy({ key: 'pool', op: 'yes' }), ['pool']);
    assert.deepEqual(boundBy({ key: 'streetWidth', op: 'between', lo: 15, hi: 60 }), ['streetWidth', 15, 60]);
  });

  test('boardFilterWhere writes one clause per filter, after the others', () => {
    const bound: unknown[] = [];
    const clauses = boardFilterWhere({ type: 'apartment', floors: 2, specFilters: [
      { key: 'elevator', op: 'yes' }, { key: 'floorNumber', op: 'between', lo: 0, hi: 3 },
    ] }, (v) => { bound.push(v); return `$${bound.length}`; });
    assert.equal(clauses.length, 4, clauses.join('\n'));
    assert.deepEqual(bound, ['apartment', 2, 'elevator', 'floorNumber', 0, 3]);
  });
});
