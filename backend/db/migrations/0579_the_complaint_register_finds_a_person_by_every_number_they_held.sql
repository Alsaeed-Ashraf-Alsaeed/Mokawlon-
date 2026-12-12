-- Up Migration
-- منصة مقاولون — 0579 (legal issue 28-a, batch B): the complaint register finds a person by every number they have held.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- A complaint is filed with a phone number typed by whoever files it, and the register found the person behind it by their
-- CURRENT number only. Since 0578 a person can change their number, so every one of those matches would lose them at the
-- change. Six definers are restated, each with only its number matching changed (the rest is the installed text, word for
-- word), on two rules:
--
--   * WHO SEES AND IS TOLD: a complaint filed with a number is the person's while they HELD it. Their case
--     (`complaint_case_for_me`) and its notices (`trg_complaint_step_tells`) follow them to a new number; a complaint
--     somebody files with the number after they left it is not theirs, and they are never told of it.
--   * WHO IS BARRED: a moderator is barred from a case by every number either side has EVER held (`accounts_conflict_arms`,
--     `accounts_related`, `complaint_conflict`). Barring one moderator too many sends a case to another; barring one too few
--     lets a moderator decide a case of their own.
--   * WHO A COMPLAINT IS AGAINST: a number typed as the other side's names the account that ever held it
--     (`complaint_register`). A number an account left signs in to nothing and is never another account's (0578), so it can
--     name nobody else.
--
-- `app_phone_holder(number, at)`: the account whose number it is, or the account that held it at `at` ('-infinity': ever).
-- A number is ever held by one account (0578's `account_phones` key, and its change refuses another account's number).
-- The credential pair a complainant tracks a case with (`complaint_open`) is the number they TYPED, and is not changed.

-- The account a number belongs to: its holder now, or the account that held it at `p_at`.
-- Query: accounts_phone_key, then account_phones' key.
CREATE FUNCTION app_phone_holder(p_phone text, p_at timestamptz) RETURNS uuid
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce((SELECT a.id FROM accounts a WHERE a.phone = p_phone),
                  (SELECT h.account_id FROM account_phones h WHERE h.phone = p_phone AND p_at < h.held_until))
$$;
REVOKE ALL ON FUNCTION app_phone_holder(text, timestamptz) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE OR REPLACE FUNCTION public.accounts_conflict_arms(p_moderator uuid, p_subject uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(array_agg(arm ORDER BY arm), '{}')
    FROM (
      SELECT 'complaint'::text AS arm
       WHERE EXISTS (SELECT 1 FROM complaints c
                      WHERE c.closed_at IS NULL
                        AND c.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_subject) n)
                        AND (c.against_id = p_moderator
                             OR c.against_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)))
      UNION ALL
      SELECT 'report'
       WHERE EXISTS (SELECT 1 FROM reports rp
                      WHERE rp.reporter_id = p_subject AND rp.reported_id = p_moderator
                        AND rp.resolved_at IS NULL)
      UNION ALL
      SELECT 'application'
       WHERE EXISTS (SELECT 1 FROM applications ap JOIN requests q ON q.id = ap.request_id
                      WHERE ap.status = 'pending'
                        AND ((ap.contractor_id = p_subject   AND q.customer_id = p_moderator)
                          OR (ap.contractor_id = p_moderator AND q.customer_id = p_subject)))
      UNION ALL
      SELECT 'conversation'
       WHERE EXISTS (SELECT 1 FROM conversations v
                      WHERE v.party_low  = least(p_moderator, p_subject)
                        AND v.party_high = greatest(p_moderator, p_subject))
    ) fired
