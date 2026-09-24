-- منصة مقاولون — an upload nothing holds is let go, however it came to be held by nothing.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch 59d follow-up (mokawlon-c8, finding 59d-1).
--
-- Uploads are cleaned by two sweeps, and each owns one predicate: `uploads_stale` the ones never
-- finished (`completed_at IS NULL`), `uploads_detached` the ones finished and then LET GO
-- (`detached_at IS NOT NULL`, set by a door when it replaces an attachment). A finished upload
-- that nothing holds and nothing let go matched neither, and was kept for ever. Two roads lead
-- there, both built:
--
--   * FINISHED AND NEVER ATTACHED — c8, with rows: a public image completed and never attached is
--     at its public address from U2 on, before any listing or moderation; the app uploads a photo
--     when it is picked, so a photo picked on a form that is then abandoned stayed served on
--     files.mokawlon.com, reviewed by nobody, for ever. And `chat_image` is signed by U1 while no
--     door attaches or reads one yet, so every chat picture was an orphan by construction.
--   * ATTACHED, THEN DROPPED BY A CASCADE — `plan_stage_photos` is ON DELETE CASCADE from
--     `plan_stages`, and a photograph may be attached to a milestone that has not started; the
--     customer's redraft deletes unstarted milestones, and dropping an unstarted schedule deletes
--     them all. The photo rows went with them and nobody set `detached_at`: every door that
--     REPLACES photos lets its old uploads go, but a cascade is not a door.
--
-- THE SHAPE, and why it is not a wider predicate. "Referenced by nothing" is eight anti-joins, and
-- a predicate built from them has every finished upload as a candidate: a sweep that runs every
-- five minutes would re-prove, each round, that every attached photo is still attached — work
-- that grows with every upload ever made. So the answer is STORED, as the counters are (AGENTS.md:
-- counters are maintained, never counted): `held_by` is how many rows reference the upload, kept
-- by one trigger on each referencing table. A partial index holds only the uploads nothing holds,
-- and `uploads_let_go` walks that index: its cost is the orphans, not the uploads.
--
-- LETTING GO IS NOT DELETING. `uploads_let_go` only sets `detached_at`, past a day's grace — a
-- form someone is still filling holds its photos a day at most, and a photo attached late is
-- refused by name (`unknown_photo`) rather than lost silently. After that the existing machinery
-- does the rest, unchanged: every attach door already refuses an upload that is let go, which
-- closes the race with a late attach, and `uploads_detached` removes the object an hour later,
-- BEHIND ITS OWN `NOT EXISTS` GUARD — so a counter that drifted can let a held upload go, never
-- delete one. That guard is still the one line between an attached photo and the store's delete,
-- and `0246_property_photos.test.mjs` still pins it against the catalogue.
--
-- THE RULE THIS MAKES LOAD-BEARING: every reference to an upload is a real foreign key, and every
-- such key carries the `uploads_hold` trigger. A reference kept in jsonb or text is invisible to
-- the counter AND to the guard, so its upload is let go after a day and deleted an hour later
-- while still in use. `0296_an_upload_nothing_holds.test.mjs` fails on a foreign key without the
-- trigger. When chat pictures are built, their message row references `uploads(id)` — as a key.

-- Up Migration

ALTER TABLE uploads ADD COLUMN held_by integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN uploads.held_by IS
  'How many rows reference this upload, kept by the uploads_hold trigger on every table with a '
  'foreign key to uploads (0296). Zero on a finished upload is what uploads_let_go looks for.';

-- What already references something: nothing on a real box (none exists yet), every dev database.
UPDATE uploads u SET held_by =
    (SELECT count(*) FROM accounts a WHERE a.photo_upload_id = u.id)
  + (SELECT count(*) FROM contractor_portfolio p WHERE p.upload_id = u.id)
  + (SELECT count(*) FROM listing_images i WHERE i.upload_id = u.id)
  + (SELECT count(*) FROM property_images i WHERE i.upload_id = u.id)
  + (SELECT count(*) FROM sponsored_ad_images i WHERE i.upload_id = u.id)
  + (SELECT count(*) FROM request_photos i WHERE i.upload_id = u.id)
  + (SELECT count(*) FROM plan_stage_photos i WHERE i.upload_id = u.id)
  + (SELECT count(*) FROM verification_documents d WHERE d.upload_id = u.id);

-- ONE function for every referencing table; the referencing column is the trigger's argument,
-- because `accounts` calls it `photo_upload_id`. It fires on an insert, a delete — a cascade's
-- included — and a change of the column, so ON DELETE SET NULL is counted too. The floor at zero
-- is not a CHECK: a CHECK that failed here would abort the user's own write over a count.
CREATE FUNCTION uploads_hold() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE was uuid; now_ uuid;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN was := (to_jsonb(OLD) ->> TG_ARGV[0])::uuid; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN now_ := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid; END IF;
  IF was IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  -- Held again after the sweep let it go: only the race with a late attach does that (every door
  -- refuses a let-go upload), and it ends ATTACHED — the letting go is taken back.
  IF now_ IS NOT NULL THEN
    UPDATE uploads SET held_by = held_by + 1,
                       detached_at = CASE WHEN held_by = 0 THEN NULL ELSE detached_at END
     WHERE id = now_;
  END IF;
  IF was IS NOT NULL THEN UPDATE uploads SET held_by = greatest(held_by - 1, 0) WHERE id = was; END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF photo_upload_id ON accounts
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('photo_upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON contractor_portfolio
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON listing_images
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON property_images
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON sponsored_ad_images
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON request_photos
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON plan_stage_photos
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');
CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON verification_documents
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');

-- uploads_let_go: finished, held by nothing, not let go — oldest completion first.
CREATE INDEX uploads_unheld ON uploads (completed_at, id)
  WHERE held_by = 0 AND completed_at IS NOT NULL AND detached_at IS NULL;

CREATE FUNCTION uploads_let_go(p_limit integer DEFAULT 200) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- A DAY'S GRACE from completion: the photos a form is still being filled around. Then only
  -- `detached_at` — the attach doors refuse the upload from here on, and `uploads_detached`
  -- removes the object an hour later behind the guard it already has.
  UPDATE uploads u SET detached_at = now()
   WHERE u.id IN (SELECT d.id FROM uploads d
                   WHERE d.held_by = 0 AND d.completed_at IS NOT NULL AND d.detached_at IS NULL
                     AND d.completed_at < now() - interval '1 day'
                   ORDER BY d.completed_at, d.id
                   LIMIT app_batch(p_limit, 200)
                     FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION uploads_let_go(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_let_go(integer) TO mokawlon_worker;
REVOKE ALL ON FUNCTION uploads_hold() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
