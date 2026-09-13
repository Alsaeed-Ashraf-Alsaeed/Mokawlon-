-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The core marketplace entity: a customer's project brief, and the quotes
-- contractors answer it with.
--
-- Column marks as before: [doc] exists in the document, [derived] computed
-- from one that does, [new] capacity with nowhere to live today.
--
-- ## What this replaces
--
-- `users/{phone}/askedServices/{date}` and its `applications` subcollection,
-- both browsed through collection-group queries. `webapp/src/lib/data/requests.ts:19`
-- states the cost of that arrangement: "firestore.indexes.json has NO composite
-- index on askedServices. Every filter below therefore runs in memory" — so the
-- board walks up to `MAX_SCANS = 6` underlying pages, discarding rows that do
-- not match the trade or the city, to fill one page of results.
--
-- Here trade and city are columns with an index, and the board is one query.
--
-- ## The document id was a timestamp
--
-- `askedServices/{date}` keys on `DateTime.now().toString()`, which is also the
-- sort key the app has always ordered by, and which reaches the site's URLs as
-- `/requests/2026-09-04%2009%3A15%3A22.418000`. `legacy_key` keeps it — for the
-- 301 and for the ETL's joins — and `slug` replaces it.

-- Up Migration

-- ---------------------------------------------------------------------------
-- requests  (askedServices)
-- ---------------------------------------------------------------------------
CREATE TABLE requests (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  -- [doc] The parent path: `users/{customerPhone}/askedServices/{date}`.
  customer_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- [derived] The public URL. Replaces a path carrying a phone and a timestamp
  -- with spaces and microseconds in it.
  slug             text NOT NULL UNIQUE
                     CHECK (length(slug) BETWEEN 1 AND 120 AND slug !~ '[/[:space:]]'),
  -- [doc] The document id, kept: it is the ETL's join key, the 301's source,
  -- and the id `jobsDone` and `hires.serviceDates` both refer to.
  legacy_key       text,

  -- [doc] serviceDetails, 4000 (firestore.rules:1044)
  details          text NOT NULL DEFAULT '' CHECK (length(details) <= 4000),
  -- [derived] `location` is a city name matched against the catalogue; NULL
  -- means it did not resolve, and `location_raw` keeps what was stored.
  city_id          smallint REFERENCES cities,
  region_id        smallint REFERENCES regions,
  district_id      int,
  location_raw     text CHECK (location_raw IS NULL OR length(location_raw) <= 60),
  -- [doc] locationUrl, 500 — a maps link the customer pasted.
  location_url     text NOT NULL DEFAULT '' CHECK (length(location_url) <= 500),
  -- [new] The pin itself. A request has a maps URL and no coordinates, so the
  -- board cannot show one on a map and a contractor cannot filter by distance.
  location         point CHECK (location IS NULL OR
                     (location[1] BETWEEN 15 AND 33 AND location[0] BETWEEN 34 AND 56)),

  -- [doc] projectType / contractScope, 40 each, both from the catalogue.
  project_type_key text REFERENCES project_types,
  contract_scope   text REFERENCES project_scopes,
  -- [doc] specs, ≤50 keys (isBoundedMap('specs', 50)). The per-type answers.
  specs            jsonb NOT NULL DEFAULT '{}'
                     CHECK (jsonb_typeof(specs) = 'object' AND jsonb_key_count(specs) <= 50),

  -- [doc] budgetMin / budgetMax, 0..100,000,000 (isNumberInRange)
  budget_min       numeric(12,2) NOT NULL DEFAULT 0 CHECK (budget_min BETWEEN 0 AND 100000000),
  budget_max       numeric(12,2) NOT NULL DEFAULT 0 CHECK (budget_max BETWEEN 0 AND 100000000),
  -- [doc] isUrgent
  is_urgent        boolean NOT NULL DEFAULT false,

  -- [doc] status. `isOpen` is deliberately not a column: it is a getter in the
  -- Dart today (`status.isPublished`) and was a stored boolean before that —
  -- which is why `backend/tools/backfill_asked_service_status.js` exists at all. Two
  -- representations of one fact is what made a server-side filter hide the
  -- entire production backlog: `where('isOpen', == true)` does not match a
  -- document that LACKS the field, so such a row was not `false`, it was
  -- invisible.
  status           request_status NOT NULL DEFAULT 'pending',
  -- [doc] reviewNote / reviewedAt. Server-owned; the moderator's words.
  review_note      text NOT NULL DEFAULT '' CHECK (length(review_note) <= 500),
  reviewed_at      timestamptz,
  -- [new] Which moderator. The document records the decision and not who made
  -- it, and `REGA_COMPLIANCE.md:144` is explicit that an audit trail the
  -- audited party maintains is not evidence.
  reviewed_by      uuid REFERENCES accounts ON DELETE SET NULL,
  reject_reason_ordinal smallint,

  -- [doc] completedAt
  completed_at     timestamptz,
  -- [doc] applicationsCount — maintained by trigger below, never counted.
  applications_count int NOT NULL DEFAULT 0 CHECK (applications_count >= 0),

  -- [doc] `date`, the document id, parsed. `published_at` is when it reached
  -- the board, which is a different moment from when it was written and the one
  -- the board actually orders by.
  posted_at        timestamptz NOT NULL DEFAULT now(),
  -- [new] Arrival, not history. `posted_at` is the Firestore date for every
  -- migrated request, so the restore drill's bound on the target — "did this
  -- restore bring back rows that did not exist at the instant I asked for" —
  -- cannot be asked of it. See `row_arrival()` in 0001. Both tables carry it
  -- because the drill unions them: one table can be quiet across the window and
  -- prove nothing, which is why there are two.
  row_created_at   timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text,
  published_at     timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- [new] Soft delete, so an application that referenced it still resolves.
  deleted_at       timestamptz,

  search           tsvector GENERATED ALWAYS AS
                     (to_tsvector('simple', ar_fold(details))) STORED,

  FOREIGN KEY (city_id, region_id) REFERENCES cities (id, region_id),
  FOREIGN KEY (district_id, city_id) REFERENCES districts (id, city_id),
  CHECK (city_id IS NULL OR location_raw IS NULL),
  CHECK (budget_max = 0 OR budget_min = 0 OR budget_max >= budget_min),
  CHECK (status <> 'completed' OR completed_at IS NOT NULL),
  CHECK (status <> 'rejected'  OR reviewed_at IS NOT NULL),
  -- A request cannot be on the board without a moment it got there.
  CHECK (status NOT IN ('open', 'inProgress', 'completed') OR published_at IS NOT NULL),
  UNIQUE (customer_id, legacy_key)
);

