-- Up Migration
-- Work on an account is serialised with FOR NO KEY UPDATE, never FOR UPDATE, so a notice written for the account never waits behind it (L1; the S-B
-- audit's finding N1, which general RAN on 12 Nov 2026 and which is a CLASS, not the two doors 0406 repaired).
--
-- THE MECHANISM. A foreign key is checked by locking the PARENT row FOR KEY SHARE. FOR UPDATE conflicts with that lock; FOR NO KEY UPDATE does not.
-- Every notice, session, project and quote points at `accounts`, so while a function held an account FOR UPDATE, every insert that noticed that
-- account queued behind it. A door that already held a row the function needed next (the owner's ad, a project, a deal) was then waiting for the
-- function while the function waited for it: 40P01, one of the two killed, and nothing in the API retries it. Scripted on 12 Nov 2026 with pure SQL
-- (a door that holds the owner's ad and then writes a notice for the owner; the deletion's order: the account, then the owner's ads): the deletion was
-- killed in 3 runs of 3 with FOR UPDATE and in none with FOR NO KEY UPDATE, with the wait on the ad's row proven each time. The test now runs the
-- real account_delete in two such races, each with a control that deadlocks: against a door, and against ANOTHER DELETION (A leaves and tells B,
-- who is leaving and tells A; neither can write the notice while the other holds its own account).
--
-- WHY THE LOCK, AND NOT THE DOORS. 0406 repaired two doors by making them take the account first. That is a rule for fifty more doors and for every
-- door written after them, and it does nothing for the two deletions that notice each other or for the worker's end-of-suspension sweep. The cycle
-- needs a FOR UPDATE on the account, and nine places take one.
--
-- WHAT THIS DOES. Those nine take the account row FOR NO KEY UPDATE instead: account_delete, account_delete_code_issue, account_delete_confirm,
-- account_photo_clear, account_photo_set, account_suspend, account_unsuspend, nafath_assert and suspension_end_sweep. Each is its previous body
-- with that one lock changed (the test applies the same substitution to the previous migration's text and compares it with this file's body and
-- with the installed function, 0301's method), and its grants are restated, because replacing a definer drops them. The other row locks in the
-- same bodies (the open projects in account_delete, the code row, the upload row) are untouched.
--
-- WHAT IT KEEPS. FOR NO KEY UPDATE conflicts with itself, with FOR SHARE and with FOR UPDATE: two callers on one account queue exactly as before,
-- and so does a plain UPDATE of the account (which takes the same lock). The tests that hold the row and watch a function wait now hold it in the
-- mode the nine take (0211's sweep, 0224's two taps, and R3 of this migration's test: FOR NO KEY UPDATE); 0402's two doors hold it FOR UPDATE and
-- are unchanged, because FOR UPDATE conflicts with everything.
--
-- WHAT IT GIVES UP. The nine no longer make a foreign-key check on the account wait. That check asks only that the row EXISTS, and a soft delete
-- never changes that, so a notice written while the account is being deleted lands as it would have landed a moment after the commit. The sweep's
-- SKIP LOCKED no longer skips an account that is merely being noticed. The two doors 0406 made take the account FOR KEY SHARE first still do
-- (harmless: it no longer queues them behind a deletion, because a deletion no longer conflicts with it); they keep it until they are next touched.
--
-- THE RULE, for the next function: to serialise work on an account take FOR NO KEY UPDATE. FOR UPDATE is for code that means to hold up every
-- child insert, and nothing here does. A test (K1) reads every function body and fails one that takes an account row FOR UPDATE.

-- account_delete
CREATE OR REPLACE FUNCTION public.account_delete(p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subject accounts%ROWTYPE;
BEGIN
  -- Self-service, as before: removing somebody else's account is a suspension.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- `accounts` first, the lock order every account path uses.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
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
END $function$;
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC;

-- account_delete_code_issue
CREATE OR REPLACE FUNCTION public.account_delete_code_issue(p_code_hash bytea, OUT outcome text, OUT phone text, OUT retry_after integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); num text; last timestamptz;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_code_hash IS NULL OR length(p_code_hash) <> 32 THEN
    RAISE EXCEPTION 'a 32-byte code hash is required' USING ERRCODE = '22023';
  END IF;
  -- The account first: the lock order every account path uses (0210).
  SELECT a.phone INTO num FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR num IS NULL THEN outcome := 'no_number'; RETURN; END IF;
  SELECT c.issued_at INTO last FROM account_delete_codes c WHERE c.account_id = me;
  IF last IS NOT NULL AND last > now() - interval '60 seconds' THEN
    outcome := 'cooldown';
    retry_after := greatest(1, ceil(extract(epoch FROM last + interval '60 seconds' - now()))::int);
    RETURN;
  END IF;
  IF NOT rate_limit_take('account_delete_code', me::text, NULL, NULL, 3) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  INSERT INTO account_delete_codes (account_id, code_hash, expires_at)
  VALUES (me, p_code_hash, now() + interval '5 minutes')
  ON CONFLICT (account_id) DO UPDATE
    SET code_hash = EXCLUDED.code_hash, attempts = 0, issued_at = now(), expires_at = EXCLUDED.expires_at;
  outcome := 'sent'; phone := num;
END $function$;
REVOKE ALL ON FUNCTION account_delete_code_issue(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_delete_code_issue(bytea) TO mokawlon_app;

-- account_delete_confirm
CREATE OR REPLACE FUNCTION public.account_delete_confirm(p_code_hash bytea, OUT outcome text, OUT attempts_remaining integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); cur account_delete_codes%ROWTYPE; gone boolean;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_code_hash IS NULL THEN RAISE EXCEPTION 'a code hash is required' USING ERRCODE = '22023'; END IF;
  -- The account first, then the code: issue's order.
  SELECT a.deleted_at IS NOT NULL INTO gone FROM accounts a WHERE a.id = me FOR NO KEY UPDATE;
  -- Already deleted — by a request that got the lock first: the answer it gave, again.
  IF gone THEN outcome := 'deleted'; RETURN; END IF;
  SELECT * INTO cur FROM account_delete_codes c WHERE c.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE account_delete_codes SET attempts = attempts + 1 WHERE account_id = me
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.code_hash <> p_code_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  -- The spent code goes: nothing could reach it afterwards, but a table should not keep
  -- a row that means nothing (a0 judged the survivor equivalent; kept on purpose).
  DELETE FROM account_delete_codes WHERE account_id = me;
  PERFORM account_delete(me);
  outcome := 'deleted'; attempts_remaining := NULL;
END $function$;
REVOKE ALL ON FUNCTION account_delete_confirm(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_delete_confirm(bytea) TO mokawlon_app;

-- account_photo_clear
CREATE OR REPLACE FUNCTION public.account_photo_clear()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- '' and not NULL: the column has been NOT NULL DEFAULT '' since 0020, and every reader
  -- already treats the empty string as "no picture".
  UPDATE accounts SET image_url = '', photo_upload_id = NULL WHERE id = me;
  -- H4i-3: the picture, AFTER the column let go of it — released only if nothing else holds it.
  IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;
  RETURN 'done';
END $function$;
REVOKE ALL ON FUNCTION account_photo_clear() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_photo_clear() TO mokawlon_app;

-- account_photo_set
CREATE OR REPLACE FUNCTION public.account_photo_set(p_upload_id uuid, OUT outcome text, OUT url text)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); pic uploads%ROWTYPE; was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_upload_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- The account first, then the upload: one order everywhere, so two calls racing each other
  -- queue instead of deadlocking (0223 paid for that lesson).
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR NO KEY UPDATE;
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
  UPDATE accounts SET image_url = pic.public_url, photo_upload_id = pic.id WHERE id = me;
  -- H4i-3: the picture it replaced, AFTER the column moved — released only if nothing else holds it.
  IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;
  outcome := 'done'; url := pic.public_url;
END $function$;
REVOKE ALL ON FUNCTION account_photo_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_photo_set(uuid) TO mokawlon_app;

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
  END IF;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $function$;
REVOKE ALL ON FUNCTION account_unsuspend(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid,text) TO mokawlon_app;

-- nafath_assert
CREATE OR REPLACE FUNCTION public.nafath_assert(p_account uuid, p_hmac bytea, p_enc bytea, p_name text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE holder uuid; bound bytea; broken text;
BEGIN
  IF NOT app_is_system() AND NOT app_is_etl() THEN
    RAISE EXCEPTION 'the identity provider answers to the worker' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR p_hmac IS NULL THEN
    RAISE EXCEPTION 'an assertion names the account it binds and the identity it binds it to'
      USING ERRCODE = '22023';
  END IF;
  -- ONE ASSERTION PER ACCOUNT AT A TIME. Everything below reads the binding and
  -- then writes it, and two assertions for one account in flight together each
  -- read "no binding yet", so the second's upsert replaced the first's identity
  -- instead of being told it differs (`mokawlon-e6`). Holding the account row
  -- makes the second wait, and then read what the first wrote. An account that
  -- is not there is refused here by name, rather than by a constraint on the
  -- insert.
  --
  -- LOCK ORDER: `accounts`, then `account_identity`. Anything else that writes
  -- both, such as an identity loader or the deletion tombstone, takes them in
  -- this order, or two of them can deadlock.
  PERFORM 1 FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- A DIFFERENT PERSON IS NOT A NEW NAME. An account bound to one identity that
  -- passed Nafath as another was silently re-bound by the upsert below: the
  -- person behind every listing it holds changed, with no record that the first
  -- ever held it, and the first identity was freed for another account
  -- (`mokawlon-e6`). Whether a re-bind should ever be allowed is the owner's
  -- question (YOUR-STEPS, "Still to ask"); until it is answered it is refused,
  -- which is the side that loses nothing. Asked before the holder check, so the
  -- answer describes this account's own binding and never confirms that the
  -- other identity belongs to somebody.
  SELECT i.national_id_hmac INTO bound FROM account_identity i WHERE i.account_id = p_account;
  IF bound IS NOT NULL AND bound IS DISTINCT FROM p_hmac THEN
    RETURN 'identity_mismatch';
  END IF;
  SELECT account_id INTO holder FROM account_identity WHERE national_id_hmac = p_hmac;
  -- `IS DISTINCT FROM`, not `<>`, and `holder IS NOT NULL AND` is not enough:
  -- the NULL that matters is `p_account`, and `holder <> NULL` is NULL, so
  -- `true AND NULL` is NULL and this refusal never fired. "This identity
  -- already belongs to somebody else" stopped refusing for a caller who passed
  -- no account. Latent — only the worker and the ETL reach this — and it is the
  -- same shape as the one that was not latent two functions over.
  --
  -- The `IS NOT NULL` on the line was on the COLUMN, which is why a lint that
  -- cleared a guard for containing the phrase would have cleared exactly this.
  -- (`mokawlon-90`, listing the eight guards their own lint could not see.)
  IF holder IS NOT NULL AND holder IS DISTINCT FROM p_account THEN
    RETURN 'identity_taken';
  END IF;

  -- AND ONE ACCOUNT PER IDENTITY, EVEN AT THE SAME MOMENT. The holder check
  -- cannot see a claim of the same identity still in flight for another
  -- account, so the second insert waited on the unique index and then failed
  -- with a raw unique violation: a person who tapped Nafath on two devices got
  -- an error instead of this function's answer (`mokawlon-e6`). The index stays
  -- the arbiter, and its refusal is translated by the constraint's declared
  -- name, so any other violation still surfaces as itself. The name is kept to
  -- the column's own width.
  BEGIN
    INSERT INTO account_identity (account_id, national_id_hmac, national_id_enc,
                                  full_name_ar, provider, asserted_at)
    VALUES (p_account, p_hmac, p_enc, left(coalesce(p_name, ''), 200), 'nafath', now())
    ON CONFLICT (account_id) DO UPDATE
      SET national_id_hmac = EXCLUDED.national_id_hmac,
          national_id_enc = EXCLUDED.national_id_enc,
          full_name_ar = EXCLUDED.full_name_ar,
          asserted_at = now();
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS broken = CONSTRAINT_NAME;
    IF broken = 'account_identity_national_id_hmac_key' THEN
      RETURN 'identity_taken';
    END IF;
    RAISE;
  END;

  UPDATE accounts SET nafath_verified_at = now() WHERE id = p_account;
  RETURN 'verified';
END $function$;
REVOKE ALL ON FUNCTION nafath_assert(uuid,bytea,bytea,text) FROM PUBLIC;

-- suspension_end_sweep
CREATE OR REPLACE FUNCTION public.suspension_end_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    RETURNING 1
  )
  SELECT count(*) INTO ended FROM told;
  RETURN ended;
END $function$;
REVOKE ALL ON FUNCTION suspension_end_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(integer) TO mokawlon_worker;

