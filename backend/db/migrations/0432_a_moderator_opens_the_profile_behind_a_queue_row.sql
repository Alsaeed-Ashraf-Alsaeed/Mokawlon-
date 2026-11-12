-- منصة مقاولون — S-C3b: a moderator opens the profile of the person behind a queue row, whatever state that person's item is in.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 12 Nov 2026, first-hand to the session taker, with the publisher's avatar on an ad's page: «the admin page should have the
-- same avatar». The avatar opens the person's public profile (S-C1, 0427). A profile is opened THROUGH A THING, and each door resolves
-- its thing by the set that thing's own public page serves: by-property reads properties_live. An ad WAITING FOR REVIEW is in no such
-- set, so on the approval queue the avatar would open the profile's one 404, which is the queue the moderator works in.
--
-- THE DOOR 'account': the key is the account id the queue row already gave the moderator (ownerId, sellerId, customerId,
-- publisherId), and it opens for app_is_moderator() alone: a listed moderator on a live session holding a live elevation, or, while
-- the owner's switch is open (0403), any listed moderator. That is the question every admin read asks. For anybody else, a guest
-- included, the door names nobody, and a miss through it is the same one 404 as every other miss: it tells a stranger nothing,
-- not even that the account exists. (The route refuses a guest first, with 401, as it refuses one on by-thread.)
--
-- WHAT IT OPENS is what every door opens: the header, the rating card, the ratings and the three lists (0427, 0429), all through
-- profile_subject. No contact and no id goes out; the id only comes IN, from a moderator who already held it. A deleted or suspended
-- account is still nobody's profile (the closing account_is_live, unchanged).
--
-- The body is 0427's, with ONE branch added, between `request` and `thread`, opening with a comment that names 0432.

-- Up Migration

CREATE OR REPLACE FUNCTION profile_subject(p_door text, p_key text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id  uuid;
  v_key uuid;
BEGIN
  IF p_door IS NULL OR p_key IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_door = 'me' THEN
    RETURN app_account_id();
  END IF;
  IF p_door = 'contractor' THEN
    SELECT d.id INTO v_id FROM contractor_directory d WHERE d.slug = p_key AND d.owner_visible;
  ELSE
    IF p_key !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      RETURN NULL;
    END IF;
    v_key := p_key::uuid;
    IF p_door = 'property' THEN
      SELECT l.owner_id INTO v_id FROM properties_live l WHERE l.id = v_key;
    ELSIF p_door = 'listing' THEN
      SELECT l.owner_id INTO v_id FROM listings_live l WHERE l.id = v_key;
    ELSIF p_door = 'request' THEN
      SELECT q.customer_id INTO v_id FROM request_shown q WHERE q.id = v_key;
    -- 0432 (S-C3b): the person behind a moderator's queue row, by the id that row gave them; nobody for anyone else.
    ELSIF p_door = 'account' THEN
      IF app_is_moderator() THEN
        SELECT a.id INTO v_id FROM accounts a WHERE a.id = v_key;
      END IF;
    ELSIF p_door = 'thread' THEN
      SELECT CASE WHEN c.party_low = app_account_id() THEN c.party_high ELSE c.party_low END INTO v_id
        FROM conversations c
       WHERE c.id = v_key AND app_account_id() IN (c.party_low, c.party_high)
         AND NOT blocked_between(c.party_low, c.party_high);
    ELSIF p_door = 'review' THEN
      SELECT x.rater_id INTO v_id FROM (
        SELECT r.rater_id FROM reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
        UNION ALL
        SELECT r.rater_id FROM property_reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
        UNION ALL
        SELECT r.rater_id FROM listing_reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
      ) x LIMIT 1;
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  IF v_id IS NULL OR NOT account_is_live(v_id) THEN
    RETURN NULL;
  END IF;
  RETURN v_id;
END $$;
COMMENT ON FUNCTION profile_subject(text, text) IS
  'S-C1 (0427): the person a public profile is about, resolved from the THING it is opened through (property, listing, request, '
  'thread, review = the rater, contractor slug, me), each by the set that thing''s own public page serves; and (0432, S-C3b) a '
  'moderator''s door, account, by the id their queue row gave them, for app_is_moderator() alone. NULL for any miss and for a '
  'deleted or suspended account. Never granted to the app: public_profile, public_ratings and public_items call it.';
-- Restated, because the event trigger revokes a replaced definer from everyone: 0427 granted it to nobody, and still nobody.
REVOKE ALL ON FUNCTION profile_subject(text, text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
