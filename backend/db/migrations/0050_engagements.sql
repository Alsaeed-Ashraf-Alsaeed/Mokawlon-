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
  -- [derived] From `requests.completed_at`, kept on the engagement because both
  -- doors that finish a job stamp it here.
  --
  -- THIS USED TO SAY a customer could complete one contractor's engagement «on
  -- a multi-trade project without the project itself being finished» — several
  -- live engagements per request. Nothing in the schema does that: the only way
  -- an engagement is created is approving a quote, and `applications_one_approved`
  -- allows one approved quote per request. `mokawlon-2f` caught the claim
  -- contradicting the index further down, and said why it had to go in the same
  -- commit: left standing, it is what someone reads to justify dropping the
  -- index. If multi-trade becomes real, that is an owner decision needing a
  -- per-contractor completion path in both doors, not a request-wide one.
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
  -- The target of `project_plans`' composite foreign key. `id` alone is already
  -- unique, so this adds no constraint on the data — it exists because a
  -- foreign key may only reference a declared unique column set, and the plan
  -- must name the engagement AND the contractor it is between together.
  UNIQUE (id, request_id, contractor_id),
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

-- ONE LIVE ENGAGEMENT PER REQUEST, declared rather than relied on. Both doors
-- that finish a job — `request_complete` and `plan_recount` — complete and credit
-- «the engagement for this request that is not cancelled», so both assume there
-- is at most one. That held only because approval allows one approved quote per
-- request. Now the table says so itself.
CREATE UNIQUE INDEX engagements_one_live ON engagements (request_id)
  WHERE cancelled_at IS NULL;

