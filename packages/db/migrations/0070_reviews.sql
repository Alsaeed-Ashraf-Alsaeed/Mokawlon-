-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Reviews — and the payoff for everything `0050_engagements` set up.
--
-- ## The entitlement, as one foreign key
--
-- "You may only review someone who hired you, for that job" costs the rules
-- file five helper functions (`hiredTogether`, `hireCovers`, `hasHired`,
-- `reviewIdIsMine`, `projectDateOk`) and two billed cross-document `get()`s on
-- every review write — two because a hire may be filed under either party and
-- a rule cannot know which.
--
-- Below it is:
--
--   FOREIGN KEY (engagement_id, rater_id, subject_id)
--     REFERENCES engagement_parties (engagement_id, account_id, counterparty_id)
--
-- One index lookup, checked by the database. What it guarantees is that a review
-- NAMES A PARTY ROW THAT EXISTS — measured as the owner with `app.role='etl'`, a
-- review pointing at an invented engagement is refused 23503, so the key binds
-- every role and not merely the app one.
--
-- An earlier version of this sentence said `engagement_parties` "is written only
-- by the approval trigger and revoked from the app role, so a review with no
-- hire behind it cannot be inserted by any code path at all". The conclusion
-- survives; all three of its reasons were wrong, and each was checkable.
--
--   THE WRITER. Not the approval trigger. `trg_engagement_parties` is AFTER
--   INSERT ON engagements (0050) — the approval trigger writes the ENGAGEMENT
--   and the parties follow. Anything that can insert an engagement gets them.
--
--   "ANY CODE PATH AT ALL" forgets the roles the revoke does not cover — and the
--   revoke is wider than the sentence implies: the app holds SELECT on
--   `engagement_parties` and INSERT on NEITHER table, so it cannot create an
--   engagement either, checked by column rather than by table (`mokawlon-2f`).
--   Built,
--   not derived: as `app.role='etl'`, an engagement with NO application of any
--   status inserts fine, and both party rows are created for it —
--       ETL -> engagements (no application at all) : ACCEPTED
--       CONTROL parties auto-created = 2 (contractor, customer),
--               applications of ANY status = 0
--   So through the doors an approved application is the only way in, and off
--   them the loader is a second way. That is deliberate rather than a hole:
--   `packages/etl/src/load/engagements.mjs` exists to carry legacy `hires`, and
--   it quarantines the ones with nothing behind them under
--   `hire_without_approval`. The policing is in the loader, not the schema.
--
--   AND THE REFUSAL, when the fabricated hire was then reviewed, did not come
--   from this key at all: 23514 «work has not started on this job yet» —
--   decision N's timing gate. The key was SATISFIED by the invented party row.
--
-- So the honest statement is narrower and still worth having: the key makes the
-- entitlement unforgeable BY THE APP, which is the role every request runs as,
-- and it costs one index lookup instead of the two billed reads the rules paid.
--
-- THAT SENTENCE NEEDED A DIFFERENT FIXTURE THAN THE ONE ABOVE, and `mokawlon-3a`
-- built it. The 23503 readings here are on the ETL path, where the gate returns
-- early — they show the key binding a role that has ALREADY bypassed the gate,
-- not the key answering for the app. An invented engagement_id can never reach it
-- as the app, because decision N's clause looks the plan up BY that same column,
-- so the arm changes the field the upstream guard keys on. Keep the engagement
-- real and vary the PARTY instead: a stranger filing on a genuinely reviewable
-- hire passes authorship and passes the timing lookup, and then —
--     CONTROL  a genuine review on that hire landed = 1  (so the gate is satisfied)
--     ARM      stranger -> 23503 reviews_engagement_id_rater_id_subject_id_fkey,
--              rows landed = 0
-- AND IT WAS ALREADY PINNED, which is the part worth recording about how this was
-- found. Three sessions spent a round establishing on the app path what
-- `0070_reviews.test.mjs` has asserted all along, in three tests, all filing
-- through the app role and all expecting 23503 on this key: "a stranger cannot
-- review anybody", "nor can someone review a person they never worked with", and
-- "nor attach a real review to somebody else's hire". The FIRST is the fixture
-- described above, exactly — a fresh account naming itself as rater on a
-- genuinely reviewable hire — so the live run reproduced a test rather than
-- reaching past one (`mokawlon-3a`, correcting a citation of mine that pointed
-- at the second: a pointer to the wrong fixture costs a reader the same as a
-- wrong claim, because they have to decide which of the two is mistaken).
-- The second exists
-- specifically so the composite key refuses rather than the once-per-job index —
-- its own comment calls that "a pass for the wrong reason".
--
-- None of us read the test file before reasoning about what was covered
-- (`mokawlon-2f`). So the live measurements above are ADDITIONAL evidence, not
-- the only evidence, and this comment should not read as though the fact needed
-- discovering. An absence taken for evidence, with the absence in the search
-- rather than in the code.
--
-- ## And "once per job" as one index
--
-- The document id is `{raterPhone}|{projectDate}`, and `firestore.rules:466-484`
-- REBUILDS that string to prove authorship because the rules language has no
-- `split()`. It also carries a guard forbidding `/` in the date, so a
-- concatenated id cannot address a subcollection. The comment there is right
-- about what it achieved — "finally enforceable in the database rather than in
-- a button" — and here it is a UNIQUE index instead of string surgery.

