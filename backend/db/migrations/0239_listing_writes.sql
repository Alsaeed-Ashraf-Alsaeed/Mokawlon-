-- منصة مقاولون — a seller publishes a listing, from pictures they uploaded.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- H4 (plan §5). `listings` has existed since 0090 and only the ETL has ever written it. This
-- is the first row a person can make, and three things the schema left open become reachable
-- the moment one can.
--
-- ## 1. A CATEGORY AND AN OFFER THAT DISAGREE
--
-- `listing_type_offers` says which offers each of the 146 types may be listed under — 790
-- rows of it — and NOTHING REFERENCED IT. `(category_key, offer_type)` had no constraint at
-- all, so cement could be offered `dailyRent` and an excavator `clearance`. The board's
-- filters are built on exactly that pair, so the rows would be real and filed under
-- something nobody searches.
--
-- Not a foreign key, and the reason is the legacy rows. Every `goods` row the ETL makes is
-- `sale` on a holding category that allows `sale`, so those are fine — but the `listings`
-- collection carries its own `offerType` from the old app, which had no such rule and which
-- I cannot check from here (the export is not in this repository and production is not to be
-- queried). A foreign key is validated against every existing row when it is added, so on
-- the real load it would either pass or refuse the migration outright, and I would not know
-- which until that day. A trigger that exempts `migrated` is the shape this table already
-- uses for exactly this problem — `CHECK (migrated OR length(title) >= 5)` — and it holds
-- every NEW row to the rule without making the migration a gamble on data nobody here can
-- see. When the load has run and the pairs are known, the exemption can be narrowed and the
-- constraint made a foreign key.
--
-- ## 2. THE PHOTOS WERE ANYBODY'S TO ATTACH
--
-- `listing_images_via_parent` (0190) admits a write whenever the parent listing is VISIBLE to
-- the caller — and `listings_board` makes every approved listing visible to everyone. So a
-- signed-in caller could have added a photograph to a stranger's approved listing. Nothing
-- could reach it before this batch, because nothing wrote images outside the ETL; from here
-- a route does. The policy is replaced: reading stays as it was, writing asks that the
-- listing be the caller's.
--
-- ## 3. AND THE PICTURES ARE UPLOADS, like the profile photo and the portfolio (0235/0237)
--
-- `listing_images.url` was free text. It comes from a completed `public_image` of the
-- caller's now, `upload_id` records which, and — the rule `backend/db/README.md` states —
-- THE SWEEP'S GUARD GAINS ITS THIRD MEMBER. Without that, deleting a listing would leave its
-- photographs served for ever, and using one picture in two places would delete it from the
-- other.

-- Up Migration

-- ---------------------------------------------------------------------------------------
-- 1. The offer has to be one the category is listed under
-- ---------------------------------------------------------------------------------------
CREATE FUNCTION trg_listing_offer_fits_type() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- The ETL loads what the old app wrote, and the old app had no such rule.
  IF app_is_etl() OR NEW.migrated THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM listing_type_offers o
                  WHERE o.type_key = NEW.category_key AND o.offer_key = NEW.offer_type) THEN
    RAISE EXCEPTION '% is not offered as %', NEW.category_key, NEW.offer_type
      USING ERRCODE = '23514', CONSTRAINT = 'listing_offer_fits_type';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER listing_offer_fits_type
  BEFORE INSERT OR UPDATE OF category_key, offer_type ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_listing_offer_fits_type();

-- ---------------------------------------------------------------------------------------
-- 2. A photograph goes on your own listing
-- ---------------------------------------------------------------------------------------
-- Reading is unchanged: anybody who may see the listing may see its pictures, which is what
-- the board and the detail page need. Writing now asks whose listing it is.
DROP POLICY listing_images_via_parent ON listing_images;
CREATE POLICY listing_images_read ON listing_images FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (EXISTS (SELECT 1 FROM listings p WHERE p.id = listing_id));
CREATE POLICY listing_images_own ON listing_images FOR ALL TO mokawlon_app
  USING (EXISTS (SELECT 1 FROM listings p WHERE p.id = listing_id AND p.owner_id = app_account_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM listings p WHERE p.id = listing_id AND p.owner_id = app_account_id()));

-- ---------------------------------------------------------------------------------------
-- 3. The pictures are uploads, and the sweep knows it
-- ---------------------------------------------------------------------------------------
ALTER TABLE listing_images ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically, and the sweep deletes by
-- the hundred; without this each delete scans the table.
CREATE INDEX listing_images_upload ON listing_images (upload_id);

-- THE GUARD IS A LIST (0238, and `backend/db/README.md`). Third member.
CREATE OR REPLACE FUNCTION uploads_detached(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Deliberately shadowless, as in 0233/0235: the grant already refuses everyone but the
  -- worker, and this refuses a login nobody has invented yet. Do not delete it as dead code.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- The photographs on one listing, set in one call: the caller's own pictures, checked the
-- way 0235 and 0237 check them, in the order they were sent.
--
-- REPLACES rather than appends, because that is what an edit screen sends — the list as it
-- now stands. Pictures that fall out are DETACHED, so the worker removes their objects an
-- hour later; pictures that stay keep their rows and their ordinals close up.
CREATE FUNCTION listing_photos_set(p_listing_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_listing_id IS NULL OR p_upload_ids IS NULL THEN
    RAISE EXCEPTION 'a listing id and a list of uploads are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := cardinality(p_upload_ids);
  -- Ten is the table's own rule: `ordinal BETWEEN 1 AND 10` (0090).
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The listing first and locked: one lock order everywhere (0223), and two devices saving
  -- the same listing queue instead of interleaving their pictures.
  PERFORM 1 FROM listings WHERE id = p_listing_id AND owner_id = me FOR UPDATE;
  -- Not the caller's, or no such listing: one answer, so this cannot be asked whose a
  -- listing is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- Every picture checked BEFORE anything is written, as in 0237: a save that takes nine of
  -- ten photographs shows a listing nobody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- The ones that are going: let their objects go, unless the same picture is being kept.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM listing_images i
                 WHERE i.listing_id = p_listing_id AND i.upload_id IS NOT NULL
                   AND NOT (i.upload_id = ANY (p_upload_ids)))
     AND detached_at IS NULL;
  DELETE FROM listing_images WHERE listing_id = p_listing_id;
  INSERT INTO listing_images (listing_id, ordinal, url, upload_id)
  SELECT p_listing_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION listing_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_set(uuid, uuid[]) TO mokawlon_app;
-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
