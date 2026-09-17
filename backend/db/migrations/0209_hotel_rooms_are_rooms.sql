-- منصة مقاولون — a hotel's rooms are rooms: the board's rooms filter and card count them.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The catalogue asks a hotel for its rooms under `roomsCount` (1 to 10,000), not
-- under `rooms`, and `rooms` has been `spec_count(specs -> 'rooms')` since 0204. So
-- no hotel ever met a rooms threshold and no hotel card showed a room count. That
-- was decided in batch 5b-i and put to the owner as AV; on 17 September 2026 the
-- owner answered "count hotel rooms too".
--
-- ## What it changes
--
-- `properties.rooms` reads `roomsCount` for a hotel and `rooms` for every other
-- type. Every surface that reads the column follows: the card (G1, the strip, the
-- similar rail), G1's rooms filter, and G5, which puts the published value back
-- under the hotel's own key, `roomsCount`. The publication rule is unchanged — a
-- count is published only inside the range the TYPE declares for the key it states
-- it under — so core's `publishedCount('rooms')` looks the range up under the same
-- key this expression reads (`ROOMS_KEY_BY_TYPE` in core/src/properties.ts).
--
-- A hotel's 200 rooms and a flat's 3 rooms now answer the same "3 rooms or more".
-- That is the owner's call and the reason AV was asked rather than decided.
--
-- ## Why the type is named here, and what holds it
--
-- A generated column cannot read `spec_fields`, so it cannot ask which key a type
-- declares. `hotel` is written out, and `backend/db/test/0209_hotel_rooms_are_rooms.test.mjs`
-- pins the catalogue to it: `roomsCount` is declared by exactly one property type,
-- `hotel`, which declares no `rooms`. A catalogue change that gives another type
-- `roomsCount` reds there instead of leaving that type's rooms uncounted.
--
-- ## How
--
-- `SET EXPRESSION` rewrites the stored values of every row under an ACCESS
-- EXCLUSIVE lock, the same size of job as 0204's ADD COLUMN; `properties_live`,
-- which selects the column, and the 0208 statistics both survive it (measured on a
-- replay: the view is not refused and `properties_rooms_greatest` remains). The
-- rewrite changes stored values without an UPDATE, so no trigger fires and
-- `updated_at` is untouched — nothing the owner did is recorded as an edit. The
-- statistics describe the old values until ANALYZE, so it is run here.

ALTER TABLE properties ALTER COLUMN rooms SET EXPRESSION AS
  (spec_count(CASE WHEN property_type = 'hotel' THEN specs -> 'roomsCount' ELSE specs -> 'rooms' END));

ANALYZE properties;
