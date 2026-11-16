-- 0471: everyone who saved a property or a listing is told when it leaves the board, and when it comes back (the owner, 16 Nov
-- 2026, first-hand, asked whether savers should be told: «tell everyone about evevrything»; this supersedes 13 Nov «an ad
-- leaves the board → tell NOBODY (savers, contacts)» and 14 Nov «no notice to a saver»).
--
-- On the board is the live views' own rule (0207: properties_live / listings_live), read from the row before and after:
-- approved, switched on, available or reserved, not deleted, shown by its owner, not past its run, and for a property a
-- licence current. Any write that crosses it — paused, closed or sold, deleted, hidden by a takedown, sent back to review by
-- an edit, approved again — tells the savers, once a quarter hour per advert and direction (a pause and an unpause in a
-- minute are not four notices). A run that ends by TIME changes no row and is not seen here (the owner's own run-end notice
-- is the sweep's). «محجوز» stays on the board and is 0468's. Never the owner or whoever acted; no actor named; the advert
-- is the target (a tap on one that is gone says so, as every gone target does). ETL tells nobody; a deleted account is
-- written nothing (0464).

CREATE FUNCTION trg_saved_advert_tells_savers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prop_ boolean := TG_TABLE_NAME = 'properties';
  was_ boolean; now_ boolean; title_ text; body_ text;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  was_ := OLD.status = 'approved' AND OLD.is_active AND OLD.deal_status::text IN ('available', 'reserved')
          AND OLD.deleted_at IS NULL AND OLD.owner_visible AND (OLD.expires_at IS NULL OR OLD.expires_at > now());
  now_ := NEW.status = 'approved' AND NEW.is_active AND NEW.deal_status::text IN ('available', 'reserved')
          AND NEW.deleted_at IS NULL AND NEW.owner_visible AND (NEW.expires_at IS NULL OR NEW.expires_at > now());
  IF prop_ THEN
    was_ := was_ AND (OLD.offer_group = 'wanted' OR (OLD.ad_license_expiry IS NOT NULL
                       AND OLD.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date));
    now_ := now_ AND (NEW.offer_group = 'wanted' OR (NEW.ad_license_expiry IS NOT NULL
                       AND NEW.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date));
  END IF;
  IF was_ IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  title_ := CASE WHEN now_ THEN 'عاد إعلان محفوظ متاحًا' ELSE 'إعلان محفوظ لم يعد متاحًا' END;
  body_ := CASE WHEN prop_ THEN 'العقار "' ELSE 'السلعة "' END || notice_cut(NEW.title, 40) || '" '
           || CASE WHEN prop_ AND now_ THEN 'الذي حفظته معروض من جديد.'
                   WHEN prop_ THEN 'الذي حفظته لم يعد معروضًا.'
                   WHEN now_ THEN 'التي حفظتها معروضة من جديد.'
                   ELSE 'التي حفظتها لم تعد معروضة.' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT s.who, CASE WHEN prop_ THEN 'propertyUpdate' ELSE 'listingUpdate' END::notification_type,
         title_, body_, CASE WHEN prop_ THEN 'property' ELSE 'listing' END::notification_target, NEW.id, true
    FROM (SELECT account_id AS who FROM saved_properties WHERE prop_ AND property_id = NEW.id
          UNION
          SELECT account_id FROM saved_listings WHERE NOT prop_ AND listing_id = NEW.id) s
   WHERE s.who IS DISTINCT FROM NEW.owner_id
     AND s.who IS DISTINCT FROM app_account_id()
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.who AND n.target_id = NEW.id AND n.title = title_
                        AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_saved_advert_tells_savers() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER properties_saved_tells AFTER UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_saved_advert_tells_savers();
CREATE TRIGGER listings_saved_tells AFTER UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_saved_advert_tells_savers();
