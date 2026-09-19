-- منصة مقاولون — which account a verified number signs in to, told only to the verifier.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- A2 (`POST /auth/otp/verify`) checks a code with `otp_verify`, and must then know whether
-- the number has an account: an existing one signs in (`otp_bind_account`, `session_start`,
-- both of which need the account's id), and a new one is handed a signup ticket. The API
-- asks as `mokawlon_app` with no identity yet, and `accounts_read` (0190) shows that role an
-- account only when it is a contractor, itself, or somebody on a page or in a deal with it.
-- A CUSTOMER'S ACCOUNT IS INVISIBLE, so without this a returning customer would be sent to
-- register, and refused there as `already_registered`: no customer could sign in.
--
-- Widening `accounts_read` is the wrong door: it would show every account to every caller.
-- This function answers ONE question, for ONE number, and only to a caller holding the
-- proof `otp_verify` minted for that number's verification — live (fifteen minutes, the
-- window `session_start` and `signup_ticket_issue` use) and not yet spent on a sign-in.
-- Without the code there is no proof, so it cannot be used to ask whether a number is
-- registered: A1 already answers every well-formed number alike, and this keeps it so.
--
-- It returns NULL for a number with no account, which is the "new" answer A2 needs. A
-- deleted or suspended account is returned too: `session_start` refuses both with its own
-- reason, and the verifier owns the number.

-- Up Migration

CREATE FUNCTION otp_account(p_phone text, p_proof_hash bytea)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who uuid;
BEGIN
  -- A missing argument is a caller that failed to compute one, never "no account":
  -- the safe spelling of every guard in 0020, for the reason `otp_verify` records.
  IF p_phone IS NULL OR p_proof_hash IS NULL THEN
    RAISE EXCEPTION 'a phone and the proof of its verification are both required'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM otp_requests o
                  WHERE o.phone = p_phone AND o.proof_hash = p_proof_hash
                    AND o.verified_at > now() - interval '15 minutes'
                    AND o.consumed_at IS NULL) THEN
    RAISE EXCEPTION 'proof_missing: which account a number signs in to is told only to the caller that verified it'
      USING ERRCODE = '42501';
  END IF;
  SELECT a.id INTO who FROM accounts a WHERE a.phone = p_phone;
  RETURN who;
END $$;
-- The application alone: default privileges would also hand it to the worker, which signs
-- nobody in, and to the reporting role. Revoked by name, as 0165 does for its definers.
REVOKE ALL ON FUNCTION otp_account(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION otp_account(text, bytea) TO mokawlon_app;
