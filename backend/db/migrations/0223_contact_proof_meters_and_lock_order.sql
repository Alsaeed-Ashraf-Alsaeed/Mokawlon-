-- منصة مقاولون — the contact-number proof: one lock order, meters that cannot lock an owner out, nothing charged on a refusal.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Three things `mokawlon-a0` built against 0222 (batch 15):
--
-- 1. A DEADLOCK. `contact_proof_verify` locked its `contact_proofs` row and then the
--    contractor's profile row; `contact_proof_issue` locks the profile and then upserts the
--    proof. A verify and a re-issue together took the two locks in opposite orders, and one
--    of them was a 500 ("deadlock detected"). Verify now locks the PROFILE first, the order
--    issue and B2's `updateMe` use — which also serialises it against a PATCH of the number,
--    the thing its number check is about.
--
-- 2. THE DESTINATION METER LOCKED OWNERS OUT. Three codes a day to any number, whoever
--    asked: one attacker account, three asks a minute apart, and the number's real holder
--    could not prove it for the rest of the Riyadh day — and a refused ask still spent the
--    holder's own account meter, because `NOT a OR NOT b` took the account's token before
--    the destination refused. Now:
--      * per contractor and kind      — 5 a day (unchanged): what one account may ask;
--      * per contractor and number    — 2 a day: what one account may send one number;
--      * per number, whoever asks     — 10 a day: the stranger's ceiling.
--    So shutting a number out takes five accounts, each with a phone it proved to sign in.
--    And the three are taken TOGETHER or not at all: a refusal rolls all three back, so a
--    refused ask costs nobody anything.
--
-- 3. (Only a note here.) The proof code goes through the sign-in sender; the API now tells
--    the sender WHICH message it is (`purpose`), so a gateway cannot default to the login
--    template. The recipient's wording is a decision for when the WhatsApp gateway is ported.
--
-- Restore note (a0, low): the unprove trigger fires on INSERT, so a DATA-ONLY restore into
-- an existing schema clears every proof unless it runs with `--disable-triggers`. A full
-- restore is safe: the trigger is created after the data.

-- Up Migration

CREATE OR REPLACE FUNCTION contact_proof_issue(p_kind text, p_code_hash bytea,
                                               OUT outcome text, OUT phone text, OUT retry_after int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); num text; proved timestamptz; last timestamptz;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('contact', 'whatsapp') OR p_code_hash IS NULL OR length(p_code_hash) <> 32 THEN
    RAISE EXCEPTION 'a kind (contact or whatsapp) and a 32-byte code hash are required' USING ERRCODE = '22023';
  END IF;
  -- The profile first: every writer of this account's proof takes the locks in this order.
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
  -- ALL THREE METERS OR NONE. The block is a subtransaction: a refusal raises inside it and
  -- rolls back every token it took, so a refused ask spends nothing on any meter.
  BEGIN
    IF NOT rate_limit_take('contact_proof', me::text || ':' || p_kind, NULL, NULL, 5)
       OR NOT rate_limit_take('contact_proof_pair', me::text || ':' || num, NULL, NULL, 2)
       OR NOT rate_limit_take('contact_proof_to', num, NULL, NULL, 10) THEN
      RAISE EXCEPTION 'meter_refused';
    END IF;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'meter_refused' THEN RAISE; END IF;
    outcome := 'daily_limit'; RETURN;
  END;
  INSERT INTO contact_proofs (account_id, kind, phone, code_hash, expires_at)
  VALUES (me, p_kind, num, p_code_hash, now() + interval '5 minutes')
  ON CONFLICT (account_id, kind) DO UPDATE
    SET phone = EXCLUDED.phone, code_hash = EXCLUDED.code_hash, attempts = 0,
        issued_at = now(), expires_at = EXCLUDED.expires_at;
  outcome := 'sent'; phone := num;
END $$;

CREATE OR REPLACE FUNCTION contact_proof_verify(p_kind text, p_code_hash bytea,
                                                OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); cur contact_proofs%ROWTYPE; num text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('contact', 'whatsapp') OR p_code_hash IS NULL THEN
    RAISE EXCEPTION 'a kind (contact or whatsapp) and a code hash are required' USING ERRCODE = '22023';
  END IF;
  -- THE PROFILE FIRST, then the proof: issue's order (0223 §1). The number is read here,
  -- under the lock, so no PATCH can change it between this check and the proof.
  SELECT CASE p_kind WHEN 'contact' THEN p.contact_phone ELSE p.whatsapp_phone END INTO num
    FROM contractor_profiles p WHERE p.account_id = me FOR UPDATE;
  SELECT * INTO cur FROM contact_proofs c WHERE c.account_id = me AND c.kind = p_kind FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE contact_proofs SET attempts = attempts + 1 WHERE account_id = me AND kind = p_kind
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.code_hash <> p_code_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  DELETE FROM contact_proofs WHERE account_id = me AND kind = p_kind;
  IF num IS DISTINCT FROM cur.phone THEN outcome := 'no_pending_code'; attempts_remaining := NULL; RETURN; END IF;
  IF p_kind = 'contact' THEN
    UPDATE contractor_profiles SET contact_phone_proved_at = now() WHERE account_id = me;
  ELSE
    UPDATE contractor_profiles SET whatsapp_phone_proved_at = now() WHERE account_id = me;
  END IF;
  outcome := 'ok'; attempts_remaining := NULL;
END $$;

-- A replaced definer here has lost its grants before: restated, 0222's set exactly.
REVOKE ALL ON FUNCTION contact_proof_issue(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION contact_proof_verify(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION contact_proof_issue(text, bytea) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION contact_proof_verify(text, bytea) TO mokawlon_app;
