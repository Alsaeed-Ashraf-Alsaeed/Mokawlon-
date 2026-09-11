-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The hire: who worked for whom, on which project.
--
-- ## `hires` is not a domain concept
--
-- `users/{customer}/hires/{contractor}` exists to answer exactly one question —
-- *may this person review that person, for this job?* — in one read. No screen
-- shows it, nothing else consults it, and `firestore.rules` spends five helper
-- functions and two billed cross-document `get()`s per review write on it:
-- `hiredTogether`, `hireCovers`, `hasHired`, and the pair of lookups that
-- check the hire from both directions because it may be filed under either
-- party.
--
-- It is a join table, built by hand because Firestore cannot join. Here it is
-- a table with a composite key, and `0070_reviews` turns that whole apparatus
-- into one foreign key declaration.
--
-- ## Why `serviceDates` is an array today, and a row here
--
-- It began as a single `serviceDate`. `REVIEWS_MIGRATION.md:105-113` records
-- what that cost: "a customer who hires the same contractor twice would
-- overwrite the first project — and the review for it would be denied forever."
-- The array was the fix. One row per hire makes the bug unrepresentable rather
-- than repaired.
--
-- `serviceDate` survives beside the array as a DISPLAY pointer that may only
-- advance (`advances = serviceDate > stored` in `onApplicationApproved`). It is
-- `max(published_at)` over the rows here — derived, so it has no column and
-- cannot fall behind.

-- Up Migration

-- ---------------------------------------------------------------------------
-- engagements
-- ---------------------------------------------------------------------------
CREATE TABLE engagements (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),
  -- [derived] One row per (request, contractor) — one element of `serviceDates`.
  request_id     uuid NOT NULL REFERENCES requests ON DELETE CASCADE,
  -- [derived] The quote that won. NULL for a hire the ETL could not match to
  -- one, which is the shape a legacy `serviceDates` entry arrives in.
  application_id uuid UNIQUE REFERENCES applications ON DELETE SET NULL,
  customer_id    uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  contractor_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,

  -- [doc] hiredAt
  hired_at       timestamptz NOT NULL DEFAULT now(),
  -- [derived] From `requests.completed_at`, but kept: a customer can complete
  -- one contractor's engagement on a multi-trade project without the project
  -- itself being finished.
  completed_at   timestamptz,
  -- [new] The ways an engagement ends that are not completion. Withdrawal is
  -- the one `onApplicationApproved` already handles — un-approving a quote
  -- removes the hire — and it currently leaves no trace at all.
  cancelled_at   timestamptz,
  cancelled_by   uuid REFERENCES accounts ON DELETE SET NULL,
  cancel_reason  text CHECK (cancel_reason IS NULL OR length(cancel_reason) <= 500),
  -- [new] What was agreed, frozen at the moment of hiring. The quote can still
  -- be edited afterwards; what the two parties shook on should not move.
  agreed_price   numeric(12,2) CHECK (agreed_price IS NULL OR agreed_price BETWEEN 0 AND 100000000),
  agreed_duration_days smallint CHECK (agreed_duration_days IS NULL
                                       OR agreed_duration_days BETWEEN 0 AND 3650),

  -- [doc] The legacy hire carried a `projectSummary` excerpt and a
  -- `contractorName`. Both are snapshots of rows this one points at, so they
  -- are joins now — see the note on denormalisation in `0040_requests`.
  legacy_service_date text CHECK (legacy_service_date IS NULL
                                  OR length(legacy_service_date) <= 60),

  CHECK (customer_id <> contractor_id),
  CHECK (completed_at IS NULL OR cancelled_at IS NULL),
  CHECK ((cancelled_at IS NULL) OR (cancelled_by IS NOT NULL)),
  -- One hire per contractor per project. This IS `serviceDates` being a set.
  UNIQUE (request_id, contractor_id),
  -- The target of the composite key `engagement_parties` carries forward.
  UNIQUE (id, customer_id, contractor_id)
);

CREATE INDEX engagements_contractor ON engagements (contractor_id, hired_at DESC, id);
CREATE INDEX engagements_customer   ON engagements (customer_id, hired_at DESC, id);
CREATE INDEX engagements_request    ON engagements (request_id);
CREATE INDEX engagements_open       ON engagements (contractor_id, hired_at DESC, id)
  WHERE completed_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX engagements_canceller  ON engagements (cancelled_by) WHERE cancelled_by IS NOT NULL;

