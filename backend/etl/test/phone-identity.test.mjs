// The finder and the rewriter must agree on every spelling.
//
// `nationalsIn` decides whether a number is PRESENT. `matcherFor` decides
// what a rewrite would REPLACE. They are separate code paths — one walks digit
// runs and anchors them, the other builds a pattern — and the module's whole
// claim is that they cannot disagree.
//
// They disagreed twice. First `matcherFor` was an enumeration of spellings and
// missed several forms actually in this repository. Then, as a pattern, it
// typed the trunk zero and the `00` prefix as literal ASCII while every other
// digit went through the Arabic-Indic-aware class — so `٠٥٥١٢٣٤٥٦٧` was found
// by one half and invisible to the other. Both were caught by a reviewer
// reading the code, not by a test, because there was no test.
//
// That is the same failure the module exists to prevent, committed inside it,
// twice. So the property is asserted rather than described: if the two halves
// ever part again, this goes red, and it goes red without needing the
// production export or any real number.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { nationalsIn, lineHas, matcherFor, runsIn, foldArabic, redactNationals, SQL_NUMBER_PREFILTER, identitiesIn,
  titleCarriesNumber, foldDigits, digitsOf } from '../src/phone-identity.mjs';

const toArabic = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
const toPersian = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0x06F0 + Number(d)));

/** Every way a person plausibly writes one Saudi mobile. Built from the parts
 *  rather than listed, so adding a national number below costs nothing. */
function spellings(n) {
  const [a, b, c] = [n.slice(0, 3), n.slice(3, 6), n.slice(6)];
  const ascii = [
    n, `0${n}`, `966${n}`, `+966${n}`, `00966${n}`,
    `${a} ${b} ${c}`, `0${a} ${b} ${c}`, `+966 ${a} ${b} ${c}`, `966 ${a} ${b} ${c}`,
    `${a}-${b}-${c}`, `0${a}-${b}-${c}`, `+966-${a}-${b}-${c}`, `0${a} ${b}-${c}`,
    `+966 (${a}) ${b}-${c}`, `+966 ${n.slice(0,2)} ${n.slice(2,5)} ${n.slice(5)}`,
    `${n.slice(0,2)} ${n.slice(2,4)} ${n.slice(4,6)} ${n.slice(6)}`,
    // What a slash, an underscore, an Arabic comma, a tab and a spaced dash make
    // of the same number (`mokawlon-2f`).
    `0${a}/${b}/${c}`, `0${a}_${b}_${c}`, `0${a}،${b}،${c}`, `0${a}\t${b}\t${c}`, `0${a} - ${b}${c}`,
  ];
  // And an Urdu or Persian keyboard's digits, beside the Arabic-Indic ones.
  return [...ascii, ...ascii.map(toArabic), ...ascii.map(toPersian)];
}

// Invented numbers only. A real one would be the mistake this whole area is
// about, and `fixtures-vs-production` would catch it — but not on CI, where
// there is no export, so it must not be written here in the first place.
const NATIONALS = ['500000185', '500000215', '512345678', '599999999'];

describe('the finder and the rewriter agree on every spelling', () => {
  test('a number present to one half is present to the other', () => {
    const disagreements = [];
    for (const n of NATIONALS) {
      for (const s of spellings(n)) {
        const found = nationalsIn(s).includes(n);
        const rewritable = matcherFor(n).test(s);
        if (found !== rewritable) {
          disagreements.push(`${JSON.stringify(s)}: found=${found} rewritable=${rewritable}`);
        }
      }
    }
    assert.deepEqual(disagreements, [],
      'the finder would report a leak the rewriter cannot touch, or the reverse');
  });

  test('and both actually see it — agreement on "absent" would be vacuous', () => {
    // The test above passes if both halves are blind. This is the half that
    // makes it mean something.
    for (const n of NATIONALS) {
      for (const s of spellings(n)) {
        assert.ok(nationalsIn(s).includes(n), `finder missed ${JSON.stringify(s)}`);
        assert.ok(lineHas(s, n), `lineHas missed ${JSON.stringify(s)}`);
      }
    }
  });

  test('the Arabic-Indic trunk zero and 00 prefix specifically', () => {
    // Named because these two were the regression: every other digit went
    // through the Arabic-aware class and these did not.
    const n = '551234567';
    for (const s of ['٠٥٥١٢٣٤٥٦٧', '٠٠٩٦٦٥٥١٢٣٤٥٦٧', '٩٦٦٥٥١٢٣٤٥٦٧', '٥٥١٢٣٤٥٦٧']) {
      assert.ok(nationalsIn(s).includes(n), `finder: ${s}`);
      assert.ok(matcherFor(n).test(s), `rewriter: ${s}`);
    }
  });
});