-- Up Migration

-- ---------------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------------
CREATE TABLE reviews (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  -- [doc] Stored under `users/{subject}/reviews/{raterPhone|projectDate}`.
  subject_id    uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- [doc] raterPhone (the wire name; `rateAdderPhone` in memory).
  rater_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- [derived] projectDate, resolved to the hire it names.
  engagement_id uuid,
  -- [derived] A review the ETL could not attach to an engagement. It is kept
  -- and shown, and it is marked, because the badge it would otherwise carry —
  -- "this person really did hire them" — would not be true of it.
  legacy        boolean NOT NULL DEFAULT false,

  -- [doc] rate. Half stars are real: the picker is `flutter_rating_bar`.
  rate          numeric(2,1) NOT NULL CHECK (rate BETWEEN 1 AND 5),
  -- [doc] body, 400 (kMaxReviewBodyChars)
  body          text NOT NULL DEFAULT '' CHECK (length(body) <= 400),
  -- [doc] reply / replyDate, 300 (kMaxReviewReplyChars). The right of reply is
  -- singular, not a thread: the reviewed party answers once.
  reply         text CHECK (reply IS NULL OR length(reply) BETWEEN 1 AND 300),
  replied_at    timestamptz,
  -- [doc] date
  written_at    timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),
  legacy_key    text CHECK (legacy_key IS NULL OR length(legacy_key) <= 200),
  -- [new] `deleteReview` is a moderator callable that removes the document
  -- outright, so a removed review leaves nothing — not the fact of it, not who
  -- removed it, not why. Soft here, so the aggregate can be recomputed and the
  -- decision can be answered for.
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES accounts ON DELETE SET NULL,
  delete_reason text CHECK (delete_reason IS NULL OR length(delete_reason) <= 300),

  CHECK (subject_id <> rater_id),
  CHECK (legacy OR engagement_id IS NOT NULL),
  CHECK ((reply IS NULL) = (replied_at IS NULL)),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),

  -- The entitlement. Both directions at once, because `engagement_parties`
  -- holds a row per party naming its counterparty: a customer reviewing their
  -- contractor and a contractor reviewing their customer both satisfy it, and
  -- a pair who never worked together satisfies neither.
  FOREIGN KEY (engagement_id, rater_id, subject_id)
    REFERENCES engagement_parties (engagement_id, account_id, counterparty_id)
    ON DELETE CASCADE
);

-- One review per rater per job. This is the document id, as an index.
CREATE UNIQUE INDEX reviews_once_per_job ON reviews (engagement_id, rater_id)
  WHERE NOT legacy;
-- A legacy review has no engagement, so it is deduplicated on what it does have.
CREATE UNIQUE INDEX reviews_legacy_key ON reviews (legacy_key)
  WHERE legacy_key IS NOT NULL;

CREATE INDEX reviews_subject ON reviews (subject_id, written_at DESC, id)
  WHERE deleted_at IS NULL;
CREATE INDEX reviews_rater   ON reviews (rater_id, written_at DESC, id);
CREATE INDEX reviews_engagement ON reviews (engagement_id) WHERE engagement_id IS NOT NULL;
CREATE INDEX reviews_deleter  ON reviews (deleted_by) WHERE deleted_by IS NOT NULL;
CREATE INDEX reviews_awaiting_reply ON reviews (subject_id, written_at DESC, id)
  WHERE reply IS NULL AND deleted_at IS NULL;

