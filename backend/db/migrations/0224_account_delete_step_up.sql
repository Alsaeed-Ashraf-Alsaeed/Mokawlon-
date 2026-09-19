-- منصة مقاولون — deleting an account needs a fresh code sent to the login number (owner decision BG).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- B6 (batch 16) let a signed-in session delete its account with nothing more: a stolen
-- token, an unlocked phone or a mis-tap ended the account, and the number is refused for
-- good after (11 September). The owner decided (19 September 2026, YOUR-STEPS BG): a code
-- goes by WhatsApp to the account's own login number, and only that code deletes.
--
--   * `account_delete_codes` — one pending code per account, owner-only, row security on
--     with no policy (0190's pattern).
--   * `account_delete_code_issue(code hash)` — 60 s between codes, 3 a day, to the
--     account's OWN number (answered for the API to send to; never another number).
--   * `account_delete_confirm(code hash)` — checks it (a wrong code counted and
--     committed, five lock it, five minutes to live) and, on the right one, runs 0210's
--     `account_delete` for the caller, in the same transaction.
--
-- AND THE APP LOSES `account_delete` ITSELF. Without that, the step-up would be a door
-- beside a wall: the app role could still call the old function directly. The confirm
-- function is a definer and calls it as the owner; 0210's own check still holds there,
-- because it reads the caller from `app_account_id()`, which a definer does not change.

-- Up Migration

CREATE TABLE account_delete_codes (
  account_id uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  code_hash  bytea    NOT NULL CHECK (length(code_hash) = 32),
  attempts   smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  issued_at  timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > issued_at)
);
REVOKE ALL ON account_delete_codes FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
ALTER TABLE account_delete_codes ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION account_delete_code_issue(p_code_hash bytea,
                                          OUT outcome text, OUT phone text, OUT retry_after int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); num text; last timestamptz;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_code_hash IS NULL OR length(p_code_hash) <> 32 THEN
    RAISE EXCEPTION 'a 32-byte code hash is required' USING ERRCODE = '22023';
  END IF;
  -- The account first: the lock order every account path uses (0210).
  SELECT a.phone INTO num FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR num IS NULL THEN outcome := 'no_number'; RETURN; END IF;
  SELECT c.issued_at INTO last FROM account_delete_codes c WHERE c.account_id = me;
  IF last IS NOT NULL AND last > now() - interval '60 seconds' THEN
    outcome := 'cooldown';
    retry_after := greatest(1, ceil(extract(epoch FROM last + interval '60 seconds' - now()))::int);
    RETURN;
  END IF;
  IF NOT rate_limit_take('account_delete_code', me::text, NULL, NULL, 3) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  INSERT INTO account_delete_codes (account_id, code_hash, expires_at)
  VALUES (me, p_code_hash, now() + interval '5 minutes')
  ON CONFLICT (account_id) DO UPDATE
    SET code_hash = EXCLUDED.code_hash, attempts = 0, issued_at = now(), expires_at = EXCLUDED.expires_at;
  outcome := 'sent'; phone := num;
END $$;

CREATE FUNCTION account_delete_confirm(p_code_hash bytea,
                                       OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); cur account_delete_codes%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_code_hash IS NULL THEN RAISE EXCEPTION 'a code hash is required' USING ERRCODE = '22023'; END IF;
  -- The account first, then the code: issue's order.
  PERFORM 1 FROM accounts a WHERE a.id = me FOR UPDATE;
  SELECT * INTO cur FROM account_delete_codes c WHERE c.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE account_delete_codes SET attempts = attempts + 1 WHERE account_id = me
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.code_hash <> p_code_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  DELETE FROM account_delete_codes WHERE account_id = me;
  PERFORM account_delete(me);
  outcome := 'deleted'; attempts_remaining := NULL;
END $$;

-- The app may ask for a code and confirm one; it may no longer delete without one.
REVOKE ALL ON FUNCTION account_delete(uuid) FROM mokawlon_app;
REVOKE ALL ON FUNCTION account_delete_code_issue(bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION account_delete_confirm(bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_delete_code_issue(bytea) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION account_delete_confirm(bytea) TO mokawlon_app;
