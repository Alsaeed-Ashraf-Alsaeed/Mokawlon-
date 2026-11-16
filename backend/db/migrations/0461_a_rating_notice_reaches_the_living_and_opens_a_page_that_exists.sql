-- 0461: the ratings audit's server half (the owner, 16 Nov 2026, first-hand: «check the ratings whole system end to end … tell me
-- if all is perfect», then, of the audit's findings, «1-a , fix them all the best way possivble»). Each was proved on a database
-- of its own (.git/mokawlon-2a/rating/audit/backend/probe2.mjs, probe3.mjs):
--
--   * A DELETED ACCOUNT IS TOLD NOTHING (AGENTS.md: «an account that is deleted (nobody reads it)»), and the six rating doors told
--     it: review_write, property_review_write and listing_review_write wrote «تقييم جديد» to a rated account that had left, and
--     review_reply, property_review_reply and listing_review_reply wrote «رد على تقييمك» to a rater that had. The rating and the
--     reply are still taken (the owner's «a»: an account that has left can still be rated; its counters are kept as everything
--     of it is, 17 Sep), only the notice is not written. Each notice is now an INSERT … SELECT over its live recipient.
--   * A TAKEDOWN OPENS A PAGE THAT EXISTS: review_delete told the rating's writer with a tap on the RATED person's contractor
--     page, and report_tells_owner did the same for a rating taken down on a report; since 0272 a contractor rates the customer
--     too, who has no contractor page, and the tap found nothing. Both now open the rated person's page only when they have one,
--     and the reader's own account page otherwise, as review_tells_subject (0400) has always chosen for the rated person.
--   * A NAMELESS REPLIER IS NOT «المقاول»: review_reply named a replier with no name «المقاول», and the replier to a contractor's
--     rating of a customer is the customer. Now «أحد المستخدمين», as review_write says a nameless rater, and the name is cut at
--     40 like the property's and the good's replies.
--   * A DETAILED SCORE IS IN HALVES, as the rate is: review_write took {"workmanship": 3.14} and stored 3.1.
-- Nothing else in the eight functions changes: each is its latest statement (0458, 0460, 0407, 0452) with the lines above.


-- review_write: 0458's statement; a detailed score in halves, and no notice to an account that has left.
CREATE OR REPLACE FUNCTION public.review_write(p_subject uuid, p_request uuid, p_rate numeric, p_body text, p_criteria jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); eng uuid; ended boolean; rid uuid; my_name text; k text;
BEGIN
  IF p_subject IS NULL OR p_request IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a review names who it is about, which project, and a rating'
      USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN
    RAISE EXCEPTION 'a rating is one to five, in halves' USING ERRCODE = '22023', CONSTRAINT = 'review_rate';
  END IF;
  IF p_subject = me THEN
    RAISE EXCEPTION 'a review is of somebody else' USING ERRCODE = '23514', CONSTRAINT = 'review_self';
  END IF;
  IF p_criteria IS NOT NULL THEN
    IF jsonb_typeof(p_criteria) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'the criteria are a map of name to score' USING ERRCODE = '22023', CONSTRAINT = 'criteria_unknown';
    END IF;
    FOR k IN SELECT jsonb_object_keys(p_criteria) LOOP
      IF k NOT IN ('workmanship', 'punctuality', 'cleanliness', 'priceAccuracy')
         OR jsonb_typeof(p_criteria -> k) <> 'number'
         OR (p_criteria ->> k)::numeric < 1 OR (p_criteria ->> k)::numeric > 5
         -- 0461: in halves, as the rate is.
         OR ((p_criteria ->> k)::numeric * 2) <> floor((p_criteria ->> k)::numeric * 2) THEN
        RAISE EXCEPTION 'an unknown criterion, or a score that is not one to five in halves: %', k
          USING ERRCODE = '22023', CONSTRAINT = 'criteria_unknown';
      END IF;
    END LOOP;
  END IF;
  -- THE ENTITLEMENT, in two answers. No such project, no hire between these two there: the one
  -- `not_hired`, so this door cannot be asked who hired whom. The hire found, in any state, and
  -- not yet ended (done or cancelled, 0389): `job_not_ended`, told to a party to that hire only.
  -- `can_review` is the button's question and reads the same.
  SELECT e.id, (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL) INTO eng, ended
    FROM engagement_parties p JOIN engagements e ON e.id = p.engagement_id
   WHERE p.account_id = me AND p.counterparty_id = p_subject
     AND e.request_id = p_request;
  IF eng IS NULL THEN
    RAISE EXCEPTION 'you review somebody you were hired with, for that job'
      USING ERRCODE = '23503', CONSTRAINT = 'not_hired';
  END IF;
  IF NOT ended THEN
    RAISE EXCEPTION 'a hire is rated once it has ended, done or cancelled'
      USING ERRCODE = '23514', CONSTRAINT = 'job_not_ended';
  END IF;
  -- The one rule the button's question asks too (0313): a review of mine for this job, taken down
  -- or not — a taken-down review is still the job's one review.
  IF review_written_by_me(eng) THEN
    RAISE EXCEPTION 'this job has your review already' USING ERRCODE = '23505', CONSTRAINT = 'already_reviewed';
  END IF;

  INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body)
  VALUES (p_subject, me, eng, p_rate, left(app_trim(coalesce(p_body, '')), 400))
  RETURNING id INTO rid;
  IF p_criteria IS NOT NULL THEN
    INSERT INTO review_criteria_scores (review_id, criterion, score)
    SELECT rid, key::review_criterion, value::numeric
      FROM jsonb_each_text(p_criteria);
  END IF;

  -- `NotificationEvents.newRating` / `projectRating`: the same words, to whoever was rated. The tap opens the rated person's
  -- ratings page (0409/0410; owner, 12 Nov 2026), no longer the project — on THIS review, whose id it carries (0458).
  IF app_is_etl() THEN RETURN rid; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
         'ratings', rid, me, false
    FROM accounts a WHERE a.id = p_subject AND a.deleted_at IS NULL;
  RETURN rid;
