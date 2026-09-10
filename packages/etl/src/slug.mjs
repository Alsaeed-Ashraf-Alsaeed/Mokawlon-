// منصة مقاولون — the public URL, and the reason phones stop being one.
//
// `firestore.rules:577` and the sitemap are the whole argument: `/contractor/
// +966…` published 2,513 phone numbers as crawlable URLs. A slug is Arabic
// words plus six characters derived from the row's own uuid, so it is unique
// without a lookup and says nothing about the person.
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';   // no 0/1/i/l/o — misread aloud

/** Six characters from the last 30 bits of a uuid. Deterministic per row. */
export function suffix(uuid) {
  const hex = uuid.replace(/-/g, '').slice(-8);
  let n = parseInt(hex, 16) >>> 0;
  let out = '';
  for (let i = 0; i < 6; i++) { out = ALPHABET[n % 31] + out; n = Math.floor(n / 31); }
  return out;
}

/**
 * Arabic words, kept as Arabic. The URL carries the shop's name in the
 * language the shop is named in; percent-encoding is the browser's problem and
 * it renders correctly in the address bar of everything current.
 *
 * Latin letters and digits survive so a trade name like "Ceramic 3D" still
 * reads. Everything else becomes a separator, and separators collapse.
 */
export function slugify(text, uuid) {
  const words = String(text ?? '')
    .replace(/[ً-ْـ]/g, '')            // harakat and tatweel
    .replace(/[^ء-يA-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-').filter(Boolean).slice(0, 5).join('-');
  const stem = words.slice(0, 60) || 'مستخدم';
  return `${stem}-${suffix(uuid)}`;
}
