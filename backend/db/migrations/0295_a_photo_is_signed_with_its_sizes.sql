-- منصة مقاولون — a photo is signed with its sizes (U1 `variants`, plan §5).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch 59a (mokawlon-bd).
--
-- The app stores every photo at THREE sizes and derives the two smaller addresses from the full
-- one by string work (`mobile-app/lib/data/images/image_variants.dart`): a list pulls about 8 KB
-- where it would pull a full photo, which is the bandwidth a mid-range phone on a Saudi mobile
-- network pays for every card. U1 signed ONE object per upload and U2 checked and moved one, so
-- on the new store every photo would have downloaded at full size — nothing broken, the saving
-- gone. The plan's U1 had `variants`; the single-object door that was built dropped them.
--
-- So a public image may now be signed WITH its two smaller sizes:
--
--   * both or neither — the app writes all three or none, and an address that promised siblings
--     it does not have would send every reader to a 404 before the full size;
--   * the sizes' keys are the base key with the app's own suffixes, `_m` and `_s`, before the
--     extension — `ImageVariants.pathFor`'s rule, held on both sides by the same cases;
--   * the PUBLIC key of a photo with sizes carries the app's marker, `t2_`, as the Firebase-era
--     names did: the address itself says whether there are siblings to derive;
--   * one meter charge per photo, not per size — a hundred signatures stay a hundred photos;
--   * U2 checks every size against what was signed and moves the smaller ones FIRST and the full
--     one LAST (the route), so the full size at its public address means the others got there;
--     the database is still the one that decides (`upload_complete` compares every size);
--   * the sweeps say which rows have sizes, so the worker deletes every key a row owns.
--
-- Every function whose arguments or row changes is DROPPED and created again rather than
-- overloaded: an overload would leave the old door standing beside the new one, without the rule.
-- A drop takes the grants with it, so each is restated.

-- Up Migration

ALTER TABLE uploads ADD COLUMN medium_bytes bigint, ADD COLUMN small_bytes bigint;
ALTER TABLE uploads ADD CONSTRAINT uploads_rungs_paired CHECK ((medium_bytes IS NULL) = (small_bytes IS NULL));
-- `small_bytes IS NOT NULL` said, not left to the pairing CHECK above: a CHECK relating two
-- columns must say what happens when one is unset, or it lapses for exactly that row.
ALTER TABLE uploads ADD CONSTRAINT uploads_rungs_public CHECK (
  medium_bytes IS NULL
  OR (kind = 'public_image' AND small_bytes IS NOT NULL
      AND medium_bytes BETWEEN 1 AND 8388608 AND small_bytes BETWEEN 1 AND 8388608));
COMMENT ON COLUMN uploads.medium_bytes IS
  'A public image''s medium size (`_m`), as signed; NULL with small_bytes when the photo was signed alone (0295).';
COMMENT ON COLUMN uploads.small_bytes IS
  'A public image''s small size (`_s`), as signed; NULL with medium_bytes when the photo was signed alone (0295).';

DROP FUNCTION upload_sign(upload_kind, text, bigint);
CREATE FUNCTION upload_sign(p_kind upload_kind, p_content_type text, p_bytes bigint,
                            p_medium_bytes bigint DEFAULT NULL, p_small_bytes bigint DEFAULT NULL,
                            OUT outcome text, OUT id uuid, OUT object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); fresh uuid; ext text; public_key text; rungs boolean;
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
  -- A photo's smaller sizes: a public image only, and both or neither (0295).
  rungs := p_medium_bytes IS NOT NULL OR p_small_bytes IS NOT NULL;
  IF rungs AND (p_kind <> 'public_image' OR p_medium_bytes IS NULL OR p_small_bytes IS NULL) THEN
    outcome := 'unsupported_rungs'; RETURN;
  END IF;
  IF p_bytes <= 0 OR p_bytes > 8388608 THEN outcome := 'too_large'; RETURN; END IF;
  IF rungs AND (p_medium_bytes <= 0 OR p_medium_bytes > 8388608
                OR p_small_bytes <= 0 OR p_small_bytes > 8388608) THEN
    outcome := 'too_large'; RETURN;
  END IF;
  -- One charge per photo, however many sizes it carries.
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
  -- uploader publishes who uploaded it. The uuid says nothing. A photo with its sizes carries
  -- the app's marker, so the address says there are siblings to derive (0295).
  public_key := CASE WHEN p_kind = 'public_image'
                     THEN 'public/images/' || CASE WHEN rungs THEN 't2_' ELSE '' END
                          || fresh::text || '.' || ext END;
  INSERT INTO uploads (id, account_id, kind, object_key, public_key, content_type, bytes, medium_bytes, small_bytes)
  VALUES (fresh, me, p_kind, object_key, public_key, lower(p_content_type), p_bytes,
          CASE WHEN rungs THEN p_medium_bytes END, CASE WHEN rungs THEN p_small_bytes END);
  id := fresh;
  outcome := 'signed';
