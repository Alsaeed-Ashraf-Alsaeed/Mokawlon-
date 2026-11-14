-- منصة مقاولون — a notice quotes a title whole: cut at a word, with «…».
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT. Phone's walk on the demo phone (14 Nov 2026) found a deal notice quoting a property's title cut through a word, with
-- no mark: «… قريبة م». A writer cut what its notice quotes with `left(x, N)`, which stops at the Nth code point wherever it
-- falls, in two shapes:
--   «' || left(title, 40) || '» — cut mid-word, no mark: the deal notices (a proposal, its answer, its withdrawal, its void, the
--     deletion's voided proposal), a deal's rating, a run's end, a licence's end, a chat closed or opened again with its advert;
--   CASE WHEN length(x) > N THEN left(x, N) || '...' ELSE x END — mid-word, then a mark («...» or «…»): the moderators'
--     decisions, the favourites, the replies to a rating, an invitation, a milestone's notices.
-- Not every cut sits in the INSERT: an excerpt or a note assigned to a variable first, a reason in a DECLARE, a case number
-- before an IF. This file moves each of them, wherever it sits.
--
-- THE RULE, notice_cut(text, N), counted in code points, as `left` and char_length count them:
--   * a text of N code points or fewer comes back unchanged, with no mark;
--   * a longer one keeps its first N when the next code point is whitespace (a word ended exactly there); else it cuts back to
--     the last whitespace among them, when that keeps at least ceil(N/2) code points; else (one long word) the first N stay;
--   * then the trailing whitespace goes, with any separator or opening mark left hanging there (، , ؛ ; : - – — ( [ «), and «…»
--     (U+2026, one code point) marks the cut. A cut text is N + 1 code points at most.
--   Whitespace is the set app_trim strips, the one both clients trim (0339), so no locale decides where a word ends. STRICT: NULL
--   in, NULL out, as `left`; each writer keeps the coalesce it had around its cut, so a missing title reads as it did. IMMUTABLE,
--   PARALLEL SAFE. Not a definer, as deal_conversation (0450): it is reached only from the writers, every one a definer the owner
--   owns, and no other role may execute it.
--
-- WHAT MOVES, each cut a notice shows, at the N it had (48 cuts, in 46 counted changes, in 29 writers):
--   40: a deal's title in every deal notice (property_deal_propose, _answer twice, _withdraw, trg_properties_void_deals, and the
--       goods five), account_delete's voided proposal, a deal's rating (property_review_write, listing_review_write), the replier's
--       name in the two deal replies, an advert's title in the three decisions (twice each) and in the favourite
--       (trg_saved_advert_tells_owner), a project's brief in its decision and in the favourite
--       (trg_saved_person_or_project_tells_owner), a milestone's title (plan_stage_move, plan_stage_photos_set), a run's end
--       (ended_runs_tell_owners), the chat's label (advert_chats_sync, in its CTE), a case number (owner_alerts_sweep), a
--       property's and a good's title in the reminder to rate a deal (rating_reminders_sweep, 0453, in its CTE);
--   30: the title beside a moderator's reason (the three decisions), a project's brief beside it and a trade's label in the two
--       announcements (request_review); 50: an invitation's brief (request_invite); 60: a licence's end (property_licence_sweep),
--       a reply's text (the two deal replies, review_reply); 80: a moderator's reason (the four decisions);
--   280: a returned milestone's «ما ينقص» (plan_stage_move); 300: a refused close's reason (plan_close_answer).
--
-- WHAT STAYS `left`: a cut that bounds what is STORED and that no notice shows as it was cut. A moderator's note (review_note, 300
-- and 500), a reply or a rating's words (300, 400), the deal row's title (80: property_deals and listing_deals hold 80), a quote
-- round's note (280), a milestone's stored note (280) and title (120), a completed job's title (200), a chat's label as
-- conversation_open stores it (200), a review's delete reason (300), a lifted suspension's reason (500). Where a notice quotes one of
-- them, it cuts it again, through notice_cut. And verification_decide's note (500), stored AND sent whole as the notice's body: 500
-- is the bound of both columns (verification_requests.note and notifications.body), so a mark would make 501, which both refuse;
-- P5's body schema refuses a note over 500, so through the door it never cuts. This file's test names each of these by its text
-- and count, with its reason, and fails on any other cut in a function that writes a notice.
--
-- EVERYTHING ELSE AS INSTALLED. Each writer is the statement pg_get_functiondef gives of the installed function (its last
-- migration's text, held so by this file's test), its body with counted changes (0301's method): the cut expressions alone. Sets,
-- words, dedupe, locks, order, ETL mode, SECURITY DEFINER, owner, search_path and volatility are untouched. plan_stage_photos_set's
-- quarter-hour dedupe compares the body, so a save in the quarter hour after this deploy, on a milestone whose long title was
-- cut the old way, is told once more. The bootstrap's event trigger strips EXECUTE on every CREATE OR REPLACE of a definer, so each
-- grant is restated as installed. CREATE OR REPLACE keeps the function comments.
--
-- A NOTICE IS A MOMENT: those already written keep the words they were written with, and nothing here rewrites them.
--
-- COST. Three regular expressions over at most N + 1 code points, per cut; nothing is read.
--
-- NOT HERE. push_message_job's chat message push (120, «...»): a push, not a notice. The site: phase 2.

-- Up Migration

CREATE FUNCTION notice_cut(p_text text, p_max integer) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = public AS $$
  SELECT CASE WHEN char_length(p_text) <= k.m THEN p_text
         ELSE regexp_replace(CASE WHEN substr(p_text, k.m + 1, 1) ~ ('[' || k.ws || ']') THEN h.head
                                  WHEN char_length(w.word) >= ceil(k.m / 2.0) THEN w.word
                                  ELSE h.head END,
                             '[' || k.ws || '،,؛;:–—(\[«-]+$', '') || '…' END
    FROM (SELECT greatest(p_max, 0) AS m,
                 -- app_trim's set (0339), as a bracket expression's escapes.
                 '\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF' AS ws) k
   CROSS JOIN LATERAL (SELECT left(p_text, k.m) AS head) h
   -- The text before the last run of whitespace inside the first N, ending on a code point that is not whitespace.
   CROSS JOIN LATERAL (SELECT substring(h.head FROM '^(.*[^' || k.ws || '])[' || k.ws || ']') AS word) w
$$;
COMMENT ON FUNCTION notice_cut(text, integer) IS
  '0454: what a notice quotes, cut at a word: unchanged up to p_max code points; past it, the first p_max, back to the last whitespace when that keeps at least half, the trailing whitespace and separators dropped, then «…». At most p_max + 1. Called by every writer that quotes a cut text in a notice.';
REVOKE ALL ON FUNCTION notice_cut(text, integer) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The deals: a proposal, its answer, its withdrawal, its void, and the deletion that voids it
-- -------------------------------------------------------------------------------------------------------------------------------

-- property_deal_propose: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.property_deal_propose(p_property uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); p properties%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_id := NULL;
  -- The ad's row first, and locked: a proposal, an answer, a withdrawal and the owner's edit of the ad queue here.
  SELECT * INTO p FROM properties WHERE id = p_property FOR UPDATE;
  IF NOT FOUND OR p.owner_id <> me THEN outcome := 'unknown'; RETURN; END IF;
  SELECT c.party_low, c.party_high INTO lo, hi FROM conversations c WHERE c.id = p_thread;
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  taker := CASE WHEN lo = me THEN hi ELSE lo END;
  -- ONE ANSWER for "never contacted THIS ad": a person named without a contact row is a stranger the owner cannot pick.
  -- `a.owner_id = me` BINDS the contact to the CALLER as well, so this guard holds ALONE, beside the owner test above (a stranger
  -- holding a thread with a person who did contact the ad would otherwise pass this and close someone else's ad if that test went).
  IF NOT EXISTS (SELECT 1 FROM advert_contacts a
                  WHERE a.kind = 'property' AND a.advert_id = p_property AND a.owner_id = me AND a.other_id = taker) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  IF p.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;
  -- The live set is the VIEW'S, read here and never restated ('reserved' is in it, 0207).
  IF NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p_property) THEN outcome := 'not_live'; RETURN; END IF;
  -- 0440: the person named's account row FOR SHARE before they are read as live. A deletion or a suspension of that account that
  -- is still open holds the row FOR NO KEY UPDATE (0412), which SHARE waits for, so the line below reads what it decided, never the
  -- row before it. Without this, a proposal made in that moment named an account that had left and stayed open (0435's window).
  -- A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;
  IF blocked_between(me, taker) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM property_deals d WHERE d.property_id = p_property AND d.state = 'proposed') THEN
    outcome := 'already_proposed'; RETURN;
  END IF;
  -- 0445: a «لا» no longer bars asking the same person again (owner, 13 Nov 2026: a refusal may be a mistake). What bounds
  -- asking again is the meters below: three a day to one person, whatever they answered.
  -- The meters LAST: a refusal above spent nothing. The pair's first (it is the tighter), then the owner's.
  IF NOT rate_limit_take('deal_propose_pair', me::text || ':' || taker::text, NULL, NULL, 3) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  IF NOT rate_limit_take('deal_propose', me::text, 10, interval '1 hour', 30) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  v_title := left(coalesce(nullif(app_trim(p.title), ''), 'عقارك'), 80);
  INSERT INTO property_deals (property_id, owner_id, taker_id, property_title)
  VALUES (p_property, me, taker, v_title) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'property', p_property);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذا العقار؟',
          'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION property_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_propose(uuid, uuid) TO mokawlon_app;

-- property_deal_answer: 0450's statement; its cuts at 40 (twice) through notice_cut
CREATE OR REPLACE FUNCTION public.property_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's. What this door writes below notices the OWNER, and that insert takes the
  -- owner's account row FOR KEY SHARE; the owner's own deletion (account_delete, 0398) takes `accounts` first and then touches their
  -- ads. A door that held the ad's row while it waited for the account's row met that deletion head-on (40P01, one of the two
  -- killed; measured three runs of three by general's probe, 12 Nov 2026). Taking the account's row first makes the two queue.
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  IF blocked_between(me, d.owner_id) THEN outcome := 'blocked'; RETURN; END IF;
  -- A dead ad can never be confirmed. An ad that left BY TIME changed no row, so no trigger voided this: do it here.
  IF NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = d.property_id) THEN
    UPDATE property_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
    deal_state := 'voided'; outcome := 'voided'; RETURN;
  END IF;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id);
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the close below, finds nothing open to void.
    UPDATE property_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE properties SET deal_status = 'closed' WHERE id = d.property_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ عقارك',
            'أُغلق إعلان «' || notice_cut(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE property_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ العقار',
            'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.property_title, 40) || '». لم يُغلق الإعلان.',
            CASE WHEN v_chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(v_chat, d.property_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION property_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_answer(uuid, boolean) TO mokawlon_app;

-- property_deal_withdraw: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.property_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  SELECT x.property_id INTO v_property FROM property_deals x WHERE x.id = p_deal AND x.owner_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  UPDATE property_deals SET state = 'withdrawn', answered_at = now() WHERE id = d.id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(d.property_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $function$;
REVOKE ALL ON FUNCTION property_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_withdraw(uuid) TO mokawlon_app;

-- trg_properties_void_deals: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.trg_properties_void_deals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE property_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_properties_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- listing_deal_propose: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, OUT outcome text, OUT deal_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); l listings%ROWTYPE; lo uuid; hi uuid; taker uuid; v_title text; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_id := NULL;
  SELECT c.party_low, c.party_high INTO lo, hi FROM conversations c WHERE c.id = p_thread;
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  taker := CASE WHEN lo = me THEN hi ELSE lo END;
  -- ACCOUNTS FIRST: the person told below, then the listing's row (the lock order of every door here).
  -- 0440: FOR SHARE, not FOR KEY SHARE. A deletion or a suspension of that account that is still open holds the row FOR NO KEY
  -- UPDATE (0412), which SHARE waits for and KEY SHARE did not, so every read below sees what it decided, never the row before it.
  -- Without this, a proposal made in that moment named an account that had left and stayed open (0435's window). The door waits
  -- here holding nothing else. A notice to this person (KEY SHARE) does not wait for this lock, nor does another proposal naming them
  -- (SHARE beside SHARE).
  PERFORM 1 FROM accounts WHERE id = taker FOR SHARE;
  SELECT * INTO l FROM listings WHERE id = p_listing FOR UPDATE;
  IF NOT FOUND OR l.owner_id <> me THEN outcome := 'unknown'; RETURN; END IF;
  -- ONE ANSWER for "never contacted THIS listing", bound to the CALLER as the owner of the contact (0396's reasoning).
  IF NOT EXISTS (SELECT 1 FROM advert_contacts a
                  WHERE a.kind = 'listing' AND a.advert_id = p_listing AND a.owner_id = me AND a.other_id = taker) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  IF l.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;
  -- The live set is the VIEW'S, read here and never restated ('reserved' is in it).
  IF NOT EXISTS (SELECT 1 FROM listings_live v WHERE v.id = p_listing) THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(taker) THEN outcome := 'taker_gone'; RETURN; END IF;
  IF blocked_between(me, taker) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.state = 'proposed') THEN
    outcome := 'already_proposed'; RETURN;
  END IF;
  -- 0445: a «لا» no longer bars asking the same person again (owner, 13 Nov 2026: a refusal may be a mistake). What bounds
  -- asking again is the meters below: three a day to one person, whatever they answered.
  -- The meters LAST, and the property's own: a publisher's deal questions are counted together, whatever the advert.
  IF NOT rate_limit_take('deal_propose_pair', me::text || ':' || taker::text, NULL, NULL, 3) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  IF NOT rate_limit_take('deal_propose', me::text, 10, interval '1 hour', 30) THEN
    outcome := 'rate_limited'; RETURN;
  END IF;
  v_title := left(coalesce(nullif(app_trim(l.title), ''), 'سلعتك'), 80);
  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title)
  VALUES (p_listing, me, taker, v_title) RETURNING id INTO deal_id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(me, taker, 'listing', p_listing);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (taker, 'dealProposed', 'هل أخذت هذه السلعة؟',
          'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'proposed';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid) TO mokawlon_app;

-- listing_deal_answer: 0450's statement; its cuts at 40 (twice) through notice_cut
CREATE OR REPLACE FUNCTION public.listing_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  IF blocked_between(me, d.owner_id) THEN outcome := 'blocked'; RETURN; END IF;
  -- A dead listing can never be confirmed. One that left BY TIME changed no row, so no trigger voided this: do it here.
  IF NOT EXISTS (SELECT 1 FROM listings_live v WHERE v.id = d.listing_id) THEN
    UPDATE listing_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
    deal_state := 'voided'; outcome := 'voided'; RETURN;
  END IF;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id);
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the sale below, finds nothing open to void.
    UPDATE listing_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE listings SET deal_status = 'sold' WHERE id = d.listing_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',
            'أُغلق إعلان «' || notice_cut(d.listing_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE listing_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ السلعة',
            'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.listing_title, 40) || '». لم يُغلق الإعلان.',
            CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id), me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;

-- listing_deal_withdraw: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.listing_deal_withdraw(p_deal uuid, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_taker uuid; v_chat uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  SELECT x.listing_id, x.taker_id INTO v_listing, v_taker FROM listing_deals x WHERE x.id = p_deal AND x.owner_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_taker FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  UPDATE listing_deals SET state = 'withdrawn', answered_at = now() WHERE id = d.id;
  -- 0450: the tap opens the chat this deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (d.taker_id, 'system', 'سحب صاحب الإعلان طلب التأكيد',
          'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(d.listing_title, 40) || '».',
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  deal_state := 'withdrawn'; outcome := 'withdrawn';
END $function$;
REVOKE ALL ON FUNCTION listing_deal_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_deal_withdraw(uuid) TO mokawlon_app;

-- trg_listings_void_deals: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.trg_listings_void_deals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 0450: the tap opens the chat each deal is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  WITH voided AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE listing_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat
  )
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.listing_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,
         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_listings_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- account_delete: 0452's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.account_delete(p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subject accounts%ROWTYPE;
BEGIN
  -- Self-service, as before: removing somebody else's account is a suspension.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- `accounts` first, the lock order every account path uses.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- Idempotent: B6 answers {done: true}, and a retry is the ordinary case.
  IF subject.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  -- 0428 (NOTIFY-ALL E): the leaver's own quotes. Each one still pending, on any project, is withdrawn as the contractor's own
  -- withdrawal withdraws it (0307): nothing moves a withdrawn quote, so nobody hires it. The customer of each project where one was
  -- withdrawn is told once, while that quote could have been hired: an open project its customer has not withdrawn, a customer still
  -- here. No name and no actor: whoever withdrew it is gone, and the notice is the system's (0398). It stands before 0398's block: a
  -- hire of one of these quotes either waits for this row and reads 'withdrawn', or was made first, and 0398's hires below read it.
  -- ONE statement: the UPDATE runs to its end whatever the INSERT reads, so in ETL mode (no news) the quotes are withdrawn all the same.
  WITH withdrawn AS (
    UPDATE applications SET status = 'withdrawn', withdrawn_at = now()
     WHERE contractor_id = p_account AND status = 'pending'
    RETURNING request_id)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT r.customer_id, 'applicationUpdate'::notification_type, 'تم سحب أحد العروض',
         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة', 'request'::notification_target, r.id, true
    FROM requests r
    JOIN accounts c ON c.id = r.customer_id AND c.deleted_at IS NULL
   WHERE r.id IN (SELECT request_id FROM withdrawn)
     AND r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account
     AND NOT app_is_etl()
   ORDER BY r.id;

  -- 0435 (NOTIFY-ALL item 12, G2): the proposals waiting for the leaver's «نعم». Each one still open that names the leaver, on a
  -- property or a good, is voided as a void voids it (0396, 0413): nobody is left to answer it, and its ad is free for another
  -- proposal at once. The publisher of each is told once per ad, by the system, and a tap opens the chat: 0398's words for the other
  -- side of a leaver, and no name. A publisher who has left is not told. The leaver as a PUBLISHER is 0434's: the closing UPDATE of
  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.
  -- 0452: the chat is the one the deal is shown in (deal_conversation, as 0450's void triggers read it), whose room says the
  -- leaver is gone (0442); a pair with no chat keeps the ad, the target until 0452.
  -- ONE statement: both UPDATEs run to their end whatever the INSERT reads, so in ETL mode (no news) the proposals are voided all the same.
  WITH voided_properties AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat),
  voided_listings AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, listing_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat),
  voided (owner_id, target_type, target_id, title, chat) AS (
    SELECT owner_id, 'property'::notification_target, property_id, property_title, chat FROM voided_properties
    UNION ALL
    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title, chat FROM voided_listings)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT v.owner_id, 'system'::notification_type, 'أُلغي طلب التأكيد',
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.',
         CASE WHEN v.chat IS NULL THEN v.target_type ELSE 'chat'::notification_target END, coalesce(v.chat, v.target_id), true
    FROM voided v
    JOIN accounts o ON o.id = v.owner_id AND o.deleted_at IS NULL
   WHERE NOT app_is_etl()
   ORDER BY v.target_type, v.target_id;

  -- 0441 (NOTIFY-ALL item 12; the owner, 13 Nov 2026): each case against the leaver that is still open tells its complainant once,
  -- by the system, and a tap opens the case (0375). The complainant is the live account whose phone filed it (0373), never the
  -- leaver. The case does not move. A complainant who leaves tells the respondent nothing (the owner's choice: the register never
  -- says who complained). A case filed in the same moment waits at this account's row (complaint_register, 0441): it is seen
  -- here, or it is filed after this commits, against nobody.
  INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
  SELECT a.id, 'moderation'::notification_type, 'تحديث على الشكوى ' || chr(8294) || c.case_number || chr(8297),
         'لم يعد الحساب الذي قدّمت الشكوى بحقه متاحًا على المنصة، والشكوى ما زالت قائمة.', true, 'complaint'::notification_place, c.id
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status AND s.is_open
    JOIN accounts a ON a.phone = c.complainant_phone AND a.deleted_at IS NULL AND a.id <> p_account
   WHERE c.against_id = p_account
     AND NOT app_is_etl()
   ORDER BY c.id;

  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told, in this transaction, BEFORE the projects are closed, because the
  -- quotes are read as they stand now. The retry above has returned already, so it tells nobody twice. The loader writes
  -- history, not news (0393, 0301): in ETL mode none of this runs, and the projects are closed all the same.
  IF NOT app_is_etl() THEN
    -- The account is locked above; its open projects are locked now, in id order, so a door that locks a project (a decision,
    -- a reopen) waits for this one and then finds it closed, and the set told is the set closed.
    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- «عروضي» (0452: `myOffers`, 0451), the contractor's own quotes, where each stays listed: the project is hidden from them now.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,
           'myOffers'::notification_place, true
      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
              FROM applications o
              JOIN requests r ON r.id = o.request_id
              JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
             WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
               AND o.status = 'pending' AND o.contractor_id <> p_account
             GROUP BY o.contractor_id) q;
    -- And the other side of each live hire, in the words a suspension uses too.
    PERFORM account_away_tells_hires(p_account);
  END IF;

  UPDATE requests SET status = 'closed'
   WHERE customer_id = p_account AND status = 'open';

  UPDATE sessions SET revoked_at = now(), revoked_reason = 'deleted'
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE push_tokens SET dead_at = now(), dead_reason = 'account deleted'
   WHERE account_id = p_account AND dead_at IS NULL;

  UPDATE moderators SET revoked_at = now()
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE accounts SET deleted_at = now(), updated_at = now()
   WHERE id = p_account;
END $function$;
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The ratings: a deal's rating and its reply, and the reply to a contractor's review
-- -------------------------------------------------------------------------------------------------------------------------------

-- property_review_write: 0410's statement; its cut at 40 through notice_cut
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
  -- The rated owner is told, without the stars or the name, and the tap opens their ratings page (0409).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'propertyRated', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || notice_cut(d.property_title, 40) || '».',
          'ratings', me, false);
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- property_review_reply: 0450's statement; its cuts at 40, 60 through notice_cut
CREATE OR REPLACE FUNCTION public.property_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text; v_chat uuid;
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
  -- 0450: the tap opens the chat the deal rated is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(r.subject_id, r.rater_id, 'property', r.property_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- listing_review_write: 0413's statement; its cut at 40 through notice_cut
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
  -- The rated publisher is told, without the stars or the name, and the tap opens their ratings page (0409).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'newRating', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || notice_cut(d.listing_title, 40) || '».',
          'ratings', me, false);
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;