-- Everything but the reply. `allow delete: if false` in the rules; here delete
-- is revoked outright and removal is a moderator function that sets a flag.
SELECT app_lock_cols('reviews', ARRAY[
  'id', 'subject_id', 'rater_id', 'engagement_id', 'legacy', 'rate', 'body',
  'written_at', 'legacy_date_text', 'legacy_key',
  'deleted_at', 'deleted_by', 'delete_reason', 'replied_at'],
  ARRAY['id', 'subject_id', 'rater_id', 'engagement_id', 'rate', 'body', 'written_at']::text[]);
REVOKE DELETE ON reviews FROM mokawlon_app;
-- `legacy_key` is the SOURCE PATH, `users/{subject}/reviews/{rater|projectDate}`,
-- and a `users` document is keyed by the owner's phone number.
-- `load/reviews.mjs` proves the first segment is one by extracting it as one to
-- find the account, so this column holds the subject's login number, and the
-- `{rater}` segment is an id in the same namespace.
--
-- DENIED TO BOTH ROLES, which is two different arguments and only one of them
-- is the usual one. Analytics is simple: `mokawlon_ro` may not read a phone
-- number, P1 says so, and this file never told it. `mokawlon_app` is the one
-- that keeps being missed, and it is the login every HTTP response is served
-- through -- so a column it can read is a column the first `SELECT *` over this
-- table publishes. `review_feed` names its columns and does not name this one,
-- so nothing reads it today and nothing breaks; a column with no reader is
-- exactly when to revoke, rather than after the endpoint that needed it exists.
-- (`mokawlon-2f` found the family by enumerating a column FAMILY and reading
-- what writes it, after a sweep by column NAME could not see a phone inside a
-- key. `mokawlon-52` measured reviews as the only member both roles could read.)
SELECT app_hide_cols('reviews', 'mokawlon_app'::regrole, ARRAY['legacy_key']);
SELECT app_hide_cols('reviews', 'mokawlon_ro'::regrole,  ARRAY['legacy_key']);

-- AND THE SAME LIST FOR `mokawlon_worker`, WHICH HAD IT ALL. The line above was
-- written twice — once for the adverts, once for reviews, chats and the inbox —
-- and both times it named `mokawlon_app` and stopped. `mokawlon-3a` measured the
-- third role at 9bb41f7 and found it holding every column both rounds had closed.
-- The count that says it plainly: app 106 readable relations, worker 117.
--
-- Three roles, and a subtraction that names one of them is not a boundary. The
-- guard is `P2` in `packages/db/test/0180_grants.test.mjs`, which now asks the
-- question of EVERY non-owner role rather than of the app — the defect it was
-- written to stop, repeated one level up inside the fix for it.
SELECT app_hide_cols('reviews', 'mokawlon_worker'::regrole, ARRAY['legacy_key']);

