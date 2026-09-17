-- منصة مقاولون — deleting an account marks it deleted; nothing is erased or blanked.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 17 September 2026: "deleting an account is a soft delete, never delete
-- anything, just mark the account as deleted, but the data are there."
--
-- `account_delete` (0175) already KEPT every record — adverts, requests, saved
-- lists, verification, notifications — after decision AA on 12 September. It still
-- did three things this answer rules out:
--   - DELETED the person's sessions, push tokens, push quota and moderator row;
--   - BLANKED the account row: name, slug, image, about, email, the old and legacy
--     phones, the typed and pinned location, city and region, the legacy serial and
--     stars, the verification note;
--   - BLANKED the contractor profile: both contact phones, website, free-text
--     services, rates, radius, team size, founding year, project values, and set
--     it unavailable.
--
-- ## What it does now
--
--   1. `accounts.deleted_at` (and `updated_at`) — the mark. Every other column of
--      the row keeps its value. `trg_owner_visibility` fires on it, as before, and
--      takes the adverts off every board; `contractor_directory` and `session_start`
--      already refuse a deleted account.
--   2. The person's OPEN requests are closed, as before: a status, not an erasure,
--      and what takes a request off the board, where contractors would otherwise go
--      on quoting for a customer who is gone.
--   3. The means of access are SWITCHED OFF BY THEIR OWN MARKS instead of removed:
--        sessions      revoked_at = now(), revoked_reason = 'deleted' — a value the
--                      column already allows; `sessions_revoke_elevations` then
--                      revokes any moderator elevation on the same family;
--        push_tokens   dead_at = now(), dead_reason = 'account deleted' — the worker
--                      sends to live tokens only, and a device that signs in to
--                      another account re-registers the token, which revives it
--                      for that account (`push_token_register`);
--        moderators    revoked_at = now() — `app_is_moderator` requires it NULL.
--      `push_quota` is a counter of sends, nothing to switch off, and stays as it is.
--
-- ## What other people see does not change
--
-- The blanking was also what hid a deleted person's name and photo from the people
-- who still hold a record with them. Kept data must not start showing where the
-- blank did, so the two readers that show one account's name to ANOTHER account
-- now read the mark instead:
--   - `chat_threads` — the other party's name and photo, blank for a deleted party
--     (replaced below, security_invoker restated);
--   - the public review list, `contractor-reviews.ts` in core — the reviewer's name.
-- Found by census rather than by reading: of the views, only these four join
-- `accounts` — `chat_threads`, `contractor_directory` (already excludes deleted
-- accounts), and `report_queue` and `verification_queue`, which are moderators'
-- queues and SHOULD name the person; of the functions, `account_delete` and
-- `slug_retire`; of core, `contractor-reviews.ts` and `contractor-detail.ts`, whose
-- phone read goes through `contractor_directory`.
--
-- The slug is kept too. Nothing resolves it to a page: the contractor page reads
-- `contractor_directory`, which excludes the account.
--
-- `0175` is applied and pushed, so the function is replaced here rather than
-- edited there. THE GRANT IS RESTATED BECAUSE IT IS REMOVED: bootstrap's event
-- trigger `mokawlon_functions_not_public` revokes the app's EXECUTE from every
-- SECURITY DEFINER function a CREATE OR REPLACE touches, so without the line at the
-- end the person could no longer delete their account at all (measured: the
-- replaced function's ACL was the owner's alone, and every call as the app 42501).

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

REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_delete(uuid) TO mokawlon_app;

CREATE OR REPLACE VIEW chat_threads WITH (security_invoker = true) AS
  SELECT c.id, c.party_low, c.party_high, c.project_summary, c.request_id,
         c.last_message_text, c.last_message_at, c.last_message_sender,
         c.unread_low, c.unread_high, c.created_at,
         -- A deleted party shows blank, as the blanked row used to make it (0210).
         CASE WHEN lo.deleted_at IS NULL THEN lo.name ELSE '' END AS name_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.name ELSE '' END AS name_high,
         CASE WHEN lo.deleted_at IS NULL THEN lo.image_url ELSE '' END AS image_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.image_url ELSE '' END AS image_high
    FROM conversations c
    JOIN accounts lo ON lo.id = c.party_low
    JOIN accounts hi ON hi.id = c.party_high;
