-- 0468: an advert marked «محجوز», or no longer «محجوز», tells the people it concerns (the owner, 16 Nov 2026, first-hand:
-- «tell eveyone about everything yes», then «tell everyone about evevrything», which also put SAVERS in where 13 and 14 Nov
-- had kept them out; .git/mokawlon-2a/e2e-notify/server-actions.md 3a-3). Reserved stays on the board, so neither the
-- void trigger nor the chat closure fires, and those who had written about it, or saved it, saw «محجوز» and were told
-- nothing.
--
-- Who: everyone who contacted the owner about it (advert_contacts) and everyone who saved it (saved_properties /
-- saved_listings), once each, never the owner. The owner is the actor, so a reader who blocked them is not shown it (0337);
-- a deleted account is written nothing (0464). What: the advert, which opens its page. The loader's history tells nobody.
-- A trigger on the column, as the door (G9: core setPropertyFlags / setListingFlags) writes it with a plain UPDATE.
-- Reserved, then closed (sold) is not «متاح من جديد»: the close tells the contacts already (0447/0450), so only reserved on,
-- and reserved back to available, are told here.

CREATE FUNCTION trg_advert_reserved_tells() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  kind_ text := CASE TG_TABLE_NAME WHEN 'properties' THEN 'property' ELSE 'listing' END;
  noun_ text := CASE TG_TABLE_NAME WHEN 'properties' THEN 'العقار' ELSE 'السلعة' END;
  on_ boolean := NEW.deal_status::text = 'reserved';
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT who,
         CASE kind_ WHEN 'property' THEN 'propertyUpdate' ELSE 'listingUpdate' END::notification_type,
         CASE WHEN on_ THEN 'أصبح الإعلان محجوزًا' ELSE 'لم يعد الإعلان محجوزًا' END,
         noun_ || ' "' || notice_cut(NEW.title, 40) || '" '
           || CASE WHEN on_ THEN 'محجوز الآن.' ELSE 'متاح من جديد.' END,
         kind_::notification_target, NEW.id, NEW.owner_id, false
    FROM (SELECT c.other_id AS who FROM advert_contacts c WHERE c.kind = kind_ AND c.advert_id = NEW.id
          UNION
          SELECT s.account_id FROM saved_properties s WHERE kind_ = 'property' AND s.property_id = NEW.id
          UNION
          SELECT s.account_id FROM saved_listings s WHERE kind_ = 'listing' AND s.listing_id = NEW.id) t
   WHERE who IS DISTINCT FROM NEW.owner_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_advert_reserved_tells() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER properties_reserved_tells AFTER UPDATE OF deal_status ON properties
  FOR EACH ROW WHEN ((NEW.deal_status = 'reserved' AND OLD.deal_status <> 'reserved')
                 OR (OLD.deal_status = 'reserved' AND NEW.deal_status = 'available'))
  EXECUTE FUNCTION trg_advert_reserved_tells();
CREATE TRIGGER listings_reserved_tells AFTER UPDATE OF deal_status ON listings
  FOR EACH ROW WHEN ((NEW.deal_status = 'reserved' AND OLD.deal_status <> 'reserved')
                 OR (OLD.deal_status = 'reserved' AND NEW.deal_status = 'available'))
  EXECUTE FUNCTION trg_advert_reserved_tells();
