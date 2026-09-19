-- منصة مقاولون — a code verifies once.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0020 kept the Firebase function's idempotent retry: a second correct verify inside the
-- code's five minutes answered `ok` again, for a client that never received the first
-- answer, and the retry's proof replaced the first one. With sign-in split into A2 and A3
-- that retry became a door (mokawlon-47, batch 11):
--
--   * whoever holds the code could verify again and mint a SECOND signup ticket, and the
--     replacement proof killed the ticket the first verify had handed out;
--   * after a sign-in spent the proof (`consumed_at`), the retry still answered `ok`, and
--     `otp_account` then refused the new proof as missing — a 500 on the second try.
--
-- Now a verified row answers `no_pending_code`, before the hash is compared, so the answer
-- says nothing about the code. A client that lost the first answer asks for a new code
-- once the sixty-second cooldown has passed: `otp_issue` clears `verified_at`,
-- `proof_hash` and `consumed_at` on a new code. The rest of the function is 0020's,
-- unchanged, including the argument checks at the top and its notes.

-- Up Migration

CREATE OR REPLACE FUNCTION otp_verify(p_phone text, p_hash bytea, p_proof_hash bytea,
                                      OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur otp_requests%ROWTYPE; p_max_attempts int := otp_max_attempts();
BEGIN
  -- A NULL argument is a caller that failed to compute one, never a wrong code: without
  -- this line `x <> NULL` skipped the wrong-code branch and a NULL hash was a login (0020).
  IF p_phone IS NULL OR p_hash IS NULL OR p_proof_hash IS NULL THEN
    RAISE EXCEPTION 'a phone, a hash and a proof are all required to verify a code'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM otp_requests WHERE phone = p_phone FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;

  -- One verification per code. Nothing is counted and nothing is compared.
  IF cur.verified_at IS NOT NULL THEN outcome := 'no_pending_code'; RETURN; END IF;

  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;

  -- The demo meter, charged before the per-code budget is consulted (0020).
  IF cur.is_demo AND NOT rate_limit_take('otp_demo', p_phone, NULL, NULL,
                                         otp_demo_max_attempts_per_day()) THEN
    outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN;
  END IF;

  IF cur.attempts >= p_max_attempts THEN
    outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN;
  END IF;

  UPDATE otp_requests SET attempts = attempts + 1 WHERE phone = p_phone
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(p_max_attempts - cur.attempts, 0);

  -- Safe only because `p_hash` is NULL-checked at the top.
  IF cur.code_hash <> p_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  UPDATE otp_requests SET verified_at = now(), proof_hash = p_proof_hash WHERE phone = p_phone;
  outcome := 'ok';
END $$;
-- Restated, because a replaced definer here has lost its grants before (0020's set, as it is).
REVOKE ALL ON FUNCTION otp_verify(text, bytea, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION otp_verify(text, bytea, bytea) TO mokawlon_app, mokawlon_worker;
