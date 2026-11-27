// منصة مقاولون — «أخرى», the answer a form adds to every choice, without a database.
//
// The owner, 10 Nov 2026: "add other with every select". The app writes a choice as «أخرى: <text>» and a
// multi-choice as its options plus at most one such entry. The server's filter used to keep a choice only
// when it was one of the DECLARED options, so that answer was silently dropped on write and on read. What is
// held here: the filter accepts it on a property, on a good (since 25 Nov 2026, goods plan §7.4) and on a project that is open or
// whose party reads, and nowhere else — not on the page a non-party reads once a project is off the board — that
// it is narrow (prefix, length after trimming — the numbers 100 and 101 are written out here on purpose, never read from the constant under test — no control or bidi/invisible character, one per multi-choice),
// and that a caller that does not say so stays exactly as strict as it was.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { filterValues, otherAnswer, type Catalogue, type SpecField } from '../../core/src/spec-filter.ts';
import { filterSpecs } from '../../core/src/property-detail.ts';
import { filterRequestSpecs, publicOffBoardSpecs } from '../../core/src/request-detail.ts';
import { filterListingSpecs } from '../../core/src/listing-detail.ts';

const choice = (options: string[]): SpecField => ({ kind: 'choice', options, min: null, max: null });
const multi = (options: string[]): SpecField => ({ kind: 'multiChoice', options, min: null, max: null });

const FIELDS = new Map<string, SpecField>([
  ['finishing', choice(['superLux', 'lux', 'standard'])],
  ['amenities', multi(['pool', 'garden', 'gym'])],
  ['floor', choice(['tile', 'أخرى'])], // a question that already lists a plain «أخرى»
]);
const ON = { allowOther: true };

/** One type that every wrapper below can find, with the same three fields. */
function catalogue(typeKey: string, group: string): Catalogue {
  return { byOwner: new Map([[typeKey, FIELDS]]), groupOf: new Map([[typeKey, group]]) };
}

describe('THE SHAPE: what a written «أخرى» is', () => {
  test('the prefix, then 1 to 100 characters after trimming; stored trimmed', () => {
    assert.equal(otherAnswer('أخرى: عزل مائي'), 'أخرى: عزل مائي');
    assert.equal(otherAnswer('أخرى:    عزل   '), 'أخرى: عزل');
    assert.equal(otherAnswer('أخرى: ' + 'ا'.repeat(100)), 'أخرى: ' + 'ا'.repeat(100));
  });

  test('refused: empty, all-space, 101 characters, the bare word, another prefix, and not a string', () => {
    assert.equal(otherAnswer('أخرى: '), null);
    assert.equal(otherAnswer('أخرى:       '), null);
    assert.equal(otherAnswer('أخرى:    '), null, 'unicode spaces trim to empty');
    assert.equal(otherAnswer('أخرى: ' + 'ا'.repeat(101)), null);
    assert.equal(otherAnswer('أخرى'), null);
    assert.equal(otherAnswer('اخرى: x'), null, 'a different spelling of the prefix');
    assert.equal(otherAnswer(' أخرى: x'), null, 'the prefix is exact, not trimmed');
    assert.equal(otherAnswer(5), null);
    assert.equal(otherAnswer(null), null);
    assert.equal(otherAnswer({ a: 1 }), null);
  });

  test('refused: a control character, a bidi control, an invisible format character', () => {
    const bad: Record<string, string> = {
      newline: 'a\nb', tab: 'a\tb', nul: 'a\u0000b', del: 'a\u007Fb', c1: 'a\u0085b',
      rlo: 'abc‮def', lre: 'a‪b', pdf: 'a‬b', lri: 'a⁦b', pdi: 'a⁩b',
      lrm: 'a‎b', rlm: 'a‏b', alm: 'a؜b', zwsp: 'a​b', wj: 'a⁠b', bom: 'a﻿b',
    };
    for (const [name, text] of Object.entries(bad)) {
      assert.equal(otherAnswer(`أخرى: ${text}`), null, name);
    }
  });

  test('allowed: ordinary Arabic, digits, punctuation and an emoji', () => {
    for (const t of ['سباكة (مخفية) ٣ أدوار', 'room 2 / floor-1', 'تشطيب 🙂']) assert.equal(otherAnswer(`أخرى: ${t}`), `أخرى: ${t}`);
  });
});

