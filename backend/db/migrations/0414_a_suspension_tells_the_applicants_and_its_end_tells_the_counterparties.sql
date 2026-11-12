-- Up Migration
-- A suspension tells the applicants of the suspended customer's projects, and its end tells the counterparties (S2; the owner, 11 Nov 2026, «3 yes»
-- to: tell the applicants of a SUSPENDED customer's projects as for a deleted one, and the suspension's END. The question was about COUNTERPARTIES: the
-- suspended person is already told, by 0211; this is the server lane's reading of the answer, additive and reversible).
--
-- WHAT IS TOLD, AND TO WHOM. Nobody is ever told WHO or WHY: no name, no reason, no moderator. Type requestUpdate (the work-updates switch can mute it:
-- it is not a decision about the receiver), by the system, once per person, and a person who is deleted is not written to.
--   AT THE START (account_suspend, and only when it starts a suspension: an amendment of a running one tells nobody again, as in 0398): the contractors
--   with a PENDING quote on one of the suspended customer's OPEN, shown projects, one notice each however many projects they quoted on. Nothing is
--   closed (the projects come back when the suspension ends), so the words say «unavailable for now», not «closed»; it opens nothing, as the deletion's
--   notice to a contractor does (the places have no list of a contractor's own quotes).
--       one project   «الطلب غير متاح حاليًا»    / «الطلب الذي قدّمت عليه غير متاح حاليًا وقد يعود لاحقًا»
--       several       «الطلبات غير متاحة حاليًا»  / «الطلبات التي قدّمت عليها غير متاحة حاليًا وقد تعود لاحقًا»
--   AT THE END (account_unsuspend, which lifts a running suspension, and suspension_end_sweep, for every account it clears): (i) the other side of each
--   LIVE hire, as 0398 tells them at the start («عاد الطرف الآخر» / «يمكنك متابعة المشروع من جديد»; it opens the customer's list when the receiver is
--   the customer), and (ii) the applicants of the returning customer's open projects, one notice each («عاد الطلب» / «عادت الطلبات», «الطلب الذي قدّمت
--   عليه متاح من جديد» / «الطلبات التي قدّمت عليها متاحة من جديد»).
--
-- HOW. Two helpers that nobody can call (granted to no role; only the three definers below call them), and the three definers restated: each is its
-- previous body with counted changes (the test applies the same changes to the previous migration's text and compares it with this file's body and with
-- the installed function, 0301's method). The helper for the end takes an ARRAY of accounts, so the sweep tells everything it clears in one call.
--
-- WHAT IT DOES NOT DO. A suspended CONTRACTOR's pending quotes stay as they are, and so does the customer who holds them: whether such a quote can still
-- be hired is the owner's question, not this one (a DELETED contractor's is batch E). Nothing is closed or withdrawn by a suspension. A suspension that
-- lapses and is replaced by a new one before the sweep has written the lapse down is a new suspension and tells at its start again, with no «back» in
-- between: the same reading 0398 gave the hires.
--
-- SENTENCES THIS FALSIFIES. 0398's comment in account_suspend said the applicants are NOT told and the end tells the counterparties nothing; it is
-- replaced here, and 0398's test (its header and the case «the applicants of a suspended customer's open projects are NOT told») moves with it. The
-- docs and the apps' source say nothing of it: the notices carry their own words.

-- account_suspended_tells_applicants: the start of a suspension. Mirrors the block account_delete (0398) writes for a deletion, without the locking (nothing is
-- closed, so there is no «set told is the set closed» to keep), and with the words of «unavailable for now».
CREATE FUNCTION account_suspended_tells_applicants(p_account uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE told int;
BEGIN
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT q.contractor_id, 'requestUpdate'::notification_type,
         CASE WHEN q.projects = 1 THEN 'الطلب غير متاح حاليًا' ELSE 'الطلبات غير متاحة حاليًا' END,
         CASE WHEN q.projects = 1 THEN 'الطلب الذي قدّمت عليه غير متاح حاليًا وقد يعود لاحقًا'
              ELSE 'الطلبات التي قدّمت عليها غير متاحة حاليًا وقد تعود لاحقًا' END,
         true
    FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
            FROM applications o
            JOIN requests r ON r.id = o.request_id
            JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
           WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
             AND o.status = 'pending' AND o.contractor_id <> p_account
           GROUP BY o.contractor_id) q;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION account_suspended_tells_applicants(uuid) IS
  'S2 (0414): tells the contractors with a pending quote on the account''s open projects that they are unavailable for now, once each. '
  'Called by account_suspend only, when it starts a suspension; granted to no role.';

