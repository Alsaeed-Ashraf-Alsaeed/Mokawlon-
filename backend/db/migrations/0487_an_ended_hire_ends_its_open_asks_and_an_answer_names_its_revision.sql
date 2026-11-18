-- منصة مقاولون — a hire that ends ends the requests still open on it, and an answer names the version of the request it saw.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Found by the 18 Nov audit of the project journey (the owner, first-hand: «check everything end to end … we want this to be
-- perfect»): lanes 2, 3 and 4, and lane 4's live walk, where all six failures were the first of these.
--
-- 1. AN ENDED HIRE ENDS ITS OPEN ASKS. 0481 left an ask open when the hire ended — a close accepted, «تم إنجاز المشروع»
--    (request_complete), «إلغاء المشروع» (request_cancel) — and every door then answers it `not_live`; yet the reads went on
--    naming it: the page's `closing`, a milestone's `ask`, the top card's `waitsForMe`, a card's `open`. So both people read
--    «بانتظار موافقتك» for good on a project that can never act again. Now an ask still open when its hire ends is `ended`,
--    answered at that moment, and the reads (which name open asks only) say nothing waits. One trigger on the hire, not a
--    line in each door: every way a hire ends sets `completed_at` or `cancelled_at`, the ways written later included. It
--    writes no card and no notice: the ending itself is told, by its own door, and a card draws its ask's live state, so each
--    old card now reads «انتهى المشروع قبل الرد» (the app; a build before it draws the plain sentence). A proposal never agreed
--    stays `proposed`, as history. The asks already open on hires that ended are ended here too. An answer or a withdrawal
--    that reaches an ended ask is told `not_live`, as every door tells a hire that ended, not `not_open` («already answered»).
--
-- 2. AN ANSWER NAMES THE REVISION IT SAW. A proposal's proposer revises it in place under the same open `add` ask (0481), and
--    project_ask_answer took no version: a contractor proposing 10,000 and revising it to 50,000 had it agreed at 50,000 by a
--    «قبول» tapped on the card that still said 10,000. Each ask now carries `revision`, 1 when asked and one more each time its
--    proposal is revised (milestone_change), and the answer may name the revision it saw: another one answers `stale`, and
--    nothing is written. A call that names none (NULL, the API before 0487, and the app builds before it through that API) is
--    not checked. The other kinds are never revised (a change's values are on its ask; an open ask refuses an edit), so their
--    revision stays 1.
--
-- Locks: unchanged in both doors. The trigger runs inside each ending door, after it has locked the project and the hire, and
--    locks the hire's open asks next, the order 0481 gives every door (the project, the hire, then a milestone and an ask).
-- Cost: the trigger reads one hire's open asks through `project_asks_one_open`/`project_asks_engagement`; the revision is a
--    column read with the row the door already locks.

-- Up Migration

-- 1. An ended hire ends its open asks.
ALTER TABLE project_asks DROP CONSTRAINT project_asks_state_check;
ALTER TABLE project_asks ADD CONSTRAINT project_asks_state_check
  CHECK (state IN ('open', 'accepted', 'rejected', 'withdrawn', 'ended'));
COMMENT ON COLUMN project_asks.state IS
  'open while it waits; accepted, rejected (with its reason) or withdrawn by the two people; ended (0487) when the hire ended '
  'before anyone answered it — set by trg_engagement_ends_open_asks.';

CREATE FUNCTION trg_engagement_ends_open_asks() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE project_asks SET state = 'ended', answered_at = now() WHERE engagement_id = NEW.id AND state = 'open';
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_engagement_ends_open_asks() IS
  '0487: a hire that ends (completed_at or cancelled_at set) ends the asks still open on it: nobody can answer them any more.';
REVOKE ALL ON FUNCTION trg_engagement_ends_open_asks() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER engagement_ends_open_asks AFTER UPDATE OF completed_at, cancelled_at ON engagements
  FOR EACH ROW WHEN ((OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL)
                  OR (OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL))
  EXECUTE FUNCTION trg_engagement_ends_open_asks();

-- The asks already open on hires that ended.
UPDATE project_asks k SET state = 'ended', answered_at = now()
  FROM engagements e
 WHERE e.id = k.engagement_id AND k.state = 'open' AND (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL);

-- 2. An answer names the revision it saw.
ALTER TABLE project_asks ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1);
COMMENT ON COLUMN project_asks.revision IS
  '0487: 1 when asked, one more each time its proposal is revised in place (milestone_change); an answer naming another is stale.';

