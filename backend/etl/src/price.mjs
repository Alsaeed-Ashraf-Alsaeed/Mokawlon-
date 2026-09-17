// منصة مقاولون — a Firestore price, as the Postgres column means it.
//
// Firestore stores "no price stated" as 0: `listing.ts` says «Zero means «السعر عند
// الطلب»», and the property model reads a zero price as «على السوم». Postgres says it
// with NULL — `properties.price` and `listings.price` are nullable precisely so that
// absence is not a number (0080's note on `price`, 0090's `parse_loose_price`: "A zero
// price is UNPRICED, not free"). Both loaders wrote `data.price ?? null`, which keeps
// the zero: an unpriced advert then sorted FIRST under «الأقل سعرًا» and matched every
// price range with a floor of 0 — on the board the column was made nullable to fix.
//
// So a price is stated only when it is a positive finite number. Anything else — 0, a
// negative, a string (a `goods` price in words goes to `price_text`), NaN, absent — is
// null.
//
// `migrations/0080_properties.sql` quotes the old line — "`load/properties.mjs` writes
// `price: data.price ?? null`" — as the loader agreeing with a nullable column. It agreed
// about an ABSENT price and not about a zero one. The migration is applied, so its comment
// stays as history and is corrected here.
export const statedPrice = (v) =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
