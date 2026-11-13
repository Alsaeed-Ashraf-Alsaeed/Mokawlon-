-- منصة مقاولون — 0444 (the race sweep after item 12): what an account writes while it is leaving waits for the leaving.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. A deletion ends what the account has left live, by name, in its own transaction (0428, 0435, 0441): its pending quotes
-- are withdrawn and their customers told, its open projects are closed, and the closing UPDATE of `accounts` takes everything it
-- shows off the boards (0175's trigger: `owner_visible` false on its goods, properties, sponsored ads, directory row and
-- projects). Each of those statements sees what was committed when it ran. The account's sign-ins end only when the deletion
-- commits, so a request it made a moment earlier can still write, and nothing it writes then is seen by any of them. Measured on a
-- fresh database, in both orders (the deletion first, the write first; 0440's lesson: a window open one way is open both ways):
--   * a contractor's directory row written while its account was being deleted stayed `owner_visible` = true: the directory
--     listed an account that had left. The same trigger gives a good, a property, a sponsored ad and a project its visibility,
--     so each of them was open to the same thing, and to the same thing with a suspension.
--   * a quote the account filed on somebody else's open project stayed pending after the deletion: its customer was never told
--     it was withdrawn (0428), and it stood to be hired from an account that had gone. The second door to the same row, a
--     re-filed quote (application_requote: rejected or withdrawn back to pending), never read the contractor's account either,
--     and it read the project with no lock, so a re-file on the project of a customer who was leaving missed 0398's closing too.
-- Read and left as they are, both closed already: a NEW quote on the LEAVER'S project (the gate below locks the project FOR
-- SHARE, and the deletion locks its open projects FOR UPDATE, 0398), and the leaver's own deal proposal (its door locks the ad's
-- row FOR UPDATE and reads the ad live after it; the deletion's trigger updates that row).
--
-- WHAT. Three functions, each restated from its last text (0301's method), all in 0440's shape: the account's row FOR SHARE,
-- which a deletion, a suspension or an edit of that account holds FOR NO KEY UPDATE (0412), so SHARE waits for it.
--   * trg_set_owner_visible (0175): ONE word, the owner's row is read FOR SHARE. A write while a deletion is open waits for it and
--     reads the account as the deletion left it, so the row is written hidden. A write first holds the row, the deletion waits
--     at its first statement, and then every statement of it sees the write and ends it with the rest. A suspension and the end
--     of one are waited for the same way, so a row written in that moment gets the visibility the account has after it.
--   * trg_applications_gate (0341): TWO statements. The contractor's row FOR SHARE first, before the project's (accounts first,
--     the order every account path keeps). And, after the loader's return (the load carries quotes of accounts that left since),
--     a contractor whose account has left files nothing: 42501 `session_invalid`, the refusal of a sign-in that has ended, which
--     the API already answers 401 `session_revoked` in one place (core's isSessionEnded), and the constraint
--     `quote_contractor_here`. A quote first is waited for by the deletion, which then withdraws it and tells its customer.
--   * application_requote (0257): the same two statements after the quote's own lock and its ownership check (so the refusal is
--     reached for one's own quote only), and its project read FOR SHARE (ONE word), as the gate reads it. The quote is locked
--     before the account here, by this function and by core before it, and that order never meets the deletion's: a deletion
--     waits on a quote only while that quote is pending, and this function moves only one that is not.
-- COST. One row lock on the account each time one of these rows is written; a second lock in the same transaction is no work,
-- so a load locks each account once. A notice to that account (a foreign key's KEY SHARE) and a deal proposal naming it (SHARE
-- beside SHARE) never wait for it; an edit of the account waits for one write, and a write for one edit.

-- trg_set_owner_visible
CREATE OR REPLACE FUNCTION trg_set_owner_visible() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner_ uuid;
BEGIN
  -- THE TWO PATHS THE TRIGGER ON `accounts` CANNOT SEE.
  --
  -- INSERT: a suspended seller who creates an advert gets a row the account
  -- trigger will never fire for, so it would default to visible and appear on
  -- the board. Not a detail of that trigger; the half of the mechanism that
  -- lives on this side.
  --
  -- UPDATE OF the owner column: a row re-pointed at a different account keeps
  -- the PREVIOUS owner's visibility. The app cannot do it — the owner column is
  -- locked, and that is measured — so it takes the owner role, a repair script
  -- or a future loader. Latent rather than live, and one word to close while the
  -- pattern is being written rather than three tables later.
  -- (`mokawlon-2f`, who enumerated the five write paths and then checked which
  -- of them the built version actually had.)
  owner_ := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  -- 0444: the owner's row FOR SHARE. A deletion, a suspension or the end of one that is still open holds it FOR NO KEY UPDATE,
  -- so this waits and reads what it decided; the account trigger, which runs only when it commits, would never see this row.
  SELECT a.deleted_at IS NULL AND NOT account_is_suspended(a)
    INTO NEW.owner_visible
    FROM accounts a WHERE a.id = owner_ FOR SHARE;
  RETURN NEW;
END $$;
-- A trigger function: EXECUTE is never checked when it fires, and it holds nothing but the owner's (as installed).
REVOKE ALL ON FUNCTION trg_set_owner_visible() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- trg_applications_gate
CREATE OR REPLACE FUNCTION trg_applications_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE parent requests%ROWTYPE;
BEGIN
  -- 0444: the contractor's account row FOR SHARE, before the project's (accounts first). A deletion of that account that is still
  -- open holds it FOR NO KEY UPDATE, so this waits and the check after the loader's return reads what it decided; a quote that
  -- holds it first is waited for by the deletion, which then withdraws it and tells its customer (0428).
  PERFORM 1 FROM accounts WHERE id = NEW.contractor_id FOR SHARE;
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
  -- 0444: AN ACCOUNT THAT HAS LEFT FILES NO QUOTE. Read after the lock above, so a deletion that was open has committed. The
  -- caller's sign-in ended with it: the refusal is that one (0221's words), which the API answers 401 `session_revoked`.
  IF EXISTS (SELECT 1 FROM accounts WHERE id = NEW.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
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

-- application_requote
CREATE OR REPLACE FUNCTION application_requote(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; r requests%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 're-filing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  -- 0444: the contractor's account row FOR SHARE, then AN ACCOUNT THAT HAS LEFT RE-FILES NO QUOTE (the gate's two statements).
  -- After the quote's own lock and the check that it is the caller's, so only one's own quote reaches the refusal.
  PERFORM 1 FROM accounts WHERE id = a.contractor_id FOR SHARE;
  IF NOT app_is_etl() AND EXISTS (SELECT 1 FROM accounts WHERE id = a.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
  IF a.status NOT IN ('rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'only a rejected or withdrawn quote is re-filed; this one is %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_refilable';
  END IF;
  -- 0444: the project FOR SHARE, as the gate reads it: a deletion of its customer that is still open holds it FOR UPDATE (0398),
  -- so this waits and reads it closed; a re-file that holds it first is waited for, and its contractor is told of the closing.
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR SHARE;
  IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  -- Undecided again, so without the moments of the decision and the withdrawal
  -- it is undoing: a pending row carrying `decided_at` reads as decided to
  -- anything that asks (`mokawlon-2f`).
  UPDATE applications SET status = 'pending', decided_at = NULL, withdrawn_at = NULL
   WHERE id = p_application;
END $$;
-- As installed (0257): the app's door, and nobody else's.
REVOKE ALL ON FUNCTION application_requote(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_requote(uuid) TO mokawlon_app;
