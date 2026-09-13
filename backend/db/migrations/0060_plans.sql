-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Payment milestones — and the one place in this product where a wrong write
-- moves money.
--
-- ## This closes an open hole
--
-- `SECURITY.md:18`, still open on the day this was written:
--
--   "The deployed rules let a client write `stages` on a project plan
--    directly. So: a contractor can mark their own milestone approved, and
--    mark it paid; a customer can walk the schedule forward to `paid` without
--    the money moving. The matrix that decides who may move a milestone, and
--    to what, runs on the phone of whoever wants to move it."
--
-- The fix is half-deployed: `moveProjectStage` and `savePlanStages` are live
-- callables and both front ends call them, but the rules half cannot follow,
-- because build `1.4.0+32` in both stores writes `stages` straight from the
-- client and would break the moment the rules landed. `SECURITY.md:42` is blunt
-- about why there is no middle course: "A rule cannot look inside a list and
-- accept the old shape only when the move is legitimate — deciding that is
-- precisely the matrix being moved to the server."
--
-- Here there is no client-writable path to close. The matrix is a table, the
-- move is a trigger that reads it, and a stage cannot reach `paid` by any route
-- that does not pass through both.
--
-- ## Why the stages were an array
--
-- `project_plan_firestore.dart:16-19`: "a subcollection would have billed one
-- read per stage, so an eight-stage villa would cost eight reads every time
-- either party looked". True, and the right call there. It also produced the
-- bug at `backend/functions/index.js:3893`: stage ids derived from list position meant
-- "deleting a middle milestone and adding one produced two stages sharing an
-- id — and every lookup by id then found the wrong one."

-- Up Migration

-- ---------------------------------------------------------------------------
-- stage_transitions — the matrix, as data
-- ---------------------------------------------------------------------------
-- `allowedStageMove(role, from, next)` in `backend/functions/index.js:3769`, which is
-- itself the server-side copy of a matrix that also exists in Dart and in
-- TypeScript. Five rows. A sixth is an INSERT rather than a deploy of three
-- clients, and a transition nobody listed cannot happen at all.
CREATE TABLE stage_transitions (
  moved_by    party_role   NOT NULL,
  from_status stage_status NOT NULL,
  to_status   stage_status NOT NULL,
  label_ar    text NOT NULL CHECK (length(label_ar) <= 60),
  PRIMARY KEY (moved_by, from_status, to_status)
);
REVOKE INSERT, UPDATE, DELETE ON stage_transitions FROM mokawlon_app;

INSERT INTO stage_transitions (moved_by, from_status, to_status, label_ar) VALUES
  ('contractor', 'pending',    'inProgress', 'بدء التنفيذ'),
  ('contractor', 'inProgress', 'submitted',  'تسليم المرحلة'),
  ('customer',   'submitted',  'approved',   'اعتماد الإنجاز'),
  ('customer',   'approved',   'paid',       'تأكيد السداد'),
  -- «ليس بعد» — the customer sending a submitted stage back for more work.
  ('customer',   'submitted',  'inProgress', 'ليس بعد');

-- ---------------------------------------------------------------------------
-- project_plans  (`askedServices/{date}/plan/agreement`)
-- ---------------------------------------------------------------------------
-- A subcollection holding exactly one document with a fixed id: a 1:1 wearing a
-- collection, because Firestore had no other way to put a differently-permitted
-- document beside a request.
-- Every draft of every schedule gets a number no other draft will ever have.
-- A per-plan counter repeated: `plan_close` drops the header, `plan_open` makes
-- a new one, and the new schedule's first draft was version 1 again — so an
-- acceptance of «version 1, 300,000» landed on «version 1, 30,000» (`mokawlon-e6`,
-- the ABA the version check was written to prevent, let back in by the door
-- that deleted the row it counted on).
CREATE SEQUENCE plan_structure_version_seq;

CREATE TABLE project_plans (
  request_id    uuid PRIMARY KEY REFERENCES requests ON DELETE CASCADE,
  -- [doc] contractorPhone
  contractor_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- [derived] The hire this plan is the schedule for. NULL only while the ETL
  -- is matching a legacy plan to one.
  engagement_id uuid UNIQUE,
  -- [doc] acceptedByContractor + acceptedAt, collapsed: a boolean and its
  -- timestamp are one fact and two columns can disagree.
  accepted_by_contractor_at timestamptz,
  -- [new] The schedule's total at the moment the contractor accepted it. Kept
  -- when a redraft clears the acceptance, because it is the last figure they
  -- agreed to — and a schedule paying at least that much may finish a job
  -- without waiting for them again (`mokawlon-e6`).
  accepted_total numeric(12,2) CHECK (accepted_total IS NULL OR accepted_total >= 0),
  -- [new] Which draft of the schedule this is. A redraft that changes anything
  -- moves it, and an acceptance has to name the draft it accepts, so a
  -- re-price between the contractor opening the plan and tapping accept is a
  -- refusal rather than their agreement (`mokawlon-e6`). From a sequence, so a
  -- number names one draft for ever, across a close and a reopen.
  structure_version bigint NOT NULL DEFAULT nextval('plan_structure_version_seq')
                    CHECK (structure_version > 0),
  -- [doc] createdAt
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- [derived] Every stage paid. Set by the completion trigger, never by hand.
  completed_at  timestamptz,
  -- [new] What the schedule adds up to, maintained by trigger so a card does
  -- not have to sum the stages to show a total.
  total_amount  numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  paid_amount   numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  CHECK (paid_amount <= total_amount),
  -- An acceptance is of a figure. `plan_close` and the completion floor both
  -- read `accepted_total`, so an acceptance stamped without it — which only the
  -- owner or a loader could write — made an accepted plan closable and dropped
  -- its floor back to the quote (`mokawlon-2f`). The loader for plans is not
  -- written yet, and its note tells it to stamp acceptance; this keeps it honest.
  CHECK (accepted_by_contractor_at IS NULL OR accepted_total IS NOT NULL)
);
CREATE INDEX project_plans_contractor ON project_plans (contractor_id);

-- NOBODY CHOOSES A VERSION NUMBER. The sequence made numbers unique only while
-- every version came from it. A loader carrying a version across hands out a
-- number the sequence will issue again (`mokawlon-2f`), and so does a later
-- edit writing `+1` in `plan_save_structure` — a half revert that kept the whole
-- suite green (`mokawlon-e6`). Either way an acceptance of the old draft lands
-- on the new one. So the table draws it: whatever an INSERT or an UPDATE of the
-- column supplies is replaced by `nextval`. No loader exemption, because the
-- loader is the writer this is about; ALWAYS, so a bulk load running as a
-- replica does not skip it (`mokawlon-2f`). Naming the column in any SET list
-- therefore moves the version, even to itself.
--
-- A LOGICAL RESTORE is the one path this changes (`mokawlon-e6`): with these
-- triggers firing, every restored plan draws a new version and every restored
-- milestone clears its plan's acceptance. Restore the milestones before
-- stamping acceptances, or restore with these two triggers off. Backups today
-- are physical (pgBackRest), which fires nothing.
CREATE FUNCTION trg_project_plans_version() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.structure_version := nextval('plan_structure_version_seq');
  RETURN NEW;
