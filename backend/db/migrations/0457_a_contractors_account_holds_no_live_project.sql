-- منصة مقاولون — a contractor's account holds no live project request, whoever writes it: the app, or a seed or script that
-- declares itself the loader. Only the loader's own Firebase documents come over as they were.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 15 Nov 2026, first-hand, on seeing projects posted by contractor accounts on the shared server's board: «i can see
-- that there are pubished projects by the contractors is this applicable ?» (no: a request is a customer's ask for quotes, 0369),
-- then «yes remove them and add a constraint for this». They came from the demo seed's guests-only pack (seeds/demo/seed.mjs
-- `--only`, 14 Nov), which gave every guest ten projects, a contractor guest too. 0369 stopped none of them, for two reasons:
-- it fired only for a SIGNED-IN caller (`app_account_id()` set), and it let through every session that declares the loader
-- (`app_is_etl()`). The seed declares the loader, so that the moderators are not told and no notice is written.
--
-- THE RULE NOW, on both tables the fact lives in:
--   requests             a write that leaves a LIVE request (deleted_at NULL) with an account that holds a contractor profile is
--                        refused. That is an insert, a request handed to another account (customer_id), or a request put back
--                        (deleted_at cleared). An edit or a withdrawal is neither, so an existing request stays its poster's to
--                        change or withdraw (0369's D4 rule, kept).
--   contractor_profiles  an account that holds a live request is not made a contractor's, whether the profile is inserted or
--                        moved to it. A sign-up makes the profile in the transaction that makes the account (core/auth.ts
--                        `register`), and that account holds nothing yet; nothing else in the product makes a profile.
-- WHO IS HELD TO IT: every session that says who it is. That means a signed-in caller (`app_account_id()` set: the app, and
-- every door a seed acts through), and a session that declares the loader (`app_is_etl()`: the owner's login AND the
-- declaration, 0001), which is what a seed or a backfill does so that the moderators are not told.
-- THE ONE WAY IN is the loader bringing a Firebase document over: `app_is_etl()` AND the row's `legacy_key` set. That key is
-- the Firebase id, which only the loader writes (backend/etl/src/load/requests.mjs) and which the app role cannot even read
-- (0040). Firebase let a contractor post a project, and those come over as they were (0369's reason, kept). The seed writes no
-- `legacy_key`, so it is refused, and it now gives a contractor guest no project (seeds/demo/seed.mjs).
-- NOT ASKED, as in 0369: a bare owner's session that declares neither, which is a test's fixture setting a scene (a dozen
-- suites write a contractor's request that way). A tool that writes data declares the loader; one that did not would tell the
-- moderators of every row it wrote.
--
-- The requests side keeps 0369's words, code and name (42501, `not_a_customer`). Core's D3 asks the same question before it
-- writes anything (request-write.ts) and answers by that name. The profile side is refused as `holds_a_project`.
--
-- SECURITY DEFINER, as 0369's: each reads a table under row security. As the caller, a row the caller cannot see would read as
-- absent and the refusal would never fire. `app_is_etl()` reads `session_user`, which no definer changes.
-- Up Migration

CREATE OR REPLACE FUNCTION trg_requests_customer_only() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.deleted_at IS NULL
     -- what this write did: a new request, one handed to another account, or one put back
     AND (TG_OP = 'INSERT' OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR OLD.deleted_at IS NOT NULL)
     -- who wrote it: a signed-in caller, or the loader's declaration without a Firebase document (its own, the one way in)
     AND (app_account_id() IS NOT NULL OR (app_is_etl() AND NEW.legacy_key IS NULL))
     AND EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = NEW.customer_id) THEN
    RAISE EXCEPTION 'a contractor''s account posts no project request' USING ERRCODE = '42501', CONSTRAINT = 'not_a_customer';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_requests_customer_only() IS
  '0369, then 0457 (owner, 15 Nov 2026: «add a constraint for this»): no write leaves a live project request with an account that '
  'holds a contractor profile (an insert, a customer_id change, a deleted_at cleared), from a signed-in caller or a session that '
  'declares the loader; only the loader''s own Firebase documents (legacy_key set) come over as they were. A bare owner''s '
  'session (a test''s fixture) is not asked. 42501 not_a_customer.';
REVOKE ALL ON FUNCTION trg_requests_customer_only() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

DROP TRIGGER requests_customer_only ON requests;
CREATE TRIGGER requests_customer_only BEFORE INSERT OR UPDATE OF customer_id, deleted_at ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_requests_customer_only();

CREATE FUNCTION trg_contractor_profile_holds_no_project() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW.account_id IS DISTINCT FROM OLD.account_id)
     AND (app_account_id() IS NOT NULL OR app_is_etl())
     AND EXISTS (SELECT 1 FROM requests q
                  WHERE q.customer_id = NEW.account_id AND q.deleted_at IS NULL
                    AND NOT (app_is_etl() AND q.legacy_key IS NOT NULL)) THEN
    RAISE EXCEPTION 'an account that holds a project request is not made a contractor''s'
      USING ERRCODE = '42501', CONSTRAINT = 'holds_a_project';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_contractor_profile_holds_no_project() IS
  '0457 (owner, 15 Nov 2026): the other side of not_a_customer. An account holding a live project request is not given a '
  'contractor profile, inserted or moved, by a signed-in caller or a session that declares the loader, except by the loader while '
  'every live request it holds is its own Firebase document. A bare owner''s session is not asked. 42501 holds_a_project.';
REVOKE ALL ON FUNCTION trg_contractor_profile_holds_no_project() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER contractor_profiles_hold_no_project BEFORE INSERT OR UPDATE OF account_id ON contractor_profiles
  FOR EACH ROW EXECUTE FUNCTION trg_contractor_profile_holds_no_project();
