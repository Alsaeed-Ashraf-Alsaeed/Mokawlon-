-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- التوثيق — a contractor's claim to be who they say they are, and the evidence
-- behind it.
--
-- `verification.dart:104` states the whole security model in one line: "every
-- field a client can write is a field a client can lie about. That is fatal for
-- a trust badge: a 'verified' flag the client sets is worth less than no flag at
-- all, because customers act on it."
--
-- Firestore had no way to say that in a rule, so it was said in three places at
-- once — a rule pinning `status == 'pending'`, a rule refusing
-- `verificationStatus` on the user document forever, and two Cloud Functions
-- bridging the gap with the Admin SDK. Here it is a column grant: the badge on
-- `accounts` is not writable by the application role at all, and the only things
-- that move it are the definer functions below.
--
-- What the two triggers cost to get right is worth recording, because the
-- schema inherits both lessons:
--
--   * `onVerificationRequestCreated` fired on its own mirror write. "Measured,
--     not theorised — the emulator test produced 167 notifications from a single
--     submission before this existed." `submittedAt` was the discriminator. Here
--     a resubmission is `submitted_at` changing, and a mirror write is an
--     `UPDATE` of columns the submitter cannot name.
--   * A moderator's `decidedBy` from a PREVIOUS submission stayed on the
--     document, and the next automatic decision "read as that moderator deciding
--     again: a second badge write, a second inbox row, and an audit trail naming
--     a person who never looked at it". Cleared here, in the same trigger, so it
--     cannot be forgotten.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- ---------------------------------------------------------------------------
-- VerificationRules, ported
-- ---------------------------------------------------------------------------
-- "Deliberately only a *format* check, and named so. A Saudi commercial
-- registration is ten digits; confirming that a given ten digits belongs to this
-- contractor needs the national registry (Wathq)."

