-- Up Migration
-- منصة مقاولون — 0540 (privacy batch R): the records a sign-in leaves behind are kept ninety days past their end, then deleted, or their address cleared.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 7 Dec 2026, first-hand: sign-in records were kept for ever, and the period is NINETY DAYS. The published privacy policy says it in one sentence (its retention paragraph, mobile-app/lib/data/privacy_policy.dart):
-- «نحذف سجلات طلبات رمز الدخول وطلبات التسجيل بعد ٩٠ يومًا من انتهاء صلاحيتها، ونمسح عنوان IP ونوع الجهاز المحفوظين مع كل جلسة دخول، وعنوان IP المحفوظ مع كل عملية تحقق عبر النفاذ الوطني، بعد ٩٠ يومًا من انتهائهما، ونمسح عنوان IP المحفوظ مع الشكوى بعد ٩٠ يومًا من تقديمها، ونحذف عدّادات الحدّ من تكرار الطلبات بعد ٩٠ يومًا من آخر استخدام لها، وسجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة.»
-- This migration, and the worker entries that call it, are what make each clause of that sentence true except the complaint's, which is 0541's: the requests and the tickets are deleted, the address and the user agent of a session and the address of a Nafath handshake are cleared, and the counters are deleted.
--
-- WHAT WAS KEPT, AND WHERE. Nothing in this schema deleted a row of `otp_requests` (0020's own comment on `otp_bind_account` says so), `signup_tickets`
-- or `rate_limits` — three indexes were built for a sweep (`otp_requests_expiry`, `signup_tickets_expiry`, `rate_limits_sweep`) and the sweep was
-- never written — and an address was written, and never read, in five places: `sessions.ip` (and `sessions.user_agent` beside it), `otp_requests.request_ip`, `signup_tickets.ip`,
-- `moderator_elevations.ip`, `nafath_transactions.ip`. (A sixth, `complaints.intake_ip`, is a frozen column of the complaint register: clearing it needs the register's guard to change, so it is not touched here and has its own migration.)
-- A seventh was not in the owner's list and is the same address under another name: `rate_limits.key` IS the caller's address for the scopes
-- `otp_ip_send`, `otp_ip_verify`, `complaint_intake`, `complaint_track` and `report_file` (core/src/auth.ts, complaints.ts, reports.ts).
-- No reader of any of these addresses exists in the migrations, the core, the API or the ETL (checked by grep, every spelling), so clearing one weakens nothing.
--
-- WHAT IS DELETED, AND WHAT ONLY LOSES ITS ADDRESS — decided by what a guard reads, not by what is convenient.
--
--   otp_requests      DELETED, 90 days after `expires_at`. Every reader asks about a RECENT verification (`session_start`, `signup_ticket_issue`, `otp_account`: within
--                     fifteen minutes; `otp_bind_account`: `expires_at > now()`), or upserts the number's row (`otp_issue`). A number with no row reads as «no pending code»,
--                     which is what a row ninety days dead reads as already. The daily meters were moved out of this row into `rate_limits` for exactly this reason
--                     (0020: «a meter attached to a row that a sweeper may delete is a meter the sweeper resets»), so no ceiling lives here. No table refers to it.
--   signup_tickets    DELETED, 90 days after `expires_at`. `account_register` spends a ticket only while `used_at IS NULL AND expires_at > now()`: an expired ticket is refused
--                     whether it is spent, unspent or gone. «This number cannot register again» is `accounts_phone_key`, which no row here holds up.
--   rate_limits       DELETED, 90 days after `updated_at`, unless a block still runs. A counter row older than two days is the same as no row: the Riyadh day it counted has
--                     passed and no window in the code is longer than an hour (`rate_limit_take` resets either on conflict), so deleting it changes no answer. This is the
--                     one that holds addresses as KEYS, so its row is the record and the row goes.
--   sessions          KEPT, the address AND the user agent cleared, 90 days after the session ENDED: the earlier of `expires_at` (absolute, never slid) and `revoked_at`
--                     (logout, reuse, a deletion, a suspension, the expiry sweep; `session_expire_due` only MARKS a session, it deletes nothing). The row is the tripwire
--                     `session_rotate` reads for a replayed refresh token and the device's history, and nobody reads its address or its user agent (both are written at
--                     sign-in and refresh and never selected, anywhere), so those two go and the row stays. `platform` and `app_build` stay: a device class, not a trace.
--   moderator_elevations  KEPT, the address cleared, 90 days after the elevation ended (the earlier of `expires_at` and `revoked_at`). The row is the audit of who held the
--                     moderator's second factor and is read by `app_is_moderator()` and `session_rotate` while live; the address is only a note beside it.
--   nafath_transactions   KEPT, the address cleared, 90 days after the handshake ended (the earlier of `expires_at` and `consumed_at`). The OWNER decided those rows stay as the
--                     evidence of each identity check (0175: «keep every record», decision AB), and `state` is single-use evidence a replay is refused against.
--
-- WHEN A PROCESS «ENDS». Per row, as the policy's «بعد ٩٠ يومًا من انتهائهما» (the session's and the Nafath verification's end) reads: `LEAST(expires_at, COALESCE(revoked_at, expires_at))` for a session and an
-- elevation (a logout revokes EVERY live row of the family, `session_logout`, and the expiry sweep marks the rest, so each row carries its own end), and
-- `LEAST(expires_at, COALESCE(consumed_at, expires_at))` for a handshake. A refresh token's row that was replaced is not «ended» until its session is: a replayed
-- replaced token is still read as reuse until then (0405).
--
-- WORKER ONLY, BOUNDED, IDEMPOTENT. Six functions, one per table, in the shape of `session_expire_due` and `nafath_mfa_expire_sweep`: `app_is_system()` first, a batch
-- size that is never NULL (`app_batch`), `FOR NO KEY UPDATE SKIP LOCKED` so a row another transaction holds is left for the next round and a refresh or a login is
-- never made to wait, and the count answered, so the worker (api/src/worker.ts) runs each to 0. A second run finds nothing and changes nothing. The deletes and updates
-- take what they handle OUT of their own predicate (a deleted row is gone; a cleared address is NULL, so the row leaves the partial index), so the loop ends.
--
-- THE PERIOD IS ONE NUMBER, in one place: `identity_record_retention()`, like `otp_max_attempts()`. A literal in six bodies is six places to forget when the policy changes.

CREATE FUNCTION identity_record_retention() RETURNS interval
LANGUAGE sql IMMUTABLE AS $$ SELECT interval '90 days' $$;
COMMENT ON FUNCTION identity_record_retention() IS
  'How long a sign-in record is kept past its end: the privacy policy''s «٩٠ يومًا» (owner, 7 Dec 2026). Pinned to ninety days by test.';

-- ---------------------------------------------------------------------------
-- The indexes: one per query, and each query named
-- ---------------------------------------------------------------------------
-- `otp_requests_prune`:      WHERE expires_at < now() - identity_record_retention() ORDER BY expires_at   -> `otp_requests_expiry` (0020), already there.
-- `signup_tickets_prune`:    the same on `signup_tickets`                                                   -> `signup_tickets_expiry` (0020), already there.
-- `rate_limits_prune`:       WHERE updated_at < now() - identity_record_retention() ORDER BY updated_at    -> `rate_limits_sweep` (0020), already there.
-- `session_traces_clear`:    WHERE (ip IS NOT NULL OR user_agent IS NOT NULL) AND <end of the session> < now() - identity_record_retention() ORDER BY <end of the session>, id
-- `moderator_elevation_ips_clear`, `nafath_transaction_ips_clear`: the same on their own end.
-- Each is a PARTIAL index on what the sweep clears (`ip IS NOT NULL`; for a session, the address or the user agent), so a row leaves it the moment that is cleared: the index holds only what the sweep may still reach, and a sweep with
-- nothing to do is one probe of an empty range. The expression is the sweep's own, written the same in both places or the planner cannot match it.
CREATE INDEX sessions_trace_sweep ON sessions ((LEAST(expires_at, COALESCE(revoked_at, expires_at))), id)
  WHERE ip IS NOT NULL OR user_agent IS NOT NULL;
CREATE INDEX moderator_elevations_ip_sweep ON moderator_elevations ((LEAST(expires_at, COALESCE(revoked_at, expires_at))), id)
  WHERE ip IS NOT NULL;
CREATE INDEX nafath_transactions_ip_sweep ON nafath_transactions ((LEAST(expires_at, COALESCE(consumed_at, expires_at))), id)
  WHERE ip IS NOT NULL;

-- ---------------------------------------------------------------------------
-- DELETED: the code a number was sent, the ticket a registration was given, the counter an address was charged
-- ---------------------------------------------------------------------------
CREATE FUNCTION otp_requests_prune(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT o.phone FROM otp_requests o
     WHERE o.expires_at < now() - identity_record_retention()
     ORDER BY o.expires_at
     LIMIT app_batch(p_limit, 500)
     FOR UPDATE SKIP LOCKED
  ), gone AS (
    DELETE FROM otp_requests o USING due WHERE o.phone = due.phone RETURNING 1
  )
  SELECT count(*) INTO n FROM gone;
  RETURN n;
END $$;

CREATE FUNCTION signup_tickets_prune(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT t.token_hash FROM signup_tickets t
     WHERE t.expires_at < now() - identity_record_retention()
     ORDER BY t.expires_at
     LIMIT app_batch(p_limit, 500)
     FOR UPDATE SKIP LOCKED
  ), gone AS (
    DELETE FROM signup_tickets t USING due WHERE t.token_hash = due.token_hash RETURNING 1
  )
  SELECT count(*) INTO n FROM gone;
  RETURN n;
END $$;

-- A row still BLOCKED is kept whatever its age: nothing in the code sets `blocked_until`, but the column is the one place a row means more than its counts.
CREATE FUNCTION rate_limits_prune(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT r.scope, r.key FROM rate_limits r
     WHERE r.updated_at < now() - identity_record_retention()
       AND (r.blocked_until IS NULL OR r.blocked_until <= now())
     ORDER BY r.updated_at
     LIMIT app_batch(p_limit, 500)
     FOR UPDATE SKIP LOCKED
  ), gone AS (
    DELETE FROM rate_limits r USING due WHERE r.scope = due.scope AND r.key = due.key RETURNING 1
  )
  SELECT count(*) INTO n FROM gone;
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- CLEARED: the address (and a session's user agent) a sign-in, an elevation and a handshake were made from; the row stays
-- ---------------------------------------------------------------------------
CREATE FUNCTION session_traces_clear(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT s.id FROM sessions s
     WHERE (s.ip IS NOT NULL OR s.user_agent IS NOT NULL)
       AND LEAST(s.expires_at, COALESCE(s.revoked_at, s.expires_at)) < now() - identity_record_retention()
     ORDER BY LEAST(s.expires_at, COALESCE(s.revoked_at, s.expires_at)), s.id
     LIMIT app_batch(p_limit, 500)
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE sessions s SET ip = NULL, user_agent = NULL FROM due WHERE s.id = due.id RETURNING 1
  )
  SELECT count(*) INTO n FROM cleared;
  RETURN n;
END $$;

CREATE FUNCTION moderator_elevation_ips_clear(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT e.id FROM moderator_elevations e
     WHERE e.ip IS NOT NULL
       AND LEAST(e.expires_at, COALESCE(e.revoked_at, e.expires_at)) < now() - identity_record_retention()
     ORDER BY LEAST(e.expires_at, COALESCE(e.revoked_at, e.expires_at)), e.id
     LIMIT app_batch(p_limit, 500)
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE moderator_elevations e SET ip = NULL FROM due WHERE e.id = due.id RETURNING 1
  )
  SELECT count(*) INTO n FROM cleared;
  RETURN n;
END $$;

CREATE FUNCTION nafath_transaction_ips_clear(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT t.id FROM nafath_transactions t
     WHERE t.ip IS NOT NULL
       AND LEAST(t.expires_at, COALESCE(t.consumed_at, t.expires_at)) < now() - identity_record_retention()
     ORDER BY LEAST(t.expires_at, COALESCE(t.consumed_at, t.expires_at)), t.id
     LIMIT app_batch(p_limit, 500)
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE nafath_transactions t SET ip = NULL FROM due WHERE t.id = due.id RETURNING 1
  )
  SELECT count(*) INTO n FROM cleared;
  RETURN n;
END $$;

-- The worker alone. Not PUBLIC, not the API, not analytics: a sweep the application could call is a way to make it run on its own schedule.
REVOKE ALL ON FUNCTION otp_requests_prune(integer), signup_tickets_prune(integer), rate_limits_prune(integer),
  session_traces_clear(integer), moderator_elevation_ips_clear(integer), nafath_transaction_ips_clear(integer)
  FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_requests_prune(integer), signup_tickets_prune(integer), rate_limits_prune(integer),
  session_traces_clear(integer), moderator_elevation_ips_clear(integer), nafath_transaction_ips_clear(integer)
  TO mokawlon_worker;
