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

// ONE DEFINITION OF A DIGIT, A SEPARATOR AND THE GAP between two digits of one
// number, shared by the finder, the rewriter and the analytics check in
// `verifiers.mjs`. They were three: the finder joined digits across any run of
// separators, the rewriter across at most three, and the analytics check's
// first stage across none. So a number written with four spaces was counted as
// blanked while every digit stayed, and one written with any separator at all
// never reached P1's second stage (`mokawlon-2f`).
//
// Measured before choosing, over every tracked file and every export line. A
// gap of at most three separator characters loses no number the unbounded join
// found, and finds one it missed; Persian digits and `/ _ ،` add none. Splitting
// over-long runs at their separators, or reading any span of groups inside a
// run, read SVG path coordinates and dashed URL tokens as phone numbers: 38 new
// ones in tracked files. So a number is a whole run or, where a run is not one,
// a single unbroken group of 9-16 digits inside it. That finds two numbers
// written side by side, each unbroken, and reads no SVG as a phone.
//
// OUT OF SCOPE, on purpose. Two numbers glued with no separator are one
// over-long group, and splitting unbroken digits is the hash false positive the
// length bound below exists to prevent. Two numbers each written with spaces,
// side by side, are one over-long run of short groups, and splitting that is the
// SVG false positive measured above. A number written with more than three
// separator characters between two of its digits is missed by the finder and
// the rewriter alike: consistent, rather than one counting what the other
// cannot touch.

/** The characters people put inside a phone number. */
export const SEPARATORS = [' ', '\t', '.', '-', '(', ')', '/', '_', '،'];
/** At most this many of them between two digits of one number. */
export const MAX_GAP = 3;
/** ASCII, Arabic-Indic and Persian digits, as a character-class body. */
const DIGITS = '0-9٠-٩۰-۹';
const inClass = (c) => (c === '\t' ? '\\t' : c === '-' ? '\\-' : c);
const SEP = `[${SEPARATORS.map(inClass).join('')}]`;
const D = `[${DIGITS}]`;

/** The analytics check's first stage, in a dialect PostgreSQL and JavaScript
 *  read alike: nine digits with at most MAX_GAP separators between any two. The
 *  hyphen goes last and the tab is `\t`, which both bracket expressions accept. */
export const SQL_NUMBER_PREFILTER = `[${DIGITS}]([${SEPARATORS.filter((c) => c !== '-')
  .map((c) => (c === '\t' ? '\\t' : c)).join('')}-]{0,${MAX_GAP}}[${DIGITS}]){8}`;

/** Arabic-Indic ٠..٩ and Persian ۰..۹ to ASCII. Persian was left out as a block
 *  nothing here writes; an Urdu or Persian keyboard writes it (`mokawlon-2f`). */
export const foldArabic = (s) => String(s)
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

/** The 9-digit national part, or null. Accepts the dial code and trunk zero in
 *  any combination, and nothing else — this is deliberately narrow. */
export const SAUDI_NATIONAL = /^(?:00)?(?:966)?0?(5\d{8})$/;

const JOINS = new RegExp(`^${SEP}{1,${MAX_GAP}}$`);

/** Digit groups, joined into runs across separator-only gaps, with positions.
 *  Folding keeps every position: each digit is one UTF-16 unit either way. */
function runsWithPositions(line) {
  const s = foldArabic(line);
  const runs = [];
  const re = /\d+/g;
  let m, run = null, lastEnd = -1;
  while ((m = re.exec(s))) {
    const group = { digits: m[0], start: m.index, end: m.index + m[0].length };
    if (run && JOINS.test(s.slice(lastEnd, group.start))) run.push(group);
    else runs.push(run = [group]);
    lastEnd = group.end;
  }
  return runs;
}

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
export const runsIn = (line) => runsWithPositions(String(line ?? ''))
  .map((run) => run.map((g) => g.digits).join(''))
  .filter((r) => r.length >= 9 && r.length <= 16);

/** Every national number in a line, and where it is: a whole run, or, in a run
 *  that is not one, each unbroken group that is.
 *
 *  KNOWN, AND LEFT: a group inside a run joined by dots can be a decimal
 *  fraction or a version, «12.5########» or «v1.5########.2» with eight digits
 *  after the 5, and it reads as a
 *  mobile, because a bare 5 and eight digits is one. Nothing like it is in the
 *  tracked files or the export. If P1 ever fails on a column of coordinates or
 *  versions, the narrow fix is to require the trunk zero or the dial code for a
 *  group inside a run that dots join (`mokawlon-2f`). */
