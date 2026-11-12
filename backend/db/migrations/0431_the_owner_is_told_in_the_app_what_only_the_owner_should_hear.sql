-- منصة مقاولون — 0431 (batch F): the owner is told, in the app, the three things only the owner should hear about. Until now
-- they were written to the outbox and reached nobody.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. Three definers write an event for the owner and nothing reads it (0228 calls them «three moderator alerts with no handler
-- yet», and `outbox_claim_kinds` leaves an event alone until its handler exists):
--   account.moderated              — account_suspend / account_unsuspend (0414), with `conflicts`: the arms of a live link between the
--                                    moderator and the person that the person could have made (accounts_conflict_arms, 0165);
--   complaint.decided_in_conflict  — complaint_decide (0352), when every live moderator was linked to a party and one decided anyway;
--   complaint.no_decider           — complaints_undecided_alert (0165), an open case no unlinked moderator may decide; the worker
--                                    never ran it (api/src/worker.ts: «needs somewhere to send an alert to … the Telegram alerting»).
-- The owner chose, first-hand on 12 Nov 2026, between «in the app now», «wait for Telegram» and «silent»: «Notify me in the app». And
-- the owner's account is their own «elsaid» account (first-hand, 12 Nov): `accounts.is_platform`, the owner's marker since 0020,
-- which the shared server sets from its .env (backend/staging after-migrate, the deployer's half; no number is in git).
--
-- WHAT IT DOES. `owner_alerts_sweep(p_limit)`, the worker's (app_is_system), takes the waiting events of the three kinds (FOR UPDATE
-- SKIP LOCKED, oldest first, a lease another claim holds is left alone, as `outbox_claim_kinds` leaves it), writes ONE notice per
-- event to every account marked `is_platform` and not deleted, EXCEPT the moderator who acted (the payload's `by`: nobody is told what
-- they did themselves), and marks the event done (status, done_at: the row stays, and complaints_undecided_alert's rolling 24 hours
-- still reads it). It answers how many events it took, so the worker's loop ends when it answers 0.
--   - account.moderated is told only when `conflicts` is not empty; a suspension or its end with no link is the moderators' daily
--     work and is done without a word. No screen calls account_suspend yet, so this one reaches the owner only once suspending is in
--     the app; it is built here because the event exists and its handler is one arm of the same loop.
--   - nobody marked: the event is done and nobody is told (an alert is news; nothing waits for a marker to appear).
-- The notice: type `moderation` (always shown: the owner, 11 Nov), the system's (`by_system`, no actor: no block or sender ceiling
-- applies, as for every moderation notice), and its push goes out the usual way (trg_notifications_emit).
--
-- THE WORDS ARE NEUTRAL, as 0414 required of «the worker's wording»: every arm of `conflicts` is one the person can create, so a
-- notice reading «your moderator may be retaliating» is itself what a person could manufacture. It says a decision coincided with a
-- link, and asks for a review. No reason, no name, no moderator: the reason is free text a moderator wrote about a person (0414), and
-- a name in a push sits on a lock screen. A complaint is named by its case number, which the queue shows, isolated for the
-- right-to-left text as the complaint's own notices isolate it (trg_complaint_step_tells: FSI … PDI).
--   suspension    «إيقاف حساب للمراجعة» / «أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.»
--   its end       «رفع إيقاف للمراجعة» / «رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.»
--   in conflict   «قرار في شكوى للمراجعة» / «بُتّ في الشكوى رقم <case> مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل.
--                 يُرجى مراجعة القرار.» (the register's own admission, 0276: «بُت في الشكوى مع وجود صلة، لعدم وجود وسيط آخر مؤهل.»)
--   no decider    «شكوى لا يبتّ فيها أحد» / «لا يوجد مشرف بلا صلة بطرفي الشكوى رقم <case> ليبتّ فيها. يُرجى متابعتها.»
-- WHAT A TAP OPENS: the two complaint notices open the complaints queue (`complaintQueue`, 0374), which the app opens for a listed
-- moderator behind the admin gate; `complaint` (one case) would not do: that page answers the two parties only. A suspension notice
-- opens nothing: there is no suspension screen yet (it gets its place with that screen).
--
-- THE WORKER RUNS complaints_undecided_alert NOW (api/src/worker.ts, after the other sweeps, then this sweep, so a case it raises is
-- told in the same round). It needs the worker's EXECUTE, which 0258 took with every definer the worker did not use then.
--
-- COST. The sweep's choice is `outbox_due`'s query narrowed to three kinds. `outbox_due` (run_after, id) holds every waiting event of
-- every kind, and the push queue's `notification.created` rows are most of them: on a server whose pushes back up, an ordered scan
-- for three rare kinds walks all of them every round. `outbox_owner_alerts` holds only the three kinds while they wait, so the scan
-- reads what it takes. MEASURED (EXPLAIN ANALYZE on my database, rolled back): see the commit message.
--
-- NOT HERE: the payload's `to` (complaints_undecided_alert, decision AH) is not read: the addressee is computed when the notice is
-- written, the same rule (marked, not deleted) a few seconds later. A Telegram channel is not built (the owner chose the app).

CREATE INDEX outbox_owner_alerts ON outbox (run_after, id)
  WHERE status IN ('pending', 'processing')
    AND event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider');
COMMENT ON INDEX outbox_owner_alerts IS
  'owner_alerts_sweep (0431): the three owner alerts while they wait, oldest first, without walking the push queue.';

CREATE FUNCTION owner_alerts_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE taken int := 0; r record; title_ text; body_ text; opens_ notification_place; case_ text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  FOR r IN
    SELECT o.id, o.event_type, o.payload
      FROM outbox o
     WHERE o.status IN ('pending', 'processing')
       AND o.event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider')
       AND o.run_after <= now()
       AND (o.locked_until IS NULL OR o.locked_until <= now())
     ORDER BY o.run_after, o.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    title_ := NULL; opens_ := NULL;
    -- Isolated (FSI … PDI), as the complaint's own notices set it (trg_complaint_step_tells): a Latin case number inside Arabic.
    case_ := chr(8294) || left(coalesce(r.payload->>'case', ''), 40) || chr(8297);
    IF r.event_type = 'account.moderated' THEN
      IF jsonb_typeof(r.payload->'conflicts') = 'array' AND jsonb_array_length(r.payload->'conflicts') > 0 THEN
        IF r.payload->>'action' = 'unsuspend' THEN
          title_ := 'رفع إيقاف للمراجعة';
          body_ := 'رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        ELSE
          title_ := 'إيقاف حساب للمراجعة';
          body_ := 'أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        END IF;
      END IF;
    ELSIF r.event_type = 'complaint.decided_in_conflict' THEN
      title_ := 'قرار في شكوى للمراجعة';
      body_ := 'بُتّ في الشكوى رقم ' || case_ || ' مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'complaintQueue';
    ELSIF r.event_type = 'complaint.no_decider' THEN
      title_ := 'شكوى لا يبتّ فيها أحد';
      body_ := 'لا يوجد مشرف بلا صلة بطرفي الشكوى رقم ' || case_ || ' ليبتّ فيها. يُرجى متابعتها.';
      opens_ := 'complaintQueue';
    END IF;
    IF title_ IS NOT NULL THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      SELECT a.id, 'moderation', title_, body_, opens_, true
        FROM accounts a
       WHERE a.is_platform AND a.deleted_at IS NULL
         AND a.id IS DISTINCT FROM (r.payload->>'by')::uuid;
    END IF;
    UPDATE outbox SET status = 'done', done_at = now(), locked_until = NULL WHERE id = r.id;
    taken := taken + 1;
  END LOOP;
  RETURN taken;
END $$;
COMMENT ON FUNCTION owner_alerts_sweep(int) IS
  'Batch F (0431): turns the three owner alerts in the outbox into moderation notices to the platform accounts (not the moderator who acted), and marks each done. The worker''s alone.';
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION owner_alerts_sweep(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION owner_alerts_sweep(int) TO mokawlon_worker;

-- The worker runs it now (0165 wrote it for the worker; 0258 took the EXECUTE while nothing ran it).
GRANT EXECUTE ON FUNCTION complaints_undecided_alert() TO mokawlon_worker;