END $function$;
REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;

-- property_review_write: 0458's statement; no notice to an account that has left.
CREATE OR REPLACE FUNCTION public.property_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's (0406: the owner's own deletion takes `accounts` first).
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.property_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated owner is told, without the stars or the name, and the tap opens their ratings page (0409) on THIS
  -- review, whose id it carries (0458).
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'propertyRated', 'وصلك تقييم جديد',
         'وصلك تقييم جديد على «' || notice_cut(d.property_title, 40) || '».',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- listing_review_write: 0458's statement; no notice to an account that has left.
CREATE OR REPLACE FUNCTION public.listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.listing_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated publisher is told, without the stars or the name, and the tap opens their ratings page (0409) on THIS
  -- review, whose id it carries (0458).
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'وصلك تقييم جديد',
         'وصلك تقييم جديد على «' || notice_cut(d.listing_title, 40) || '».',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;

-- review_reply: 0460's statement; a nameless replier is «أحد المستخدمين», and no notice to a rater that has left.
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
  -- 0461: a replier with no name is «أحد المستخدمين» (the customer replies to a contractor's rating of them, 0272), cut as the
  -- other replies' names are; never to a rater that has left.
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newComment', 'رد على تقييمك',
         notice_cut(my_name, 40) || ': ' || notice_cut(text_, 60),
         'ratingGiven', r.id, me, false
    FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL;
  RETURN at_;
END $function$;
REVOKE ALL ON FUNCTION review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_reply(uuid, text) TO mokawlon_app;

-- property_review_reply: 0460's statement; no notice to a rater that has left.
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
  -- 0461: never to a rater that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newComment', 'رد على تقييمك',
         notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
         'ratingGiven', r.id, me, false
    FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL;
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- listing_review_reply: 0460's statement; no notice to a rater that has left.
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
  -- 0461: never to a rater that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newComment', 'رد على تقييمك',
         notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
         'ratingGiven', r.id, me, false
    FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL;
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;

-- review_delete: 0407's statement; the writer's notice opens a page that exists.
CREATE OR REPLACE FUNCTION public.review_delete(p_review uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subj uuid; rater uuid; gone int;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- BOTH parties, because deleting a review moves both interests: the subject's
  -- reputation and the author's word. A moderator tied to either has a side.
  -- A missing review stays a silent no-op, as before — that is not W's business.
  SELECT r.subject_id, r.rater_id INTO subj, rater FROM reviews r WHERE r.id = p_review;
  IF FOUND AND (accounts_related(app_account_id(), subj)
                OR accounts_related(app_account_id(), rater)) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;
  UPDATE reviews
     SET deleted_at = now(), deleted_by = app_account_id(),
         delete_reason = left(p_reason, 300)
   WHERE id = p_review AND deleted_at IS NULL;
  GET DIAGNOSTICS gone = ROW_COUNT;
  -- NOTIFY-ALL C4 (0377): the review's writer is told, never the moderator's reason; the tap opens the contractor the
  -- review was about. Only the delete that removed it, and only to a writer whose account is not deleted.
  -- 0461: the rated person's contractor page only when they have one (a contractor rates the customer too, 0272, and a customer
  -- has none); else the writer's own account page, as review_tells_subject chooses for the rated person.
  IF gone > 0 AND NOT app_is_etl() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT a.id, 'moderation', 'تم حذف تقييمك بعد المراجعة', 'حذفت الإدارة تقييمك بعد مراجعته.',
           CASE WHEN c.account_id IS NOT NULL THEN 'worker'::notification_target END,
           CASE WHEN c.account_id IS NOT NULL THEN subj END,
           CASE WHEN c.account_id IS NULL THEN 'account'::notification_place END,
           true
      FROM accounts a LEFT JOIN contractor_profiles c ON c.account_id = subj
     WHERE a.id = rater AND a.deleted_at IS NULL AND subj IS NOT NULL;
    -- 0400 (NOTIFY-ALL D3): and the account the review is about, whose rating moved with it.
    PERFORM review_tells_subject(p_review, false);
  END IF;
END $function$;
REVOKE ALL ON FUNCTION review_delete(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_delete(uuid,text) TO mokawlon_app;

-- report_tells_owner: 0452's statement; a rating's writer opens a page that exists.
CREATE OR REPLACE FUNCTION public.report_tells_owner(p_report uuid, p_restored boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_type notification_type := 'moderation';
        v_place notification_place; v_target notification_target; v_target_id uuid;
BEGIN
  -- 0437: a caller that lost the flag must not write the takedown's words by default. A NULL reads as «hidden» (a CASE on NULL takes
  -- its ELSE) and would tell the owner, and now the contractors on a project, that something left which did not (the one-NULL probe:
  -- a definer handed NULL in a required position changes nothing; review_tells_subject refuses it the same way, 0400).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a report notice says whether the content was hidden or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.content_id IS NULL OR r.reported_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلانك العقاري';
      IF p_restored THEN v_target := 'property'; v_target_id := r.content_id; ELSE v_place := 'myProperties'; END IF;
    WHEN 'good' THEN v_what := 'إعلانك في سوق المواد';
      IF p_restored THEN v_target := 'listing'; v_target_id := r.content_id; ELSE v_place := 'myListings'; END IF;
    WHEN 'sponsoredAd' THEN v_what := 'إعلانك الممول';
      IF p_restored THEN v_target := 'sponsoredAd'; v_target_id := r.content_id; ELSE v_place := 'myAds'; END IF;
    WHEN 'askedService' THEN v_what := 'طلبك';
      IF p_restored THEN v_target := 'request'; v_target_id := r.content_id; ELSE v_place := 'myRequests'; END IF;
    WHEN 'ideaPhoto' THEN v_what := 'مشروعك في أعمالك السابقة';
      IF p_restored THEN v_target := 'worker'; v_target_id := r.reported_id; ELSE v_place := 'myPortfolio'; END IF;
    -- 0452: the chat the message is in (a takedown names a message, which report_resolve holds to be the owner's), when the owner
    -- is one of its two people; else the chats page, as before.
    WHEN 'chatMessage' THEN v_what := 'رسالتك';
      SELECT c.id INTO v_target_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = r.content_id AND r.reported_id IN (c.party_low, c.party_high);
      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;
    -- 0461: the rated person's contractor page only when they have one (a customer rated by a contractor, 0272, has none); else
    -- the reader's own account page, as review_tells_subject chooses for the rated person.
    WHEN 'review' THEN v_what := 'تقييمك'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v JOIN contractor_profiles c ON c.account_id = v.subject_id
       WHERE v.id = r.content_id;
      IF v_target_id IS NULL THEN v_target := NULL; v_place := 'account'; END IF;
    WHEN 'comment' THEN v_what := 'تعليقك'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, v_type,
         CASE WHEN p_restored THEN 'أُعيد محتواك بعد المراجعة' ELSE 'تم إخفاء محتوى لك بعد مراجعة بلاغ' END,
         CASE WHEN p_restored THEN 'أُعيد ' || v_what || ' بعد المراجعة.' ELSE 'أُخفي ' || v_what || ' بعد مراجعة بلاغ عليه.' END,
         v_target, v_target_id, v_place, true
    FROM accounts a WHERE a.id = r.reported_id AND a.deleted_at IS NULL;
  -- 0400 (NOTIFY-ALL D3): a review is about somebody, and their rating moved with it: the reviewed account is told too.
  IF r.kind = 'review' THEN PERFORM review_tells_subject(r.content_id, p_restored); END IF;
  -- 0437 (NOTIFY-ALL item 12, G3): a PROJECT taken down or put back is the business of the contractors with a stake in it too, a
  -- pending quote or the hire (the set the customer's own closing and deletion tell; a rejected or a withdrawn quote has been answered).
  -- Each is told once, in D4's words and type (0400, 0408), by the system: taken down, the tap opens «عروضي», as the page is not there
  -- for them; put back, it opens the project. Only while the project is on the board apart from this report (the statuses and the
  -- customer's visibility `request_shown` asks for): one already out of their view was not taken from them here, and is not given back
  -- here. Not a contractor whose account is deleted. Never the moderator: Decision W has refused, at both doors, a moderator with a
  -- quote on any of the customer's projects (accounts_related).
  IF r.kind = 'askedService' THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_restored THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_restored THEN 'request'::notification_target END,
           CASE WHEN p_restored THEN q.id END,
           -- 0452: «عروضي» (myOffers, 0451), the contractor's own quotes, where this one is still listed; until 0452, nothing.
           CASE WHEN NOT p_restored THEN 'myOffers'::notification_place END,
           true
      FROM requests q
      JOIN applications o ON o.request_id = q.id AND o.status IN ('pending', 'approved')
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE q.id = r.content_id AND q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible;
  END IF;
END $function$;
REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