-- The board: open requests, newest first, optionally narrowed by city or by
-- project type. Partial on `status = 'open'` so the index holds only what the
-- board can return — pending, rejected, closed and completed rows accumulate
-- forever and none of them is ever shown. Every one ends in `id`, because
-- keyset pagination reads `WHERE (published_at, id) < ($1, $2)` and two
-- requests posted in the same millisecond would otherwise skip a row.
CREATE INDEX requests_board      ON requests (published_at DESC, id)
  WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX requests_board_city ON requests (city_id, published_at DESC, id)
  WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX requests_board_type ON requests (project_type_key, published_at DESC, id)
  WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX requests_board_urgent ON requests (published_at DESC, id)
  WHERE status = 'open' AND is_urgent AND deleted_at IS NULL;
-- The moderation queue, oldest first: a request waiting longest is reviewed next.
CREATE INDEX requests_queue    ON requests (posted_at, id) WHERE status = 'pending';
CREATE INDEX requests_customer ON requests (customer_id, posted_at DESC, id);
CREATE INDEX requests_reviewer ON requests (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX requests_search   ON requests USING gin (search);
CREATE INDEX requests_specs    ON requests USING gin (specs jsonb_path_ops);
CREATE INDEX requests_geo      ON requests USING gist (location)
  WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX requests_unresolved_city ON requests (location_raw)
  WHERE city_id IS NULL AND location_raw IS NOT NULL;

CREATE TRIGGER requests_touch BEFORE UPDATE ON requests
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `location_raw` is hidden from analytics for the reason `0020` gives: the
-- free-text location field in production contains phone numbers and values in
-- the national-ID shape, and this is a repair column for an operator rather
-- than an analytics dimension.
SELECT app_hide_cols('requests', 'mokawlon_ro'::regrole, ARRAY['location_raw']);

SELECT app_lock_cols('requests', ARRAY[
  'id', 'customer_id', 'slug', 'legacy_key', 'legacy_date_text', 'posted_at',
  'row_created_at',
  'status', 'review_note', 'reviewed_at', 'reviewed_by', 'reject_reason_ordinal',
  'published_at', 'completed_at', 'applications_count', 'deleted_at'],
  ARRAY['id', 'customer_id', 'slug']::text[]);

CREATE TRIGGER requests_row_arrival BEFORE INSERT OR UPDATE ON requests
  FOR EACH ROW EXECUTE FUNCTION row_arrival();

-- The trades wanted, capped at five: MAX_TRADES_PER_PROJECT in
-- `backend/functions/index.js:1187`, which is also why the fan-out ran at most five
-- `array-contains` queries. One join replaces all five.
CREATE TABLE request_trades (
  request_id uuid     NOT NULL REFERENCES requests ON DELETE CASCADE,
  trade_id   smallint NOT NULL REFERENCES trades,
  ordinal    smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 5),
  PRIMARY KEY (request_id, trade_id),
  UNIQUE (request_id, ordinal) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX request_trades_by_trade ON request_trades (trade_id, request_id);

-- [doc] images and inspirationImages, six each. Two lists rather than one,
-- deliberately: `images` is the state of the site as it stands and
-- `inspirationImages` is what the customer would like it to look like, and a
-- contractor has to be able to tell which is which.
CREATE TABLE request_photos (
  request_id uuid     NOT NULL REFERENCES requests ON DELETE CASCADE,
  kind       request_photo_kind NOT NULL,
  ordinal    smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 6),
  url        text     NOT NULL CHECK (length(url) BETWEEN 1 AND 800),
  PRIMARY KEY (request_id, kind, ordinal)
);