$function$;
REVOKE ALL ON FUNCTION accounts_conflict_arms(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE OR REPLACE FUNCTION public.accounts_related(p_moderator uuid, p_subject uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p_moderator = p_subject
      OR EXISTS (SELECT 1 FROM engagement_parties p
                  WHERE p.account_id = p_moderator AND p.counterparty_id = p_subject)
      OR EXISTS (SELECT 1 FROM reviews r
                  WHERE (r.rater_id = p_moderator AND r.subject_id = p_subject)
                     OR (r.rater_id = p_subject AND r.subject_id = p_moderator))
      OR EXISTS (SELECT 1 FROM complaints c
                  WHERE c.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)
                    AND (c.against_id = p_subject
                         OR c.against_phone IN (SELECT n.phone FROM app_account_numbers(p_subject) n)))
      OR EXISTS (SELECT 1 FROM reports rp
                  WHERE rp.reporter_id = p_moderator AND rp.reported_id = p_subject)
      OR EXISTS (SELECT 1 FROM applications ap JOIN requests q ON q.id = ap.request_id
                  WHERE ap.contractor_id = p_moderator AND q.customer_id = p_subject)
      -- 0430 (W2): a CONFIRMED deal on a property or a good, either way round. The owner proposed it naming the other and the
      -- other accepted it, so the target cannot make one alone; a proposal is the owner's act alone, and a refusal, a withdrawal or a
      -- void agreed nothing.
      OR EXISTS (SELECT 1 FROM property_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
      OR EXISTS (SELECT 1 FROM listing_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
$function$;
REVOKE ALL ON FUNCTION accounts_related(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE OR REPLACE FUNCTION public.complaint_conflict(p_moderator uuid, p_case uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM complaints c WHERE c.id = p_case AND (
         accounts_related(p_moderator, c.against_id)
      OR accounts_related(p_moderator,
           app_phone_holder(nullif(c.against_phone, ''), '-infinity'))
      OR accounts_related(p_moderator,
           app_phone_holder(c.complainant_phone, '-infinity'))
      -- THE PHONE-ONLY ARM, ON BOTH PARTIES. A complaint this moderator filed
      -- naming that number. Computable whether or not the person ever
      -- registered, and for an unregistered one it is the whole computable
      -- surface — the account arms above resolve to NULL and fire on nothing.
      --
      -- It is needed on the AGAINST side as well as the complainant's, and that
      -- side is the likelier one, because a complaint IS against somebody
      -- (`mokawlon-e6`). Missing it does double damage: the door un-bars a
      -- conflicted moderator, AND `complaint_has_decider` counts them as an
      -- available decider — a phantom decider, which hides the case from the
      -- very list that exists to surface it.
      OR EXISTS (SELECT 1 FROM complaints m
                  WHERE m.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)
                    AND m.against_phone IN (c.complainant_phone,
                                            nullif(c.against_phone, ''))
                    AND m.id <> c.id)
    ))
$function$;
REVOKE ALL ON FUNCTION complaint_conflict(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE OR REPLACE FUNCTION public.complaint_case_for_me(p_case uuid)
 RETURNS TABLE(case_number text, role text, status complaint_status, status_label text, registered_at timestamp with time zone, due_at timestamp with time zone, closed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT c.case_number, r.role, c.status,
         CASE WHEN r.role = 'respondent' AND c.status = 'awaitingComplainant' THEN 'بانتظار إيضاح من مقدم الشكوى'
              WHEN r.role = 'respondent' AND c.status = 'withdrawn' THEN 'سحبها مقدم الشكوى'
              ELSE s.label_ar END,
         c.registered_at, c.due_at, c.closed_at
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status
   CROSS JOIN LATERAL (SELECT CASE
           WHEN EXISTS (SELECT 1 FROM accounts a
                         WHERE a.id = app_account_id() AND a.id = app_phone_holder(c.complainant_phone, c.registered_at)
                           AND a.deleted_at IS NULL) THEN 'complainant'
           WHEN c.against_id = app_account_id() THEN 'respondent' END AS role) r
   WHERE c.id = p_case AND app_account_id() IS NOT NULL AND r.role IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION complaint_case_for_me(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_case_for_me(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.trg_complaint_step_tells()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c complaints%ROWTYPE;
  v_case text;
  v_complainant uuid;
  v_respondent uuid;
  v_step text;
  v_label text;
  v_me uuid := app_account_id();
  v_before complaint_status;   -- 0523: the stage before this one, public or internal
  v_kind text;                 -- 0523: which move of a moderator's a decided step is
  v_undecidable boolean;       -- 0523: nobody is free to decide the case: every live moderator is tied to it (0165)
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  SELECT * INTO c FROM complaints WHERE id = NEW.complaint_id;
  v_case := chr(8294) || c.case_number || chr(8297);
  SELECT a.id INTO v_complainant FROM accounts a
   WHERE a.id = app_phone_holder(c.complainant_phone, c.registered_at) AND a.deleted_at IS NULL;
  SELECT a.id INTO v_respondent FROM accounts a WHERE a.id = c.against_id AND a.deleted_at IS NULL;
  -- Not "the other party" of their own case; and whoever did this step is not told of it.
  IF v_respondent IS NOT DISTINCT FROM v_complainant OR v_respondent IS NOT DISTINCT FROM v_me THEN v_respondent := NULL; END IF;
  IF v_complainant IS NOT DISTINCT FROM v_me THEN v_complainant := NULL; END IF;

  v_step := CASE
    WHEN NEW.ordinal = 1 THEN 'filed'
    WHEN NEW.status = 'withdrawn' THEN 'withdrawn'
    WHEN NEW.actor = 'platform' THEN 'decided'
    WHEN NEW.status = 'appealed'
         AND (SELECT t.status FROM complaint_timeline t
               WHERE t.complaint_id = NEW.complaint_id AND t.ordinal = NEW.ordinal - 1) IS DISTINCT FROM 'appealed'
      THEN 'appealed'
    WHEN EXISTS (SELECT 1 FROM complaint_evidence e
                  WHERE e.complaint_id = NEW.complaint_id AND e.completed_at = now()) THEN 'attached'
    ELSE 'replied' END;

  -- 0523: the stage before this one, public or internal. A conflicted decision writes its internal admission line after the public one
  -- with the same status, so the line before is always the last status the case had. The first stage has none.
  SELECT t.status INTO v_before FROM complaint_timeline t
   WHERE t.complaint_id = NEW.complaint_id AND t.ordinal = NEW.ordinal - 1;

  IF v_step = 'decided' THEN
    SELECT s.label_ar INTO v_label FROM complaint_statuses s WHERE s.status = NEW.status;
    -- 0523 (46): a moderator's move is named for what it is. A closure is a decision; a request for a clarification is a request; work
    -- starting is a start (any other status before it, an appealed case included); every other move is an update.
    v_kind := CASE
      WHEN NEW.status IN ('resolved', 'rejected') THEN 'closed'
      WHEN NEW.status = 'awaitingComplainant' THEN 'asked'
      WHEN NEW.status = 'inReview' AND v_before IS DISTINCT FROM 'inReview' THEN 'started'
      ELSE 'moved' END;
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'moderation', k.title, k.body, true, 'complaint', c.id
      FROM (VALUES (v_complainant, 'complainant'), (v_respondent, 'respondent')) x(who, side)
      JOIN (VALUES
        ('closed', 'complainant', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('closed', 'respondent', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('asked', 'complainant', 'مطلوب إيضاح منك في الشكوى ' || v_case,
         'طلبنا منك إيضاحًا لاستكمال دراسة الشكوى. افتح الشكوى لقراءة الطلب وإرسال ردك، ومدة المعالجة متوقفة حتى نستلم ردك.'),
        ('asked', 'respondent', 'طُلب إيضاح من مقدم الشكوى ' || v_case,
         'حالة الشكوى الآن: بانتظار إيضاح من مقدم الشكوى، ولا يلزمك أي إجراء الآن.'),
        ('started', 'complainant', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('started', 'respondent', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('moved', 'complainant', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.'),
        ('moved', 'respondent', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.')
      ) k(kind, side, title, body) ON k.kind = v_kind AND k.side = x.side
     WHERE x.who IS NOT NULL;
    RETURN NULL;
  END IF;

  IF v_respondent IS NOT NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT v_respondent, 'moderation', s.title, s.body, true, 'complaint', c.id
      FROM (VALUES
        ('filed', 'قُدّمت شكوى بحقك', 'سُجّلت الشكوى رقم ' || v_case || ' بحقك وهي قيد المراجعة.'),
        ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.'),
        ('appealed', 'تظلّم على قرار الشكوى ' || v_case, 'قدّم مقدم الشكوى تظلمًا على القرار، وهو قيد النظر.'),
        ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه.'),
        ('attached', 'مرفقات جديدة على الشكوى ' || v_case, 'أرفق مقدم الشكوى مستندًا جديدًا بالشكوى.')
      ) s(step, title, body)
     WHERE s.step = v_step;
  END IF;

  IF v_step IN ('filed', 'appealed') THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة',
           'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.', true, 'complaintQueue'
      FROM moderators m
     WHERE m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM (SELECT a.id FROM accounts a WHERE a.id = app_phone_holder(c.complainant_phone, c.registered_at) AND a.deleted_at IS NULL)
       -- Told already within the quarter hour, and not read yet: this case rides that notice (0298's rule; 0509: read, it is told
       -- again).
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = 'شكاوى جديدة بانتظار المراجعة' AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;

  -- 0523 (47): a reply, an attachment and a withdrawal of the complainant's tell the moderators who may decide the case. The complainant,
  -- the respondent and the actor are the variables above, already nulled where they coincide, so each is excluded as himself.
  IF v_step IN ('replied', 'attached', 'withdrawn') THEN
    v_undecidable := complaint_undecidable(c.id);
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', s.title, s.body, true, 'complaintQueue'
      FROM moderators m,
           (VALUES
             ('answered', 'رد على طلب الإيضاح في الشكوى ' || v_case,
              'ردّ مقدم الشكوى على طلب الإيضاح، فعادت الشكوى إلى «قيد المعالجة» واستؤنفت مدة المعالجة. اقرأ الرد في سجل الشكاوى.'),
             ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى. اقرأه في سجل الشكاوى.'),
             ('attached', 'مرفقات جديدة على الشكوى ' || v_case,
              'أضاف مقدم الشكوى مرفقات جديدة. افتح الشكوى في سجل الشكاوى لمعاينتها.'),
             ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.')
           ) s(step, title, body)
     WHERE s.step = CASE WHEN v_step = 'replied' AND v_before = 'awaitingComplainant' THEN 'answered' ELSE v_step END
       AND m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM v_complainant
       AND m.account_id IS DISTINCT FROM v_respondent
       -- The decision door's own permit (0352): not tied to the case, or nobody is free to decide it.
       AND (v_undecidable OR NOT complaint_conflict(m.account_id, c.id))
       -- Told of this kind of step on this case within the quarter hour, and not read yet: this one rides that notice.
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = s.title AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE OR REPLACE FUNCTION public.complaint_register(p_name text, p_phone text, p_category complaint_category, p_subject text, p_details text, p_email text DEFAULT ''::text, p_national_id_enc bytea DEFAULT NULL::bytea, p_against_phone text DEFAULT NULL::text, p_reference text DEFAULT ''::text, p_source text DEFAULT 'web'::text, p_ip inet DEFAULT NULL::inet)
 RETURNS TABLE(case_number text, registered_at timestamp with time zone, due_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := complaint_phone(p_phone);
  v_email text := left(btrim(coalesce(p_email, '')), 120);
  v_subject text := left(btrim(coalesce(p_subject, '')), 120);
  v_details text := left(btrim(coalesce(p_details, '')), 2000);
  v_reference text := left(btrim(coalesce(p_reference, '')), 200);
  v_against text := complaint_phone(p_against_phone);
  v_year smallint := riyadh_year();
  v_seq int; v_id uuid; v_now timestamptz := now();
BEGIN
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'a complainant has a name of two letters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_name';
  END IF;
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'a complainant is reached by a phone number' USING ERRCODE = '23514', CONSTRAINT = 'invalid_phone';
  END IF;
  IF v_email <> '' AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$' THEN
    RAISE EXCEPTION 'an email address is one or nothing' USING ERRCODE = '23514', CONSTRAINT = 'invalid_email';
  END IF;
  IF length(v_subject) < 5 THEN
    RAISE EXCEPTION 'a subject has five characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_subject';
  END IF;
  IF length(v_details) < 20 THEN
    RAISE EXCEPTION 'the details have twenty characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_details';
  END IF;

  -- 0441: the account the case is against, its row FOR SHARE before it is read as live (the INSERT below names it): a deletion or a
  -- suspension of it still open is waited for, and what it decided is read. Before the year's counter: accounts first.
  PERFORM 1 FROM accounts WHERE id = app_phone_holder(v_against, '-infinity') AND deleted_at IS NULL FOR SHARE;

  INSERT INTO complaint_counters (reg_year, seq) VALUES (v_year, 1)
  ON CONFLICT (reg_year) DO UPDATE
    SET seq = complaint_counters.seq + 1, updated_at = now()
  RETURNING seq INTO v_seq;

  INSERT INTO complaints (
    reg_year, reg_seq, case_token, complainant_name, complainant_phone,
    complainant_email, complainant_national_id_enc, against_id, against_phone,
    category, subject, details, reference, source, registered_at, due_at,
    intake_ip, source_digest)
  VALUES (
    v_year, v_seq, case_token(), v_name, v_phone, v_email,
    p_national_id_enc,
    (SELECT id FROM accounts WHERE id = app_phone_holder(v_against, '-infinity') AND deleted_at IS NULL),
    coalesce(v_against, ''),
    p_category, v_subject, v_details, v_reference,
    CASE WHEN p_source = 'app' THEN 'app' ELSE 'web' END,
    v_now, add_business_days(v_now, complaint_sla_days()),
    p_ip,
    complaint_digest(v_name, v_phone, v_email, p_category, v_subject, v_details,
                     v_reference, coalesce(v_against, '')))
  RETURNING id INTO v_id;

  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
  VALUES (v_id, 1, 'received', 'none', 'platform',
          'تم قيد الشكوى في السجل وإصدار رقم القيد.', true);

  RETURN QUERY SELECT c.case_number, c.registered_at, c.due_at
                 FROM complaints c WHERE c.id = v_id;
END $function$;
REVOKE ALL ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet) TO mokawlon_app;