-- listing_review_reply: 0450's statement; its cuts at 40, 60 through notice_cut
CREATE OR REPLACE FUNCTION public.listing_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamp with time zone)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r listing_reviews%ROWTYPE; v_text text; v_name text; v_rater uuid; v_chat uuid;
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
  -- 0450: the tap opens the chat the deal rated is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.
  v_chat := deal_conversation(r.subject_id, r.rater_id, 'listing', r.listing_id);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          notice_cut(v_name, 40) || ': ' || notice_cut(v_text, 60),
          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,
          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);
  outcome := 'replied';
END $function$;
REVOKE ALL ON FUNCTION listing_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_reply(uuid, text) TO mokawlon_app;

-- review_reply: 0339's statement; its cut at 60 through notice_cut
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
  IF app_is_etl() THEN RETURN at_; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          my_name || ': ' || notice_cut(text_, 60),
          'worker', r.subject_id, me, false);
  RETURN at_;
END $function$;
REVOKE ALL ON FUNCTION review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_reply(uuid, text) TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The moderators' decisions on a property, a good, an announcement and a project
-- -------------------------------------------------------------------------------------------------------------------------------

-- property_review: 0420's statement; its cuts at 40 (twice), 30, 80 through notice_cut
CREATE OR REPLACE FUNCTION public.property_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 60)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ properties%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        after_ properties%ROWTYPE; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0249).
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT (0080, 0249): `now() + NULL` is NULL, and a NULL `expires_at`
  -- means «never expires». On this board it is also the licence window.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is the SAME predicate the queue uses (0249).
  SELECT * INTO row_ FROM properties WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: an advertisement retired for its licence is switched back on by the approval once the licence is complete
  -- and current — `trg_properties_publish`'s own question, so this never trips its refusal. The trigger then clears
  -- the retirement columns, as it does at any switch-on.
  -- 0361: and one whose RUN had ended (the OLD `expires_at` <= now(); the SET list reads the row as it was), as
  -- listing_review does: a pause left over from a run that has ended does not carry into the next one.
  UPDATE properties
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         -- 0362: an ended run's pause whose switch-on the licence blocks is marked as the licence sweep marks a
         -- retirement, so the approval after the licence is fixed switches it on by 0350's path.
         licence_retired_at = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                   THEN now() ELSE licence_retired_at END,
         licence_retired_expiry = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                       THEN ad_license_expiry ELSE licence_retired_expiry END,
         is_active = CASE WHEN p_status = 'approved' AND NOT is_active
                               AND (licence_retired_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= now()))
                               AND (offer_group = 'wanted'
                                    OR (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                  advertiser_role, fal_license_number)
                                        AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING * INTO after_;

  -- A moderator deciding on their own advertisement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns an advertisement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349). Otherwise the licence first: an advertisement
    -- whose licence is incomplete or lapsed cannot be switched on, so it is also off, and the switch is not its remedy.
    SELECT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك العقاري';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن في قسم العقارات';
    ELSE
      title_ := 'تم اعتماد إعلانك العقاري';
      IF after_.offer_group <> 'wanted'
         AND (NOT property_licence_complete(after_.ad_license_number, after_.ad_license_expiry,
                                            after_.advertiser_role, after_.fal_license_number)
              OR after_.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. '
                 || 'حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر';
      ELSIF after_.is_active IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := notice_cut(row_.title, 30);
    body_ := 'إعلانك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := notice_cut(row_.title, 40);
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'property', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- listing_review: 0420's statement; its cuts at 40 (twice), 30, 80 through notice_cut
CREATE OR REPLACE FUNCTION public.listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 90)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ listings%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        active_ boolean; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0243): `IF p_status = 'approved'` is NULL when the status is NULL.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A caller passing NULL explicitly is different from one omitting the argument, and the
  -- run window is what decides when the advert leaves the board.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'a run of at least one day' USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is 0244's, the SAME predicate the queue uses.
  SELECT * INTO row_ FROM listings WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: the SET list reads the row as it was, so `expires_at` on the right is the run being replaced. Its end is
  -- what the sweep switched off; the approval's new run switches it back on.
  UPDATE listings
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         is_active = CASE WHEN p_status = 'approved' AND expires_at IS NOT NULL AND expires_at <= now()
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING is_active INTO active_;

  -- A moderator deciding on their own listing is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns a listing to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349): looked up in the view the board reads.
    SELECT EXISTS (SELECT 1 FROM listings_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر عرضك في السوق';
      body_ := 'عرضك "' || excerpt || '" ظاهر الآن في سوق المواد والمعدات';
    ELSE
      title_ := 'تم اعتماد عرضك';
      IF active_ IS NOT TRUE THEN
        body_ := 'عرضك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتاً. أعد تشغيله ليظهر في سوق المواد والمعدات';
      ELSE
        body_ := 'عرضك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر عرضك';
    excerpt := notice_cut(row_.title, 30);
    body_ := 'عرضك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر عرضك';
    excerpt := notice_cut(row_.title, 40);
    body_ := 'عرضك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'listing', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- ad_review: 0420's statement; its cuts at 40 (twice), 30, 80 through notice_cut
CREATE OR REPLACE FUNCTION public.ad_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 30)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ sponsored_ads%ROWTYPE; note_ text; excerpt text; body_ text;
        title_ text; ends_ timestamptz; active_ boolean; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE, and the schema audit refuses a guard that
  -- compares one without saying what NULL means.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT: `make_interval(days => NULL)` is NULL and
  -- `now() + NULL` is NULL, and a NULL `expires_at` means «never expires». 0100 recorded this
  -- and the check is kept verbatim.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- The SAME predicate the queue uses: a moderator may only act on what the queue would show
  -- them. Without it a withdrawn announcement could be approved and its publisher told it was
  -- published.
  SELECT * INTO row_ FROM sponsored_ads WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- No such announcement, or one its publisher has withdrawn. The route answers 404 rather
  -- than reporting a decision nobody made.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  UPDATE sponsored_ads
     SET status = p_status, review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- 0253's COALESCE again (0349). No run held — a first approval, or a renewal (ad_renew) — gets a fresh one;
         -- a run still going is kept, so a moderator cannot extend what a publisher was sold; and a run that has
         -- ENDED is kept ended, because approving an edit never restarts it (owner, 30 Oct 2026). 0255 gave the ended
         -- one a fresh run, and the sweep had already switched it off.
         expires_at = CASE WHEN p_status = 'approved'
                           THEN coalesce(expires_at, now() + make_interval(days => p_run_days))
                           ELSE expires_at END
   WHERE id = p_id
   RETURNING expires_at, is_active INTO ends_, active_;

  -- A moderator deciding on their own announcement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns an announcement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0255's invariant, by construction): the row is looked up in the
    -- view the strip reads, after the decision, so the notice and the board cannot disagree about what "showing"
    -- means. Otherwise the reason, from the view's conditions an approved, undeleted row can fail — the run's end
    -- first, since the sweep has paused every ended row.
    SELECT EXISTS (SELECT 1 FROM sponsored_ads_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك المموّل';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن أعلى الصفحة الرئيسية';
    ELSE
      title_ := 'تم اعتماد إعلانك المموّل';
      IF ends_ IS NOT NULL AND ends_ <= now() THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد';
      ELSIF active_ IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر أعلى الصفحة الرئيسية';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := notice_cut(row_.title, 30);
    body_ := 'إعلانك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := notice_cut(row_.title, 40);
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.publisher_id, 'moderation', title_, body_, 'sponsoredAd', p_id, nullif(me, row_.publisher_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- request_review: 0420's statement; its cuts at 40, 30, 80, 30, 30 through notice_cut
CREATE OR REPLACE FUNCTION public.request_review(p_id uuid, p_status request_status, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); r requests%ROWTYPE; note_ text; excerpt text; body_ text;
  first_publication boolean; place text; announced int; rest int; first_trade text; fitted uuid[];
BEGIN
  IF NOT app_is_moderator() THEN
    -- Not «moderators only»: three sibling doors raise those exact words UNNAMED, and their
    -- tests match the words — a named raise with the same message would make those matchers
    -- a denylist over a name (the matcher gate). Different words, and a name.
    RAISE EXCEPTION 'a decision is a moderator''s, in an elevated session'
      USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- EVERY PARAMETER IS NULLABLE (0243): `p_status NOT IN (...)` is NULL for a NULL status and
  -- the old guard let it through to a 23502 on the UPDATE. `pending` is not a decision.
  IF p_id IS NULL OR p_status IS NULL OR p_status NOT IN ('open', 'rejected') THEN
    RAISE EXCEPTION 'a review opens a project or refuses it'
      USING ERRCODE = '22023', CONSTRAINT = 'decision_required';
  END IF;
  -- The project first and locked (0223). `deleted_at IS NULL` is the queue's own predicate:
  -- a moderator may act only on what the queue would show them (0243's lesson) — a withdrawn
  -- project is not published and its customer is not told it was.
  SELECT * INTO r FROM requests
   WHERE id = p_id AND deleted_at IS NULL AND status IN ('pending', 'open', 'rejected')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no project awaiting review here'
      USING ERRCODE = '23503', CONSTRAINT = 'request_reviewable';
  END IF;

  first_publication := p_status = 'open' AND r.published_at IS NULL;
  note_ := CASE WHEN p_status = 'rejected' THEN left(btrim(coalesce(p_note, '')), 500) ELSE '' END;
  UPDATE requests
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- `open` requires it (requests_check4), and it is the moment the project became
         -- visible rather than the moment it was written. Set once.
         published_at = CASE WHEN p_status = 'open' THEN coalesce(published_at, now()) ELSE published_at END
   WHERE id = p_id;

  excerpt := notice_cut(r.details, 40);
  -- The customer, the moderator too when the project is their own (0420; the owner, 12 Nov 2026: «send notifation»): 0243 left
  -- them out. A notice never names its receiver as its actor (notifications_check): then none.
  IF p_status = 'open' THEN
    body_ := 'مشروعك "' || excerpt || '" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا';
  ELSIF note_ <> '' THEN
    excerpt := notice_cut(r.details, 30);
    body_ := 'مشروعك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    body_ := 'مشروعك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.customer_id, 'moderation',
          CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
          body_, 'request', p_id, nullif(me, r.customer_id), true);

  -- 0400 (NOTIFY-ALL D4): a project turned out of view, or put back into it, tells the contractors whose quote is waiting on it:
  -- a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the
  -- moderator. Turned out, it opens nothing: row security hides a rejected project from them (0309), so a page named here
  -- would be one that is not there. Put back (it was published once, so this is no first publication and the announcement
  -- below does not run for it), it opens the project.
  IF (r.status = 'open' AND p_status = 'rejected')
     OR (r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL) THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_status = 'open' THEN 'request'::notification_target END,
           CASE WHEN p_status = 'open' THEN p_id END,
           true
      FROM applications o
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE o.request_id = p_id AND o.status = 'pending' AND o.contractor_id <> me;
  END IF;

  IF NOT first_publication THEN RETURN 0; END IF;

  -- THE ANNOUNCEMENT. The place is the city's name, or the region's when the project names
  -- a region (the picker offers both; `cities` holds both, `is_region` telling them apart).
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  WITH told AS (
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT m.account_id, 'matchingProject', 'مشروع جديد يناسب تخصصك',
         'تم نشر مشروع "' || notice_cut(m.label, 30) || '"'
           || CASE WHEN place IS NULL THEN '' ELSE ' في ' || place END
           || CASE WHEN coalesce(r.budget_max, 0) > 0
                   THEN ' بميزانية حتى ' || to_char(round(r.budget_max), 'FM999,999,999,999') || ' ريال'
                   ELSE '' END
           || '. قدّم عرضك الآن',
         'request', p_id, r.customer_id, true
    FROM (
      -- Each contractor once, credited to the FIRST of the project's trades that matched.
      SELECT DISTINCT ON (x.account_id) x.account_id, x.trade_ordinal, x.label, x.joined_at
        FROM (
          SELECT ct.account_id, rt.ordinal AS trade_ordinal, t.label, a.created_at AS joined_at,
                 -- The twelve NEWEST per trade, as `orderBy('date','desc').limit(12)`.
                 row_number() OVER (PARTITION BY rt.trade_id ORDER BY a.created_at DESC, a.id) AS nth
            FROM request_trades rt
            JOIN trades t ON t.id = rt.trade_id
            JOIN contractor_trades ct ON ct.trade_id = rt.trade_id
            JOIN accounts a ON a.id = ct.account_id
            JOIN contractor_profiles cp ON cp.account_id = a.id
            LEFT JOIN cities ac ON ac.id = a.city_id
            LEFT JOIN cities rc ON rc.id = r.city_id
           WHERE rt.request_id = p_id
             AND rt.trade_id IN (SELECT trade_id FROM request_trades
                                  WHERE request_id = p_id ORDER BY ordinal LIMIT 5)
             AND a.id <> r.customer_id
             AND cp.is_available
             AND account_is_live(a.id)
             -- Read directly, not through `blocked_between`: that helper answers only a
             -- caller who is one of the pair (it would be a probe otherwise), and the caller
             -- here is the moderator. A definer reads the table past the row policy.
             AND NOT EXISTS (SELECT 1 FROM blocks b
                              WHERE (b.blocker_id = a.id AND b.blocked_id = r.customer_id)
                                 OR (b.blocker_id = r.customer_id AND b.blocked_id = a.id))
             -- No place on the project: everyone. A city: that city. A region: its cities.
             AND (r.city_id IS NULL
                  OR a.city_id = r.city_id
                  OR (rc.is_region AND ac.region_id = rc.region_id))
        ) x
       WHERE x.nth <= 12
       ORDER BY x.account_id, x.trade_ordinal
    ) m
   ORDER BY m.trade_ordinal, m.joined_at DESC, m.account_id
   LIMIT 25
  RETURNING account_id)
  -- The first tier's recipients (at most 25), kept: the second tier leaves them out by this list, and
  -- the count is the caller's positive evidence that the announcement ran, since the app role
  -- cannot read anybody else's notifications to count them.
  SELECT coalesce(array_agg(account_id), ARRAY[]::uuid[]) INTO fitted FROM told;
  announced := cardinality(fitted);

  -- EVERY OTHER CONTRACTOR (owner, 10 Nov 2026, first-hand: "if any user published a job or a project
  -- you have to notify all the contractors about it too"). The fan-out above tells the best fits that
  -- the project suits their trade; this tells everyone else on the platform that a project is new,
  -- whatever their trade and wherever they are. Same type, `matchingProject`, so the one existing
  -- switch («مشاريع جديدة») still mutes both, in the app and on the site, and the push is the same
  -- push: the worker sends it and the inbox keeps it. Different words, because «يناسب تخصصك» would
  -- be untrue of a plumber told about a wall.
  --
  -- Who: a contractor profile that is available (their own «not taking work» switch is respected, as
  -- above), live, not the customer, no block either way with the customer — and not already told by
  -- the statement above, by the list it returned (`fitted`, at most 25 ids), so nobody hears of one
  -- project twice. It is a list and not a probe of `notifications`: a probe reads each contractor's
  -- inbox, and an approval would then get slower with every notification ever sent (measured, 10 Nov:
  -- the probe was the one part of this statement whose cost depended on the size of that table). No place filter and no page: that is what "all" means.
  -- `announced` is the total of both, the caller's positive evidence that the announcement ran.
  SELECT t.label INTO first_trade
    FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
   WHERE rt.request_id = p_id ORDER BY rt.ordinal LIMIT 1;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT cp.account_id, 'matchingProject', 'مشروع جديد على منصة مقاولون',
         'تم نشر مشروع "'
           || notice_cut(coalesce(first_trade, excerpt), 30) || '"'
           || CASE WHEN place IS NULL THEN '' ELSE ' في ' || place END
           || CASE WHEN coalesce(r.budget_max, 0) > 0
                   THEN ' بميزانية حتى ' || to_char(round(r.budget_max), 'FM999,999,999,999') || ' ريال'
                   ELSE '' END
           || '. اطّلع عليه وقدّم عرضك',
         'request', p_id, r.customer_id, true
    FROM contractor_profiles cp
    JOIN accounts a ON a.id = cp.account_id
   WHERE cp.is_available
     AND a.id <> r.customer_id
     AND account_is_live(a.id)
     AND NOT EXISTS (SELECT 1 FROM blocks b
                      WHERE (b.blocker_id = a.id AND b.blocked_id = r.customer_id)
                         OR (b.blocker_id = r.customer_id AND b.blocked_id = a.id))
     AND a.id <> ALL (fitted);
  GET DIAGNOSTICS rest = ROW_COUNT;
  RETURN announced + rest;
END $function$;
REVOKE ALL ON FUNCTION request_review(uuid, request_status, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_review(uuid, request_status, text) TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- A project and its schedule: an invitation, a milestone's moves and pictures, a close refused
-- -------------------------------------------------------------------------------------------------------------------------------

-- request_invite: 0345's statement; its cut at 50 through notice_cut
CREATE OR REPLACE FUNCTION public.request_invite(p_request uuid, p_contractor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); r requests%ROWTYPE; my_name text; place text; summary text;
BEGIN
  IF app_is_etl() THEN RETURN false; END IF;
  SELECT * INTO r FROM requests WHERE id = p_request;
  -- ONE ANSWER for not-yours, not-there and withdrawn, and for a caller with no session, who owns nothing.
  IF NOT FOUND OR me IS NULL OR r.customer_id IS DISTINCT FROM me OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  IF p_contractor IS NOT DISTINCT FROM me THEN
    RAISE EXCEPTION 'a customer does not invite themself' USING ERRCODE = '23514', CONSTRAINT = 'invitation_not_self';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN
    RAISE EXCEPTION 'no such contractor' USING ERRCODE = '23503', CONSTRAINT = 'invitation_contractor_shown';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('request_invite ' || p_request::text || ' ' || p_contractor::text, 0));
  -- Invited already: false, and nothing spent.
  IF EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = p_request AND i.contractor_id = p_contractor) THEN
    RETURN false;
  END IF;
  IF NOT rate_limit_take('invitation', me::text, 10, interval '1 hour', 30) THEN
    RAISE EXCEPTION 'too many invitations' USING ERRCODE = '54000', CONSTRAINT = 'invitation_metered';
  END IF;
  -- The pair's lock above makes a second ask wait and then answer false at the check; the key refuses a duplicate outright
  -- rather than passing over it, should anything ever write the table but this door.
  INSERT INTO request_invitations (request_id, contractor_id) VALUES (p_request, p_contractor);
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  summary := app_trim(r.details);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'serviceRequested', 'دعوة لتقديم عرض',
          'دعاك ' || coalesce(my_name, 'أحد المستخدمين') || ' لتقديم عرض على مشروع'
            || CASE WHEN nullif(app_trim(place), '') IS NULL THEN '' ELSE ' في ' || app_trim(place) END
            || ': ' || notice_cut(summary, 50),
          'request', p_request, me, false);
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION request_invite(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_invite(uuid, uuid) TO mokawlon_app;

-- plan_stage_move: 0387's statement; its cuts at 40, 280 through notice_cut
CREATE OR REPLACE FUNCTION public.plan_stage_move(p_stage uuid, p_next stage_status, p_note text DEFAULT NULL::text, p_photos text[] DEFAULT NULL::text[])
 RETURNS stage_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n int; role_ party_role; s plan_stages%ROWTYPE; p project_plans%ROWTYPE; customer uuid; excerpt text; moved_note text;
BEGIN
  IF p_stage IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a move needs a milestone and a status' USING ERRCODE = '22023', CONSTRAINT = 'move_required';
  END IF;
  -- PHOTOGRAPHS GO THROUGH `plan_stage_photos_set` (0268): checked uploads, not addresses. The
  -- loader keeps this path for a legacy stage's Firebase addresses.
  IF p_photos IS NOT NULL AND NOT app_is_etl() THEN
    RAISE EXCEPTION 'a milestone''s photographs are attached through plan_stage_photos_set, as checked uploads'
      USING ERRCODE = '42501', CONSTRAINT = 'photos_by_door';
  END IF;
  SELECT * INTO s FROM plan_stages WHERE id = p_stage;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to this project may move a milestone'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_party';
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such milestone' USING ERRCODE = '23503', CONSTRAINT = 'stage_missing';
  END IF;
  -- E7 (0385): FOR UPDATE, the plan before the milestone — the order plan_save_structure and plan_close take them in —
  -- so a start and plan_close_ask cannot both pass on what the other had not yet written.
  SELECT * INTO p FROM project_plans WHERE request_id = s.plan_id FOR UPDATE;
  IF NOT app_is_etl() AND p.close_asked_at IS NOT NULL THEN
    RAISE EXCEPTION 'the customer asked to close this schedule; the contractor answers that first'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_close_asked';
  END IF;
  IF NOT app_is_etl() AND p_next = 'inProgress' AND s.status = 'pending'
     AND p.accepted_by_contractor_at IS NULL THEN
    RAISE EXCEPTION 'the payment schedule is accepted before a milestone starts'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_unaccepted';
  END IF;
  -- Nothing of the handover moves on a finished project (0060, `mokawlon-2f`); G6: its additions do.
  IF NOT app_is_etl() AND NOT s.after_handover
     AND (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_finished';
  END IF;

  UPDATE plan_stages
     SET status = p_next,
         note = coalesce(left(regexp_replace(app_trim(p_note), '\s+', ' ', 'g'), 280), note)
   WHERE id = p_stage;

  IF p_photos IS NOT NULL THEN
    -- The loader's path only (above). Six slots, https addresses, appended after what is there.
    SELECT coalesce(max(ordinal), 0) INTO n FROM plan_stage_photos WHERE stage_id = p_stage;
    IF n + coalesce(array_length(p_photos, 1), 0) > 6 THEN
      RAISE EXCEPTION 'a milestone carries six photographs, and this one already has %', n
        USING ERRCODE = '23514', CONSTRAINT = 'photos_full';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(p_photos) u
                WHERE u IS NULL OR u !~ '^https://' OR length(u) NOT BETWEEN 1 AND 800) THEN
      RAISE EXCEPTION 'a milestone photograph is an https address' USING ERRCODE = '23514', CONSTRAINT = 'photo_https';
    END IF;
    INSERT INTO plan_stage_photos (stage_id, ordinal, url, added_by)
    SELECT p_stage, (n + o)::smallint, u, app_account_id()
      FROM unnest(p_photos) WITH ORDINALITY AS a(u, o);
  END IF;

  IF app_is_etl() OR s.status = p_next THEN RETURN p_next; END IF;
  excerpt := notice_cut(s.title, 40);
  IF p_next = 'submitted' THEN
    SELECT r.customer_id INTO customer FROM requests r WHERE r.id = s.plan_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'مرحلة بانتظار الاعتماد',
            'أنهى المقاول مرحلة "' || excerpt || '" وبانتظار اعتمادك', 'request', s.plan_id, app_account_id(), false);
  ELSIF p_next IN ('approved', 'paid') THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested',
            CASE WHEN p_next = 'approved' THEN 'تم اعتماد المرحلة' ELSE 'تم تأكيد السداد' END,
            CASE WHEN p_next = 'approved' THEN 'اعتمد العميل مرحلة "' || excerpt || '"'
                 ELSE 'أكد العميل سداد دفعة مرحلة "' || excerpt || '"' END,
            'request', s.plan_id, app_account_id(), false);
  -- 0387: the two moves that told nobody. The contractor starts a milestone: the customer is told.
  ELSIF p_next = 'inProgress' AND s.status = 'pending' THEN
    SELECT r.customer_id INTO customer FROM requests r WHERE r.id = s.plan_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'بدأ تنفيذ مرحلة',
            'بدأ المقاول تنفيذ مرحلة "' || excerpt || '"', 'request', s.plan_id, app_account_id(), false);
  -- The customer sends a submitted milestone back («لم تكتمل بعد»): the contractor is told, with what this move's note
  -- says is missing. This move's note only: one left unchanged is the contractor's own «ماذا أنجزت؟», not the answer.
  ELSIF p_next = 'inProgress' AND s.status = 'submitted' THEN
    moved_note := nullif(notice_cut(regexp_replace(app_trim(p_note), '\s+', ' ', 'g'), 280), '');
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested', 'المرحلة لم تكتمل بعد',
            'أعاد العميل مرحلة "' || excerpt || '" لاستكمالها' || coalesce('. ما ينقص: ' || moved_note, ''),
            'request', s.plan_id, app_account_id(), false);
  END IF;
  RETURN p_next;