-- milestone_change as 0481 installed it, with the revision moved where a proposal is revised in place.
CREATE OR REPLACE FUNCTION milestone_change(p_milestone uuid, p_title text, p_details text, p_starts_on date, p_ends_on date,
                                 p_amount numeric, OUT outcome text, OUT ask uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); m milestones%ROWTYPE; e engagements%ROWTYPE; other uuid; why text;
        v_title text; v_details text; v_amount numeric;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  ask := NULL;
  SELECT x.* INTO e FROM milestones y JOIN engagements x ON x.id = y.engagement_id
   WHERE y.id = p_milestone AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  why := milestone_fields_refusal(p_title, p_details, p_starts_on, p_ends_on, p_amount);
  IF why IS NOT NULL THEN outcome := why; RETURN; END IF;
  v_title := app_trim(regexp_replace(p_title, '\s+', ' ', 'g'));
  v_details := app_trim(coalesce(p_details, ''));
  v_amount := round(p_amount, 2);
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  SELECT y.* INTO m FROM milestones y WHERE y.id = p_milestone FOR UPDATE;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(other) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, other) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.kind = 'close' AND k.state = 'open') THEN
    outcome := 'closing'; RETURN;
  END IF;
  IF m.state = 'proposed' THEN
    -- Only its proposer revises a proposal; the other side answers it.
    IF m.by_contractor IS DISTINCT FROM (me = e.contractor_id) THEN outcome := 'not_yours'; RETURN; END IF;
  ELSIF m.state = 'active' THEN
    IF EXISTS (SELECT 1 FROM project_asks k WHERE k.milestone_id = m.id AND k.state = 'open') THEN
      outcome := 'open_ask'; RETURN;
    END IF;
  ELSE
    outcome := 'not_active'; RETURN;
  END IF;
  IF (m.title, m.details, m.starts_on, m.ends_on, m.amount) = (v_title, v_details, p_starts_on, p_ends_on, v_amount) THEN
    outcome := 'unchanged'; RETURN;
  END IF;
  IF NOT rate_limit_take('project_ask', me::text, 20, interval '1 hour', 60) THEN outcome := 'rate_limited'; RETURN; END IF;
  IF m.state = 'proposed' THEN
    UPDATE milestones SET title = v_title, details = v_details, starts_on = p_starts_on, ends_on = p_ends_on, amount = v_amount
     WHERE id = m.id;
    SELECT k.id INTO ask FROM project_asks k WHERE k.milestone_id = m.id AND k.state = 'open';
    -- 0487: the proposal's revision moves with it, so an answer to the version before is told `stale`.
    UPDATE project_asks SET revision = revision + 1 WHERE id = ask;
    PERFORM project_ask_tell(ask, 'revised');
    outcome := 'revised';
  ELSE
    INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor, title, details, starts_on, ends_on, amount,
                              was_title, was_details, was_starts_on, was_ends_on, was_amount)
    VALUES (e.id, m.id, 'change', me = e.contractor_id, v_title, v_details, p_starts_on, p_ends_on, v_amount,
            m.title, m.details, m.starts_on, m.ends_on, m.amount)
    RETURNING id INTO ask;
    PERFORM project_ask_tell(ask, 'asked');
    outcome := 'asked';
  END IF;
