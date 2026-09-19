// منصة مقاولون — a registered account's address has the shape every loaded one has (11, mokawlon-47).
//
// `core/src/auth.ts`'s `slugFor` is a copy of `etl/src/slug.mjs`'s `slugify`, and a copy
// is proved by running both over the same inputs, not by reading them side by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { slugFor } from '../../core/src/auth.ts';

// A variable path: the ETL module has no types, and this test needs only its behaviour.
const ETL_SLUG = '../../etl/src/slug.mjs';
const { slugify } = await import(ETL_SLUG) as { slugify: (t: unknown, u: string) => string };

const NAMES = [
  'مؤسسة التطبيق', 'أحمد للمقاولات 0551234567', 'مقاول +966 55 123 4567', 'مقاول ٠٥٥-١٢٣-٤٥٦٧',
  'Ceramic 3D', 'مؤسسة 2010', 'مُحَمَّد الـعـلـي', '', '   ', '!!!', 'a/b c', 'واحد اثنان ثلاثة أربعة خمسة ستة سبعة',
  'م'.repeat(130), 'Mixed عربي English 123456 7', '(055) 123-4567 للدهان', 'شركة\tالبناء\nالحديث',
];

test('slugFor and the loader agree on every name, for every suffix', () => {
  // Characters that exercise every branch: letters of both scripts, both digit sets,
  // harakat, tatweel, the phone separators, and symbols that become separators.
  const pool = [...'ابتثجحخدذرسشصضطظعغفقكلمنهويءآأإةى', ...'abcXYZ', ...'0123456789', ...'٠١٢٣٤٥٦٧٨٩',
    'ً', 'َ', 'ّ', 'ْ', 'ـ', ' ', '-', '(', ')', '.', '+', '/', '_', '!', '\t'];
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  const generated = Array.from({ length: 3000 }, () =>
    Array.from({ length: next() % 40 }, () => pool[next() % pool.length]).join(''));
  let compared = 0;
  for (const name of [...NAMES, ...generated]) {
    const uuid = randomUUID();
    assert.equal(slugFor(name, uuid), slugify(name, uuid), JSON.stringify(name));
    compared++;
  }
  assert.equal(compared, NAMES.length + 3000);
});

test('a phone number in the name never reaches the address; a year does', () => {
  const uuid = '01890a5d-ac96-774b-bcce-b30209a00001';
  for (const name of ['أحمد للمقاولات 0551234567', 'مقاول +966 55 123 4567', 'مقاول ٠٥٥-١٢٣-٤٥٦٧']) {
    assert.doesNotMatch(slugFor(name, uuid).slice(0, -7), /\d|[٠-٩]/, name);
  }
  assert.match(slugFor('مؤسسة 2010', uuid), /^مؤسسة-2010-[2-9a-z]{6}$/);
  assert.match(slugFor('', uuid), /^مستخدم-[2-9a-z]{6}$/);
});