END $$;
CREATE TRIGGER project_plans_version BEFORE INSERT OR UPDATE OF structure_version ON project_plans
  FOR EACH ROW EXECUTE FUNCTION trg_project_plans_version();
ALTER TABLE project_plans ENABLE ALWAYS TRIGGER project_plans_version;

-- THE PLAN AND ITS ENGAGEMENT CANNOT DISAGREE ABOUT WHO THE CONTRACTOR IS.
-- `project_plans.contractor_id` is not bookkeeping: `plan_role_of` reads it to
-- decide who may move milestones, edit the schedule and pass this table's RLS.
-- `mokawlon-2f` showed what happens when it drifts from the engagement. A
-- wrong-contractor correction, following the remedy message, left the plan
-- saying X while the engagement said Y: X kept moving Y's milestones, the hire
-- never completed, and the job credit went to X on Y's engagement.
--
-- A composite key makes that state unrepresentable instead of remembered:
-- pointing a plan at Y's engagement while the plan still says X is refused, so
-- the contractor and the link have to be corrected together. MATCH SIMPLE lets a
-- NULL link through, and `SET NULL (engagement_id)` nulls only the link — which
-- is what account deletion needs, since B6 is one `DELETE FROM accounts`
-- cascading to engagements.
ALTER TABLE project_plans
  ADD CONSTRAINT project_plans_engagement_matches
  FOREIGN KEY (engagement_id, request_id, contractor_id)
  REFERENCES engagements (id, request_id, contractor_id)
  ON DELETE SET NULL (engagement_id);
CREATE INDEX project_plans_engagement ON project_plans (engagement_id)
  WHERE engagement_id IS NOT NULL;
CREATE TRIGGER project_plans_touch BEFORE UPDATE ON project_plans
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Structure is the customer's to draft and status is nobody's to set directly;
-- both go through the functions below.
-- THE HEADER IS THE FUNCTIONS', not the app's. Every column on it was locked
-- except `accepted_by_contractor_at`, which left the contractor's agreement in
-- the customer's hands — with any timestamp they liked, so it could be
-- back-dated (`mokawlon-3a`). That is not a column to lock and leave: the
-- acceptance decides whether a milestone may start and whether a schedule may
-- finish a job, so it is written by `plan_accept` and by nothing else.
--
-- A table-level REVOKE rather than a longer lock list, because a lock covering
-- every column is a list somebody has to keep complete, and three doors —
-- `plan_open`, `plan_save_structure`, `plan_accept` — are the whole write
-- surface now.
--
-- DELETE TOO, and the first version of this kept it, «so a party may drop a
-- schedule nothing has started». That was the same hole by a wider door: the
-- customer deleted the header, the unpaid milestones went with it through the
-- cascade, and «تم إنجاز المشروع» then found no plan to ask about and finished
-- the job with 250,000 still owed (`mokawlon-3a`, as the app role). Nothing
-- legitimate needs it — a wrong schedule is redrafted, not deleted, and a
-- change of contractor moves the plan with the hire.
REVOKE INSERT, UPDATE, DELETE ON project_plans FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- plan_stages
-- ---------------------------------------------------------------------------
CREATE TABLE plan_stages (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  plan_id    uuid NOT NULL REFERENCES project_plans ON DELETE CASCADE,
  ordinal    smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 30),   -- too_many_stages
  -- [doc] `id` — client-generated, and NOT the primary key. It was derived
  -- from list position once, which is how two stages came to share one.
  stage_key  text NOT NULL CHECK (length(stage_key) BETWEEN 1 AND 60),
  -- [doc] title, amount, status, note (280), dueAt, updatedAt
  title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  amount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount BETWEEN 0 AND 100000000),
  status     stage_status NOT NULL DEFAULT 'pending',
  note       text NOT NULL DEFAULT '' CHECK (length(note) <= 280),
  due_at     date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  legacy_updated_text text CHECK (legacy_updated_text IS NULL
                                  OR length(legacy_updated_text) <= 60),
  UNIQUE (plan_id, ordinal) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (plan_id, stage_key)
);
-- No index on (plan_id, ordinal): UNIQUE already builds one. Same for
-- plan_stage_events below.
CREATE INDEX plan_stages_due  ON plan_stages (due_at)
  WHERE status <> 'paid' AND due_at IS NOT NULL;

-- ## No raw DML on the money table
--
-- The matrix trigger below is `BEFORE UPDATE OF status`, which guards the route
-- a client takes and only that route. Three others reach the same place without
-- ever touching `status` on an existing row:
--
--   INSERT a stage that is already `paid`      — the trigger never fires
--   DELETE the last unpaid stage               — `n_open` hits zero, and the
--                                                completion cascade hands out a
--                                                jobs-done credit for work
--                                                nobody did
--   UPDATE plan_id                             — a milestone, and its money,
--                                                moves to a stranger's plan
--
-- All three were reachable by `mokawlon_app` with no request context at all,
-- because the table inherited the default `GRANT INSERT, UPDATE, DELETE` and a
-- column-level guard cannot narrow it. A grant is the only thing that closes a
-- route the trigger does not sit on, so the grant is what closes them: every
-- write to this table goes through `plan_save_structure()` or
-- `plan_stage_move()`, both `SECURITY DEFINER`, both of which re-derive the
-- caller inside the database. Same treatment as `stage_transitions` and
-- `plan_stage_events`, and for the same reason.
REVOKE INSERT, UPDATE, DELETE ON plan_stages FROM mokawlon_app;

-- AND EVERY REAL CHANGE TO THE SCHEDULE MOVES IT. `UPDATE OF structure_version`
-- fires only when a statement names that column, so the version trigger keeps a
-- number from being reused but not a redraft from keeping its old one: an edit
-- that dropped the version from `plan_save_structure`'s clearing statement
-- would rewrite the milestones under the number the contractor had seen
-- (`mokawlon-e6`). So the milestones move it themselves, and clear the
-- acceptance with it.
--
-- BEFORE the row changes, so `plan_totals` — an AFTER trigger — recounts
-- against an acceptance already cleared. That is the 0b60995 ordering fix made
-- true by construction for every path, not by statement order inside one
-- function: a loader, a repair or the owner deleting unpaid milestones used to
-- recount against the old acceptance and could finish a shrunk job on it
-- (`mokawlon-2f`). `status` and `note` are not in the column list, so moving a
-- milestone neither moves the version nor clears the acceptance. No loader
-- exemption and ALWAYS, for the version trigger's reasons. One bump per changed
-- row, so nothing may assert how far a version jumps.
CREATE FUNCTION trg_plan_stages_structure() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE project_plans
     SET structure_version = nextval('plan_structure_version_seq'),
         accepted_by_contractor_at = NULL
   WHERE request_id IN (NEW.plan_id, OLD.plan_id);
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER plan_stages_structure
  BEFORE INSERT OR DELETE OR UPDATE OF plan_id, stage_key, ordinal, title, amount, due_at
  ON plan_stages FOR EACH ROW EXECUTE FUNCTION trg_plan_stages_structure();