END $function$;
REVOKE ALL ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) TO mokawlon_app;

-- plan_stage_photos_set: 0381's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_stage IS NULL OR p_uploads IS NULL THEN
    RAISE EXCEPTION 'a milestone and a list of pictures are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  IF cardinality(p_uploads) > 6 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The milestone, and the caller's role on its plan. Not a party, or no such milestone: ONE
  -- answer, so this cannot be asked whose a milestone is.
  SELECT * INTO s FROM plan_stages WHERE id = p_stage FOR UPDATE;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF role_ IS NULL THEN outcome := 'unknown'; RETURN; END IF;
  -- Evidence is the contractor's claim (0060, `attachStagePhotos`): a customer who could write
  -- it could manufacture proof of work they then approved.
  IF role_ <> 'contractor' THEN outcome := 'not_the_contractor'; RETURN; END IF;
  -- A finished project's schedule is a record (0060, owner decision U).
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' AND NOT s.after_handover THEN
    outcome := 'finished'; RETURN;
  END IF;
  -- So is a milestone the customer approved or paid on (0314): the photographs they accepted it on
  -- are what a dispute about it will look at, and the contractor can no longer replace or remove them.
  IF s.status IN ('approved', 'paid') THEN outcome := 'evidence_frozen'; RETURN; END IF;
  IF cardinality(p_uploads) <> cardinality(ARRAY(SELECT DISTINCT unnest(p_uploads))) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every picture checked BEFORE anything is written: mine, evidence, completed, not let go.
  IF EXISTS (
    SELECT 1 FROM unnest(p_uploads) AS want(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want.id AND u.account_id = me AND u.kind = 'stage_evidence'
          AND u.completed_at IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM plan_stage_photos i WHERE i.stage_id = p_stage AND i.upload_id IS NOT NULL);
  DELETE FROM plan_stage_photos WHERE stage_id = p_stage;
  -- `url` carries the object KEY: a private object has no address until the API signs one.
  INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by)
  SELECT p_stage, w.n::smallint, u.object_key, u.id, me
    FROM unnest(p_uploads) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
  -- NOTIFY-ALL B4 (0376): the customer is told of new proof on a milestone — once a quarter hour per milestone (its
  -- title is in the body), so a contractor arranging six pictures in six saves is one notice, and a second milestone's
  -- pictures are their own. A save that leaves none is not proof added. (`photos` is this door's own count, set just
  -- above; NULL would be no pictures.)
  IF photos IS NOT NULL AND photos > 0 THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT r.customer_id, 'serviceRequested', 'صور جديدة لمرحلة في مشروعك', t.body, 'request', s.plan_id, me, false
      FROM requests r,
           (SELECT 'أضاف المقاول صورًا لمرحلة "' || notice_cut(s.title, 40) || '".' AS body) t
     WHERE r.id = s.plan_id AND r.customer_id <> me
       AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'صور جديدة لمرحلة في مشروعك'
                        AND n.body = t.body AND n.target_id = s.plan_id AND n.created_at > now() - interval '15 minutes');
  END IF;
