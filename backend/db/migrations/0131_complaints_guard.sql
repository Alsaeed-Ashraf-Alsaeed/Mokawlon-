-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The lock on the register.
--
-- Its own file because it is the part that has to be reviewable on its own:
-- everything in `0130` is what a complaint *is*, and everything here is what
-- nobody — not a client, not a moderator, not a handler, not the owner of this
-- database outside an ETL run — may do to one afterwards.
--
-- `backend/functions/complaints.js:70`: "An audit trail the audited party can edit is
-- decoration, and this is the record we would be asked to produce."
--
-- Three properties, one trigger each:
--
--   1. **The intake record is immutable.** What the complainant filed is what
--      the register says they filed. `source_digest` can prove it; this is what
--      makes the proof worth taking.
--   2. **The timeline and the evidence are append-only.** A stage is a record
--      of something that happened. Correcting one means adding one.
--   3. **Nothing is ever deleted.** "A complainant may *withdraw* one, which is
--      itself a recorded stage." `firestore.rules`: "A register whose rows can
--      be deleted is not a register."

-- Up Migration

-- The intake columns: everything the complainant supplied, plus the two the
-- server stamped at registration, plus the number itself. A definer function
-- moving the case through its lifecycle touches none of them.
CREATE FUNCTION complaints_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE frozen text[] := ARRAY[
  'id', 'reg_year', 'reg_seq', 'case_token', 'complainant_name',
  'complainant_phone', 'complainant_email', 'complainant_national_id_enc',
  'against_id', 'against_phone', 'category', 'subject', 'details', 'reference',
  'source', 'registered_at', 'intake_ip', 'source_digest'];
  col text; new_j jsonb; old_j jsonb;
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a register whose rows can be deleted is not a register'
      USING ERRCODE = '42501';
  END IF;

  -- WHAT ELSE DEPENDS ON THE FROZEN LIST BELOW: `against_id` being in it is
  -- what stops an ACCOUNT named in a complaint being deleted. The FK is
  -- `ON DELETE SET NULL`, the SET NULL is a change to a frozen column, this
  -- refuses it, and the account's DELETE fails. Nobody designed that; it is the
  -- collision of two rules written for other reasons, and it is the answer the
  -- product currently gives to "can I delete my account" for anyone with a
  -- complaint against them. It is owner decision F in `YOUR-STEPS.md`, and
  -- until that is answered, removing `against_id` from the list below silently
  -- changes the product. The same shape lives at `messages_immutable`, which is
  -- what makes a conversation with history undeletable. (`mokawlon-90`.)

  -- Serialised once each, not once per column: this runs on every write to the
  -- register.
  new_j := to_jsonb(NEW); old_j := to_jsonb(OLD);
  FOREACH col IN ARRAY frozen LOOP
    IF new_j -> col IS DISTINCT FROM old_j -> col THEN
      RAISE EXCEPTION 'the intake record is what was filed: % may not change', col
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  -- A closed case reopens one way only. `complaint_appeal` is that way, and it
  -- is the complainant's: a moderator who could reopen a case they closed could
  -- close it again with a different answer and leave the register showing only
  -- the second one.
  IF OLD.closed_at IS NOT NULL AND NEW.closed_at IS NULL
     AND NEW.status <> 'appealed' THEN
    RAISE EXCEPTION 'a closed case reopens as a تظلم or not at all'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER complaints_immutable_intake
  BEFORE UPDATE OR DELETE ON complaints
  FOR EACH ROW EXECUTE FUNCTION complaints_guard();

-- "Every later entry is appended by `onComplaintDecided` or by the complainant's
-- own actions; nothing ever rewrites one."
CREATE TRIGGER complaint_timeline_append_only
  BEFORE UPDATE OR DELETE ON complaint_timeline
  FOR EACH ROW EXECUTE FUNCTION deny_change();

-- The key has the right shape by CHECK, but a CHECK sees only its own row — so
-- the shape said «evidence/MK-…» and nothing said WHICH case. `complaint_attach`
-- builds the key from the case it just authenticated, so the product path is
-- safe; this is what makes the table safe.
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
CREATE FUNCTION complaint_evidence_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE want text;
BEGIN
  SELECT 'evidence/' || case_number || '/' INTO want
    FROM complaints WHERE id = NEW.complaint_id;
  IF want IS NULL OR position(want in NEW.object_path) <> 1 THEN
    RAISE EXCEPTION 'that file is filed under another case' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER complaint_evidence_own_case BEFORE INSERT ON complaint_evidence
  FOR EACH ROW EXECUTE FUNCTION complaint_evidence_guard();

-- Evidence is what a decision was taken on. A file that can be swapped after
-- the decision is not evidence of anything.
CREATE TRIGGER complaint_evidence_append_only
  BEFORE UPDATE OR DELETE ON complaint_evidence
  FOR EACH ROW EXECUTE FUNCTION deny_change();

-- The counter is the numbering itself. Moving it backwards re-issues a number
-- that has already been given to somebody.
CREATE FUNCTION complaint_counter_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' OR NEW.seq < OLD.seq OR NEW.reg_year <> OLD.reg_year THEN
    RAISE EXCEPTION 'the register numbers only ever go forward' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER complaint_counters_forward_only
  BEFORE UPDATE OR DELETE ON complaint_counters
  FOR EACH ROW EXECUTE FUNCTION complaint_counter_guard();

-- The grants say the same thing to the application role, which cannot reach any
-- of this in the first place. Both, because a trigger is a rule and a grant is a
-- wall, and the register is worth having both.
REVOKE DELETE, TRUNCATE ON complaints, complaint_timeline, complaint_evidence,
                           complaint_counters FROM mokawlon_app;
