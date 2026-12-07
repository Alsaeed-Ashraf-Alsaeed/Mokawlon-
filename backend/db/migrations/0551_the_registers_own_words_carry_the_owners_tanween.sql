-- Up Migration
-- منصة مقاولون — 0551 (pathwalk, T2): the complaints register writes its own words with the owner's tanween, «ًا» on the letter before the alef.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner writes the tanween on the letter before the alef («حاليًا», «يومًا»), and the app now writes every word that way (T1).
-- Two sentences the server writes for a person still put it after the alef, both in the complaints register:
--   * `arabic_duration` (0130), the processing time a complainant and the moderators read: «14 يوماً» from eleven days up;
--   * `complaint_evidence_complete` (0278), the timeline line when a complainant's file lands: «أرفق مقدم الشكوى مستنداً.».
-- Measured on a database at 0548: three function bodies held «اً». The third, `listing_review`'s «متوقف مؤقتاً», is re-spelled by
-- goods' 0550, which restates that function for its own change. The goods refusal reasons 4 and 8 move in the same batch through the
-- reference seed (generated from the app's Dart), not here.
--
-- ## What changes
--
-- Each function is its last definition's text (0130, 0278) with one counted change, the spelling of that word; everything else is
-- that file's, character for character (the test applies the change to the earlier text and compares). `complaint_evidence_complete`
-- is a definer, so its grant is restated: the event trigger `mokawlon_functions_not_public` revokes it on the replace.
--
-- Nothing already written is rewritten: a stored «processing_label» and a timeline line keep the spelling they were written with
-- (history, as written; mark only, the owner, 17 Sep). `arabic_duration` is IMMUTABLE and nothing indexes or stores it by expression
-- (its one caller is `complaint_processing`), so no index or generated value goes stale. No app or site change for these two: both
-- show the server's label and line as sent.

CREATE OR REPLACE FUNCTION arabic_duration(d interval) RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE ms numeric; n int; h int; day_part text; hour_part text;
BEGIN
  IF d IS NULL THEN RETURN '—'; END IF;
  ms := extract(epoch FROM d) * 1000;
  IF ms < 0 THEN RETURN '—'; END IF;

  IF ms < 3600000 THEN
    n := greatest(1, round(ms / 60000)::int);
    RETURN CASE WHEN n = 1 THEN 'دقيقة واحدة'
                WHEN n = 2 THEN 'دقيقتان'
                WHEN n <= 10 THEN n || ' دقائق'
                ELSE n || ' دقيقة' END;
  END IF;

  IF ms < 86400000 THEN
    n := round(ms / 3600000)::int;
    RETURN CASE WHEN n = 1 THEN 'ساعة واحدة'
                WHEN n = 2 THEN 'ساعتان'
                WHEN n <= 10 THEN n || ' ساعات'
                ELSE n || ' ساعة' END;
  END IF;

  n := floor(ms / 86400000)::int;
  h := round((ms::bigint % 86400000) / 3600000.0)::int;
  day_part := CASE WHEN n = 1 THEN 'يوم واحد'
                   WHEN n = 2 THEN 'يومان'
                   WHEN n <= 10 THEN n || ' أيام'
                   ELSE n || ' يومًا' END;
  IF h = 0 THEN RETURN day_part; END IF;
  hour_part := CASE WHEN h = 1 THEN 'ساعة'
                    WHEN h = 2 THEN 'ساعتان'
                    WHEN h <= 10 THEN h || ' ساعات'
                    ELSE h || ' ساعة' END;
  RETURN day_part || ' و' || hour_part;
END $$;

-- Not a definer: the event trigger takes only PUBLIC and mokawlon_ro from it, which it never had. Its grants to the app and
-- the worker (the blanket default) stay as they are; the test reads them after.

CREATE OR REPLACE FUNCTION complaint_evidence_complete(p_case text, p_phone text, p_ordinal int, p_bytes bigint, p_content_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e complaint_evidence%ROWTYPE; v_id uuid := complaint_open(p_case, p_phone); v_status complaint_status;
BEGIN
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO e FROM complaint_evidence WHERE complaint_id = v_id AND ordinal = p_ordinal FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF e.completed_at IS NOT NULL THEN RETURN 'done'; END IF;
  IF p_bytes IS DISTINCT FROM e.bytes OR lower(p_content_type) IS DISTINCT FROM e.content_type THEN RETURN 'mismatch'; END IF;
  UPDATE complaint_evidence SET completed_at = now() WHERE complaint_id = v_id AND ordinal = p_ordinal;
  SELECT status INTO v_status FROM complaints WHERE id = v_id FOR UPDATE;
  -- The stage is the complainant's while the case takes evidence; once it does not, the
  -- file still lands (the bytes are there) and the line is the register's own (0278).
  PERFORM complaint_stage(v_id, v_status, 'none', 'complainant', 'أرفق مقدم الشكوى مستندًا.',
                          complaint_takes_evidence(v_id));
  RETURN 'completed';
END $$;

-- A definer: the event trigger revoked its grant on the replace. Restated as 0278 left it: the app alone.
REVOKE ALL ON FUNCTION complaint_evidence_complete(text, text, int, bigint, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_evidence_complete(text, text, int, bigint, text) TO mokawlon_app;