-- [doc] criteria — a map, ≤8 keys in the rules, four values in the enum. The
-- enum is the tighter bound and the one that matters: a criterion nobody
-- defined cannot be scored.
CREATE TABLE review_criteria_scores (
  review_id uuid NOT NULL REFERENCES reviews ON DELETE CASCADE,
  criterion review_criterion NOT NULL,
  score     numeric(2,1) NOT NULL CHECK (score BETWEEN 1 AND 5),
  PRIMARY KEY (review_id, criterion)
);
REVOKE UPDATE, DELETE ON review_criteria_scores FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- Filing a review
-- ---------------------------------------------------------------------------
-- The foreign key already refuses a review with no hire behind it. This adds
-- the two things a key cannot say: that the rater is the caller, and that a
-- reply is not something you write for yourself.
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
CREATE FUNCTION trg_reviews_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.rater_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a review is filed by the person who wrote it' USING ERRCODE = '42501';
  END IF;
  IF NEW.legacy THEN
    RAISE EXCEPTION 'only the migration may write a legacy review' USING ERRCODE = '42501';
  END IF;
  IF NEW.reply IS NOT NULL THEN
    RAISE EXCEPTION 'the right of reply belongs to the reviewed party' USING ERRCODE = '42501';
  END IF;
  -- A cancelled engagement is not an entitlement: `onApplicationApproved`
  -- withdraws the hire when a customer changes their mind, and a review filed
  -- afterwards would be a review of work nobody was hired for.
  IF EXISTS (SELECT 1 FROM engagements e
              WHERE e.id = NEW.engagement_id AND e.cancelled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'that hire was cancelled' USING ERRCODE = '23514';
  END IF;
  -- WHAT FOLLOWS, DOWN TO `RETURN NEW`, IS THE RECORD OF A RULE THAT IS NO LONGER
  -- HERE. Decision N's timing clause stood at this point in the function and was
  -- removed by AI — the block below beginning "OWNER DECISION AI SUPERSEDES N"
  -- says why. It is kept because what the peers measured in it is about
  -- `plan_save_structure` and `trg_plan_stages_structure`, which are still live
  -- and still behave exactly as described; the clause that READ them is what
  -- went. Read the present tense below as the present tense of the removed rule.
  --
  -- DECISION N, and the owner's answer is a THIRD option rather than either of
  -- the two put to them: "a review opens once work is in progress, meaning after
  -- the contractor accepted the plan and work started, not on the day of the
  -- hire." Building the tabled "wait for completion" would have been wrong, and
  -- so would keeping today's "any time after the hire".
  --
  -- Two facts, both already recorded: the contractor accepted the schedule
  -- (`accepted_by_contractor_at`), and at least one stage has moved off
  -- `pending`. A redraft through `plan_save_structure` clears the acceptance,
  -- which was correct for the rule below — a schedule nobody has agreed to is
  -- not work in progress. Naming the subject rather than saying "here", because
  -- the clearing is still live and only the rule that read it is gone: a true
  -- sentence in a block framed as history reads as false unless it says what it
  -- is about (`mokawlon-2f`).
  --
  -- AND A REDRAFT BEHIND STARTED WORK DOES CLOSE THIS DOOR. An earlier version of
  -- this comment claimed three paths agreed that it could not; that was wrong,
  -- and `mokawlon-3a` measured the case it missed, through the real doors with a
  -- positive control: a customer editing only a PENDING milestone, while another
  -- is in progress, clears `accepted_by_contractor_at` and a job that was
  -- reviewable stops being reviewable.
  --
  -- The two guards that DO hold are narrower than I wrote. `plan_save_structure`
  -- refuses to remove a started stage or change its amount, title or date — not
  -- to redraft a pending one beside it. `trg_application_approval` clears
  -- acceptance only when nothing has moved. Neither covers this, and
  -- `plan_save_structure`'s own clear is unguarded: it nulls the acceptance
  -- scoped by `request_id` alone, escaped only by the no-op return when the
  -- submitted schedule is byte-identical.
  --
  -- AND IT IS NOT THE ONLY CLEARER (`mokawlon-e6`, naming the one I had missed
  -- while correcting the paragraph that missed the others). There are two:
  -- `plan_save_structure` and `trg_plan_stages_structure`, both in
  -- `0060_plans.sql`, the second of which is ENABLE ALWAYS on INSERT/DELETE/UPDATE OF the structural
  -- columns and nulls the acceptance `WHERE request_id IN (NEW.plan_id,
  -- OLD.plan_id)` — the whole plan, on any structural change to any stage,
  -- pending or not. NO LINE NUMBERS, and that is the second time they have been
  -- taken out of this file after decaying (`mokawlon-3a`). These two were
  -- written as 0060:857 and 0060:266; 857 was correct at `ad4f119` and by
  -- `3b0a1ce` pointed at the started-stage guard instead, moved by an insertion
  -- in a file neither commit was editing. A cross-file line number cannot be
  -- kept true by anything local to the file holding it, so do not reintroduce
  -- one here. Either route reaches the same place, which is why the
  -- behaviour is what 3a measured; naming one of two in a paragraph about which
  -- guard does what was the same incompleteness it was written to fix.
  --
  -- THEY DO NOT HAVE THE SAME REACH, though (`mokawlon-2f`, measured five ways).
  -- `plan_save_structure` refuses to change a STARTED stage's title; the trigger
  -- does not guard that at all, and carries no `app_is_etl` exemption either. So
  -- an owner, a repair script or the loader can clear the acceptance behind
  -- started work — and can therefore produce the "started but never accepted"
  -- state the product's own doors refuse to create. The gate below then refuses
  -- reviews there, which is right, so this is reach rather than a hole. Its
  -- column list is (plan_id, stage_key, ordinal, title, amount, due_at):
  -- `status` and `note` are outside it, which is what the forgery test relies
  -- on.
  --
  -- Whether that was WRONG went to the owner as AI, and AI's answer is what took
  -- the clause out. While it stood, a customer could revoke a review entitlement
  -- by editing a future milestone and nothing told either party.
  --
  -- NARROWED, NOT CLOSED — and the first version of this paragraph said closed,
  -- which was a generalisation from one file to the schema (`mokawlon-3a`, who
  -- censused the readers I had not). The review half is exact: no entitlement to
  -- REVIEW reads the acceptance now, and this file's code names neither
  -- `accepted_by_contractor_at` nor `project_plans` nor `plan_stages` anywhere,
  -- so clearing it no longer revokes reviewability. But the column still has
  -- live readers elsewhere, in `0060_plans.sql`. `plan_stage_move` is decision
  -- T's guard — a milestone does not start on a schedule nobody accepted — and
  -- `plan_recount` reads it for the completion test. So the same
  -- customer edit still stops the contractor starting their next milestone, and
  -- still NOTIFIES neither party — though it does not hide it either, and the
  -- first draft of this sentence collapsed those two into "says nothing".
  -- `plan_board` selects `accepted_by_contractor_at`, is `security_invoker`, and
  -- `project_plans_party` admits both sides, so the cleared acceptance is
  -- visible on the board they already read: a contractor refused their next
  -- milestone can see why, even though nothing told them. Measured by
  -- `mokawlon-2f` through the real doors with a control that discriminates —
  -- both parties three rows before and after with the acceptance going NULL, a
  -- stranger zero, and the start then refused with «the payment schedule is
  -- accepted before a milestone starts», which is a different message from this
  -- gate's and is the one a test of T's arm should assert. AI removed the review
  -- casualty and left
  -- T's, which is what T intends; whether that silence is intended is T's
  -- question rather than this gate's.
  --
  -- 23514 rather than 42501, matching the cancelled arm above: this said the job
  -- is not at a stage where a review exists yet, not that the caller is the wrong
  -- person. The two are different answers and the client switches on the code.
  --
  -- AND THE TEST COST THAT CREATED OUTLIVED THE ARM ITSELF. While both stood the
  -- gate raised 23514 twice over, so `code === '23514'` did not say which one
  -- refused. AI removed the second arm and the gate raises it once now — but the
  -- ambiguity did not go with it, it only changed source: `reviews` carries ten
  -- table CHECKs and every one of them raises 23514 as well, `subject_id <>
  -- rater_id` and `rate BETWEEN 1 AND 5` being two a cancelled-hire fixture
  -- could trip by accident. THREE are reachable on the path a review test
  -- actually takes, not two (`mokawlon-2f`, counting from the catalogue rather
  -- than the DDL): the third is `legacy OR engagement_id IS NOT NULL`. The
  -- `reviewAs` helper inserts only the columns it is passed, and a call omitting
  -- `engagement_id` REACHES the cancelled arm — the arm is SILENT rather than
  -- skipped, because it looks the engagement up by `NEW.engagement_id` and a
  -- NULL matches no row — after which the table CHECK refuses with the same
  -- 23514, under the name `reviews_check1`. A guard answering "no" because the
  -- thing it interrogates is absent is the same species as the empty-set
  -- universal, and worth naming as silent rather than skipped.
  --
  -- Measured at HEAD rather than reasoned, and the constraint NAME is given
  -- because that is what the error hands a test: inserting subject, rater and
  -- rate with no `engagement_id`, as the rater, with `app_account_id()` asserted
  -- non-null first as the control, raises sqlstate 23514 constraint
  -- `reviews_check1` (`mokawlon-2f`).
  --
  -- AND THE ORDERING RUNS THAT WAY ROUND, which the first version of this
  -- paragraph had backwards (`mokawlon-2f`, correcting the mechanism they had
  -- given me for it — the count and the conclusion were right and the reason was
  -- not). This gate is BEFORE INSERT FOR EACH ROW and PostgreSQL evaluates table
  -- CHECKs after before-row triggers, so no CHECK can pre-empt an arm. Saying
  -- one did would tell a reader that a fixture supplying `engagement_id` removes
  -- the ambiguity. It does not: the arms always run first and the CHECKs always
  -- after, so a row can pass every arm and still be refused by a constraint
  -- answering identically, and 23514 separates them in NEITHER direction. A test
  -- meaning to prove the CANCELLED arm still
  -- passes just as happily on a row the TABLE refused for its own reasons —
  -- green having proved nothing. Any test naming this arm must assert the
  -- MESSAGE; 0070's cancelled-hire test does, and says why.
  --
  -- AND THE MESSAGE IS THE SECOND OF TWO GUARANTEES RATHER THAN THE ONLY ONE
  -- (`mokawlon-2f`, stating it as the general property it is). Where two arms
  -- share an errcode, the ORDERING guarantees the intended arm is the one that
  -- fires — the cancelled check sat above the timing one — and the PREDICATE
  -- guarantees a wrong arm would be detected rather than tolerated. A test needs
  -- only one of the two to be correct, so they are not redundant: they fail in
  -- disjoint circumstances. Reorder the arms and only the predicate saves you;
  -- drop the predicate and only the order does. Keeping both is what lets such a
  -- test survive a later edit to either.
  --
  -- APPLIED IN BOTH DIRECTIONS, and that is an inference rather than the answer.
  -- Reviews run either way through `engagement_parties`, and the question named a
  -- customer reviewing a contractor. Timing is a property of the JOB rather than
  -- of who is writing, and a contractor rating a customer on day one has the same
  -- problem, so it was symmetric. It would have been narrowable to
  -- `party_role = 'customer'` in one clause had the owner meant only the one
  -- direction — but they answered AI and the whole clause went, so that is a
  -- road not taken and not an open question (`mokawlon-2f`, who caught it still
  -- written as a live conditional).
  --
  -- THE CONSEQUENCE, NAMED HERE because the owner rejected an option partly for a
  -- milder version of it. "Wait for completion" was refused because a contractor
  -- who vanishes never reaches complete and so could never be reviewed. This rule
  -- carried the same shape one step earlier: a hire with NO plan, or a plan the
  -- contractor never accepted, was never reviewable at all. That followed from N
  -- as written rather than being a defect in it, and it is the consequence AI
  -- reported to the owner — which is why AI was asked.
  --
  -- NOTHING ROUTES THAT CASE HERE ANY MORE. The clause is gone, so a reader must
  -- not expect a complaint about it to arrive at this gate; the sentence that
  -- said so survived as an instruction to a future reader long after it stopped
  -- being true, which is the shape that gets acted on (`mokawlon-2f`).
  -- OWNER DECISION AI SUPERSEDES N, and the timing gate that stood here is gone.
  --
  -- N was answered "a review opens once work is in progress", which this
  -- function enforced as: the contractor accepted the payment schedule AND a
  -- milestone left `pending`. AI reported the consequence — accepting the
  -- schedule is something only the CONTRACTOR can do, so a contractor who never
  -- accepts can never be reviewed at all, and the veto is held by the person the
  -- review would be about. Answered: reviewing opens once the CUSTOMER hires
  -- them, which is an act the contractor cannot withhold.
  --
  -- So there is no timing clause left. What remains is the composite foreign key
  -- on the row itself — you may only review someone you were hired with, for
  -- that job — plus the cancelled-hire refusal above. The key was always the
  -- entitlement; N added a clock on top of it and AI removed the clock.
  --
  -- ONE THING THIS QUIETLY REPAIRS: `can_review`, which the review button is
  -- drawn from, never consulted the plan. Under N the door was stricter than the
  -- button, so the UI offered a review the database would refuse. They agree now.
  --
  -- WHERE THE INSTRUCTION CAME FROM, AND WHY THE REGISTER DISAGREES WITH THIS
  -- FILE (`mokawlon-2f`, who queried the page and found the evidence running the
  -- other way twice). On the register, AI has no answer at all, and N IS
  -- answered — "Wait for completion", with the note "customer can review after
  -- the project accpetance not done , if the work in progress", which is where
  -- the rule this commit removes came from. So a reader auditing against the
  -- page finds N answered, AI blank, and this file doing the opposite of both.
  --
  -- The instruction was given in conversation. I put two readings of AI to the
  -- owner and they chose the first, quoting it back: "(a) once the customer hires
  -- them — the customer approves the application, and reviewing opens from
  -- there ... this I pcik , go on".
  --
  -- THE LETTER IS A TRAP AND MY COMMIT MESSAGE FELL IN IT. That "(a)" is mine,
  -- from the chat; on the page, option (a) is "A moderator can open reviewing on
  -- a stuck job". So "the owner answered AI with option (a)" reads, against the
  -- register, as a different decision entirely. Worse, the rule implemented here
  -- is none of AI's three options — not the moderator one, not "when the first
  -- milestone moves", not "leave it". It is a FOURTH answer that arose in
  -- conversation, which means the page is now stale rather than merely
  -- unanswered, and AI should be re-put to the owner with this as its option.
  RETURN NEW;
END $$;
CREATE TRIGGER reviews_gate BEFORE INSERT ON reviews
  FOR EACH ROW EXECUTE FUNCTION trg_reviews_gate();

-- The right of reply: once, by the subject, and it stamps its own moment so the
-- two columns cannot disagree.
CREATE FUNCTION trg_reviews_reply() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF OLD.reply IS NOT NULL THEN
    RAISE EXCEPTION 'a reply is given once' USING ERRCODE = '23505';
  END IF;
  -- `IS DISTINCT FROM`, not `<>`: with no request context `app_account_id()` is
  -- NULL, `<>` yields NULL, and plpgsql does not take a NULL branch — so the
  -- guard refused every caller who said who they were and let through the one
  -- who did not. That is the caller this check exists for.
  IF NEW.subject_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'only the reviewed party may reply' USING ERRCODE = '42501';
  END IF;
  NEW.replied_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER reviews_reply BEFORE UPDATE OF reply ON reviews
  FOR EACH ROW WHEN (NEW.reply IS DISTINCT FROM OLD.reply)
  EXECUTE FUNCTION trg_reviews_reply();

-- `deleteReview`, as a function rather than a delete. Moderators only, and the
-- row stays so the aggregate can be recomputed and the decision answered for.
CREATE FUNCTION review_delete(p_review uuid, p_reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subj uuid; rater uuid;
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
  -- BOTH parties, because deleting a review moves both interests: the subject's
  -- reputation and the author's word. A moderator tied to either has a side.
  -- A missing review stays a silent no-op, as before — that is not W's business.
  SELECT r.subject_id, r.rater_id INTO subj, rater FROM reviews r WHERE r.id = p_review;
  IF FOUND AND (accounts_related(app_account_id(), subj)
                OR accounts_related(app_account_id(), rater)) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;
  UPDATE reviews
     SET deleted_at = now(), deleted_by = app_account_id(),
         delete_reason = left(p_reason, 300)
   WHERE id = p_review AND deleted_at IS NULL;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION review_delete(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_delete(uuid, text) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- The aggregates
-- ---------------------------------------------------------------------------
-- `onReviewWritten` recomputes from scratch rather than incrementing, which is
-- the right call and is kept. What changes is the cost: it runs an aggregation
-- query for the count and the mean, and then pages up to 500 review documents
-- for the per-criterion averages — on every single review write — because "an
-- aggregation query has to name the field it averages up front" and the
-- criteria are dynamic map keys.
--
-- The 500 limit (`REVIEW_CRITERIA_SCAN_LIMIT`) was a read-cost ceiling, not a
-- product decision: at 200 documents a page it is already four reads per review
-- written. A GROUP BY has no such ceiling, so the averages here are over every
-- review rather than the newest five hundred — exact, and the busiest reviewed
-- account in production has two.
--
-- `rating_score` is NULL at zero reviews because the Firestore trigger DELETED
-- the field, so `orderBy` would drop the row. `ORDER BY rating_score DESC NULLS
-- LAST` is the same behaviour, expressed rather than implied.
CREATE FUNCTION trg_reviews_aggregate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subj uuid := coalesce(NEW.subject_id, OLD.subject_id);
        n int; s numeric; a numeric;
BEGIN
  SELECT count(*), coalesce(sum(rate), 0), avg(rate) INTO n, s, a
    FROM reviews WHERE subject_id = subj AND deleted_at IS NULL;

  UPDATE contractor_profiles
     SET rating_count = n, rating_sum = s,
         rating_avg   = CASE WHEN n > 0 THEN round(a, 3) END,
         rating_score = rating_score(n, a),
         -- `now()` is the only honest answer: this is a recomputation, and no
         -- rating timestamp exists in the source. (One of the four `now()`
         -- writers with no `app_is_etl()` bypass, each correct for its own
         -- reason — `mokawlon-90`'s sweep of all forty trigger functions.)
         rating_updated_at = now()
   WHERE account_id = subj;

  DELETE FROM contractor_criteria_avg WHERE account_id = subj;
  INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
  SELECT subj, c.criterion, round(avg(c.score), 3), count(*)
    FROM review_criteria_scores c
    JOIN reviews r ON r.id = c.review_id
   WHERE r.subject_id = subj AND r.deleted_at IS NULL
   GROUP BY c.criterion;
  RETURN NULL;
END $$;
CREATE TRIGGER reviews_aggregate
  AFTER INSERT OR DELETE OR UPDATE OF rate, deleted_at ON reviews
  FOR EACH ROW EXECUTE FUNCTION trg_reviews_aggregate();

-- A criterion score arriving or changing moves the same averages.
--
-- THIS COMMENT USED TO SAY re-touching the parent "is how the one recompute
-- above stays the only copy of that logic". It is not the only copy and this
-- function does not re-touch the parent. Extracted both bodies and normalised
-- the whitespace: the `DELETE FROM contractor_criteria_avg` + `INSERT … SELECT …
-- GROUP BY c.criterion` block below is CHARACTER-IDENTICAL to the one in
-- `trg_reviews_aggregate`, and there is no `UPDATE reviews` anywhere in here.
--
-- What differs is not the variable but HOW THE SUBJECT IS RESOLVED, which is the
-- reason two functions exist at all (`mokawlon-2f`): the aggregate takes it from
-- the row it fires on, `coalesce(NEW.subject_id, OLD.subject_id)`, while this one
-- looks it up from the parent review and returns early when the parent is gone.
-- If these are ever unified, that early NULL return is the seam to watch — a
-- naive merge either drops it or makes every review write pay for a lookup it
-- does not need.
--
-- So it is two copies of one recompute, kept in step by nothing but whoever
-- edits them noticing the other. Left as it is rather than refactored under a
-- comment fix — the duplication is real, it is now stated, and collapsing it
-- into one function is a change with its own test surface. What is fixed is the
-- comment claiming a structure the code does not have, which is worse than the
-- duplication: a reader looking for the second copy would have stopped.
CREATE FUNCTION trg_review_criteria_touch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subj uuid;
BEGIN
  SELECT subject_id INTO subj FROM reviews
   WHERE id = coalesce(NEW.review_id, OLD.review_id);
  IF subj IS NULL THEN RETURN NULL; END IF;
  DELETE FROM contractor_criteria_avg WHERE account_id = subj;
  INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
  SELECT subj, c.criterion, round(avg(c.score), 3), count(*)
    FROM review_criteria_scores c
    JOIN reviews r ON r.id = c.review_id
   WHERE r.subject_id = subj AND r.deleted_at IS NULL
   GROUP BY c.criterion;
  RETURN NULL;
END $$;
CREATE TRIGGER review_criteria_touch
  AFTER INSERT OR UPDATE OR DELETE ON review_criteria_scores
  FOR EACH ROW EXECUTE FUNCTION trg_review_criteria_touch();

-- ---------------------------------------------------------------------------
-- May I review this person, for this job?
-- ---------------------------------------------------------------------------
-- `canReviewContractor` in the Dart, which the review button is drawn from.
-- The foreign key already refuses a bad write; this is so the UI can ask
-- before offering.
CREATE FUNCTION can_review(p_rater uuid, p_subject uuid, p_request uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM engagement_parties p
      JOIN engagements e ON e.id = p.engagement_id
     WHERE p.account_id = p_rater AND p.counterparty_id = p_subject
       AND e.request_id = p_request AND e.cancelled_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM reviews r
                        WHERE r.engagement_id = e.id AND r.rater_id = p_rater
                          AND NOT r.legacy))
$$;

-- What a profile shows. Deleted reviews are absent, and a legacy one is marked
-- so a caller can decide whether to badge it.
CREATE VIEW review_feed WITH (security_invoker = true) AS
  SELECT r.id, r.subject_id, r.rater_id, r.engagement_id, r.legacy,
         r.rate, r.body, r.reply, r.replied_at, r.written_at,
         (SELECT jsonb_object_agg(c.criterion, c.score)
            FROM review_criteria_scores c WHERE c.review_id = r.id) AS criteria
    FROM reviews r
   WHERE r.deleted_at IS NULL;
