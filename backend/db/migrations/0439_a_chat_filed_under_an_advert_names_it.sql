-- منصة مقاولون — 0439: a chat filed under an advert names it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 12 Nov 2026 (0436's header): «in the chat card you have to write that the chat is linked to this listing». The
-- card and the room name the advert from the thread's label, `project_summary`: «بخصوص العقار: <its title>».
--
-- BEFORE. 0436 filed the threads already there under the advert their pair's contacts named, and left each label as it was.
-- A label that was blank stayed blank, so the card said «بخصوص عقار», about A property, and named none. phone's look at
-- e3f33549 on the shared test server, 12 Nov 2026: two of the demo seed's threads, which the seed wrote with no label. (gen4's
-- seed fix, just before this, writes the ad's title as the door does; the threads seeded before it keep a blank label.)
--
-- NOW. A thread about an advert whose label is blank takes the advert's title (a property's, a listing's or a sponsored ad's
-- `title`), or, for a project, `left(details, 200)`, the label the hiring decisions give a project's thread (0259–0261):
--   * once, here, for the threads already filed;
--   * and on every insert after, whoever writes it: a BEFORE INSERT trigger, so a writer that leaves the label blank is held
--     to the door's rule. The door sends the title already (core's openThreadByAdvert reads it from the live view), and so
--     does the demo seed, so neither changes; the trigger is for the writer that forgets. No ETL bypass, unlike the house
--     idiom: the loader writes general threads only (a Firebase thread is about no advert, so the trigger's WHEN is false for
--     every row it loads), and a writer in the ETL's role, as the seed is, is held to the rule like any other.
-- A label already written is never touched: «written once, when the thread is created, and never updated» (0140); a label is
-- how the conversation began. A general thread is not touched either: it is about no advert, and its card says what it was
-- opened with, as before.
--
-- The title is read from the advert's own table, not its live view, as 0436's door reads the owner: a thread about an ad that
-- has since closed (the deal it carries closed it) is still that ad's. An id with no row behind it leaves the label blank, and
-- the card says «بخصوص عقار» as before; nothing refuses the row.
--
-- Read cost: one primary-key read of the advert per thread inserted with no label; none today, since the door and the seed
-- both send one.

-- The label a thread about (p_kind, p_id) is given when nobody wrote one. NULL for an advert with no row. Not a definer: it is
-- reached from a trigger, which runs as whoever inserts the row, and every insert into `conversations` is the owner's (the door
-- is a definer, the seed and the loader are the owner; the app holds no column of it to write, 0436). So no role but the owner
-- needs to execute it, and none is left able to.
CREATE FUNCTION conversation_advert_label(p_kind text, p_id uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT left(CASE p_kind
                WHEN 'property'    THEN (SELECT p.title FROM properties p WHERE p.id = p_id)
                WHEN 'listing'     THEN (SELECT l.title FROM listings l WHERE l.id = p_id)
                WHEN 'sponsoredAd' THEN (SELECT s.title FROM sponsored_ads s WHERE s.id = p_id)
                WHEN 'request'     THEN (SELECT r.details FROM requests r WHERE r.id = p_id)
              END, 200)
$$;
REVOKE ALL ON FUNCTION conversation_advert_label(text, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Filed and unnamed: named now.
UPDATE conversations
   SET project_summary = coalesce(conversation_advert_label(advert_kind, advert_id), '')
 WHERE advert_kind IS NOT NULL AND btrim(project_summary) = '';

-- And from now on, at the insert.
CREATE FUNCTION trg_conversation_names_its_advert() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.project_summary := coalesce(conversation_advert_label(NEW.advert_kind, NEW.advert_id), '');
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION trg_conversation_names_its_advert() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER trg_conversations_name_the_advert BEFORE INSERT ON conversations
  FOR EACH ROW WHEN (NEW.advert_kind IS NOT NULL AND btrim(NEW.project_summary) = '')
  EXECUTE FUNCTION trg_conversation_names_its_advert();
