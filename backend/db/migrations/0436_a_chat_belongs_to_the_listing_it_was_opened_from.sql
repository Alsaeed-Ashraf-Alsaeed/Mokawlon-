-- منصة مقاولون — 0436: a chat belongs to the listing it was opened from. Two people have one conversation per advert they
-- talk about (a property, a good, a sponsored ad, a project), and one more for whatever they say outside any advert.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 12 Nov 2026, first-hand, «this is very important»: «when the user publishes a property and a contractor contacts
-- them, if the same contractor contacts the same user for a different listing this leads to the same chat … the chat is based
-- on the listing, not the user, so any chat between two parties is linked to the listing itself … with every listing chat you
-- have to open a new chat, and in the chat card you have to write that the chat is linked to this listing». Then: «everything
-- should be the same as the app is now, so the chat has the same buttons to confirm the property is sold or not, the good is
-- sold or not, but every listing has its own chat; make sure to cover all the cases and close all the loops».
--
-- BEFORE. 0140 keyed `conversations` on the pair: `UNIQUE (party_low, party_high)`, «one thread per pair». J2 by advert
-- (`openThreadByAdvert`) read the advert only to find its owner and then dropped it, so a second advert of the same owner
-- landed in the first advert's thread, under the first advert's title (`project_summary` is written once, at creation).
--
-- NOW.
--   * `advert_kind` + `advert_id` name what a conversation is about: 'property', 'listing', 'sponsoredAd' (the spelling
--     0354's `via_kind` and the API use) or 'request' (a project). Both or neither: neither is the pair's GENERAL thread,
--     opened from a profile or a contractor's page, which stays one per pair. No foreign key, as `advert_contacts` (0396):
--     the kind picks the table. The id is the row's own uuid; a deleted advert leaves the label (`project_summary`) and an
--     id that opens nothing, never a moved thread.
--   * The key is `UNIQUE NULLS NOT DISTINCT (party_low, party_high, advert_kind, advert_id)`. NULLS NOT DISTINCT keeps the
--     general thread one per pair: two NULL adverts are the same advert here.
--   * `conversation_open` gains the advert. A project's request IS its advert: a `p_request` with no advert opens the
--     project's thread, so the three hiring decisions (0259, 0260, 0261), which call it with three arguments, open the
--     project's own conversation. The advert must be one of the two people's: an owner, a publisher or a customer who is
--     neither of them is refused, so a thread can never be filed under somebody else's advert.
--   * Existing threads are filed where the data says. A thread with a request is that project's, and from now on must be
--     (`conversations_request_is_advert`). A pair whose
--     `advert_contacts` (J2 by advert writes one row per advert and person since 0396 and 0413) name exactly ONE advert is
--     that advert's: it is the only advert they ever contacted through an advert's door. (A talk opened from a profile or a
--     contractor's page writes no contact row, so it is filed with that advert too; gen4's review.) Every other thread is
--     the pair's general one. Its
--     history stays where it is, under the label it was opened with, and the next contact from an advert opens that
--     advert's own thread.
--   * The two thread views carry the advert, so the API can name it on the card and in the room.
--
-- THE DEAL'S THREAD. The deal tables (`property_deals`, `listing_deals`) carry no thread, and the doors take one only to
-- name the person (0396, 0413), so nothing here changes them. Which thread a deal is SHOWN in is the API's one rule
-- (core's chat.ts, `dealThreadSql`), read by the chat strip, the deal banner and «عقاراتي»'s link alike: the pair's thread
-- about that advert; else, for a pair whose contact came before this migration and was filed under no advert of its own,
-- the pair's OLDEST general or project thread, which is the one conversation they had then (filed below as one or the other);
-- else the pair's oldest thread, so no deal is ever shown in none while its two people share one.
--
-- What does NOT change: the parties (S-C1's profile door 'thread', 0427, reads them by conversation id), the messages and
-- their counters, the block rule (on creation only, 0150), and every thread's id: no row moves, and none is merged.

ALTER TABLE conversations
  ADD COLUMN advert_kind text,
  ADD COLUMN advert_id uuid,
  ADD CONSTRAINT conversations_advert_kind CHECK (advert_kind IN ('property', 'listing', 'sponsoredAd', 'request')),
  ADD CONSTRAINT conversations_advert_whole CHECK ((advert_kind IS NULL) = (advert_id IS NULL));
COMMENT ON COLUMN conversations.advert_kind IS
  '0436: what the conversation is about — property, listing, sponsoredAd or request (a project) — or NULL for the pair''s general thread. Written by conversation_open only.';
COMMENT ON COLUMN conversations.advert_id IS
  '0436: the id of the advert named by advert_kind, in the table that kind picks (no foreign key, as advert_contacts). NULL exactly when advert_kind is.';

-- Filed where the data says (see the header). A request first: it is the project the thread was opened about.
UPDATE conversations SET advert_kind = 'request', advert_id = request_id WHERE request_id IS NOT NULL;
UPDATE conversations c
   SET advert_kind = one.kind, advert_id = one.advert_id
  FROM (SELECT least(owner_id, other_id) AS lo, greatest(owner_id, other_id) AS hi,
               min(kind) AS kind, (array_agg(advert_id))[1] AS advert_id
          FROM advert_contacts
         GROUP BY 1, 2
        HAVING count(*) = 1) one
 WHERE c.advert_kind IS NULL AND c.party_low = one.lo AND c.party_high = one.hi;

-- And from now on a thread that carries a project IS that project's thread: the door writes both, and nothing may write one
-- without the other. A request deleted outright sets `request_id` NULL (0140's foreign key) and the thread keeps its label.
ALTER TABLE conversations ADD CONSTRAINT conversations_request_is_advert
  CHECK (request_id IS NULL OR (advert_kind IS NOT DISTINCT FROM 'request' AND advert_id IS NOT DISTINCT FROM request_id));

-- The key. Named, so the next migration that touches it does not guess an auto-generated name.
ALTER TABLE conversations DROP CONSTRAINT conversations_party_low_party_high_key;
-- THE QUERY THIS SERVES: conversation_open's find-or-create, and the API's "had it" read before it, both by
-- (pair, advert); and, by its leading pair, every read that looks for any thread of a pair (the deal strip, the deal
-- tasks, «عقاراتي»'s taker link), which the old key served the same way.
ALTER TABLE conversations
  ADD CONSTRAINT conversations_pair_advert UNIQUE NULLS NOT DISTINCT (party_low, party_high, advert_kind, advert_id);

-- The app reads the two new columns by name (app_hide_cols took the table grant away in 0140; a column added since is
-- readable by nobody until it is named) and writes neither: they are conversation_open's, as the rest of the row is.
GRANT SELECT (advert_kind, advert_id) ON conversations TO mokawlon_app;
SELECT app_lock_cols('conversations', ARRAY[
  'id', 'party_low', 'party_high', 'project_summary', 'request_id', 'legacy_key',
  'created_at', 'last_message_text', 'last_message_at', 'last_message_sender',
  'unread_low', 'unread_high', 'read_low_at', 'read_high_at', 'advert_kind', 'advert_id'], '{}');

-- A new signature: drop the old one, so the three-argument calls (0259, 0260, 0261 and the API) resolve to this one through
-- its defaults instead of to an ambiguous pair. Dropping a function drops its grants, so they are restated below.
DROP FUNCTION conversation_open(uuid, text, uuid);
CREATE FUNCTION conversation_open(p_other uuid, p_summary text DEFAULT '', p_request uuid DEFAULT NULL,
                                  p_advert_kind text DEFAULT NULL, p_advert_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); lo uuid; hi uuid; found uuid;
        kind text := p_advert_kind; advert uuid := p_advert_id; whose uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_other IS NULL OR p_other = me THEN
    RAISE EXCEPTION 'a conversation has two people in it' USING ERRCODE = '23514', CONSTRAINT = 'conversation_pair';
  END IF;
  -- The other party must be a live account; a thread with nobody is not a thread (0273).
  IF NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p_other AND a.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'the other party is not an account here' USING ERRCODE = '23503', CONSTRAINT = 'conversation_other';
  END IF;
  -- A project's thread is that project's: its request is its advert.
  IF kind IS NULL AND advert IS NULL AND p_request IS NOT NULL THEN
    kind := 'request'; advert := p_request;
  END IF;
  -- Both or neither, and a request named beside an advert must BE that advert: a thread about a property never carries a
  -- project, so `request_id` and the advert can never disagree.
  IF (kind IS NULL) <> (advert IS NULL)
     OR (p_request IS NOT NULL AND (kind IS DISTINCT FROM 'request' OR advert IS DISTINCT FROM p_request)) THEN
    RAISE EXCEPTION 'an advert is a kind and an id' USING ERRCODE = '23514', CONSTRAINT = 'conversation_advert';
  END IF;
  IF kind IS NOT NULL THEN
    -- The advert must be one of theirs, so no thread is ever filed under a third person's advert. Read from the tables, not
    -- the live views: a thread about an ad that has since closed is still that ad's (the deal it carries closed it).
    whose := CASE kind
               WHEN 'property'    THEN (SELECT p.owner_id FROM properties p WHERE p.id = advert)
               WHEN 'listing'     THEN (SELECT l.owner_id FROM listings l WHERE l.id = advert)
               WHEN 'sponsoredAd' THEN (SELECT s.publisher_id FROM sponsored_ads s WHERE s.id = advert)
               WHEN 'request'     THEN (SELECT r.customer_id FROM requests r WHERE r.id = advert)
             END;
    IF whose IS NULL OR whose NOT IN (me, p_other) THEN
      RAISE EXCEPTION 'the advert is not one of theirs' USING ERRCODE = '23514', CONSTRAINT = 'conversation_advert';
    END IF;
  END IF;
  lo := least(me, p_other); hi := greatest(me, p_other);
  SELECT c.id INTO found FROM conversations c
   WHERE c.party_low = lo AND c.party_high = hi
     AND c.advert_kind IS NOT DISTINCT FROM kind AND c.advert_id IS NOT DISTINCT FROM advert;
  IF found IS NOT NULL THEN RETURN found; END IF;
  -- Both directions, on creation only (0150's argument, kept there).
  IF blocked_between(me, p_other) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501', CONSTRAINT = 'blocked';
  END IF;
  INSERT INTO conversations (party_low, party_high, project_summary, request_id, advert_kind, advert_id)
  VALUES (lo, hi, left(coalesce(p_summary, ''), 200), CASE WHEN kind = 'request' THEN advert END, kind, advert)
  ON CONFLICT ON CONSTRAINT conversations_pair_advert DO UPDATE SET party_low = EXCLUDED.party_low
  RETURNING id INTO found;
  RETURN found;
END $$;
REVOKE ALL ON FUNCTION conversation_open(uuid, text, uuid, text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION conversation_open(uuid, text, uuid, text, uuid) TO mokawlon_app;

-- The views carry the advert. New columns go at the end, which is what CREATE OR REPLACE allows, and `chat_threads_open`'s
-- `t.*` takes them up when it is restated (its column list is fixed when it is created). Both keep their grants.
CREATE OR REPLACE VIEW chat_threads WITH (security_invoker = true) AS
  SELECT c.id, c.party_low, c.party_high, c.project_summary, c.request_id,
         c.last_message_text, c.last_message_at, c.last_message_sender,
         c.unread_low, c.unread_high, c.created_at,
         -- A deleted party shows blank, as the blanked row used to make it (0210).
         CASE WHEN lo.deleted_at IS NULL THEN lo.name ELSE '' END AS name_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.name ELSE '' END AS name_high,
         CASE WHEN lo.deleted_at IS NULL THEN lo.image_url ELSE '' END AS image_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.image_url ELSE '' END AS image_high,
         c.advert_kind, c.advert_id
    FROM conversations c
    JOIN accounts lo ON lo.id = c.party_low
    JOIN accounts hi ON hi.id = c.party_high;
CREATE OR REPLACE VIEW chat_threads_open WITH (security_invoker = true) AS
  SELECT t.* FROM chat_threads t
   WHERE NOT blocked_between(t.party_low, t.party_high);
