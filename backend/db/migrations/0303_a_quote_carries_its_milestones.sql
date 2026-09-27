-- منصة مقاولون — a quote carries its milestones (H5-1a).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- A contractor may bid in milestones — «كم، ومتى، وعلى ماذا» rather than a lump sum — and on Firebase
-- the list rode inside the offer document (`proposedStages`, at most twelve). Here it is
-- `proposed_stages` (0040): the ETL loads it, `trg_proposed_stages_offer` lets only the quote's own
-- contractor write it and nobody once the quote is hired — and yet NOTHING the app role can reach
-- writes it. Its column grants lock `application_id` (0040's app_lock_cols), so an INSERT cannot name
-- the quote a milestone belongs to, and D13, which files a quote, takes no milestones. An API build
-- could not file a staged bid at all. This door is the writer.
--
-- THE WHOLE LIST, REPLACED — the photo doors' rule. The contractor sends the milestones as they now
-- stand, in order, and a re-file that sends none clears them: D13 replaces the quote, an omitted field
-- lands on its default, and no milestones is a lump-sum bid.
--
-- KEYED BY THE PROJECT, not the quote id. A contractor has one quote per project and the door finds
-- theirs, so it cannot be pointed at somebody else's: no quote of the caller's on that project — not
-- theirs, not there — is one answer, `unknown`.
--
-- Refused by name:
--   unknown            no quote of the caller's on that project
--   already_approved   a hired quote's milestones are what was agreed (the trigger refuses it too;
--                      asked first here so the answer has a name)
--   not_undecided      only an undecided quote's terms change — D13 re-files a rejected or withdrawn
--                      quote back to undecided BEFORE it sets the milestones, so this is not met there
--   too_many_stages    more than twelve (`ordinal BETWEEN 1 AND 12`)
--   duplicate_stage    one key twice — the table's UNIQUE (application_id, stage_key), said first

-- Up Migration

CREATE FUNCTION quote_stages_set(p_request_id uuid, p_stages jsonb, OUT outcome text, OUT stages integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); quote_id uuid; quote_status application_status; want int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_stages IS NULL OR jsonb_typeof(p_stages) <> 'array' THEN
    RAISE EXCEPTION 'a project id and a list of milestones are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry an object with a key and a title, both text. The numbers and the note default, and
  -- the table's CHECKs hold their ranges. The route's schema says all of it first; the door says the
  -- shape again, because it is the door.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stages) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object'
                 OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                 OR jsonb_typeof(e.v->'title') IS DISTINCT FROM 'string'
                 OR (e.v ? 'amount' AND jsonb_typeof(e.v->'amount') <> 'number')
                 OR (e.v ? 'durationDays' AND jsonb_typeof(e.v->'durationDays') <> 'number')
                 OR (e.v ? 'note' AND jsonb_typeof(e.v->'note') <> 'string')) THEN
    RAISE EXCEPTION 'each milestone is an object with a key and a title' USING ERRCODE = '22023';
  END IF;
  stages := 0;
  want := jsonb_array_length(p_stages);
  IF want > 12 THEN outcome := 'too_many_stages'; RETURN; END IF;
  -- The caller's own quote on this project, locked: two saves of one quote queue rather than
  -- interleave their milestones.
  SELECT id, status INTO quote_id, quote_status
    FROM applications WHERE request_id = p_request_id AND contractor_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF quote_status = 'approved' THEN outcome := 'already_approved'; RETURN; END IF;
  IF quote_status <> 'pending' THEN outcome := 'not_undecided'; RETURN; END IF;
  IF (SELECT count(DISTINCT e.v->>'stageKey') FROM jsonb_array_elements(p_stages) AS e(v)) <> want THEN
    outcome := 'duplicate_stage'; RETURN;
  END IF;

  DELETE FROM proposed_stages WHERE application_id = quote_id;
  INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note)
  SELECT quote_id, w.n::smallint, w.v->>'stageKey', w.v->>'title',
         coalesce((w.v->>'amount')::numeric, 0), coalesce((w.v->>'durationDays')::smallint, 0),
         coalesce(w.v->>'note', '')
    FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS w(v, n);
  GET DIAGNOSTICS stages = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION quote_stages_set(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_stages_set(uuid, jsonb) TO mokawlon_app;
