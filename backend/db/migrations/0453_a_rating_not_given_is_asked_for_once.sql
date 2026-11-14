-- منصة مقاولون — a rating not given is asked for once: three days after a hire ends or a property or goods deal is confirmed, each
-- person who may rate and has not is reminded, once, by a push.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 14 Nov 2026, first-hand: «Remind people to rate. … A finished hire or a confirmed deal gets rated only if the person
-- spots the in-app banner. One push about 3 days later («لم تقيّم بعد…»), sent once». The worker's sweep, the shape of 0394's
-- ended_runs_tell_owners: a choice bounded by a window and a batch, a record per reminder so each is sent once, and the notice in
-- the same statement as the record.
--
-- WHO IS REMINDED, each exactly who the matching door would let rate now:
--   hire      each party of an ENDED hire (done or cancelled, 0389's rule) that is that party's LATEST hire on the project
--             (writeCounterpartyReview rates the latest, so an older un-hired contractor is not the one the button rates), with no
--             review of theirs on it (`reviews_once_per_job`, taken down or not: 0313), the project not deleted, both accounts live.
--             Opens the project (target `request`), where both sides' «قيّم» button is (applications_section).
--   property  the person named in a CONFIRMED deal, while the property has no rating at all (`property_reviews_one_per_property`,
--             0406: one per property whoever took it), both accounts live. Opens the deal's chat (0450's deal_conversation), where
--             the strip's rating button is; the property itself when the pair has no chat.
--   good      the same for a goods deal (`listing_reviews_one_per_listing`, 0413); the listing itself when there is no chat.
-- The WINDOW is three to ten days after the end or the confirmation: three because the owner said three, ten so a worker that was
-- down a week still asks, and so hires the loader brings from the old app (ended long ago, history, not news) are never asked.
--
-- A project with no readable type says «انتهى المشروع.» rather than quoting a word that is not its name.
-- THE NOTICE is `system` (the type that rides the switch nobody turns off, no new type and no app change: an older build draws it
-- as any notice and opens its target, general's 0449/0450 routing), `by_system`, no actor. Its words name the thing (the project
-- type's label, the ad's title as it was at the deal) and avoid gendered words, as 0413's do.
--
-- The worker's alone, as every sweep (app_is_system()).
-- Up Migration

CREATE TABLE rating_reminders (
  kind text NOT NULL CHECK (kind IN ('hire', 'property', 'good')),
  -- The hire's (engagements) or the deal's id, with NO foreign key: three tables, and the record outlives nothing it needs.
  thing_id uuid NOT NULL,
  -- Who was reminded: both parties of a hire are two records. No foreign key, as run_end_notices: a record, not a relation.
  account_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, thing_id, account_id)
);
COMMENT ON TABLE rating_reminders IS
  '0453 (owner, 14 Nov 2026): each person reminded to rate a hire or a deal, so each is reminded once. Written by rating_reminders_sweep only.';
ALTER TABLE rating_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rating_reminders FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE QUERIES THESE SERVE, rating_reminders_sweep's choice, every worker round:
--   hires:  WHERE coalesce(completed_at, cancelled_at) <= now() - '3 days' AND coalesce(completed_at, cancelled_at) > now() - '10 days'
--           ORDER BY coalesce(completed_at, cancelled_at), id LIMIT n
--   deals:  WHERE state = 'confirmed' AND answered_at <= now() - '3 days' AND answered_at > now() - '10 days'
--           ORDER BY answered_at, id LIMIT n
-- Each window is a sliver of its table and the order is the index's, so the scan is an ordered range that the LIMIT stops. The
-- columns change once (an end, a re-hire clearing cancelled_at, an answer), so ordinary updates stay HOT.
CREATE INDEX engagements_ended ON engagements ((coalesce(completed_at, cancelled_at)), id)
  WHERE completed_at IS NOT NULL OR cancelled_at IS NOT NULL;
CREATE INDEX property_deals_confirmed_at ON property_deals (answered_at, id) WHERE state = 'confirmed';
CREATE INDEX listing_deals_confirmed_at ON listing_deals (answered_at, id) WHERE state = 'confirmed';

CREATE FUNCTION rating_reminders_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
            left(coalesce(nullif(app_trim(d.property_title), ''), 'العقار'), 40)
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
            left(coalesce(nullif(app_trim(d.listing_title), ''), 'السلعة'), 40)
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
END $$;
COMMENT ON FUNCTION rating_reminders_sweep(int) IS
  '0453 (owner, 14 Nov 2026: «Remind people to rate … One push about 3 days later … sent once»): reminds each party of a hire that '
  'ended, and the taker of a confirmed property or goods deal, who may rate and has not, once, three to ten days on. The worker''s alone.';
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION rating_reminders_sweep(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION rating_reminders_sweep(int) TO mokawlon_worker;