END $function$;
REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;

-- plan_close_answer: 0386's statement; its cut at 300 through notice_cut
CREATE OR REPLACE FUNCTION public.plan_close_answer(p_plan uuid, p_agree boolean, p_reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p project_plans%ROWTYPE; customer uuid; role_ party_role := plan_role_of(p_plan);
        -- One line, trimmed of what either client trims (0339's app_trim), capped; nothing left is no reason.
        reason_ text := nullif(notice_cut(app_trim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), 300), '');
BEGIN
  IF p_plan IS NULL OR p_agree IS NULL THEN
    RAISE EXCEPTION 'an answer needs a schedule and a yes or a no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- plan_role_of's contractor needs a live engagement (0306): an un-hired contractor answers nothing.
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF role_ IS DISTINCT FROM 'contractor' THEN
    RAISE EXCEPTION 'an ask to close the schedule is answered by its contractor'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_contractor';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  -- The customer took it back while the contractor's page was open.
  IF p.close_asked_at IS NULL THEN
    RAISE EXCEPTION 'nobody asks to close this schedule now' USING ERRCODE = '23514', CONSTRAINT = 'close_not_asked';
  END IF;
  SELECT r.customer_id INTO customer FROM requests r WHERE r.id = p_plan;
  IF p_agree THEN
    -- A reason is a refusal's: an agreement that sends one is a client confused about what it is saying.
    IF reason_ IS NOT NULL THEN
      RAISE EXCEPTION 'a reason goes with a refusal, not an agreement' USING ERRCODE = '22023', CONSTRAINT = 'reason_on_refusal';
    END IF;
    -- plan_close's own rule for what may go: nothing started. A move cannot start while the ask stands, so this holds
    -- through the doors; the check is for a schedule written around them.
    IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
      RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
        USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
    END IF;
    DELETE FROM project_plans WHERE request_id = p_plan;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'حُذفت خطة الدفعات', 'وافق المقاول على حذف خطة الدفعات.',
            'request', p_plan, app_account_id(), false);
    RETURN true;
  END IF;
  -- "otherwise it should be the same": the ask goes, and nothing else on the schedule moves.
  UPDATE project_plans SET close_asked_at = NULL WHERE request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (customer, 'serviceRequested', 'رُفض طلب حذف الخطة',
          'رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي' || coalesce('. السبب: ' || reason_, ''),
          'request', p_plan, app_account_id(), false);
  RETURN false;
