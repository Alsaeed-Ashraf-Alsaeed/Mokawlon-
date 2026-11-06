-- Up Migration

-- 0370 — REPORT-HOLD (owner, 6 Nov, first-hand: "Keep the photos on a report"): a contractor still edits a published
-- project's pictures (B6, 0368) and still removes a project (B5), but a picture dropped while the project has an OPEN
-- report keeps its file until that report closes, so the moderator deciding it is not left with nothing to look at.
--
-- `report_held_photos` holds them: one row per (report, upload), carrying `uploads_hold` like every table with an upload
-- key, so `held_by` counts it and `uploads_release` lets nothing go while a row stands. Written by
-- `portfolio_report_hold`, which B6 and B5 call on what they are about to release, for each PENDING `ideaPhoto` report
-- whose content is the project (a project report's content id is the project's, as the idea page files it). An address
-- kept from Firebase has no upload and is not ours to hold.
--
-- Let go when the report LEAVES pending — resolved, dismissed or restored — by deleting its rows; each deleted row passes
-- its upload through `uploads_release` (`uploads_hold_then_let_go`, which sorts after `uploads_hold`, so the count is already down
-- when it asks: Postgres fires a table's same-event triggers in NAME order). A deletion by any other road — the cascade
-- from a report row — lets go the same way. A report reopened to pending after it closed holds nothing again: what it
-- held was let go when it closed.
--
-- The sweep's own list (`uploads_detached`) names the table too, as it names every table that can hold an upload.

CREATE TABLE report_held_photos (
  report_id uuid NOT NULL REFERENCES reports (id) ON DELETE CASCADE,
  upload_id uuid NOT NULL REFERENCES uploads,
  -- The address the project showed it at, for the moderator; '' for an upload with none.
  image_url text NOT NULL DEFAULT '' CHECK (length(image_url) <= 2048),
  held_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, upload_id)
);
-- The referencing side of the upload key (the sweep's NOT EXISTS, and a delete of an upload).
CREATE INDEX report_held_photos_upload ON report_held_photos (upload_id);
-- Nobody but the definers here reads or writes it; the moderator's read comes with the report's (a later batch).
ALTER TABLE report_held_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON report_held_photos FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON report_held_photos
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');

CREATE FUNCTION trg_report_held_photo_let_go() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM uploads_release(ARRAY[OLD.upload_id]);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_report_held_photo_let_go() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
-- NAMED to sort after `uploads_hold`: the release must ask after the count went down.
CREATE TRIGGER uploads_hold_then_let_go AFTER DELETE ON report_held_photos
  FOR EACH ROW EXECUTE FUNCTION trg_report_held_photo_let_go();

CREATE FUNCTION trg_report_closed_lets_held_photos_go() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM report_held_photos WHERE report_id = NEW.id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_report_closed_lets_held_photos_go() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER report_closed_lets_held_photos_go AFTER UPDATE OF status ON reports
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status <> 'pending')
  EXECUTE FUNCTION trg_report_closed_lets_held_photos_go();

