-- منصة مقاولون — a suspension with an end date ends on its own, and the person is told.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 17 September 2026: a suspension should end automatically, with a
-- notification that it has ended; the moderator sets how long it lasts, and one
-- choice is forever.
--
-- FOREVER needed nothing: `account_suspend`'s `p_until` is optional, and a
-- suspension with no end date never lapses (`account_is_suspended`). The admin
-- screen offers the durations and «دائم», which sends none.
--
-- The CLOCK already ended a suspension for everything that reads
-- `account_is_suspended` — signing in, for one. What nothing did was write the end
-- down: the account kept its suspension columns, the adverts stayed hidden until
-- 0205's sweep, and nobody told the person.
--
-- ## What it does
--
-- `suspension_end_sweep(p_limit)`, run by the worker every few minutes, takes the
-- accounts whose suspension has an end date now past and ends each one exactly as a
-- moderator's lift does — the four suspension columns cleared — and gives the
-- person a notification in the same statement:
--   «انتهى إيقاف حسابك» — «يمكنك استخدام حسابك من جديد.»
-- Clearing the columns fires `trg_owner_visibility`, which puts the adverts back;
-- the notification's own trigger queues the push.
--
-- `account_unsuspend` now sends the same notification, so the person hears that it
-- ended whichever way it ended.
--
-- ## The rules it keeps
--
--   - NO MODERATION RECORD IS WRITTEN for an automatic end. `account_moderation`
--     holds decisions and who made them, and 0165 says 'unsuspend' means somebody
--     lifted it; a suspension ending on its date is already recorded, by the
--     'suspend' row's `until`.
--   - A DELETED ACCOUNT IS LEFT ALONE: nothing to restore and nobody to tell.
--   - A MODERATOR ACTING AT THE SAME MOMENT WINS. Candidates are locked FOR UPDATE
--     SKIP LOCKED: an account a moderator holds is skipped this run, and one a
--     moderator has just re-suspended is re-read under the lock (READ COMMITTED
--     re-evaluates a locked row's WHERE) and drops out because its end date is
--     in the future again.
--   - Bounded, oldest end date first, at most `p_limit` (clamped to 200 by
--     `app_batch`) a run; worker only, by grant and by `app_is_system()`, as the
--     other sweeps. The candidates are the suspended accounts (partial index
--     `accounts_suspended`), and an ended one stops being one.
--
-- ## Not live until the worker runs it
--
-- Like `owner_visibility_sweep`: nothing calls it until the worker exists. That
-- sweep stays; for accounts this one ends it has nothing left to do.

CREATE FUNCTION suspension_end_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ended int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;

  WITH due AS (
    SELECT a.id FROM accounts a
     WHERE a.suspended_at IS NOT NULL
       AND a.suspended_until IS NOT NULL
       AND a.suspended_until <= now()
       AND a.deleted_at IS NULL
     ORDER BY a.suspended_until, a.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE accounts a
       SET suspended_at = NULL, suspended_until = NULL,
           suspended_by = NULL, suspension_reason = NULL
      FROM due WHERE a.id = due.id
    RETURNING a.id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT id, 'system', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true
      FROM cleared
    RETURNING 1
  )
  SELECT count(*) INTO ended FROM told;
  RETURN ended;
END $$;

COMMENT ON FUNCTION suspension_end_sweep(int) IS
  'Ends suspensions whose end date has passed, as a lift does, and notifies the person. Worker only; bounded.';

REVOKE ALL ON FUNCTION suspension_end_sweep(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(int) TO mokawlon_worker;

-- The lift, as 0165 wrote it, with the notification added before the event.
CREATE OR REPLACE FUNCTION account_unsuspend(p_account uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'lifting a suspension is recorded with its reason'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.suspended_at IS NULL THEN
    RAISE EXCEPTION 'this account is not suspended' USING ERRCODE = '23514';
  END IF;
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  UPDATE accounts
     SET suspended_at = NULL, suspended_until = NULL,
         suspended_by = NULL, suspension_reason = NULL
   WHERE id = p_account;

  INSERT INTO account_moderation (account_id, action, reason, by_id, conflicts)
  VALUES (p_account, 'unsuspend', left(reason, 500), me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  -- The same words as an automatic end (0211), and never the moderator's reason:
  -- that is free text written about the person, kept in the record.
  INSERT INTO notifications (account_id, type, title, body, by_system)
  VALUES (p_account, 'system', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $$;

-- Restated because it is removed: bootstrap's event trigger revokes the app's
-- EXECUTE from a SECURITY DEFINER that CREATE OR REPLACE touches (see 0210).
REVOKE ALL ON FUNCTION account_unsuspend(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid, text) TO mokawlon_app;
