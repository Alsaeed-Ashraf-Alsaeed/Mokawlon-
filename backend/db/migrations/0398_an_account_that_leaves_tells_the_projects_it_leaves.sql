-- منصة مقاولون — NOTIFY-ALL, batch C: an account that leaves the platform tells the projects it leaves.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov, first-hand: "every single action should send a notification". Two acts take an account off the platform,
-- and each left people mid-way through something with it, told nothing:
--   - DELETING an account (the person's own act, behind the WhatsApp code of 0224) closes its OPEN projects (0210), and every
--     contractor whose quote was waiting on one learned it only by finding the project gone;
--   - DELETING it, or SUSPENDING it (a moderator's act, 0165), when it is one side of a LIVE HIRE (an engagement neither
--     completed nor cancelled) leaves the other side with a project that will not move. Neither act ends the hire (below), so
--     a notice is the only thing that says why nothing is happening.
--
-- ## Who is told, and nobody else
--
--   1. `account_delete`: every contractor with a PENDING quote on one of the leaver's OPEN projects, ONE notice each however many
--      projects: «تم إغلاق الطلب» / «أُغلق الطلب الذي قدّمت عليه» for one, «تم إغلاق الطلبات» / «أُغلقت الطلبات التي قدّمت
--      عليها» for two or more. The title is the one a customer's own closing gives (`request_set_open`, 0301); the body has
--      no name, because the one who closed it is gone.
--   2. `account_delete` AND `account_suspend`: the other party of every LIVE HIRE, one notice each however many hires:
--      «تعذّرت متابعة المشروع» / «لم يعد الطرف الآخر متاحًا على المنصة». ONE function writes it, `account_away_tells_hires`, so
--      the two acts say the same words, and open the same place for the same receiver, to the byte: the receiver cannot tell a
--      deletion from a moderator's decision, and neither the reason (free text a moderator wrote about a person, 0165's own
--      note), nor the moderator, nor the length of a suspension, nor the account's name travels.
--
--   Every one is the system's (`by_system` true, no actor): nobody did it TO the receiver, and a block between two accounts has
--   no say. WHAT A TAP OPENS follows the RECEIVER, not the act. A CUSTOMER's notice (a contractor of theirs has left) opens
--   «myRequests» (0377), their own list, where the hired project and its cancel are. A CONTRACTOR's (an applicant; the
--   contractor of a hire whose customer has left) opens NOTHING: «myRequests» is the customer's «طلباتي» and would open empty
--   for a contractor, there is no place for a contractor's own quotes, and a notice that named the project would open a page
--   that is not there once its customer is gone (`requests.owner_visible`, 0309). A notice with neither a target nor a place
--   is marked read by a tap and opens nothing (the app's `NotificationTarget.opens` is false for it): the answer every system
--   notice with nowhere to go already has. A place for a contractor's own quotes («عروضي») would be a new
--   `notification_place` value and a change in both apps, and is not built here. A receiver who is a customer in one live
--   hire with the leaver and a contractor in another gets ONE notice, with the customer's place.
--
--   Not told:
--     - the account that leaves; a receiver whose own account is deleted (nobody to read it);
--     - a quote that is not pending (rejected, withdrawn, or the hired one); a project that is not open, or that its customer
--       withdrew; another customer's project; a hire already completed or cancelled;
--     - a RETRY of a deletion: the early return of 0210 stands before the block, so an answered `{done: true}` tells nobody twice;
--     - anything a LOADER does: in ETL mode the deletion's block does not run (the loader writes history, not news: 0393, 0301),
--       and the open projects are closed all the same. `account_suspend` is a moderator's and the loader cannot reach it;
--     - a second suspension that AMENDS a running one (extends, shortens, or turns a term into an indefinite one): the first
--       told them. One that follows a lapse the sweep has not yet written down is a new suspension and tells again.
--
-- ## Two decisions, said here and not left to be found
--
--   - The applicants of a SUSPENDED customer's open projects are NOT told. Nothing is closed: the projects leave the board
--     while the suspension runs and come back when it ends (0309, 0312), and "the request was closed" would be false.
--   - NOBODY is told when a suspension ENDS: 0211 tells the account itself, and a counterparty told "unavailable" and then
--     nothing is a decision, not an oversight. The other side sees the account again where they met it.
--
-- ## What this does not do
--
--   - It does not END a live hire. A deleted customer's hired project stays `inProgress`, and a hire is rated once it has
--     ENDED (0389), so the contractor cannot rate it while nothing ends it; whether a leaving customer's hires should be
--     cancelled, as `request_cancel` (0390) does on the customer's own word, is the owner's to answer and is not built here.
--   - It does not touch the leaver's OWN quotes on other customers' projects, nor an open deal proposal (the deal's state
--     machine is its own).
--
-- ## The two definers are restated, and their grants are not the same
--
-- `account_delete` (0210) and `account_suspend` (0165) are replaced, each as its previous body plus the inserted blocks and
-- nothing else (the test strips the blocks and compares the rest to the previous migration's text, 0301's method; each
-- inserted block opens with a comment that names 0398). Bootstrap's event trigger `mokawlon_functions_not_public` revokes every role's EXECUTE
-- from a definer a CREATE OR REPLACE touches, so the grants are restated, and THEY DIFFER:
--   - `account_suspend` is the app's by name, as 0165 gave it (the moderator check is inside).
--   - `account_delete` is NOT the app's. 0210 granted it; 0224 TOOK IT BACK, so that the only way the app deletes an account is
--     `account_delete_confirm`, which asks for the WhatsApp code and calls this as the owner. Restating 0210's last two
--     lines here would give the app the direct door back and make the code optional: the step-up beside a wall again.
--     Nothing is granted; the REVOKE names every role, and the test holds the app to NO privilege on it.
--   - `account_away_tells_hires` is nobody's: only the two definers above call it, as `accounts_conflict_arms` is called from
--     inside and granted to no role (0165). A caller who could ask it could make the system write notices at will.
--
-- The lock order stays "the account first" (0210): the subject is locked, then its open projects in id order.

-- Up Migration

-- The one place that says it, so a deletion and a suspension use the same words to the byte. Called by `account_delete` and
-- `account_suspend` only; returns how many were told. The other side of each LIVE hire (neither completed nor cancelled) is
-- told once however many hires they have with the leaver, and only if their own account is not deleted. Where the notice
-- opens depends on the RECEIVER alone: a customer's is «myRequests», their own list, where the hired project is; a
-- contractor's opens nothing (see the header), and a receiver who is a customer in one hire with the leaver and a
-- contractor in another gets the one notice, with the customer's place.
CREATE FUNCTION account_away_tells_hires(p_account uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE told int;
BEGIN
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT h.counterparty, 'requestUpdate'::notification_type, 'تعذّرت متابعة المشروع',
         'لم يعد الطرف الآخر متاحًا على المنصة',
         CASE WHEN bool_or(h.is_customer) THEN 'myRequests'::notification_place END, true
    FROM (SELECT CASE WHEN e.customer_id = p_account THEN e.contractor_id ELSE e.customer_id END AS counterparty,
                 e.contractor_id = p_account AS is_customer
            FROM engagements e
           WHERE (e.customer_id = p_account OR e.contractor_id = p_account)
             AND e.cancelled_at IS NULL AND e.completed_at IS NULL) h
    JOIN accounts a ON a.id = h.counterparty AND a.deleted_at IS NULL
   WHERE h.counterparty <> p_account
   GROUP BY h.counterparty;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION account_away_tells_hires(uuid) IS
  'NOTIFY-ALL C (0398): tells the other side of each live hire that the account is no longer available, once each, in one set of words '
  'for a deletion and a suspension. Called by account_delete and account_suspend only; granted to no role.';

-- account_delete: 0210's body, and the block that names 0398 between its early return and the closing of the open projects.
CREATE OR REPLACE FUNCTION account_delete(p_account uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subject accounts%ROWTYPE;
BEGIN
  -- Self-service, as before: removing somebody else's account is a suspension.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- `accounts` first, the lock order every account path uses.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- Idempotent: B6 answers {done: true}, and a retry is the ordinary case.
  IF subject.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told, in this transaction, BEFORE the projects are closed, because the
  -- quotes are read as they stand now. The retry above has returned already, so it tells nobody twice. The loader writes
  -- history, not news (0393, 0301): in ETL mode none of this runs, and the projects are closed all the same.
  IF NOT app_is_etl() THEN
    -- The account is locked above; its open projects are locked now, in id order, so a door that locks a project (a decision,
    -- a reopen) waits for this one and then finds it closed, and the set told is the set closed.
    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- nothing: the places have no list of a contractor's own quotes, and the project is hidden from them now.
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,
           true
      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
              FROM applications o
              JOIN requests r ON r.id = o.request_id
              JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
             WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
               AND o.status = 'pending' AND o.contractor_id <> p_account
             GROUP BY o.contractor_id) q;
    -- And the other side of each live hire, in the words a suspension uses too.
    PERFORM account_away_tells_hires(p_account);
  END IF;

  UPDATE requests SET status = 'closed'
   WHERE customer_id = p_account AND status = 'open';

  UPDATE sessions SET revoked_at = now(), revoked_reason = 'deleted'
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE push_tokens SET dead_at = now(), dead_reason = 'account deleted'
   WHERE account_id = p_account AND dead_at IS NULL;

  UPDATE moderators SET revoked_at = now()
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE accounts SET deleted_at = now(), updated_at = now()
   WHERE id = p_account;
END $$;

-- account_suspend: 0165's body, and the three pieces that name 0398 (a variable, its reading from the locked row, and the telling).
CREATE OR REPLACE FUNCTION account_suspend(p_account uuid, p_reason text,
                                            p_until timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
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
  -- two apart, and no reason, name or moderator travels). The applicants of this account's open projects are NOT told: nothing
  -- is closed, the projects come back when the suspension ends, and the end tells the counterparties nothing either.
  IF NOT was_suspended THEN
    PERFORM account_away_tells_hires(p_account);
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
END $$;

-- THE GRANTS, restated because the event trigger removed every role's EXECUTE from the three (see the header):
-- `account_suspend` is the app's by name; `account_delete` is NOT (0224 took it back: the app deletes through
-- `account_delete_confirm`, with the code); the helper is nobody's.
REVOKE ALL ON FUNCTION account_away_tells_hires(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION account_suspend(uuid, text, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_suspend(uuid, text, timestamptz) TO mokawlon_app;
