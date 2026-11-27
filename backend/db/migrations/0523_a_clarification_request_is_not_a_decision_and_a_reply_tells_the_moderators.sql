-- منصة مقاولون — 0523 (pathwalk round 5, items 46 and 47): a moderator's move on a complaint is named for what it is, and the complainant's reply, attachment or withdrawal tells the moderators.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 Nov 2026, first-hand, on the sentences of the walk's questions: «make sure they are descritpive and perfect and use them if
-- they are if not update them then use the best». The words below are the final ones, settled that day (pathwalk's COPY-FINAL), each
-- checked against its siblings in the app.
--
-- ONE DEFINER, TWO FAULTS. `trg_complaint_step_tells` (0373, last restated by 0509) is the one writer of every notice a complaint's step
-- sends, and it read two things wrongly.
--
-- 46. EVERY MOVE A MODERATOR MAKES WAS CALLED A DECISION. The step is named from the row: the actor is the platform, so it is «decided»,
-- whatever the status. So «طلب إيضاح» told the complainant «صدر قرار في الشكوى» with «بانتظار إيضاح منك» under it, and «بدء المعالجة»
-- told both parties a decision had been issued. Now the notice follows the move, read from the status written and from the stage before
-- it (the previous timeline line, public or internal: a conflicted decision writes its internal admission line after the public one with
-- the same status, so the line before is always the last status the case had):
--   a clarification asked        «مطلوب إيضاح منك في الشكوى» to the complainant, who must act, and «طُلب إيضاح من مقدم الشكوى» to the
--                                respondent, who need not («ولا يلزمك أي إجراء الآن»: the title could read as if HE were asked)
--   work starts (inReview, the stage before was anything else, an appealed case included)   «بدأت معالجة الشكوى», to both
--   any other move that is not a closure (inReview again with another action, received)     «تحديث على الشكوى», to both
--   a closure, resolved or rejected                                                         «صدر قرار في الشكوى», as it was
-- «ومدة المعالجة متوقفة حتى نستلم ردك» is true: the clock stops on awaitingComplainant (0352). «سنبلغك عند صدور القرار» is true: a
-- closure is told to both parties, and only an account holder is told any of these. A notice already sent keeps the words it was written
-- with (0407's doctrine), and keeps working: nothing at runtime reads a complaint's title (the app, the site and the API read `opens` and
-- `target_id`, which this trigger writes), so no backfill is needed, and 0375's one-shot matcher is a frozen, applied file.
--
-- 47. THE COMPLAINANT'S REPLY, ATTACHMENT AND WITHDRAWAL TOLD THE MODERATORS NOTHING. They were told to the respondent only; the moderators'
-- block ran for a filing and an appeal. So a reply that returned a case from «بانتظار إيضاح» to «قيد المعالجة» (and restarted its clock)
-- sat unseen under the moderator's open page, and a withdrawal closed the case under the row he was reading. By the owner's rule of 12 Nov
-- (every action tells each person it reaches) a moderator is told of all three. Four notices, by the step and by the stage before it:
--   a reply answering a request    «رد على طلب الإيضاح في الشكوى»     the stage before was awaitingComplainant
--   any other reply                «رد جديد على الشكوى»
--   an attachment                  «مرفقات جديدة على الشكوى»          plural on purpose: the dedupe below folds a burst of files into one
--   a withdrawal                   «سُحبت الشكوى»
-- No name, no phone and no note text travels in any of them.
-- A FILE ADDED TO A CLOSED CASE. A resolved or rejected case still takes evidence for the appeal window (15 days; `complaint_takes_evidence`,
-- 0278), and the line such a file writes is public and carries the closed status, so it is an attachment like any other: it rings the free
-- moderators with the words above, as it has told the respondent since 0373 (pathwalk, 27 Nov 2026: the rule of 12 Nov, every action tells
-- each person it reaches). The tap opens the queue on its open tab, where the closed case is not listed until an appeal reopens it: that is
-- the queue's, not this notice's. A withdrawn case, or one past the window, takes no file at the door (`case_closed`), and a file whose upload
-- finished after that is an internal line, which this trigger never sees: nobody is told.
-- WHO. Every live moderator who MAY decide the case: `NOT complaint_conflict(moderator, case) OR complaint_undecidable(case)` is the
-- decision door's own permit (0352), so the set told is the set who can act, and when everyone is tied everyone is told, as the door lets
-- them decide. Never the account that acted (null for a complainant's step, which the API calls as nobody, but not for a signed-in call),
-- never the complainant's account, and never the respondent's, who has his own notice of the step. `complaint_undecidable` is asked once
-- per step, not once per moderator: it walks every live moderator itself.
-- WHAT TYPE. `system`, by the system, no actor, opening the complaint queue (a place, no target): a notice that opens a moderator queue is a
-- doorbell, and every doorbell is `system` (0407's doctrine and its pin). WHAT THE APP DOES WITH IT IS NOT DECIDED HERE, and is not done yet:
-- COPY-FINAL's doorbell rule (the app is never to mute a notice that opens a moderator queue, whatever «تحديثات أعمالك وعروضك» is set to) is
-- owed by an app batch of its own (pathwalk C1c, being built). Until it lands `channelFor` maps `system` to that switch, so a moderator who
-- has turned it off does not see these notices, just as he does not see the digests that already open the same queue.
-- THE BOUND. Dedupe by title (it carries the case number and the kind, so a reply never swallows an attachment and one case never swallows
-- another), within the quarter hour, while the earlier notice is unread: the digests' own rule (0298, 0509). A by-system notice has no actor
-- for the push meter to count, so this bounds the push flood; the track quota (60 an hour per address) bounds the source. The party notices
-- stay one per step (0373). A second reply inside the window, while the first notice is unread, sends no new push: an open page shows the
-- first reply until its next read.
-- READ COST. The probe is served by `notifications_system_recent (account_id, title, created_at) WHERE by_system AND type = 'system'`, the
-- index built for the digests; `read` is checked on the few rows of that title in the quarter hour. No new index. The test reads the plan.
--
-- Restated from 0509's text with four counted changes, which the test applies to 0509's text and compares (0301's method). Restated
-- because the event trigger revokes a replaced definer's grants: as 0407 left it, nobody's but the owner's. The trigger itself is 0373's and
-- is not touched.

-- Up Migration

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
  SELECT a.id INTO v_complainant FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL;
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
       AND m.account_id IS DISTINCT FROM (SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL)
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
COMMENT ON FUNCTION trg_complaint_step_tells() IS
  'Every public step of a complaint tells the parties it is not theirs: the respondent of each complainant step, both of a moderator''s '
  'move, which is named as a clarification asked, work started, an update or a decision (0523). A filing or appeal tells the moderators once '
  'a quarter hour while that notice is unread (0373; «while unread» is 0509''s), and a reply, an attachment or a withdrawal tells each '
  'moderator who may decide the case, once per kind per case in the quarter hour while that notice is unread (0523).';
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