END $function$;
REVOKE ALL ON FUNCTION plan_close_answer(uuid, boolean, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close_answer(uuid, boolean, text) TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The favourites
-- -------------------------------------------------------------------------------------------------------------------------------

-- trg_saved_advert_tells_owner: 0378's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.trg_saved_advert_tells_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
         'حفظ أحد المستخدمين "' || coalesce(notice_cut(v_title, 40), '') || '" في المفضلة.',
         v_points, v_target, NEW.account_id, false
    FROM accounts a WHERE a.id = v_owner AND a.deleted_at IS NULL;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_saved_advert_tells_owner() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- trg_saved_person_or_project_tells_owner: 0393's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.trg_saved_person_or_project_tells_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    v_body := 'حفظ أحد المقاولين مشروع "' || coalesce(notice_cut(v_detail, 40), '') || '" في المفضلة.';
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
END $function$;
REVOKE ALL ON FUNCTION trg_saved_person_or_project_tells_owner() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- A chat closed or opened again with its advert
-- -------------------------------------------------------------------------------------------------------------------------------

-- advert_chats_sync: 0450's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.advert_chats_sync(p_kind text, p_advert uuid, p_tell boolean DEFAULT NULL::boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; owner_ uuid; owner_left boolean; since_now uuid; marked integer;
BEGIN
  IF p_kind IS NULL OR p_advert IS NULL OR p_kind NOT IN ('property', 'listing', 'request') THEN RETURN 0; END IF;
  SELECT * INTO c FROM advert_closure(p_kind, p_advert);
  owner_ := CASE p_kind
              WHEN 'property' THEN (SELECT p.owner_id FROM properties p WHERE p.id = p_advert)
              WHEN 'listing'  THEN (SELECT l.owner_id FROM listings l WHERE l.id = p_advert)
              WHEN 'request'  THEN (SELECT q.customer_id FROM requests q WHERE q.id = p_advert)
            END;
  -- The leaver rule (0442): read here, at COMMIT, after account_delete has marked the account.
  owner_left := EXISTS (SELECT 1 FROM accounts o WHERE o.id = owner_ AND o.deleted_at IS NOT NULL);
  -- The smallest id a notice written in this transaction can carry (uuidv7: its first 48 bits are the millisecond it was made, at or
  -- after now()), so "already told in this transaction" reads that person's newest notices through notifications_inbox, not all.
  since_now := (lpad(to_hex(floor(extract(epoch FROM now()) * 1000)::bigint), 12, '0') || repeat('0', 20))::uuid;
  WITH want AS (
    SELECT v.id, v.closed_as AS was,
           CASE WHEN NOT c.closed THEN NULL
                WHEN v.party_low = c.agreed_low AND v.party_high = c.agreed_high THEN 'agreed'
                ELSE 'readOnly' END AS now_as
      FROM conversations v
     WHERE v.advert_kind = p_kind AND v.advert_id = p_advert
  ), changed AS (
    UPDATE conversations x
       SET closed_as = w.now_as,
           closed_at = CASE WHEN w.now_as IS NULL THEN NULL ELSE coalesce(x.closed_at, c.since, now()) END
      FROM want w
     WHERE x.id = w.id AND x.closed_as IS DISTINCT FROM w.now_as
    RETURNING x.id, x.party_low, x.party_high, x.project_summary, w.now_as
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT t.who, 'system'::notification_type,
           CASE WHEN t.now_as IS NULL
                THEN CASE WHEN p_kind = 'request' THEN 'أُعيد فتح المشروع' ELSE 'أُعيد فتح الإعلان' END
                ELSE CASE WHEN p_kind = 'request' THEN 'تم إغلاق المشروع' ELSE 'تم إغلاق الإعلان' END END,
           CASE WHEN p_kind = 'request' THEN 'المشروع' ELSE 'الإعلان' END
             || CASE WHEN t.label = '' THEN '' ELSE ' «' || t.label || '»' END
             || CASE WHEN t.now_as IS NULL THEN ' الذي تواصلت بشأنه متاح من جديد، ويمكنك متابعة المحادثة.'
                     ELSE ' الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.' END,
           -- 0450: the chat it changed, closed or open again (until 0450 the chats page, on «مغلقة» for a close).
           'chat'::notification_target, t.id,
           true
      FROM (SELECT CASE WHEN ch.party_low = owner_ THEN ch.party_high WHEN ch.party_high = owner_ THEN ch.party_low END AS who,
                   ch.id, ch.party_low, ch.party_high, ch.now_as,
                   coalesce(notice_cut(app_trim(regexp_replace(ch.project_summary, '[[:space:]]+', ' ', 'g')), 40), '') AS label
              FROM changed ch
             -- Into 'agreed': the pair's own agreement told them.
             WHERE ch.now_as IS DISTINCT FROM 'agreed') t
      JOIN accounts a ON a.id = t.who AND a.deleted_at IS NULL
     -- NULL (the default) tells; only the backfill's false does not.
     WHERE p_tell IS NOT FALSE
       AND NOT app_is_etl()
       AND NOT owner_left
       AND t.who IS DISTINCT FROM app_account_id()
       AND NOT EXISTS (SELECT 1 FROM blocks k
                        WHERE (k.blocker_id = t.party_low AND k.blocked_id = t.party_high)
                           OR (k.blocker_id = t.party_high AND k.blocked_id = t.party_low))
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = t.who AND n.id >= since_now AND n.created_at = now())
    RETURNING 1
  )
  SELECT count(*)::int INTO marked FROM changed;
  RETURN marked;