-- account_back_tells_counterparties: the end of a suspension, for every account in the array. (i) the other side of each live hire, as 0398 tells them at the
-- start; (ii) the applicants of the open projects. A person gets one notice of each kind however many accounts and projects it comes from.
CREATE FUNCTION account_back_tells_counterparties(p_accounts uuid[]) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE told int; more int;
BEGIN
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT h.counterparty, 'requestUpdate'::notification_type, 'عاد الطرف الآخر', 'يمكنك متابعة المشروع من جديد',
         CASE WHEN bool_or(h.is_customer) THEN 'myRequests'::notification_place END, true
    FROM (SELECT x.id AS subject,
                 CASE WHEN e.customer_id = x.id THEN e.contractor_id ELSE e.customer_id END AS counterparty,
                 e.contractor_id = x.id AS is_customer
            FROM unnest(p_accounts) AS x(id)
            JOIN engagements e ON e.customer_id = x.id OR e.contractor_id = x.id
           WHERE e.cancelled_at IS NULL AND e.completed_at IS NULL) h
    JOIN accounts a ON a.id = h.counterparty AND a.deleted_at IS NULL
   WHERE h.counterparty <> h.subject
   GROUP BY h.counterparty;
  GET DIAGNOSTICS told = ROW_COUNT;

  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT q.contractor_id, 'requestUpdate'::notification_type,
         CASE WHEN q.projects = 1 THEN 'عاد الطلب' ELSE 'عادت الطلبات' END,
         CASE WHEN q.projects = 1 THEN 'الطلب الذي قدّمت عليه متاح من جديد'
              ELSE 'الطلبات التي قدّمت عليها متاحة من جديد' END,
         true
    FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
            FROM applications o
            JOIN requests r ON r.id = o.request_id
            JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
           WHERE r.customer_id = ANY (p_accounts) AND r.status = 'open' AND r.deleted_at IS NULL
             AND o.status = 'pending' AND o.contractor_id <> r.customer_id
           GROUP BY o.contractor_id) q;
  GET DIAGNOSTICS more = ROW_COUNT;
  RETURN told + more;
END $$;
COMMENT ON FUNCTION account_back_tells_counterparties(uuid[]) IS
  'S2 (0414): tells the other side of each live hire and the applicants of the open projects that the accounts are back, once each. '
  'Called by account_unsuspend and suspension_end_sweep only; granted to no role.';

