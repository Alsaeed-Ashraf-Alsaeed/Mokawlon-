-- Up Migration
-- منصة مقاولون — 0558 (goods PT1d): a good is rated once by each buyer, and a rental once per rental (owner, PD2 «1-b», 26 Nov 2026; D3, 25 Nov 2026).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- 0413 rated a good ONCE, ever: `listing_reviews_one_per_listing` is UNIQUE (listing_id), the door answers `already_rated` to
-- anyone after the first, and the button's question, the banner and the reminder all ask «is anything rated for this good». Since
-- 0555 a good is taken in parts, by several buyers, and only the first of them could say how it went. The owner, 26 Nov 2026
-- (PD2, «1-b»): one rating per buyer per good. And 25 Nov (D3): a rental «can be rated more than one time», once per rental.
--
-- ## What changes
--
--   * listing_rated_per_deal(offer_group): a rental ('rent') is rated per deal; every other good once by each buyer. One
--     definition, read by the door, the question and the sweep.
--   * listing_reviews.per_deal: what that rule said when the rating was written, from the listing the door locks. Existing rows
--     take it from their listing's mode now (at most one per good today).
--   * The index: one_per_listing is dropped; `listing_reviews_one_per_buyer` is UNIQUE (listing_id, rater_id) WHERE NOT per_deal.
--     `listing_reviews_one_per_deal` stays. The door's `ON CONFLICT DO NOTHING` (no target) answers `already_rated` on either.
--   * listing_review_open(deal), the rule of a deal that may still be rated, for no one in particular: confirmed, no rating on
--     the deal, and a rental or no once-for-all rating by its buyer on the good. Another buyer's rating no longer closes it.
--   * listing_review_can_write(deal) = the caller is its taker AND listing_review_open. The strip's button, unchanged in shape.
--   * listing_review_asks(deal), the banner's question (core deal-tasks.ts): can_write, and for a good rated once by each buyer
--     only the NEWEST of the buyer's open deals on it, in the banner's own order (proposed_at, id). Two takes ask once.
--   * rating_reminders_sweep, the good branch only: listing_review_open, and for a good rated once by each buyer only the
--     buyer's FIRST open deal on it, in the sweep's own order (answered_at, id). Two takes remind once. The hire and property
--     branches are 0454's, unchanged.
--
-- Read cost: the question and the sweep probe one_per_deal and the new partial index, as 0413's probed one_per_listing; the
-- banner and the sweep add one probe of listing_deals_listing_taker (listing_id, taker_id, answered_at) per deal they weigh. No new
-- table and no new trigger: neither rating trigger fires on per_deal (rate, deleted_at, subject_id; reply, replied_at, deleted_at,
-- rate, body), so the backfill moves no counter and wakes no chat.

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 1. The rule: per deal (a rental) or once by each buyer
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION listing_rated_per_deal(p_offer_group text)
  RETURNS boolean
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO 'public'
AS $function$
  SELECT p_offer_group = 'rent'
$function$;
COMMENT ON FUNCTION listing_rated_per_deal(text) IS
  '0558 (goods PT1d): whether a good is rated once per deal (a rental, D3: rated again each time it is rented) or once by each buyer (every other good, PD2 «1-b»). Read by the rating door, listing_review_open, listing_review_asks and the reminder sweep; the app never asks it.';
REVOKE ALL ON FUNCTION listing_rated_per_deal(text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 2. The row says which it was
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_reviews ADD COLUMN per_deal boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN listing_reviews.per_deal IS
  '0558 (goods PT1d): the good was rated per deal when this was written (listing_rated_per_deal: a rental), so its buyer may rate it again on another deal; false = once by this buyer for this good (listing_reviews_one_per_buyer). Written by listing_review_write from the listing it locks. A record of that moment: a good that changes mode later keeps what each rating was.';

-- Existing ratings: their listing's mode now. Neither rating trigger fires on this column.
UPDATE listing_reviews r SET per_deal = true
  FROM listings l
 WHERE l.id = r.listing_id AND listing_rated_per_deal(l.offer_group);

COMMENT ON TABLE listing_reviews IS
  'S-G1 (0413): the person named in a confirmed goods deal rates its publisher, and the publisher replies once. 0558 (owner, 26 Nov 2026, PD2 «1-b»; D3, 25 Nov): ONCE BY EACH BUYER for a good, ONCE PER DEAL for a rental (per_deal). Written by listing_review_write and _reply only; the counters follow every change (account_ratings.good_*).';

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 3. The index: once by each buyer, where the rating was given once for all
-- ---------------------------------------------------------------------------------------------------------------------------------
DROP INDEX listing_reviews_one_per_listing;
-- Queries: listing_review_write's INSERT … ON CONFLICT DO NOTHING (its arbiter: the same buyer's second rating of a good rated
-- once by each buyer → already_rated); listing_review_open's «has this buyer rated this good once for all»
-- (r.listing_id = d.listing_id AND r.rater_id = d.taker_id AND NOT r.per_deal), which the question, the banner and the sweep ask.
CREATE UNIQUE INDEX listing_reviews_one_per_buyer ON listing_reviews (listing_id, rater_id) WHERE NOT per_deal;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 4. The door writes per_deal from the listing it locks (0461's statement; nothing else moves)
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_per_deal boolean;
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
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'وصلك تقييم جديد',
         'وصلك تقييم جديد على «' || notice_cut(d.listing_title, 40) || '».',
         'ratings', review_id, me, false
    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION listing_review_write(uuid, numeric, text) IS
  'S-G1 (0413): the person named in a confirmed goods deal rates its publisher: once by each buyer for a good, once per deal for a rental (0558, per_deal from the listing it locks); already_rated on either index. The publisher is told (newRating, opens the ratings page).';
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 5. A deal that may still be rated, for no one in particular
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION listing_review_open(p_deal uuid)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM listing_deals d JOIN listings l ON l.id = d.listing_id
     WHERE d.id = p_deal AND d.state = 'confirmed'
       -- 1. nothing rated on this deal (listing_reviews_one_per_deal), a taken-down rating included: the door's own index;
       AND NOT EXISTS (SELECT 1 FROM listing_reviews r WHERE r.deal_id = d.id)
       -- 2. a rental is rated per deal; any other good once by its buyer: no rating of theirs on it given once for all
       --    (listing_reviews_one_per_buyer, on its own predicate). Another buyer's rating does not count.
       AND (listing_rated_per_deal(l.offer_group)
            OR NOT EXISTS (SELECT 1 FROM listing_reviews r
                            WHERE r.listing_id = d.listing_id AND r.rater_id = d.taker_id AND NOT r.per_deal)))