export function locateNationals(line) {
  const found = [];
  for (const run of runsWithPositions(String(line ?? ''))) {
    const whole = SAUDI_NATIONAL.exec(run.map((g) => g.digits).join(''));
    if (whole) { found.push({ national: whole[1], start: run[0].start, end: run.at(-1).end }); continue; }
    if (run.length === 1) continue;
    for (const g of run) {
      const one = SAUDI_NATIONAL.exec(g.digits);
      if (one) found.push({ national: one[1], start: g.start, end: g.end });
    }
  }
  return found;
}

/** Every national number appearing in a line. */
export const nationalsIn = (line) => locateNationals(line).map((x) => x.national);

/** The national-identity shape `complaint_register` stores: ten digits, a 1 for
 *  a citizen or a 2 for a resident. */
const IDENTITY = /^[12]\d{9}$/;

/** Every identity number in a line, in whatever digits it is written: an
 *  unbroken group of ten, folded first. P1 read them with an ASCII regex over the
 *  raw value, so one in Arabic-Indic or Persian digits passed its first stage and
 *  not its second (`mokawlon-2f`).
 *
 *  NOT ACROSS SEPARATORS, and measured rather than assumed. Reading a run the way
 *  a phone is read flagged 48 tracked lines and 5 export lines the old rule did
 *  not, and nearly all were a complaint case number («MK-2026-000123» runs to ten
 *  digits), a dashed URL token or a date. The first would fail P1 on the register
 *  itself. So a spaced or dashed identity number is out of scope, and this says so.
 *
 *  KNOWN, AND LEFT: a Unix time in seconds is ten digits beginning with 1 for
 *  decades yet, and reads as one, so P1 flags a column of them. That is the noisy
 *  direction, the right one for a privacy gate. No check digit narrows it: the
 *  product stores an identity number as any ten digits (`backend/functions/complaints.js`,
 *  `backend/functions/nafath.js`), and a checksum written here with nothing to pin it to
 *  would fail in the blind direction if it were wrong (`mokawlon-2f`). */
export function identitiesIn(line) {
  const found = [];
  for (const run of runsWithPositions(String(line ?? ''))) {
    for (const g of run) if (IDENTITY.test(g.digits)) found.push(g.digits);
  }
  return found;
}

// A COMPLETED JOB'S OLD TITLE IS READ WIDER THAN P1, on purpose (LB-6e; the reviewer's F1). The rules
// above are narrow because P1 sweeps every column analytics can read, and a check that cries wolf is
// switched off. A title is one column, and a false positive there costs that title, which loads as
// «مشروع», never the load. P1's reading joins a number's groups only across `SEPARATORS`, at most
// MAX_GAP of them, in three scripts' digits, so it cannot read one spaced by any other character (a
// no-break, narrow, thin or figure space, a bidi or zero-width mark, a long dash, a newline, a tatweel,
// `~ * , : + · • | #`), by a wider gap, or written in other digits (fullwidth): the reviewer's probe found
// eighteen such spellings of twenty, and they are a class, not a list. So a title's digits are folded from
// every script, everything that is not a letter is dropped, and a Saudi phone number of any kind (mobile,
// landline, unified, toll-free) or an identity number is looked for in what is left: letters are the only
// boundary between two numbers. The record's own customer's number is looked for among its digits alone,
// however letters split it.

/** Every decimal digit, of any script, as ASCII, after NFKC (fullwidth, mathematical, circled). Unicode
 *  encodes each script's digits as one ascending run of ten, so a digit's value is its distance from the
 *  start of its run. */
