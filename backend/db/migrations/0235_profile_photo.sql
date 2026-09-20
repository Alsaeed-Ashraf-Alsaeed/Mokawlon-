-- منصة مقاولون — your picture is one you uploaded, and the one it replaces stops being served.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- B2's `imageUrl` (plan §5). The route has refused the field since batch 14, with the comment
-- that it is "a field this route does not write" — this is what writes it, and it does not
-- take a URL. A URL from a client is a URL to anywhere: to another account's picture, to a
-- tracking pixel on somebody else's server that logs every person who opens the directory, to
-- a 40 MB image the phones then pay for. What a client may send is the id of an upload IT
-- made, and the address comes from the row the store's own numbers completed (0233).
--
-- So `accounts.image_url` joins the locked columns. The app role can no longer write it in a
-- grant at all, and `account_photo_set` is the only door — which is the point of locking it
-- rather than validating it: a column the app cannot name cannot be set by a handler bug.
--
-- AND THE PICTURE IT REPLACES. A profile photo that has been replaced is a COMPLETED upload
-- nobody references, and the sweep (0231) looks only at rows with no `completed_at` — the
-- exact shape `mokawlon-a0` named in 19b's lessons: a cleanup keyed on "abandoned" does not
-- cover "finished, and now nobody's". Left alone, every person who changes their picture
-- leaves the old one served at its public address for ever. So replacing one DETACHES it, and
-- the worker sweeps detached uploads the same way it sweeps abandoned ones.
--
-- An hour of grace there too, for a plainer reason than the upload sweep's: a page somebody
-- has open is still showing the old address, and the phones cache it. The hour is not
-- correctness, it is not yanking a picture out of a screen that is being looked at.

-- Up Migration

-- Detached: finished, and no longer referenced by anything. The sweep's second list.
ALTER TABLE uploads ADD COLUMN detached_at timestamptz;
-- Serves `uploads_detached()`: the worker's
--   SELECT … FROM uploads WHERE detached_at IS NOT NULL AND detached_at < now() - interval '1 hour'
--   ORDER BY detached_at, id LIMIT …
-- Partial for the same reason as 0232: the table grows for ever, this set is emptied.
CREATE INDEX uploads_detached ON uploads (detached_at, id) WHERE detached_at IS NOT NULL;

-- Which upload is behind the picture, so replacing it does not have to match URLs. SET NULL
-- rather than CASCADE: when the sweep finally removes a detached row, the account has long
-- since moved on and must not move with it.
ALTER TABLE accounts ADD COLUMN photo_upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- Postgres indexes the parent of a foreign key and never the child, so without this every
-- `DELETE FROM uploads` — which is what the sweep does, by the hundred — scans accounts to
-- find the referencing rows. NOT partial: the reader here is the cascade, not a route, and
-- the audit is right that a predicate no route carries is a predicate nobody can prove they
-- stay inside. `WHERE photo_upload_id IS NOT NULL` would also have shrunk towards nothing as
-- people set their pictures, which is the opposite of 0232's case for a partial index.
CREATE INDEX accounts_photo_upload ON accounts (photo_upload_id);

-- THE APP LOSES THE COLUMN. Restating the whole list, because `app_lock_cols` is a
-- subtraction helper and naming only the new column would GRANT the rest back (batch 4).
SELECT app_lock_cols('accounts', ARRAY[
  'id', 'phone', 'legacy_phone', 'phone_verified_at', 'previous_phone', 'phone_changed_at',
  'slug', 'signed_up_as',
  'verification_status', 'verified_at', 'verification_note', 'nafath_verified_at',
  'email_verified_at',
  'terms_accepted_at', 'terms_version', 'privacy_accepted_at', 'privacy_version',
  'legacy_serial', 'legacy_stars', 'legacy_date_text',
  'suspended_at', 'suspended_until', 'suspended_by', 'suspension_reason',
  'is_canary', 'is_platform', 'created_at', 'row_created_at', 'deleted_at', 'deletion_reason',
  -- 19c: written only by `account_photo_set` / `account_photo_clear`, from an upload the
  -- caller made and the store's numbers completed.
  'image_url', 'photo_upload_id']);
