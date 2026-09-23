-- Up Migration

-- 0293 — batch 50 (T1, T2): the نفاذ handshake over the API, and the binding by the worker.
--
-- 0020 built the handshake's row (`nafath_transactions`, single-use state and nonce, the app
-- role inserting its own and updating consumed_at/outcome) and the assertion (`nafath_assert`,
-- one identity one account, answering to the WORKER). The API sits between them: T1 opens a
-- transaction as the signed-in caller; T2 is a redirect from the provider's browser, carrying
-- no sign-in, so the transaction is claimed BY ITS STATE through a door — the state is a
-- 32-byte random token, the credential — and consumed before anything slow (0020's rule: a
-- replayed callback finds the row consumed). The API then verifies the provider's answer and
-- SETTLES the transaction with what it learned, and the binding itself — the HMAC of the
-- national id against every other account's — is queued for the worker, which alone may
-- call `nafath_assert`; the worker writes the final outcome back and tells the person, and
-- tells the moderators when an identity was already somebody else's (the plan's
-- `nafath.identity_taken`). The API never holds the identity table's write.

-- T2, first half: claim the transaction by its state. One row, consumed atomically; every
-- miss is a WORD, never a raise, so a replay, a stale state and a made-up one all read alike
-- to the caller (a redirect with a reason) and cost the same.
CREATE FUNCTION nafath_transaction_claim(p_state text)
RETURNS TABLE(problem text, id uuid, account_id uuid, nonce text, provider text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t nafath_transactions%ROWTYPE;
BEGIN
  -- The state IS the credential: 32 random bytes, single use, held by the browser that
  -- started. A state nobody minted answers NO ROW (core says `unknown_state`), the same
  -- nothing a probe with no session gets; a used or expired one answers its word.
  SELECT * INTO t FROM nafath_transactions WHERE state = p_state FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF t.consumed_at IS NOT NULL THEN RETURN QUERY SELECT 'state_used'::text, t.id, NULL::uuid, NULL::text, NULL::text; RETURN; END IF;
  IF t.expires_at <= now() THEN
    UPDATE nafath_transactions SET consumed_at = now(), outcome = 'state_expired' WHERE nafath_transactions.id = t.id;
    RETURN QUERY SELECT 'state_expired'::text, t.id, NULL::uuid, NULL::text, NULL::text; RETURN;
  END IF;
  UPDATE nafath_transactions SET consumed_at = now() WHERE nafath_transactions.id = t.id;
  RETURN QUERY SELECT NULL::text, t.id, t.account_id, t.nonce, t.provider;
END $$;

-- T2, second half: what the API learned. `ok` carries the sealed identity and queues the
-- binding; anything else is a closed transaction with its reason.
-- Named by the same STATE the claim took (not the row's id, which is time-ordered and not a
-- secret): the settlement is the second half of one handshake and holds the same credential.
CREATE FUNCTION nafath_transaction_settle(p_state text, p_outcome text, p_hmac bytea DEFAULT NULL, p_enc bytea DEFAULT NULL, p_name text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t nafath_transactions%ROWTYPE;
BEGIN
  -- p_outcome NULL: refused by name, like an outcome the API has no word for.
  IF p_outcome IS NULL OR p_outcome NOT IN ('ok', 'bad_code', 'no_identity', 'error') THEN
    RAISE EXCEPTION 'a settlement carries one of the API''s four outcomes' USING ERRCODE = '22023', CONSTRAINT = 'nafath_outcome';
  END IF;
  SELECT * INTO t FROM nafath_transactions WHERE state = p_state AND consumed_at IS NOT NULL AND outcome IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'a settlement names a claimed, unsettled transaction' USING ERRCODE = '22023', CONSTRAINT = 'nafath_unclaimed';
  END IF;
  IF p_outcome = 'ok' AND (p_hmac IS NULL OR p_enc IS NULL) THEN
    RAISE EXCEPTION 'a verified handshake carries the sealed identity' USING ERRCODE = '22023', CONSTRAINT = 'nafath_identity_required';
  END IF;
  UPDATE nafath_transactions SET outcome = p_outcome WHERE id = t.id;
  IF p_outcome = 'ok' THEN
    PERFORM outbox_emit('nafath.assert', 'nafath_transaction', t.id::text, 'nafath:' || t.id::text,
      jsonb_build_object('account', t.account_id, 'transaction', t.id,
                         'hmac', encode(p_hmac, 'hex'), 'enc', encode(p_enc, 'base64'), 'name', left(coalesce(p_name, ''), 200)));
  END IF;
END $$;

-- The worker's: bind, write the final outcome, tell the person — and the moderators when the
-- identity was already bound to another account.
CREATE FUNCTION nafath_bind(p_transaction uuid, p_hmac bytea, p_enc bytea, p_name text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t nafath_transactions%ROWTYPE; verdict text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the binding answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM nafath_transactions WHERE id = p_transaction AND outcome = 'ok' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'nothing'; END IF;
  verdict := nafath_assert(t.account_id, p_hmac, p_enc, p_name);
  UPDATE nafath_transactions SET outcome = CASE verdict WHEN 'verified' THEN 'ok' ELSE verdict END WHERE id = t.id;
  IF verdict = 'verified' THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (t.account_id, 'system', 'تم توثيق هويتك عبر نفاذ', 'اكتمل توثيق هويتك عبر النفاذ الوطني الموحد، ويمكنك الآن نشر الإعلانات العقارية.', true);
  ELSE
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (t.account_id, 'system', 'تعذّر توثيق الهوية',
            CASE verdict WHEN 'identity_taken' THEN 'الهوية التي تم التحقق منها مرتبطة بحساب آخر. تواصل مع الدعم إن كان هذا حسابك.'
                         ELSE 'الهوية التي تم التحقق منها لا تطابق الهوية المسجلة لهذا الحساب.' END, true);
    -- The moderators hear of either refusal, each in its own words: an identity already
    -- another account's, or an account asserting an identity other than the one it holds.
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT m.account_id, 'system', 'هوية نفاذ مكررة',
           CASE verdict WHEN 'identity_taken' THEN 'حاول حساب توثيق هوية مرتبطة بحساب آخر.'
                        ELSE 'حاول حساب توثيق هوية تختلف عن هويته المسجلة.' END, true
      FROM moderators m WHERE m.revoked_at IS NULL;
  END IF;
  RETURN verdict;
END $$;

REVOKE ALL ON FUNCTION nafath_transaction_claim(text), nafath_transaction_settle(text, text, bytea, bytea, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION nafath_transaction_claim(text), nafath_transaction_settle(text, text, bytea, bytea, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION nafath_bind(uuid, bytea, bytea, text) FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION nafath_bind(uuid, bytea, bytea, text) TO mokawlon_worker;