ALTER TABLE plan_stages ENABLE ALWAYS TRIGGER plan_stages_structure;

-- [doc] photos, capped at six (`backend/functions/index.js:3818` — `.slice(0, 6)`).
-- "Capped and type-filtered in the model because the rules cannot look inside a
-- stage at all — they can only bound the `stages` list itself."
CREATE TABLE plan_stage_photos (
  stage_id uuid     NOT NULL REFERENCES plan_stages ON DELETE CASCADE,
  ordinal  smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 6),
  url      text     NOT NULL CHECK (length(url) BETWEEN 1 AND 800),
  added_at timestamptz NOT NULL DEFAULT now(),
  added_by uuid REFERENCES accounts ON DELETE SET NULL,
  PRIMARY KEY (stage_id, ordinal)
);
CREATE INDEX plan_stage_photos_adder ON plan_stage_photos (added_by)
  WHERE added_by IS NOT NULL;
-- Evidence for a payment milestone is a record too: the photos go in through
-- `plan_stage_move`, and nothing re-points one at another milestone afterwards.
-- EVIDENCE IS ATTACHED THROUGH THE MOVE. The lock here covered UPDATE and,
-- with an empty insert list, nothing at all on INSERT — so either party could
-- write a photograph row directly, naming any stage, any ordinal and anyone as
-- its author: a stronger version of what `mokawlon-2f` measured through
-- `plan_stage_move`. `app_write_surface` already said the door was the move;
-- this makes the grant say so too, as `plan_stages` does.
REVOKE INSERT, UPDATE, DELETE ON plan_stage_photos FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- plan_stage_events — [new], the whole table
-- ---------------------------------------------------------------------------
-- A milestone moves and the document keeps only where it landed. Who moved it,
-- when, and from what are not recorded anywhere — so a dispute over whether a
-- payment stage was approved has no evidence on either side.
--
-- Append-only, and the ETL synthesises one row per non-pending stage so the
-- history starts somewhere rather than empty.
CREATE TABLE plan_stage_events (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  stage_id    uuid NOT NULL REFERENCES plan_stages ON DELETE CASCADE,
  ordinal     int  NOT NULL,
  from_status stage_status,               -- NULL for a synthesised opening row
  to_status   stage_status NOT NULL,
  moved_by    party_role,
  actor_id    uuid REFERENCES accounts ON DELETE SET NULL,
  note        text CHECK (note IS NULL OR length(note) <= 280),
  at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (stage_id, ordinal)
);
CREATE INDEX plan_stage_events_actor ON plan_stage_events (actor_id)
  WHERE actor_id IS NOT NULL;
CREATE TRIGGER plan_stage_events_append_only
  BEFORE UPDATE OR DELETE ON plan_stage_events
  FOR EACH ROW EXECUTE FUNCTION deny_change();
REVOKE INSERT, UPDATE, DELETE ON plan_stage_events FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- Who is the caller on this plan?
-- ---------------------------------------------------------------------------
-- No account parameter. It had one, defaulting to the caller, and every call
-- site either omitted it or passed `app_account_id()` anyway — so the parameter
-- bought nothing and offered the `coalesce(p_account, app_account_id())` shape
-- that shipped as a real defect twice elsewhere. The caller is the caller.
--
-- SECURITY DEFINER, and it is not optional: as an invoker this function could
-- not be called at all by the role the product runs as.
--
-- `project_plans_party` is `USING (plan_role_of(request_id) IS NOT NULL)`, and
-- this body reads `project_plans`. As an invoker, reading a plan evaluates the
-- policy, the policy calls this, this reads the plan, and the policy evaluates
-- again — until `stack depth limit exceeded`. Postgres's own "infinite
-- recursion detected in policy" detector does not fire, because the
-- self-reference is inside a function rather than written in the policy
-- expression, so it blows the stack instead of naming the cause.
--
-- Measured before the fix, as `mokawlon_app` signed in as the customer reading
-- THEIR OWN plan: `plan_board`, `project_plans` and `plan_stages` all raised
-- `stack depth limit exceeded`. The project board could not be read by anybody
-- who is not the owner. (`mokawlon-90`, who swept all 21 views the app may
-- SELECT as the real app role rather than as the owner.)
--
-- Nothing in 780 tests saw it, and that is the point worth keeping: every
-- assertion in `0060_plans.test.mjs` reads through the owner, who bypasses RLS,
-- so the policy is never evaluated and the recursion never happens. A read path
-- tested only as the one role that cannot take it is not tested.
--
-- As a definer it bypasses RLS on `project_plans` and the cycle terminates —
-- which is the spelling its two siblings already use: 150-151 above says every
-- write here goes through `plan_save_structure()` or `plan_stage_move()`, "both
-- SECURITY DEFINER, both of which re-derive the caller inside the database".
-- This re-derives the caller too and was the only one of the three that did not
-- say so. It discloses nothing: it reports the CALLER's own role in a plan, and
-- answers NULL for a stranger.
CREATE FUNCTION plan_role_of(p_plan uuid)
RETURNS party_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- THE CONTRACTOR ROLE NEEDS A LIVE ENGAGEMENT BEHIND IT. This read only
  -- `p.contractor_id`, so a contractor stayed the contractor on a plan after
  -- being un-hired. `mokawlon-e6` reached it with ordinary customer actions —
  -- hire X, build the plan, un-hire X, hire Y. Un-hiring cancels X's engagement
  -- and touches nothing on `project_plans`, so X kept moving milestones and was
  -- paid. The composite foreign key could not see it: it constrains WHICH
  -- engagement a plan points at, not whether that engagement is still live.
  -- e6's point was that this one condition is right whichever policy is chosen
  -- for un-hiring, and it stops the un-hired contractor at their first move.
  -- The customer's role is theirs by the request and does not depend on it.
  SELECT CASE
           WHEN r.customer_id = app_account_id() THEN 'customer'::party_role
           WHEN p.contractor_id = app_account_id()
                AND EXISTS (SELECT 1 FROM engagements e
                             WHERE e.id = p.engagement_id AND e.cancelled_at IS NULL)
             THEN 'contractor'::party_role
         END
    FROM project_plans p JOIN requests r ON r.id = p.request_id
   WHERE p.request_id = p_plan
