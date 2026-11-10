-- منصة مقاولون — NOTIFY-ALL, batch A: a contractor, a project or a gallery photo saved to someone's favourites tells its
-- owner, once per saver, ever.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov, first-hand: every action tells "everyone it affects". 0378 did it for a saved marketplace listing and
-- a saved property; three saves were left in silence, and this is them:
--   - a contractor saved to someone's favourites (`saved_contractors`) tells THE CONTRACTOR: «أُضيف ملفك إلى المفضلة»,
--     type `contactRequest` (the leads channel the contractor already mutes or hears), opening their own profile;
--   - a project saved by a contractor (`saved_requests`) tells THE PROJECT'S POSTER: «أُضيف مشروعك إلى المفضلة», type
--     `requestUpdate` (the poster's "my work" channel), opening the project;
--   - a gallery photo put into someone's idea book (`ideabook_items`) tells THE CONTRACTOR WHOSE WORK IT IS: «حُفظت صورة
--     من أعمالك», type `contactRequest`, opening their own profile.
-- NO NEW NOTIFICATION TYPE and so no client change: the three types exist, the apps and the site already render and open
-- them, and the mute switches already cover their channels.
--
-- ONCE PER SAVER PER THING, EVER, exactly as 0378 (phone's N4): saving, unsaving and saving again is one notice, and so is a
-- save after the owner deleted the first notice, since the inbox cannot be the memory, its rows can be deleted. A contractor
-- and a project are recorded in 0378's `save_notices` (its `saved_kind` already names 'contractor' and 'request'). A photo
-- is NOT: a photo's id is not an account's or a project's, and a second kind of thing in a column read as "who" is the
-- ambiguity `saved_kind` was made to avoid, while a new enum value cannot be used in the transaction that adds it. So the
-- photo has a table of its own, `idea_save_notices`, the same shape.
--
-- THE POSTER IS NOT TOLD WHO. The saver is the actor (`by_system` false), so a block between the two silences the push, as
-- for every other notice an account causes; core's inbox withholds `actor_id`, so the owner learns that someone saved it,
-- never who (the rule of 27 October and 0318: a contractor saving a project must not reveal itself to the poster).
-- One's own thing tells nobody (a contractor cannot save themselves: a CHECK; a poster saving their own project, or a
-- contractor putting their own photo in their own book, is not told of it), a deleted owner is told nothing, and the ETL's
-- load tells nobody and records nothing: those saves happened in the old app.
--
-- AN IDEA BOOK'S ROWS ARE WRITTEN IN BULK: a book is put whole (core keeps the rows it has and inserts the NEW photos, 0336),
-- and an upgrading phone puts a migrated book of up to sixty photos. That is up to sixty contractors told once each, which
-- is the rule working, not a storm: nobody is told twice, and one contractor with ten photos in one book is told ONCE PER
-- PHOTO (ten notices), because a photo is the thing saved. It is the inbox's own cap, not this file's, that bounds a
-- contractor's pile.

-- Up Migration

CREATE TABLE idea_save_notices (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  -- A portfolio photo's id, with NO foreign key on purpose: the record may outlive the photo (a re-uploaded photo is a new
  -- id and a new notice), and a cascade here would need an index on a column no query reads, which the schema audit
  -- refuses to leave unindexed. `save_notices.target_id` is the same.
  portfolio_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, portfolio_id)
);
COMMENT ON TABLE idea_save_notices IS
  'NOTIFY-ALL A (0393): each saver and gallery photo whose contractor has been told of the save, so a pair is told once, ever. Written by the idea-book trigger only.';
ALTER TABLE idea_save_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON idea_save_notices FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- A saved contractor, and a saved project: the same shape as 0378's, and one function for both as 0378 has.
CREATE FUNCTION trg_saved_person_or_project_tells_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_kind saved_kind; v_target uuid; v_owner uuid; v_type notification_type; v_points notification_target;
        v_title text; v_body text; v_detail text; fresh int;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'saved_contractors' THEN
    v_kind := 'contractor'; v_target := NEW.contractor_id; v_owner := NEW.contractor_id;
    v_type := 'contactRequest'; v_points := 'worker';
    v_title := 'أُضيف ملفك إلى المفضلة'; v_body := 'حفظ أحد المستخدمين ملفك في المفضلة.';
  ELSE
    v_kind := 'request'; v_target := NEW.request_id;
    SELECT r.customer_id, r.details INTO v_owner, v_detail FROM requests r WHERE r.id = v_target;
    v_type := 'requestUpdate'; v_points := 'request';
    v_title := 'أُضيف مشروعك إلى المفضلة';
    v_body := 'حفظ أحد المقاولين مشروع "' || CASE WHEN length(v_detail) > 40 THEN left(v_detail, 40) || '…' ELSE coalesce(v_detail, '') END || '" في المفضلة.';
  END IF;
  IF v_owner IS NULL OR v_owner = NEW.account_id THEN RETURN NULL; END IF;
  INSERT INTO save_notices (account_id, kind, target_id) VALUES (NEW.account_id, v_kind, v_target)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS fresh = ROW_COUNT;
  IF fresh = 0 THEN RETURN NULL; END IF;
  -- `target_id` is the contractor's own id for a contractor (their profile) and the project's for a project.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT a.id, v_type, v_title, v_body, v_points, v_target, NEW.account_id, false
    FROM accounts a WHERE a.id = v_owner AND a.deleted_at IS NULL;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_saved_person_or_project_tells_owner() IS
  'NOTIFY-ALL A (0393): the first save of a contractor or a project by an account tells its owner, once, ever (save_notices), never who.';
REVOKE ALL ON FUNCTION trg_saved_person_or_project_tells_owner() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER saved_contractors_tell_owner AFTER INSERT ON saved_contractors
  FOR EACH ROW EXECUTE FUNCTION trg_saved_person_or_project_tells_owner();
CREATE TRIGGER saved_requests_tell_owner AFTER INSERT ON saved_requests
  FOR EACH ROW EXECUTE FUNCTION trg_saved_person_or_project_tells_owner();

-- A gallery photo put into an idea book tells the contractor whose work it is.
CREATE FUNCTION trg_idea_saved_tells_contractor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_saver uuid; fresh int;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  -- A photo whose live row is gone (SET NULL, 0150) or that never had one (a migrated copy) has nobody to tell.
  IF NEW.contractor_id IS NULL OR NEW.portfolio_id IS NULL THEN RETURN NULL; END IF;
  SELECT b.account_id INTO v_saver FROM ideabooks b WHERE b.id = NEW.book_id;
  IF v_saver IS NULL OR v_saver = NEW.contractor_id THEN RETURN NULL; END IF;
  INSERT INTO idea_save_notices (account_id, portfolio_id) VALUES (v_saver, NEW.portfolio_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS fresh = ROW_COUNT;
  IF fresh = 0 THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT a.id, 'contactRequest', 'حُفظت صورة من أعمالك', 'أضاف أحد المستخدمين إحدى صور أعمالك إلى أفكاره.',
         'worker', a.id, v_saver, false
    FROM accounts a WHERE a.id = NEW.contractor_id AND a.deleted_at IS NULL;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_idea_saved_tells_contractor() IS
  'NOTIFY-ALL A (0393): the first idea-book save of a gallery photo by an account tells the contractor whose work it is, once per photo, ever (idea_save_notices), never who.';
REVOKE ALL ON FUNCTION trg_idea_saved_tells_contractor() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER ideabook_items_tell_contractor AFTER INSERT ON ideabook_items
  FOR EACH ROW EXECUTE FUNCTION trg_idea_saved_tells_contractor();