-- ---------------------------------------------------------------------------
-- applications  (the quotes)
-- ---------------------------------------------------------------------------
-- `applications/{contractorPhone}` — the document id was the contractor, which
-- is the uniqueness constraint "one quote per contractor per request" wearing a
-- path. Here it is a UNIQUE.
CREATE TABLE applications (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  request_id     uuid NOT NULL REFERENCES requests ON DELETE CASCADE,
  contractor_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,

  -- [doc] message, 1000
  message        text NOT NULL DEFAULT '' CHECK (length(message) <= 1000),
  -- [doc] price, and the four-way breakdown beneath it.
  price          numeric(12,2) NOT NULL DEFAULT 0 CHECK (price BETWEEN 0 AND 100000000),
  cost_labour    numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_labour BETWEEN 0 AND 100000000),
  cost_materials numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_materials BETWEEN 0 AND 100000000),
  cost_equipment numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_equipment BETWEEN 0 AND 100000000),
  cost_other     numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_other BETWEEN 0 AND 100000000),
  -- [doc] materials / vat / vatRate. Two enums that look like one and are not:
  -- materials reads included-or-excluded and VAT excluded-or-included, in that
  -- order, because that is the order each question is asked in.
  materials      quote_materials NOT NULL DEFAULT 'unspecified',
  vat            quote_vat       NOT NULL DEFAULT 'unspecified',
  vat_rate       numeric(4,2) NOT NULL DEFAULT 0 CHECK (vat_rate BETWEEN 0 AND 15),
  -- [doc] durationDays / validDays — how long the work takes, how long the
  -- price stands.
  duration_days  smallint NOT NULL DEFAULT 0 CHECK (duration_days BETWEEN 0 AND 3650),
  valid_days     smallint NOT NULL DEFAULT 0 CHECK (valid_days BETWEEN 0 AND 3650),

  -- [doc] The site visit. `none` is a state, not a null: no visit proposed is
  -- a different answer from one proposed and declined.
  visit_at          timestamptz,
  visit_status      visit_status NOT NULL DEFAULT 'none',
  visit_proposed_by uuid REFERENCES accounts ON DELETE SET NULL,

  -- [doc] status / negotiation
  status         application_status NOT NULL DEFAULT 'pending',
  negotiation    negotiation_status NOT NULL DEFAULT 'none',
  -- [derived] `date`, the moment the quote was filed.
  filed_at       timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text,
  -- [new] When it was decided, which the document never recorded — it changed
  -- `status` and kept no moment, so "how long did the customer take" has no
  -- answer today.
  decided_at     timestamptz,
  withdrawn_at   timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT now(),

  -- One quote per contractor per request: the document id, as a constraint.
  UNIQUE (request_id, contractor_id),
  -- Either party may propose a visit — the customer suggesting a time and the
  -- contractor suggesting one are both real — so there is no rule here to
  -- write. What was here was `... OR true`, which reads in `\d applications`
  -- as a live constraint and enforces nothing.
  CHECK (visit_status = 'none' OR visit_at IS NOT NULL),
  CHECK (status <> 'withdrawn' OR withdrawn_at IS NOT NULL),
  CHECK (status NOT IN ('approved', 'rejected') OR decided_at IS NOT NULL)
);

-- One approved quote per request, and the database is what says so. Today
-- `approveApplication` is a client-side batch that sets the chosen offer to
-- approved and every rival to rejected — and when those were three separate
-- writes, `users_firestore.dart:1198` records what shipped: "a hired contractor
-- on a request still advertised as open, rivals waiting forever on offers that
-- had already lost".
CREATE UNIQUE INDEX applications_one_approved ON applications (request_id)
  WHERE status = 'approved';

CREATE INDEX applications_for_request ON applications (request_id, status, filed_at DESC, id);
CREATE INDEX applications_mine        ON applications (contractor_id, filed_at DESC, id);
CREATE INDEX applications_visit       ON applications (visit_at)
  WHERE visit_status IN ('proposed', 'confirmed');
CREATE INDEX applications_proposer    ON applications (visit_proposed_by)
  WHERE visit_proposed_by IS NOT NULL;

CREATE TRIGGER applications_touch BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `status` IS LOCKED, and it was not. `mokawlon-2f`, `mokawlon-90` and
-- `mokawlon-e6` each found the consequence independently, as the app role. A
-- contractor whose quote had been REJECTED could `UPDATE … SET status='approved'`
-- — `applications_own` lets a contractor update their own row, and nothing asked
-- who was changing the status. That hired them, auto-rejected every competing
-- quote, and created a live engagement with review rights and a plan role. The
-- same hole let a contractor un-approve their own quote and then delete it,
-- around the approved-quote protection, with the cancellation recorded as the
-- CUSTOMER's.
--
-- And the other half, from e6: a customer could not decide a quote at all.
-- `applications_own`'s WITH CHECK is `contractor_id = app_account_id()`, and no
-- function wrote the decision. So the product's core transaction had no door,
-- and one party had a door they should not.
SELECT app_lock_cols('applications', ARRAY[
  'id', 'request_id', 'contractor_id', 'filed_at', 'legacy_date_text',
  'status', 'decided_at', 'withdrawn_at', 'visit_proposed_by'],
  ARRAY['id', 'request_id', 'contractor_id', 'filed_at']::text[]);

