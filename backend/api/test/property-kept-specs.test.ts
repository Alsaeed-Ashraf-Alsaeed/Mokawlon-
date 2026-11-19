// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What an edit keeps of the answers it was not sent (`keptSpecs`, core/src/property-write.ts; pfields batch 3a). The
// database half — through the PUT, with the page that must not publish a kept answer — is in
// property-write.db.test.ts; this half needs no database, so `npm test` holds the rule on a machine without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptSpecs } from '../../core/src/property-write.ts';
import type { Catalogue, SpecField } from '../../core/src/property-detail.ts';

const int: SpecField = { kind: 'integer', options: [], min: 0, max: 100 };
const bool: SpecField = { kind: 'boolean', options: [], min: null, max: null };
// A villa that asks rooms and a pool, nothing shared but the rent block, which only a rent offer composes.
const cat: Catalogue = {
  byOwner: new Map([
    ['villa', new Map([['rooms', int], ['pool', bool]])],
    ['BUILT', new Map()],
    ['COMMON', new Map()],
    ['RENT', new Map([['deposit', int]])],
  ]),
  groupOf: new Map([['villa', 'residential']]),
};
const stored = { rooms: 4, pool: true, deposit: 5000, buildingFloors: 3 };

test('for sale, the rent answer and the question no villa asks are kept; the pool the owner cleared is not', () => {
  assert.deepEqual(keptSpecs(cat, 'villa', 'sale', stored, { rooms: 5 }), { rooms: 5, deposit: 5000, buildingFloors: 3 });
});

test('for rent, the deposit is declared, so the form decides it: left out, it goes', () => {
  assert.deepEqual(keptSpecs(cat, 'villa', 'rent', stored, { rooms: 5 }), { rooms: 5, buildingFloors: 3 });
  assert.deepEqual(keptSpecs(cat, 'villa', 'rent', stored, { rooms: 5, deposit: 6000 }),
    { rooms: 5, deposit: 6000, buildingFloors: 3 }, 'the answer sent is the one kept, not the stored one');
});

test('the kept answers fill only the room under the 40-key cap, and never push out one that was sent', () => {
  const many = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`old${i}`, i]));
  const out = keptSpecs(cat, 'villa', 'sale', many, { rooms: 5, pool: false });
  assert.equal(Object.keys(out).length, 40);
  assert.deepEqual([out.rooms, out.pool], [5, false]);
  assert.deepEqual(Object.keys(out).slice(2), Array.from({ length: 38 }, (_, i) => `old${i}`), 'kept in their stored order');
});

test('a type the catalogue does not have keeps nothing extra, and nothing stored is nothing kept', () => {
  assert.deepEqual(keptSpecs(cat, 'COMMON', 'sale', stored, { rooms: 5 }), { rooms: 5 });
  assert.deepEqual(keptSpecs(cat, null, 'sale', stored, {}), {});
  assert.deepEqual(keptSpecs(cat, 'villa', 'sale', null, { rooms: 5 }), { rooms: 5 });
});
