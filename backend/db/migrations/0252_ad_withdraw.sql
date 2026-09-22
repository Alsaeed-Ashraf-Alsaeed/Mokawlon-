-- منصة مقاولون — a publisher takes their announcement down, and its pictures go with it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- I6, and the third sibling of a door written twice (0241 listings, 0248 properties). The
-- grant the door exists to replace goes with it in the same migration, as in 0248 — on the
-- listings side the missing REVOKE was found a batch later and there is no reason to
-- rediscover it a third time.
--
-- SOFT: the row is marked, never removed. `sponsored_ads_live` already filters `deleted_at`,
-- so the announcement is off the strip the moment this runs, and the record survives.
--
-- AND THE HARD DELETE GOES. `sponsored_ad_images` is `ON DELETE CASCADE`, and since 0251 it
-- carries `upload_id`, so a hard delete takes the only record of which uploads the pictures
-- came from and the objects stay in the store for ever. That hole was reopened the moment
-- 0251 landed, exactly as it was for `property_images` in 0246.
--
-- ## WHAT THIS DOOR DOES NOT DO, and it is the difference from both siblings
--
-- There is no `deal_status` on this table. A listing is sold and a property is closed; a
-- sponsored announcement is just switched off. So the withdrawal sets `deleted_at` and
-- `is_active` and nothing else, and `is_active = false` matters for the same reason it does
-- on `properties`: `retire_expired_ads` sweeps live rows, and one left switched on would keep
-- being found after its publisher took it down.
--
-- NOT A VARIABLE CALLED `found`: it shadows PL/pgSQL's built-in `FOUND`, and `SELECT … INTO`
-- leaves a shadowing variable NULL when no row matches, so `IF NOT FOUND` evaluates `NOT NULL`
-- — which is NULL, which is not true. That is how a stranger withdrew another seller's listing
-- in batch 22. The value is kept and tested with `IS NULL`.

-- Up Migration

CREATE FUNCTION ad_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an ad id is required' USING ERRCODE = '22023';
  END IF;
  -- The announcement first and locked: one lock order everywhere (0223).
  SELECT publisher_id INTO mine FROM sponsored_ads
   WHERE id = p_id AND publisher_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose an announcement is. `IS NULL` on the value, rather than on a boolean that may be
  -- NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- THE PICTURES GO FIRST, and the order is the point. The image rows stay (a soft delete
  -- keeps the record) but nothing shows them again, so their uploads are let go and the
  -- worker removes the objects an hour later — the same detach the profile picture, the
  -- portfolio, a listing and a property advertisement use (0235/0237/0241/0248). Without
  -- this, a withdrawn announcement's pictures are stored for ever: they are referenced by a
  -- row nothing reads, so the sweep's guard holds them alive and no door releases them.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM sponsored_ad_images i
                 WHERE i.ad_id = p_id AND i.upload_id IS NOT NULL)
     AND detached_at IS NULL;
  -- And the rows lose their claim on those uploads, or the guard would keep the objects alive
  -- against the detach that was just made.
  UPDATE sponsored_ad_images SET upload_id = NULL WHERE ad_id = p_id;

  UPDATE sponsored_ads SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;

REVOKE ALL ON FUNCTION ad_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_withdraw(uuid) TO mokawlon_app;

-- The moderator's queue (I10/I11) rejects an announcement; it does not remove one. If it ever
-- needs to, that is a SECURITY DEFINER door of its own with the pictures handled the way this
-- one handles them — not this grant coming back.
REVOKE DELETE ON sponsored_ads FROM mokawlon_app;

-- `why` is capped at 200 characters by the table's own CHECK.
UPDATE app_write_surface
   SET del = false,
       why = 'a publisher edits their own announcement; status and priority are locked, and '
             || 'withdrawal is ad_withdraw (0252) because a hard delete strands the pictures '
             || 'in the store for ever'
 WHERE table_name = 'sponsored_ads';
