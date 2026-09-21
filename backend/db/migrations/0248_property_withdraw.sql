-- منصة مقاولون — an owner takes their advertisement down, and its photographs go with it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G10. The property twin of `listing_withdraw` (0241), and the grant that door exists to
-- replace goes with it (0242) — both in one migration, because on the listings side the
-- second was found a batch later by `mokawlon-a0` and there is no reason to rediscover it.
--
-- ## SOFT, and for the same reason
--
-- The row is marked, never removed. `properties_live` already filters `deleted_at`, so the
-- advertisement is off every public surface the moment this runs, and the record survives —
-- an advertisement somebody enquired about is the other half of somebody else's conversation.
--
-- ## AND THE HARD DELETE IS TAKEN AWAY IN THE SAME BREATH
--
-- Measured on the listings side before 0242, as the app role on its own row: `DELETE FROM
-- listings` returned DELETED 1, cascaded `listing_images` away, and left the `uploads` rows
-- ATTACHED with no sweep that would ever take them — the objects stay in the store for ever,
-- paid for and unreachable. `property_images` has the identical `ON DELETE CASCADE`, and
-- since 0246 it carries `upload_id` too, so the hole was reopened the moment that column
-- landed. A door that exists because a statement is harmful does not stop that statement;
-- the grant does.
--
-- ## THE ONE THING THAT IS NOT A COPY
--
-- `listing_withdraw` sets `is_active = false` alongside `deleted_at`, and so does this — but
-- here that matters twice over. `trg_properties_publish` refuses REACTIVATION on a lapsed
-- licence, and a withdrawn advertisement that stayed `is_active` would be a row that is both
-- off the board and switched on: the sweep in 0226 would keep finding it, and its owner would
-- be told their licence had lapsed on an advertisement they took down themselves.
--
-- NOT A VARIABLE CALLED `found`: it shadows PL/pgSQL's built-in `FOUND`, `SELECT … INTO`
-- leaves a shadowing variable NULL when no row matches, and `IF NOT FOUND` then evaluates
-- `NOT NULL` — which is NULL, which is not true. That is how a stranger withdrew another
-- seller's listing in batch 22. The value is kept and tested with `IS NULL`.

-- Up Migration

CREATE FUNCTION property_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a property id is required' USING ERRCODE = '22023';
  END IF;
  -- The advertisement first and locked: one lock order everywhere (0223).
  SELECT owner_id INTO mine FROM properties
   WHERE id = p_id AND owner_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose an advertisement is. `IS NULL` on the value, rather than on a boolean that may be
  -- NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- THE PHOTOGRAPHS GO FIRST, and the order is the point. The image rows stay (a soft delete
  -- keeps the record) but nothing shows them again, so their uploads are let go and the
  -- worker removes the objects an hour later — the same detach the profile picture, the
  -- portfolio and a listing use (0235/0237/0241). Without this, a withdrawn advertisement's
  -- photographs are stored for ever: they are referenced by a row nothing reads, so the
  -- sweep's guard holds them alive and no door ever releases them.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM property_images i
                 WHERE i.property_id = p_id AND i.upload_id IS NOT NULL)
     AND detached_at IS NULL;
  -- And the rows lose their claim on those uploads, or the guard would keep the objects
  -- alive against the detach that was just made.
  UPDATE property_images SET upload_id = NULL WHERE property_id = p_id;

  UPDATE properties SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;

REVOKE ALL ON FUNCTION property_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_withdraw(uuid) TO mokawlon_app;

-- The moderator's queue (G13/G14) does not remove an advertisement outright; it rejects one.
-- If it ever needs to, that is a SECURITY DEFINER door of its own with the photographs
-- handled the way this one handles them — not this grant coming back.
REVOKE DELETE ON properties FROM mokawlon_app;

-- `why` is capped at 200 characters by the table's own CHECK, so this says the part a reader
-- cannot recover from the schema and leaves the rest to the migration above.
UPDATE app_write_surface
   SET del = false,
       why = 'an owner edits their own advertisement; status, review and expiry are locked, '
             || 'and withdrawal is property_withdraw (0248) because a hard delete strands the '
             || 'photographs in the store for ever'
 WHERE table_name = 'properties';
