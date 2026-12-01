-- Up Migration
-- منصة مقاولون — 0530 (pathwalk batch A5a, item 41, the A3 review's L-1): a moderator removes a badge already given, through a door of its own, and the person is told in words that say what happened; the removal is kept on the record.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 Nov 2026 («1-a») and 28 Nov 2026 («1-yes», then «agreed» to the three answers below): any moderator may approve, refuse or REMOVE a badge for any OTHER person, whatever ties they
-- share; a moderator's OWN badge goes to another moderator. Approve and refuse were built in 0524. The removal had no screen, no list and no words of its own: it was `verification_decide(account,
-- submissions, 'rejected', note)` on a request that is `verified`, and the person read it as a REFUSED REQUEST, «لم يتم قبول طلب التوثيق».
--
-- 1. A DOOR OF ITS OWN. `verification_remove(account, submissions, note)`. `verification_decide` is NOT edited (nothing to restate, its 0524 grants and its test stay as they are) and is not reused, for one
--    reason: a removal must mean «the badge stands NOW». `decide` answers `rejected` over anything, so a second moderator who pressed «remove» a second after the first would re-decide a request that is
--    no longer verified and tell the person a REFUSAL on top of the removal. This door has the state guard `verification_not_verified` (23514), read after the request row is locked, so two removals race
--    to ONE winner and the person has ONE notice. The guard reads the REQUEST and the ACCOUNT: a renamed contractor (0110 decision Y, 0357, 0359's header) keeps a request row that still says verified
--    while the account's badge is already gone, and he is never told «تمت إزالة توثيق حسابك» for a badge he no longer had. That holds for a rename that is still OPEN when the removal starts too: the
--    account's badge is read `FOR NO KEY UPDATE`, so the removal waits for the rename and reads what it left (a plain read took the badge as it was committed, `verified`, and then waited at the
--    badge trigger's UPDATE: the person was told «removed» and the account ended `rejected` with the removal's note instead of `unverified`; the delta review's LOW-1).
--    The checks, in order: the elevation gate (`moderator_elevated`, 42501); his OWN account (`verification_party`, 42501, the same line as 0524's, before anything is read, so an own request that is
--    still pending says party and not «not verified»); a NULL `submissions` (`verdict_submission`, 22023); the request row, locked FOR UPDATE (`verification_missing`, 23503); the submission the moderator
--    read (`verification_replaced`, 23514); the state (`verification_not_verified`, 23514). Lock order: the request row, then the account row (read FOR NO KEY UPDATE, which is the lock the badge trigger's
--    UPDATE of `accounts` takes anyway, taken a few statements earlier): `verification_decide` and `verification_submit` take them in the same order, so no new order is added. NEVER `FOR UPDATE`: that
--    would hold up every insert that notices the account (a foreign key's FOR KEY SHARE; 0412). Every other writer of both rows takes the request first (0110, 0283, 0359, 0407, 0524); none of the
--    account-first doors (a deletion, a suspension, a rename) writes `verification_requests` (a hard DELETE of an account would cascade into it, and none is issued: deletion is soft), and the
--    rename's trigger writes only the account's own row, so the pair cannot deadlock.
--
-- 2. WHAT IT WRITES. In one transaction: the request `rejected` with `decided_by` = the caller and the removal's own sentence as its note (the person's card, which already reads a rejected request, shows
--    it in its reason box; `decided_by` is also what makes his NEXT request tell every moderator on its own, 0507); the badge trigger (0110) moves `accounts.verification_status`, `verification_note` and
--    `verified_at` in the same statement, so the seal leaves every page at its next read. NOTHING ELSE of the person's marks moves: not «نفاذ», not «فال», not the licence, not the ratings. No new
--    `verification_status` value: the card reads «مرفوض» with the removal sentence in its box and offers «إعادة إرسال الطلب», and a new value would cost the enum, the account mirror, `/me`, every public
--    reader, the site and every old build that reads an unknown value as «غير موثق».
--
-- 3. WHO IS TOLD, the owner's answer (28 Nov, «agreed», the plan's question 1 = a): ONLY THE PERSON. One notice, type `moderation` (0407: moderation notices always show), written in the same transaction,
--    to nobody else: not the moderator who acted, not another moderator, not the platform's owner accounts. `by_system`, no actor, `opens = 'account'` (an existing place, 0374: «حسابي», where the card
--    and the button are). An account that is DELETED is told nothing (`notifications_skip_deleted`, 0464), and the removal still happens. The notice's last sentence keeps the promise the owner agreed
--    to (question 3 = a): a removed person is `rejected`, may send a new request at once, and it reaches the moderators like any other.
--    The words are pathwalk's (COPY-FINAL, «## A5»): title «تمت إزالة توثيق حسابك»; body «تمت إزالة توثيق حسابك بعد المراجعة. السبب: «<السبب>». يمكنك إرسال طلب توثيق جديد من «حسابي».», or, with no
--    reason (a caller of the API only: the app always sends one), «تمت إزالة توثيق حسابك بعد المراجعة. يمكنك إرسال طلب توثيق جديد من «حسابي».». The stored note, which is what the person's card shows, is
--    the same words without the last sentence. The reason is cut by `notice_cut` at 300 (the takedown routes' bound), so the note and the body hold well under their 500 (no `left` is written: 0454's
--    census of cuts is not touched), and trimmed by `app_trim`, the trim both clients keep (0339).
--
-- 4. THE DURABLE RECORD, the owner's answer (28 Nov, «agreed», the plan's question 2 = b). Until now the request row was the only trace of a decision and it is OVERWRITTEN by the removal itself and
--    CLEARED by the person's next request (0110, `trg_verification_submit`). `account_moderation` (0165) is the append-only record of what a moderator did to a person, who and when and why. Its
--    `action` CHECK is widened with `'unverify'`, and the door appends one row per removal: the account, the caller (`by_id`), the time, and as the reason the words the person was told (the reason the
--    moderator typed is inside them, and the record's own floor of three characters cannot trip on a short one). No arm of `conflicts` is written: a removal is not bound by any tie (the owner, «1-a»),
--    the column's default stands. Nothing reads the table in the apps; the owner reads it from SQL, as he does for suspensions. The CHECK is NULL-safe on its own: `action IS NOT NULL AND action IN
--    (...)`, so the column's NOT NULL is not the only thing that refuses an absent action.
--
-- NOT HERE, ON PURPOSE. No notice to the platform's owner accounts and no owner alert (the owner's answer, question 1 = a). No signal to the other moderators: the stale row on a colleague's page is
-- answered by `verification_not_verified` when it is pressed (core and the app say so). A person who asks again at once is the registry check's business when it goes live (`verification_claim_scan`,
-- 0110): a confirmed answer with a good scan verifies without a moderator, and a removal for cause could then be undone by a re-request. Nothing in core or the API calls it today, so it is not
-- reachable; the batch that turns the registry on must decide.

-- 1. The record's vocabulary: the third word, and the check still correct for a NULL action.
ALTER TABLE account_moderation DROP CONSTRAINT account_moderation_action_check;
ALTER TABLE account_moderation ADD CONSTRAINT account_moderation_action_check
  CHECK (action IS NOT NULL AND action IN ('suspend', 'unsuspend', 'unverify'));
-- The census of what the application may write (0180) says who appends to this table. It is DATA, a row, and 0180's sentence named two doors; the third is this file's (the delta review's NIT-1).
-- 0190's comment on the same sentence is a comment and stays as written. The CHECK on `why` bounds it at 200; this one is 144.
UPDATE app_write_surface
   SET why = 'appended by account_suspend, account_unsuspend and verification_remove: the record that makes the narrow conflict bar safe is not a working copy'
 WHERE table_name = 'account_moderation';

-- 2. The door.
CREATE FUNCTION verification_remove(p_account uuid, p_submissions integer, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE seen int; was verification_status; badge verification_status; reason_ text; note_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the badge is taken away by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- HIS OWN BADGE IS ANOTHER MODERATOR'S (0524, the owner's «1-a»). The same line as the verdict door's, before anything is read: his own account with a request that is
  -- still pending, or none, says party and not «not verified». `IS NOT DISTINCT FROM`, so a NULL account is nobody's own and falls through to `verification_missing`.
  IF p_account IS NOT DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a moderator does not take away the badge of his own account'
      USING ERRCODE = '42501', CONSTRAINT = 'verification_party';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a removal says which submission it read' USING ERRCODE = '22023', CONSTRAINT = 'verdict_submission';
  END IF;
  -- The request row is locked first, as `verification_decide` and `verification_submit` lock it: a removal and a new ask (a renamed contractor) or a second removal queue behind
  -- one another, and what they read after the lock is what the other left.
  SELECT r.submissions, r.status INTO seen, was FROM verification_requests r WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no request to take a badge from is under that account' USING ERRCODE = '23503', CONSTRAINT = 'verification_missing';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the submission was replaced since the request was read; read it again'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
  -- THE BADGE STANDS NOW, on the request AND on the account (a rename takes the account's and leaves the request verified). This is what the verdict door does not say, and
  -- why a second removal that waited behind the first is refused here and tells nobody. FOR NO KEY UPDATE, after the request's lock (never FOR UPDATE, 0412): a rename that is still open
  -- holds the account's row, so this read waits for it and sees what it left; a plain read saw the committed `verified` and went on to tell the person «removed» for a badge the rename had taken.
  SELECT a.verification_status INTO badge FROM accounts a WHERE a.id = p_account FOR NO KEY UPDATE;
  IF was IS DISTINCT FROM 'verified' OR badge IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'that account does not hold a badge to take away' USING ERRCODE = '23514', CONSTRAINT = 'verification_not_verified';
  END IF;
  reason_ := notice_cut(app_trim(coalesce(p_note, '')), 300);
  note_ := 'تمت إزالة توثيق حسابك بعد المراجعة' || CASE WHEN reason_ <> '' THEN '. السبب: «' || reason_ || '»' ELSE '' END;
  -- The badge trigger (0110) moves accounts.verification_status, verification_note and verified_at in this statement.
  UPDATE verification_requests
     SET status = 'rejected', note = note_, decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;
  -- The record: who, when, and the words the person was told.
  INSERT INTO account_moderation (account_id, action, reason, by_id) VALUES (p_account, 'unverify', note_, app_account_id());
  -- The person is told, once, in the same transaction, and nobody else (a deleted account is skipped by notifications_skip_deleted, 0464).
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  VALUES (p_account, 'moderation', 'تمت إزالة توثيق حسابك', note_ || '. يمكنك إرسال طلب توثيق جديد من «حسابي».', 'account', true);
END $$;
COMMENT ON FUNCTION verification_remove(uuid, integer, text) IS
  '0530: a moderator takes away a badge already given, for any account but his own: the request rejected with the removal''s own note, the removal appended to account_moderation, the person told once (type moderation, opens «حسابي»), nobody else. Refused unless the badge stands on the request AND the account (verification_not_verified). Called by core removeVerification.';
-- A plain CREATE: the app's, and nobody else's (the event trigger would take EXECUTE from every role on a replace; here it is stated both ways).
REVOKE ALL ON FUNCTION verification_remove(uuid, integer, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_remove(uuid, integer, text) TO mokawlon_app;