-- AND A HIRED QUOTE IS THE DEAL. «A contractor edits their own quote until it
-- is decided» is what `app_write_surface` says, and nothing held the second
-- half. After approval the contractor could `UPDATE … SET price = 900000,
-- duration_days = 90` on their own row while `engagements.agreed_price` kept
-- the 300,000 that was hired (`mokawlon-e6`; `mokawlon-2f` measured the same).
-- Two records of one deal then disagree, and whatever reads the quote after
-- the hire — the customer's «the offer I accepted», a plan seeded from it —
-- reads the new number. Inherited: `firestore.rules` restricts only the status
-- move on an approved quote. The terms freeze at approval. The visit and the
-- negotiation are not terms, and are not frozen here.
CREATE FUNCTION trg_applications_hired_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl()
     AND (NEW.message, NEW.price, NEW.cost_labour, NEW.cost_materials, NEW.cost_equipment,
          NEW.cost_other, NEW.materials, NEW.vat, NEW.vat_rate, NEW.duration_days, NEW.valid_days)
         IS DISTINCT FROM
         (OLD.message, OLD.price, OLD.cost_labour, OLD.cost_materials, OLD.cost_equipment,
          OLD.cost_other, OLD.materials, OLD.vat, OLD.vat_rate, OLD.duration_days, OLD.valid_days) THEN
    RAISE EXCEPTION 'a hired quote is the deal that was agreed, and its terms no longer change'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER applications_hired_terms BEFORE UPDATE ON applications
  FOR EACH ROW WHEN (OLD.status = 'approved') EXECUTE FUNCTION trg_applications_hired_terms();

-- THE CUSTOMER DECIDES. Approve, reject, or reconsider — and only the customer
-- who asked, the way `request_complete` is the customer's. `firestore.rules`
-- lets only the request owner move an APPROVED quote, and the approval trigger
-- does the rest: rivals rejected, the request in progress, the engagement made.
-- Un-approving still goes through the trigger's guard, so it is refused once the
-- contractor has started work (YOUR-STEPS item J).
CREATE FUNCTION application_decide(p_application uuid, p_status application_status)
RETURNS application_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; r requests%ROWTYPE;
BEGIN
  IF p_application IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION 'a decision needs a quote and a status' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'deciding a quote belongs to the customer who asked for it'
      USING ERRCODE = '42501';
  END IF;
  -- The four moves a customer makes. Withdrawing is the contractor's, below, and
  -- nothing moves a withdrawn quote.
  IF NOT ((a.status = 'pending'  AND p_status IN ('approved', 'rejected'))
       OR (a.status = 'approved' AND p_status = 'pending')
       OR (a.status = 'rejected' AND p_status = 'pending')) THEN
    RAISE EXCEPTION 'a quote cannot move from % to %', a.status, p_status
      USING ERRCODE = '23514';
  END IF;
  -- HIRING NEEDS A PROJECT THAT CAN HIRE. Filing a quote already asks for an
  -- open, undeleted project (`trg_applications_gate`); deciding one did not. An
  -- old pending quote could be approved on a project the customer had closed —
  -- a live engagement on a closed request — or on one they had deleted, which
  -- the approval trigger then flipped to `inProgress` with `deleted_at` still
  -- set: a hire carrying plan and review rights on a project no board shows.
  -- Measured as the app role (`mokawlon-2f`). Rejecting stays allowed on
  -- either, because a rejection creates nothing.
  --
  -- And the second hire is refused in words. The unique index already refused
  -- it, as «duplicate key value violates unique constraint
  -- "applications_one_approved"», and that is what reached the customer
  -- (`mokawlon-e6`). 23505 either way, so the API's mapping is unchanged.
  IF p_status = 'approved' THEN
    IF EXISTS (SELECT 1 FROM applications o
                WHERE o.request_id = a.request_id AND o.status = 'approved' AND o.id <> a.id) THEN
      RAISE EXCEPTION 'this project already has a hired contractor; un-hire them before hiring another'
        USING ERRCODE = '23505';
    END IF;
    IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'only an open project can hire' USING ERRCODE = '23514';
    END IF;
  END IF;
  UPDATE applications
     SET status = p_status,
         -- Back to pending is undecided, and says so (`mokawlon-2f`).
         decided_at = CASE WHEN p_status IN ('approved', 'rejected') THEN now() END
   WHERE id = p_application;
  RETURN p_status;
END $$;
REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;