END $function$;
REVOKE ALL ON FUNCTION advert_chats_sync(text, uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The worker's sweeps
-- -------------------------------------------------------------------------------------------------------------------------------

-- ended_runs_tell_owners: 0394's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.ended_runs_tell_owners(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE told_ int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    (SELECT 'property'::notification_target AS kind, p.id, p.owner_id, p.title, p.expires_at
       FROM properties p JOIN accounts a ON a.id = p.owner_id
      WHERE p.status = 'approved' AND p.deleted_at IS NULL AND p.owner_visible AND p.deal_status IS DISTINCT FROM 'closed'
        AND a.deleted_at IS NULL
        AND p.expires_at <= now() AND p.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'property' AND r.advert_id = p.id AND r.run_ended_at = p.expires_at)
      ORDER BY p.expires_at, p.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'listing'::notification_target, l.id, l.owner_id, l.title, l.expires_at
       FROM listings l JOIN accounts a ON a.id = l.owner_id
      WHERE l.status = 'approved' AND l.deleted_at IS NULL AND l.owner_visible AND l.deal_status IS DISTINCT FROM 'sold'
        AND a.deleted_at IS NULL
        AND l.expires_at <= now() AND l.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'listing' AND r.advert_id = l.id AND r.run_ended_at = l.expires_at)
      ORDER BY l.expires_at, l.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'sponsoredAd'::notification_target, s.id, s.publisher_id, s.title, s.expires_at
       FROM sponsored_ads s JOIN accounts a ON a.id = s.publisher_id
      WHERE s.status = 'approved' AND s.deleted_at IS NULL AND s.owner_visible
        AND a.deleted_at IS NULL
        AND s.expires_at <= now() AND s.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'sponsoredAd' AND r.advert_id = s.id AND r.run_ended_at = s.expires_at)
      ORDER BY s.expires_at, s.id LIMIT app_batch(p_limit, 200))
  ), marked AS (
    INSERT INTO run_end_notices (kind, advert_id, run_ended_at)
    SELECT d.kind, d.id, d.expires_at FROM due d
    ON CONFLICT DO NOTHING
    RETURNING kind, advert_id, run_ended_at
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT d.owner_id,
           CASE d.kind WHEN 'property' THEN 'propertyUpdate' WHEN 'listing' THEN 'listingUpdate'
                       ELSE 'sponsoredAdUpdate' END::notification_type,
           CASE d.kind WHEN 'property' THEN 'انتهت مدة عرض عقارك'
                       WHEN 'listing' THEN 'انتهت مدة عرض إعلانك في السوق'
                       ELSE 'انتهت مدة عرض إعلانك المموّل' END,
           'انتهت مدة عرض «' || notice_cut(coalesce(nullif(app_trim(d.title), ''), 'إعلانك'), 40) || '» فتوقف ظهوره — '
             || CASE d.kind WHEN 'sponsoredAd' THEN 'أعد نشره ليُعرض من جديد.'
                            ELSE 'عدّله وأعد إرساله ليُعرض من جديد.' END,
           d.kind, d.id, true
      FROM due d JOIN marked m ON m.kind = d.kind AND m.advert_id = d.id AND m.run_ended_at = d.expires_at
    RETURNING 1
  )
  SELECT count(*) INTO told_ FROM told;
  RETURN told_;