-- AND THE INSERT HALF, TAKEN AWAY AGAIN. `app_lock_cols` GRANTS the columns it did not lock,
-- at INSERT as well as UPDATE, so calling it a second time hands back the table-level
-- `REVOKE INSERT, DELETE` that 0020 did immediately after its own call — the app could then
-- make an account, which is exactly what 0020's paragraph exists to stop, and nothing about
-- the picture would have looked wrong. A subtraction helper re-grants; this is the line that
-- makes the restatement safe, and the `app_write_surface` declaration is what caught its
-- absence (0180: accounts is ins=false, and the database said true).
REVOKE INSERT, DELETE ON accounts FROM mokawlon_app;

CREATE FUNCTION account_photo_set(p_upload_id uuid, OUT outcome text, OUT url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); pic uploads%ROWTYPE; was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_upload_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- The account first, then the upload: one order everywhere, so two calls racing each other
  -- queue instead of deadlocking (0223 paid for that lesson).
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;

  SELECT * INTO pic FROM uploads u
   WHERE u.id = p_upload_id AND u.account_id = me AND u.detached_at IS NULL
   FOR UPDATE;
  -- Not the caller's, or never signed, or already spent: one answer, so this cannot be asked
  -- whether somebody else's id exists.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF pic.kind <> 'public_image' THEN outcome := 'unknown'; RETURN; END IF;
  -- Theirs, but the store has not confirmed it yet. A different answer from `unknown`,
  -- because it is about their own upload and it tells them to finish U2 first.
  IF pic.completed_at IS NULL OR pic.public_url IS NULL THEN outcome := 'not_ready'; RETURN; END IF;

  -- Setting the picture you already have changes nothing and detaches nothing.
  IF was IS NOT DISTINCT FROM pic.id THEN
    outcome := 'done'; url := pic.public_url; RETURN;
  END IF;
  IF was IS NOT NULL THEN
    UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL;
  END IF;
  UPDATE accounts SET image_url = pic.public_url, photo_upload_id = pic.id WHERE id = me;
  outcome := 'done'; url := pic.public_url;
END $$;

CREATE FUNCTION account_photo_clear() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF was IS NOT NULL THEN
    UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL;
  END IF;
  -- '' and not NULL: the column has been NOT NULL DEFAULT '' since 0020, and every reader
  -- already treats the empty string as "no picture".
  UPDATE accounts SET image_url = '', photo_upload_id = NULL WHERE id = me;
  RETURN 'done';
END $$;

-- The sweep's second list: finished, detached, and past the hour.
CREATE FUNCTION uploads_detached(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Deliberately shadowless, as in 0233: the grant already refuses everyone but the worker,
  -- and this refuses a login nobody has invented yet. Do not delete it as dead code.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  -- No `public_key`: a detached upload is a COMPLETED one, so its object_key is already the
  -- address the bytes are at (0233 moved it there). There is no second place to look.
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- `upload_forget`, again: it now removes a detached row as well as an abandoned one, and
-- still refuses a row that is somebody's live picture.
DROP FUNCTION upload_forget(uuid);
CREATE FUNCTION upload_forget(p_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE gone int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- Unfinished, or finished and let go. A completed upload something still points at is
  -- neither, and survives.
  DELETE FROM uploads
   WHERE id = p_id AND (completed_at IS NULL OR detached_at IS NOT NULL);
  GET DIAGNOSTICS gone = ROW_COUNT;
  RETURN gone;
END $$;

REVOKE ALL ON FUNCTION account_photo_set(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_photo_set(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION account_photo_clear() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_photo_clear() TO mokawlon_app;
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
REVOKE ALL ON FUNCTION upload_forget(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION upload_forget(uuid) TO mokawlon_worker;