-- What B6 and B5 are about to release, held for each open report on the project. Called only from those two definers.
CREATE FUNCTION portfolio_report_hold(p_project uuid, p_uploads uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF p_uploads IS NULL OR cardinality(p_uploads) = 0 THEN RETURN 0; END IF;
  INSERT INTO report_held_photos (report_id, upload_id, image_url)
  SELECT r.id, u.id, coalesce(u.public_url, '')
    FROM reports r JOIN uploads u ON u.id = ANY (p_uploads)
   WHERE r.kind = 'ideaPhoto' AND r.content_id = p_project AND r.status = 'pending'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION portfolio_report_hold(uuid, uuid[]) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- B6 and B5 restated (0368's bodies), each with the report lock and the hold before its release; grants restated, as a
-- CREATE OR REPLACE of a definer keeps them but this file says what they are.
CREATE OR REPLACE FUNCTION portfolio_photos_put(p_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int; was uuid[]; gone uuid[];
        cover_upload uuid; cover_url text; was_urls text[]; now_urls text[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_photos IS NULL OR jsonb_typeof(p_photos) <> 'array' THEN
    RAISE EXCEPTION 'a project id and a list of photographs are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry is exactly one of {"upload": id} or {"keep": address} (0302's words, and its check).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := jsonb_array_length(p_photos);
  IF want = 0 THEN
    RAISE EXCEPTION 'a project keeps at least its cover' USING ERRCODE = '22023';
  END IF;
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- 0370 (REPORT-HOLD): the project's open reports, share-locked after the profile and before the project — the order
  -- report_resolve takes them in (the report, then the project it takes down) — so a report cannot close between the
  -- hold written below and this call's end, which would leave a hold no closing ever lets go.
  PERFORM 1 FROM reports r
   WHERE r.kind = 'ideaPhoto' AND r.content_id = p_id AND r.status = 'pending'
     AND EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.id = p_id AND p.account_id = me)
     FOR SHARE OF r;
  SELECT p.upload_id, p.image_url INTO cover_upload, cover_url
    FROM contractor_portfolio p WHERE p.id = p_id AND p.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The same picture twice, uploads compared as uuids (0302).
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_photos) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- In another of the caller's projects: as a cover (by upload, or by address, 0238) or as one of its photos.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
               JOIN uploads u ON e.v ? 'upload' AND u.id = (e.v->>'upload')::uuid
              WHERE EXISTS (SELECT 1 FROM contractor_portfolio p
                             WHERE p.account_id = me AND p.id <> p_id AND (p.upload_id = u.id OR p.image_url = u.public_url))
                 OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                             WHERE x.upload_id = u.id AND x.portfolio_id <> p_id))
  THEN outcome := 'already_used'; RETURN; END IF;
  -- An uploaded picture of this project sent as an address: refused by its own name, the load-bearing one (0302).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND (
                (cover_upload IS NOT NULL AND cover_url = e.v->>'keep')
                OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                            WHERE x.portfolio_id = p_id AND x.upload_id IS NOT NULL AND x.image_url = e.v->>'keep')))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  -- Every kept address is one this project holds with no upload behind it.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND NOT (
                (cover_upload IS NULL AND cover_url = e.v->>'keep')
                OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                            WHERE x.portfolio_id = p_id AND x.upload_id IS NULL AND x.image_url = e.v->>'keep')))
  THEN outcome := 'photo_gone'; RETURN; END IF;

  -- What the project held, read BEFORE the rows change.
  was := ARRAY(SELECT cover_upload WHERE cover_upload IS NOT NULL
               UNION ALL SELECT x.upload_id FROM contractor_portfolio_photos x
                          WHERE x.portfolio_id = p_id AND x.upload_id IS NOT NULL);
  was_urls := ARRAY(SELECT cover_url UNION ALL SELECT x.image_url FROM contractor_portfolio_photos x WHERE x.portfolio_id = p_id);
  DELETE FROM contractor_portfolio_photos WHERE portfolio_id = p_id;
  UPDATE contractor_portfolio p
     SET image_url = coalesce(u.public_url, w.v->>'keep'), upload_id = u.id
    FROM (SELECT p_photos->0 AS v) w
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid
   WHERE p.id = p_id;
  INSERT INTO contractor_portfolio_photos (portfolio_id, ordinal, image_url, upload_id)
  SELECT p_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid
   WHERE w.n >= 2;
  photos := want;
  -- The ideabooks' copies of what was dropped: unlinked, as B5's delete unlinks every copy of a project (0150).
  now_urls := ARRAY(SELECT coalesce(u.public_url, w.v->>'keep') FROM jsonb_array_elements(p_photos) AS w(v)
                      LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid);
  UPDATE ideabook_items SET portfolio_id = NULL
   WHERE portfolio_id = p_id AND image_url = ANY (was_urls) AND image_url <> ALL (now_urls);
  -- Then the ones the new list does not name, through the one release door (0304), in this call.
  -- NOT EXISTS, never NOT IN: a kept entry has no upload, and NOT IN over a NULL lets nothing go (0302).
  gone := ARRAY(SELECT o FROM unnest(was) AS o
                 WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
                                    WHERE e.v ? 'upload' AND (e.v->>'upload')::uuid = o));
  -- 0370 (REPORT-HOLD): a picture dropped while the project has an open report is held for that report first.
  PERFORM portfolio_report_hold(p_id, gone);
  IF cardinality(gone) > 0 THEN PERFORM uploads_release(gone); END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION portfolio_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_photos_put(uuid, jsonb) TO mokawlon_app;

CREATE OR REPLACE FUNCTION portfolio_remove(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid; rest uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a portfolio id is required' USING ERRCODE = '22023';
  END IF;
  -- 0368: the profile, then the project, locked first (0223's order, B6's): a save cannot land between this read and
  -- the delete.
  PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE;
  -- 0370 (REPORT-HOLD): the project's open reports, share-locked after the profile and before the project — the order
  -- report_resolve takes them in (the report, then the project it takes down) — so a report cannot close between the
  -- hold written below and this call's end, which would leave a hold no closing ever lets go.
  PERFORM 1 FROM reports r
   WHERE r.kind = 'ideaPhoto' AND r.content_id = p_id AND r.status = 'pending'
     AND EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.id = p_id AND p.account_id = me)
     FOR SHARE OF r;
  PERFORM 1 FROM contractor_portfolio WHERE id = p_id AND account_id = me FOR UPDATE;
  -- 0365: the project's other pictures, read BEFORE the delete: the cascade takes these rows and lets nothing go (0296).
  rest := ARRAY(SELECT x.upload_id FROM contractor_portfolio_photos x JOIN contractor_portfolio p ON p.id = x.portfolio_id WHERE x.portfolio_id = p_id AND p.account_id = me);
  DELETE FROM contractor_portfolio WHERE id = p_id AND account_id = me
  RETURNING upload_id INTO was;
  -- Somebody else's, or gone already: one answer, so this cannot be asked whose a row is.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  -- 0370 (REPORT-HOLD): every picture of a project removed while it has an open report is held for that report first.
  PERFORM portfolio_report_hold(p_id, array_append(rest, was));
  IF was IS NOT NULL THEN
    PERFORM uploads_release(ARRAY[was]);  -- H4i-3: through the one release door (0304)
  END IF;
  -- 0365: and the rest of its pictures through the same door.
  IF cardinality(rest) > 0 THEN PERFORM uploads_release(rest); END IF;
  RETURN 'removed';
END $$;
REVOKE ALL ON FUNCTION portfolio_remove(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_remove(uuid) TO mokawlon_app;

-- The sweep's list (0365's body) names the new table.
DROP FUNCTION uploads_detached(integer);
CREATE OR REPLACE FUNCTION uploads_detached(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, rungs boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- `rungs`: the row also owns its two smaller sizes' keys, beside the key it names (0295).
  RETURN QUERY
  SELECT u.id, u.object_key, u.medium_bytes IS NOT NULL FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio_photos x WHERE x.upload_id = u.id)   -- 0365
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM verification_documents d WHERE d.upload_id = u.id)   -- 0280
     AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.upload_id = u.id)                 -- 0364
     AND NOT EXISTS (SELECT 1 FROM report_held_photos h WHERE h.upload_id = u.id)       -- 0370
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;
REVOKE ALL ON FUNCTION uploads_detached(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