END $$;
REVOKE ALL ON FUNCTION milestone_change(uuid, text, text, date, date, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION milestone_change(uuid, text, text, date, date, numeric) TO mokawlon_app;

-- project_ask_answer as 0481 installed it, with a fourth argument: the revision the answer saw. A new argument list is a new
-- function, so the old one goes first; with its DEFAULT the three-argument call still resolves, to this one.
DROP FUNCTION project_ask_answer(uuid, boolean, text);
CREATE FUNCTION project_ask_answer(p_ask uuid, p_accept boolean, p_reason text, p_revision integer DEFAULT NULL,
                                   OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); a project_asks%ROWTYPE; e engagements%ROWTYPE; asker uuid; v_reason text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  SELECT x.* INTO e FROM project_asks k JOIN engagements x ON x.id = k.engagement_id
   WHERE k.id = p_ask AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask;
  -- Whoever asked does not answer.
  IF a.by_contractor = (me = e.contractor_id) THEN outcome := 'yours'; RETURN; END IF;
  asker := CASE WHEN a.by_contractor THEN e.contractor_id ELSE e.customer_id END;
  IF NOT p_accept THEN
    v_reason := app_trim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
    IF v_reason = '' THEN outcome := 'reason_required'; RETURN; END IF;
    IF char_length(v_reason) > 280 THEN outcome := 'reason_too_long'; RETURN; END IF;
  END IF;
  PERFORM 1 FROM accounts WHERE id = asker FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  PERFORM 1 FROM milestones y WHERE y.id = a.milestone_id FOR UPDATE;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask FOR UPDATE;
  -- 0487: an ask the hire's end closed is the end's, not an answer's: said as the doors say the end.
  IF a.state = 'ended' THEN outcome := 'not_live'; RETURN; END IF;
  IF a.state <> 'open' THEN outcome := 'not_open'; RETURN; END IF;
  -- 0487: THE VERSION THE ANSWER SAW. A proposal its proposer revised since is not the one this «yes» or «no» was about. NULL (a
  -- caller that names none, as the API did before 0487) is not checked.
  IF p_revision IS NOT NULL AND p_revision IS DISTINCT FROM a.revision THEN outcome := 'stale'; RETURN; END IF;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(asker) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, asker) THEN outcome := 'blocked'; RETURN; END IF;
  IF NOT p_accept THEN
    UPDATE project_asks SET state = 'rejected', reason = v_reason, answered_at = now() WHERE id = a.id;
    IF a.kind = 'add' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id; END IF;
    PERFORM project_ask_tell(a.id, 'rejected');
    outcome := 'rejected'; RETURN;
  END IF;
  CASE a.kind
    WHEN 'add' THEN UPDATE milestones SET state = 'active' WHERE id = a.milestone_id AND state = 'proposed';
    WHEN 'change' THEN
      UPDATE milestones SET title = a.title, details = a.details, starts_on = a.starts_on, ends_on = a.ends_on, amount = a.amount
       WHERE id = a.milestone_id AND state = 'active';
    WHEN 'remove' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id AND state = 'active';
    WHEN 'done' THEN UPDATE milestones SET state = 'done' WHERE id = a.milestone_id AND state = 'active';
    WHEN 'close' THEN
      -- request_complete's three writes (0306), for a close both sides agreed.
      UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
       WHERE id = e.request_id AND status = 'inProgress';
      UPDATE engagements SET completed_at = coalesce(completed_at, now()) WHERE id = e.id AND cancelled_at IS NULL;
      INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
      SELECT e.contractor_id, job_key(e.request_id),
             left(coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                             WHERE rt.request_id = e.request_id ORDER BY rt.ordinal LIMIT 1), 'مشروع'), 200),
             now(), e.id
       WHERE EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
      ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
  END CASE;
  UPDATE project_asks SET state = 'accepted', answered_at = now() WHERE id = a.id;
  PERFORM project_ask_tell(a.id, 'accepted');
  outcome := 'accepted';
END $$;
REVOKE ALL ON FUNCTION project_ask_answer(uuid, boolean, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION project_ask_answer(uuid, boolean, text, integer) TO mokawlon_app;

-- project_ask_withdraw as 0481 installed it, with the same line: an ended ask is not taken back, it ended with the hire.
CREATE OR REPLACE FUNCTION project_ask_withdraw(p_ask uuid, OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); a project_asks%ROWTYPE; e engagements%ROWTYPE; other uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  SELECT x.* INTO e FROM project_asks k JOIN engagements x ON x.id = k.engagement_id
   WHERE k.id = p_ask AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask;
  -- Only whoever asked: to the other side it is not theirs to take back (one answer, as for not there).
  IF a.by_contractor IS DISTINCT FROM (me = e.contractor_id) THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  PERFORM 1 FROM milestones y WHERE y.id = a.milestone_id FOR UPDATE;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask FOR UPDATE;
  -- 0487: an ask the hire's end closed is the end's: said as the doors say the end.
  IF a.state = 'ended' THEN outcome := 'not_live'; RETURN; END IF;
  IF a.state <> 'open' THEN outcome := 'not_open'; RETURN; END IF;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  UPDATE project_asks SET state = 'withdrawn', answered_at = now() WHERE id = a.id;
  IF a.kind = 'add' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id; END IF;
  PERFORM project_ask_tell(a.id, 'withdrawn');
  outcome := 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION project_ask_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION project_ask_withdraw(uuid) TO mokawlon_app;