-- account_suspend
CREATE OR REPLACE FUNCTION public.account_suspend(p_account uuid, p_reason text, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
        was_suspended boolean;  -- 0398 (NOTIFY-ALL C)
BEGIN
  -- What `verification_decide` requires: not the moderator list, but a live
  -- elevation on THIS session. A taken-over number gets a session and no
  -- elevation, and cannot reach this.
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'a suspension is recorded with its reason' USING ERRCODE = '22023';
  END IF;
  IF p_until IS NOT NULL AND p_until <= now() THEN
    RAISE EXCEPTION 'a suspension that has already ended suspends nothing'
      USING ERRCODE = '22023';
  END IF;

  -- One lock order for every path that touches an account: `accounts` first.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a deleted account is not suspended' USING ERRCODE = '23514';
  END IF;

  -- 0398 (NOTIFY-ALL C): was the account suspended already? Asked of the row locked above, which is the account as it stood
  -- before this call changes it, with the one definition of «now» (account_is_suspended): a second suspension that only
  -- amends a running one tells nobody again, and one that follows a lapse the sweep has not yet written down is a new
  -- suspension and does.
  was_suspended := account_is_suspended(subject.suspended_at, subject.suspended_until);

  -- DECISION AC, AS THE BUILD STANDS UNTIL THE OWNER ANSWERS: no moderator is
  -- suspended. The second half of what was asked — nobody suspends the owner's
  -- account — falls out of this one predicate, because the owner is enrolled as
  -- a moderator (decision E, answered "both are mine"). Self-suspension falls
  -- out too: the caller is already a moderator to be here.
  --
  -- THAT SECOND HALF RIDES ON A PROXY, AND THE PROXY IS HELD BY A GRANT
  -- (`mokawlon-3a`). Owner-ness is the fact; live moderator membership is the
  -- stand-in. They come apart the moment somebody can revoke the owner's
  -- `moderators` row and then suspend them — two steps, each allowed. Today
  -- that sequence is unreachable: 0020 revokes INSERT, UPDATE and DELETE on
  -- `moderators` from the app role, so no API caller can revoke anybody. The
  -- test holds the app to NO privilege on that table at all, so a future grant
  -- — or a moderator-management definer, which would route around the grant —
  -- goes red here. That was written as "the moment to give the owner a durable
  -- marker of their own instead of this proxy, and not before" — and DECISION AH
  -- is that moment arriving from the other direction: the owner asked for the
  -- marker before the grant forced it.
  --
  -- SO THERE ARE TWO ARMS NOW, and the platform one is FIRST and independent.
  -- Not a replacement: AC is still unanswered, so the moderator refusal stands as
  -- built. But if AC is later answered "moderators may suspend each other", that
  -- arm goes and this one must survive alone — which is the whole difference
  -- between a durable marker and a second proxy. The test that proves it is the
  -- one where a platform account carries NO `moderators` row at all and is still
  -- refused; if it only refuses while the row exists, this arm is inert and the
  -- proxy never left (`mokawlon-e6`).
  IF subject.is_platform THEN
    RAISE EXCEPTION 'the platform''s own account is not suspended'
      USING ERRCODE = '42501';
  END IF;
  --
  -- `revoked_at IS NULL`, deliberately: a moderator taken off the list is not
  -- a moderator, and any wider reading leaves an ex-moderator permanently
  -- unsuspendable.
  IF EXISTS (SELECT 1 FROM moderators m
              WHERE m.account_id = p_account AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'a moderator is not suspended; take them off the list first'
      USING ERRCODE = '42501';
  END IF;

  -- Decision W. The wording routes rather than refuses: with three moderators,
  -- an unrelated one can always act, and the caller should read this as "not
  -- yours" rather than as "cannot be done" (`mokawlon-2f`).
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  -- A SECOND SUSPENSION AMENDS THE FIRST, AND THAT IS A CHOICE. Extending on
  -- new evidence is a real need, and refusing would force an unsuspend first —
  -- which makes the account live again for a moment and leaves the record
  -- reading "lifted, then suspended" for what was one decision to extend. The
  -- mirror below is current state; the record is `account_moderation`, and it
  -- keeps every actor, reason and end date, so a second moderator changing the
  -- first's wording is visible rather than silent. An amendment clears the same
  -- two refusals as the original, so it cannot be made by somebody who could not
  -- have suspended them at all.
  --
  -- Note what that permits: a SHORTER `until` on a second suspension is a lift
  -- in everything but name, and `p_until = NULL` turns a fixed term into an
  -- indefinite one. Both are allowed, because whoever does either had to clear
  -- the bar a lift clears.
  --
  -- WHICH MAKES ONE READING OF THE RECORD WRONG. Neither writes an 'unsuspend'
  -- row, so asking "was this account ever let back in?" by scanning for
  -- action = 'unsuspend' answers no when a suspension was shortened to nothing.
  -- The state is right and the record is complete; it is the reading that is the
  -- hazard. The effective state is the mirror, or the latest row. 'unsuspend'
  -- means somebody lifted it explicitly, NOT that a suspension ended.
  -- (`mokawlon-2f` asked for this to be decided rather than left as behaviour,
  -- and then found the consequence.)
  UPDATE accounts
     SET suspended_at = now(), suspended_until = p_until,
         suspended_by = me, suspension_reason = left(reason, 500)
   WHERE id = p_account;

  -- A suspension that leaves the sessions alive is a notice, not a suspension.
  UPDATE sessions SET revoked_at = now(), revoked_reason = 'suspended'
   WHERE account_id = p_account AND revoked_at IS NULL;

  INSERT INTO account_moderation (account_id, action, reason, until, by_id, conflicts)
  VALUES (p_account, 'suspend', left(reason, 500), p_until, me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  -- 0398 (NOTIFY-ALL C): the other side of each live hire is told, in the words a deletion uses (the receiver cannot tell the
  -- two apart, and no reason, name or moderator travels). 0414 (S2): and the applicants of this account's open projects are told
  -- that the projects are unavailable for now. Nothing is closed: the projects come back when the suspension ends, and the end
  -- tells these people, and the other side of each live hire, so.
  IF NOT was_suspended THEN
    PERFORM account_away_tells_hires(p_account);
    PERFORM account_suspended_tells_applicants(p_account);
  END IF;

  -- The reason is free text a moderator wrote about a person, so it does not
  -- travel in a payload that ends up in a push notification: the event carries
  -- the record's id and the worker reads the row.
  --
  -- THE WORKER'S WORDING IS NEUTRAL, and that is not politeness. Every arm of
  -- `conflicts` is one the target can create, so "your moderator may be
  -- retaliating" is itself the manufacturable payload: complain about a
  -- moderator, misbehave, and collect a message telling the owner their
  -- moderator is suspect. It reads "this suspension coincides with a live
  -- cross-relationship — review". The direction that would actually tell
  -- retaliation from manufacture is not recoverable until suspension has a queue
  -- screen carrying an opened-at instant (`mokawlon-e6`).
  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'suspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $function$;
REVOKE ALL ON FUNCTION account_suspend(uuid,text,timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_suspend(uuid,text,timestamp with time zone) TO mokawlon_app;

-- account_unsuspend
CREATE OR REPLACE FUNCTION public.account_unsuspend(p_account uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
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

  -- The same words as an automatic end (0211), never the moderator's reason, and
  -- only to an account that is not deleted: nobody is there to tell (0212).
  IF subject.deleted_at IS NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);
    -- 0414 (S2): and the other side of each live hire, and the applicants of their open projects, are told they are back.
    PERFORM account_back_tells_counterparties(ARRAY[p_account]);
  END IF;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $function$;
REVOKE ALL ON FUNCTION account_unsuspend(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid,text) TO mokawlon_app;

-- suspension_end_sweep
CREATE OR REPLACE FUNCTION public.suspension_end_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ended int; ids uuid[];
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
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE accounts a
       SET suspended_at = NULL, suspended_until = NULL,
           suspended_by = NULL, suspension_reason = NULL
      FROM due WHERE a.id = due.id
    RETURNING a.id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT id, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true
      FROM cleared
    RETURNING account_id
  )
  SELECT count(*), array_agg(account_id) INTO ended, ids FROM told;
  -- 0414 (S2): and the other side of each live hire, and the applicants of the open projects, of every account it cleared.
  IF ids IS NOT NULL THEN
    PERFORM account_back_tells_counterparties(ids);
  END IF;
  RETURN ended;
END $function$;
REVOKE ALL ON FUNCTION suspension_end_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(integer) TO mokawlon_worker;

-- THE HELPERS are granted to no role: only the three definers above call them (as account_away_tells_hires, 0398).
REVOKE ALL ON FUNCTION account_suspended_tells_applicants(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION account_back_tells_counterparties(uuid[]) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
