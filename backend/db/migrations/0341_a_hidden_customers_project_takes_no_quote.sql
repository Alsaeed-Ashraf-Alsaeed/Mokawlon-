-- منصة مقاولون — a project whose customer is deleted or suspended takes no quote, whoever files it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D13 (core's fileQuote) reads `requests` as the caller, and as the caller row security's moderator arm admits a project
-- whose `owner_visible` is false. `trg_applications_gate` is SECURITY DEFINER and asked the status and `deleted_at`
-- only. Measured by the W-8d review (F1), through core's own fileQuote: an elevated moderator with a contractor
-- profile filed a quote on a suspended customer's open project, pending, and its applications_count rose to 1, where
-- another contractor was answered unknown_request and nothing was stored. (0340 put the flag in both project views;
-- D13 reads neither.)
--
-- Two places, for two reasons. Core asks the flag in the read it already makes and answers unknown_request, the
-- answer row security gives everyone else: that holds a REFILE too, which is an UPDATE of the contractor's own quote
-- and which this trigger, BEFORE INSERT only, never sees. And the gate refuses an insert on such a project, after its
-- ETL bypass, so no door that inserts a quote, through core or not, files one: the load still carries the quotes filed
-- on a project before its customer's suspension.
--
-- The function as 0306 left it, with one check added after the open check, and its privileges restated as 0306 states
-- them (none: it is a trigger).
CREATE OR REPLACE FUNCTION trg_applications_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE parent requests%ROWTYPE;
BEGIN
  SELECT * INTO parent FROM requests WHERE id = NEW.request_id FOR SHARE;
  -- NOT FOUND IS A REFUSAL, never a pass.
  --
  -- Every test below reads a field of `parent`, and a field of an empty record
  -- is NULL: `parent.status <> 'open'` is NULL, an IF on NULL does not fire, and
  -- the guard waves the row through. SECURITY DEFINER above fixes the case where
  -- the row exists and the CALLER cannot see it; this fixes the case where it is
  -- genuinely gone. Both are "the row I needed is not there", and only one of
  -- them is about visibility.
  --
  -- `complaint_evidence_guard` is the one function in this schema that got this
  -- right from the start — `IF want IS NULL OR position(...) <> 1` puts
  -- not-found in the same condition as the mismatch. (`mokawlon-90`, whose
  -- refinement this is: they proposed the definer fix and then found the better
  -- rule underneath it.)
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that project does not exist' USING ERRCODE = '23503';
  END IF;
  IF parent.customer_id = NEW.contractor_id THEN
    RAISE EXCEPTION 'a contractor cannot quote on their own project' USING ERRCODE = '23514';
  END IF;
  IF app_is_etl() THEN RETURN NEW; END IF;
  -- A QUOTE IS A CONTRACTOR'S (rev, H5-0a F2) — after the ETL's return, because Firebase never
  -- asked (`isOwner(contractorPhone)` only) and the load may carry such an offer. Nothing asked it
  -- here either, and «عروضي» then read the quote's author the project's description, the text
  -- 0305 gives a contractor and the project's own customer only. D13 asks first, by name.
  IF NOT EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = NEW.contractor_id) THEN
    RAISE EXCEPTION 'a quote is a contractor''s' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'a quote is filed pending' USING ERRCODE = '23514';
  END IF;
  IF parent.status <> 'open' OR parent.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes' USING ERRCODE = '23514';
  END IF;
  -- A PROJECT NOBODY MAY SEE TAKES NO QUOTE (0341, the W-8d review's F1): its customer is deleted or suspended. After
  -- the ETL's return, as every check after that return is, because the load carries quotes filed before a suspension.
  IF parent.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'that project is not shown' USING ERRCODE = '23514', CONSTRAINT = 'quote_project_shown';
  END IF;
  RETURN NEW;
END $$;
-- A trigger function: EXECUTE is never checked when it fires, and it held nothing but the owner's.
REVOKE ALL ON FUNCTION trg_applications_gate() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