$function$;
COMMENT ON FUNCTION listing_review_open(uuid) IS
  '0558 (goods PT1d): may this goods deal still be rated, by its taker: confirmed, nothing rated on it, and a rental (rated per deal) or no rating by its taker on the good given once for all. The door''s two indexes, asked. Asks nothing of the caller: listing_review_can_write adds that, and the sweep reads it for the taker it reminds. Definers only.';
REVOKE ALL ON FUNCTION listing_review_open(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 6. The button's question: the caller is the taker, and the deal is open
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION listing_review_can_write(p_deal uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM listing_deals d WHERE d.id = p_deal AND d.taker_id = app_account_id())
     AND listing_review_open(p_deal)
$$;
COMMENT ON FUNCTION listing_review_can_write(uuid) IS
  'S-G1 (0413), 0558: may the caller rate this goods deal now: they are its taker, and listing_review_open (confirmed, nothing rated on it, and a rental or no rating of theirs on the good given once for all). Sees a taken-down rating too: it is the door''s own rule. The chat strip''s button.';
REVOKE ALL ON FUNCTION listing_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_can_write(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 7. The banner's question: asked once per good of each buyer, on the newest of their open deals
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION listing_review_asks(p_deal uuid)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
  SELECT listing_review_can_write(p_deal)
     AND EXISTS (
       SELECT 1 FROM listing_deals d JOIN listings l ON l.id = d.listing_id
        WHERE d.id = p_deal AND d.taker_id = app_account_id()
          AND (listing_rated_per_deal(l.offer_group)
               -- once by each buyer: only the newest of the buyer's open deals on this good, in the banner's own order
               -- (proposed_at, id), so two takes ask once, and a rating through either closes both.
               OR NOT EXISTS (SELECT 1 FROM listing_deals n
                               WHERE n.listing_id = d.listing_id AND n.taker_id = d.taker_id
                                 AND (n.proposed_at, n.id) > (d.proposed_at, d.id)
                                 AND listing_review_open(n.id))))
$function$;
COMMENT ON FUNCTION listing_review_asks(uuid) IS
  '0558 (goods PT1d): does the banner (core deal-tasks.ts, toRate) ask the caller to rate this goods deal: listing_review_can_write, and for a good rated once by each buyer only the newest (proposed_at, id) of their deals on it that may still be rated. A rental asks on every deal. The strip keeps listing_review_can_write: any open deal of the pair may carry the rating.';
REVOKE ALL ON FUNCTION listing_review_asks(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_asks(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 8. The reminder: once per good of each buyer, on the first of their open deals (0454's statement; the good branch only)
-- ---------------------------------------------------------------------------------------------------------------------------------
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
       JOIN listings l ON l.id = d.listing_id
       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL
       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL
       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c
      WHERE d.state = 'confirmed'
        AND d.answered_at <= now() - interval '3 days' AND d.answered_at > now() - interval '10 days'
        -- 0558: the deal may still be rated by its taker (listing_review_open), and for a good rated once by each buyer only
        -- their FIRST open deal on it is reminded, in this sweep's own order (answered_at, id): two takes remind once.
        AND listing_review_open(d.id)
        AND (listing_rated_per_deal(l.offer_group)
             OR NOT EXISTS (SELECT 1 FROM listing_deals e
                             WHERE e.listing_id = d.listing_id AND e.taker_id = d.taker_id
                               AND (e.answered_at, e.id) < (d.answered_at, d.id)
                               AND listing_review_open(e.id)))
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
COMMENT ON FUNCTION rating_reminders_sweep(integer) IS
  '0453 (owner, 14 Nov 2026: «Remind people to rate … One push about 3 days later … sent once»): reminds each party of a hire that ended, and the taker of a confirmed property or goods deal, who may rate and has not, once, three to ten days on. A good (0558): once by each buyer, on their first deal that may still be rated; a rental, on each. The worker''s alone.';
REVOKE ALL ON FUNCTION rating_reminders_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION rating_reminders_sweep(integer) TO mokawlon_worker;