describe('what is deliberately NOT a match', () => {
  test('digits glued to a longer run are a different number', () => {
    const n = '551234567';
    for (const s of ['0551234567 0', '05512345670', 'order-9551234567-x', `${n}9`, `9${n}`]) {
      assert.equal(nationalsIn(s).includes(n), matcherFor(n).test(s),
        `the two halves must agree even about refusing: ${JSON.stringify(s)}`);
    }
    assert.equal(lineHas('05512345670', n), false,
      'a longer run merely containing the digits is not this subscriber');
  });

  test('runs do not fuse across text that is not phone punctuation', () => {
    assert.deepEqual(runsIn('123 | 456789012').length, 1, 'the pipe must break the run');
    assert.ok(runsIn('call 55 12 34 567 now').includes('551234567'), 'spaces must not');
  });

  test('a run longer than E.164 is dropped', () => {
    // Without this bound an independent implementation matched digits inside a
    // base64 SHA-512 integrity hash in `package-lock.json`. A check that cries
    // wolf is switched off within a week.
    assert.deepEqual(runsIn('9'.repeat(17)), []);
    assert.equal(runsIn('9'.repeat(16)).length, 1);
    // And the lower bound, which nothing held (`mokawlon-e6`).
    assert.deepEqual(runsIn('9'.repeat(8)), []);
    assert.equal(runsIn('9'.repeat(9)).length, 1);
  });

  test('a non-Saudi number is not this module’s business', () => {
    assert.deepEqual(nationalsIn('+393802027466'), []);
    assert.deepEqual(nationalsIn('+201555767012'), []);
  });

  test('matcherFor refuses anything that is not a national part', () => {
    for (const bad of ['0551234567', '966551234567', '4512345678', '55123456', '']) {
      assert.throws(() => matcherFor(bad), /not a national part/);
    }
  });

  test('foldArabic folds Persian digits too', () => {
    // It left them alone as a block nothing here writes; an Urdu or Persian
    // keyboard writes it, and the finder then saw no digit at all (`mokawlon-2f`).
    assert.equal(foldArabic('٥٥'), '55');
    assert.equal(foldArabic('۵۵'), '55');
  });
});

describe('redaction blanks exactly what the finder found (owner decision D)', () => {
  test('every spelling of a number is blanked, and the words around it stay', () => {
    for (const n of NATIONALS) {
      for (const s of spellings(n)) {
        const { text, redacted } = redactNationals(`أبو محمد ${s} المقاول`);
        assert.equal(redacted, 1, `not counted: ${s}`);
        assert.deepEqual(nationalsIn(text), [], `survived redaction: ${s}`);
        assert.equal(text, 'أبو محمد المقاول', `took more, or less, than the number: ${s}`);
      }
    }
  });

  test('two different numbers are both blanked, and counted as two', () => {
    const { text, redacted } = redactNationals(`${NATIONALS[0]} و ${toArabic('0' + NATIONALS[1])}`);
    assert.equal(redacted, 2);
    assert.deepEqual(nationalsIn(text), []);
  });

  test('a name with no number, or digits that are not a mobile, comes back untouched', () => {
    for (const name of ['مؤسسة البناء الحديث', 'فرع  2024', 'طلب رقم 123456789012345678']) {
      assert.deepEqual(redactNationals(name), { text: name, redacted: 0 });
    }
  });
});

