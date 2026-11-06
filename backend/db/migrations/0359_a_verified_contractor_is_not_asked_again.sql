-- Up Migration

-- 0359 — a verified contractor is not asked again (VERIFY-RESUBMIT; rev11's review of VERIFY-API, WP2, measured).
--
-- P1 (verification_submit, 0283) took a request from any contractor, so a verified one who sent it directly went
-- verified -> PENDING: the trigger (0110) resets the request and the badge follows it off the public pages, for a
-- number nobody had asked to change. Neither client offers it (both canSubmit: unverified or rejected), and a rule a
-- client keeps holds only for that client, so the door keeps it too: a verified ACCOUNT is refused by name,
-- `already_verified`, before anything is written.
--
-- Not refused, on purpose: a PENDING request is still replaced by a new one (0284's verdict refuses a replaced
-- submission by its count, and that is tested); a REJECTED or never-asked contractor asks as before; and a renamed
-- one, whose account the rename un-verified (0110 decision Y, 0357) while the request row still says verified,
-- asks again as the rename's own sentence tells them to. So the test is the account's badge, not the request's
-- status.
--
-- The function is restated whole, from 0283 with this one check added after the contractor's; everything else is
-- 0283's, word for word, but the request row it locks. Its grants are restated after it: here a function comes back
-- from a replace without them (batch 5e; 0247), measured on this one (mokawlon_app's EXECUTE gone, `proacl`).

CREATE OR REPLACE FUNCTION verification_submit(p_document verification_document, p_number text, p_upload uuid,
                                    OUT outcome text, OUT status verification_status, OUT note text, OUT submissions int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); u uploads%ROWTYPE; n int; v_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a submission is a signed-in contractor''s' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = me) THEN outcome := 'not_a_contractor'; RETURN; END IF;
  -- 0359: a verified account is not asked again. The badge is the ACCOUNT's (a rename takes it and leaves the
  -- request verified, and that contractor must be able to ask again), read after the request row is locked, so a
  -- verdict landing meanwhile is waited for and then seen (the verdict locks the request row first, then its
  -- trigger the account's: the same order).
  PERFORM 1 FROM verification_requests r WHERE r.account_id = me FOR UPDATE;
  IF (SELECT a.verification_status FROM accounts a WHERE a.id = me) = 'verified' THEN
    outcome := 'already_verified'; RETURN;
  END IF;
  IF p_document IS NULL OR p_upload IS NULL THEN outcome := 'document_required'; RETURN; END IF;
  SELECT * INTO u FROM uploads WHERE id = p_upload AND account_id = me AND kind = 'verification_doc'
     AND completed_at IS NOT NULL AND detached_at IS NULL;
  IF NOT FOUND THEN outcome := 'unknown_document'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM verification_documents d WHERE d.account_id = me AND d.object_path = u.object_key) THEN
    outcome := 'duplicate_document'; RETURN;
  END IF;
  SELECT coalesce(max(ordinal), 0) + 1 INTO n FROM verification_documents WHERE account_id = me;
  IF n > 50 THEN outcome := 'too_many_documents'; RETURN; END IF;
  INSERT INTO verification_documents (account_id, ordinal, object_path, content_type, bytes, uploaded_at, upload_id)
  VALUES (me, n, u.object_key, u.content_type, u.bytes, coalesce(u.completed_at, now()), u.id);
  SELECT a.name INTO v_name FROM accounts a WHERE a.id = me;
  -- The trigger (0110) does the rest: born pending, the note, the number checked, a
  -- resubmission counted and every mirror reset.
  INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal, submitted_at)
  VALUES (me, left(coalesce(v_name, ''), 120), p_document, left(btrim(coalesce(p_number, '')), 40), n, now())
  ON CONFLICT (account_id) DO UPDATE
    SET contractor_name = EXCLUDED.contractor_name, document = EXCLUDED.document,
        document_number = EXCLUDED.document_number, document_ordinal = EXCLUDED.document_ordinal,
        submitted_at = now();
  SELECT r.status, r.note, r.submissions INTO status, note, submissions FROM verification_requests r WHERE r.account_id = me;
  outcome := 'submitted';
END $$;

-- 0283's, restated: EXECUTE to the application only.
REVOKE ALL ON FUNCTION verification_submit(verification_document, text, uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_submit(verification_document, text, uuid) TO mokawlon_app;
