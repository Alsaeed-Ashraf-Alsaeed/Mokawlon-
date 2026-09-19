-- منصة مقاولون — a signed-in request is refused once its sign-in has ended.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The API verifies an access token's signature and its fifteen minutes, and sets the
-- account and session it names as the transaction's identity. The own-row policies read
-- that identity and nothing else, so a token outlived its sign-in: after A6, or after a
-- suspension, the same token wrote to its own rows for up to a quarter of an hour
-- (mokawlon-47, batch 12, measured). A6 exists for the stolen phone.
--
-- `core/src/actor.ts` runs this first in every signed-in transaction, so every route
-- passes it without having to remember it. It refuses unless the session named is the
-- caller's own, not revoked, not past its ninety days, and its account is neither deleted
-- nor suspended. One primary-key lookup per request.
--
-- A refusal, not a boolean: an answer the caller has to act on is an answer a missing
-- branch can default past. 42501 `session_invalid`, which the API answers 401
-- `session_revoked` in one place (`server.ts`'s error handler).

-- Up Migration

CREATE FUNCTION app_session_assert() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.id = app_session_id() AND s.account_id = app_account_id()
       AND s.revoked_at IS NULL AND s.expires_at > now()
       AND a.deleted_at IS NULL AND NOT account_is_suspended(a)) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended'
      USING ERRCODE = '42501';
  END IF;
END $$;
-- The application alone: the worker signs nobody in, and the reporting role acts for no one.
REVOKE ALL ON FUNCTION app_session_assert() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION app_session_assert() TO mokawlon_app;
