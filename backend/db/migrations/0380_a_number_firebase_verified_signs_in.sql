-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0380 — FIREBASE-SMS (owner, 7 Nov, first-hand: "sms with firebase"; "app sender for the whatsapp and firebase for
-- sms"): a number Firebase verified by SMS signs in as a code checked by A2 does.
--
-- A sign-in's proof is a verified `otp_requests` row: `otp_verify` marks it, and `otp_account`, `signup_ticket_issue`,
-- `otp_bind_account` and `session_start` each ask for it by its proof hash. Firebase sends and checks the SMS code
-- itself, so no code of ours exists to check. What the API holds instead is a Firebase ID token for the number, whose
-- signature, project, freshness and provider it has checked (backend/api/src/firebase-token.ts). This door records
-- that verification as the same row, so everything after it is A2's, unchanged: who the number signs in to, the
-- sign-up ticket, consent, suspension, the session.
--
-- The trust is the one A1 and A2 already give the app role: A1 hands the API the code it issues, so the API could
-- always prove any number to itself. What this door adds is a token seen ONCE (`firebase_token_uses`, by hash: a
-- retry with a freshly refreshed token is a new hash and passes, the same token twice does not) and the same daily
-- meter A1 takes per number (`otp_send`), so an SMS sign-in is not a way around it.
--
--   otp_verify_firebase(phone, proof_hash, token_hash, ip) → 'ok' | 'token_used' | 'daily_limit'
--
-- A pending WhatsApp code for the number is replaced, as a new A1 replaces one: the number has just been proved
-- another way. The row's `code_hash` is the token's hash — 32 bytes no code can match, since `otp_verify` answers a
-- verified row `no_pending_code` before it compares anything.

-- Up Migration

CREATE TABLE firebase_token_uses (
  token_hash bytea PRIMARY KEY CHECK (length(token_hash) = 32),
  used_at    timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE firebase_token_uses IS
  'FIREBASE-SMS (0380): each Firebase ID token signs in once. Kept two hours, past the token''s own hour of life; otp_verify_firebase drops older rows.';
-- The door's own sweep: `DELETE … WHERE used_at < now() - interval '2 hours'` on every call.
CREATE INDEX firebase_token_uses_used ON firebase_token_uses (used_at);
ALTER TABLE firebase_token_uses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON firebase_token_uses FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION otp_verify_firebase(p_phone text, p_proof_hash bytea, p_token_hash bytea, p_ip inet DEFAULT NULL,
                                    OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_phone IS NULL OR p_proof_hash IS NULL OR p_token_hash IS NULL THEN
    RAISE EXCEPTION 'a phone, a proof and the token''s hash are all required' USING ERRCODE = '22023';
  END IF;
  DELETE FROM firebase_token_uses WHERE used_at < now() - interval '2 hours';
  IF EXISTS (SELECT 1 FROM firebase_token_uses WHERE token_hash = p_token_hash) THEN
    outcome := 'token_used'; RETURN;
  END IF;
  -- A1's meter for the number, not a new one: a day's sign-ins are counted however the code arrived. A demo number
  -- never comes this way (its fixed code is A2's).
  IF NOT rate_limit_take('otp_send', p_phone, NULL, NULL, otp_max_sends_per_day()) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  -- Two calls racing with one token: the second insert finds the first and is the replay.
  INSERT INTO firebase_token_uses (token_hash) VALUES (p_token_hash) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN outcome := 'token_used'; RETURN; END IF;
  INSERT INTO otp_requests (phone, code_hash, channel, expires_at, attempts, last_sent_at, is_demo,
                            verified_at, proof_hash, request_ip)
       VALUES (p_phone, p_token_hash, 'sms', now() + interval '5 minutes', 0, now(), false, now(), p_proof_hash, p_ip)
  ON CONFLICT (phone) DO UPDATE
          SET code_hash = EXCLUDED.code_hash, channel = 'sms', expires_at = EXCLUDED.expires_at, attempts = 0,
              last_sent_at = now(), is_demo = false, verified_at = now(), verified_account = NULL, consumed_at = NULL,
              proof_hash = EXCLUDED.proof_hash, request_ip = coalesce(EXCLUDED.request_ip, otp_requests.request_ip);
  outcome := 'ok';
END $$;
COMMENT ON FUNCTION otp_verify_firebase(text, bytea, bytea, inet) IS
  'FIREBASE-SMS (0380): records a number the API proved with a Firebase ID token as verified, under A2''s proof, once per token and within A1''s daily meter.';
REVOKE ALL ON FUNCTION otp_verify_firebase(text, bytea, bytea, inet) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION otp_verify_firebase(text, bytea, bytea, inet) TO mokawlon_app;