describe('the finder, the rewriter and the analytics check agree, and redaction leaves nothing', () => {
  // `mokawlon-2f` measured the finder joining across any run of separators while
  // the rewriter stopped at three, and P1's first stage at none; `mokawlon-e6`
  // measured what blanking left behind. Built from NATIONALS only, so no new
  // number reaches a tracked file.
  const [N0, N1] = NATIONALS;
  const spaced = (n) => `0${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;

  test('more than three separator characters inside a number is no number, to both halves', () => {
    for (const gap of ['    ', ' -\t- ']) {
      const s = `أبو محمد 0${N0.slice(0, 2)}${gap}${N0.slice(2)}`;
      assert.deepEqual(nationalsIn(s), [], JSON.stringify(s));
      assert.equal(lineHas(s, N0), false, JSON.stringify(s));
      assert.deepEqual(redactNationals(s), { text: s, redacted: 0 }, 'a count the text contradicts');
    }
  });

  test('two unbroken numbers side by side are two numbers, to both halves, and both go', () => {
    for (const sep of [' ', '-', ' / ', '\t', '_']) {
      for (const [a, b] of [[`0${N0}`, `0${N1}`], [`0${N0}`, toArabic(`0${N1}`)], [`+966${N0}`, toPersian(`0${N1}`)]]) {
        const s = `أبو محمد ${a}${sep}${b}`;
        assert.deepEqual(nationalsIn(s), [N0, N1], JSON.stringify(s));
        assert.ok(lineHas(s, N0) && lineHas(s, N1), `the rewriter missed one: ${JSON.stringify(s)}`);
        assert.deepEqual(redactNationals(s), { text: 'أبو محمد', redacted: 2 }, JSON.stringify(s));
      }
    }
  });

  test('and two glued with no separator, or two spaced side by side, are one run: out of scope', () => {
    // Splitting either was measured to read SVG path coordinates and dashed URL
    // tokens as phone numbers; phone-identity.mjs says so where it is decided.
    assert.deepEqual(nationalsIn(`0${N0}0${N1}`), []);
    assert.deepEqual(nationalsIn(`${spaced(N0)} ${spaced(N1)}`), []);
  });

  test('what blanking leaves beside a number goes with it', () => {
    for (const [s, want] of [
      [`أبو محمد 0${N0} / 0${N0}`, 'أبو محمد'],
      [`0${N0} و 0${N1} خالد`, 'خالد'],
      [`فهد 0${N0} +966${N0}`, 'فهد'],
      [`خالد +966 ${spaced(N0).slice(1)}`, 'خالد'],
      [`(${spaced(N0)}) مقاول`, 'مقاول'],
    ]) {
      assert.equal(redactNationals(s).text, want, JSON.stringify(s));
    }
  });

  test('no redaction reports a number and leaves a digit of it', () => {
    for (const n of NATIONALS) {
      for (const s of spellings(n)) {
        const { text, redacted } = redactNationals(`اسم ${s} اسم`);
        assert.equal(redacted, 1, `not counted: ${JSON.stringify(s)}`);
        assert.doesNotMatch(text, /[0-9٠-٩۰-۹]/, `digits left: ${JSON.stringify(s)}`);
      }
    }
  });

  test('and blanking that joins what was on either side into a number blanks that too', () => {
    const { text } = redactNationals(`0${N1.slice(0, 2)} 0${N0} ${N1.slice(2)}`);
    assert.deepEqual(nationalsIn(text), []);
  });

  test('P1’s first stage admits every spelling the finder finds', () => {
    const gate = new RegExp(SQL_NUMBER_PREFILTER);
    for (const n of NATIONALS) {
      for (const s of spellings(n)) assert.ok(gate.test(s), `P1 would never look at ${JSON.stringify(s)}`);
    }
    assert.equal(gate.test('فرع  2024'), false);
  });
});

describe('and an identity number is read the same way, and redaction searches until nothing is left', () => {
  const [N0] = NATIONALS;
  // Built at run time, so no identity number is written in the tree.
  const id = '1' + '0'.repeat(8) + '1';

  test('an identity number is found in whatever digits it is written (mokawlon-2f)', () => {
    for (const s of [id, toArabic(id), toPersian(id), `رقم ${id} 5`, `هوية:${toArabic(id)}.`]) {
      assert.equal(identitiesIn(`هوية ${s}`).length, 1, JSON.stringify(s));
    }
  });

  test('but not across separators, where a case number or a date runs to ten digits too', () => {
    // Measured: that reading flagged a complaint case number, a URL token or a
    // date nearly every time, so a spaced or dashed identity number is out of scope.
    for (const s of [`${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}`, 'MK-2026-000123',
                     '2023-07-15 19:33:53', `${id}9`, `9${id}`, id.slice(1), `0${N0}`]) {
      assert.deepEqual(identitiesIn(s), [], JSON.stringify(s));
    }
  });

  test('and a ten-digit Unix time reads as one too, which P1 flags knowingly', () => {
    // The noisy direction, chosen: see the note on identitiesIn (`mokawlon-2f`).
    const epoch = String(Math.floor(Date.UTC(2025, 8, 11) / 1000));
    assert.equal(epoch.length, 10);
    assert.deepEqual(identitiesIn(`created ${epoch}`), [epoch]);
  });

  test('a number nested deeper than any pass count is still blanked (mokawlon-2f)', () => {
    const whole = `0${N0}`;
    const [head, tail] = [whole.slice(0, 5), whole.slice(5)];
    const k = 12;
    const s = `${head}////`.repeat(k - 1) + whole + `////${tail}`.repeat(k - 1);
    const { text, redacted } = redactNationals(s);
    assert.equal(redacted, 1);
    assert.deepEqual(nationalsIn(text), [], 'a number survived redaction twelve deep');
  });

  test('a lone و beside a blank at the end or the start goes with it', () => {
    assert.equal(redactNationals(`أبو محمد و 0${N0}`).text, 'أبو محمد');
    assert.equal(redactNationals(`0${N0} و خالد`).text, 'خالد');
    assert.equal(redactNationals(`أبو محمد وخالد 0${N0}`).text, 'أبو محمد وخالد', 'a word that begins with و is a word');
  });
});

