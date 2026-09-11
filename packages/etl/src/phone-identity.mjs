// منصة مقاولون — what makes two written phone numbers the same number.
//
// One definition, for the same reason `norm_phone` lives in SQL: the thing
// that FINDS a number and the thing that would REWRITE it must not be able to
// disagree. They disagreed once already. A sweep searched for `+966NNNNNNNNN`,
// replaced every hit, and announced the numbers were gone while the same
// subscriber sat in the tree with the trunk zero, bare, spaced, hyphenated and
// in Arabic-Indic digits — none of which contains the text it searched for.
//
// The rule: a phone number is a QUANTITY. Every check that treats it as a
// string is wrong about some spelling of it, and which spelling it is wrong
// about is not predictable from the check.
//
// The identity is the 9-digit Saudi national part (leading 5). It is what
// survives every spelling; the country code and the trunk zero do not.

/** Arabic-Indic ٠..٩ to ASCII. Persian ۰..۹ are a different block and are not
 *  folded here: nothing in this corpus uses them, and folding a block nothing
 *  writes is untested code that looks tested. */
export const foldArabic = (s) =>
  String(s).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** The 9-digit national part, or null. Accepts the dial code and trunk zero in
 *  any combination, and nothing else — this is deliberately narrow. */
export const SAUDI_NATIONAL = /^(?:00)?(?:966)?0?(5\d{8})$/;

/** Maximal digit runs in a line, joining digits separated ONLY by characters
 *  people put inside a phone number.
 *
 *  Two bounds, both load-bearing:
 *
 *  - join across phone punctuation, never across arbitrary text, so
 *    `50 00 00 185` is one run and `123 | 456` stays two;
 *  - drop runs longer than E.164 (15) — nothing that long is a phone number,
 *    and scanning them invites coincidence. A reviewer session removed this
 *    bound in an independent implementation and immediately matched digits
 *    inside a base64 SHA-512 integrity hash in `package-lock.json`. A check
 *    that cries wolf is switched off within a week, so the bound is what
 *    keeps the check alive. */
export const runsIn = (line) =>
  (foldArabic(line)
    .replace(/(?<=\d)[ \t .\-()]+(?=\d)/g, '')
    .match(/\d+/g) || []
  ).filter((r) => r.length >= 9 && r.length <= 16);

/** Every national number appearing in a line. */
export function nationalsIn(line) {
  const out = [];
  for (const run of runsIn(line)) {
    const m = SAUDI_NATIONAL.exec(run);
    if (m) out.push(m[1]);
  } // a run that is not a Saudi mobile is not a number this file knows about
  return out;
}

/** Every Saudi mobile in a line, blanked however it is written, and how many.
 *
 *  The finder decides WHAT is there and `matcherFor` removes exactly that, so
 *  the two halves cannot disagree about a spelling — the property the tests in
 *  `phone-identity.test.mjs` hold them to. The digits never leave this
 *  function: a caller gets the text back and a count, so nothing it records can
 *  carry the number. A line with no number comes back exactly as it was.
 *  (Owner decision D, YOUR-STEPS, 11 September 2026.) */
export function redactNationals(line) {
  const original = String(line ?? '');
  const found = [...new Set(nationalsIn(original))];
  if (!found.length) return { text: original, redacted: 0 };
  let text = original;
  for (const n of found) text = text.replace(matcherFor(n), '');
  return { text: text.replace(/\s{2,}/g, ' ').trim(), redacted: found.length };
}

/** Does this line contain this national number, however it is written?
 *
 *  Delegates to `matcherFor`, which is the whole point of the module: the
 *  finder and the rewriter are the SAME expression, so they cannot disagree.
 *  They did disagree in the first draft — this used `run.includes(national)`,
 *  which matches digits glued to a longer run, while `matcherFor` refuses
 *  them. That combination is the worst of both: the sweep reports a leak and
 *  the rewriter declines to touch it, leaving a human to work out which half
 *  is wrong. `ref 05512345670 end` is not this number, and now neither half
 *  thinks it is. */
export const lineHas = (line, national) => matcherFor(national, '').test(line);

/**
 * A regular expression matching ONE national number however it is written.
 *
 * This exists so a search-and-replace list is GENERATED rather than typed. It
 * began as a function enumerating the spellings, and that version was wrong on
 * its first run — it missed several of the very forms found in this repository,
 * which is the same failure as the original sweep, committed by the code
 * written to prevent it. Enumeration cannot be complete over arbitrary human
 * spacing. A pattern can.
 *
 * So: between every pair of digits allow phone punctuation, and allow each
 * digit in ASCII or Arabic-Indic. Bounded to three separator characters and
 * no newline, so it cannot span a line or run away.
 *
 * If history is ever rewritten, the input to `git filter-repo --replace-text`
 * comes from here as `regex:` lines, never from a hand-written list.
 */
export function matcherFor(national, flags = 'g') {
  if (!/^5\d{8}$/.test(national)) throw new Error(`not a national part: ${national}`);
  const SEP = '[ \\t.\\-()]{0,3}';
  const d = (c) => `[${c}${String.fromCharCode(0x0660 + Number(c))}]`;
  const digits = [...national].map(d).join(SEP);
  // Every digit goes through `d()`, INCLUDING the trunk zero and the two zeros
  // of the international prefix. Typing those as literal ASCII was this file's
  // own bug, found by a reviewer: an Arabic-Indic trunk zero was not consumed,
  // so the match had to start at the `٥` and the lookbehind then correctly
  // refused it. That is the sweep's original failure — a number missed because
  // of how it was spelled — committed for the third time, inside the module
  // whose stated purpose is that it cannot happen. Hence the property test.
  const zero = d('0');
  const dial = `(?:\\+|${zero}${SEP}${zero})?${SEP}`
             + `(?:${[...'966'].map(d).join(SEP)})?${SEP}(?:${zero}${SEP})?`;
  // Refuse a match sitting inside a longer run of digits: that is a hash or an
  // identifier that merely contains these digits, not this subscriber.
  //
  // The boundary must look ACROSS separators, not just at the adjacent
  // character, because `runsIn` joins across them — otherwise the two halves
  // disagree about `0551234567 0`, where the finder fuses eleven digits and
  // rejects them while the rewriter happily matches the first ten and stops.
  // (Variable-length lookbehind is a V8 extension; this module is Node-only.)
  const D = '[0-9\u0660-\u0669]';
  return new RegExp(
    `(?<!${D}${SEP})${dial}${digits}(?!${SEP}${D})`, flags);
}
