-- منصة مقاولون — a deleted account's kept data stops at the policy, not at each reader.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- 0210 stopped blanking a deleted account (owner: "the data are there"), and moved
-- the hiding into the two readers that show one person's name to another. Nothing
-- publishes the kept data today. But the blanking had also been the only thing
-- hiding it from the API's own login, and the role is the layer with the largest
-- blast radius. `mokawlon-02` measured it, one contractor deleted through the door,
-- read anonymously as `mokawlon_app`:
--
--                          before 0210           after 0210
--   accounts               name/photo/about ''   the real ones, and the slug
--   contractor_profiles    contact/whatsapp/web  the real numbers and website
--
-- because `contractor_profiles_read` is `USING (true)`, and `accounts_read`'s
-- directory arm admits any account holding a profile row. Every present query goes
-- through `contractor_directory` or a mask; the next one need not. "The data are
-- there" is about storage, not publication, so the refusal belongs in the policy.
--
-- ## What changes
--
--   1. `contractor_profiles_read`: `USING (true)` becomes
--        account_is_live(account_id) OR app_is_moderator()
--      — the predicate every board policy already uses, as all three roles. It
--      hides a SUSPENDED contractor's row too, which is what `contractor_directory`
--      already does; the person's own row stays readable through
--      `contractor_profiles_own`. A new "is deleted" function was the alternative,
--      and it would tell a caller that an id WAS an account; `account_is_live`
--      separates nothing of the kind.
--      Because `accounts_read`'s directory arm reads `contractor_profiles` under
--      that policy, the same change takes a deleted or suspended contractor's
--      ACCOUNT row out of the directory arm with no edit to it.
--   2. `accounts_read`'s reviewer arm gains `accounts.deleted_at IS NULL`: a review
--      put its author's row on a public page, and a deleted author's no longer is.
--      The review stays, unnamed, as C3 already shows it. The arms for the people
--      one is actually dealing with — conversation, engagement, application — are
--      left: those are not public, and the readers that show a name mask it.
--   3. `account_unsuspend` sends its notice only to an account that is not
--      deleted, as `suspension_end_sweep` does (`mokawlon-02`, M3).
--
-- ## What it costs
--
-- `contractor_profiles` leaves the set of tables with no read barrier, so a
-- non-leakproof qual on it can no longer reach an index as the app role, and
-- `accounts_read`'s directory arm — the one that short-circuits the rest — now
-- calls `account_is_live` for the row it finds. Measured by `mokawlon-3e`, not
-- asserted here.
--
-- The kept slug stays reserved: nobody can take a deleted person's address, and
-- it resolves to nothing (`mokawlon-02`, M2). A consequence of keeping the data,
-- recorded under AA in docs/YOUR-STEPS.md.

DROP POLICY contractor_profiles_read ON contractor_profiles;
CREATE POLICY contractor_profiles_read ON contractor_profiles FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (account_is_live(account_id) OR app_is_moderator());

ALTER POLICY accounts_read ON accounts
  USING (
    -- The directory: a contractor is an account with a profile row — read under
    -- `contractor_profiles_read`, so a deleted or suspended one is not (0212).
    EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = accounts.id)
    OR id = app_account_id()
    -- An author on a public page, while the author's account is not deleted (0212).
    OR (accounts.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM reviews r
                     WHERE r.rater_id = accounts.id AND r.deleted_at IS NULL))
    OR EXISTS (SELECT 1 FROM conversations v
                WHERE v.party_low  = least(app_account_id(), accounts.id)
                  AND v.party_high = greatest(app_account_id(), accounts.id))
    OR EXISTS (SELECT 1 FROM engagement_parties p
                WHERE p.account_id = app_account_id() AND p.counterparty_id = accounts.id)
    OR EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                WHERE (q.customer_id = app_account_id() AND a.contractor_id = accounts.id)
                   OR (a.contractor_id = app_account_id() AND q.customer_id = accounts.id))
    OR app_is_moderator());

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

  -- The same words as an automatic end (0211), never the moderator's reason, and
  -- only to an account that is not deleted: nobody is there to tell (0212).
  IF subject.deleted_at IS NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (p_account, 'system', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);
  END IF;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $$;

-- Restated because the event trigger removes it from a replaced definer (0210).
REVOKE ALL ON FUNCTION account_unsuspend(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid, text) TO mokawlon_app;
