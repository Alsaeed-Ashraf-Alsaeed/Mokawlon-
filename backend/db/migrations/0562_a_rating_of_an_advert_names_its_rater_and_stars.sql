-- Up Migration
-- منصة مقاولون — 0562 (pathwalk F-sweep F36): a rating of a property or a good tells its owner who rated, how many stars, and which advert.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE (the owner, 30 Nov 2026, first-hand: «Name + stars»): the property and goods rating notices read like a project's
-- («<name> قام بتقييمك بـ 4.0 من 5», review_write, 0505), plus the advert: «<name> قام بتقييمك بـ 4.5 من 5 على «<title>»». Until
-- now they said «وصلك تقييم جديد على «<title>».», without the name or the stars (0402's wording). The rater's name is already
-- public on the ratings page, so the notice discloses nothing the page does not.
--
-- WHAT MOVES: one sentence in each of the two doors, and the name read before it, cut as a project's rating cuts it (0462:
-- notice_cut at 40, «أحد المستخدمين» for a blank name). The title «وصلك تقييم جديد», the type, what the tap opens, who is told
-- (a live owner only, 0461) and every rule before the notice are as 0461 (property) and 0558 (goods) left them. Notices already
-- sent keep their words.
--
-- GRANTS: replacing a definer keeps its grants, but each is restated as its last migration wrote it, so the file says who may call.

-- property_review_write: 0461's statement; the notice names the rater and the stars
CREATE OR REPLACE FUNCTION public.property_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid; my_name text;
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
  -- The rated owner is told, and the tap opens their ratings page (0409) on THIS review, whose id it carries (0458).
  -- 0562: who rated and how many stars, as a project's rating says (review_write, 0462's name), then which advert (the owner,
  -- 30 Nov 2026: «Name + stars»).
  SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'propertyRated', 'وصلك تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5 على «' || notice_cut(d.property_title, 40) || '»',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- listing_review_write: 0558's statement; the notice names the rater and the stars
CREATE OR REPLACE FUNCTION public.listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_per_deal boolean; my_name text;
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
  -- 0558: the listing's mode, read under the lock that orders every rating of this good, decides which index guards this one.
  SELECT listing_rated_per_deal(l.offer_group) INTO v_per_deal FROM listings l WHERE l.id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body, per_deal)
  VALUES (d.id, d.listing_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400), v_per_deal)
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- 0562: who rated and how many stars, as a project's rating says, then which good (the owner, 30 Nov 2026: «Name + stars»).
  SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'وصلك تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5 على «' || notice_cut(d.listing_title, 40) || '»',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION listing_review_write(uuid, numeric, text) IS
  'S-G1 (0413): the person named in a confirmed goods deal rates its publisher: once by each buyer for a good, once per deal for a rental (0558, per_deal from the listing it locks); already_rated on either index. The publisher is told who rated and the stars (0562; newRating, opens the ratings page).';
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;
