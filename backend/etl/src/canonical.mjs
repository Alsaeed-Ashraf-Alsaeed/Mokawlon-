// منصة مقاولون — one definition of "the same document".
//
// Every digest in this package goes through here, so a mismatch between the
// export and the load is a real difference rather than two spellings of JSON.
// Shared deliberately: the exporter, the verifiers and the loaders all need to
// agree on what a document IS, and three implementations of that would agree
// until the day they did not.
import { createHash } from 'node:crypto';
import { Timestamp, GeoPoint, DocumentReference } from 'firebase-admin/firestore';

/**
 * Firestore's types, flattened to things JSON can hold, losslessly and
 * reversibly. Timestamps become ISO strings because that is what the ETL will
 * parse them as anyway, and a Timestamp serialised as `{_seconds, _nanoseconds}`
 * hashes differently on two SDK versions.
 */
export function plain(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Timestamp) return { $ts: v.toDate().toISOString() };
  if (v instanceof GeoPoint) return { $geo: [v.latitude, v.longitude] };
  if (v instanceof DocumentReference) return { $ref: v.path };
  if (Buffer.isBuffer(v)) return { $b64: v.toString('base64') };
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === 'object') {
    // Keys sorted, so two documents with the same content hash the same
    // whatever order the SDK happened to hand them over in.
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = plain(v[k]);
    return out;
  }
  if (typeof v === 'number' && !Number.isFinite(v)) {
    throw new Error(`non-finite number cannot be exported: ${v}`);
  }
  return v;
}

/** Stable JSON: sorted keys, no whitespace, one line. */
export const canonical = (v) => JSON.stringify(plain(v));

export const digest = (v) => createHash('sha256').update(canonical(v), 'utf8').digest('hex');

/**
 * The complaint digest, reproduced from `0130_complaints.sql:436` — which is
 * `sha256(concat_ws(E'\n', name, phone, email, category, subject, details,
 * reference, against))`, NOT a hash of the document.
 *
 * It is written out here rather than derived, because the register is the one
 * table whose rows are evidence: a complaint that cannot be shown to be the
 * complaint that was filed is not a register entry. `verify.mjs` recomputes it
 * from the raw export and compares against what the database stored.
 */
export function complaintDigest({ name, phone, email, category, subject, details, reference, against }) {
  const parts = [name, phone, email, category, subject, details, reference, against]
    .map((x) => x ?? '');
  return createHash('sha256').update(parts.join('\n'), 'utf8').digest('hex');
}

/**
 * A string reduced to its shape: digits to 9, Arabic to ا, Latin to a.
 *
 * Lives here because more than one thing needs it. In this database an id IS a
 * phone number — `users/{phone}`, `applications/{contractorPhone}` — so
 * anything that prints a path prints personal data, and `verify.mjs` is
 * designed to run as a gate, which means in CI, which means in a log GitHub
 * keeps. `+966551234567` becomes `+999999999999`: still an E.164 of thirteen
 * characters, no longer anybody's.
 */
// THE PROPERTY, NOT THE ALPHABET. This named four character classes — ASCII digits,
// Arabic-Indic digits, Arabic letters, ASCII letters — and passed through everything else,
// so a phone number in PERSIAN digits shaped to ITSELF and was published verbatim by every
// caller (measured on `۰۵۵۲۱۷۰۰۹۹`, batch 21). Widening the list to Extended Arabic-Indic
// was the first fix and it was the same mistake one size larger: a denylist over Unicode,
// as wide as the scripts somebody thought of, and a shape that equals its input is
// indistinguishable from a value that happened to be boring.
//
// `\p{Nd}` is every decimal digit in Unicode and `\p{L}` every letter, so Devanagari,
// Bengali, Tamil, Urdu and whatever a keyboard produces next are covered without anybody
// enumerating them (`mokawlon-a0`'s ruling, batch 21).
//
// One pass, because the Arabic replacement emits a letter: two sequential `replace` calls
// would shape `ا` again on the second. And Arabic keeps its own character rather than
// becoming `a`, because the shape is read by people who need to tell an Arabic name from a
// Latin one.
//
// DECIDED, NOT MISSED: combining marks (`\p{Mn}` — Arabic diacritics) pass through. They
// carry nothing on their own, and widening to them would make every shape unreadable. So do
// `\p{No}` and `\p{Nl}` — circled digits, superscripts, Roman numerals — which are not
// decimal digits and in which no phone number survives being written; `\p{N}` would shape
// `½` and `Ⅻ` in ordinary prose for no gain (`mokawlon-a0`, measured, batch 21).
//
// WHAT A SHAPE STILL PUBLISHES, and the one caller this function is wrong for. The output
// carries SCRIPT, LENGTH and punctuation structure: `aaaaa@aaaaaaa.aaa` says the domain has
// seven characters and a three-letter suffix. For a name or a unit that is nothing — "an
// Arabic name of three letters and four" identifies nobody, and the distinction between a
// typed name and a mangled key is exactly what the reader of that output needs. But where
// the STRUCTURE IS THE IDENTIFIER — a national id, an IBAN, a Wathq licence number — length
// alone is already too much, and such a caller wants a constant, not a shape.
export const shape = (s) => String(s).replace(/[\p{Nd}\p{L}]/gu, (ch) => (
  /\p{Nd}/u.test(ch) ? '9' : (/[\u0621-\u064A]/.test(ch) ? 'ا' : 'a')));
