-- منصة مقاولون — an advertisement whose licence is incomplete moves over switched off, for its owner to complete.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `properties_check1` refused every advertisement that is not a `wanted` and lacks a licence number,
-- a licence expiry, or — for a broker or an agent — a FAL licence number, whatever its state. Some
-- Firebase adverts lack one. Their owners can renew most of them there today, and a few were on the
-- public board with no number at all. PL (e94bae4a) parked them in the migration's quarantine,
-- where their owners would never see them again.
--
-- The owner decided (8 October 2026): they move over SWITCHED OFF, on no board, and each owner
-- completes the licence to publish theirs again. That makes the rule one about what may be SHOWN.
-- So the check now holds for an active advertisement only, and switching one on is where the licence
-- is asked for.
--
-- ## What
--
-- 1. `property_licence_complete(number, expiry, role, FAL)`: the licence half of the old check, as
--    its one definition, read by the check and by the trigger alike. It is IMMUTABLE, reading only
--    its arguments. The terms and their NULL logic are the old check's, unchanged.
-- 2. `properties_check1`, keeping its name: a `wanted`, a switched-off advertisement, or a complete
--    licence. The loader matches the refusal by this name.
-- 3. `trg_properties_publish` refuses to switch an advertisement ON, at creation or later, unless
--    its licence is complete AND current. It does so under the name callers already match,
--    `properties_licence_current` (0250). Before, the arm asked about the expiry alone. With the
--    check relaxed, switching on an advert with no number would have reached the CHECK instead,
--    and G9 (`setPropertyFlags`) maps only the named rule: the owner would have had a 500 where
--    they should read "complete your licence". The trigger runs BEFORE the check, so its name
--    arrives first.
--
-- The sweep (`retire_expired_properties`) still scans active rows only, where the check still
-- demands a licence date, so its `ad_license_expiry IS NULL` arm stays dead.
--
-- Every database today is built from empty, so the rebuilt check meets no rows.

CREATE FUNCTION property_licence_complete(p_number text, p_expiry date, p_role advertiser_role, p_fal text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT p_number <> '' AND p_expiry IS NOT NULL AND (p_role = 'owner' OR p_fal <> '')
$$;

ALTER TABLE properties DROP CONSTRAINT properties_check1;
ALTER TABLE properties ADD CONSTRAINT properties_check1
  CHECK (offer_group = 'wanted' OR NOT is_active
         OR property_licence_complete(ad_license_number, ad_license_expiry, advertiser_role, fal_license_number));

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
    -- 0322: and a COMPLETE one — the number, and FAL for a broker or an agent — now that the
    -- check refuses only what is shown.
    IF NEW.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before advertising'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
    END IF;
  ELSE
    -- Switching back on an advertisement whose licence has lapsed — or, since 0322, was never
    -- complete: one the loader moved over switched off, for its owner to complete.
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before reactivating'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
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

-- Restated, as 0250 did: a function can come back from a replace without its grants.
GRANT EXECUTE ON FUNCTION trg_properties_publish() TO mokawlon_app, mokawlon_worker;
