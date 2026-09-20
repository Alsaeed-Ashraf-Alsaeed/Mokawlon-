-- منصة مقاولون — what may be uploaded, where it lands, and who may say it arrived (U1, U2).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- A client never uploads THROUGH the API: it asks for a signed PUT, sends the bytes
-- straight to the object store, and then says it is done (plan §8). Two things follow, and
-- they are why this is a table and two doors rather than a handler:
--
--   * THE KEY IS THE SERVER'S. If the client chose it, it could write over somebody else's
--     object, or put a file where a public bucket serves it. Every key is minted here, from
--     a uuid, under the prefix its kind belongs in.
--   * WHAT IS SIGNED IS WHAT MAY BE SENT. The type and the size are fixed when the PUT is
--     signed, and `upload_complete` refuses anything else — the API reads the object back
--     from the store and reports what it actually found there, so a client that signs a
--     40 KB webp and sends an 8 MB one has nothing to show for it.
--
-- Sizes and types are the live app's (`image_variants.dart` writes webp; verification takes
-- a PDF too). A caller gets a hundred signatures a day: an upload is cheap for us and a
-- bucket filling with abandoned objects is not.
--
-- Nothing here uploads anything by itself. The object store is a seam in the API
-- (`object-store.ts`) and there is no store yet — the box is in `backend/infra` and not
-- built — so U1 answers 503 until one is configured. A row whose `completed_at` is NULL is
-- a signature nobody used; a sweep for those belongs with the store, not before it.

-- Up Migration

CREATE TYPE upload_kind AS ENUM ('public_image', 'verification_doc', 'stage_evidence', 'chat_image');

CREATE TABLE uploads (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id   uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  kind         upload_kind NOT NULL,
  -- The object's place in the store, minted here. UNIQUE, so a key is never reused.
  object_key   text NOT NULL UNIQUE CHECK (length(object_key) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (length(content_type) BETWEEN 3 AND 100),
  bytes        bigint NOT NULL CHECK (bytes > 0 AND bytes <= 8388608),
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Set by `upload_complete`, once the API has seen the object in the store.
  completed_at timestamptz,
  -- Only a public image has one; a document is served by a signed GET to a moderator.
  public_url   text CHECK (public_url IS NULL OR length(public_url) BETWEEN 1 AND 800),
  CHECK (public_url IS NULL OR completed_at IS NOT NULL),
  CHECK (kind = 'public_image' OR public_url IS NULL)
);
CREATE INDEX uploads_of ON uploads (account_id, created_at DESC, id);
-- The app reaches this table through the two doors only, as it does `otp_requests`.
REVOKE ALL ON uploads FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;

-- U1. Answers the id and the key to PUT to; the API signs the PUT for that key.
CREATE FUNCTION upload_sign(p_kind upload_kind, p_content_type text, p_bytes bigint,
                            OUT outcome text, OUT id uuid, OUT object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); fresh uuid; ext text;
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
  -- WHERE EACH KIND LIVES (plan §8). A public image is served to anybody by the store; the
  -- other three are private, and their prefix carries the account so a moderator's signed
  -- GET and the deletion sweep can find them by owner.
  object_key := CASE p_kind
    WHEN 'public_image'     THEN 'public/images/' || fresh::text || '.' || ext
    WHEN 'verification_doc' THEN 'verification/' || me::text || '/' || fresh::text || '.' || ext
    WHEN 'stage_evidence'   THEN 'stages/' || me::text || '/' || fresh::text || '.' || ext
    ELSE                         'chat/' || me::text || '/' || fresh::text || '.' || ext END;
  INSERT INTO uploads (id, account_id, kind, object_key, content_type, bytes)
  VALUES (fresh, me, p_kind, object_key, lower(p_content_type), p_bytes);
  id := fresh;
  outcome := 'signed';
END $$;

-- U2. The caller has PUT the bytes and the API has read the object back: this records what
-- the STORE reported, and refuses anything the signature did not promise.
CREATE FUNCTION upload_complete(p_id uuid, p_bytes bigint, p_content_type text, p_public_url text,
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
         public_url = CASE WHEN row.kind = 'public_image' THEN p_public_url END
   WHERE id = row.id
  RETURNING public_url INTO url;
  outcome := 'done';
END $$;

-- The key of the caller's own signature, so U2 can ask the store what is at it. Answers
-- nothing for anybody else's id: an upload id is not a way to learn another account's keys.
CREATE FUNCTION upload_key(p_id uuid) RETURNS TABLE (object_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.object_key FROM uploads u
   WHERE u.id = p_id AND u.account_id = app_account_id() AND app_account_id() IS NOT NULL
$$;

-- The application's alone: the worker uploads nothing and the reporting role reads no keys.
REVOKE ALL ON FUNCTION upload_sign(upload_kind, text, bigint) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION upload_complete(uuid, bigint, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_sign(upload_kind, text, bigint) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION upload_complete(uuid, bigint, text, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION upload_key(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_key(uuid) TO mokawlon_app;