END $$;
GRANT EXECUTE ON FUNCTION upload_sign(upload_kind, text, bigint, bigint, bigint) TO mokawlon_app;

DROP FUNCTION upload_completing(uuid);
CREATE FUNCTION upload_completing(p_id uuid)
RETURNS TABLE (outcome text, object_key text, public_key text, bytes bigint, content_type text,
               medium_bytes bigint, small_bytes bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- Charged first, so a refusal is not a cheaper answer than a miss.
  IF NOT rate_limit_take('uploads_complete', me::text, NULL, NULL, 300) THEN
    RETURN QUERY SELECT 'daily_limit'::text, NULL::text, NULL::text, NULL::bigint, NULL::text,
                        NULL::bigint, NULL::bigint;
    RETURN;
  END IF;
  RETURN QUERY
  SELECT 'ok'::text, u.object_key, u.public_key, u.bytes, u.content_type, u.medium_bytes, u.small_bytes
    FROM uploads u WHERE u.id = p_id AND u.account_id = me;
  IF NOT FOUND THEN
    -- Not the caller's, or never signed: one answer for both, so this cannot be asked
    -- whether an id exists.
    RETURN QUERY SELECT 'unknown'::text, NULL::text, NULL::text, NULL::bigint, NULL::text,
                        NULL::bigint, NULL::bigint;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION upload_completing(uuid) TO mokawlon_app;

DROP FUNCTION upload_complete(uuid, bigint, text, text);
CREATE FUNCTION upload_complete(p_id uuid, p_bytes bigint, p_content_type text, p_public_url text,
                                p_medium_bytes bigint DEFAULT NULL, p_small_bytes bigint DEFAULT NULL,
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
  -- AND EVERY SIZE (0295): a photo signed with its smaller sizes completes only with the store's
  -- numbers for each of them. A size the caller left out is a size nobody checked.
  IF row.medium_bytes IS NOT NULL
     AND (p_medium_bytes IS DISTINCT FROM row.medium_bytes OR p_small_bytes IS DISTINCT FROM row.small_bytes) THEN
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
GRANT EXECUTE ON FUNCTION upload_complete(uuid, bigint, text, text, bigint, bigint) TO mokawlon_app;

DROP FUNCTION uploads_stale(integer);
CREATE FUNCTION uploads_stale(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, public_key text, rungs boolean)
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
  -- `rungs`: the row also owns its two smaller sizes' keys, beside each key it names (0295).
  RETURN QUERY
  SELECT u.id, u.object_key, u.public_key, u.medium_bytes IS NOT NULL FROM uploads u
   WHERE u.completed_at IS NULL AND u.created_at < now() - interval '1 hour'
   ORDER BY u.created_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;
GRANT EXECUTE ON FUNCTION uploads_stale(integer) TO mokawlon_worker;

DROP FUNCTION uploads_detached(integer);
CREATE FUNCTION uploads_detached(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, rungs boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- `rungs`: the row also owns its two smaller sizes' keys, beside the key it names (0295).
  RETURN QUERY
  SELECT u.id, u.object_key, u.medium_bytes IS NOT NULL FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM verification_documents d WHERE d.upload_id = u.id)   -- 0280
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
