-- Up Migration
-- منصة مقاولون — 0541 (privacy batch R): the address a complaint was filed from is cleared ninety days after the filing; the register's guard lets that one change through, and no other.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 7 Dec 2026, first-hand: sign-in records are kept ninety days past their end and the addresses stored with them are cleared (0540). The complaint register
-- keeps an address too: `complaints.intake_ip`, the address a complaint was filed from (0130: «triage only, never returned to any client»), written by `complaint_register`
-- for EVERY filing, whoever files it (the route hands `req.ip` to `registerComplaint`, signed in or not: backend/api/src/complaint-routes.ts, in the filing handler) and by the
-- loader for its history. The published policy (its retention paragraph, mobile-app/lib/data/privacy_policy.dart) says «ونمسح عنوان IP المحفوظ مع الشكوى بعد ٩٠ يومًا من تقديمها»:
-- the process an intake address was recorded with is the FILING, which ends the moment it is registered, so the address is cleared ninety days after `registered_at`,
-- whether the case is still open or not. The complaint itself, its number, its timeline and its evidence are untouched: this is one column.
--
-- WHO READS IT: NO CODE ASKS FOR IT. Checked by grep, every spelling, across the migrations, the core, the API, the ETL and the site's server code: the column is written by
-- `complaint_register` (0130, 0275, 0276, 0441) and the loader (backend/etl/src/load/complaints.mjs, `data.ip`), listed as a column analytics may never see
-- (0130, schema-audit's NEVER) and as one the guard freezes (0131); no API route and no core query selects it (the admin queue names its columns, `QUEUE_COLUMNS` in
-- backend/core/src/complaints-admin.ts, and `intake_ip` is not one), no door answers it, no moderator screen shows it. It is READABLE, though, and this is said so that nobody
-- reads «nobody reads it» as «nobody can»: `complaint_queue` (0360) is `SELECT c.*`, so the view carries the column, and `mokawlon_app` has SELECT on it (analytics, `mokawlon_ro`,
-- has not: 0130). So the address is one query away from the application role, nothing asks for it, and ninety days is how long it stays one query away. Its reason, «a register that cannot tell
-- one aggrieved person from one script has no way to defend itself», is the rate limit now, and that lives in `rate_limits` (the `complaint_intake` and `complaint_track`
-- scopes), which 0540 sweeps. The digest the register proves a filing with (`complaint_digest`) covers the name, the phone, the email, the category, the subject, the details, the
-- reference and the party named: NOT the address, so clearing it leaves every proof as good as it was.
--
-- THE GUARD, AND THE ONE THING IT NOW LETS THROUGH. `complaints_guard` (0131) freezes the intake record, `intake_ip` among it, against everybody but the loader: «what the
-- complainant filed is what the register says they filed». That is right, and it is why this needs a migration and not just a sweep: no UPDATE of the column could pass it. The
-- change is the narrowest that lets the policy happen, and it is in the guard itself rather than in a switch the sweep flips, so it is the guard that refuses everything else:
--   * the new value is NULL (an address is never CHANGED, only cleared: «10.0.0.1» over it is still refused);
--   * the session is the worker's or the owner's (`app_is_system()`): the application role cannot update the register at all (0130), and its definers never write this column;
--   * the complaint was registered more than `identity_record_retention()` ago: a recent complaint's address cannot be cleared early by anybody, the sweep included, so a bug
--     in the sweep cannot wipe what the register is meant to hold;
--   * and every OTHER frozen column is judged exactly as before, in the same statement: clearing the address and editing the subject together is refused.
-- The loader's bypass (`app_is_etl()`, first line) is untouched, and so is the refusal of a delete.
--
-- NOT TOUCHED: `complaints_touch` (0130) stamps `updated_at` on every UPDATE, so a complaint whose address is cleared shows the day it was cleared as its `updated_at`. Nothing reads
-- the column (the register is ordered by `registered_at` and `due_at`), and a stamp that says the row changed is true.

CREATE OR REPLACE FUNCTION complaints_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE frozen text[] := ARRAY[
  'id', 'reg_year', 'reg_seq', 'case_token', 'complainant_name',
  'complainant_phone', 'complainant_email', 'complainant_national_id_enc',
  'against_id', 'against_phone', 'category', 'subject', 'details', 'reference',
  'source', 'registered_at', 'intake_ip', 'source_digest'];
  col text; new_j jsonb; old_j jsonb;
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a register whose rows can be deleted is not a register'
      USING ERRCODE = '42501';
  END IF;

  -- WHAT ELSE DEPENDS ON THE FROZEN LIST BELOW: `against_id` being in it is
  -- what stops an ACCOUNT named in a complaint being deleted. The FK is
  -- `ON DELETE SET NULL`, the SET NULL is a change to a frozen column, this
  -- refuses it, and the account's DELETE fails. Nobody designed that; it is the
  -- collision of two rules written for other reasons, and it is the answer the
  -- product currently gives to "can I delete my account" for anyone with a
  -- complaint against them. It is owner decision F in `YOUR-STEPS.md`, and
  -- until that is answered, removing `against_id` from the list below silently
  -- changes the product. The same shape lives at `messages_immutable`, which is
  -- what makes a conversation with history undeletable. (`mokawlon-90`.)

  -- Serialised once each, not once per column: this runs on every write to the
  -- register.
  new_j := to_jsonb(NEW); old_j := to_jsonb(OLD);
  FOREACH col IN ARRAY frozen LOOP
    IF new_j -> col IS DISTINCT FROM old_j -> col THEN
      -- 0541: the one change the register lets through. The address a complaint was filed from may be CLEARED, by the worker or the owner,
      -- once the complaint is older than the period the privacy policy publishes; nothing else about it, and no one else, and not early.
      IF col = 'intake_ip' AND NEW.intake_ip IS NULL AND app_is_system()
         AND OLD.registered_at < now() - identity_record_retention() THEN
        CONTINUE;
      END IF;
      RAISE EXCEPTION 'the intake record is what was filed: % may not change', col
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- A closed case reopens one way only. `complaint_appeal` is that way, and it
  -- is the complainant's: a moderator who could reopen a case they closed could
  -- close it again with a different answer and leave the register showing only
  -- the second one.
  IF OLD.closed_at IS NOT NULL AND NEW.closed_at IS NULL
     AND NEW.status <> 'appealed' THEN
    RAISE EXCEPTION 'a closed case reopens as a تظلم or not at all'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END $$;

-- Query: `complaint_intake_ips_clear`: WHERE intake_ip IS NOT NULL AND registered_at < now() - identity_record_retention() ORDER BY registered_at, id.
-- Partial on `intake_ip IS NOT NULL`, so a complaint leaves the index the moment its address is cleared and a round with nothing to do is one probe of an empty range.
-- (`complaints_open` (registered_at DESC, id) is partial to open cases and the wrong direction; nothing else serves this.)
CREATE INDEX complaints_intake_ip_sweep ON complaints (registered_at, id) WHERE intake_ip IS NOT NULL;

CREATE FUNCTION complaint_intake_ips_clear(p_limit integer)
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
    SELECT c.id FROM complaints c
     WHERE c.intake_ip IS NOT NULL
       AND c.registered_at < now() - identity_record_retention()
     ORDER BY c.registered_at, c.id
     LIMIT app_batch(p_limit, 500)
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE complaints c SET intake_ip = NULL FROM due WHERE c.id = due.id RETURNING 1
  )
  SELECT count(*) INTO n FROM cleared;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION complaint_intake_ips_clear(integer) FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION complaint_intake_ips_clear(integer) TO mokawlon_worker;