// A COMPLETED JOB'S OLD TITLE IS READ WIDER THAN P1 (LB-6e; the reviewer's F1). P1's reading let a
// customer's phone through a title in eighteen spellings, and the loader, L18, P1 and the round's own test
// all agreed with it, being one detector. Each spelling here is one the reviewer's probe stored.
describe("a completed job's title is read wider than P1: every spelling the reviewer found is a number", () => {
  const sep = (n, j) => `0${n.slice(0, 2)}${j}${n.slice(2, 5)}${j}${n.slice(5)}`;
  const fullwidth = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0xFF10 + Number(d)));
  const eighteen = (n) => [
    sep(n, '\u00A0'), `+966\u00A0${n.slice(0, 2)}\u00A0${n.slice(2, 5)}\u00A0${n.slice(5)}`,
    sep(n, '\u202F'), sep(n, '\u2009'), sep(n, '\u2007'),
    sep(n, '\u200F'), sep(n, '\u200E'), sep(n, '\u061C'),
    `0\u2066${n.slice(0, 2)}\u2069\u2066${n.slice(2, 5)}\u2069\u2066${n.slice(5)}\u2069`,
    sep(n, '\u200B'), sep(n, '\u200C'),
    sep(n, '\u2013'), sep(n, '\u2014'), sep(n, '\u2212'),
    sep(n, '\n'), sep(n, '    '), fullwidth(`0${n}`), sep(n, '\u0640'),
  ];

  test('each of the eighteen, and the two P1 already caught, inside Arabic words', () => {
    for (const n of NATIONALS) {
      const all = [...eighteen(n), sep(n, ' '), sep(n, '-')];
      assert.equal(all.length, 20);
      for (const s of all) assert.equal(titleCarriesNumber(`ترميم شامل، للتواصل ${s} شكرا`), true, JSON.stringify(s));
    }
  });

  test('and in circled or superscript digits, which only NFKC folds', () => {
    const circled = (s) => s.replace(/\d/g, (d) => (d === '0' ? '\u24EA' : String.fromCharCode(0x245F + Number(d))));
    const superscript = (s) => s.replace(/\d/g, (d) => '\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079'[Number(d)]);
    for (const n of NATIONALS) {
      for (const script of [circled, superscript]) assert.equal(titleCarriesNumber(`للتواصل ${script(`0${n}`)}`), true, n);
    }
    assert.equal(foldDigits(circled('0123') + superscript('4567')), '01234567');
  });

  test('a landline, a unified 9200 and a toll-free 800 number are phones too, however spaced', () => {
    const z = (k) => '0'.repeat(k);
    for (const s of [`011 ${z(3)} ${z(4)}`, `+966 11 ${z(3)} ${z(4)}`, `017\u00A0${z(3)}\u2013${z(4)}`,
                     `9200 ${z(5)}`, `800 ${z(3)} ${z(4)}`]) {
      assert.equal(titleCarriesNumber(`للتواصل ${s}`), true, s);
    }
  });

  test('and spaced in Arabic-Indic and Persian digits', () => {
    for (const n of NATIONALS) {
      for (const script of [toArabic, toPersian]) assert.equal(titleCarriesNumber(`للتواصل ${script(sep(n, ' '))}`), true, n);
    }
  });

  test('an identity number, unbroken, grouped, dashed or in Arabic-Indic digits, is one too', () => {
    const id = '1' + '0'.repeat(8) + '1';
    const grouped = `${id.slice(0, 4)} ${id.slice(4, 7)} ${id.slice(7)}`;
    for (const s of [id, grouped, grouped.replace(/ /g, '-'), toArabic(grouped)]) {
      assert.equal(titleCarriesNumber(`هوية ${s}`), true, s);
    }
  });

  test("the record's own customer's number is found among the digits, however words split it, and only it", () => {
    const [n, m] = NATIONALS;
    const split = `رقم 0${n.slice(0, 3)} البيت ${n.slice(3)}`;
    assert.equal(titleCarriesNumber(split), false, 'split by words, it is no number by its shape');
    assert.equal(titleCarriesNumber(split, n), true);
    assert.equal(titleCarriesNumber(split, m), false);
  });

  test('and a title with a quantity, a date, a price, a floor, emoji or no digit at all keeps its words', () => {
    for (const s of ['ترميم الواجهة', 'مساحة 500 متر مربع', 'التسليم 2026/03/01', 'السعر 45 ألف', 'الدور 3 شقة 12',
                     '🏠'.repeat(150)]) {
      assert.equal(titleCarriesNumber(s), false, s);
    }
  });

  test("the fold reads every script's digits, and digitsOf keeps nothing else", () => {
    assert.equal(foldDigits('١٢٣ ۴۵۶ １２３ ०१२'), '123 456 123 012');
    assert.equal(digitsOf('٠٥ 00\u00A0١٨٥ و ２'), '05001852');
  });
});
