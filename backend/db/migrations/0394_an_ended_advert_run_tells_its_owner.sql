-- منصة مقاولون — NOTIFY-ALL, batch B1: an advert whose run has ended tells its owner, once per run.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov, first-hand: "every single action should send a notification". An advert's run ending is not an
-- action but it is the one thing that takes a published advert off the board with nobody having touched it, and the
-- owner learned it only by opening «إعلاناتي» and finding it stopped. Three boards end their adverts the same way:
--   - a property (`properties_live`), a goods listing (`listings_live`) and a sponsored ad (`sponsored_ads_live`) each ask
--     `expires_at IS NULL OR expires_at > now()`, and the run is set at the approval (30 Oct: renewal from approval);
--   - the worker's sweeps (`retire_expired_ads`, `retire_expired_listings`, 0090/0100/0349) switch `is_active` off at the
--     end and tell NOBODY; a property has no run sweep of its own (the worker's `property_licence_sweep` reads the
--     LICENCE and tells the owner of that, 0226): the board view alone hides it.
-- So this is a sweep of its own, `ended_runs_tell_owners`, that reads the run's end from the rows and not from what the
-- other sweeps did, and so does not depend on their order or on a property having a run sweep.
--
-- NO NEW NOTIFICATION TYPE and so no client change: `propertyUpdate`, `listingUpdate` and `sponsoredAdUpdate` exist, the
-- apps and the site render them and open the advert (target `property`, `listing`, `sponsoredAd`, the owner's page of it:
-- 0226 opens a retired property the same way), and the mute switches already cover the channel («إعلاناتي»).
-- The words are the app's and the site's own for a run that ended («انتهت مدة عرض هذا الإعلان … عدّله وأعد إرساله ليُعرض
-- من جديد», a sponsored ad: «أعد نشره»), so a notice and the advert's page say one thing.
--
-- ONCE PER RUN, NOT ONCE EVER: `run_end_notices` is keyed by the advert AND the run's end, so an advert the owner renewed
-- (the approval sets a new `expires_at`, 0349 for an ad) is told again when THAT run ends, and the same run never twice,
-- whatever the sweep's frequency or two workers at once (the INSERT .. ON CONFLICT DO NOTHING decides who tells, and a
-- notice is written only for a row it inserted). The record carries no foreign key on purpose, as `save_notices` does:
-- it is keyed by three kinds of advert, and it may outlive a deleted one.
--
-- WHO IS NOT TOLD, each a reading of the owner's own state and not of this file's taste:
--   - an advert that is not approved (a pending, rejected or withdrawn one has no run to end), or deleted;
--   - a property whose deal is `closed` or a listing `sold`: the owner closed it, and «انتهت مدة عرضه» would be noise;
--   - an owner whose account is deleted, or whose adverts are hidden (`owner_visible` false: a suspension): nobody to read
--     it, and the suspension's end (0211) brings them back with its own notice;
--   - a run that ended more than SEVEN DAYS ago. A DATABASE LOADED FROM THE OLD APP carries thousands of approved adverts
--     whose run ended months ago; telling each owner on the first round would be a storm of news they have read. The
--     window also bounds the worker's first catch-up after any stop. The cost: a worker stopped for more than a week
--     tells nobody of what ended before that, and the advert's own page still says it ended.
--
-- The notice is the system's (`by_system` true, no actor): nobody did it, and a block between two accounts has no say.
-- Answered to the worker alone (`app_is_system()`), as every sweep is (0226), in batches the worker loops until 0.

-- Up Migration

CREATE TABLE run_end_notices (
  kind notification_target NOT NULL CHECK (kind IN ('property', 'listing', 'sponsoredAd')),
  -- The advert's id, with NO foreign key: three tables, and the record may outlive the advert.
  advert_id uuid NOT NULL,
  -- The run's end as the advert carried it, so a renewed run that ends again is a different record.
  run_ended_at timestamptz NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, advert_id, run_ended_at)
);
COMMENT ON TABLE run_end_notices IS
  'NOTIFY-ALL B1 (0394): each advert run whose owner has been told it ended, so a run is told once. Written by ended_runs_tell_owners only.';
ALTER TABLE run_end_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON run_end_notices FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE QUERY THESE THREE SERVE: `ended_runs_tell_owners`' choice, every worker round, once per kind:
--   WHERE status = 'approved' AND deleted_at IS NULL AND expires_at <= now() AND expires_at > now() - interval '7 days'
--   ORDER BY expires_at, id LIMIT n
-- The expiry indexes that exist (`listings_expiry`, `sponsored_ads_expiry`) are partial on `is_active`, because the retire sweeps
-- ask for the rows still switched ON; the rows this sweep wants are the ones those sweeps have ALREADY switched off (and a
-- property has no expiry index at all), so none of them can serve it. MEASURED on 150,000 sponsored ads, 99% ended months ago and
-- switched off: without an index the choice is a parallel sequential scan, 3,500 buffers (26 ms) per kind per round and growing
-- with the table; with this index it is an ordered range scan, 214 buffers, flat as the table grows. The window is a sliver of
-- the table, and the order is the index's, so the LIMIT stops the scan at the first rows it needs.
-- Write cost: an entry per approved, not-deleted advert that has a run end; the columns indexed (`expires_at`) change at an
-- approval or a renewal, not on a view or an edit of the text, so an ordinary update stays a HOT update.
CREATE INDEX properties_run_end ON properties (expires_at, id)
  WHERE status = 'approved' AND deleted_at IS NULL AND expires_at IS NOT NULL;
CREATE INDEX listings_run_end ON listings (expires_at, id)
  WHERE status = 'approved' AND deleted_at IS NULL AND expires_at IS NOT NULL;
CREATE INDEX sponsored_ads_run_end ON sponsored_ads (expires_at, id)
  WHERE status = 'approved' AND deleted_at IS NULL AND expires_at IS NOT NULL;

CREATE FUNCTION ended_runs_tell_owners(p_limit int DEFAULT 200)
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
           'انتهت مدة عرض «' || left(coalesce(nullif(app_trim(d.title), ''), 'إعلانك'), 40) || '» فتوقف ظهوره — '
             || CASE d.kind WHEN 'sponsoredAd' THEN 'أعد نشره ليُعرض من جديد.'
                            ELSE 'عدّله وأعد إرساله ليُعرض من جديد.' END,
           d.kind, d.id, true
      FROM due d JOIN marked m ON m.kind = d.kind AND m.advert_id = d.id AND m.run_ended_at = d.expires_at
    RETURNING 1
  )
  SELECT count(*) INTO told_ FROM told;
  RETURN told_;
END $$;
COMMENT ON FUNCTION ended_runs_tell_owners(int) IS
  'NOTIFY-ALL B1 (0394): tells the owner of an approved property, listing or sponsored ad, once per run, that the run ended in the last seven days. The worker''s alone.';
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION ended_runs_tell_owners(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ended_runs_tell_owners(int) TO mokawlon_worker;
