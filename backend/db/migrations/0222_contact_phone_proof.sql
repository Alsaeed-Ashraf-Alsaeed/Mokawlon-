-- منصة مقاولون — a contractor's typed contact number is shown only once proved (owner decision BE).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- B2 (batch 14) lets a contractor type a contact number and a WhatsApp number. Nothing
-- proves either is theirs, so the owner decided (19 September 2026, YOUR-STEPS BE): a
-- typed number is shown on the contractor's page only after a code sent TO IT has been
-- entered back. Until then the page shows the login number, as it always has.
--
-- ## What this adds
--
--   * `contractor_profiles.contact_phone_proved_at`, `whatsapp_phone_proved_at` — when the
--     number now in the column was proved. Written only by `contact_proof_verify`; the app
--     role may read them and never write them. CLEARED BY A TRIGGER whenever the number
--     changes, so a proof never outlives the number it proved.
--   * `contact_proofs` — one pending code per contractor per kind, owner-only, like
--     `otp_requests`: the app reaches it only through the two functions.
--   * `contact_proof_issue(kind, code hash)` and `contact_proof_verify(kind, code hash)`.
--
-- ## Why a table of its own, and not `otp_requests`
--
-- `otp_requests` is keyed by the PHONE and is the sign-in code for that number. A proof
-- sent to somebody else's number through it would overwrite, cool down or lock THEIR
-- sign-in. This table is keyed by the contractor, so a proof can reach no one's sign-in.
--
-- ## Two meters, because the code goes to a number nobody has proved
--
-- Per contractor and kind: sixty seconds between codes, five a day. And per DESTINATION
-- number, whoever asks: three a day — without it, many accounts could each send a
-- stranger five messages a day, and the stranger has no way to stop it.

-- Up Migration

ALTER TABLE contractor_profiles
  ADD COLUMN contact_phone_proved_at  timestamptz,
  ADD COLUMN whatsapp_phone_proved_at timestamptz,
  -- A proof is OF a number: none without one.
  ADD CONSTRAINT contractor_profiles_contact_proved_has_number
    CHECK (contact_phone_proved_at IS NULL OR contact_phone IS NOT NULL),
  ADD CONSTRAINT contractor_profiles_whatsapp_proved_has_number
    CHECK (whatsapp_phone_proved_at IS NULL OR whatsapp_phone IS NOT NULL);
-- A new column on a column-granted table is granted to nobody (batch 4). The app reads
-- them for /me and the contractor page; it writes them never.
GRANT SELECT (contact_phone_proved_at, whatsapp_phone_proved_at) ON contractor_profiles TO mokawlon_app;

-- A changed number is unproved again, and a NEW row carries no proof at all: a proof is
-- made only by `contact_proof_verify`, whose UPDATE touches the proof column and not the
-- number, so it never fires this. Not exempt for the ETL or the owner: a proof is about
-- the number in the column, whoever wrote it. INSERT as well as UPDATE, so this is not an
-- UPDATE-only trigger a loader could skip by inserting a final state (etl/src/transitions.mjs).
CREATE FUNCTION contractor_profiles_unprove() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.contact_phone_proved_at := NULL; NEW.whatsapp_phone_proved_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.contact_phone IS DISTINCT FROM OLD.contact_phone THEN NEW.contact_phone_proved_at := NULL; END IF;
  IF NEW.whatsapp_phone IS DISTINCT FROM OLD.whatsapp_phone THEN NEW.whatsapp_phone_proved_at := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER contractor_profiles_unprove BEFORE INSERT OR UPDATE OF contact_phone, whatsapp_phone
  ON contractor_profiles FOR EACH ROW EXECUTE FUNCTION contractor_profiles_unprove();

CREATE TABLE contact_proofs (
  account_id uuid     NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  kind       text     NOT NULL CHECK (kind IN ('contact', 'whatsapp')),
  -- The number the code was sent to: a proof is refused if the column has changed since.
  phone      text     NOT NULL CHECK (phone ~ '^\+[0-9]{6,15}$'),
  code_hash  bytea    NOT NULL CHECK (length(code_hash) = 32),
  attempts   smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  issued_at  timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, kind),
  CHECK (expires_at > issued_at)
);
REVOKE ALL ON contact_proofs FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
-- And row security with NO policy, as 0190 does for the other owner-only tables: with no
-- privilege and no policy, a grant added by mistake later still reads nothing.
ALTER TABLE contact_proofs ENABLE ROW LEVEL SECURITY;