END $function$;
REVOKE ALL ON FUNCTION ended_runs_tell_owners(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ended_runs_tell_owners(integer) TO mokawlon_worker;

-- property_licence_sweep: 0227's statement; its cut at 60 through notice_cut
CREATE OR REPLACE FUNCTION public.property_licence_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE retired int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH gone AS (
    SELECT r.id, r.owner_id, r.title FROM retire_expired_properties(p_limit) r
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT g.owner_id, 'system', 'انتهى ترخيص إعلانك العقاري',
           'تم إيقاف عرض إعلان «' || notice_cut(coalesce(nullif(g.title, ''), 'عقارك'), 60) || '» '
           || 'لانتهاء تاريخ صلاحية ترخيص الإعلان. جدّد الترخيص من الهيئة العامة '
           || 'للعقار ثم حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر.',
           'property', g.id, true
      FROM gone g JOIN accounts a ON a.id = g.owner_id
     WHERE a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO retired FROM gone;
  RETURN retired;
END $function$;
REVOKE ALL ON FUNCTION property_licence_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_licence_sweep(integer) TO mokawlon_worker;

-- owner_alerts_sweep: 0431's statement; its cut at 40 through notice_cut
CREATE OR REPLACE FUNCTION public.owner_alerts_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE taken int := 0; r record; title_ text; body_ text; opens_ notification_place; case_ text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  FOR r IN
    SELECT o.id, o.event_type, o.payload
      FROM outbox o
     WHERE o.status IN ('pending', 'processing')
       AND o.event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider')
       AND o.run_after <= now()
       AND (o.locked_until IS NULL OR o.locked_until <= now())
     ORDER BY o.run_after, o.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    title_ := NULL; opens_ := NULL;
    -- Isolated (FSI … PDI), as the complaint's own notices set it (trg_complaint_step_tells): a Latin case number inside Arabic.
    case_ := chr(8294) || notice_cut(coalesce(r.payload->>'case', ''), 40) || chr(8297);
    IF r.event_type = 'account.moderated' THEN
      IF jsonb_typeof(r.payload->'conflicts') = 'array' AND jsonb_array_length(r.payload->'conflicts') > 0 THEN
        IF r.payload->>'action' = 'unsuspend' THEN
          title_ := 'رفع إيقاف للمراجعة';
          body_ := 'رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        ELSE
          title_ := 'إيقاف حساب للمراجعة';
          body_ := 'أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        END IF;
      END IF;
    ELSIF r.event_type = 'complaint.decided_in_conflict' THEN
      title_ := 'قرار في شكوى للمراجعة';
      body_ := 'بُتّ في الشكوى رقم ' || case_ || ' مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'complaintQueue';
    ELSIF r.event_type = 'complaint.no_decider' THEN
      title_ := 'شكوى لا يبتّ فيها أحد';
      body_ := 'لا يوجد مشرف بلا صلة بطرفي الشكوى رقم ' || case_ || ' ليبتّ فيها. يُرجى متابعتها.';
      opens_ := 'complaintQueue';
    END IF;
    IF title_ IS NOT NULL THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      SELECT a.id, 'moderation', title_, body_, opens_, true
        FROM accounts a
       WHERE a.is_platform AND a.deleted_at IS NULL
         AND a.id IS DISTINCT FROM (r.payload->>'by')::uuid;
    END IF;
    UPDATE outbox SET status = 'done', done_at = now(), locked_until = NULL WHERE id = r.id;
    taken := taken + 1;
  END LOOP;
  RETURN taken;
END $function$;
REVOKE ALL ON FUNCTION owner_alerts_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION owner_alerts_sweep(integer) TO mokawlon_worker;

-- rating_reminders_sweep: 0453's statement; its cuts at 40 (a property's title, a good's) through notice_cut
CREATE OR REPLACE FUNCTION public.rating_reminders_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE told_ int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    (SELECT 'hire'::text AS kind, e.id AS thing_id, p.account_id, p.role::text AS role,
            'request'::notification_target AS target_type, e.request_id AS target_id,
            nullif(app_trim(pt.label), '') AS title
       FROM engagements e
       JOIN engagement_parties p ON p.engagement_id = e.id
       JOIN accounts me ON me.id = p.account_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = p.counterparty_id AND them.deleted_at IS NULL
       JOIN requests q ON q.id = e.request_id AND q.deleted_at IS NULL
       LEFT JOIN project_types pt ON pt.key = q.project_type_key
      WHERE (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL)
        AND coalesce(e.completed_at, e.cancelled_at) <= now() - interval '3 days'
        AND coalesce(e.completed_at, e.cancelled_at) > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.engagement_id = e.id AND r.rater_id = p.account_id AND NOT r.legacy)
        AND NOT EXISTS (SELECT 1 FROM engagements e2 JOIN engagement_parties p2 ON p2.engagement_id = e2.id
                         WHERE p2.account_id = p.account_id AND e2.request_id = e.request_id
                           AND (e2.hired_at, e2.id) > (e.hired_at, e.id))
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'hire' AND m.thing_id = e.id AND m.account_id = p.account_id)
      ORDER BY coalesce(e.completed_at, e.cancelled_at), e.id, p.account_id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'property', d.id, d.taker_id, 'taker',
            CASE WHEN c.chat IS NULL THEN 'property' ELSE 'chat' END::notification_target, coalesce(c.chat, d.property_id),
            notice_cut(coalesce(nullif(app_trim(d.property_title), ''), 'العقار'), 40)
       FROM property_deals d
       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM property_reviews r WHERE r.property_id = d.property_id)
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'property' AND m.thing_id = d.id AND m.account_id = d.taker_id)
      ORDER BY d.answered_at, d.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'good', d.id, d.taker_id, 'taker',
            CASE WHEN c.chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(c.chat, d.listing_id),
            notice_cut(coalesce(nullif(app_trim(d.listing_title), ''), 'السلعة'), 40)
       FROM listing_deals d
       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM listing_reviews r WHERE r.listing_id = d.listing_id)
        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'good' AND m.thing_id = d.id AND m.account_id = d.taker_id)
      ORDER BY d.answered_at, d.id LIMIT app_batch(p_limit, 200))
  ), marked AS (
    INSERT INTO rating_reminders (kind, thing_id, account_id)
    SELECT d.kind, d.thing_id, d.account_id FROM due d
    ON CONFLICT DO NOTHING
    RETURNING kind, thing_id, account_id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT d.account_id, 'system', 'لم تقيّم بعد',
           CASE
             WHEN d.kind = 'hire'
               THEN CASE WHEN d.title IS NULL THEN 'انتهى المشروع. ' ELSE 'انتهى مشروع «' || d.title || '». ' END
                 || CASE WHEN d.role = 'customer' THEN 'كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.'
                         ELSE 'كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.' END
             WHEN d.kind = 'property'
               THEN 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.'
             ELSE 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع البائع؟ تقييمك يظهر للجميع ويساعدهم.'
           END,
           d.target_type, d.target_id, true
      FROM due d JOIN marked m ON m.kind = d.kind AND m.thing_id = d.thing_id AND m.account_id = d.account_id
    RETURNING 1
  )
  SELECT count(*) INTO told_ FROM told;
  RETURN told_;
END $function$;
REVOKE ALL ON FUNCTION rating_reminders_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION rating_reminders_sweep(integer) TO mokawlon_worker;
