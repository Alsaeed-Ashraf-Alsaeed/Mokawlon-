-- منصة مقاولون — a quote tells its customer: when it is filed, and when it is taken back (H5-1b-1).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H5-1b.
--
-- Two more duties the phone did and the API cannot, in 0299's and 0300's family. On Firebase, the
-- users cubit wrote `NotificationEvents.applicationFiled` into the customer's inbox after a NEW
-- quote — never after a re-file — and `withdrawOfferFromCubit` wrote
-- `NotificationEvents.offerWithdrawn` after every withdrawal. Through D13 and D14 neither write has
-- anywhere to live: a client does not write another account's inbox, and neither the insert core
-- makes nor `application_withdraw` (0257) tells anybody. So an API build would put a price in
-- front of a customer who is never told it arrived, and take one away while they are deciding.
--
-- A NEW QUOTE is core's own INSERT, not a door's, so its notice is a door of its own, called by
-- core right after the insert and inside the save's savepoint — a milestone list the save refuses
-- rolls the notice back with the quote:
--
--   quote_filed_tells_customer — the caller's pending quote, told to the project's customer ONCE
--   PER CONTRACTOR PER PROJECT, FOR EVER: the check is one probe of notifications_quote_told. Core
--   calls it for a new quote only, as the phone did; the once-for-ever check is what keeps any
--   other caller — a re-file, a retry — from saying «عرض جديد» twice. A quote withdrawn and filed
--   again is not new: its customer was told of the withdrawal and is not told that the same
--   contractor's quote is back, which is the phone's rule, kept.
--
-- A WITHDRAWAL IS A DOOR ALREADY, and its body is not pinned (0248's family pin is the four
-- listing-shaped withdrawals, not a quote's), so its notice is written INSIDE it, where it happens
-- once per withdrawal by construction. And the withdrawal gets a budget, for 0301's reason: every
-- withdrawal is told — coalescing a state flip inside a window leaves the customer's latest notice
-- contradicting the quote — so the withdrawals themselves are bounded. A withdrawal needs a
-- pending quote, a pending quote after a withdrawal needs a re-file, and nothing bounded the
-- cycle: withdraw, re-file, withdraw filled the customer's inbox one row per turn. Pushes are
-- capped by push_quota_take; inbox rows are not. So `rate_limit_take` keyed by the quote, four an
-- hour and twelve a day, refused by name (`withdraw_limit`), charged only for a withdrawal that
-- happens and before anything is written. Taking a quote back by mistake and filing it again
-- always fits.
--
-- THE WITHDRAWAL'S BODY IS 0257'S, TRANSFORMED RATHER THAN RETYPED: two blocks inserted — the
-- budget before the UPDATE, the notice after it — and the test strips exactly those blocks from
-- the installed body and compares what is left with 0257's text, so a restatement cannot quietly
-- lose the ownership check or the pending check.
--
-- Both re-derive the actor, and "not yours" and "not there" are one refusal (`quote_is_yours`,
-- 0257), so neither can be pointed at a stranger's quote. Neither tells anybody during the ETL's
-- load. A customer who blocked the contractor still gets the inbox row, as every door's notice
-- does (0259–0300); the push worker drops the push for a blocked pair.

-- Up Migration

-- The "told already" check of `quote_filed_tells_customer` — account_id = the customer,
-- target_id = the project, actor_id = the contractor, over type = 'serviceRequested' AND NOT
-- by_system. One probe per new quote.
CREATE INDEX notifications_quote_told ON notifications (account_id, target_id, actor_id)
  WHERE type = 'serviceRequested' AND NOT by_system;

CREATE FUNCTION quote_filed_tells_customer(p_application uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application;
  -- ONE ANSWER for not-yours and not-there (0257).
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- Only a quote that stands is announced as filed. Unreachable from core, which calls this right
  -- after the insert; refused by name so a future caller cannot announce a quote that was taken
  -- back or decided.
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as filed'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.applicationFiled`, to the project's customer: the price when there is one,
  -- rounded and grouped as the phone printed it («420,000 ريال»), else the invitation to look.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'serviceRequested', 'عرض جديد على طلبك',
         CASE WHEN a.price > 0
              THEN my_name || ' قدّم عرضًا بـ ' || to_char(round(a.price), 'FM999,999,999,999') || ' ريال على طلبك'
              ELSE my_name || ' قدّم عرضًا على طلبك، اطّلع عليه الآن' END,
         'request', a.request_id, me, false
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.target_id = a.request_id
                        AND n.actor_id = me AND n.type = 'serviceRequested' AND NOT n.by_system);
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

COMMENT ON FUNCTION quote_filed_tells_customer(uuid) IS
  'D13''s new quote tells the project''s customer, with the price when there is one (0307). '
  'Called by core right after the insert, in the save''s savepoint; once per contractor per '
  'project for ever; only a pending quote; not yours and not there are one refusal; none from '
  'the ETL.';

CREATE OR REPLACE FUNCTION application_withdraw(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'withdrawing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote can be withdrawn'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  -- THE WITHDRAWAL BUDGET (0307): four an hour and twelve a day per quote, charged only for a
  -- withdrawal that happens — a decided quote is refused just above — and before anything is
  -- written, so a refused withdrawal changes nothing and tells nobody. Every withdrawal that does
  -- happen is told, so the cycle of withdraw and re-file is what is bounded (0301's reasoning).
  IF NOT app_is_etl() AND NOT rate_limit_take('quote_withdraw', p_application::text, 4, interval '1 hour', 12) THEN
    RAISE EXCEPTION 'this quote was withdrawn too often; try again later'
      USING ERRCODE = '54000', CONSTRAINT = 'withdraw_limit';
  END IF;
  UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = p_application;
  -- `NotificationEvents.offerWithdrawn`, to the project's customer, every withdrawal (0307): the
  -- customer may have been about to accept this price. None from the ETL.
  IF app_is_etl() THEN RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'applicationUpdate', 'تم سحب أحد العروض',
         'سحب ' || coalesce(nullif(btrim(c.name), ''), 'أحد المستخدمين') || ' عرضه على طلبك',
         'request', a.request_id, a.contractor_id, false
    FROM requests r JOIN accounts c ON c.id = a.contractor_id
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> a.contractor_id;
END $$;

COMMENT ON FUNCTION application_withdraw(uuid) IS
  'D14: the contractor takes back their own undecided quote (0257), within a budget of four an '
  'hour and twelve a day per quote, and the project''s customer is told of every withdrawal '
  '(0307). Not yours and not there are one refusal; none budgeted or told from the ETL.';

REVOKE ALL ON FUNCTION quote_filed_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_filed_tells_customer(uuid) TO mokawlon_app;
-- Restated: a function can come back from a replace without its grants (batch 5e), and the event
-- trigger revokes EXECUTE on a replaced function (rev's instrument note, H4g round).
REVOKE ALL ON FUNCTION application_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_withdraw(uuid) TO mokawlon_app;
