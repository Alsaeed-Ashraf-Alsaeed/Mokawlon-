-- Up Migration
-- 0483 — نفاذ in the app: the person types their national id, sees a two-digit number, and picks it in تطبيق نفاذ.
--
-- Elm's Rabet "Nafath App" API (backend/api/vendor/nafath/nafath-app.openapi.json): POST /api/v1/mfa/request answers
-- {transId, random}; POST /api/v1/mfa/request/status answers WAITING | REJECTED | EXPIRED | COMPLETED. No browser and
-- no callback: the API asks the status while the app's sheet is open. Owner, 18 Nov 2026: Nafath entirely in the app,
-- a sheet on every open while unverified, and the property form's last step asks for it.
--
-- The REDIRECT flow (0020, 0293: T1/T2) is untouched and still the site's. An MFA attempt is the same row, `kind`
-- 'mfa', so the binding stays where it is: `ok` here queues the same `nafath.assert` the callback queues, and the
-- worker's `nafath_bind` -> `nafath_assert` decides one identity, one account, exactly as before.
--
-- WHAT IS KEPT OF THE NATIONAL ID. The status call needs the digits again, so the attempt holds them SEALED
-- (`nid_enc`, NID_ENC_KEY, this account's AAD) for as long as it is open, and `nafath_mfa_close` erases the seal in
-- the same UPDATE that closes it, whatever the outcome; `nafath_mfa_expire_sweep` closes the ones nobody came back
-- to. The HMAC (`nid_hmac`) stays: it is what the per-identity meter and the binding key on.

ALTER TABLE nafath_transactions
  ADD COLUMN kind           text NOT NULL DEFAULT 'redirect',
  ADD COLUMN trans_id       text,
  ADD COLUMN random         text,
  ADD COLUMN nid_hmac       bytea,
  ADD COLUMN nid_enc        bytea,
  ADD COLUMN last_polled_at timestamptz,
  ADD CONSTRAINT nafath_kind CHECK (kind IS NOT NULL AND kind IN ('redirect', 'mfa')),
  -- An MFA attempt is born whole: Elm's transaction, the number shown, the identity's key.
  ADD CONSTRAINT nafath_mfa_shape CHECK (kind <> 'mfa' OR (
        trans_id IS NOT NULL AND length(trans_id) BETWEEN 1 AND 100
    AND random IS NOT NULL AND random ~ '^[0-9]{2}$'
    AND nid_hmac IS NOT NULL AND length(nid_hmac) = 32)),
  -- A redirect attempt carries none of it.
  ADD CONSTRAINT nafath_redirect_shape CHECK (kind <> 'redirect' OR (
        trans_id IS NULL AND random IS NULL AND nid_hmac IS NULL AND nid_enc IS NULL)),
  ADD CONSTRAINT nafath_enc_size CHECK (nid_enc IS NULL OR length(nid_enc) BETWEEN 1 AND 512),
  -- The seal lives only while the attempt is open.
  ADD CONSTRAINT nafath_enc_only_while_open CHECK (nid_enc IS NULL OR consumed_at IS NULL);

ALTER TABLE nafath_transactions DROP CONSTRAINT nafath_transactions_outcome_check;
ALTER TABLE nafath_transactions ADD CONSTRAINT nafath_transactions_outcome_check CHECK (outcome IS NULL OR outcome IN
  ('ok', 'unknown_state', 'state_used', 'state_expired', 'nonce_mismatch',
   'bad_code', 'no_identity', 'identity_taken', 'identity_mismatch', 'error',
   'rejected', 'expired'));

-- Query: the caller's open MFA attempt, newest first (core `currentNafathMfa`: WHERE account_id = $1 AND kind = 'mfa'
-- AND consumed_at IS NULL ORDER BY id DESC LIMIT 1). And the sweep's: open MFA attempts past their time
-- (`nafath_mfa_expire_sweep`: WHERE kind = 'mfa' AND consumed_at IS NULL AND expires_at < … ORDER BY expires_at, id).
CREATE INDEX nafath_mfa_open_by_account ON nafath_transactions (account_id, id DESC)
  WHERE kind = 'mfa' AND consumed_at IS NULL;
CREATE INDEX nafath_mfa_open_by_expiry ON nafath_transactions (expires_at, id)
  WHERE kind = 'mfa' AND consumed_at IS NULL;

-- The new columns are the attempt's identity: born with it, never rewritten by the app. The seal is erased by the
-- close door, not by an UPDATE the app could aim at another value.
SELECT app_lock_cols('nafath_transactions', ARRAY[
  'id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip',
  'kind', 'trans_id', 'random', 'nid_hmac', 'nid_enc'],
  ARRAY['id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip',
  'kind', 'trans_id', 'random', 'nid_hmac', 'nid_enc']::text[]);

