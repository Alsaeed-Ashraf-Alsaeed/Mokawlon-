-- منصة مقاولون — asking "has it arrived?" is an action, and it costs the store two calls.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 19b, low 2, MEASURED: fifty completions of an upload whose bytes never
-- arrived answered 409 fifty times, made ONE HUNDRED store HEADs, and moved the account's
-- `uploads` meter not at all — that meter counts signatures. So one signed-in account could
-- drive unbounded round trips at the store box, which is a 2-core machine that also serves
-- every picture on the site, with a hundred lines of shell.
--
-- U2 is not a read. It asks the store twice on the miss path (0233: where it was signed, then
-- where it would have landed), so it is metered like every other door that spends something
-- somebody else pays for.
--
--   three hundred a day, against a hundred signatures a day (0230). A client that completes
--   each signature and retries twice is inside it; nothing a person does reaches it.
--
-- The meter is taken BEFORE the row is looked up, and an id that belongs to nobody costs the
-- same as one that does not exist — otherwise the cheap answer tells the caller which ids are
-- real, which is the shape `upload_complete` already avoids by answering `unknown` to both.
--
-- This replaces `upload_key`, rather than sitting beside it: a door that charges and a door
-- that does not, answering the same question, is a door that charges and a way round it.

-- Up Migration

DROP FUNCTION upload_key(uuid);

CREATE FUNCTION upload_completing(p_id uuid)
RETURNS TABLE (outcome text, object_key text, public_key text, bytes bigint, content_type text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- Charged first, so a refusal is not a cheaper answer than a miss.
  IF NOT rate_limit_take('uploads_complete', me::text, NULL, NULL, 300) THEN
    RETURN QUERY SELECT 'daily_limit'::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
    RETURN;
  END IF;
  RETURN QUERY
  SELECT 'ok'::text, u.object_key, u.public_key, u.bytes, u.content_type
    FROM uploads u WHERE u.id = p_id AND u.account_id = me;
  IF NOT FOUND THEN
    -- Not the caller's, or never signed: one answer for both, so this cannot be asked
    -- whether an id exists.
    RETURN QUERY SELECT 'unknown'::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
  END IF;
END $$;

-- The app's alone: the worker completes nothing and the read-only role sees no keys.
REVOKE ALL ON FUNCTION upload_completing(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_completing(uuid) TO mokawlon_app;
