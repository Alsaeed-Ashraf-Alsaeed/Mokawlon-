-- Up Migration

-- 0369 — NOT-A-CUSTOMER (owner, 6 Nov, first-hand after the app's lane relayed it: "yes it should"): a contractor's
-- account posts no project request. A request is a customer's ask for quotes; a contractor's account answers them.
-- Both front ends already offer «اطلب خدمة» to a non-contractor only (SIGNUP-ROLES' comparison: «نشر طلب مشروع
-- واستقبال عروض الأسعار» ✓ for «صاحب مشروع أو عقار», ✗ for «مقاول»), and D3 (core's createRequest) asks first and
-- answers `not_a_customer` by name. This is the floor under it: a request row inserted for an account that holds a
-- contractor profile — what makes an account a contractor's, as /me and B4's `not_a_contractor` read it — is refused.
--
-- ONLY FOR A SIGNED-IN CALLER (`app_account_id()` set): the app role always has one, and every request the API makes
-- is the caller's own (RLS). The loader is exempt (`app_is_etl()`): Firebase let a contractor post one, and those rows
-- come over as they were. An edit (D4) is untouched — an existing request stays its poster's to change or withdraw.
--
-- SECURITY DEFINER because the profile it reads is under RLS: as the caller, a profile the caller cannot see would
-- read as absent and the refusal would never fire (schema-audit's "no guard decides a refusal from a table its
-- caller may not see"). `app_account_id()` still reads the caller's own session setting.

CREATE FUNCTION trg_requests_customer_only() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NOT NULL AND NOT app_is_etl()
     AND EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = NEW.customer_id) THEN
    RAISE EXCEPTION 'a contractor''s account posts no project request' USING ERRCODE = '42501', CONSTRAINT = 'not_a_customer';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION trg_requests_customer_only() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER requests_customer_only BEFORE INSERT ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_requests_customer_only();