-- normalise(): "Strips anything that is not a digit — people paste these with
-- spaces and dashes, and rejecting that would be pedantry, not validation."
-- Arabic-Indic digits fold first, because a number typed on an Arabic keyboard
-- is the same number.
CREATE FUNCTION verification_digits(raw text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS
$$ SELECT regexp_replace(ar_digits(raw), '[^0-9]', '', 'g') $$;

-- describeProblem(), verbatim including the Arabic. NULL means the number is
-- usable — the same shape the Dart returns.
CREATE FUNCTION verification_number_problem(kind verification_document, raw text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$
  SELECT CASE
    WHEN verification_digits(coalesce(raw, '')) = '' THEN 'أدخل رقم الوثيقة'
    WHEN kind = 'commercialRegistration'
     AND length(verification_digits(raw)) <> 10
      THEN 'رقم السجل التجاري يتكون من 10 أرقام'
    WHEN kind = 'freelanceCertificate'
     AND length(verification_digits(raw)) NOT BETWEEN 6 AND 20
      THEN 'رقم الوثيقة غير صحيح'
  END
$$;

CREATE FUNCTION verification_number_ok(kind verification_document, raw text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT verification_number_problem(kind, raw) IS NULL $$;

-- ---------------------------------------------------------------------------
-- What the registry's answer means
-- ---------------------------------------------------------------------------
-- The `switch` in `backend/functions/index.js:1697`, as data — the same move
-- `stage_transitions` makes for the payment matrix. A NULL `decided` is
-- "escalates rather than refusing": the request stays pending and a human
-- decides. `notes` are the strings the contractor is actually shown.
CREATE TABLE registry_decisions (
  outcome  registry_outcome PRIMARY KEY,
  decided  verification_status,
  note_ar  text NOT NULL DEFAULT '' CHECK (length(note_ar) <= 500),
  -- [new] An answer that says nothing about the registration: the registry was
  -- down, or never configured. It decides nothing, and it does not use up the
  -- claim it was paid under, so a retry inside the same window can still bring
  -- an answer that does (`mokawlon-e6`).
  transient boolean NOT NULL DEFAULT false,
  CHECK (decided IS NULL OR decided IN ('verified', 'rejected')),
  CHECK (NOT transient OR decided IS NULL)
);
INSERT INTO registry_decisions (outcome, decided, note_ar, transient) VALUES
  -- "Exists, active, and the name lines up. The only automatic approval in this
  -- system, and the only one that is actually earned."
  ('confirmed',    'verified', 'تم التحقق من السجل التجاري', false),
  ('notFound',     'rejected', 'لا يوجد سجل تجاري بهذا الرقم', false),
  ('inactive',     'rejected', 'السجل التجاري غير نشط', false),
  -- "often legitimate — a registry name carries legal boilerplate an app name
  -- does not — so it escalates rather than refusing."
  ('nameMismatch',  NULL,      'السجل التجاري قائم، وطلبك قيد المراجعة اليدوية', false),
  -- "A contractor is never refused because our integration was down or
  -- misconfigured."
  ('unavailable',   NULL,      '', true),
  ('notConfigured', NULL,      '', true);

-- The registry's vocabulary, and what each answer means, are the schema's.
REVOKE INSERT, UPDATE, DELETE ON registry_decisions FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- verification_requests  (`verificationRequests/{contractorPhone}`)
-- ---------------------------------------------------------------------------
-- The document id was the contractor, which is "one live request per
-- contractor, so re-submitting replaces rather than queues" wearing a path.
-- Here it is the primary key.
CREATE TABLE verification_requests (
  account_id      uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,

  -- [doc] contractorName, 120. Kept, unlike the name snapshots the advert
  -- boards drop: this one is evidence. The registry comparison that produced
  -- `registry_outcome` was made against these words, and a name changed
  -- afterwards must not silently rewrite what was checked.
  contractor_name text NOT NULL DEFAULT '' CHECK (length(contractor_name) <= 120),

  -- [doc] document / documentNumber, 40.
  document        verification_document NOT NULL,
  document_number text NOT NULL CHECK (length(document_number) <= 40),
  -- [derived] normalise(), and describeProblem() == null.
  document_digits text GENERATED ALWAYS AS (verification_digits(document_number)) STORED,
  number_well_formed boolean
                  GENERATED ALWAYS AS (verification_number_ok(document, document_number)) STORED,

  -- [doc] documentPath — the file itself lives in `verification_documents`,
  -- which keeps every one ever attached rather than only the latest.
  document_ordinal smallint,

  -- [doc] submittedAt. The contractor's own field, and necessarily so: it is
  -- what tells a genuine resubmission from a mirror write.
  submitted_at    timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),
  -- [new] How many times this contractor has submitted. One row replaces the
  -- last, as it always did; the count is the part that was being thrown away.
  submissions     int NOT NULL DEFAULT 1 CHECK (submissions >= 1),

  -- [doc] status / note. Never `unverified`: that is the absence of a request,
  -- not a state one can be in.
  status          verification_status NOT NULL DEFAULT 'pending'
                    CHECK (status <> 'unverified'),
  note            text NOT NULL DEFAULT '' CHECK (length(note) <= 500),

  -- [doc] registryOutcome / registryName / registryDetail. NULL outcome is
  -- "never scanned" — the six values are what `wathq.js:160` can answer, and
  -- a seventh for "we did not ask" would be a value the registry never returns.
  registry_outcome registry_outcome REFERENCES registry_decisions,
  registry_name   text NOT NULL DEFAULT '' CHECK (length(registry_name) <= 200),
  registry_detail text NOT NULL DEFAULT '' CHECK (length(registry_detail) <= 500),
  registry_checked_at timestamptz,

  -- [doc] lastScanAt — the paid-work cooldown. "One account could hold the
  -- button down on somebody else's invoice." Written only by a claim that won
  -- (`verification_claim_scan`), just before the money is spent, and it
  -- survives a resubmission on purpose: otherwise a caller keeps the window
  -- open forever by resubmitting into it.
  last_scan_at    timestamptz,
  -- [new] Which submission that claim paid for. An answer counts only under the
  -- claim behind it: without this, "the claim is the charge" was a rule the
  -- worker kept rather than one the table did, and an answer with no claim
  -- behind it (a retry path, a second worker) was filed, and a registry
  -- confirmation still verified (`mokawlon-2f`).
  scan_claimed_submissions int CHECK (scan_claimed_submissions >= 1),
  -- [new] Which claim that is. A claim was a submission number and a window, so
  -- a job that hung past its window had its late answer counted under the next
  -- job's claim, where it decided the request (`mokawlon-2f`). The claim now
  -- returns a fresh id, and an answer counts only under the live one.
  scan_claim_id   uuid,

  -- [doc] decidedBy / decidedAt. Empty for automatic decisions.
  decided_by      uuid REFERENCES accounts ON DELETE SET NULL,
  decided_at      timestamptz,

  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  -- Bounded explicitly rather than transitively: `document_number` is capped
  -- at 40 and folding only ever removes characters, but a reader of this table
  -- should not have to prove that to know the width.
  CHECK (length(document_digits) <= 40),
  CHECK (status = 'pending' OR decided_at IS NOT NULL),
  CHECK (decided_by IS NULL OR decided_at IS NOT NULL),
  CHECK ((registry_outcome IS NULL) = (registry_checked_at IS NULL)),
  CHECK (scan_claimed_submissions IS NULL OR last_scan_at IS NOT NULL),
  CHECK ((scan_claim_id IS NULL) = (scan_claimed_submissions IS NULL))
);

-- ---------------------------------------------------------------------------
-- verification_documents
-- ---------------------------------------------------------------------------
-- Every file ever attached, not only the current one. A resubmission replaced
-- the document in Firestore and the previous evidence was gone; a moderator
-- deciding on the third attempt could not see the first two.
--
-- `object_path` is a storage **path**, never a download URL — `verification.dart:
-- 186`: "a Firebase download URL carries a token that grants access regardless
-- of what `storage.rules` says, so persisting one would hand out exactly the
-- access those rules deny." That was a comment; here it is a CHECK.
CREATE TABLE verification_documents (
  account_id   uuid     NOT NULL REFERENCES accounts ON DELETE CASCADE,
  ordinal      smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 50),
  object_path  text     NOT NULL
                 CHECK (length(object_path) BETWEEN 1 AND 400
                        AND object_path !~* '^[a-z][a-z0-9+.-]*:'),
  content_type text     CHECK (content_type IS NULL OR length(content_type) <= 100),
  bytes        bigint   CHECK (bytes IS NULL OR bytes BETWEEN 0 AND 8388608),
  uploaded_at  timestamptz NOT NULL DEFAULT now(),

  -- What the OCR pass concluded. "It is used in exactly one direction: as
  -- grounds to reject." `scan_matched` is NULL when the scan never ran or
  -- failed — unknown, not "no".
  scanned_at   timestamptz,
  scan_ok      boolean,
  scan_matched boolean,
  scan_note    text NOT NULL DEFAULT '' CHECK (length(scan_note) <= 300),
  -- WHICH SUBMISSION THE SCAN ANSWERED. The file outlives the submission that
  -- attached it: a contractor who corrects only the number keeps the same
  -- file, and the scan above still describes the number they replaced. So
  -- `verification_queue` shows a scan only beside the submission it read, and
  -- a "matches" about a number nobody has typed since is not offered as
  -- evidence for the one that replaced it (`mokawlon-e6`). NULL is a scan no
  -- submission can be tied to, which reads as not scanned; the result itself
  -- stays here either way.
  scan_submissions int CHECK (scan_submissions >= 1),

  PRIMARY KEY (account_id, ordinal),
  UNIQUE (account_id, object_path),
  CHECK ((scanned_at IS NULL) = (scan_ok IS NULL)),
  CHECK (scan_ok IS NOT FALSE OR scan_matched IS NULL),
  CHECK (scan_submissions IS NULL OR scanned_at IS NOT NULL)
);

ALTER TABLE verification_requests
  ADD FOREIGN KEY (account_id, document_ordinal)
      REFERENCES verification_documents (account_id, ordinal);

-- The triage queue, with the current document's scan folded back into the shape
-- the screen reads. A request with no document reads exactly as the trigger
-- reported one: not scanned, and nothing held against it. Nor does one whose
-- scan answered an earlier submission: after a resubmission that kept the
-- file, it reads not scanned until the new submission's own scan lands.
CREATE VIEW verification_queue WITH (security_invoker = true) AS
  SELECT r.*,
         a.phone           AS contractor_phone,
         a.name            AS account_name,
         d.object_path     AS document_path,
         coalesce(d.scanned_at IS NOT NULL AND d.scan_ok
                  AND d.scan_submissions = r.submissions, false) AS document_scanned,
         CASE WHEN d.scan_ok AND d.scan_submissions = r.submissions
              THEN d.scan_matched END AS document_matches,
         -- The note follows the scan, not its own emptiness: a scan that
         -- answered this submission shows what the worker wrote, nothing
         -- included, and only a file with no such scan reads "not scanned"
         -- (`mokawlon-2f`).
         CASE WHEN d.scan_submissions = r.submissions AND d.scanned_at IS NOT NULL
              THEN d.scan_note ELSE 'not scanned' END AS document_scan_note,
         -- What the registry's answer decided, not what such an answer can
         -- decide: shown only when it is the decision the request carries, and
         -- nobody made it. A confirmation held for a scan has decided nothing
         -- yet, and one a mismatch or a moderator overruled decided nothing
         -- either; a screen reading "verified" beside "pending" would invite
         -- approving it without looking at the image (`mokawlon-2f`). A held
         -- confirmation a moderator then approved is the moderator's decision:
         -- the kinds match by coincidence, and the badge was granted by hand
         -- (`mokawlon-e6`). Only `verification_decide` writes `decided_by`.
         CASE WHEN rd.decided = r.status AND r.decided_by IS NULL THEN rd.decided END AS registry_decision
    FROM verification_requests r
    JOIN accounts a ON a.id = r.account_id
    LEFT JOIN verification_documents d
           ON d.account_id = r.account_id AND d.ordinal = r.document_ordinal
    LEFT JOIN registry_decisions rd ON rd.outcome = r.registry_outcome;

-- "Oldest first ... *ascending* is the right discipline for a queue with a
-- ceiling: when it truncates, what falls off the end is the requests that
-- arrived a minute ago, not the contractor who has been waiting a fortnight."
CREATE INDEX verification_queue_pending ON verification_requests (submitted_at, account_id)
  WHERE status = 'pending';
CREATE INDEX verification_decided ON verification_requests (decided_at DESC, account_id)
  WHERE decided_at IS NOT NULL;
CREATE INDEX verification_decider ON verification_requests (decided_by)
  WHERE decided_by IS NOT NULL;
CREATE INDEX verification_by_number ON verification_requests (document_digits);
CREATE INDEX verification_registry ON verification_requests (registry_outcome)
  WHERE registry_outcome IS NOT NULL;
CREATE INDEX verification_documents_unscanned ON verification_documents (account_id, ordinal)
  WHERE scanned_at IS NULL;

CREATE TRIGGER verification_requests_touch BEFORE UPDATE ON verification_requests
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- "These are business identity papers." The queue is moderators only; analytics
-- keeps the funnel — how many, how long, which way — and none of the papers.
SELECT app_hide_cols('verification_requests', 'mokawlon_ro'::regrole, ARRAY[
  'contractor_name', 'document_number', 'document_digits',
  'registry_name', 'registry_detail', 'note', 'scan_claim_id']);
SELECT app_hide_cols('verification_documents', 'mokawlon_ro'::regrole, ARRAY[
  'object_path', 'scan_note']);

-- Everything the trigger and the definer functions own. What is left is the
-- submission itself: the seven fields the create rule pins, and nothing else.
SELECT app_lock_cols('verification_requests', ARRAY[
  'account_id', 'status', 'note', 'submissions',
  'registry_outcome', 'registry_name', 'registry_detail', 'registry_checked_at',
  'last_scan_at', 'scan_claimed_submissions', 'scan_claim_id', 'decided_by', 'decided_at', 'created_at'],
  ARRAY['account_id']::text[]);
SELECT app_lock_cols('verification_documents', ARRAY[
  'account_id', 'ordinal', 'object_path', 'uploaded_at',
  'scanned_at', 'scan_ok', 'scan_matched', 'scan_note', 'scan_submissions'],
  ARRAY['account_id', 'ordinal', 'object_path', 'uploaded_at']::text[]);

-- ---------------------------------------------------------------------------
-- The submission
-- ---------------------------------------------------------------------------
CREATE FUNCTION trg_verification_submit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE problem text;
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;

  -- A resubmission is `submitted_at` moving, or the evidence changing. The
  -- mirrors below are columns the submitter cannot name, so a mirror write
  -- cannot look like either and re-run the paid checks.
  --
  -- THE EVIDENCE COUNTS ON ITS OWN. This used to return whenever `submitted_at`
  -- stayed put, so a verified contractor could replace the registration number
  -- a moderator had checked and keep the badge on a number nobody had looked at
  -- (`mokawlon-90`). The live rules send every client edit back to `pending`
  -- (`firestore.rules:2123-2140`), but the live function's loop guard skips an
  -- edit that keeps `submittedAt`, so the live badge has the same hole. Here a
  -- change to anything that was checked — the name, the kind of document, its
  -- number, or which file — is a resubmission. It runs the whole reset below,
  -- and the registry's answer about the old number goes with it (`mokawlon-2f`).
  IF TG_OP = 'UPDATE'
     AND NEW.submitted_at IS NOT DISTINCT FROM OLD.submitted_at
     AND (NEW.contractor_name, NEW.document, NEW.document_number, NEW.document_ordinal)
         IS NOT DISTINCT FROM
         (OLD.contractor_name, OLD.document, OLD.document_number, OLD.document_ordinal) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND (NEW.status <> 'pending' OR NEW.note <> ''
       OR NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL
       OR NEW.registry_outcome IS NOT NULL OR NEW.last_scan_at IS NOT NULL) THEN
    RAISE EXCEPTION 'a client may only ever ask; the platform decides'
      USING ERRCODE = '23514';
  END IF;

  -- Every mirror goes back to nothing — including `decided_by`, which is the
  -- one that was left behind and made an automatic decision read as a
  -- moderator's second look.
  NEW.status := 'pending';
  NEW.note := 'تم استلام طلبك وهو قيد المراجعة';
  NEW.decided_by := NULL;
  NEW.decided_at := NULL;
  NEW.registry_outcome := NULL;
  NEW.registry_name := '';
  NEW.registry_detail := '';
  NEW.registry_checked_at := NULL;
  IF TG_OP = 'UPDATE' THEN
    NEW.submissions := OLD.submissions + 1;
    -- The cooldown is the one thing a resubmission does not reset.
    NEW.last_scan_at := OLD.last_scan_at;
    -- An edit of the evidence is dated when it arrived, so the oldest-first
    -- queue sees a new submission, not one that kept its old place in line.
    IF NEW.submitted_at IS NOT DISTINCT FROM OLD.submitted_at THEN
      NEW.submitted_at := now();
    END IF;
  END IF;

  -- "It rejects outright on a malformed number, which is most bad submissions
  -- and costs nothing to catch." Free, certain, and in the same statement.
  problem := verification_number_problem(NEW.document, NEW.document_number);
  IF problem IS NOT NULL THEN
    NEW.status := 'rejected';
    NEW.note := problem;
    NEW.decided_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER verification_submit BEFORE INSERT OR UPDATE ON verification_requests
  FOR EACH ROW EXECUTE FUNCTION trg_verification_submit();

-- The badge follows the request, whatever moved it — the automatic path, the
-- registry, or a moderator — so no caller can apply one and forget the other.
-- SECURITY DEFINER because `accounts.verification_status` is not writable by
-- the application role at all, which is the point.
CREATE FUNCTION trg_verification_badge() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A write that moves neither the status nor its note leaves the account row
  -- alone: a scan stamping its cooldown is no reason to rewrite a hot row.
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.note IS NOT DISTINCT FROM OLD.note THEN
    RETURN NULL;
  END IF;
  UPDATE accounts
     SET verification_status = NEW.status,
         verification_note = left(NEW.note, 500),
         -- AND «EVERY TRIGGER THAT WRITES now() HAS AN app_is_etl() GUARD» IS
         -- NOT THE INVARIANT, which is why no lint asserts it. `mokawlon-90`
         -- swept all forty trigger functions: five write `now()`
         -- unconditionally and all five open with the bypass, including
         -- `trg_messages_insert`, where every migrated message dated migration
         -- day would collapse a chat history. Four write it without one, and
         -- each is correct for its own reason — `row_arrival` because `now()`
         -- IS the meaning (the restore drill reads it as arrival time),
         -- `trg_reviews_aggregate` because the source has no rating timestamp,
         -- `trg_application_approval` because today's export holds no approved
         -- application, and this one.
         --
         -- The badge was the outlier because it needed the ETL to RUN it rather
         -- than to skip it: the badge must be set, it just had to be dated
         -- correctly. A bypass would have been the wrong fix and the house
         -- idiom would have hidden the bug, and a lint demanding the guard
         -- would have flagged this line before the fix AND gone on flagging it
         -- after. The real invariant is narrower and cannot be asserted
         -- mechanically: a trigger may write `now()` only where the source has
         -- no better answer, and the four that do are each true for a reason
         -- that is written beside them.
         --
         -- `NEW.decided_at` BEFORE `now()`, or every migrated badge is dated
         -- migration day. `mokawlon-3a` proved it end to end in the ETL's own
         -- session context:
         --
         --     verification_requests.decided_at  2026-09-02 22:24:46+00  (correct)
         --     accounts.verified_at              2026-09-11 09:24:41+00  (today)
         --     source users.verifiedAt           2026-09-02T22:24:48Z
         --
         -- and `verifiedAt` is a live field in both `webapp/src/lib/models/
         -- user.ts` and `company_model.dart`, so it is on the screen. The true
         -- date was never lost — `verification_requests_check` forces
         -- `decided_at IS NOT NULL` for any decided row, the declaration doing
         -- its job — it just did not reach the badge.
         --
         -- Correct on the live path too, and that is why it is safe to prefer:
         -- a client cannot set `decided_at` at all (`trg_verification_submit`
         -- raises), and the platform writes `status` and `decided_at` in the
         -- same statement, so `NEW.decided_at` IS the moment of the decision.
         -- `now()` remains for the row that somehow carries neither.
         verified_at = CASE WHEN NEW.status = 'verified'
                            THEN coalesce(verified_at, NEW.decided_at, now()) END
   WHERE id = NEW.account_id;
  RETURN NULL;
END $$;
-- DELETE IS NOT THE CONTRACTOR'S. `mokawlon_app` held it, the policy is
-- `FOR ALL` so it covered DELETE, and the badge trigger had no DELETE arm — so
-- a signed-in contractor could destroy their own verification request and KEEP
-- THE VERIFIED BADGE. `mokawlon-3a` proved it as the app role on its own
-- connection with a real session identity: request deleted, 0 remaining,
-- `verification_status` still `verified`.
--
-- Not a judgement about whether these records matter: this schema made that
-- call five times already — `complaint_evidence`, `complaint_timeline`,
-- `negotiation_rounds`, `plan_stage_events` and `registry_decisions` are all
-- undeletable by the app. These two were the only rows carrying regulatory
-- evidence that it could destroy.
--
-- The asymmetry is the tell: `trg_verification_submit` raises «a client may
-- only ever ask; the platform decides» on the way IN, and there was nothing on
-- the way out. A contractor withdrawing a PENDING request would be a narrow
-- `FOR DELETE` policy with `status = 'pending'` in its USING clause — a
-- decision, rather than the `FOR ALL` that was written for SELECT and INSERT.
REVOKE DELETE ON verification_requests, verification_documents FROM mokawlon_app;

-- NOT `UPDATE OF status, note`. That fires only when a statement NAMES one of
-- them, and a resubmission names `submitted_at`: `trg_verification_submit`
-- moves the status back to pending in a BEFORE trigger, which does not count.
-- So a verified contractor who resubmitted stayed verified on their profile
-- while the request sat in the queue, and one who resubmitted a malformed
-- number was refused on the request and still verified on the profile. The
-- live function wrote the badge on every genuine resubmission
-- (`backend/functions/index.js:1733`). The function compares values instead, so it
-- answers to what changed rather than to how the statement was spelled.
CREATE TRIGGER verification_badge AFTER INSERT OR UPDATE
  ON verification_requests FOR EACH ROW EXECUTE FUNCTION trg_verification_badge();

-- AND THE BADGE DOES NOT OUTLIVE ITS EVIDENCE. The trigger above had no DELETE
-- arm, so a deleted request left `verification_status = 'verified'` standing
-- with nothing behind it. `mokawlon-3a` found it from the other side — the app
-- role held DELETE — and that grant is revoked in `0180`, which is the real
-- fix. This is the half that survives the owner and the ETL: a derived value
-- must not be able to disagree with its source by any route the source can
-- take, which is the third time this week that has been the answer.
CREATE FUNCTION trg_verification_badge_gone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE accounts
     SET verification_status = 'unverified', verified_at = NULL, verification_note = ''
   WHERE id = OLD.account_id
     AND NOT EXISTS (SELECT 1 FROM verification_requests r WHERE r.account_id = OLD.account_id);
  RETURN NULL;
END $$;
CREATE TRIGGER verification_badge_gone AFTER DELETE ON verification_requests
  FOR EACH ROW EXECUTE FUNCTION trg_verification_badge_gone();

-- ---------------------------------------------------------------------------
-- Decision Y — a rename sends the badge back to review
-- ---------------------------------------------------------------------------
-- The same sentence as the trigger above, for a different field: THE BADGE MUST
-- NOT OUTLIVE ITS EVIDENCE. A badge is given for a NAME and a registration
-- number checked together, but the name on the profile is the contractor's own
-- to change at any moment and nothing reacted when they did — so the checkmark
-- stayed beside whatever name they picked next. The live app has the same gap.
-- Owner, 11 Sep 2026: re-check on rename.
--
-- BY VALUE, NOT `UPDATE OF name`, and the trigger above records what that costs:
-- `UPDATE OF status, note` fired only when a statement NAMED one of them, and a
-- resubmission names `submitted_at` — so a verified contractor who resubmitted
-- stayed verified while the request sat in the queue. A value comparison answers
-- to what changed rather than to how the statement was spelled.
--
-- ONLY FROM `verified`, which is where this departs from the email precedent it
-- otherwise copies. Clearing a timestamp is idempotent; this writes an ENUM with
-- intermediate states, so an unconditional reset would knock a PENDING request
-- back to `unverified` and out of the moderator's queue over a name change
-- nobody has looked at yet.
--
-- AND IT LEAVES `nafath_verified_at` ALONE. Nafath verifies a legal identity,
-- not a trade name; discarding it because a display name changed would revoke
-- something the owner never asked to revoke. `trg_verification_badge_gone` draws
-- the same line.
--
-- The exemption clause is the email precedent's, carrying its two findings: a
-- statement that ALSO writes the verification stamp is the definer's own
-- decision and is left alone — but only when the stamp is NEWER, because a row
-- copy, or an ORM writing every column, would otherwise carry across a
-- verification nobody made.
--
-- WHAT IT DOES NOT DO IS RE-QUEUE THE REQUEST. `trg_verification_submit` already
-- returns a request to `pending` and clears its mirrors, but it fires on the
-- contractor's OWN resubmission. Forging one here would file a request they did
-- not submit, still carrying the old checked name in `contractor_name` — a queue
-- entry that misrepresents what it is asking about. The badge drops; resubmitting
-- is theirs, and it re-queues through the path that already exists.
-- FOLDED, NOT RAW (`mokawlon-2f`, who measured it). `ar_fold` is IMMUTABLE and is
-- what this schema's own generated `name_folded` is built on, so the two strings
-- it equates are already one name here. The common edits are cosmetic — a
-- missing space, ة against ه, a diacritic — and dropping a badge because someone
-- fixed a typo in their own name costs the contractor the checkmark and a
-- moderator a queue slot for no change in who they are.
--
-- WHERE THE FOLD STOPS, MEASURED PAIR BY PAIR (`mokawlon-3a`). It normalises
-- letters only: أإآٱءةىئؤ to اااااهييو, tatweel and harakat stripped, whitespace
-- collapsed, latin lowercased. Digits survive in BOTH scripts, and so do
-- punctuation and a trailing dot — so the collision that would actually matter
-- here does not exist: «مؤسسة البناء ١» and «... ٢» are different businesses and
-- stay apart, rather than one inheriting the other's badge on a rename.
--
-- THE ONE GENUINE EQUATE A PERSON WOULD DISPUTE is ى against ي: «مؤسسة على» and
-- «مؤسسة علي» fold together, and those are different words — على the preposition,
-- علي the name. Every other equated pair is one spelling of one word, which is
-- the cosmetic class this clause exists for. Left as it is deliberately:
-- removing ى/ي would bring back the typo-costs-a-badge bug this fixed, for one
-- case. Recorded so the next person weighing the fold has the measurement rather
-- than the worry.
--
-- WHAT THAT TRADE LOOKS LIKE FROM THE OUTSIDE, since the helper-level statement
-- does not show that it reaches the badge (`mokawlon-2f`, measured end to end): a
-- verified «شركة على للمقاولات» renamed to «شركة علي للمقاولات» KEEPS its badge.
-- Measured beside it, the case that must not: a verified «مؤسسة البناء ١» renamed
-- to «... ٢» loses it, so a numbered branch cannot inherit another's badge.
--
-- CONSIDERED AND NOT TAKEN: recording whether the new name still matches
-- `registry_name`, which would turn a queue item from "why is this here" into
-- "this no longer matches the registry" for one comparison. The only place to
-- put it is `verification_note`, which the contractor reads — so it would mint
-- user-facing Arabic copy nobody has approved, the same line decision P drew
-- about the wording of a refusal. It belongs with whoever writes that copy.
CREATE FUNCTION trg_accounts_rename_unverifies() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- THE LOADER IS NOT A RENAME, and this is LATENT rather than live. Measured:
  -- accounts.mjs INSERTs `name` and its only accounts UPDATE writes `slug`, so
  -- the initial load never reaches a BEFORE UPDATE on a changed name. What makes
  -- it reachable is the delta sync during the drain, and any backfill touching a
  -- verified contractor's name — there it would un-verify in bulk, and surface
  -- only as a lower badge count if somebody compared. Every other trigger in
  -- this file opens with this line; its absence here was the anomaly, not a
  -- decision (`mokawlon-2f`). `trg_accounts_email_unverified` still lacks one:
  -- same shape, pre-existing, not part of this change.
  IF app_is_etl() THEN RETURN NEW; END IF;
  NEW.verification_status := 'unverified';
  NEW.verified_at         := NULL;
  NEW.verification_note   := '';
  RETURN NEW;
END $$;
CREATE TRIGGER accounts_rename_unverifies BEFORE UPDATE ON accounts
  FOR EACH ROW WHEN (ar_fold(OLD.name) IS DISTINCT FROM ar_fold(NEW.name)
                     AND OLD.verification_status = 'verified'
                     AND NOT (NEW.verified_at IS NOT NULL
                              AND (OLD.verified_at IS NULL
                                   OR NEW.verified_at > OLD.verified_at)))
  EXECUTE FUNCTION trg_accounts_rename_unverifies();

-- ---------------------------------------------------------------------------
-- The paid checks
-- ---------------------------------------------------------------------------
-- SCAN_COOLDOWN_MS, `backend/functions/index.js:1506`: "Ten minutes is far longer than
-- the two paid calls take and far shorter than a person fixing a rejected
-- number, so no genuine resubmission ever meets it."
CREATE FUNCTION verification_scan_cooldown() RETURNS interval
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT interval '10 minutes' $$;

-- THE CLAIM IS TAKEN BEFORE THE MONEY IS SPENT. This was `verification_may_scan`,
-- a read, and the window was stamped only when a paid answer came back. A
-- worker that asked and then paid was check-then-act: five edits in two seconds
-- queued five jobs, all five read a window nobody had opened yet, and all five
-- paid (`mokawlon-e6`). The live function has the same shape, stamping
-- `lastScanAt` at the end of its run. Here the check and the charge are one
-- statement, so concurrent claims queue on the row and one wins per window. A
-- job that loses pays nothing and is dropped; one that wins and then fails has
-- still spent its window, because a lost answer is cheaper than a second bill.
-- The claim is the charge, so no answer charges anything; and it names the
-- submission it paid for, because an answer counts only under the claim behind
-- it (`mokawlon-2f`).
--
-- `status = 'pending'` covers the number too: the submission trigger rejects a
-- malformed one in the statement that wrote it, so a pending request always has
-- a number worth paying to corroborate, and a decided one is not paid for again.
--
-- THE CLAIM HAS AN IDENTITY. It returns a fresh id, or NULL when it is lost, and
-- an answer counts only under the live claim's id (`mokawlon-2f`).
CREATE FUNCTION verification_claim_scan(p_account uuid, p_submissions int)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE claim uuid;
BEGIN
  IF NOT (app_is_system() OR app_is_etl()) THEN
    RAISE EXCEPTION 'the paid checks answer to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR p_submissions IS NULL THEN
    RAISE EXCEPTION 'a claim names the request and the submission it would pay for'
      USING ERRCODE = '22023';
  END IF;
  UPDATE verification_requests
     SET last_scan_at = now(), scan_claimed_submissions = p_submissions,
         scan_claim_id = gen_random_uuid()
   WHERE account_id = p_account
     AND submissions = p_submissions
     AND status = 'pending'
     AND (last_scan_at IS NULL OR now() - last_scan_at >= verification_scan_cooldown())
  RETURNING scan_claim_id INTO claim;
  RETURN claim;
END $$;

-- One OCR pass, recorded. "A document that does not contain the number the
-- contractor typed is wrong, and saying so immediately is both certain and
-- useful. A document that does contain it is merely consistent, and still goes
-- to a human." A failed scan is never held against them.
CREATE FUNCTION verification_record_scan(p_account uuid, p_claim uuid, p_ordinal int,
                                         p_ok boolean, p_matched boolean, p_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE read_submissions int; read_ordinal smallint; read_claimed int; read_window timestamptz;
        read_claim uuid; read_status verification_status;
BEGIN
  -- The worker reports what it paid for; nobody else reports anything. Without
  -- this line any caller could reject a competitor's pending request by
  -- claiming a failed match on it — the badge column is closed to the
  -- application role, and this function is one of the few things that is not.
  IF NOT (app_is_system() OR app_is_etl()) THEN
    RAISE EXCEPTION 'the scanner answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  -- A SCAN THAT SUCCEEDED HAS AN ANSWER. With `p_matched` NULL and `p_ok` true,
  -- `scan_matched` was set to NULL and the rejection below — `IF p_ok AND NOT
  -- p_matched` — did not fire, because `NOT NULL` is NULL. So the request stayed
  -- `pending` with its paid window already spent, and the case became
  -- un-rescannable and undecided at the same time, from one missing boolean in
  -- the worker's reply. Money spent, nothing learned, nobody told. `p_ok =
  -- false` carries no answer by definition and is unaffected. (The one-NULL
  -- probe, against the worker's own fixture.)
  IF p_ok IS NULL OR (p_ok AND p_matched IS NULL) THEN
    RAISE EXCEPTION 'a scan that succeeded must say whether the document matched'
      USING ERRCODE = '22023';
  END IF;
  IF p_account IS NULL OR p_claim IS NULL OR p_ordinal IS NULL THEN
    RAISE EXCEPTION 'a scan names the request, the claim it was paid under, and the file it read'
      USING ERRCODE = '22023';
  END IF;
  -- THE REQUEST IS HELD BEFORE IT IS READ. What follows compares what the
  -- worker read with what the request holds, then writes on the strength of
  -- that, and under READ COMMITTED those are separate moments: a resubmission
  -- committing between them was judged by the answer about what it replaced,
  -- and rejected on a mismatch it never had (`mokawlon-e6`). Locking the row
  -- first makes them one moment. A resubmission already in flight is waited
  -- for and then read as it now stands; one that arrives later waits for this
  -- answer to be filed, and resets the request after it.
  SELECT r.submissions, r.document_ordinal, r.scan_claimed_submissions, r.last_scan_at,
         r.scan_claim_id, r.status
    INTO read_submissions, read_ordinal, read_claimed, read_window, read_claim, read_status
    FROM verification_requests r WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such verification request' USING ERRCODE = '23503';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM verification_documents
                  WHERE account_id = p_account AND ordinal = p_ordinal) THEN
    RAISE EXCEPTION 'no document to scan' USING ERRCODE = '23514';
  END IF;
  -- ONLY ON A REQUEST STILL WAITING FOR IT. A verdict can land while the paid
  -- job is out, a moderator's or the registry's, and the scan used to file under
  -- it anyway: a document could read "does not match" under a verified badge,
  -- or have the evidence an automatic rejection rested on rewritten
  -- (`mokawlon-2f`). So the worker answers the scan before the registry, as the
  -- live function does; a registry verdict filed first leaves that scan unfiled.
  IF read_status <> 'pending' THEN
    RETURN false;
  END IF;
  -- AND ONLY UNDER THE CLAIM THAT PAID FOR IT: the live claim's own id, while
  -- the submission it was taken for is still the request's, inside its window.
  -- A claim used to be a submission number and a window, so a job that hung
  -- past its window had its late answer counted under the next job's claim,
  -- where it decided the request (`mokawlon-2f`). An answer with no claim, an
  -- overtaken one, one for the submission before, or one after the window
  -- changes nothing, and says so with `false`: whatever moved on has queued a
  -- job of its own.
  IF read_claim IS DISTINCT FROM p_claim
     OR read_claimed IS DISTINCT FROM read_submissions
     OR now() - read_window >= verification_scan_cooldown() THEN
    RETURN false;
  END IF;
  -- AND ONLY ON WHAT IT READ. This used to file the answer under whichever file
  -- the request pointed at when the answer arrived, so a contractor who
  -- attached a second file during the scan had file 2 marked scanned and
  -- matched on the strength of file 1 (`mokawlon-2f`).
  IF read_ordinal IS DISTINCT FROM p_ordinal THEN
    RETURN false;
  END IF;
  -- ONE CLAIM BUYS ONE SCAN THAT COUNTS. An answer did not use up its claim, so
  -- inside one window a second, different answer was still filed: a retry path
  -- or a second worker could turn a match into a rejection (`mokawlon-e6`). A
  -- scan that worked, filed since this claim was taken, is the claim's scan. A
  -- scan that failed is not an answer, so it leaves room for a retry under the
  -- same claim, inside its window; the worker bounds those retries. Two answers
  -- in flight together queue on the request lock taken above.
  IF EXISTS (SELECT 1 FROM verification_documents d
              WHERE d.account_id = p_account AND d.ordinal = p_ordinal
                AND d.scan_ok
                AND d.scanned_at >= read_window) THEN
    RETURN false;
  END IF;
  UPDATE verification_documents
     SET scanned_at = now(), scan_ok = p_ok,
         scan_matched = CASE WHEN p_ok THEN p_matched END,
         scan_note = left(coalesce(p_note, ''), 300),
         scan_submissions = read_submissions
   WHERE account_id = p_account AND ordinal = p_ordinal;
  IF p_ok AND NOT p_matched THEN
    UPDATE verification_requests
       SET status = 'rejected', decided_at = now(),
           note = 'رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة.'
     WHERE account_id = p_account AND status = 'pending';
  ELSIF p_ok THEN
    -- BOTH ANSWERS, EITHER ORDER. A confirmation that arrived before this scan
    -- was recorded and left waiting; a scan that worked under the same claim
    -- completes the pair, so it decides now, as the registry answer would have
    -- had the scan come first. Without this, a failed scan, then the
    -- confirmation, then a retried scan that matched left the request pending
    -- with both answers in hand (`mokawlon-2f`).
    UPDATE verification_requests r
       SET status = rd.decided, decided_at = now(), note = rd.note_ar
      FROM registry_decisions rd
     WHERE r.account_id = p_account AND r.status = 'pending'
       AND rd.outcome = r.registry_outcome AND rd.decided = 'verified'
       AND r.registry_checked_at >= r.last_scan_at;
  END IF;
  RETURN true;
END $$;

-- The registry gets the last word, and what each word means is a row in
-- `registry_decisions` rather than a branch in a handler.
CREATE FUNCTION verification_record_registry(p_account uuid, p_claim uuid,
                                             p_outcome registry_outcome,
                                             p_name text DEFAULT NULL,
                                             p_detail text DEFAULT NULL)
RETURNS verification_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d registry_decisions%ROWTYPE; result verification_status; decides verification_status; says text;
BEGIN
  -- Same door, and this is the one that opens onto `verified`: `confirmed` is
  -- an automatic approval, so an ungated caller could hand themselves the badge
  -- this whole migration exists to make unwritable.
  IF NOT (app_is_system() OR app_is_etl()) THEN
    RAISE EXCEPTION 'the registry answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR p_claim IS NULL OR p_outcome IS NULL THEN
    RAISE EXCEPTION 'a registry answer names the request, the claim it was paid under, and what it said'
      USING ERRCODE = '22023';
  END IF;
  -- HELD BEFORE IT IS READ. This answer reads the scan's evidence before it
  -- writes, and the scan reads this one's, so both take the request's lock
  -- first: two answers in flight together then decide together (`mokawlon-2f`).
  PERFORM 1 FROM verification_requests WHERE account_id = p_account FOR UPDATE;
  SELECT * INTO d FROM registry_decisions WHERE outcome = p_outcome;
  -- A CONFIRMATION IS NOT PROOF OF WHO IS ASKING. The registry confirms that a
  -- number and a name belong together, and both are public: anyone can type a
  -- real company's. Only the scan ties the request to somebody holding the
  -- document, so `confirmed` verifies only together with a scan that worked,
  -- filed for the current document under this claim, whichever arrives second:
  -- here when the scan came first, and in `verification_record_scan` when it
  -- comes after. A scan that worked but did not match has already rejected the
  -- request. With no document, or no scan that worked, the confirmation is
  -- recorded and the request waits for a person instead of taking the badge
  -- (`mokawlon-e6`, `mokawlon-2f`). The registry's rejections need no image and
  -- apply as they are.
  decides := d.decided;
  says := d.note_ar;
  IF d.decided = 'verified' AND NOT EXISTS (
       SELECT 1 FROM verification_requests r
         JOIN verification_documents doc
           ON doc.account_id = r.account_id AND doc.ordinal = r.document_ordinal
        WHERE r.account_id = p_account
          AND doc.scan_ok
          AND doc.scanned_at >= r.last_scan_at) THEN
    decides := NULL;
    -- A note true of every hold. The image may be missing, unreadable, or
    -- scanned under an earlier claim, and the queue shows which (`mokawlon-2f`).
    says := 'السجل التجاري قائم، وطلبك قيد المراجعة اليدوية';
  END IF;
  -- AND ONLY UNDER THE CLAIM THAT PAID FOR IT. A lookup takes seconds, and a
  -- contractor who swapped the number meanwhile put the request back to
  -- pending, so an answer about the old number fitted `status = 'pending'`
  -- exactly and `confirmed` verified the new one: the automatic badge on a
  -- number nobody looked up (`mokawlon-2f`). An answer now counts only for the
  -- live claim's own id, while the submission that claim was taken for is still
  -- the request's, inside its window; anything else changes nothing and
  -- returns NULL, and the worker drops it (`mokawlon-2f`).
  UPDATE verification_requests
     SET registry_outcome = p_outcome, registry_checked_at = now(),
         registry_name = left(coalesce(p_name, ''), 200),
         registry_detail = left(coalesce(p_detail, ''), 500),
         status = coalesce(decides, status),
         note = CASE WHEN says <> '' THEN says ELSE note END,
         decided_at = CASE WHEN decides IS NOT NULL THEN now() ELSE decided_at END
   WHERE account_id = p_account AND status = 'pending'
     AND scan_claim_id = p_claim
     AND scan_claimed_submissions = submissions
     AND now() - last_scan_at < verification_scan_cooldown()
     -- One claim buys one registry answer that counts: an outcome that says
     -- something about the registration, recorded since this claim was taken,
     -- is the claim's answer, so a name mismatch cannot be followed by a
     -- confirmation under the same claim. A transient one leaves room for a
     -- retry inside the window (`mokawlon-e6`).
     AND NOT EXISTS (SELECT 1 FROM registry_decisions rd
                      WHERE rd.outcome = verification_requests.registry_outcome
                        AND NOT rd.transient
                        AND verification_requests.registry_checked_at >= verification_requests.last_scan_at)
  RETURNING status INTO result;
  RETURN result;
END $$;

-- ---------------------------------------------------------------------------
-- The human decision
-- ---------------------------------------------------------------------------
-- Two Cloud Functions, an Eventarc redelivery guard, a `decidedBy` moderator
-- re-check and a deterministic notification id existed to make this one
-- statement idempotent and authorised. It is one statement.
CREATE FUNCTION verification_decide(p_account uuid, p_submissions int,
                                    p_status verification_status, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE seen int;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- The only door of the four with ONE party: the account being judged is named
  -- in the argument, so there is no second interest to forget.
  IF accounts_related(app_account_id(), p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'a verdict is verified or rejected' USING ERRCODE = '23514';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a verdict names the submission it judged' USING ERRCODE = '22023';
  END IF;
  -- A VERDICT IS ON THE SUBMISSION THE MODERATOR OPENED. A moderator's screen
  -- stays open for minutes, and the click verified whatever the row held at
  -- that instant, a number swapped in after they looked included
  -- (`mokawlon-2f`). The queue shows `submissions`, and the verdict carries it
  -- back. A request that has moved on is refused, distinctly from one that does
  -- not exist, as `plan_accept` does. A moderator may still change their mind
  -- about the submission they looked at.
  SELECT r.submissions INTO seen FROM verification_requests r
   WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such verification request' USING ERRCODE = '23503';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the request changed after it was opened; review it again'
      USING ERRCODE = '23514';
  END IF;
  UPDATE verification_requests
     SET status = p_status,
         note = left(coalesce(nullif(btrim(coalesce(p_note, '')), ''),
                              CASE WHEN p_status = 'verified'
                                   THEN 'تم توثيق حسابك بعد المراجعة'
                                   ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500),
         decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION verification_decide(uuid, int, verification_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION verification_decide(uuid, int, verification_status, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- Where every field of a `verificationRequests` document lands
-- ---------------------------------------------------------------------------
--   contractorPhone   -> account_id (the document id, which was the phone)
--   contractorName    -> contractor_name — evidence, so kept
--   document          -> document
--   documentNumber    -> document_number, and document_digits [derived]
--   documentPath      -> verification_documents.object_path
--   submittedAt       -> submitted_at + legacy_date_text
--   status / note     -> status / note
--   documentScanned   -> verification_documents.scan_ok
--   documentMatches   -> verification_documents.scan_matched
--   documentScanNote  -> verification_documents.scan_note
--   registryOutcome   -> registry_outcome  (NULL = never asked)
--   registryName      -> registry_name
--   registryDetail    -> registry_detail
--   lastScanAt        -> last_scan_at
--   decidedBy         -> decided_by
--   decidedAt         -> decided_at
--
-- The three scan fields move to the file they describe rather than being
-- mirrored beside it: `verification_queue` puts them back under the names the
-- triage screen reads, and one fact keeps one home. `scan_submissions` has no
-- field in the source, which never said which submission a scan answered; the
-- loader ties one only where the scan's own run wrote last, which is strong
-- evidence rather than proof (`backend/etl/src/load/moderation.mjs`).
