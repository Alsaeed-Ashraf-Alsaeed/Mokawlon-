-- منصة مقاولون — a public image is not public until somebody has looked at it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 19a, MEDIUM: a public image's key IS the address it is served at, and
-- the client holds a signed PUT for it before `upload_complete` has judged anything. So the
-- bytes are readable by the whole internet the moment they land, and U2 refusing them
-- afterwards removes nothing — the refusal only declines to REMEMBER an address that already
-- works. 0231's sweep shortened how long that lasts; it did not stop it starting.
--
-- So the address a public image is signed into is not the address it is served at:
--
--   incoming/<account>/<uuid>.<ext>   the client PUTs here. Private, and per account, so the
--                                     prefix says whose it is without reading a row.
--   public/images/<uuid>.<ext>        where it lands, and only after U2 has asked the store
--                                     what it actually received and been told the size and
--                                     type that were signed.
--
-- The move is the store's work, not this function's — the database never touches an object.
-- What the database does is hold BOTH keys, so nothing has to be re-derived by a caller:
-- `upload_key` hands out the pair, `upload_complete` promotes the row when the API says the
-- bytes have moved, and the sweep removes BOTH, because a crash between the move and the
-- completion leaves an object at the public address with a row that still names the private
-- one. That window is an hour and it is swept; before this migration it was for ever.
--
-- What this does NOT do: a picture nobody has looked at is still a picture nobody has looked
-- at. This stops an unchecked object being SERVED; it is not moderation, and the moderation
-- queues are their own batches.

-- Up Migration

-- The address it will be served at, once it has been checked. Only a public image has one.
ALTER TABLE uploads ADD COLUMN public_key text
  CHECK (public_key IS NULL OR length(public_key) BETWEEN 1 AND 200);
ALTER TABLE uploads ADD CONSTRAINT uploads_public_key_kind
  CHECK (kind = 'public_image' OR public_key IS NULL);
-- Never two rows aiming at one address: `object_key` has carried this since 0230 and the
-- promoted key becomes an `object_key`, so the pair must not collide either.
CREATE UNIQUE INDEX uploads_public_key ON uploads (public_key) WHERE public_key IS NOT NULL;

-- U1, again: same rules, one new one — a public image is signed into the private prefix.
CREATE OR REPLACE FUNCTION upload_sign(p_kind upload_kind, p_content_type text, p_bytes bigint,
                            OUT outcome text, OUT id uuid, OUT object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); fresh uuid; ext text; public_key text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_content_type IS NULL OR p_bytes IS NULL THEN
    RAISE EXCEPTION 'a kind, a content type and a size are required' USING ERRCODE = '22023';
  END IF;
  -- The type decides the extension, and an unknown type has none: the two are one rule.
  ext := CASE lower(p_content_type)
           WHEN 'image/webp' THEN 'webp' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png'
           WHEN 'application/pdf' THEN 'pdf' ELSE NULL END;
  IF ext IS NULL THEN outcome := 'unsupported_type'; RETURN; END IF;
  -- A PDF is a document, nothing else; every other kind is a picture.
  IF ext = 'pdf' AND p_kind <> 'verification_doc' THEN outcome := 'unsupported_type'; RETURN; END IF;
  IF p_bytes <= 0 OR p_bytes > 8388608 THEN outcome := 'too_large'; RETURN; END IF;
  IF NOT rate_limit_take('uploads', me::text, NULL, NULL, 100) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  fresh := uuidv7();
  -- WHERE EACH KIND LIVES (plan §8). EVERY key here is private: the three that stay private
  -- carry the account so a moderator's signed GET and the deletion sweep find them by owner,
  -- and a public image is written to `incoming/` under the same rule until it is checked.
  object_key := CASE p_kind
    WHEN 'public_image'     THEN 'incoming/'     || me::text || '/' || fresh::text || '.' || ext
    WHEN 'verification_doc' THEN 'verification/' || me::text || '/' || fresh::text || '.' || ext
    WHEN 'stage_evidence'   THEN 'stages/'       || me::text || '/' || fresh::text || '.' || ext
    ELSE                         'chat/'         || me::text || '/' || fresh::text || '.' || ext END;
  -- The public address carries NO account: it is served to anybody, and a URL that names the
  -- uploader publishes who uploaded it. The uuid says nothing.
  public_key := CASE WHEN p_kind = 'public_image'
                     THEN 'public/images/' || fresh::text || '.' || ext END;
  INSERT INTO uploads (id, account_id, kind, object_key, public_key, content_type, bytes)
  VALUES (fresh, me, p_kind, object_key, public_key, lower(p_content_type), p_bytes);
  id := fresh;
  outcome := 'signed';
END $$;

