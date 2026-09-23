-- Up Migration

-- 0284 — batch 46b (P4, P5, P6): the verdict refuses by name, and a moderator's look at a
-- document is on the record.
--
-- `verification_decide` (0110) raised six refusals as words, four shared with the sibling
-- decision doors. Each carries its name now: moderator_elevated, verification_routed (the
-- conflict routing), verdict_status, verdict_submission, verification_missing,
-- verification_replaced (a submission replaced since the moderator read it). Body otherwise
-- 0110's to the character.
--
-- AND THE DOOR IS THE ONLY WAY IN (c8, batch 46a, built): the app role still held 0110's
-- direct INSERT/UPDATE on the two tables, so a contractor could assemble the whole ask
-- without the door — a `verification_documents` row naming ANOTHER contractor's file, no
-- upload behind it, and a pending request pointing at it. Bounded while nothing served the
-- path; this batch signs a GET for whatever `object_path` the row holds and shows it to the
-- moderator deciding the ask, which turns a forged row into document substitution. So the
-- column grants are revoked here, as this migration has done for messages, reviews and
-- complaint evidence the moment each door existed; 0110's grant pin is re-decided to match
-- (decided here, batch 46b, under Elsaid's standing word that small decisions are mine).
-- And a withdrawn ask releases its documents, so a contractor cannot fill their fifty slots
-- by using the product as designed: the rows go, their uploads are let go for the sweep.
--
-- A document is a private object (`verification/<account>/…`), reached by a GET signed for
-- sixty seconds and never by its key. WHO looked, and when, is a row — the plan's P6 «audit
-- row» — written by the door that answers the key, so a look without a row cannot happen
-- through the API. The table is the register's alone: row security on, NO policy and NO
-- grant to any role — the owner (the door, a definer) writes it, and nobody reads it but
-- the owner. FORCE stays off, as everywhere (0190): a definer's write is the owner's.

REVOKE INSERT, UPDATE ON verification_requests, verification_documents FROM mokawlon_app;
REVOKE INSERT (account_id, contractor_name, document, document_number, document_ordinal, submitted_at, legacy_date_text, updated_at),
       UPDATE (contractor_name, document, document_number, document_ordinal, submitted_at, legacy_date_text, updated_at)
  ON verification_requests FROM mokawlon_app;
REVOKE INSERT (account_id, ordinal, object_path, content_type, bytes, uploaded_at), UPDATE (content_type, bytes)
  ON verification_documents FROM mokawlon_app;
-- The declared write surface agrees: neither table is the app's to write any more.
UPDATE app_write_surface
   SET ins = false, upd = false,
       why = why || ' — since 0284 written only through verification_submit / verification_withdraw'
 WHERE table_name IN ('verification_requests', 'verification_documents');

-- P3, re-created: a withdrawn ask lets its documents go — the rows deleted, their uploads
-- marked detached so the sweep (0230) removes the objects after its hour.
CREATE OR REPLACE FUNCTION verification_withdraw(OUT outcome text)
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
  UPDATE uploads SET detached_at = now()
   WHERE detached_at IS NULL AND id IN (SELECT d.upload_id FROM verification_documents d WHERE d.account_id = me AND d.upload_id IS NOT NULL);
  DELETE FROM verification_documents WHERE account_id = me;
  outcome := 'withdrawn';
END $$;

CREATE TABLE verification_document_views (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  ordinal     smallint NOT NULL,
  viewed_by   uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  viewed_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (account_id, ordinal) REFERENCES verification_documents (account_id, ordinal) ON DELETE CASCADE
);
COMMENT ON TABLE verification_document_views IS 'Every time a moderator opened a contractor''s document through P6 (0284): who, which, when. Written by verification_document_open only.';
-- The FK's referencing side, and the two questions asked of it: "who looked at this account's papers" and "what did this moderator open".
CREATE INDEX verification_document_views_document ON verification_document_views (account_id, ordinal, viewed_at DESC, id);
CREATE INDEX verification_document_views_viewer ON verification_document_views (viewed_by, viewed_at DESC, id);
ALTER TABLE verification_document_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON verification_document_views FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- P6. The key of a document, for a GET the route signs — and the look, recorded, in the
-- same transaction. Nothing for a caller who is not elevated, and nothing for a document
-- that is not there: one answer.
CREATE FUNCTION verification_document_open(p_account uuid, p_ordinal int)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE key text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a contractor''s papers are opened by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT d.object_path INTO key FROM verification_documents d WHERE d.account_id = p_account AND d.ordinal = p_ordinal;
  IF key IS NULL THEN RETURN NULL; END IF;
  INSERT INTO verification_document_views (account_id, ordinal, viewed_by) VALUES (p_account, p_ordinal, app_account_id());
  RETURN key;
END $$;

CREATE OR REPLACE FUNCTION verification_decide(p_account uuid, p_submissions integer, p_status verification_status, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE seen int;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the badge is given by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- The only door of the four with ONE party: the account being judged is named
  -- in the argument, so there is no second interest to forget.
  IF accounts_related(app_account_id(), p_account) THEN
    RAISE EXCEPTION 'this request is routed to a moderator without a connection to it' USING ERRCODE = '42501', CONSTRAINT = 'verification_routed';
  END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'a verdict is one of two words' USING ERRCODE = '23514', CONSTRAINT = 'verdict_status';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a verdict says which submission it read' USING ERRCODE = '22023', CONSTRAINT = 'verdict_submission';
  END IF;
  -- A VERDICT IS ON THE SUBMISSION THE MODERATOR OPENED. A moderator's screen
  -- stays open for minutes, and the click verified whatever the row held at
  -- that instant, a number swapped in after they looked included
  -- (`mokawlon-2f`). The queue shows `submissions`, and the verdict carries it
  -- back. A request that has moved on is refused, distinctly from one that does
  -- not exist, as `plan_accept` does. A moderator may still change their mind
  -- about the submission they looked at.
  SELECT r.submissions INTO seen FROM verification_requests r
   WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no request to verify is open under that account' USING ERRCODE = '23503', CONSTRAINT = 'verification_missing';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the submission was replaced since the request was read; read it again'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
  UPDATE verification_requests
     SET status = p_status,
         note = left(coalesce(nullif(btrim(coalesce(p_note, '')), ''),
                              CASE WHEN p_status = 'verified'
                                   THEN 'تم توثيق حسابك بعد المراجعة'
                                   ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500),
         decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;
END $function$;

REVOKE ALL ON FUNCTION verification_decide(uuid, integer, verification_status, text), verification_document_open(uuid, int), verification_withdraw()
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_decide(uuid, integer, verification_status, text), verification_document_open(uuid, int), verification_withdraw() TO mokawlon_app;
