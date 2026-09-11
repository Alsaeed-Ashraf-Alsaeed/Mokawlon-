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
import { nationalsIn, lineHas, matcherFor, runsIn, foldArabic, redactNationals } from '../src/phone-identity.mjs';

const toArabic = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));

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
  ];
  return [...ascii, ...ascii.map(toArabic)];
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

  test('foldArabic leaves Persian digits alone, as documented', () => {
    assert.equal(foldArabic('٥٥'), '55');
    assert.equal(foldArabic('۵۵'), '۵۵');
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
