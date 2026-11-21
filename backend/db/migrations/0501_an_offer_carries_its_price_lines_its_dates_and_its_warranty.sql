-- منصة مقاولون — 0501: an offer says how it is priced (a total, or the sum of its own lines), when the work runs (a start and an end date) and what it guarantees, keeps the price it was sent at, and checks its terms by name in one place.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 20 Nov 2026, first-hand, on the contractor's sheet «تقديم عرض سعر»: «the user has three choices for the price 1-the
-- total price of the project 2-the price as a combination of the milestone , this should be a toggel in the top , both should
-- have pricing details but pricicng details should be added by the contravtors … first section is money second section is the
-- perid the user should pick the staring date and the end date , then the miles stones the milestones should be the name the
-- price and the end date … pricing constraints toggel now remove it»; on 21 Nov, «3-yes» to an optional warranty line; and
-- «the vat is their issue not the app» (nothing here asks for VAT). The plan: .git/mokawlon-2a/phone/PLAN-offer-form.md, §3,
-- §14 (which overrides the rest where they differ) and §15. This is batch S1, the server; the app follows (A1-A3) and keeps
-- working meanwhile, because every new field is optional and an old-shape save is stored as it is today.
--
-- WHAT IS NEW:
--  1. applications.price_mode, 'total' or 'parts'. A total is typed and its lines explain it (lines that do not add up to it are
--     the contractor's to confirm in the sheet, not refused); 'parts' is the sum of its lines (lines_required, lines_mismatch).
--  2. quote_price_lines: the contractor's own lines, a name and an amount each, at most twenty. Written ONLY through
--     quote_price_lines_set (a definer; the app role holds no write on the table), read by the quote's two parties and
--     moderators (the owner, 29 Sep: the customer sees the cost split, a rival never does), and frozen once the quote is hired
--     (trg_quote_price_lines_offer, the milestones' rule from 0040).
--  3. applications.starts_on / ends_on: the period, both or neither (applications_period_both), the end on or after the start
--     (applications_period_order), shorter than ten years (applications_period_length). duration_days FOLLOWS the period
--     (applications_period_days), so every reader of days («الأسرع» and its sort, QuoteSummary, the hire's
--     agreed_duration_days) reads the period's own length, and a price round from an older client, which may still send days,
--     cannot move it away from the dates (the plan's §14.5).
--  4. applications.filed_price: the price as the contractor last SENT it through D13, a filing or an edit that moved the price.
--     A price round moves `price` and never this, so «العرض كما أرسلته» is what was sent and a 'parts' offer's lines keep
--     describing it after a round moved the price (§14.3). NULL (a loaded quote, or one filed before this) reads as the price.
--  5. applications.warranty: one line, at most 120 characters, '' for none (the owner, 21 Nov, «3-yes»; §15).
--  6. proposed_stages.ends_on: a milestone's end date. quote_stages_set takes it as `endsOn`, KEEPS it by the milestone's key
--     when a save leaves it out (the site, paused, re-files the old shape over D13 and must not wipe the app's dates: §14.6),
--     stores the milestones in end-date order, and gives a dated milestone the days it spans for the clients that read days.
--  7. quote_terms_check(quote, dates_changed): every rule that ties the price, the lines, the period and the milestones
--     together, each raised under its own constraint name for core to map to its code, called by core at the end of every
--     save (D13) and every price round (D15), inside their savepoints. Not a deferred trigger: that raises at COMMIT, after
--     core has answered, and the phone would read a 500 instead of its sentence (§14.2).
--  8. The freeze after the hire (trg_applications_hired_terms) holds the new terms too.
--  9. The re-file notice (0376) says the price, «حدّث NAME عرضه: 150,000 ريال», and its quarter-hour dedupe holds only while the
--     price is unchanged, so a price set after a site visit always reaches the customer (§1.4b-12, §14.7).
--
-- NOTHING IS DROPPED OR ERASED (the owner, 17 Sep 2026). materials, vat, vat_rate, valid_days and cost_* stay as they are; the
-- new app stops sending them, and an old quote's cost_* are read as its lines until it is filed again (core).
-- NOT TOLD, as before: the person who acted, anything in ETL mode.
-- COST: the lines and the milestones are read by their keys ((application_id, ordinal); at most twenty and twelve rows), once
-- per save and once per quote read, in the same statement as the quote; the period trigger reads nothing and runs only on a
-- row that has a period.

-- Up Migration

ALTER TABLE applications
  ADD COLUMN price_mode text NOT NULL DEFAULT 'total',
  ADD COLUMN starts_on date,
  ADD COLUMN ends_on date,
  ADD COLUMN filed_price numeric(12,2),
  ADD COLUMN warranty text NOT NULL DEFAULT '',
  ADD CONSTRAINT applications_price_mode CHECK (price_mode IN ('total', 'parts')),
  ADD CONSTRAINT applications_period_both CHECK ((starts_on IS NULL) = (ends_on IS NULL)),
  -- The order and the length say what an unset day means (nothing to compare: applications_period_both holds a half-set
  -- period), so neither lapses unseen.
  ADD CONSTRAINT applications_period_order CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on),
  ADD CONSTRAINT applications_period_length CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on - starts_on < 3650),
  ADD CONSTRAINT applications_filed_price CHECK (filed_price BETWEEN 0 AND 100000000),
  ADD CONSTRAINT applications_warranty_length CHECK (char_length(warranty) <= 120);
COMMENT ON COLUMN applications.price_mode IS
  '0501: how the offer is priced: total (a typed price, its lines explaining it) or parts (the sum of its quote_price_lines).';
COMMENT ON COLUMN applications.starts_on IS
  '0501: the first day of the work as offered (Riyadh days); NULL with ends_on for an offer whose period follows a site visit.';
COMMENT ON COLUMN applications.ends_on IS
  '0501: the last day of the work as offered; duration_days follows the two (applications_period_days).';
COMMENT ON COLUMN applications.filed_price IS
  '0501: the price as the contractor last sent it through D13 (a filing, or an edit that moved the price); a price round moves price, never this. NULL: filed before 0501 or loaded, read as price.';
COMMENT ON COLUMN applications.warranty IS
  '0501: the offer''s warranty in one line (the owner, 21 Nov 2026), at most 120 characters; empty for none.';
-- A new column is granted nothing (0308): core's fileQuote writes these five as the caller, as it writes the rest of the terms.
GRANT INSERT (price_mode, starts_on, ends_on, filed_price, warranty),
      UPDATE (price_mode, starts_on, ends_on, filed_price, warranty) ON applications TO mokawlon_app;

-- (3) duration_days follows the period. Clamped into the column's own range, so a period the CHECKs above refuse is refused
-- under THEIR names (core maps them), never as duration_days'. Not a definer: it reads nothing, and writes only the row it is
-- given. BEFORE triggers fire in name order, so applications_hired_terms ('h' < 'p') has already compared the terms.
CREATE FUNCTION trg_applications_period_days() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.duration_days := least(greatest(NEW.ends_on - NEW.starts_on + 1, 0), 3650);
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_applications_period_days() IS
  '0501: an offer with a period takes its days from it (ends_on - starts_on + 1), whoever writes the row. Fired by applications_period_days.';
REVOKE ALL ON FUNCTION trg_applications_period_days() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER applications_period_days BEFORE INSERT OR UPDATE ON applications
  FOR EACH ROW WHEN (NEW.starts_on IS NOT NULL AND NEW.ends_on IS NOT NULL)
  EXECUTE FUNCTION trg_applications_period_days();

-- (8) The freeze, restated from 0040 with the new terms in both rows. The visit and the negotiation are still not terms.
CREATE OR REPLACE FUNCTION trg_applications_hired_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl()
     AND (NEW.message, NEW.price, NEW.cost_labour, NEW.cost_materials, NEW.cost_equipment,
          NEW.cost_other, NEW.materials, NEW.vat, NEW.vat_rate, NEW.duration_days, NEW.valid_days,
          NEW.price_mode, NEW.starts_on, NEW.ends_on, NEW.filed_price, NEW.warranty)
         IS DISTINCT FROM
         (OLD.message, OLD.price, OLD.cost_labour, OLD.cost_materials, OLD.cost_equipment,
          OLD.cost_other, OLD.materials, OLD.vat, OLD.vat_rate, OLD.duration_days, OLD.valid_days,
          OLD.price_mode, OLD.starts_on, OLD.ends_on, OLD.filed_price, OLD.warranty) THEN
    RAISE EXCEPTION 'a hired quote is the deal that was agreed, and its terms no longer change'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- (2) The contractor's price lines. Keyed by the quote and the line's place, which is also the index the foreign key's
-- referencing side needs and the order every reader asks for.
CREATE TABLE quote_price_lines (
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal        smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 20),
  label          text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  amount         numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  PRIMARY KEY (application_id, ordinal)
);
COMMENT ON TABLE quote_price_lines IS
  '0501: an offer''s price lines as its contractor wrote them (a name and an amount each, at most twenty), in their order. Written only by quote_price_lines_set; read by the quote''s contractor, its project''s customer and moderators; frozen once the quote is hired.';
ALTER TABLE quote_price_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON quote_price_lines FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON quote_price_lines TO mokawlon_app;
-- The audience of the quote itself (applications_read), as proposed_stages' policies have it (0190): a rival's offer on the
-- same project is not one the policy lets the rival see, so its lines are not either.
CREATE POLICY quote_price_lines_party ON quote_price_lines FOR SELECT
  USING (EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                  WHERE a.id = quote_price_lines.application_id
                    AND (a.contractor_id = app_account_id() OR q.customer_id = app_account_id())));
