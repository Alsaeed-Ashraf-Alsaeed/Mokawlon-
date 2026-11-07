-- منصة مقاولون — NOTIFY-ALL, batch E: an advert saved to someone's favourites tells its owner, once per saver, ever.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 6 Nov, first-hand: every action tells "everyone it affects". A save of a marketplace listing or a
-- property reached its owner in silence. Now the first save by each account of each advert tells the owner
-- «أُضيف عرضك إلى المفضلة», «حفظ أحد المستخدمين "{title}" في المفضلة.» — the listing's as goodInterest (the type
-- the old app gave interest in a good), the property's as propertyUpdate (the property's own) — targeting the advert,
-- so the tap opens it (public, or the owner's list while it is not shown).
--
-- ONCE PER SAVER PER ADVERT, EVER (phone's N4): saving, unsaving and saving again is one notice, and so is a save
-- after the owner deleted the first notice — the inbox cannot be the memory, since its rows can be deleted. So the
-- pair is recorded in `save_notices` the first time, and a pair already there tells nobody.
--
-- The saver is the actor (by_system false): a block between the two silences the push, as for every other notice an
-- account causes, and core's inbox withholds `actor_id`, so the owner is not told who. One's own advert tells nobody.
-- The ETL's load tells nobody and records nothing: those saves happened in the old app.

-- Up Migration

CREATE TABLE save_notices (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind saved_kind NOT NULL,
  target_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, kind, target_id)
);
COMMENT ON TABLE save_notices IS
  'NOTIFY-ALL E (0378): each saver and advert whose owner has been told of the save, so a pair is told once, ever. Written by the save triggers only.';
ALTER TABLE save_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON save_notices FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION trg_saved_advert_tells_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_kind saved_kind; v_target uuid; v_owner uuid; v_title text; v_type notification_type;
        v_points notification_target; fresh int;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'saved_listings' THEN
    v_kind := 'listing'; v_target := NEW.listing_id; v_type := 'goodInterest'; v_points := 'listing';
    SELECT l.owner_id, l.title INTO v_owner, v_title FROM listings l WHERE l.id = v_target;
  ELSE
    v_kind := 'property'; v_target := NEW.property_id; v_type := 'propertyUpdate'; v_points := 'property';
    SELECT p.owner_id, p.title INTO v_owner, v_title FROM properties p WHERE p.id = v_target;
  END IF;
  IF v_owner IS NULL OR v_owner = NEW.account_id THEN RETURN NULL; END IF;
  INSERT INTO save_notices (account_id, kind, target_id) VALUES (NEW.account_id, v_kind, v_target)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS fresh = ROW_COUNT;
  IF fresh = 0 THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT a.id, v_type, 'أُضيف عرضك إلى المفضلة',
         'حفظ أحد المستخدمين "' || CASE WHEN length(v_title) > 40 THEN left(v_title, 40) || '...' ELSE coalesce(v_title, '') END || '" في المفضلة.',
         v_points, v_target, NEW.account_id, false
    FROM accounts a WHERE a.id = v_owner AND a.deleted_at IS NULL;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_saved_advert_tells_owner() IS
  'NOTIFY-ALL E (0378): the first save of an advert by an account tells its owner, once, ever (save_notices).';
REVOKE ALL ON FUNCTION trg_saved_advert_tells_owner() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER saved_listings_tell_owner AFTER INSERT ON saved_listings
  FOR EACH ROW EXECUTE FUNCTION trg_saved_advert_tells_owner();
CREATE TRIGGER saved_properties_tell_owner AFTER INSERT ON saved_properties
  FOR EACH ROW EXECUTE FUNCTION trg_saved_advert_tells_owner();
