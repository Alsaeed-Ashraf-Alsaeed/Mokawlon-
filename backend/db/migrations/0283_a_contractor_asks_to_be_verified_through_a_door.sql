-- Up Migration

-- 0283 — batch 46a (P1, P2, P3): a contractor asks to be verified through a door, with a
-- checked upload.
--
-- 0110 let the application role write the submission's own columns directly and had the
-- trigger normalise the rest — «a client may only ever ask; the platform decides». The
-- file, though, was a `verification_documents` row whose `object_path` the client named:
-- since 0230 a document is an UPLOAD (`verification_doc`, signed into `verification/<me>/…`,
-- completed once the store has confirmed it), so the door takes the upload's id and copies
-- the key from the row the store confirmed — never a path the client typed. The row now
-- names its upload, and the uploads sweep's list of referencing columns grows by one (the
-- eighth): a document a request holds is not a detached upload.
--
-- The door is the one writer the API uses; the column grants 0110 gave the app role stay as
-- they are (0110's own test pins them both ways), so nothing this migration does widens or
-- narrows what a direct write could do — it adds the path the API takes.

ALTER TABLE verification_documents ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
COMMENT ON COLUMN verification_documents.upload_id IS 'The checked upload the key was copied from (0283); NULL for a row the ETL loaded.';
-- `uploads_detached` asks "does anything reference this upload" through this index.
CREATE INDEX verification_documents_upload ON verification_documents (upload_id) WHERE upload_id IS NOT NULL;
GRANT SELECT (upload_id) ON verification_documents TO mokawlon_ro;

CREATE OR REPLACE FUNCTION uploads_detached(p_limit integer DEFAULT 200)
RETURNS TABLE(id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM verification_documents d WHERE d.upload_id = u.id)   -- 0283
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- P1. The submission: the caller's own, a contractor's, with a document that is a completed
-- `verification_doc` upload of theirs. Everything the trigger decides — pending, the note,
-- a malformed number refused for free — is answered back, so the route says what happened.
CREATE FUNCTION verification_submit(p_document verification_document, p_number text, p_upload uuid,
                                    OUT outcome text, OUT status verification_status, OUT note text, OUT submissions int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); u uploads%ROWTYPE; n int; v_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a submission is a signed-in contractor''s' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = me) THEN outcome := 'not_a_contractor'; RETURN; END IF;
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

-- P3. Withdraw: a PENDING request is the contractor's to take back; a verdict is not.
CREATE FUNCTION verification_withdraw(OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); s verification_status;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a withdrawal is a signed-in contractor''s' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  SELECT r.status INTO s FROM verification_requests r WHERE r.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'none'; RETURN; END IF;
  IF s <> 'pending' THEN outcome := 'decided'; RETURN; END IF;
  DELETE FROM verification_requests WHERE account_id = me;
  outcome := 'withdrawn';
END $$;

REVOKE ALL ON FUNCTION verification_submit(verification_document, text, uuid), verification_withdraw()
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_submit(verification_document, text, uuid), verification_withdraw() TO mokawlon_app;
REVOKE ALL ON FUNCTION uploads_detached(integer) FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