-- THE CONTRACTOR WITHDRAWS, and only an undecided quote. `firestore.rules` also
-- lets a contractor move a non-approved quote back to pending; that is not
-- ported, because a contractor re-opening a REJECTED quote is the first step of
-- exactly the self-hire this lock closes. Re-opening is the customer's move.
CREATE FUNCTION application_withdraw(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'withdrawing needs a quote' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'only the contractor who filed a quote may withdraw it'
      USING ERRCODE = '42501';
  END IF;
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote can be withdrawn' USING ERRCODE = '23514';
  END IF;
  UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = p_application;
END $$;
REVOKE ALL ON FUNCTION application_withdraw(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION application_withdraw(uuid) TO mokawlon_app;

-- AND A CONTRACTOR MAY QUOTE AGAIN. Locking `status` made `rejected` and
-- `withdrawn` terminal for the contractor, which production never was: the
-- unique key refuses a second row, `application_decide` is the customer's, and
-- `application_withdraw` takes only a pending quote. So a contractor who was
-- turned down, or who withdrew by mistake, could never quote on that project
-- again (`mokawlon-3a`, by value). `firestore.rules` lets a contractor move
-- their own quote back to pending unless it is approved, and says why:
-- `applyToAskedService` re-files with `status: 'pending'`, so «a flat "the
-- status may not change" rule would deny a contractor re-quoting after a
-- rejection». `scrubRefilePayload` says it from the client's side: a withdrawn
-- offer being re-filed «genuinely is a fresh pending offer».
--
-- Only onto a project that still takes quotes, by the test filing uses: a
-- quote re-filed on a project that has hired is a quote nobody can accept.
CREATE FUNCTION application_requote(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; r requests%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 're-filing needs a quote' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'only the contractor who filed a quote may re-file it'
      USING ERRCODE = '42501';
  END IF;
  IF a.status NOT IN ('rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'only a rejected or withdrawn quote is re-filed; this one is %', a.status
      USING ERRCODE = '23514';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id;
  IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes' USING ERRCODE = '23514';
  END IF;
  -- Undecided again, so without the moments of the decision and the withdrawal
  -- it is undoing: a pending row carrying `decided_at` reads as decided to
  -- anything that asks (`mokawlon-2f`).
  UPDATE applications SET status = 'pending', decided_at = NULL, withdrawn_at = NULL
   WHERE id = p_application;
END $$;
REVOKE ALL ON FUNCTION application_requote(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION application_requote(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- negotiation_rounds  (`rounds`, ≤8)
-- ---------------------------------------------------------------------------
-- `{by, kind, price, durationDays, note, at}`. The rules enforce this with
-- `roundsAppendOnly()` and `roundsFrozenAfterDecision()`, both of which can only
-- compare the LIST'S LENGTH — a rules-language limitation, not a design. Here
-- append-only is a revoked grant and frozen-after-decision is a trigger that
-- can actually read the parent's status.
CREATE TABLE negotiation_rounds (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal        smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 8),
  by_id          uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  by_role        party_role NOT NULL,
  kind           round_kind NOT NULL,
  price          numeric(12,2) NOT NULL DEFAULT 0 CHECK (price BETWEEN 0 AND 100000000),
  duration_days  smallint NOT NULL DEFAULT 0 CHECK (duration_days BETWEEN 0 AND 3650),
  note           text NOT NULL DEFAULT '' CHECK (length(note) <= 280),
  at             timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text,
  UNIQUE (application_id, ordinal)
);
CREATE INDEX negotiation_rounds_by ON negotiation_rounds (by_id);
CREATE TRIGGER negotiation_rounds_append_only
  BEFORE UPDATE OR DELETE ON negotiation_rounds
  FOR EACH ROW EXECUTE FUNCTION deny_change();

-- A round may not be added once the quote has been decided. `roundsFrozenAfterDecision`
-- in the rules could only assert the list had not grown; this reads the status.
-- SECURITY DEFINER because it READS A TABLE TO DECIDE A REFUSAL.
--
-- A plain trigger function runs as the invoking role, so a guard that consults
-- a row the caller cannot see gets nothing back, its condition evaluates NULL,
-- and the refusal never fires — for precisely the caller it exists to
-- constrain. That is backwards: visibility is a property of the party being
-- checked.
--
-- Found as a class after `trg_slug_not_reserved` failed exactly this way
-- against `legacy_slugs`, and it was invisible to every test because the suite
-- connects as the owner and a table owner is not subject to its own RLS.
-- `schema-audit` now refuses a non-definer trigger function that names an
-- RLS-enabled table unless it is named with a reason. (`mokawlon-90`.)
CREATE FUNCTION trg_rounds_frozen() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE parent applications%ROWTYPE; me uuid := app_account_id(); role_ party_role;
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  SELECT * INTO parent FROM applications WHERE id = NEW.application_id FOR SHARE;
  -- Not found is a refusal. `parent.status <> 'pending'` is NULL over an empty
  -- record, and an IF on NULL does not fire — so a round on a quote that is not
  -- there would be accepted. Same rule as `trg_applications_gate` above.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that quote does not exist' USING ERRCODE = '23503';
  END IF;
  -- IN YOUR OWN NAME. The policy asks whether the caller is a party to the
  -- quote and this trigger asked whether the quote is still open; neither asked
  -- whose round it is. Either party could write a round in the OTHER's name — a
  -- contractor filing «the customer accepted 1 SAR», a customer filing the
  -- contractor's acceptance — and rounds are append-only because they are the
  -- record of what each side offered, so a forged one is permanent evidence a
  -- moderator reads in the dispute (`mokawlon-2f`, both directions, as the app
  -- role). Refused rather than overwritten, so a client sending the wrong name
  -- finds out.
  SELECT CASE WHEN me = parent.contractor_id THEN 'contractor'::party_role
              WHEN me = q.customer_id       THEN 'customer'::party_role END
    INTO role_ FROM requests q WHERE q.id = parent.request_id;
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to a quote negotiate it' USING ERRCODE = '42501';
  END IF;
  IF NEW.by_id IS DISTINCT FROM me OR NEW.by_role IS DISTINCT FROM role_ THEN
    RAISE EXCEPTION 'a round is offered in your own name, as the side you are on'
      USING ERRCODE = '42501';
  END IF;
  IF parent.status <> 'pending' THEN
    RAISE EXCEPTION 'the negotiation closed when the quote was %', parent.status
      USING ERRCODE = '23514';
  END IF;
  IF NEW.ordinal <> coalesce(
       (SELECT max(ordinal) FROM negotiation_rounds WHERE application_id = NEW.application_id), 0) + 1 THEN
    RAISE EXCEPTION 'negotiation rounds are gapless and in order' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER negotiation_rounds_frozen BEFORE INSERT ON negotiation_rounds
  FOR EACH ROW EXECUTE FUNCTION trg_rounds_frozen();

-- ---------------------------------------------------------------------------
-- proposed_stages  (`proposedStages`, ≤12)
-- ---------------------------------------------------------------------------
-- `{id, title, amount, durationDays, note}` — the contractor's suggested
-- payment schedule, offered with the quote and distinct from the agreed plan
-- in `0060_plans`. The `id` is client-generated and was derived from list
-- position in an earlier version, which produced two stages sharing an id and
-- every lookup finding the wrong one (`backend/functions/index.js:3893`).
CREATE TABLE proposed_stages (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal        smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 12),
  stage_key      text NOT NULL CHECK (length(stage_key) BETWEEN 1 AND 60),
  title          text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  amount         numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount BETWEEN 0 AND 100000000),
  duration_days  smallint NOT NULL DEFAULT 0 CHECK (duration_days BETWEEN 0 AND 3650),
  note           text NOT NULL DEFAULT '' CHECK (length(note) <= 280),
  UNIQUE (application_id, ordinal) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (application_id, stage_key)
);

-- The milestones a quote proposes are the CONTRACTOR's offer, and once the
-- quote is hired they are part of what was agreed. One trigger, two guards:
--
-- * Only the contractor who filed the quote writes them. The policy shared with
--   `negotiation_rounds` admits both parties FOR ALL, so the customer could
--   re-price the contractor's milestones, add their own or delete the proposal,
--   and then approve it — at which point the freeze below called the customer's
--   version «the schedule that was agreed» (`mokawlon-2f`, as the app role). A
--   customer's counter is a negotiation round, in their own name.
-- * Once the quote is hired, nobody writes them: the reason its terms are
--   frozen, and the same reader — a plan seeded from them.
--
-- The parent is looked up, not trusted, and a parent that is no longer there
-- is a cascade from its own deletion, which is allowed to finish. `IN (OLD…,
-- NEW…)` because one of the two is NULL on an insert or a delete, and an update
-- could move a milestone between quotes.
CREATE FUNCTION trg_proposed_stages_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl() THEN
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.id IN (OLD.application_id, NEW.application_id)
                  AND a.contractor_id IS DISTINCT FROM app_account_id()) THEN
      RAISE EXCEPTION 'a quote''s milestones are the contractor''s offer; a counter-offer is a negotiation round'
        USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status = 'approved'
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a hired quote''s milestones are the schedule that was agreed, and no longer change'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER proposed_stages_offer BEFORE INSERT OR UPDATE OR DELETE ON proposed_stages
  FOR EACH ROW EXECUTE FUNCTION trg_proposed_stages_offer();

-- ---------------------------------------------------------------------------
-- The counter, and the response clock
-- ---------------------------------------------------------------------------
-- `applicationsCount` is incremented client-side today, in the same batch as
-- the application, "so the counter can never drift away from the subcollection"
-- (`users_firestore.dart:1002`). Same guarantee, moved somewhere a client
-- cannot forget it — and the column is revoked from the app role, so a handler
-- cannot set it directly either.
--
-- `quoteResponses` / `quoteResponseMinutes` on the contractor are the two
-- halves of "usually replies within a day", and they were maintained by a
-- separate client call that could simply not happen.
CREATE FUNCTION trg_applications_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE published timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE requests SET applications_count = applications_count + 1
     WHERE id = NEW.request_id RETURNING published_at INTO published;
    IF published IS NOT NULL THEN
      UPDATE contractor_profiles
         SET quote_responses = quote_responses + 1,
             quote_response_minutes = quote_response_minutes
               + greatest(0, extract(epoch FROM NEW.filed_at - published) / 60)
       WHERE account_id = NEW.contractor_id;
    END IF;
    RETURN NULL;
  END IF;
  UPDATE requests SET applications_count = greatest(0, applications_count - 1)
   WHERE id = OLD.request_id;
  RETURN NULL;
END $$;
CREATE TRIGGER applications_count AFTER INSERT OR DELETE ON applications
  FOR EACH ROW EXECUTE FUNCTION trg_applications_count();

-- A contractor may not quote on their own project, and a quote may only be
-- filed against a request that is on the board.
-- SECURITY DEFINER because it READS A TABLE TO DECIDE A REFUSAL.
--
-- A plain trigger function runs as the invoking role, so a guard that consults
-- a row the caller cannot see gets nothing back, its condition evaluates NULL,
-- and the refusal never fires — for precisely the caller it exists to
-- constrain. That is backwards: visibility is a property of the party being
-- checked.
--
-- Found as a class after `trg_slug_not_reserved` failed exactly this way
-- against `legacy_slugs`, and it was invisible to every test because the suite
-- connects as the owner and a table owner is not subject to its own RLS.
-- `schema-audit` now refuses a non-definer trigger function that names an
-- RLS-enabled table unless it is named with a reason. (`mokawlon-90`.)
CREATE FUNCTION trg_applications_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE parent requests%ROWTYPE;
BEGIN
  SELECT * INTO parent FROM requests WHERE id = NEW.request_id FOR SHARE;
  -- NOT FOUND IS A REFUSAL, never a pass.
  --
  -- Every test below reads a field of `parent`, and a field of an empty record
  -- is NULL: `parent.status <> 'open'` is NULL, an IF on NULL does not fire, and
  -- the guard waves the row through. SECURITY DEFINER above fixes the case where
  -- the row exists and the CALLER cannot see it; this fixes the case where it is
  -- genuinely gone. Both are "the row I needed is not there", and only one of
  -- them is about visibility.
  --
  -- `complaint_evidence_guard` is the one function in this schema that got this
  -- right from the start — `IF want IS NULL OR position(...) <> 1` puts
  -- not-found in the same condition as the mismatch. (`mokawlon-90`, whose
  -- refinement this is: they proposed the definer fix and then found the better
  -- rule underneath it.)
  IF NOT FOUND THEN
    RAISE EXCEPTION 'that project does not exist' USING ERRCODE = '23503';
  END IF;
  IF parent.customer_id = NEW.contractor_id THEN
    RAISE EXCEPTION 'a contractor cannot quote on their own project' USING ERRCODE = '23514';
  END IF;
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'a quote is filed pending' USING ERRCODE = '23514';
  END IF;
  IF parent.status <> 'open' OR parent.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER applications_gate BEFORE INSERT ON applications
  FOR EACH ROW EXECUTE FUNCTION trg_applications_gate();

-- ---------------------------------------------------------------------------
-- The board, as one view
-- ---------------------------------------------------------------------------
-- NO `location`, AND THAT IS THE SAME DECISION AS EXCLUDING `location_url`.
-- This view used to select the `point`. It is empty in every row — the form
-- captures a city from the catalogue and an optional maps link the customer
-- pastes, never a pin, and the import writes `location_raw` and `location_url`
-- and no coordinates — so nothing was disclosed by it. But it was a LOADED
-- column: the day a pin-capturing form writes one, a public board would carry a
-- precise point beside a stable customer id and four thousand characters
-- describing a home, and it would do so because the column was already
-- SELECT-ed rather than because anybody decided it.
--
-- Which contradicts the exclusion of `location_url` sitting beside it: the same
-- precision, one let in and one kept out. Both `mokawlon-3a` and `mokawlon-e6`
-- reached the same conclusion from different directions — 3a from the import
-- never writing the column, e6 from the posting form never capturing it.
--
-- THE RULE IS COARSE ON THE BOARD, PRECISE ON THE ENGAGEMENT. A contractor
-- deciding whether to quote needs the AREA, which city, region and district
-- give; the exact point is a "show up at the door" fact and belongs after a
-- hire. That is what the live product has done for years, so it is not a
-- restriction the new system is inventing. And it means adding a pin back is a
-- deliberate product decision carrying its own consent text, rather than
-- something a board inherits.
CREATE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details, r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs, r.applications_count, r.published_at,
         r.search, r.customer_id
    FROM requests r
   WHERE r.status = 'open' AND r.deleted_at IS NULL;
-- A photo, a wanted trade and a proposed milestone all belong to the row they
-- were filed under. `negotiation_rounds` already refuses UPDATE and DELETE by
-- trigger; the grant is taken away too so the two say the same thing.
SELECT app_lock_cols('request_trades', ARRAY['request_id'],
  ARRAY['request_id']::text[]);
SELECT app_lock_cols('request_photos', ARRAY['request_id'],
  ARRAY['request_id']::text[]);
SELECT app_lock_cols('proposed_stages', ARRAY['id', 'application_id'],
  ARRAY['id', 'application_id']::text[]);
REVOKE UPDATE, DELETE ON negotiation_rounds FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- The two doors a request leaves through
-- ---------------------------------------------------------------------------
-- `status` and `published_at` are server-owned, which left the board with no
-- way to be reached: a request was born `pending` and nothing in the schema
-- could move it to `open`. Every other moderated surface got its review
-- function — `property_review`, `listing_review`, `ad_review` — and this one
-- did not, so the marketplace stopped at its first step.
--
-- `firestore.rules:1138`: a moderator may move `status` among pending/open/
-- rejected, may write `reviewNote` and `reviewedAt`, and "must not be able to
-- rewrite what they are approving in the same write" — which is the `hasOnly`,
-- and here is the fact that this function names four columns and no others.
CREATE FUNCTION request_review(p_id uuid, p_status request_status,
                               p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pending', 'open', 'rejected') THEN
    RAISE EXCEPTION 'a review opens a project or refuses it' USING ERRCODE = '23514';
  END IF;
  UPDATE requests
     SET status = p_status,
         review_note = coalesce(left(p_note, 500), review_note),
         reviewed_at = now(), reviewed_by = app_account_id(),
         -- `open` requires it, and it is the moment the project became
         -- visible rather than the moment it was written.
         published_at = CASE WHEN p_status = 'open'
                             THEN coalesce(published_at, now()) ELSE published_at END
   WHERE id = p_id AND status IN ('pending', 'open', 'rejected');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no project awaiting review here' USING ERRCODE = '23503';
  END IF;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION request_review(uuid, request_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_review(uuid, request_status, text) TO mokawlon_app;

-- ## One key, both doors
--
-- A project finishes either because its last milestone was paid or because the
-- customer pressed «تم إنجاز المشروع», and `project_plan_cubit.dart:88` is
-- explicit that these are "the same transition". Both call `recordCompletedJob`
-- with the SAME id — `'{customerPhone}|{serviceDate}'` at
-- `user_cubit.dart:1692` and `project_plan_cubit.dart:475` — so a project
-- finished through both doors counts once. Two keys would count it twice, on
-- the number a contractor's profile is built from.
--
-- So the key is derived in one place and both doors call it. The ETL rewrites
-- the legacy `{phone}|{date}` ids through the same function wherever it can
-- resolve the request, for the same reason.
CREATE FUNCTION job_key(p_request uuid) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 'request:' || p_request::text $$;

-- The customer's button. `completeAskedServiceFromCubit` — which, unlike the
-- payment plan, is the only route for a hire that never had one, and there are
-- more of those than not.
CREATE FUNCTION request_complete(p_id uuid, p_title text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'finishing a project belongs to the customer who asked for it'
      USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a project in progress finishes' USING ERRCODE = '23514';
  END IF;
  -- A PLAN IS THE COMPLETION DOOR WHEN THERE IS ONE. This button is for the
  -- hire that never had a payment schedule; `plan_recount` finishes the one
  -- that did, when its last milestone is paid. They disagreed, and this door
  -- won. Measured with three milestones, one paid (100,000 of 300,000):
  --
  --     request_complete  -> accepted
  --     request completed, engagement completed, one jobs-done credit
  --     plan paid 100000 of 300000, completed_at NULL
  --     the contractor then starts milestone 2 on the «completed» project -> accepted
  --
  -- The hire and the contractor's public count said finished while the plan
  -- said 200,000 was still owed, and the customer had closed out the job — and
  -- opened the review — before paying the rest. It refuses on a milestone that
  -- is not `paid`, not on the existence of a plan, so an empty plan header does
  -- not strand a lump-sum hire. One tap away from the commit that granted this
  -- function to the app, which is this one. (`mokawlon-e6`.)
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_id AND s.status <> 'paid') THEN
    RAISE EXCEPTION 'this project has a payment plan with milestones still to pay; it finishes when the last one is paid'
      USING ERRCODE = '23514';
  END IF;
  -- AND A PLAN THAT HAS NOT FINISHED IS NOT FINISHED BY THIS BUTTON. The check
  -- above asks only whether a milestone is unpaid, and after a shrink none is.
  -- A customer who had paid 100,000 of 300,000 deleted the rest; the plan
  -- rightly refused to complete on that, because the contractor had not agreed
  -- to the smaller schedule; and then «تم إنجاز المشروع» completed the request,
  -- the hire and the credit anyway, 200,000 short (`mokawlon-2f`, HIGH). Two
  -- copies of «may this job finish», disagreeing. So once a plan has
  -- milestones the plan is the completion path: a plan that met its rule has
  -- already completed the request, and this door then answers «only a project
  -- in progress finishes». An empty header still lets a lump-sum hire finish.
  IF EXISTS (SELECT 1 FROM project_plans p
              WHERE p.request_id = p_id AND p.completed_at IS NULL
                AND EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p.request_id)) THEN
    RAISE EXCEPTION 'this project''s payment plan has not finished: the contractor has not accepted the schedule as it now stands'
      USING ERRCODE = '23514';
  END IF;

  UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
   WHERE id = p_id;
  UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
  INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
  SELECT e.contractor_id, job_key(p_id),
         left(coalesce(nullif(btrim(coalesce(p_title, '')), ''), r.details), 200),
         now(), e.id
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
  ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION request_complete(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_complete(uuid, text) TO mokawlon_app;
