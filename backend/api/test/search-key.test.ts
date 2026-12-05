// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE SEARCH FOLD, TYPESCRIPT HALF AND THE SQL TEXT, WITH NO DATABASE (core/src/search-key.ts). The owner, 4 Dec 2026,
// first-hand: «add arabic numbers everywhere». A number typed in the Arabic-Indic digits ٠-٩ (U+0660 to U+0669) or the
// Persian ones ۰-۹ (U+06F0 to U+06F9) is the same number in 0-9, in what the moderator typed AND in the column.
//
// What this holds, each by an expectation written out here and not derived from the code under test:
//  - the task's two spellings of one licence number, «٧٢٠٠٠١٢٣٤٥» and «۷۲۰۰۰۱۲۳۴۵», both fold to «7200012345»;
//  - every one of the twenty digits, one by one, and the characters just outside each range (U+065F, U+066A, U+06EF,
//    U+06FA) left alone, so a range that is one wide or one narrow is red;
//  - the digits among letters, marks and case, where a fold that stopped at the first match would show;
//  - the SQL text's translate() has two strings of ONE length (a longer FROM string does not fail, it DELETES the
//    characters with no partner) and, read the way Postgres reads it, folds each digit as the TypeScript does.
// The database half, the same fold against the real column and through the route, is in
// admin-property-queue.db.test.ts (the fold test and «q is digits too»).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { searchKey, searchKeySql, likePattern } from '../../core/src/search-key.ts';

/** `s` with its 0-9 written in the digits of the script whose zero is at `zero`: built from code points, not typed. */
const written = (s: string, zero: number): string => s.replace(/[0-9]/g, (d) => String.fromCharCode(zero + Number(d)));
const arabicIndic = (s: string): string => written(s, 0x0660);
const persian = (s: string): string => written(s, 0x06F0);

describe('searchKey folds the digits of both scripts to 0-9', () => {
  test('CONTROL: the literals below are the scripts they claim to be', () => {
    assert.equal('٧٢٠٠٠١٢٣٤٥', arabicIndic('7200012345'));
    assert.equal('۷۲۰۰۰۱۲۳۴۵', persian('7200012345'));
    assert.notEqual(arabicIndic('7200012345'), persian('7200012345'), 'two scripts, not one written twice');
  });

  test('a licence number typed in either script is the number in ASCII', () => {
    assert.equal(searchKey('٧٢٠٠٠١٢٣٤٥'), '7200012345');
    assert.equal(searchKey('۷۲۰۰۰۱۲۳۴۵'), '7200012345');
    assert.equal(searchKey('7200012345'), '7200012345', 'ASCII is left as it is');
  });

  test('each of the twenty digits, alone', () => {
    const want = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    for (let i = 0; i < 10; i++) {
      assert.equal(searchKey(String.fromCharCode(0x0660 + i)), want[i], `U+${(0x0660 + i).toString(16)}`);
      assert.equal(searchKey(String.fromCharCode(0x06F0 + i)), want[i], `U+${(0x06F0 + i).toString(16)}`);
    }
  });

  test('the characters just outside either range are not digits', () => {
    // U+065F wavy hamza below, U+066A Arabic percent sign, U+06EF and U+06FA letters: each is its own character.
    for (const cp of [0x065F, 0x066A, 0x06EF, 0x06FA]) {
      const c = String.fromCharCode(cp);
      assert.equal(searchKey(c), c, `U+${cp.toString(16)} is left alone`);
    }
  });

  test('among letters, marks, case and both scripts at once', () => {
    assert.equal(searchKey('ADV-١٠٠'), 'adv-100');
    assert.equal(searchKey('Fal-۷۷'), 'fal-77');
    assert.equal(searchKey('عمارة ٧٣٩ الشمالية'), 'عماره 739 الشماليه');
    assert.equal(searchKey('  شقّة ۴ غُرف 5 ٦  '), 'شقه 4 غرف 5 6');
    assert.equal(searchKey('adv-١0۰'), 'adv-100', 'ASCII, Arabic-Indic and Persian in one needle');
    assert.equal(searchKey(`${arabicIndic('0123456789')}${persian('0123456789')}`), '01234567890123456789');
  });

  test('a digit in a needle is no LIKE character: the pattern carries the folded digits as they are', () => {
    assert.equal(likePattern(searchKey('٧٢٠٠_٪')), '%7200\\_٪%');
  });
});

describe('searchKeySql: the digits in the text of the translate()', () => {
  const sql = searchKeySql('x');
  const pair = /\)\), '([^']*)', '([^']*)'\)$/.exec(sql);

  test('the text has the shape this test reads', () => {
    assert.ok(pair, sql);
  });

  test('the two strings are one length in code points, or a digit would be deleted rather than mapped', () => {
    const [from, to] = [[...pair![1]], [...pair![2]]];
    assert.equal(from.length, to.length, `${from.length} to ${to.length}`);
    assert.equal(from.length, 5 + 20, 'five letters and twenty digits');
  });

  /** Postgres translate(): a character in FROM becomes the one at its place in TO, and is deleted if TO is shorter. */
  const translate = (s: string): string => {
    const from = [...pair![1]], to = [...pair![2]];
    return [...s].map((c) => { const i = from.indexOf(c); return i < 0 ? c : (to[i] ?? ''); }).join('');
  };

  test('each digit of each script is mapped to its own 0-9', () => {
    for (let i = 0; i < 10; i++) {
      assert.equal(translate(String.fromCharCode(0x0660 + i)), String(i), `Arabic-Indic ${i}`);
      assert.equal(translate(String.fromCharCode(0x06F0 + i)), String(i), `Persian ${i}`);
    }
  });

  test('the characters just outside either range are left alone, and the letters still fold', () => {
    for (const cp of [0x065F, 0x066A, 0x06EF, 0x06FA]) {
      const c = String.fromCharCode(cp);
      assert.equal(translate(c), c, `U+${cp.toString(16)}`);
    }
    assert.equal(translate('أإآىة'), 'ااايه');
    assert.equal(translate('٧٢٠٠٠١٢٣٤٥'), '7200012345');
    assert.equal(translate('۷۲۰۰۰۱۲۳۴۵'), '7200012345');
  });

  test('the SQL text and the TypeScript fold agree on a licence, a title and a name', () => {
    // The marks, lower() and the trim are not translate()'s: samples without them, so the one function compared is
    // the translate() itself. The database test compares the whole expression.
    for (const s of ['ADV-٠١٢٣٤٥٦٧٨٩'.toLowerCase(), 'فال-۰۱۲۳۴۵۶۷۸۹', 'شقة ٣ غرف ۴', 'عمارة ٧٣٩ الشمالية', 'ABC'.toLowerCase()]) {
      assert.equal(translate(s), searchKey(s), s);
    }
  });
});
