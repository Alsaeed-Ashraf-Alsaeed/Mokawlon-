-- منصة مقاولون — a seller takes their listing off the marketplace.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- H7. Batch 20 let a seller publish and gave them no way to take it down: the only route off
-- the board was a moderator rejecting it.
--
-- ## Why this is a door and not a DELETE
--
-- `app_write_surface` says the app may DELETE a listing, and the `listings_own` policy admits
-- it, so a hard delete was available and is wrong for three reasons that are all invisible at
-- the statement:
--
--   1. `deleted_at` EXISTS ON THIS TABLE and `listings_live` already filters on it, which is
--      the schema saying withdrawal is soft. The column is app-LOCKED (0090), so the
--      application cannot write it in a grant — which leaves exactly this kind of door.
--   2. THE PHOTOGRAPHS. `listing_images` cascades from `listings`, so a hard delete takes the
--      image rows with it — and with them the only record of which uploads they came from.
--      The sweep's guard (0235/0240) then finds nothing referencing those uploads and nothing
--      detaching them either: the objects stay in the store for ever, paid for and unreachable.
--      Deleting the rows is precisely how you lose the ability to clean up after them.
--   3. The row is a record. A marketplace listing that existed, was approved and was bought
--      from is the other half of somebody's purchase; decision L's reasoning about accounts
--      applies here for the same reason — the person withdrawing is not the only party.
--
-- WITHDRAWAL IS FINAL, and that is a decision rather than an omission: the photographs are
-- let go the moment it happens, so the worker removes their objects an hour later and there
-- is nothing to restore a listing to. A seller who wants it back posts it again. If an undo
-- is ever wanted, it has to come BEFORE the detaching, not after.
--
-- The address is NOT retired. `slug_retire` (0170) maps an old address to THE SAME row, for a
-- rename — a withdrawn listing has nowhere to redirect to, and pointing an address at a row
-- no view will return is the "one address means two things" state 0170's own header argues
-- against. A withdrawn listing's URL stops resolving, which is what it should do.

-- Up Migration

CREATE FUNCTION listing_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a listing id is required' USING ERRCODE = '22023';
  END IF;
  -- The listing first and locked: one lock order everywhere (0223).
  --
  -- NOT A VARIABLE CALLED `found`. The first version declared one, which SHADOWS PL/pgSQL's
  -- built-in `FOUND` — and `SELECT … INTO` leaves a shadowing variable NULL when no row
  -- matches, so `IF NOT FOUND` evaluated `NOT NULL`, which is NULL, which is not true. The
  -- guard never fired and a stranger withdrew another seller's listing. Measured: caller and
  -- owner different, `owner_id = app_account_id()` matching zero rows, and the function still
  -- answering `withdrawn`. Same family as 0170's `held <> NULL`, which stopped refusing for
  -- the same reason — a three-valued comparison where a boolean was meant.
  SELECT owner_id INTO mine FROM listings
   WHERE id = p_id AND owner_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose a listing is. `IS NULL` on the value, rather than on a boolean that may be NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- THE PHOTOGRAPHS GO FIRST, and the order is the point. The image rows stay (a soft delete
  -- keeps the record) but nothing shows them again, so their uploads are let go and the
  -- worker removes the objects an hour later — the same detach the profile picture and the
  -- portfolio use (0235/0237). Without this, a withdrawn listing's photographs are stored
  -- for ever: they are referenced by a row nothing reads, so the sweep's guard holds them
  -- alive and no door ever releases them.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM listing_images i
                 WHERE i.listing_id = p_id AND i.upload_id IS NOT NULL)
     AND detached_at IS NULL;
  -- And the rows lose their claim on those uploads, or the guard would keep the objects
  -- alive against the detach that was just made.
  UPDATE listing_images SET upload_id = NULL WHERE listing_id = p_id;

  UPDATE listings SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;

REVOKE ALL ON FUNCTION listing_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_withdraw(uuid) TO mokawlon_app;