-- Written only by `trg_application_approval` below — and `completed_at` by the
-- plan's own trigger in `0060` and by `request_complete()` in `0040`, which are
-- the two doors a project finishes through. `hires` is
-- `allow write: if false` in the rules for the same reason: an entitlement a
-- client can mint is not an entitlement.
REVOKE INSERT, UPDATE, DELETE ON engagements FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- engagement_parties — the join, in both directions
-- ---------------------------------------------------------------------------
-- Two rows per engagement, one per party, each naming its counterparty.
--
-- Two rows rather than one because the question is asked from both ends: a
-- customer reviews a contractor and a contractor reviews a customer, and
-- `hiredTogether` in the rules had to do TWO `get()` lookups precisely because
-- a hire may be filed under either party and it could not know which.
--
-- The composite UNIQUE below is the whole point of the table. `0070_reviews`
-- declares:
--
--   FOREIGN KEY (engagement_id, rater_id, subject_id)
--     REFERENCES engagement_parties (engagement_id, account_id, counterparty_id)
--
-- and "you may only review someone who hired you, for that job" becomes
-- something the database refuses at write time, at the cost of an index lookup
-- instead of two billed document reads.
CREATE TABLE engagement_parties (
  engagement_id   uuid NOT NULL REFERENCES engagements ON DELETE CASCADE,
  account_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  counterparty_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  role            party_role NOT NULL,
  PRIMARY KEY (engagement_id, account_id),
  UNIQUE (engagement_id, account_id, counterparty_id),
  CHECK (account_id <> counterparty_id)
);
CREATE INDEX engagement_parties_account
  ON engagement_parties (account_id, counterparty_id, engagement_id);
CREATE INDEX engagement_parties_counterparty ON engagement_parties (counterparty_id);
REVOKE INSERT, UPDATE, DELETE ON engagement_parties FROM mokawlon_app;

-- Both party rows, kept in step with the engagement they describe. Derived, so
-- they cannot disagree with it.
CREATE FUNCTION trg_engagement_parties() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO engagement_parties (engagement_id, account_id, counterparty_id, role)
  VALUES (NEW.id, NEW.customer_id,   NEW.contractor_id, 'customer'),
         (NEW.id, NEW.contractor_id, NEW.customer_id,   'contractor')
  ON CONFLICT (engagement_id, account_id) DO UPDATE
     SET counterparty_id = EXCLUDED.counterparty_id, role = EXCLUDED.role;
  RETURN NULL;
END $$;
CREATE TRIGGER engagement_parties AFTER INSERT ON engagements
  FOR EACH ROW EXECUTE FUNCTION trg_engagement_parties();