$$;
-- Named, because a definer is not born reachable by the application — see the
-- event trigger in `bootstrap.sql`. An RLS policy expression is evaluated as
-- the querying role, so without this the policy above cannot run at all.
REVOKE ALL ON FUNCTION plan_role_of(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_role_of(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- The matrix, enforced
-- ---------------------------------------------------------------------------
-- This is the whole hole, closed. A status change that is not in
-- `stage_transitions` for the caller's role does not happen — not from a
-- handler that forgot to check, not from a client, not from a moderator.
--
-- It also writes the event row, so the history cannot be forgotten by the code
-- path that made it.
CREATE FUNCTION trg_plan_stage_move() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE role_ party_role; actor uuid := app_account_id();
BEGIN
  -- The ETL bypasses the transition matrix — it replays history rather than
  -- making a move — and must keep the timestamp it supplies.
  --
  -- This read `IF app_is_etl() THEN NEW.updated_at := now(); RETURN NEW; END IF;`
  -- The early return is the exemption; the stamp beside it was incidental to it,
  -- which is how it survived a sweep for exactly this: the line reads as a
  -- bypass rather than as an assignment. Latent only — the trigger is BEFORE
  -- UPDATE OF status and there is no plans loader yet, but the natural way to
  -- rebuild a stage's history is to insert it `pending` and then move it, which
  -- is this path. `plan_stages.legacy_updated_text` exists to keep the original
  -- string, so the typed column is plainly meant to carry the real moment.
  -- (`mokawlon-90`, before the loader that would have hit it.)
  IF app_is_etl() THEN RETURN NEW; END IF;

  role_ := plan_role_of(NEW.plan_id);
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to this project may move a milestone'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM stage_transitions
                  WHERE moved_by = role_ AND from_status = OLD.status
                    AND to_status = NEW.status) THEN
    RAISE EXCEPTION 'a % may not move a milestone from % to %', role_, OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, moved_by, actor_id, note)
  SELECT NEW.id, coalesce(max(ordinal), 0) + 1, OLD.status, NEW.status, role_, actor,
         nullif(NEW.note, OLD.note)
    FROM plan_stage_events WHERE stage_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER plan_stage_move BEFORE UPDATE OF status ON plan_stages
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION trg_plan_stage_move();

