-- منصة مقاولون — the two licence-retirement columns say who writes them, and what a date in them means.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch PL3 (rev, PL2's weak point 3).
--
-- `licence_retired_at` and `licence_retired_expiry` had one writer, the hourly sweep (0226), which
-- switches a shown advertisement off when its licence lapses and records the expiry that lapsed.
-- 0080's note on the columns says so. Since 0322 the migration's loader writes them too, for an
-- advertisement it moves over switched off because its licence is INCOMPLETE. Its
-- `licence_retired_expiry` is then whatever expiry the advert held: NULL, or a date still to come
-- when the missing term was the number or a broker's FAL number. Read without this, a future date
-- there looks like an expiry the sweep retired early.
--
-- And a note on 0322's owner path, kept here because 0322 is applied and its file stays as it was
-- pushed (rev, PL3): completing the licence is an edit, and an edit sends the advertisement back to
-- pending, so once switched on it reaches the board when a moderator approves it, not before. G9 now
-- answers with the term that is missing, as a create does, where it answered `licence_expired` for
-- every refusal under `properties_licence_current`.
--
-- Comments only. No row changes, and nothing reads a comment.

COMMENT ON COLUMN properties.licence_retired_at IS
  'When the advertisement was switched off for its licence; NULL if it never was. Written by the '
  'hourly sweep (0226) when a shown advertisement''s licence lapsed, and by the migration''s loader '
  '(0322) for one it moved over switched off because its licence was incomplete (flagged '
  'licence_incomplete in the load''s report). Completing or renewing the licence is an edit, which '
  'goes back for review.';
COMMENT ON COLUMN properties.licence_retired_expiry IS
  'The licence expiry the advertisement held when it was switched off. From the sweep (0226), the '
  'date that lapsed. From the loader (0322), whatever the advertisement held, which is NULL or a '
  'date still to come when the missing term was the number or a broker''s FAL number, and is then '
  'not why it is off: property_licence_complete() is.';