CREATE POLICY quote_price_lines_moderator ON quote_price_lines FOR SELECT
  USING (app_is_moderator());

-- The lines are the contractor's offer, and once hired they are part of the deal: the milestones' two guards (0040), for a
-- table only the door writes, so a second writer added later meets the same rule. A parent that is already gone is a cascade
-- from its own deletion, which is allowed to finish.
CREATE FUNCTION trg_quote_price_lines_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl() THEN
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.id IN (OLD.application_id, NEW.application_id)
                  AND a.contractor_id IS DISTINCT FROM app_account_id()) THEN
      RAISE EXCEPTION 'a quote''s price lines are the contractor''s offer' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status = 'approved'
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a hired quote''s price lines are part of the deal that was agreed, and no longer change'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
COMMENT ON FUNCTION trg_quote_price_lines_offer() IS
  '0501: only the quote''s contractor writes its price lines, and nobody once it is hired (the milestones'' rule, 0040). Fired by quote_price_lines_offer.';
REVOKE ALL ON FUNCTION trg_quote_price_lines_offer() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER quote_price_lines_offer BEFORE INSERT OR UPDATE OR DELETE ON quote_price_lines
  FOR EACH ROW EXECUTE FUNCTION trg_quote_price_lines_offer();

-- The door. 0303's shape: keyed by the project, the caller's own quote found and locked, the whole list replaced in order.
-- Refused by name:
--   unknown            no quote of the caller's on that project
--   already_approved   a hired quote's lines are the deal
--   not_undecided      only an undecided quote's terms change (D13 puts a rejected or withdrawn quote back first)
--   too_many_lines     more than twenty
--   line_unnamed       a line whose name is blank by either client's trim (app_trim, 0339)
--   line_amount        an amount at or below zero (after rounding to the halala) or above 100,000,000
-- The route's schema says the shape and the lengths first; the door says them again, because it is the door.
CREATE FUNCTION quote_price_lines_set(p_request_id uuid, p_lines jsonb, OUT outcome text, OUT lines integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); quote_id uuid; quote_status application_status;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'a project id and a list of price lines are required' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object'
                 OR jsonb_typeof(e.v->'label') IS DISTINCT FROM 'string'
                 OR jsonb_typeof(e.v->'amount') IS DISTINCT FROM 'number'
                 OR char_length(app_trim(e.v->>'label')) > 60) THEN
    RAISE EXCEPTION 'each price line is an object with a name of at most 60 characters and an amount' USING ERRCODE = '22023';
  END IF;
  lines := 0;
  IF jsonb_array_length(p_lines) > 20 THEN outcome := 'too_many_lines'; RETURN; END IF;
  -- The caller's own quote on this project, locked: two saves of one quote queue rather than interleave their lines.
  SELECT id, status INTO quote_id, quote_status
    FROM applications WHERE request_id = p_request_id AND contractor_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF quote_status = 'approved' THEN outcome := 'already_approved'; RETURN; END IF;
  IF quote_status <> 'pending' THEN outcome := 'not_undecided'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) AS e(v) WHERE app_trim(e.v->>'label') = '') THEN
    outcome := 'line_unnamed'; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) AS e(v)
              WHERE round((e.v->>'amount')::numeric, 2) <= 0 OR (e.v->>'amount')::numeric > 100000000) THEN
    outcome := 'line_amount'; RETURN;
  END IF;

  DELETE FROM quote_price_lines WHERE application_id = quote_id;
  INSERT INTO quote_price_lines (application_id, ordinal, label, amount)
  SELECT quote_id, w.n::smallint, app_trim(w.v->>'label'), round((w.v->>'amount')::numeric, 2)
    FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS w(v, n);
  GET DIAGNOSTICS lines = ROW_COUNT;
  outcome := 'set';