-- AND THE PARTIES ARE THE PARTIES. The comment above says «derived, so they
-- cannot disagree with it», and until this nothing made that true: the trigger
-- was AFTER INSERT only, and `customer_id`/`contractor_id` were ordinary
-- updatable columns. `mokawlon-3a` changed a contractor in one transaction and
-- measured the two policies that describe the same relationship answering
-- OPPOSITE:
--
--     engagements_party (0190:355, reads the LIVE columns)
--        the removed contractor sees the engagement : false   the new one: true
--     the accounts SELECT policy (0190:146, reads THIS table)
--        the removed contractor reads the customer  : true    the new one: false
--
-- So the contractor who was taken off the job keeps read access to the
-- customer's account row and the one who holds it gets none — a stale ACL, with
-- nothing failing.
--
-- Not live today: the three `UPDATE engagements` in these migrations touch
-- `completed_at` and the cancellation columns, never a party. The invariant
-- holds by accident, which is the standing this repository calls untested, and
-- the first feature that reassigns a job — or an ETL correction to a mis-mapped
-- contractor — turns it into a hole.
--
-- IMMUTABILITY RATHER THAN A WIDER TRIGGER, and 3a named the trap: widening to
-- `AFTER INSERT OR UPDATE OF …` looks right because the `ON CONFLICT DO UPDATE`
-- above appears written for it, and it is not sufficient. On a contractor swap
-- the two VALUES rows conflict-update the customer and insert the new
-- contractor, while the OLD contractor's row — keyed `(engagement_id,
-- old_contractor)` — matches neither and survives. Two rows become three, one
-- of them the stale grant. It would need a delete as well.
--
-- Immutability is what the comment already claims, so it is made a declaration
-- the database has to agree with. An engagement that is wrong is deleted and
-- re-made, which cascades the party rows with it.
CREATE FUNCTION trg_engagement_parties_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.contractor_id IS DISTINCT FROM OLD.contractor_id THEN
    RAISE EXCEPTION 'an engagement''s parties are who it is between; delete it and '
      'make another, and repoint its plan at the new one'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER engagement_parties_frozen BEFORE UPDATE ON engagements
  FOR EACH ROW EXECUTE FUNCTION trg_engagement_parties_frozen();

-- `contractor_jobs_done` could not carry this until now.
ALTER TABLE contractor_jobs_done
  ADD CONSTRAINT contractor_jobs_done_engagement
  FOREIGN KEY (engagement_id) REFERENCES engagements ON DELETE SET NULL;
CREATE INDEX contractor_jobs_done_engagement ON contractor_jobs_done (engagement_id)
  WHERE engagement_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Approving a quote, as one transaction
-- ---------------------------------------------------------------------------
-- Today this is spread across a client-side batch (`approveApplication`) and a
-- Firestore trigger (`onApplicationApproved`), and the two halves can land
-- apart. Here the whole thing is one statement's worth of trigger:
--
--   the chosen quote  -> approved
--   every rival       -> rejected
--   the request       -> inProgress
--   the engagement    -> created, with both party rows
--
-- Un-approving reverses it, which is what the trigger's `else` branch does
-- today: "a customer who changes their mind must not leave an entitlement
-- behind". The engagement is cancelled rather than deleted, so a review already
-- written against it still resolves — deleting it would break the composite
-- foreign key and take the review with it.
CREATE FUNCTION trg_application_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE req requests%ROWTYPE; eng uuid;
BEGIN
  SELECT * INTO req FROM requests WHERE id = NEW.request_id FOR UPDATE;

  IF NEW.status = 'approved' THEN
    -- Every rival loses, in the same breath. When this was three separate
    -- writes the app shipped every combination of them landing without the
    -- others (`users_firestore.dart:1198`).
    UPDATE applications
       -- `now()` HERE IS TRUE OF TODAY'S DATA, NOT OF THE SCHEMA, which is why
       -- it is written down. `mokawlon-90` swept all forty trigger functions
       -- for `now()` writers on the ETL path: five are guarded by
       -- `app_is_etl()`, one was the verification badge and was wrong, and this
       -- is one of the two that are correct for a reason rather than by a rule.
       --
       -- It cannot fire during the migration: the export holds 13 application
       -- records, ALL `pending`, none approved — and the source has no
       -- `decidedAt` field at all, so there is no original date to overwrite if
       -- it did. Both halves are properties of THIS EXPORT. If a later export
       -- carries an approved application, the rivals it rejects will be dated
       -- migration day, and this paragraph is where that is decided.
       SET status = 'rejected', decided_at = now()
     WHERE request_id = NEW.request_id AND id <> NEW.id AND status = 'pending';

    UPDATE requests SET status = 'inProgress' WHERE id = req.id AND status = 'open';

    INSERT INTO engagements (request_id, application_id, customer_id, contractor_id,
                             hired_at, agreed_price, agreed_duration_days)
    VALUES (req.id, NEW.id, req.customer_id, NEW.contractor_id,
            coalesce(NEW.decided_at, now()), NEW.price, NEW.duration_days)
    ON CONFLICT (request_id, contractor_id) DO UPDATE
       SET application_id = EXCLUDED.application_id,
           cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL
    RETURNING id INTO eng;

  ELSIF OLD.status = 'approved' THEN
    -- Cancelled, not deleted: a review written against this engagement still
    -- has to resolve, and the composite foreign key would take it with the row.
    UPDATE engagements
       SET cancelled_at = now(), cancelled_by = req.customer_id,
           cancel_reason = 'the quote was un-approved'
     WHERE request_id = NEW.request_id AND contractor_id = NEW.contractor_id
       AND cancelled_at IS NULL;
    UPDATE requests SET status = 'open'
     WHERE id = req.id AND status = 'inProgress'
       AND NOT EXISTS (SELECT 1 FROM applications a
                        WHERE a.request_id = req.id AND a.status = 'approved');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER application_approval AFTER UPDATE OF status ON applications
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status
                     AND (NEW.status = 'approved' OR OLD.status = 'approved'))
  EXECUTE FUNCTION trg_application_approval();

-- ---------------------------------------------------------------------------
-- May this person review that one, for this job?
-- ---------------------------------------------------------------------------
-- `hasHired` / `hiredTogether` / `hireCovers`, as one indexed lookup. Kept as a
-- function because the API asks it directly — the review form draws or hides a
-- button on the answer — while `0070_reviews` gets it for free from the key.
CREATE FUNCTION engagement_between(p_a uuid, p_b uuid, p_request uuid)
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT p.engagement_id
    FROM engagement_parties p
    JOIN engagements e ON e.id = p.engagement_id
   WHERE p.account_id = p_a AND p.counterparty_id = p_b
     AND e.request_id = p_request AND e.cancelled_at IS NULL
   LIMIT 1
$$;

-- Every hire between two people, newest first. `latestProject` in the Dart is
-- the first row of this — derived, so the display pointer cannot fall behind
-- the set the way `serviceDate` could.
CREATE VIEW hire_history WITH (security_invoker = true) AS
  SELECT p.account_id, p.counterparty_id, p.role,
         e.id AS engagement_id, e.request_id, e.hired_at,
         e.completed_at, e.cancelled_at, r.published_at, r.details
    FROM engagement_parties p
    JOIN engagements e ON e.id = p.engagement_id
    JOIN requests r ON r.id = e.request_id;