-- The caller's own signature: where the bytes are now, where they go, and WHAT WAS PROMISED.
-- Answers nothing for anybody else's id — an upload id is not a way to learn another
-- account's keys.
--
-- The size and the type are here because the API must know, BEFORE it moves anything, whether
-- what the store received is what was signed: a mismatch must move nothing, or the refusal
-- would leave the object at the public address anyway. `upload_complete` compares them again
-- and is the one that decides; this comparison decides only whether the bytes travel. If the
-- two ever disagreed, the object would move and the row would stay unfinished — which the
-- sweep then removes from both addresses within the hour.
DROP FUNCTION upload_key(uuid);
CREATE FUNCTION upload_key(p_id uuid)
RETURNS TABLE (object_key text, public_key text, bytes bigint, content_type text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.object_key, u.public_key, u.bytes, u.content_type FROM uploads u
   WHERE u.id = p_id AND u.account_id = app_account_id() AND app_account_id() IS NOT NULL
$$;

-- U2, again: and for a public image this is the PROMOTION. The API has read the object back,
-- the numbers are the signed ones, and the store has moved the bytes to the public address.
CREATE OR REPLACE FUNCTION upload_complete(p_id uuid, p_bytes bigint, p_content_type text, p_public_url text,
                                OUT outcome text, OUT url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row uploads%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_bytes IS NULL OR p_content_type IS NULL THEN
    RAISE EXCEPTION 'an id, the size seen and the type seen are required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO row FROM uploads u WHERE u.id = p_id AND u.account_id = me FOR UPDATE;
  -- Not the caller's, or never signed: the same answer, so this cannot be asked whether an
  -- id exists.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF row.completed_at IS NOT NULL THEN outcome := 'done'; url := row.public_url; RETURN; END IF;
  -- WHAT WAS SIGNED IS WHAT MAY BE SENT: the store's own numbers, not the client's word.
  IF lower(p_content_type) <> row.content_type OR p_bytes <> row.bytes THEN
    outcome := 'mismatch'; RETURN;
  END IF;
  -- A PUBLIC IMAGE COMPLETES WITH THE ADDRESS IT IS SERVED AT, and a caller that left the
  -- argument out is a caller that meant to pass one: without this, the row completed with
  -- no address and the image was stored and unreachable — one argument short and a write
  -- went through, which is the class the suite's NULL probe exists to catch (it did).
  IF row.kind = 'public_image' AND p_public_url IS NULL THEN
    RAISE EXCEPTION 'a public image completes with the address it is served at'
      USING ERRCODE = '22023';
  END IF;
  UPDATE uploads
     SET completed_at = now(),
         public_url = CASE WHEN row.kind = 'public_image' THEN p_public_url END,
         -- THE ROW FOLLOWS THE BYTES. From here the object lives at the public address, so
         -- that is what `object_key` means for this row — and what the sweep would delete if
         -- this row were ever swept, which it cannot be, because it is complete.
         object_key = coalesce(row.public_key, row.object_key),
         public_key = NULL
   WHERE id = row.id
  RETURNING public_url INTO url;
  outcome := 'done';
END $$;

-- The sweep, again: BOTH keys, because the API can die between the move and the completion.
DROP FUNCTION uploads_stale(int);
CREATE FUNCTION uploads_stale(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, public_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- DELIBERATELY SHADOWLESS, and here is what would give it a shadow (mokawlon-a0, 19a):
  -- every login that may execute this today (owner, worker) IS system, and the app and the
  -- read-only role hold no EXECUTE at all, so removing this line reds nothing. It is not the
  -- same condition as the grant: the grant names four roles by name, this names a MEMBERSHIP
  -- test that refuses a login nobody has invented yet — the fifth login some later migration
  -- adds, or a blanket `GRANT EXECUTE ON ALL FUNCTIONS`, which is how a definer leaks. One
  -- string comparison. Do not delete it as dead code.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key, u.public_key FROM uploads u
   WHERE u.completed_at IS NULL AND u.created_at < now() - interval '1 hour'
   ORDER BY u.created_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- EVERY door restated, the replaced ones as well as the dropped ones (batch 5e: a definer
-- can come back from a replace without its grants, and a test that the app may call it then
-- goes green for the wrong reason). Four doors, four owners: the app signs, completes and
-- reads its own key; the worker sweeps; neither does the other's job.
REVOKE ALL ON FUNCTION uploads_stale(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_stale(int) TO mokawlon_worker;
REVOKE ALL ON FUNCTION upload_key(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_key(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION upload_sign(upload_kind, text, bigint) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_sign(upload_kind, text, bigint) TO mokawlon_app;
REVOKE ALL ON FUNCTION upload_complete(uuid, bigint, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_complete(uuid, bigint, text, text) TO mokawlon_app;
