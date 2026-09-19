-- منصة مقاولون — a second "delete" for an account already deleted answers deleted, not "no code".
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 17: two DELETEs with the right code at once (a double tap). The
-- first deletes; the second had already passed `app_session_assert` before the first
-- committed, waited on the account lock, and then found no code — answering
-- `no_pending_code` for an account that IS deleted, so an app could show "failed" for a
-- deletion that happened. After taking the account lock, an account already deleted now
-- answers `deleted`, as 0210's own `account_delete` is idempotent. Nothing is counted and
-- nothing is written on that path: there is nothing left to do.

-- Up Migration

CREATE OR REPLACE FUNCTION account_delete_confirm(p_code_hash bytea,
                                                  OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); cur account_delete_codes%ROWTYPE; gone boolean;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_code_hash IS NULL THEN RAISE EXCEPTION 'a code hash is required' USING ERRCODE = '22023'; END IF;
  -- The account first, then the code: issue's order.
  SELECT a.deleted_at IS NOT NULL INTO gone FROM accounts a WHERE a.id = me FOR UPDATE;
  -- Already deleted — by a request that got the lock first: the answer it gave, again.
  IF gone THEN outcome := 'deleted'; RETURN; END IF;
  SELECT * INTO cur FROM account_delete_codes c WHERE c.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE account_delete_codes SET attempts = attempts + 1 WHERE account_id = me
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.code_hash <> p_code_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  -- The spent code goes: nothing could reach it afterwards, but a table should not keep
  -- a row that means nothing (a0 judged the survivor equivalent; kept on purpose).
  DELETE FROM account_delete_codes WHERE account_id = me;
  PERFORM account_delete(me);
  outcome := 'deleted'; attempts_remaining := NULL;
END $$;
REVOKE ALL ON FUNCTION account_delete_confirm(bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_delete_confirm(bytea) TO mokawlon_app;
