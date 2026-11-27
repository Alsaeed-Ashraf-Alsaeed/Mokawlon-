// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE TWO QUESTIONS OF A GOOD THAT NEVER TAKE A WRITTEN «أخرى: …» ARE ONE SET IN TWO LANGUAGES (goods B5 fix F4).
//
// The board folds «الحالة» and «نطاق التوصيل» onto stored columns, so an answer with no fold would hide a good from its own
// filter. The app never offers «أخرى» on them (`kListingFoldedKeys`, mobile-app/lib/data/marketplace/listing_schema.dart),
// and the server refuses it on them (`LISTING_FOLDED_KEYS`, backend/core/src/listing-detail.ts, used by
// `filterListingSpecs` on every door and both readers). Two copies of one rule drift, so this reads BOTH and holds them
// equal, written out by hand as well: a third copy that fails when either side moves without the other.
//
// No database and no network: it reads the Dart file as text and imports the TypeScript module (Node strips the types).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../src/phone-census.mjs';
import { LISTING_FOLDED_KEYS } from '../../core/src/listing-detail.ts';
import { filterValues } from '../../core/src/spec-filter.ts';

const DART = readFileSync(join(REPO, 'mobile-app/lib/data/marketplace/listing_schema.dart'), 'utf8');

/** The strings of `const Set<String> kListingFoldedKeys = <String>{'a', 'b'};`, in a comment-free reading of the line. */
function dartFoldedKeys(src) {
  const declaration = /^const Set<String> kListingFoldedKeys\s*=\s*<String>\{([^}]*)\};/m.exec(src);
  assert.ok(declaration, 'kListingFoldedKeys is not declared as `const Set<String> kListingFoldedKeys = <String>{…};` any more: this pin reads that line');
  return [...declaration[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

describe('the app\'s kListingFoldedKeys and the server\'s LISTING_FOLDED_KEYS are the same set', () => {
  test('the Dart set and the TypeScript set are equal', () => {
    const dart = dartFoldedKeys(DART);
    assert.equal(new Set(dart).size, dart.length, 'the Dart set lists a key twice');
    assert.deepEqual([...dart].sort(), [...LISTING_FOLDED_KEYS].sort(),
      'the app and the server disagree on which goods questions never take a written «أخرى»');
  });

  test('both are written out by hand here too: «الحالة» and «نطاق التوصيل», by their keys', () => {
    assert.deepEqual([...dartFoldedKeys(DART)].sort(), ['condition', 'deliveryScope']);
    assert.deepEqual([...LISTING_FOLDED_KEYS].sort(), ['condition', 'deliveryScope']);
  });

  test('the Dart reader sees a set that moved (the pin cannot pass by reading nothing)', () => {
    assert.deepEqual(dartFoldedKeys("const Set<String> kListingFoldedKeys = <String>{'condition', 'deliveryScope', 'x'};\n"),
      ['condition', 'deliveryScope', 'x']);
    assert.throws(() => dartFoldedKeys('const Set<String> kSomethingElse = <String>{};\n'), /not declared/);
  });
});

describe('the set is what `filterValues` honours, key by key', () => {
  const field = { kind: 'choice', options: ['جديد'], min: null, max: null };
  const allowed = new Map([['condition', field], ['deliveryScope', field], ['finish', field]]);
  const written = 'أخرى: مستعمل نظيف';

  test('a written «أخرى» is dropped on exactly the keys of the set, and kept elsewhere', () => {
    const out = filterValues(allowed, { condition: written, deliveryScope: written, finish: written }, { allowOther: true, otherNotFor: LISTING_FOLDED_KEYS });
    assert.deepEqual(out, { finish: written });
  });

  test('the declared option of a folded question is still kept (the control), and a caller that names no set drops nothing it did not before', () => {
    assert.deepEqual(filterValues(allowed, { condition: 'جديد' }, { allowOther: true, otherNotFor: LISTING_FOLDED_KEYS }), { condition: 'جديد' });
    assert.deepEqual(filterValues(allowed, { condition: written }, { allowOther: true }), { condition: written });
  });
});