-- Before Elm is asked anything: may THIS account start an attempt for THIS identity? One word, or NULL for yes.
-- Never says whose an identity is: `identity_mismatch` is about the caller's own binding only, and an identity held
-- by another account is NOT refused here (that would answer "is this number registered?" to anyone who types one).
-- The binding refuses it after the person themselves approved in Nafath.
CREATE FUNCTION nafath_mfa_precheck(p_hmac bytea)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE bound bytea;
BEGIN
  IF app_account_id() IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  IF p_hmac IS NULL OR length(p_hmac) <> 32 THEN
    RAISE EXCEPTION 'an attempt names the identity it asks for' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM accounts a WHERE a.id = app_account_id() AND a.nafath_verified_at IS NOT NULL) THEN
    RETURN 'already_verified';
  END IF;
  SELECT i.national_id_hmac INTO bound FROM account_identity i WHERE i.account_id = app_account_id();
  IF bound IS NOT NULL AND bound IS DISTINCT FROM p_hmac THEN RETURN 'identity_mismatch'; END IF;
  RETURN NULL;
END $$;

-- Close the caller's open MFA attempt with what Elm said. `ok` queues the binding (0293's event, the same payload);
-- `rejected` and `expired` tell the person (owner, 12 and 18 Nov: every action notifies, an expiry too); `error`
-- closes quietly. The seal is erased in the same UPDATE. A closed or unknown attempt answers a word, never raises.
CREATE FUNCTION nafath_mfa_close(p_id uuid, p_outcome text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t nafath_transactions%ROWTYPE;
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('ok', 'rejected', 'expired', 'error') THEN
    RAISE EXCEPTION 'an MFA attempt closes as ok, rejected, expired or error' USING ERRCODE = '22023', CONSTRAINT = 'nafath_outcome';
  END IF;
  IF app_account_id() IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM nafath_transactions
   WHERE id = p_id AND account_id = app_account_id() AND kind = 'mfa' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF t.consumed_at IS NOT NULL THEN RETURN 'closed'; END IF;
  IF p_outcome = 'ok' AND t.nid_enc IS NULL THEN
    RAISE EXCEPTION 'a verified attempt carries the sealed identity' USING ERRCODE = '22023', CONSTRAINT = 'nafath_identity_required';
  END IF;
  UPDATE nafath_transactions SET consumed_at = now(), outcome = p_outcome, nid_enc = NULL WHERE id = t.id;
  IF p_outcome = 'ok' THEN
    PERFORM outbox_emit('nafath.assert', 'nafath_transaction', t.id::text, 'nafath:' || t.id::text,
      jsonb_build_object('account', t.account_id, 'transaction', t.id,
                         'hmac', encode(t.nid_hmac, 'hex'), 'enc', encode(t.nid_enc, 'base64'), 'name', ''));
  ELSIF p_outcome = 'rejected' THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (t.account_id, 'system', 'لم يكتمل التوثيق عبر نفاذ',
            'رفضت طلب التوثيق في تطبيق نفاذ. يمكنك المحاولة مرة أخرى متى شئت.', true);
  ELSIF p_outcome = 'expired' THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (t.account_id, 'system', 'انتهت مهلة التوثيق عبر نفاذ',
            'لم يُعتمد طلب التوثيق في تطبيق نفاذ خلال المهلة. يمكنك المحاولة مرة أخرى متى شئت.', true);
  END IF;
  RETURN p_outcome;
END $$;

-- The worker's: attempts nobody came back to (the app was closed, the phone died). Closed as `expired` a minute
-- after their time, with the same notice and the seal erased, so no sealed identity outlives its attempt for long.
-- The deleted account's attempt closes too, but is not told (nobody reads it).
CREATE FUNCTION nafath_mfa_expire_sweep(p_limit integer DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    SELECT t.id FROM nafath_transactions t
     WHERE t.kind = 'mfa' AND t.consumed_at IS NULL AND t.expires_at < now() - interval '1 minute'
     ORDER BY t.expires_at, t.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE SKIP LOCKED
  ), closed AS (
    UPDATE nafath_transactions t SET consumed_at = now(), outcome = 'expired', nid_enc = NULL
      FROM due WHERE t.id = due.id
    RETURNING t.account_id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT c.account_id, 'system', 'انتهت مهلة التوثيق عبر نفاذ',
           'لم يُعتمد طلب التوثيق في تطبيق نفاذ خلال المهلة. يمكنك المحاولة مرة أخرى متى شئت.', true
      FROM closed c JOIN accounts a ON a.id = c.account_id AND a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO n FROM closed;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION nafath_mfa_precheck(bytea), nafath_mfa_close(uuid, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION nafath_mfa_precheck(bytea), nafath_mfa_close(uuid, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION nafath_mfa_expire_sweep(integer) FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION nafath_mfa_expire_sweep(integer) TO mokawlon_worker;