-- The plan's totals, and the moment every milestone is paid. Derived, so a
-- card never sums the stages and the two numbers cannot drift.
-- Recomputing one plan's money. Named rather than inlined in the trigger
-- because a milestone that changes `plan_id` leaves TWO plans wrong, and a
-- trigger that recomputes `coalesce(NEW.plan_id, OLD.plan_id)` fixes only one
-- of them — the destination — while the source keeps the money that left it.
CREATE FUNCTION plan_recount(plan_ uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total numeric; paid numeric; n_open int;
        done boolean; accepted boolean; floor_ numeric;
BEGIN
  SELECT coalesce(sum(amount), 0),
         coalesce(sum(amount) FILTER (WHERE status = 'paid'), 0),
         count(*) FILTER (WHERE status <> 'paid')
    INTO total, paid, n_open
    FROM plan_stages WHERE plan_id = plan_;

  -- A SCHEDULE FINISHES A JOB ONLY IF IT IS ONE THE CONTRACTOR AGREED TO, and
  -- «every milestone paid» alone was not that. It was a second completion door
  -- that skipped the first one's guard: a customer who had paid 100,000 of
  -- 300,000 deleted the two unpaid milestones — allowed, neither had started —
  -- and the plan completed itself, crediting the contractor and closing the job
  -- 200,000 short while `request_complete` refused the same thing (`mokawlon-e6`,
  -- HIGH). A redraft clears the contractor's acceptance, so asking for it here
  -- is what makes a shrunk schedule wait for them.
  --
  -- OR it pays at least the figure they last agreed to: the total they accepted,
  -- or the hire's price where they never accepted one. That is
  -- the exit the same reviewer asked for: without it, a contractor who stops
  -- answering after being paid in full leaves the customer a project that can
  -- never finish, which is YOUR-STEPS S with a new way in before S has a way
  -- out. A shrink cannot reach this branch, because a shrunk schedule totals
  -- less than the last accepted one and a paid milestone's amount is frozen.
  --
  -- The last acceptance, not the larger of the two, which was the first
  -- version: that stranded a customer who had paid every riyal of a schedule
  -- agreed below the quote — 250,000 accepted on a 300,000 hire — until the
  -- contractor came back (`mokawlon-e6`). A deal renegotiated down is normal,
  -- and `accepted_total` is written only by the contractor's own acceptance,
  -- so it cannot be lowered without them.
  --
  -- THE FLOOR HAS TO BE ABOVE ZERO, and the first version of this rule, which
  -- used the hire's price alone, missed that before it landed. A quote priced
  -- «after the site visit» is filed at 0 and hired at `agreed_price` 0, so
  -- «pays at least what the hire agreed» was true from the first riyal and the
  -- shrink came straight back for every unpriced hire — a normal path here, and
  -- the one where the plan is the only record of the money (`mokawlon-e6`).
  -- The accepted total is what closes it THROUGH THE DOORS: a milestone cannot
  -- start without an acceptance, so any plan whose money moved through a door
  -- carries one. That bound is the whole of it, and an earlier version of this
  -- comment did not have it — "any plan with money paid carries one" is false off
  -- the doors. `app_is_etl()` exempts the stage matrix, and `plan_totals` is an
  -- ORDINARY trigger, so it fires outside replica: an ETL-role write in NORMAL
  -- mode can mark an unpriced, never-accepted plan fully paid and `plan_recount`
  -- runs on it.
  --
  -- SO THE TWO FRAGMENTS ARE NOT EQUALS. This comment used to say "removing
  -- either alone leaves the unpriced test green, because the other still holds —
  -- so drop neither", which is true of that test and invites the wrong reason.
  -- Measured in three trees, state BUILT rather than reasoned about, controls in
  -- both arms:
  --
  --     drop the accepted total   caught — "a deal agreed below the quote
  --                               finishes when its schedule is paid" reds
  --     remove `> 0`              red NOTHING anywhere before ad06c33; the test
  --                               named below is the only thing that reds for it
  --     with `> 0` gone           an unpriced, never-accepted plan holding a paid
  --                               stage COMPLETES ITSELF — completed_at NULL with
  --                               the fragment, SET without it, and the control
  --                               reads total/paid recomputed OFF THE STAGES in
  --                               BOTH arms, so plan_recount really ran
  --
  -- `mokawlon-e6` found this, then reversed their own first reading of it twice —
  -- "unreachable", then "the test would pass by absence" — and was corrected both
  -- times by building the state and watching the recount run rather than by
  -- reading further. Reproduced by `mokawlon-2f` and here. That is the lesson
  -- this file keeps teaching: everything else here can be re-derived from the
  -- source, and reachability cannot.
  --
  -- So `> 0` is neither defence-in-depth against something unreachable nor inert:
  -- it is a live guard on a reachable state. Until ad06c33 nothing in the suite
  -- exercised it, which is why removing it came back green. It is covered now, by
  -- `0060_plans.test.mjs`, "and the ETL role can pay an unpriced, never-accepted
  -- plan to zero without finishing it" (`mokawlon-e6`). Measured against the whole
  -- suite at that commit: baseline 1077/1077, and with `> 0` removed exactly ONE
  -- leaf reds — that test and nothing else — with a catalogue control confirming
  -- the fragment had actually gone.
  --
  -- The red lands on the GUARD assertion, not on one of the test's four
  -- preconditions (`mokawlon-2f`, who read which one fired). That distinction is
  -- the point rather than a detail: a precondition firing would mean a fixture
  -- that never reached the state, which counts identically to a caught guard and
  -- means the opposite of it. The test also asserts the recount RAN before it
  -- asserts the plan did not finish, so it cannot pass by the state never having
  -- been built. If you are removing `> 0`, that test is what should stop you.
  --
  -- What the rule means, re-derived rather than re-run (`mokawlon-e6`): a
  -- pending milestone cannot start without a current acceptance, a paid one is
  -- frozen, and a started one cannot be removed — so «every milestone paid, no
  -- current acceptance, and a total at least the last accepted one» can only
  -- describe a contractor paid what they last agreed to.
  SELECT p.accepted_by_contractor_at IS NOT NULL,
         coalesce(p.accepted_total,
                  (SELECT e.agreed_price FROM engagements e WHERE e.id = p.engagement_id), 0)
    INTO accepted, floor_
    FROM project_plans p WHERE p.request_id = plan_;
  done := n_open = 0 AND total > 0 AND (accepted OR (floor_ > 0 AND total >= floor_));

  UPDATE project_plans
     SET total_amount = total, paid_amount = paid,
         completed_at = CASE WHEN done THEN coalesce(completed_at, now()) END
   WHERE request_id = plan_;

  -- A finished schedule finishes the work, on the request and on the hire.
  IF done THEN
    UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
     WHERE id = plan_ AND status = 'inProgress';
    -- FROM THE ENGAGEMENT, THE WAY `request_complete` DOES IT. The previous
    -- version of this joined on `(request_id, contractor_id)` and said that
    -- «cannot be detached». `mokawlon-2f` showed that was false for exactly the
    -- case it was written for. After a wrong-contractor correction the plan
    -- still said X while the engagement said Y, the pair matched nothing, and
    -- the hire stayed open. The older link join worked there; mine did not.
    --
    -- The two doors that finish a job — this one and the customer's
    -- `request_complete` — must not disagree about who finished it.
    -- `request_complete` reads the contractor and the engagement from
    -- `engagements`, so this does too. The composite foreign key above keeps
    -- the plan's own contractor from drifting away from it.
    UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL;
    INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
    -- `job_key`, not a key of this door's own: the customer's «تم إنجاز
    -- المشروع» button finishes the same project, and two keys would count it
    -- twice on the contractor's public completed count.
    -- Credited to the ENGAGEMENT's contractor and id, not the plan's: the
    -- plan-side version wrote a row naming account X with engagement E2, which
    -- belongs to Y — a record that contradicted itself.
    SELECT e.contractor_id, job_key(e.request_id), left(r.details, 200), now(), e.id
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL
       AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
    ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
  END IF;
END $$;

-- Internal, for the same reason `complaint_stage` is: it is a definer that
-- writes `project_plans`, `requests`, `engagements` and `contractor_jobs_done`.
REVOKE ALL ON FUNCTION plan_recount(uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- Opening one, and agreeing to it
-- ---------------------------------------------------------------------------
-- NOBODY COULD CREATE A PLAN AT ALL. `project_plans_party` is
-- `USING (plan_role_of(request_id) IS NOT NULL)` for every command, and
-- `plan_role_of` reads the plan, so the policy admitting an INSERT asked a
-- question only a row already there can answer. Three reviewers reached that
-- dead end from different directions, and the schema's answer was a payment
-- plan that could exist only if the loader made it.
--
-- Opening one is the customer's, like drafting it, and it needs a live hire:
-- `plan_role_of`'s contractor arm is true only while the engagement is, so a
-- plan opened without one names a contractor who can never act on it. One per
-- project, because the table is keyed by the request.
--
-- Opt-in rather than opened at every approval: a hire with no milestones is
-- normal here — «the only route for a hire that never had one, and there are
-- more of those than not», says `request_complete` — so a plan every hire got
-- would be a plan most hires abandon empty.
CREATE FUNCTION plan_open(p_request uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; e engagements%ROWTYPE;
BEGIN
  IF p_request IS NULL THEN
    RAISE EXCEPTION 'opening a schedule needs a project' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a payment schedule is opened by the customer who asked for the project'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM project_plans WHERE request_id = p_request) THEN
    RAISE EXCEPTION 'this project already has a payment schedule' USING ERRCODE = '23505';
  END IF;
  -- Not on a finished, closed or deleted project, or the completion rule comes
  -- back in reverse: a plan opened after «تم إنجاز المشروع» reopens a job that
  -- is done (`mokawlon-2f`, `mokawlon-e6`).
  SELECT * INTO e FROM engagements
   WHERE request_id = p_request AND cancelled_at IS NULL AND completed_at IS NULL;
  IF NOT FOUND OR r.status IS DISTINCT FROM 'inProgress' OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a payment schedule belongs to a project with a contractor working on it'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO project_plans (request_id, contractor_id, engagement_id)
  VALUES (p_request, e.contractor_id, e.id);
  RETURN p_request;
END $$;
REVOKE ALL ON FUNCTION plan_open(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_open(uuid) TO mokawlon_app;

-- And the contractor's agreement to it, which is load-bearing twice now: a
-- milestone does not start without it, and a schedule does not finish a job
-- without it unless it pays the last figure agreed. Accepting records that
-- figure. `coalesce` so pressing accept twice is the first acceptance rather
-- than a fresh one — nothing can have changed in between, because every
-- redraft clears it.
CREATE FUNCTION plan_accept(p_plan uuid, p_version bigint) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE at_ timestamptz;
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'accepting needs a schedule' USING ERRCODE = '22023';
  END IF;
  IF NOT app_is_etl() AND plan_role_of(p_plan) IS DISTINCT FROM 'contractor' THEN
    RAISE EXCEPTION 'a schedule is accepted by the contractor it is for' USING ERRCODE = '42501';
  END IF;
  -- AN ACCEPTANCE NAMES THE SCHEDULE IT IS FOR. Without the version, a customer
  -- who re-priced the pending milestones between the contractor opening the
  -- plan and tapping accept got an acceptance of a schedule the contractor never
  -- saw — 30,000 accepted from a screen showing 300,000 — and that acceptance
  -- is what lets work start and what sets the figure a plan may finish on
  -- (`mokawlon-e6`). The check every «I agree to these terms» button needs.
  IF p_version IS NULL THEN
    RAISE EXCEPTION 'accepting needs the version of the schedule being accepted'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM plan_stages WHERE plan_id = p_plan) THEN
    RAISE EXCEPTION 'there are no milestones to accept yet' USING ERRCODE = '23514';
  END IF;
  UPDATE project_plans
     SET accepted_total = CASE WHEN accepted_by_contractor_at IS NULL THEN total_amount
                               ELSE accepted_total END,
         accepted_by_contractor_at = coalesce(accepted_by_contractor_at, now())
   WHERE request_id = p_plan AND structure_version = p_version
  RETURNING accepted_by_contractor_at INTO at_;
  IF at_ IS NULL THEN
    IF EXISTS (SELECT 1 FROM project_plans WHERE request_id = p_plan) THEN
      RAISE EXCEPTION 'the schedule changed after it was opened; review it and accept again'
        USING ERRCODE = '23514';
    END IF;
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503';
  END IF;
  -- Accepting a schedule whose milestones are already paid is what finishes it.
  PERFORM plan_recount(p_plan);
  RETURN at_;
END $$;
REVOKE ALL ON FUNCTION plan_accept(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_accept(uuid, bigint) TO mokawlon_app;

-- And closing one nobody agreed to. Revoking DELETE on the header shut a
-- completion hole — delete the plan, and «تم إنجاز المشروع» found none to ask
-- about — and with it the only way to abandon a plan: a customer who opened a
-- schedule and then settled the job lump-sum, or whose contractor never wanted
-- milestones, was left with un-hiring the contractor they meant to keep
-- (`mokawlon-2f`). Both hold under one condition. The hole needed a plan the
-- contractor had ACCEPTED; a plan they never accepted, with nothing started,
-- closes to exactly where a hire that never had one stands. After an
-- acceptance, closing takes the contractor too. The started-milestone refusal
-- is for the loader's plans, which can carry history without an acceptance.
CREATE FUNCTION plan_close(p_plan uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE;
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'closing needs a schedule' USING ERRCODE = '22023';
  END IF;
  IF NOT app_is_etl() AND plan_role_of(p_plan) IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'a schedule is closed by the customer who opened it' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503';
  END IF;
  IF p.accepted_total IS NOT NULL THEN
    RAISE EXCEPTION 'the contractor has accepted this schedule, so closing it is theirs to agree to as well'
      USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
      USING ERRCODE = '23514';
  END IF;
  DELETE FROM project_plans WHERE request_id = p_plan;
END $$;
REVOKE ALL ON FUNCTION plan_close(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_close(uuid) TO mokawlon_app;

CREATE FUNCTION trg_plan_totals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM plan_recount(coalesce(NEW.plan_id, OLD.plan_id));
  IF TG_OP = 'UPDATE' AND NEW.plan_id IS DISTINCT FROM OLD.plan_id THEN
    PERFORM plan_recount(OLD.plan_id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER plan_totals AFTER INSERT OR DELETE OR UPDATE OF amount, status, plan_id ON plan_stages
  FOR EACH ROW EXECUTE FUNCTION trg_plan_totals();

-- ---------------------------------------------------------------------------
-- Drafting the schedule  (`savePlanStages`)
-- ---------------------------------------------------------------------------
-- The customer's to draft, and a stage that has been started may not be
-- dropped or rewritten: the status, note, photos and history of a surviving
-- stage are kept by `stage_key`, which is why the key is not the primary key,
-- and so are the amount, title and date it was started with.
--
-- Editing the structure clears the contractor's acceptance, because a schedule
-- they agreed to is not the schedule any more.
CREATE FUNCTION plan_save_structure(p_plan uuid, p_stages jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_etl() AND plan_role_of(p_plan) IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'drafting the schedule belongs to the customer' USING ERRCODE = '42501';
  END IF;
  -- A NULL LIST IS NOT AN EMPTY SCHEDULE, AND WITHOUT THIS IT DELETED ONE.
  -- `jsonb_array_length(NULL)` is NULL and `jsonb_typeof(NULL)` is NULL, so all
  -- three disjuncts below were NULL, the disjunction was NULL, the IF did not
  -- fire, and execution walked into the delete-and-rewrite underneath.
  -- Measured against a real plan, called as its customer:
  --
  --     stages before: 3   total 300000.00   paid 100000.00
  --     plan_save_structure(plan, NULL)  -> no error
  --     stages after:  0   total      0.00   paid      0.00
  --
  -- `paid_amount` is money already released, and `plan_stage_events` and
  -- `plan_stage_photos` are ON DELETE CASCADE on `plan_stages`, so the movement
  -- history and the milestone photographs go with the rows. It was not
  -- reachable by a request when this was found — `bootstrap.sql` had revoked it
  -- from `mokawlon_app` — and it is granted by name now, which is the day this
  -- guard was written for: a handler that forgets to validate its body can send
  -- `null`, and this is what stands between that and a customer's schedule.
  -- (`mokawlon-90`.)
  --
  -- The idiom was already three lines above: `plan_role_of(p_plan) IS DISTINCT
  -- FROM 'customer'`, NULL-safe, in this function, written by the same hand.
  IF p_plan IS NULL OR p_stages IS NULL THEN
    RAISE EXCEPTION 'a plan and a list of milestones are both required'
      USING ERRCODE = '22023';
  END IF;
  -- TYPE BEFORE LENGTH, because `jsonb_array_length` RAISES on a non-array
  -- rather than returning NULL — so the old order reported «cannot get array
  -- length of a non-array» for a malformed body and never reached the sentence
  -- written for it. `IS DISTINCT FROM` for the same reason as everywhere else.
  IF jsonb_typeof(p_stages) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the schedule is a list of milestones' USING ERRCODE = '22023';
  END IF;
  n := jsonb_array_length(p_stages);
  -- Two refusals, not one: an empty list answered «too_many_stages», which a
  -- client shows as "too many" for a schedule with none (`mokawlon-2f`). And an
  -- empty list is not how a schedule is dropped — `plan_close` is.
  IF n < 1 THEN
    RAISE EXCEPTION 'a schedule has at least one milestone; to drop the schedule, close it'
      USING ERRCODE = '23514';
  END IF;
  IF n > 30 THEN
    RAISE EXCEPTION 'too_many_stages' USING ERRCODE = '23514';
  END IF;

  -- `ON COMMIT DROP` drops at COMMIT, not at RETURN, so the SECOND call in one
  -- transaction failed with 42P07 «relation "_in" already exists». One plan per
  -- request never noticed; the ETL loads plans in a loop, and `0060_plans.test`
  -- already drives this function as `app.role='etl'` on the note that this is
  -- how plans will actually be loaded. It would have failed on the second plan.
  -- A FINISHED PROJECT'S SCHEDULE IS A RECORD. Nothing asked, so after «تم
  -- إنجاز المشروع» the customer could add a milestone, the contractor could
  -- start it, and `plan_recount` flipped the plan's own completion off and on
  -- again while money moved on a project that says it is done (`mokawlon-2f`).
  -- Owner decision U: if work after handover is a real need it gets its own
  -- state rather than a silent reopening.
  IF NOT app_is_etl()
     AND (SELECT r.status FROM requests r WHERE r.id = p_plan) = 'completed' THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514';
  END IF;

  DROP TABLE IF EXISTS _in;
  CREATE TEMP TABLE _in ON COMMIT DROP AS
    SELECT o::smallint AS ordinal,
           coalesce(nullif(e->>'id', ''), e->>'title') AS stage_key,
           left(coalesce(nullif(e->>'title', ''), 'مرحلة'), 120) AS title,
           least(greatest(coalesce((e->>'amount')::numeric, 0), 0), 100000000) AS amount,
           nullif(e->>'dueAt', '')::date AS due_at
      FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS a(e, o);

  IF EXISTS (SELECT 1 FROM plan_stages s
              WHERE s.plan_id = p_plan AND s.status <> 'pending'
                AND NOT EXISTS (SELECT 1 FROM _in i WHERE i.stage_key = s.stage_key)) THEN
    RAISE EXCEPTION 'a milestone that has been started cannot be removed' USING ERRCODE = '23514';
  END IF;
  -- NOR REWRITTEN. The guard above kept a started milestone from being removed,
  -- and the UPDATE below then rewrote its amount, title and date anyway — for a
  -- paid milestone as readily as for one in progress. `paid_amount` is summed
  -- from these amounts, so the record of money already released followed the
  -- edit. Measured as the customer, two milestones so the project stayed open,
  -- the first one paid:
  --
  --     before   paid stage 100000.00   plan paid 100000.00   total 150000.00
  --     redraft the paid stage to 1
  --     after    paid stage      1.00   plan paid      1.00   total  50001.00
  --
  -- The paying party rewriting what they paid, after the fact, to any value —
  -- and the plan is the only record, because a payment here is an attestation
  -- rather than a transfer. Refused rather than quietly preserved, the way
  -- removal is and the way un-hiring a started plan is: what a started
  -- milestone was worth is a dispute, not a draft. The live `savePlanStages`
  -- (`backend/functions/index.js:3945`) takes the amount unconditionally too, so this
  -- is inherited rather than new. It became a request away in the commit that
  -- granted this function to the app. (`mokawlon-90`.)
  --
  -- At the column's own scale, or 100000.004 against a stored 100000.00 is
  -- refused over a difference the column cannot hold. `IS DISTINCT FROM`
  -- because `due_at` is NULL on both sides more often than not.
  IF EXISTS (SELECT 1 FROM plan_stages s JOIN _in i ON i.stage_key = s.stage_key
              WHERE s.plan_id = p_plan AND s.status <> 'pending'
                AND (s.amount IS DISTINCT FROM round(i.amount, 2)
                     OR s.title IS DISTINCT FROM i.title
                     OR s.due_at IS DISTINCT FROM i.due_at)) THEN
    RAISE EXCEPTION 'a milestone that has been started keeps the amount, title and date it was started with'
      USING ERRCODE = '23514';
  END IF;

  -- A SAVE THAT CHANGES NOTHING IS NOT A REDRAFT. Pressing «save» on an
  -- untouched plan cleared the contractor's acceptance, which stops the next
  -- milestone starting and — with a deal agreed below the quote — left a
  -- customer who had paid every riyal unable to finish without the contractor
  -- coming back (`mokawlon-e6`). Every real change still clears it: an
  -- addition, a removal, a new amount, title or date, and a reorder. That
  -- invariant is what the shrink defence rests on (`mokawlon-90`).
  IF NOT EXISTS (SELECT stage_key, ordinal, title, round(amount, 2), due_at FROM _in
                 EXCEPT
                 SELECT stage_key, ordinal, title, amount, due_at
                   FROM plan_stages WHERE plan_id = p_plan)
     AND NOT EXISTS (SELECT stage_key, ordinal, title, amount, due_at
                       FROM plan_stages WHERE plan_id = p_plan
                     EXCEPT
                     SELECT stage_key, ordinal, title, round(amount, 2), due_at FROM _in) THEN
    RETURN;
  END IF;

  -- THE ACCEPTANCE GOES FIRST. Every stage write below fires `plan_totals`,
  -- which recounts the plan and may finish it, and a recount that still sees
  -- the old acceptance finishes a shrunk schedule on it — exactly the shrink
  -- the completion rule refuses. It got through because this line used to be
  -- the function's last: the unpaid milestones were deleted, the recount saw
  -- «every milestone paid, and accepted», the job completed, and only then was
  -- the acceptance cleared. The test written for the rule caught it before the
  -- rule landed.
  -- The draft's version moves with it, so an acceptance names the schedule it
  -- was given rather than whatever the schedule is by the time the tap lands.
  --
  -- THIS STATEMENT IS INERT, AND IT IS THE WRONG PLACE TO EDIT. Both facts above
  -- hold without it: `trg_plan_stages_structure` clears the acceptance and moves
  -- the version before each milestone row changes, and the version trigger draws
  -- the number whatever is written here. An earlier version of this comment
  -- called it a BELT, which reads as harmless redundancy and points a reader the
  -- wrong way (`mokawlon-2f`). Measured — a mutant removing only this SET, with
  -- controls, because a green suite is also what a mutation that never applied
  -- looks like:
  --
  --     clear present in built catalogue   baseline true    mutant false
  --     redraft through the door           acceptance set -> null
  --     suite                              1076/1076        1076/1076
  --
  -- The middle line is the positive control: with this statement gone the
  -- acceptance still clears, so the zero new reds are evidence the TRIGGER does
  -- the work, not that nothing does. That table is ONE run in one worktree;
  -- `mokawlon-3a` reached the same conclusion through the suite and
  -- `mokawlon-2f` through the door, in two further trees. Three trees on the
  -- finding, one on this table — and it is worth reporting which, because
  -- "1076/1076, nothing red" carries none of the information that makes green
  -- mean anything (`mokawlon-3a`, on their own reporting).
  --
  -- Which is why the wording matters. Owner decision AI invites scoping the clear
  -- by stage status — «only clear the agreement when nothing has started yet» —
  -- and anyone who makes that change HERE gets a green suite, an unchanged hole,
  -- and every reason to believe it was closed. The surface is
  -- `trg_plan_stages_structure`, and two checkable properties make a change there
  -- wider than a change to a door: it is plan-wide — `WHERE request_id IN
  -- (NEW.plan_id, OLD.plan_id)` — rather than per milestone, and it is ENABLE
  -- ALWAYS carrying no `app_is_etl` exemption in its body, so the ETL ROLE is not
  -- exempt from it, and it fires even under the replica-mode writes a bulk
  -- restore uses. A role rather than "the loader", because there is no plans
  -- loader yet to fire it: `backend/etl/src/transitions.mjs` lists `plan_stages`
  -- under NOT_YET_LOADED — "the plans loader is not written" — while
  -- `reconcile.mjs` already registers the table, so it is planned and absent.
  -- `mokawlon-2f` measured that the role CAN reach these rows; a loader that
  -- DOES is a different claim, and the previous version of this line made it.
  --
  -- AN EARLIER VERSION OF THIS COMMENT called that missing exemption "an
  -- asymmetry against its own neighbours" and cited ten line numbers. Both were
  -- wrong. Asked of the built catalogue by `prorettype`, which has no
  -- function-boundary problem to get wrong: of the four TRIGGER functions here
  -- only `trg_plan_stage_move` carries the exemption, while
  -- `trg_project_plans_version`, `trg_plan_totals` and this one do not. Carrying
  -- none is what three of four do — the norm, not the deviation. The ten sites
  -- were nine DOOR guards in ordinary functions plus one trigger, and a door
  -- guard answers a different question ("this door does not refuse the loader"),
  -- so the comparison never supported the conclusion (`mokawlon-3a`). I had
  -- verified the COUNT and never checked what it was being compared against,
  -- which is how a checked number carries an unchecked argument. The line numbers
  -- were stale on arrival — shifted by the very comment block that cited them —
  -- hence function names here, which do not move.
  --
  -- Write the failing test FIRST: if it cannot be made to red before the change,
  -- the change is in the wrong statement.
  UPDATE project_plans
     SET accepted_by_contractor_at = NULL, structure_version = nextval('plan_structure_version_seq')
   WHERE request_id = p_plan;

  DELETE FROM plan_stages s WHERE s.plan_id = p_plan
     AND NOT EXISTS (SELECT 1 FROM _in i WHERE i.stage_key = s.stage_key);
  UPDATE plan_stages s SET ordinal = i.ordinal, title = i.title,
                           amount = i.amount, due_at = i.due_at
    FROM _in i WHERE s.plan_id = p_plan AND s.stage_key = i.stage_key;
  INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, due_at)
  SELECT p_plan, i.ordinal, i.stage_key, i.title, i.amount, i.due_at FROM _in i
   WHERE NOT EXISTS (SELECT 1 FROM plan_stages s
                      WHERE s.plan_id = p_plan AND s.stage_key = i.stage_key);

END $$;
-- Granted by name, as the customer's plan screen will call it. Until now only
-- the worker could, and the tempting route — a user's request on the worker's
-- connection with the account set — makes `app_is_system()` true for that
-- user, which `verification_record_*` would believe. (`mokawlon-e6`.)
REVOKE ALL ON FUNCTION plan_save_structure(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_save_structure(uuid, jsonb) TO mokawlon_app;

-- `moveProjectStage`: one milestone, one move, an optional note and photos.
-- The matrix is checked by the trigger above, so this cannot bypass it.
CREATE FUNCTION plan_stage_move(p_stage uuid, p_next stage_status,
                                p_note text DEFAULT NULL, p_photos text[] DEFAULT NULL)
RETURNS stage_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; role_ party_role;
BEGIN
  -- Both refusals below DO fire on a NULL — the scalar subquery returns no row
  -- so the IS NULL is true, and the UPDATE matches nothing so NOT FOUND is
  -- true. Written down rather than relied on: that is a property of how a
  -- scalar subquery answers, which nobody here chose and no test occupies, and
  -- the same sentence was true of `otp_verify` until a NULL hash turned it into
  -- a login. A guard that holds for a reason its author did not pick is not a
  -- guard, it is a coincidence with a good record.
  IF p_stage IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a move needs a milestone and a status' USING ERRCODE = '22023';
  END IF;
  -- The matrix trigger is `WHEN (old.status IS DISTINCT FROM new.status)`, so a
  -- move to the status a milestone already holds does not fire it — and the
  -- note and the photos would then be written by anyone at all. The party check
  -- belongs here as well as there.
  SELECT plan_role_of(s.plan_id) INTO role_ FROM plan_stages s WHERE s.id = p_stage;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to this project may move a milestone'
      USING ERRCODE = '42501';
  END IF;
  -- STARTING IS ON AN ACCEPTED SCHEDULE. The acceptance was recorded and read
  -- by nothing, so work could begin on a schedule the contractor never agreed
  -- to (`mokawlon-3a`) — and a customer may still re-price a PENDING milestone,
  -- which clears the acceptance, so a contractor who started without noticing
  -- would have agreed to the new amount by working. Owner decision T. Only the
  -- start: the customer sending a submitted milestone back is not a beginning.
  IF NOT app_is_etl() AND p_next = 'inProgress'
     AND EXISTS (SELECT 1 FROM plan_stages s JOIN project_plans p ON p.request_id = s.plan_id
                  WHERE s.id = p_stage AND s.status = 'pending'
                    AND p.accepted_by_contractor_at IS NULL) THEN
    RAISE EXCEPTION 'the payment schedule is accepted before a milestone starts'
      USING ERRCODE = '23514';
  END IF;
  -- And nothing moves on a finished project, for the reason the redraft stops
  -- there (`mokawlon-2f`).
  IF NOT app_is_etl()
     AND EXISTS (SELECT 1 FROM plan_stages s JOIN requests r ON r.id = s.plan_id
                  WHERE s.id = p_stage AND r.status = 'completed') THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514';
  END IF;

  UPDATE plan_stages
     SET status = p_next,
         note = coalesce(left(regexp_replace(btrim(p_note), '\s+', ' ', 'g'), 280), note)
   WHERE id = p_stage;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such milestone' USING ERRCODE = 'P0002'; END IF;

  IF p_photos IS NOT NULL THEN
    -- EVIDENCE IS THE CONTRACTOR'S CLAIM. That is production's rule and its
    -- reason: «a customer who could write it could manufacture proof of work
    -- they then approved» (`attachStagePhotos`). The port let either party
    -- attach, and both shared the same six slots, so a customer's four photos
    -- silently ate the contractor's resubmission (`mokawlon-2f`).
    IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'contractor' THEN
      RAISE EXCEPTION 'the photographs on a milestone are the contractor''s evidence'
        USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(max(ordinal), 0) INTO n FROM plan_stage_photos WHERE stage_id = p_stage;
    -- REFUSED, NOT DROPPED. `WHERE n + o <= 6` filtered the overflow away and
    -- reported success, so evidence a contractor believed attached was not
    -- there — the worst direction for a photograph, which is somebody's proof
    -- of work in a dispute.
    IF n + coalesce(array_length(p_photos, 1), 0) > 6 THEN
      RAISE EXCEPTION 'a milestone carries six photographs, and this one already has %', n
        USING ERRCODE = '23514';
    END IF;
    -- And a photograph is a photograph. Only the length was checked, so
    -- `javascript:alert(1)`, a tracking pixel on somebody else's host and a
    -- `data:` payload all stored as evidence (`mokawlon-2f`). The site's own
    -- renderer refuses those; the app and the API would not have. Pinning the
    -- storage host as well needs the origin in configuration rather than in a
    -- migration, and belongs with the sweep of every other image column.
    IF EXISTS (SELECT 1 FROM unnest(p_photos) u
                WHERE u IS NULL OR u !~ '^https://' OR length(u) NOT BETWEEN 1 AND 800) THEN
      RAISE EXCEPTION 'a milestone photograph is an https address' USING ERRCODE = '23514';
    END IF;
    INSERT INTO plan_stage_photos (stage_id, ordinal, url, added_by)
    SELECT p_stage, (n + o)::smallint, u, app_account_id()
      FROM unnest(p_photos) WITH ORDINALITY AS a(u, o);
  END IF;
  RETURN p_next;
END $$;
REVOKE ALL ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- The board a party actually looks at
-- ---------------------------------------------------------------------------
CREATE VIEW plan_board WITH (security_invoker = true) AS
  SELECT p.request_id, p.contractor_id, r.customer_id, p.accepted_by_contractor_at, p.structure_version,
         p.total_amount, p.paid_amount, p.completed_at,
         s.id AS stage_id, s.ordinal, s.stage_key, s.title, s.amount, s.status,
         s.note, s.due_at, s.updated_at,
         (SELECT count(*) FROM plan_stage_photos ph WHERE ph.stage_id = s.id) AS photo_count
    FROM project_plans p
    JOIN requests r    ON r.id = p.request_id
    JOIN plan_stages s ON s.plan_id = p.request_id;