END $$;
COMMENT ON FUNCTION quote_price_lines_set(uuid, jsonb) IS
  '0501: the caller''s own undecided quote on a project takes its price lines as sent, in order, replacing the old ones (unknown, already_approved, not_undecided, too_many_lines, line_unnamed, line_amount). Called by core''s fileQuote.';
REVOKE ALL ON FUNCTION quote_price_lines_set(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_price_lines_set(uuid, jsonb) TO mokawlon_app;

-- (6) A milestone's end date.
ALTER TABLE proposed_stages ADD COLUMN ends_on date;
COMMENT ON COLUMN proposed_stages.ends_on IS
  '0501: the milestone''s last day as offered; each runs from the day after the one before it ends (the first from the offer''s starts_on). NULL: a milestone of the old shape, with days and no date. Written by quote_stages_set alone.';

-- 0303's door, restated with the end date. Unchanged: the shape, the twelve, the keys, the caller's own undecided quote, the
-- whole list replaced. New: `endsOn` ('YYYY-MM-DD' or null) per milestone; left out, the milestone keeps the end date it had
-- under the same key; the list is stored in end-date order (the old shape, all undated, keeps the order it was sent in); and a
-- dated milestone is given the days it spans, from the day after the one before it (the first from the offer's start), so a
-- client that reads days reads the dates' own length.
CREATE OR REPLACE FUNCTION quote_stages_set(p_request_id uuid, p_stages jsonb, OUT outcome text, OUT stages integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); quote_id uuid; quote_status application_status; want int; had jsonb; first_day date;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_stages IS NULL OR jsonb_typeof(p_stages) <> 'array' THEN
    RAISE EXCEPTION 'a project id and a list of milestones are required' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stages) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object'
                 OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                 OR jsonb_typeof(e.v->'title') IS DISTINCT FROM 'string'
                 OR (e.v ? 'amount' AND jsonb_typeof(e.v->'amount') <> 'number')
                 OR (e.v ? 'durationDays' AND jsonb_typeof(e.v->'durationDays') <> 'number')
                 OR (e.v ? 'note' AND jsonb_typeof(e.v->'note') <> 'string')
                 OR (e.v ? 'endsOn' AND jsonb_typeof(e.v->'endsOn') NOT IN ('string', 'null'))
                 OR (jsonb_typeof(e.v->'endsOn') = 'string' AND (e.v->>'endsOn') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) THEN
    RAISE EXCEPTION 'each milestone is an object with a key and a title, and an end date is a day' USING ERRCODE = '22023';
  END IF;
  stages := 0;
  want := jsonb_array_length(p_stages);
  IF want > 12 THEN outcome := 'too_many_stages'; RETURN; END IF;
  SELECT id, status, starts_on INTO quote_id, quote_status, first_day
    FROM applications WHERE request_id = p_request_id AND contractor_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF quote_status = 'approved' THEN outcome := 'already_approved'; RETURN; END IF;
  IF quote_status <> 'pending' THEN outcome := 'not_undecided'; RETURN; END IF;
  IF (SELECT count(DISTINCT e.v->>'stageKey') FROM jsonb_array_elements(p_stages) AS e(v)) <> want THEN
    outcome := 'duplicate_stage'; RETURN;
  END IF;

  SELECT coalesce(jsonb_object_agg(stage_key, ends_on), '{}'::jsonb) INTO had
    FROM proposed_stages WHERE application_id = quote_id AND ends_on IS NOT NULL;
  DELETE FROM proposed_stages WHERE application_id = quote_id;
  INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
  SELECT quote_id, (row_number() OVER w)::smallint, d.v->>'stageKey', d.v->>'title',
         coalesce((d.v->>'amount')::numeric, 0),
         CASE WHEN d.ends_on IS NULL THEN coalesce((d.v->>'durationDays')::smallint, 0)
              ELSE least(greatest(d.ends_on - coalesce(lag(d.ends_on) OVER w, first_day - 1, d.ends_on), 0), 3650)::smallint END,
         coalesce(d.v->>'note', ''), d.ends_on
    FROM (SELECT x.v, x.n,
                 CASE WHEN x.v ? 'endsOn' THEN (x.v->>'endsOn')::date ELSE (had->>(x.v->>'stageKey'))::date END AS ends_on
            FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS x(v, n)) d
  WINDOW w AS (ORDER BY d.ends_on NULLS LAST, d.n);
  GET DIAGNOSTICS stages = ROW_COUNT;
  outcome := 'set';
END $$;
-- Restated: the event trigger (bootstrap.sql) takes every grant off a definer it sees created or replaced.
REVOKE ALL ON FUNCTION quote_stages_set(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_stages_set(uuid, jsonb) TO mokawlon_app;

-- (7) The terms, checked together. As the CALLER (no definer): it reads the quote, its lines and its milestones through their
-- policies, so it answers only a party to the quote, and a stranger's call finds no quote. Each refusal has its own constraint
-- name, which core maps to a code with a sentence in both clients (§2 of the plan):
--   lines_required        a 'parts' price with no line
--   lines_mismatch        a 'parts' price whose lines do not add up to it as sent (filed_price, else price)
--   total_required        a 'total' price with lines and no total
--   start_in_past         a start date before today in Riyadh, asked only when this save set or moved the dates, so an offer
--                         whose work should have started can still be edited (§14.9)
--   start_too_far         a start more than a year ahead, so the dates a hire seeds stay inside the chat doors' limits (§14.11)
--   stages_undated        an offer with a period whose milestones are not all dated (§14.4)
--   period_required       dated milestones on an offer with no period, or no price (the sheet: «حدد السعر والمدة لتبقى المراحل،
--                         أو احذفها»)
--   stage_unpriced        a dated milestone with no amount
--   stage_outside_period  a dated milestone ending before the start or after the end
--   stage_same_end        two dated milestones ending on the same day
--   stages_mismatch       dated milestones that do not add up to the price (the owner: «milestones should eqlau the total»;
--                         refused, not asked). The old shape keeps its own rule, in core (0489).
CREATE FUNCTION quote_terms_check(p_application uuid, p_dates_changed boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a applications%ROWTYPE; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  n_lines int; sum_lines numeric; n_st int; n_dated int; n_ends int; sum_st numeric;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'checking needs a quote' USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT count(*), coalesce(sum(amount), 0) INTO n_lines, sum_lines FROM quote_price_lines WHERE application_id = a.id;
  SELECT count(*), count(ends_on), count(DISTINCT ends_on), coalesce(sum(amount), 0) INTO n_st, n_dated, n_ends, sum_st
    FROM proposed_stages WHERE application_id = a.id;

  IF a.price_mode = 'parts' AND n_lines = 0 THEN
    RAISE EXCEPTION 'a price in parts needs at least one priced line' USING ERRCODE = '23514', CONSTRAINT = 'lines_required';
  END IF;
  IF a.price_mode = 'parts' AND sum_lines <> coalesce(a.filed_price, a.price) THEN
    RAISE EXCEPTION 'the lines add up to % and the price in parts is %', sum_lines, coalesce(a.filed_price, a.price)
      USING ERRCODE = '23514', CONSTRAINT = 'lines_mismatch';
  END IF;
  IF a.price_mode = 'total' AND n_lines > 0 AND a.price <= 0 THEN
    RAISE EXCEPTION 'lines explain a total, and there is no total' USING ERRCODE = '23514', CONSTRAINT = 'total_required';
  END IF;

  IF p_dates_changed AND a.starts_on IS NOT NULL THEN
    IF a.starts_on < today THEN
      RAISE EXCEPTION 'the start date % has passed', a.starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_in_past';
    END IF;
    IF a.starts_on > (today + interval '1 year')::date THEN
      RAISE EXCEPTION 'the start date % is more than a year ahead', a.starts_on
        USING ERRCODE = '23514', CONSTRAINT = 'start_too_far';
    END IF;
  END IF;

  IF n_st > 0 AND a.starts_on IS NOT NULL AND n_dated < n_st THEN
    RAISE EXCEPTION 'an offer with a period dates every milestone' USING ERRCODE = '23514', CONSTRAINT = 'stages_undated';
  END IF;
  IF n_dated > 0 THEN
    IF a.starts_on IS NULL OR a.price <= 0 THEN
      RAISE EXCEPTION 'dated milestones divide a price and a period, and the offer has not both'
        USING ERRCODE = '23514', CONSTRAINT = 'period_required';
    END IF;
    IF EXISTS (SELECT 1 FROM proposed_stages s WHERE s.application_id = a.id AND s.amount <= 0) THEN
      RAISE EXCEPTION 'every milestone has a price' USING ERRCODE = '23514', CONSTRAINT = 'stage_unpriced';
    END IF;
    IF EXISTS (SELECT 1 FROM proposed_stages s
                WHERE s.application_id = a.id AND (s.ends_on < a.starts_on OR s.ends_on > a.ends_on)) THEN
      RAISE EXCEPTION 'a milestone ends outside the period' USING ERRCODE = '23514', CONSTRAINT = 'stage_outside_period';
    END IF;
    IF n_ends < n_dated THEN
      RAISE EXCEPTION 'two milestones end on the same day' USING ERRCODE = '23514', CONSTRAINT = 'stage_same_end';
    END IF;
    IF sum_st <> a.price THEN
      RAISE EXCEPTION 'the milestones add up to % and the price is %', sum_st, a.price
        USING ERRCODE = '23514', CONSTRAINT = 'stages_mismatch';
    END IF;
  END IF;
END $$;
COMMENT ON FUNCTION quote_terms_check(uuid, boolean) IS
  '0501: the rules that tie an offer''s price, lines, period and milestones together, each raised under its own constraint (lines_required, lines_mismatch, total_required, start_in_past, start_too_far, stages_undated, period_required, stage_unpriced, stage_outside_period, stage_same_end, stages_mismatch). Called by core at the end of D13 and D15, inside their savepoints. Runs as the caller.';
REVOKE ALL ON FUNCTION quote_terms_check(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_terms_check(uuid, boolean) TO mokawlon_app;

-- (9) The re-file notice, with the price and the price before the save. DROPPED and made again, because its arguments change;
-- the new one's second argument defaults, so a caller that sends the quote alone (an API from before this, for the moments a
-- deploy runs it against this schema) resolves to it, and is told as before: deduped, the price now in the words.
DROP FUNCTION quote_refiled_tells_customer(uuid);
CREATE FUNCTION quote_refiled_tells_customer(p_application uuid, p_price_before numeric DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int; moved boolean;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote' USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for not-yours and not-there (0257).
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- Only a quote that stands is announced as changed: core calls this right after a re-file left it undecided.
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as changed' USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  moved := p_price_before IS NOT NULL AND p_price_before IS DISTINCT FROM a.price;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'applicationUpdate', 'تم تحديث عرض سعر على مشروعك',
         CASE WHEN a.price > 0
              THEN 'حدّث ' || my_name || ' عرضه: ' || to_char(round(a.price), 'FM999,999,999,999') || ' ريال'
              ELSE 'حدّث ' || my_name || ' عرضه على مشروعك.' END,
         'request', a.request_id, me, false
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me
     AND (moved OR NOT EXISTS (SELECT 1 FROM notifications n
                                WHERE n.account_id = r.customer_id AND n.actor_id = me
                                  AND n.title = 'تم تحديث عرض سعر على مشروعك'
                                  AND n.target_id = a.request_id AND n.created_at > now() - interval '15 minutes'));
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION quote_refiled_tells_customer(uuid, numeric) IS
  'NOTIFY-ALL B1 (0376, 0501): a re-filed quote tells its customer, with its price when it has one; once a quarter hour per quote while the price stays as it was (p_price_before), every time it moves. Called by core''s fileQuote.';
REVOKE ALL ON FUNCTION quote_refiled_tells_customer(uuid, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_refiled_tells_customer(uuid, numeric) TO mokawlon_app;