-- AND THE PARTIES ARE THE PARTIES. The comment above says «derived, so they
-- cannot disagree with it», and until this nothing made that true: the trigger
-- was AFTER INSERT only, and `customer_id`/`contractor_id` were ordinary
-- updatable columns. `mokawlon-3a` changed a contractor in one transaction and
-- measured the two policies that describe the same relationship answering
-- OPPOSITE:
--
--     engagements_party (in 0190_rls.sql, reads the LIVE columns)
--        the removed contractor sees the engagement : false   the new one: true
--     the accounts SELECT policy (in 0190_rls.sql, reads THIS table)
--        the removed contractor reads the customer  : true    the new one: false
--
-- NO LINE NUMBERS, AND THERE WERE TWO: `0190:355` and `0190:146`. The second was
-- still correct. The first was correct at `60e6c11` and had been pushed down 76
-- lines by later insertions into `0190_rls.sql`, so a reader following it landed
-- on prose ABOUT policies instead of on the policy — plausible enough that
-- reading would not catch it, which a pointer into empty space would be
-- (`mokawlon-3a`, who swept every numeric cross-file citation in the migrations:
-- five, of which two had decayed, both broken by edits to a file other than the
-- one holding the comment). Nothing here can keep a line number in another file
-- true, so the correct one goes too rather than being left to rot on its own
-- schedule. Both policies carry the reader by name.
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
-- the database has to agree with. An engagement that is wrong is CANCELLED and a
-- new one made. Not deleted: that cascades the party rows, and reviews cascade
-- from those (see the message below).
CREATE FUNCTION trg_engagement_parties_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.contractor_id IS DISTINCT FROM OLD.contractor_id THEN
    -- CANCEL, NOT DELETE. The first version of this message said «delete it
    -- and make another», and `mokawlon-2f` followed it literally: deleting an
    -- engagement cascades its `engagement_parties`, and `reviews` cascades from
    -- those, so a review already written about the job vanished. This file
    -- already says engagements are «cancelled rather than deleted, so a review
    -- already written against it still resolves» — the message contradicted
    -- the file it lives in. Cancelling touches no party column, so this guard
    -- allows it.
    RAISE EXCEPTION 'an engagement''s parties are who it is between; cancel it, make one '
      'for the right parties, and correct the plan''s contractor together with its link'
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
           -- A RE-HIRE IS A HIRE, on the deal approved this time. The row is
           -- reused, and it kept the first hire's price, duration and moment
           -- through an un-hire, a renegotiated quote and a re-hire, while the
           -- customer had knowingly hired at the new terms (`mokawlon-2f`).
           -- Whatever reads the agreed figure — a plan seeded from it, a
           -- commission, a dispute — read the stale one. The view counter's
           -- shape again: a derivation written once from a source that moves.
           hired_at = EXCLUDED.hired_at, agreed_price = EXCLUDED.agreed_price,
           agreed_duration_days = EXCLUDED.agreed_duration_days,
           cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL
    RETURNING id INTO eng;

    -- AND THE SCHEDULE FOLLOWS THE HIRE. An un-hire that was allowed — every
    -- milestone still pending — left the plan naming the contractor who had
    -- gone: the new one could not act on it, the customer could not re-point it
    -- or open another, and deleting it was the only way out (`mokawlon-2f`).
    -- Both columns move together, because the composite foreign key demands it,
    -- and the acceptance and the figure it recorded go with them: the new
    -- contractor has agreed to nothing yet. Only while nothing has started,
    -- which is the same condition that let the un-hire happen at all.
    UPDATE project_plans p
       SET contractor_id = NEW.contractor_id, engagement_id = eng,
           accepted_by_contractor_at = NULL, accepted_total = NULL
     WHERE p.request_id = NEW.request_id
       AND NOT EXISTS (SELECT 1 FROM plan_stages st
                        WHERE st.plan_id = p.request_id
                          AND st.status IS DISTINCT FROM 'pending');

  ELSIF OLD.status = 'approved' THEN
    -- A FINISHED HIRE IS NOT UN-HIRED. The engagement's own CHECK refused it
    -- already — completed and cancelled cannot both be set — but as «violates
    -- check constraint "engagements_check1"», which is what reached the
    -- customer (`mokawlon-e6`). Said in words, and before the plan guard below,
    -- which would answer a fully paid plan with a sentence about work starting.
    IF EXISTS (SELECT 1 FROM engagements e
                WHERE e.request_id = NEW.request_id AND e.contractor_id = NEW.contractor_id
                  AND e.cancelled_at IS NULL AND e.completed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'this hire is finished, and a finished project is not un-hired'
        USING ERRCODE = '23514';
    END IF;
    -- NOT ONCE WORK HAS STARTED. Un-hiring a contractor who has moved a
    -- milestone is a dispute, and money may already have moved on it.
    -- `mokawlon-e6` showed what the unguarded button did: the un-hired
    -- contractor kept the plan, the next hire inherited it, and the job credit
    -- went to whoever the recount believed rather than whoever did the work.
    --
    -- A DEFAULT, not a settled rule — YOUR-STEPS item J. The alternative is to
    -- allow it and reset the plan for the next contractor, keeping paid
    -- milestones recorded against the one who was paid. Refusing was chosen
    -- because it is reversible, and because it keeps every state in which the
    -- two ways of finishing a job could disagree unreachable.
    IF EXISTS (SELECT 1 FROM project_plans p JOIN plan_stages st ON st.plan_id = p.request_id
                WHERE p.request_id = NEW.request_id AND p.contractor_id = NEW.contractor_id
                  AND st.status IS DISTINCT FROM 'pending') THEN
      RAISE EXCEPTION 'this contractor has started work on the payment plan; un-hiring them '
        'is a dispute to resolve, not a status change'
        USING ERRCODE = '23514';
    END IF;
    -- Cancelled, not deleted: a review written against this engagement still
    -- has to resolve, and the composite foreign key would take it with the row.
    UPDATE engagements
       -- WHO DID IT, not who owns the request. This hardcoded the customer, so
       -- when a contractor un-approved their own quote the record said the
       -- customer had cancelled (2f, 90). The status lock now stops that route,
       -- and this makes the record true for any caller that remains: the
       -- deciding customer through `application_decide`, the moderator, or — with
       -- no session, on the owner or ETL path — the customer, as before.
       SET cancelled_at = now(), cancelled_by = coalesce(app_account_id(), req.customer_id),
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
