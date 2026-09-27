-- منصة مقاولون — a quote remembers that its customer was told (rev, H5-1b-1 F1).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H5-1b.
--
-- 0307's "told already" check asked the INBOX: had this customer a non-system `serviceRequested`
-- notice from this contractor about this project? That asks about a TYPE, not about this filing,
-- and the type has other writers of exactly that shape — the plan's acceptance (0267) and a
-- stage's step to approval (0267, 0268) write `serviceRequested` from the contractor to the
-- customer about the project, and the ETL loads Firebase's notices with their own `type`, the
-- phone's `applicationFiled` among them. Not reachable through today's doors (a plan needs a hire,
-- and a hire needs this quote), but reachable where the ETL loads such a notice for a pair whose
-- quote it did not load: that contractor's first real quote would never be announced. (rev,
-- measured: a plan-shaped notice first, then the first quote → told 0.)
--
-- STORE THE ANSWER, DON'T COMPUTE IT. The quote says whether its customer was told:
-- `applications.customer_told_at`, written by `quote_filed_tells_customer` and by nothing else —
-- the app role holds no INSERT or UPDATE on the new column (applications' writes are granted
-- column by column, and a new column is granted nothing). Exact per quote, a read of the row the
-- door already locks, and no probe of anybody's inbox, so the partial index 0307 added for the
-- probe has no query left and goes: an index nobody issues is write amplification on every
-- notice. Nothing deletes a quote today, so once per quote is once per contractor per project.
--
-- NULL is "this backend never announced it": the ETL's quotes, which the phone announced on
-- Firebase when they were filed. No caller reaches them — core tells a NEW quote only, which an
-- existing row never is — and a future caller that did would tell once, for a quote the customer
-- has already seen. That is written here rather than papered over with a load-time stamp.

-- Up Migration

ALTER TABLE applications ADD COLUMN customer_told_at timestamptz;
COMMENT ON COLUMN applications.customer_told_at IS
  'When the project''s customer was told of this quote (0308) — written by '
  'quote_filed_tells_customer alone. NULL: this backend never announced it (the ETL''s quotes, '
  'announced on Firebase when filed).';

-- 0307's probe of the inbox is gone, and so is the index that served it.
DROP INDEX notifications_quote_told;

CREATE OR REPLACE FUNCTION quote_filed_tells_customer(p_application uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  -- Locked: the answer is written back to this row, and one lock order everywhere (0223) — the
  -- quote, then what it points at.
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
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
  -- ONCE PER QUOTE, FOR EVER (0308): the quote says whether its customer was told. Another door's
  -- notice of the same type about the same pair is not this quote's announcement.
  IF a.customer_told_at IS NOT NULL THEN RETURN 0; END IF;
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
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them. And the answer, kept where the next call reads it.
  GET DIAGNOSTICS told = ROW_COUNT;
  IF told > 0 THEN
    UPDATE applications SET customer_told_at = now() WHERE id = p_application;
  END IF;
  RETURN told;
END $$;

COMMENT ON FUNCTION quote_filed_tells_customer(uuid) IS
  'D13''s new quote tells the project''s customer, with the price when there is one (0307). '
  'Called by core right after the insert, in the save''s savepoint; once per quote for ever, by '
  'the answer the quote keeps (customer_told_at, 0308); only a pending quote; not yours and not '
  'there are one refusal; none from the ETL.';

-- Restated: a function can come back from a replace without its grants (batch 5e), and the event
-- trigger revokes EXECUTE on a replaced function (rev's instrument note, H4g round).
REVOKE ALL ON FUNCTION quote_filed_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_filed_tells_customer(uuid) TO mokawlon_app;