-- Issues a code for the caller's own number of `p_kind`. Outcomes, not raises, for what a
-- person does (a cooldown, a cap, no number yet); raises for what a caller gets wrong.
CREATE FUNCTION contact_proof_issue(p_kind text, p_code_hash bytea,
                                    OUT outcome text, OUT phone text, OUT retry_after int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); num text; proved timestamptz; last timestamptz;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('contact', 'whatsapp') OR p_code_hash IS NULL OR length(p_code_hash) <> 32 THEN
    RAISE EXCEPTION 'a kind (contact or whatsapp) and a 32-byte code hash are required' USING ERRCODE = '22023';
  END IF;
  -- Locked: two requests for one contractor queue, so the cooldown below is not raced.
  SELECT CASE p_kind WHEN 'contact' THEN p.contact_phone ELSE p.whatsapp_phone END,
         CASE p_kind WHEN 'contact' THEN p.contact_phone_proved_at ELSE p.whatsapp_phone_proved_at END
    INTO num, proved
    FROM contractor_profiles p WHERE p.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'not_a_contractor'; RETURN; END IF;
  IF num IS NULL THEN outcome := 'no_number'; RETURN; END IF;
  IF proved IS NOT NULL THEN outcome := 'already_proved'; RETURN; END IF;
  SELECT c.issued_at INTO last FROM contact_proofs c WHERE c.account_id = me AND c.kind = p_kind;
  IF last IS NOT NULL AND last > now() - interval '60 seconds' THEN
    outcome := 'cooldown';
    retry_after := greatest(1, ceil(extract(epoch FROM last + interval '60 seconds' - now()))::int);
    RETURN;
  END IF;
  IF NOT rate_limit_take('contact_proof', me::text || ':' || p_kind, NULL, NULL, 5)
     OR NOT rate_limit_take('contact_proof_to', num, NULL, NULL, 3) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  INSERT INTO contact_proofs (account_id, kind, phone, code_hash, expires_at)
  VALUES (me, p_kind, num, p_code_hash, now() + interval '5 minutes')
  ON CONFLICT (account_id, kind) DO UPDATE
    SET phone = EXCLUDED.phone, code_hash = EXCLUDED.code_hash, attempts = 0,
        issued_at = now(), expires_at = EXCLUDED.expires_at;
  outcome := 'sent'; phone := num;
END $$;

-- Checks a code. A wrong one is COUNTED and answered, not raised, so the attempt commits.
CREATE FUNCTION contact_proof_verify(p_kind text, p_code_hash bytea,
                                     OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); cur contact_proofs%ROWTYPE; num text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- A NULL hash is a caller that failed to compute one, never a wrong code (0020's lesson).
  IF p_kind IS NULL OR p_kind NOT IN ('contact', 'whatsapp') OR p_code_hash IS NULL THEN
    RAISE EXCEPTION 'a kind (contact or whatsapp) and a code hash are required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM contact_proofs c WHERE c.account_id = me AND c.kind = p_kind FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE contact_proofs SET attempts = attempts + 1 WHERE account_id = me AND kind = p_kind
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.code_hash <> p_code_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  -- The number must still be the one the code went to: a proof of an old number proves nothing.
  SELECT CASE p_kind WHEN 'contact' THEN p.contact_phone ELSE p.whatsapp_phone END INTO num
    FROM contractor_profiles p WHERE p.account_id = me FOR UPDATE;
  DELETE FROM contact_proofs WHERE account_id = me AND kind = p_kind;
  IF num IS DISTINCT FROM cur.phone THEN outcome := 'no_pending_code'; attempts_remaining := NULL; RETURN; END IF;
  IF p_kind = 'contact' THEN
    UPDATE contractor_profiles SET contact_phone_proved_at = now() WHERE account_id = me;
  ELSE
    UPDATE contractor_profiles SET whatsapp_phone_proved_at = now() WHERE account_id = me;
  END IF;
  outcome := 'ok'; attempts_remaining := NULL;
END $$;

-- The application alone: the worker proves nobody's number, the reporting role acts for no one.
REVOKE ALL ON FUNCTION contact_proof_issue(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION contact_proof_verify(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION contact_proof_issue(text, bytea) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION contact_proof_verify(text, bytea) TO mokawlon_app;
REVOKE ALL ON FUNCTION contractor_profiles_unprove() FROM PUBLIC;
