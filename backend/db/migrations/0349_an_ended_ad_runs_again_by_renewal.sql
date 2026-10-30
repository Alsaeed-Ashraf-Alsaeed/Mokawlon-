-- منصة مقاولون — an ended sponsored announcement runs again by RENEWAL, and approving an edit never restarts it
-- (R22-W13-2).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT. 0255 gave an approved announcement whose run had ended a fresh window when a moderator approved it
-- again, so an EDIT of an ended announcement was its way back. But the run's end is swept: `retire_expired_ads`
-- (0100) sets `is_active` false on the row, and nothing in `ad_review` sets it back. `sponsored_ads_live` needs it, so
-- the re-approved announcement stayed on no board while its publisher was told
-- «إعلانك … ظاهر الآن أعلى الصفحة الرئيسية». 0255's invariant test passed because it moved the clock and never ran
-- the sweep. Found by reading 0100, 0255 and the view (the site lane, 30 Oct: a reading, not a measurement), MEDIUM;
-- this file's first test measures it, with the real sweep run.
--
-- THE OWNER'S TWO ANSWERS (30 Oct 2026), which 0255 left open ("whether re-approving a spent advertisement should give a
-- fresh 30 days … or be refused so the publisher reposts"):
--   1. a renewed announcement's new thirty days start AT APPROVAL (Firebase's app sets them at the press);
--   2. approving an EDIT never restarts an ended run; only a renewal does.
--
-- SO THERE ARE TWO CHANGES, and they are one rule (and a third, below, that the first needed):
--
--   ad_renew   the publisher's door (POST /api/v1/ads/:id/renew). Only an APPROVED announcement whose run has
--              ENDED (`expires_at <= now()`; a paused one included) goes back to `pending` with NO RUN HELD
--              (`expires_at` NULL), switched on (a pause left over from the last run does not carry into the next
--              one, the app's rule), the note cleared. `posted_at` is kept: renewing does not jump the strip's queue
--              (the app's rule again). The content is untouched, so it is not an edit and needs no photo list. The
--              moderators are told by 0298's trigger, which fires on any return to pending.
--   ad_review  the window on approval is 0253's again: `coalesce(expires_at, now() + run)`. No run held (a first
--              approval, or a renewal) gets a fresh one; a run still going is kept (0253's rule, so a moderator
--              cannot extend what was sold); a run that has ENDED is kept ENDED (answer 2). 0255's CASE gave the
--              ended one a fresh run, and is replaced.
--
-- A NULL `expires_at` already meant «no window yet» on a pending row — every new announcement is born with one — and
-- it is what the renewal leaves. On an APPROVED row it means «never expires» (0100; only a migrated row has one), and
-- the door refuses such a row: there is no run to have ended.
--
-- THE PUBLISHER'S NOTICE IS CHOSEN FROM THE BOARD. 0255 stated the invariant — the publisher is told the announcement
-- is showing only when `sponsored_ads_live` returns it — and checked it on two paths. Now it is how the notice is
-- chosen: after the decision, the row is looked up in the view itself, and «ظاهر الآن» is sent only when it is there.
-- Otherwise the notice says why, from the whole set of the view's conditions that an approved, undeleted row can fail:
--   its run ended      → «اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد» (the app's button is «إعادة النشر»)
--   paused             → «اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر أعلى الصفحة الرئيسية» (the app's «متوقف مؤقتًا» and
--                        «تشغيل»)
--   its owner hidden   → «اعتُمد» (deleted or suspended; `owner_visible`, 0175/0205: nothing they can do from here)
-- The run's end is checked first, because the sweep has paused every ended row, and renewing switches it on anyway.
-- The title for all three is «تم اعتماد إعلانك المموّل»; «تم نشر إعلانك المموّل» stays for the one that is showing.
--
-- AND THE SWEEP RE-CHECKS THE ROW IT WRITES (the site lane's reviewer, 30 Oct: measured, LOW). `retire_expired_ads`
-- (0100) chose its rows in a sub-SELECT and switched off `WHERE a.id IN (…)`. Under READ COMMITTED a row that another
-- transaction changed after the sweep's statement began is read again and checked against that WHERE alone — and an
-- id does not change, so the sweep wrote its choice onto whatever the row had become. A renewal holding the row while
-- the sweep waited for it came out pending, no run held, and switched OFF: approved, it went on no board, and its
-- publisher was told «متوقف مؤقتًا». So `ad_renew`'s «switched on» was false for that one ordering. The UPDATE now
-- repeats the sub-SELECT's four conditions on the row itself (the row lock re-checks a condition only where it is
-- written: `suspension_end_sweep`'s `FOR UPDATE` re-checks its due condition, 0211), and a row that stopped being
-- approved, switched on and ended while the sweep waited is left as its writer left it: a renewal, an edit (back to
-- pending), a pause, a renewal approved before the sweep reached it.
--
-- A RENEWAL THAT IS REJECTED keeps no run. An edit of it, then an approval, gives the run the renewal asked for: the
-- request stands until it is approved (the site lane's small decision, 30 Oct). It is not metered, because it limits
-- itself: once renewed the announcement is pending, and it can be renewed again only after a run has been approved
-- and has ended.

-- Up Migration

CREATE FUNCTION ad_renew(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row_ sponsored_ads%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an ad id is required' USING ERRCODE = '22023';
  END IF;
  -- Locked, and the check made under the lock: two renewals, or a renewal and a decision, arriving together are taken
  -- one at a time, and the second reads the first's row (ad_review takes the same lock).
  SELECT * INTO row_ FROM sponsored_ads
   WHERE id = p_id AND publisher_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or withdrawn: one answer, as ad_withdraw's.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  -- APPROVED AND ENDED, and nothing else. Pending (renewed already, or an edit waiting), rejected, still running, or
  -- never expiring is one refusal: the button is drawn only for an ended run, so this means the row moved under the
  -- page. `IS NULL` named, because a NULL window compared with now() is NULL, not false.
  IF row_.status <> 'approved' OR row_.expires_at IS NULL OR row_.expires_at > now() THEN
    RETURN 'not_renewable';
  END IF;

  -- Every column written here is on `trg_sponsored_ads_publish`'s exempt list, so the trigger leaves them as set.
  UPDATE sponsored_ads
     SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL,
         is_active = true, expires_at = NULL
   WHERE id = p_id;
  RETURN 'renewed';
END $$;

COMMENT ON FUNCTION ad_renew(uuid) IS
  'The publisher renews an approved sponsored announcement whose run has ended: back to pending, no run held, switched '
  'on, posted_at kept (0349). Approval gives the new run (owner, 30 Oct 2026).';
REVOKE ALL ON FUNCTION ad_renew(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_renew(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION ad_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                          p_run_days int DEFAULT 30) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row_ sponsored_ads%ROWTYPE; note_ text; excerpt text; body_ text;
        title_ text; ends_ timestamptz; active_ boolean; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE, and the schema audit refuses a guard that
  -- compares one without saying what NULL means.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT: `make_interval(days => NULL)` is NULL and
  -- `now() + NULL` is NULL, and a NULL `expires_at` means «never expires». 0100 recorded this
  -- and the check is kept verbatim.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- The SAME predicate the queue uses: a moderator may only act on what the queue would show
  -- them. Without it a withdrawn announcement could be approved and its publisher told it was
  -- published.
  SELECT * INTO row_ FROM sponsored_ads WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- No such announcement, or one its publisher has withdrawn. The route answers 404 rather
  -- than reporting a decision nobody made.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  UPDATE sponsored_ads
     SET status = p_status, review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- 0253's COALESCE again (0349). No run held — a first approval, or a renewal (ad_renew) — gets a fresh one;
         -- a run still going is kept, so a moderator cannot extend what a publisher was sold; and a run that has
         -- ENDED is kept ended, because approving an edit never restarts it (owner, 30 Oct 2026). 0255 gave the ended
         -- one a fresh run, and the sweep had already switched it off.
         expires_at = CASE WHEN p_status = 'approved'
                           THEN coalesce(expires_at, now() + make_interval(days => p_run_days))
                           ELSE expires_at END
   WHERE id = p_id
   RETURNING expires_at, is_active INTO ends_, active_;

  -- A moderator deciding on their own announcement already knows.
  IF row_.publisher_id = me THEN RETURN 'decided'; END IF;
  -- And `pending` is not a decision — it is the state an edit returns an announcement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0255's invariant, by construction): the row is looked up in the
    -- view the strip reads, after the decision, so the notice and the board cannot disagree about what "showing"
    -- means. Otherwise the reason, from the view's conditions an approved, undeleted row can fail — the run's end
    -- first, since the sweep has paused every ended row.
    SELECT EXISTS (SELECT 1 FROM sponsored_ads_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك المموّل';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن أعلى الصفحة الرئيسية';
    ELSE
      title_ := 'تم اعتماد إعلانك المموّل';
      IF ends_ IS NOT NULL AND ends_ <= now() THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد';
      ELSIF active_ IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر أعلى الصفحة الرئيسية';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.publisher_id, 'sponsoredAdUpdate', title_, body_, 'sponsoredAd', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated: a function can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- 0100's sweep, its choice re-checked on the row it writes (the header). Restated whole, because a function is
-- replaced whole; the caller check and the limit are 0100's, unchanged.
CREATE OR REPLACE FUNCTION retire_expired_ads(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, publisher_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- The sweep answers to the worker (0100): `app_is_system()` is `session_user IN (owner, worker)`.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  UPDATE sponsored_ads a SET is_active = false
   WHERE a.id IN (SELECT q.id FROM sponsored_ads q
                   WHERE q.status = 'approved' AND q.is_active
                     AND q.expires_at IS NOT NULL AND q.expires_at <= now()
                   ORDER BY q.expires_at, q.id LIMIT app_batch(p_limit, 200))
     -- THE CHOICE AGAIN, ON THE ROW (0349). A row changed under the sweep is read again and checked against this
     -- WHERE, and `a.id IN (…)` is still true of it: only these four can say it is no longer one to switch off.
     AND a.status = 'approved' AND a.is_active
     AND a.expires_at IS NOT NULL AND a.expires_at <= now()
  RETURNING a.id, a.publisher_id, a.title;
END $$;

-- Restated: a replace takes EXECUTE on a definer from the worker (bootstrap.sql's event trigger), and a sweep the
-- worker cannot execute never runs.
REVOKE ALL ON FUNCTION retire_expired_ads(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION retire_expired_ads(integer) TO mokawlon_worker;
