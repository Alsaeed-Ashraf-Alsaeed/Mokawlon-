-- 0460: a reply to a rating tells the person who wrote the rating, and the tap opens THAT rating with the reply under it
-- (the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a banner with reply to this
-- notifcation and when reply push a notifcation to the one who got replied»). Step 2 of 2: 0459 added the place.
--
-- Each reply door already told the rater, «رد على تقييمك», and the tap opened a page that did not show the reply:
--   * review_reply (a project's rating): the REPLIER's contractor page (`worker` with the replier's id). A project is rated both
--     ways (0410), and a customer who replies to a contractor's rating of them has no contractor page: that tap found nothing.
--   * property_review_reply and listing_review_reply: the chat of the deal rated (0450), whose deal strip draws the rating and
--     not its reply, or «محادثاتي» when the pair has no chat.
-- Now each writes `opens = 'ratingGiven'` with the rating's id. The app opens the rated person's public ratings page (S-C1's
-- GET /api/v1/profiles/by-rated/:key/ratings) on that rating, read only, where the reply is drawn under it.
--
--   * notifications_check1: 'ratingGiven' needs its id, as 'complaint' does: each is ONE thing. 'ratings' and every other
--     place keep 0458's rule.
--   * profile_subject gains the door `rated`: the SUBJECT of a live rating, of any kind, that THE CALLER wrote, by the rating's
--     id. It is the rater's own way back to the person they rated. For anyone else, a guest included, it names nobody, the
--     same miss as every door: a rating's id names its subject to its rater alone. A deleted or suspended subject is the
--     common miss, as through every door. public_profile, public_ratings and public_items take whatever profile_subject
--     answers, so they need no change; the API refuses a guest at this door before asking (core's SIGNED_DOORS).
-- Nothing else in the four functions changes: each is its latest statement (0432 for profile_subject, 0454 for the three
-- doors), with the new door, or the notice's place and id, swapped in. The two deal doors no longer look up the deal's chat.

-- The place is compared BY ITS NAME (`opens::text`), not as the enum's literal: a value added to an enum cannot be used in the
-- transaction that added it, and node-pg-migrate runs every pending migration in ONE transaction (its default), so a deploy that
-- applies 0459 and 0460 together refused `'ratingGiven'::notification_place` here ("unsafe use of new value"). The function bodies
-- below are only parsed when they run, so they name it as 0452's name 0451's.
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1 CHECK (
  CASE WHEN opens IS NULL THEN (target_type IS NULL) = ((target_id IS NULL) AND (legacy_target IS NULL))
       ELSE target_type IS NULL AND legacy_target IS NULL
            AND CASE opens::text WHEN 'complaint' THEN target_id IS NOT NULL
                                 WHEN 'ratingGiven' THEN target_id IS NOT NULL
                                 WHEN 'ratings' THEN true
                                 ELSE target_id IS NULL END END);

-- profile_subject: 0432's statement, with the door `rated`.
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
    -- 0460: the person a rating THE CALLER wrote is about, by that rating's id: the rater's way back from «رد على تقييمك» to the
    -- rating and its reply. Nobody for anyone else, a guest included: a rating's id names its subject to its rater alone.
    ELSIF p_door = 'rated' THEN
      SELECT x.subject_id INTO v_id FROM (
        SELECT r.subject_id FROM reviews r
         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL
        UNION ALL
        SELECT r.subject_id FROM property_reviews r
         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL
        UNION ALL
        SELECT r.subject_id FROM listing_reviews r
         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL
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
  'moderator''s door, account, by the id their queue row gave them, for app_is_moderator() alone; and (0460) the door rated: the '
  'SUBJECT of a live rating of any kind that the caller wrote, by its id, for that rater alone. NULL for any miss and for a '
  'deleted or suspended account. Never granted to the app: public_profile, public_ratings and public_items call it.';
-- Restated, because the event trigger revokes a replaced definer from everyone: 0427 granted it to nobody, and still nobody.
REVOKE ALL ON FUNCTION profile_subject(text, text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- review_reply: 0454's statement; its notice opens the rating.
CREATE OR REPLACE FUNCTION public.review_reply(p_review uuid, p_reply text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); r reviews%ROWTYPE; text_ text; my_name text; at_ timestamptz;
BEGIN
  IF p_review IS NULL OR nullif(app_trim(coalesce(p_reply, '')), '') IS NULL THEN
    RAISE EXCEPTION 'a reply names the review and says something'
      USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  SELECT * INTO r FROM reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  -- A review is public, so "no such review" hides nothing: named for what it is.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such review' USING ERRCODE = '23503', CONSTRAINT = 'review_missing';
  END IF;
  IF r.subject_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'only the reviewed party may reply' USING ERRCODE = '42501', CONSTRAINT = 'reply_subject';
  END IF;
  IF r.reply IS NOT NULL THEN
    RAISE EXCEPTION 'a reply is given once' USING ERRCODE = '23505', CONSTRAINT = 'reply_once';
  END IF;
  text_ := left(app_trim(p_reply), 300);
  -- The moment is written here as well as by the trigger: the trigger returns early for the
  -- loader, and `reviews_check2` wants the reply and its moment to agree on both paths.
  UPDATE reviews SET reply = text_, replied_at = now() WHERE id = p_review RETURNING replied_at INTO at_;

  -- `NotificationEvents.reviewReplied`, to the rater; `newComment` is the wire type on purpose.
  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (it opened the replier's
  -- contractor page, which a customer who replies to a contractor's rating of them does not have: 0410 rates both ways).
  IF app_is_etl() THEN RETURN at_; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          my_name || ': ' || notice_cut(text_, 60),
          'ratingGiven', r.id, me, false);
  RETURN at_;
END $function$;
REVOKE ALL ON FUNCTION review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_reply(uuid, text) TO mokawlon_app;

-- property_review_reply: 0454's statement; its notice opens the rating.
CREATE OR REPLACE FUNCTION public.property_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  replied := NULL;
  IF p_review IS NULL THEN
    RAISE EXCEPTION 'a reply names the rating' USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  v_text := left(coalesce(app_trim(p_reply), ''), 400);
  IF v_text = '' THEN outcome := 'blank'; RETURN; END IF;
  SELECT * INTO r FROM property_reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF r.subject_id <> me THEN outcome := 'not_the_subject'; RETURN; END IF;
  IF r.reply IS NOT NULL THEN outcome := 'already_replied'; RETURN; END IF;
  UPDATE property_reviews SET reply = v_text, replied_at = now() WHERE id = p_review RETURNING replied_at INTO replied;
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (0450 opened the deal's chat,
  -- whose strip draws the rating and not its reply).
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
          'ratingGiven', r.id, me, false);
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- listing_review_reply: 0454's statement; its notice opens the rating.
CREATE OR REPLACE FUNCTION public.listing_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r listing_reviews%ROWTYPE; v_text text; v_name text; v_rater uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  replied := NULL;
  IF p_review IS NULL THEN
    RAISE EXCEPTION 'a reply names the rating' USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  v_text := left(coalesce(app_trim(p_reply), ''), 400);
  IF v_text = '' THEN outcome := 'blank'; RETURN; END IF;
  SELECT x.rater_id INTO v_rater FROM listing_reviews x WHERE x.id = p_review AND x.deleted_at IS NULL;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST: the rater told below, then the rating's row.
  PERFORM 1 FROM accounts WHERE id = v_rater FOR KEY SHARE;
  SELECT * INTO r FROM listing_reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF r.subject_id <> me THEN outcome := 'not_the_subject'; RETURN; END IF;
  IF r.reply IS NOT NULL THEN outcome := 'already_replied'; RETURN; END IF;
  UPDATE listing_reviews SET reply = v_text, replied_at = now() WHERE id = p_review RETURNING replied_at INTO replied;
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (0450 opened the deal's chat,
  -- whose strip draws the rating and not its reply).
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
          'ratingGiven', r.id, me, false);
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;
