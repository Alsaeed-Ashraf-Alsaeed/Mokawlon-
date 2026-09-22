-- منصة مقاولون — a contractor's own quote answers one thing, and every refusal has a name.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D12/D13/D14. `application_withdraw` and `application_requote` have existed since 0040 and
-- NOTHING HAS EVER CALLED EITHER — batch 30 is the route. Both carry the defect 0256 closed on
-- `request_complete`, and they carry it for the same reason: the rule that a door answers one
-- thing arrived after they were written, and nothing could reach them to notice.
--
-- Measured across the whole family, comments stripped:
--
--     application_decide     6 raises,  0 named,  42501 for "not yours",  23503 for "no such"
--     application_requote    5 raises,  0 named,  same
--     application_withdraw   4 raises,  0 named,  same
--     request_complete       5 raises,  5 named,  no 42501          <- fixed in 0256
--
-- So a signed-in caller could walk uuids and learn which ones are real quotes. Both doors this
-- batch's routes use now answer 23503 `quote_is_yours` to "not yours" and "not there" alike.
--
-- ## `application_decide` IS DELIBERATELY NOT TOUCHED
--
-- It has the same defect and it is left with it, on purpose. It is D16's door — the approval
-- that rejects the rivals, moves the project to `inProgress`, creates the engagement and its
-- party rows, opens a thread and fans out. That is the first write in this sequence whose
-- blast radius is a set of OTHER people's rows, and `mokawlon-a0` and I agreed it should not
-- be built, or reviewed, by sessions that have spent five batches reading these migrations'
-- comments as true.
--
-- Fixing its error shape here would mean restating a function whose trigger cascade I am not
-- building yet, in a batch whose reviewer is not the one who should see it. The defect is
-- unreachable until D16 has a route, and it is recorded here so the batch that builds that
-- route finds it named rather than discovering it again.
--
-- ## EVERY REFUSAL CARRIES A NAME
--
-- The API maps no PostgreSQL error codes, so an unhandled raise is a 500 and matching the
-- message would be a denylist over spellings (batch 22).
--
--     quote_is_yours       no such quote, or not the caller's — ONE answer, 404
--     quote_id_required    a NULL id
--     quote_undecided      only an undecided quote can be withdrawn
--     quote_refilable      only a rejected or withdrawn quote is re-filed
--     project_open         that project is not open for quotes
--
-- None is a row in `pg_constraint`, and the test asserts they are not — which doubles as a
-- collision detector (batch 25). The closed-set test 0256 introduced is extended to both of
-- these: the names the doors raise and the names core handles are read from different places
-- and compared, so a raise core cannot name reaches `default: throw` and reds rather than
-- reaching a caller as a 500.
--
-- THE BODIES ARE 0040'S, TRANSFORMED RATHER THAN RETYPED — each substitution asserted to occur
-- exactly once, and the installed `prosrc` diffed against this file afterwards. Neither
-- signature changes: `CREATE OR REPLACE`, not DROP, and no database body calls either (checked
-- with comments stripped, because the unstripped form finds comments).

-- Up Migration

CREATE OR REPLACE FUNCTION application_withdraw(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'withdrawing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote can be withdrawn'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = p_application;
END $$;

CREATE OR REPLACE FUNCTION application_requote(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; r requests%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 're-filing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status NOT IN ('rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'only a rejected or withdrawn quote is re-filed; this one is %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_refilable';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id;
  IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'that project is not open for quotes'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  -- Undecided again, so without the moments of the decision and the withdrawal
  -- it is undoing: a pending row carrying `decided_at` reads as decided to
  -- anything that asks (`mokawlon-2f`).
  UPDATE applications SET status = 'pending', decided_at = NULL, withdrawn_at = NULL
   WHERE id = p_application;
END $$;

-- Restated: a function can come back from a replace without its grants (batch 5e).
--
-- AND NARROWED, which is the part that is not a restatement. 0040 granted these two to
-- `mokawlon_app` alone — but the worker could execute them anyway, and still can execute
-- sixty other definers nobody granted it, because `ALTER DEFAULT PRIVILEGES` on FUNCTIONS
-- grants EXECUTE to `mokawlon_app` AND `mokawlon_worker`, and the event trigger that takes
-- the blanket grant back on a definer (`mokawlon_no_public_functions`) names PUBLIC,
-- `mokawlon_ro` and `mokawlon_app` — never the worker. Measured on a built database:
-- 118 definers, 79 executable by the worker, 17 of them granted by name in a migration,
-- so 62 are held by the default alone.
--
-- That is not an escalation, and the reason is worth writing next to the fix rather than
-- being rediscovered: `app_account_id()` returns NULL unless `session_user` is
-- `mokawlon_app` or `mokawlon_owner`, so every door deriving its caller from it refuses the
-- worker whatever the grant says. Probed: as `mokawlon_worker`, with `app.account_id` set
-- to the customer's own id, `application_decide` still refused 42501 — and so did the
-- control with nothing set, which is the same answer for the right reason.
--
-- So this REVOKE buys no privilege back today. It is here because the grant is a SENTENCE:
-- these doors answer a contractor about their own quote, the design says the worker "acts
-- as the system, never as a person", and a grant naming the worker tells the next reader
-- the opposite. The whole-population version of this belongs in its own change, with the
-- worker's definer set declared the way the application's already is in `schema-audit`.
REVOKE ALL ON FUNCTION application_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION application_requote(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_withdraw(uuid) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION application_requote(uuid) TO mokawlon_app;
