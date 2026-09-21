-- منصة مقاولون — the licence rule applied to the other path that puts an advert on the board.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G7/G9. `trg_properties_publish` has refused REACTIVATION on a lapsed licence since 0080 —
-- «the advertisement licence has lapsed; renew it before reactivating», the rule that replaced
-- Firebase's `onPropertyReactivated` and made «فور» zero seconds. It has never refused the
-- CREATE. Measured, as the app role, on today's schema, before this migration:
--
--     INSERT INTO properties (…, ad_license_number, ad_license_expiry)
--     VALUES (…, '7000012345', '2020-01-01')
--     →  CREATED, licence lapsed 2020-01-01, is_active = true
--
-- An advertisement whose licence expired six years ago goes straight onto the moderator's
-- queue, and a moderator approving it publishes it. `property_licence_sweep` (0226) takes it
-- off again on its next run and notifies the owner — so the end state is right, but by way of
-- publishing something that was never publishable and telling its owner it was retired.
--
-- Nothing could reach it before this batch, because nothing outside the ETL wrote `properties`.
-- From here a route does, which is what makes it worth closing now rather than noting.
--
-- ONE RULE, TWO PATHS, and the second path was simply not written. The predicate is copied
-- from the reactivation arm CHARACTER FOR CHARACTER — same `<=` (a licence expiring today is
-- spent), same `(now() AT TIME ZONE 'Asia/Riyadh')::date` (the board's day is Riyadh's, not
-- UTC's, and on the wrong side of midnight those are different dates), same `wanted` exemption
-- (somebody looking FOR a property advertises no licence), same `is_active` condition (an
-- advertisement created switched off is not on the board, and the day it is switched on the
-- reactivation arm asks this same question).
--
-- The ETL keeps its exemption at the top of the function: the legacy collection carries
-- whatever the old app stored, and a backfill that stops on the first expired licence is a
-- migration that cannot run.
--
-- The rest of the body is 0080's and 0204's, unchanged and restated because `CREATE OR REPLACE`
-- takes the whole function. The grants are restated with it (batch 5e).

-- Up Migration

CREATE OR REPLACE FUNCTION trg_properties_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'an advertisement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
    -- 0247. The same question the reactivation arm below asks, on the path that CREATES an
    -- advertisement rather than the one that switches it back on.
    IF NEW.is_active AND NEW.offer_group <> 'wanted'
       AND (NEW.ad_license_expiry IS NULL
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence has lapsed; renew it before advertising'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Switching a lapsed advertisement back on.
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NEW.ad_license_expiry IS NULL
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence has lapsed; renew it before reactivating'
        USING ERRCODE = '23514';
    END IF;
    -- Any edit to the CONTENT goes back for review. Three groups do not
    -- count as content and each is here for its own reason: the owner's own
    -- switches (pausing, marking it reserved), the counters and derived
    -- columns, and — the one that is easy to miss — the moderation fields
    -- themselves. Leaving those in the comparison means the act of approving an
    -- advertisement reads as an edit and resets it to pending, so nothing can
    -- ever be approved at all.
    --
    -- The GENERATED columns are on the list because a BEFORE trigger sees them
    -- as NULL in NEW (measured, 0204): left in, they differ from OLD on every
    -- update. An owner's edit to the counts is still seen, through `specs`.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors') THEN
      NEW.status := 'pending';
      NEW.review_note := '';
      NEW.reviewed_at := NULL;
      NEW.reviewed_by := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Restated: a function can come back from a replace without its grants (batch 5e). These are
-- the three it had, read from `proacl` before the replace.
GRANT EXECUTE ON FUNCTION trg_properties_publish() TO mokawlon_app, mokawlon_worker;
