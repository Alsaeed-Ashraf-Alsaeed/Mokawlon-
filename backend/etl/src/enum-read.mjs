// منصة مقاولون — a Firestore enum value, read the way Firebase read it.
//
// Every enum column is cast in its INSERT, and a value the type does not list fails the cast with
// 22P02. The load is one transaction, so ONE such document rolled back every collection. Firestore
// holds whatever was written: an older build's value, a hand edit, a padded string. The apps read
// these fields through parsers that trim the text and fall back for anything they do not name
// (`_statusFrom` → pending, and its siblings), so a value nobody noticed was shown as the fallback for
// years. The loader takes the same fallback, so the row loads as it showed, and the caller flags it.
//
// EXCEPT A VALUE THAT PUBLISHES SOMETHING, WHICH MUST BE EXACT. Every board Firebase had matched an
// approval with `==` (the app's `.where('status', isEqualTo: …)`, the site's `.where("status", "==",
// "approved")`), and its triggers did the same (`after.status === 'approved'` hires). So a padded
// ` approved ` was on no board and hired nobody. Trimmed here, it would publish on Postgres's boards,
// or open an engagement. It loads as the fallback instead, flagged, for a moderator to decide again.
// A rejection or a pending value publishes nothing either way, so it is trimmed as the apps trimmed it.
// (rev, PL; properties first, then every loader that casts a status, LB.)

/**
 * `spec.values`: the labels the column takes. `spec.fallback`: what an absent, unknown or held-back
 * value loads as. `spec.exact`: the labels that publish something and so must arrive unpadded.
 * Answers the label, and whether the value was one to flag: present, and not loaded as written.
 */
export function readEnum({ values, fallback, exact = [] }, value) {
  // ONLY A STRING IS AN ENUM'S VALUE (rev, LB-1b). `String(value)` read the one-element list
  // `['approved']` as the approval itself, which Firebase never counted: `after.status === 'approved'`
  // in its triggers, `== 'approved'` on its boards. Anything present that is not a string loads as the
  // fallback, flagged, as the app's `asString` read a list: as nothing.
  if (value !== undefined && value !== null && typeof value !== 'string') return { value: fallback, unknown: true };
  const text = value ?? '';
  const raw = text.trim();
  if (values.includes(raw) && !(exact.includes(raw) && raw !== text)) return { value: raw, unknown: false };
  return { value: fallback, unknown: raw !== '' };
}

/** The moderation status every moderated board shares (`moderation_status`), approval exact. */
export const MODERATION_STATUS = { values: ['pending', 'approved', 'rejected'], fallback: 'pending', exact: ['approved'] };