describe('THE FILTER', () => {
  test('a declared option passes with or without the switch (nothing changed for options)', () => {
    for (const opts of [{}, ON]) {
      assert.deepEqual(filterValues(FIELDS, { finishing: 'lux', amenities: ['pool', 'gym'] }, opts), { finishing: 'lux', amenities: ['pool', 'gym'] });
      assert.deepEqual(filterValues(FIELDS, { floor: 'أخرى' }, opts), { floor: 'أخرى' }, 'a declared plain «أخرى» is an option like any other');
    }
  });

  test('a written «أخرى» is kept only with the switch, and stored canonical', () => {
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى:  رخام  ' }, ON), { finishing: 'أخرى: رخام' });
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: رخام' }), {}, 'default is strict');
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: رخام' }, {}), {});
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: رخام' }, { allowOther: false }), {});
  });

  test('a half-made, over-long or malformed «أخرى» is dropped, not repaired', () => {
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى' }, ON), {}, 'bare, and not a declared option here');
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: ' }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: ' + 'ا'.repeat(101) }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { finishing: 'أخرى: a‮b' }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { finishing: ['أخرى: x'] }, ON), {}, 'an array is not a choice');
  });

  test('a multi-choice keeps its options and ONE written «أخرى»; two, or a bad one, drop the whole answer', () => {
    assert.deepEqual(filterValues(FIELDS, { amenities: ['pool', 'أخرى: ساونا'] }, ON), { amenities: ['pool', 'أخرى: ساونا'] });
    assert.deepEqual(filterValues(FIELDS, { amenities: ['أخرى:  ساونا '] }, ON), { amenities: ['أخرى: ساونا'] });
    assert.deepEqual(filterValues(FIELDS, { amenities: ['أخرى: ساونا', 'أخرى: جيم'] }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { amenities: ['pool', 'أخرى'] }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { amenities: ['pool', 'sauna'] }, ON), {}, 'an undeclared option is still refused');
    assert.deepEqual(filterValues(FIELDS, { amenities: [] }, ON), {});
    assert.deepEqual(filterValues(FIELDS, { amenities: ['pool', 'أخرى: ساونا'] }), {}, 'default is strict');
  });
});

describe('WHO MAY HOLD IT: the property, the good and the open project yes, the off-board page no', () => {
  const answer = { finishing: 'أخرى: رخام', amenities: ['pool', 'أخرى: ساونا'] };

  test('a property accepts it (write and read share filterSpecs)', () => {
    assert.deepEqual(filterSpecs(catalogue('villa', 'residential'), 'villa', 'sale', answer), answer);
  });

  test('a project on the board, or read by its party, accepts it', () => {
    assert.deepEqual(filterRequestSpecs(catalogue('bathroom', 'improve'), new Map(), 'bathroom', null, answer), answer);
  });

  test('THE PAGE A NON-PARTY READS ONCE THE PROJECT IS OFF THE BOARD DROPS IT (free text is the parties\')', () => {
    const cat = catalogue('bathroom', 'improve');
    assert.deepEqual(publicOffBoardSpecs(cat, new Map(), 'bathroom', null, answer), {}, 'the written answers are not published');
    assert.deepEqual(
      publicOffBoardSpecs(cat, new Map(), 'bathroom', null, { finishing: 'lux', amenities: ['pool'] }),
      { finishing: 'lux', amenities: ['pool'] },
      'the bounded answers still are',
    );
  });

  test('A GOOD ACCEPTS IT (goods plan §7.4, owner GO 25 Nov 2026), through the one filter both its doors and its page share', () => {
    const cat = catalogue('cement', 'materials');
    const families = new Map([['materials', 'materials']]);
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', answer), answer);
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', { finishing: 'lux' }), { finishing: 'lux' });
    // The same narrow shape as everywhere: a bare text that is no option is still refused, and so is a second written entry.
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', { finishing: 'رخام' }), {});
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', { amenities: ['أخرى: ا', 'أخرى: ب'] }), {});
  });
});