export const foldDigits = (s) => String(s ?? '').normalize('NFKC').replace(/\p{Nd}/gu, (d) => {
  const cp = d.codePointAt(0);
  let zero = cp;
  while (zero > 0 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
  return String((cp - zero) % 10);
});

/** Every digit in a text, folded, in order, and nothing else. */
export const digitsOf = (s) => foldDigits(s).replace(/\D/g, '');

/** Whether a completed job's old title holds a number it must not carry: a Saudi phone number however its
 *  groups are separated — a mobile, a landline with its trunk zero or dial code (`011 234 5678`), a unified
 *  `9200` or a toll-free `800` — or an identity number; or `own`, the record's customer's number, its last
 *  nine digits, anywhere among the title's digits. The tatweel is a modifier letter, so it goes too. */
export function titleCarriesNumber(text, own = null) {
  const folded = foldDigits(text);
  if (own && folded.replace(/\D/g, '').includes(own)) return true;
  const runs = folded.replace(/[^\p{L}\d]|\p{Lm}/gu, '').match(/\d+/g) ?? [];
  return runs.some((run) => /5\d{8}/.test(run) || /[12]\d{9}/.test(run) || /(?:0|966)1[1-7]\d{7}/.test(run)
    || /9200\d{5}/.test(run) || /800\d{7}/.test(run));
}

/** Every Saudi mobile in a line, blanked, and how many different ones.
 *
 *  The finder decides what is there AND WHERE, and exactly those characters are
 *  blanked, so the count can never claim a number the text still holds. It
 *  could: the count came from the finder and the blanking from `matcherFor`,
 *  which disagreed about a four-space gap and left every digit in place while
 *  reporting one blanked (`mokawlon-2f`). What blanking leaves beside a number
 *  goes with it: a +, a /, a separator, and a lone و between two numbers, at
 *  either end, or beside a number at either end (`mokawlon-e6`, `mokawlon-2f`).
 *  Blanking can join what was on either side into a new number, so the text is
 *  searched again until it holds none. That ends, because every pass blanks at
 *  least nine digits; it stopped at eight passes once, and a number nested nine
 *  deep survived it (`mokawlon-2f`). The digits
 *  never leave this function. (Owner decision D, YOUR-STEPS, 11 September 2026.) */
export function redactNationals(line) {
  const original = String(line ?? '');
  let hits = locateNationals(original);
  if (!hits.length) return { text: original, redacted: 0 };
  const redacted = new Set(hits.map((h) => h.national)).size;
  const MARK = '\uE000';   // a private-use character no text here contains
  const edge = `[${SEPARATORS.map(inClass).join('')}+]*`;
  let text = original;
  while (hits.length) {
    for (const h of [...hits].sort((a, b) => b.start - a.start)) {
      text = text.slice(0, h.start) + MARK + text.slice(h.end);
    }
    text = text.replace(new RegExp(`${edge}${MARK}${edge}`, 'g'), MARK);
    for (let before = ''; before !== text;) {
      before = text;
      text = text.replace(new RegExp(`${MARK}\\s*و\\s*${MARK}`, 'g'), MARK);
    }
    text = text.replace(new RegExp(`^\\s*و\\s*${MARK}|${MARK}\\s*و\\s*$`, 'g'), MARK)
      .replace(new RegExp(`(^|\\s)و\\s*${MARK}\\s*$`), `$1${MARK}`)
      .replace(new RegExp(`^\\s*${MARK}\\s*و(\\s|$)`), `${MARK}$1`)
      .replace(new RegExp(`${MARK}+`, 'g'), ' ').replace(/\s{2,}/g, ' ').trim();
    hits = locateNationals(text);
  }
  return { text, redacted };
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
 * digit in ASCII, Arabic-Indic or Persian. Bounded to MAX_GAP separator
 * characters, the same bound the finder joins across, and no newline, so it
 * cannot span a line or run away.
 *
 * If history is ever rewritten, the input to `git filter-repo --replace-text`
 * comes from here as `regex:` lines, never from a hand-written list.
 */
export function matcherFor(national, flags = 'g') {
  if (!/^5\d{8}$/.test(national)) throw new Error(`not a national part: ${national}`);
  const GAP = `${SEP}{0,${MAX_GAP}}`;
  const d = (c) => {
    const k = Number(c);
    return `[${c}${String.fromCharCode(0x0660 + k)}${String.fromCharCode(0x06F0 + k)}]`;
  };
  // Every digit goes through `d()`, INCLUDING the trunk zero and the two zeros
  // of the international prefix. Typing those as literal ASCII was this file's
  // own bug, found by a reviewer: an Arabic-Indic trunk zero was not consumed,
  // so the match had to start at the `٥` and the lookbehind then correctly
  // refused it. That is the sweep's original failure — a number missed because
  // of how it was spelled — committed for the third time, inside the module
  // whose stated purpose is that it cannot happen. Hence the property test.
  const zero = d('0');
  const dial = `(?:\\+|${zero}${GAP}${zero})?${GAP}`
             + `(?:${[...'966'].map(d).join(GAP)})?${GAP}(?:${zero}${GAP})?`;
  // A WHOLE RUN: refuse a match with a digit within MAX_GAP separators on either
  // side, because that digit belongs to the same run, which is then a different
  // number or none. The boundary looks ACROSS separators for the reason the
  // finder joins across them. (Variable-length lookbehind is a V8 extension;
  // this module is Node-only.)
  const whole = `(?<!${D}${GAP})${dial}${[...national].map(d).join(GAP)}(?!${GAP}${D})`;
  // OR ONE UNBROKEN GROUP inside a longer run, as the finder reads two numbers
  // written side by side: no separator inside it, and no digit touching it.
  const packed = `(?<!${D})(?:${zero}${zero})?(?:${[...'966'].map(d).join('')})?${zero}?`
               + `${[...national].map(d).join('')}(?!${D})`;
  return new RegExp(`${whole}|${packed}`, flags);
}
