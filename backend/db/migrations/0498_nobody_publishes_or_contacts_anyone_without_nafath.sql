-- منصة مقاولون — Nobody publishes anything or contacts anyone without Nafath: while the switch is on, an account Nafath has not verified is refused every new project, good, property advert and sponsored ad, and every chat, message, quote, price round, site visit and invitation.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 20 Nov 2026, first-hand, twice: «no one can publish a project or a good or contacting anyone without nafath
-- verficatIon», and «so to publish a good or a project or to message anyone you have to verify through nafath first». Asked
-- whether property adverts and sponsored ads are held too, and what becomes of what is already posted: «1- yes anythng should
-- require nafath 2- no worries the app is not launched yet». So every door below asks, and nothing already posted is taken
-- down or touched: the refusal is of a new action only.
--
-- ONE SWITCH, AS BEFORE, NOW READ ONE WAY. app_config 'nafath', field requiredForPublishers: ON only when it is the JSON value
-- true, the reading core's nafathGate has always made (GET /api/v1/config/nafath). trg_property_nafath read it with
-- `::boolean`, which takes "true", "yes", "on", 1 ... as on and throws on 2 or "maybe": the two disagreed on 14 of the 22 stored
-- values the W-1 round-11 review measured. Both now ask nafath_required(). The field keeps its name, because both front ends
-- read it by that name; from here it holds every publish and every contact, not property adverts alone. OFF where the row is
-- absent, which is every fresh database and every test's: a test turns it on for itself. The shared server turns it on in
-- backend/staging/after-migrate.sql (S4), which comes with the app's half (the Nafath sheet before every door below), so no
-- phone meets a refusal it cannot explain. Turned off, nobody is asked again and nothing is refused: the way out if Nafath
-- itself stops answering.
--
-- WHO IS ASKED: the person acting, app_account_id(). The worker, and a session that names no account, are the system acting:
-- nobody to ask. The ETL loads history. On an UPDATE, only the row's own account is asked (the trigger's argument names the
-- column that holds it): a moderator's decision on somebody else's advert, the other party's move on a quote, the worker's
-- sweeps are theirs, never the owner's. Verification is never undone (nafath_assert alone writes nafath_verified_at, and only
-- sets it), so an account that verified once is never asked again.
--
-- THE DOORS. Created (BEFORE INSERT, the person acting): requests, listings, sponsored_ads, conversations (every new chat:
-- by account, by advert, by hire, and the one a hire opens inside application_decide), messages (every send: words, a photo,
-- the cards a price talk and a milestone write), applications (a quote), negotiation_rounds (a price round), and
-- request_invitations. Property adverts keep their own guard, property_nafath (0245), which asks the advert's owner; it now
-- reads the switch and the badge through the helpers below. Put back before the public (BEFORE UPDATE, the row's own account,
-- each trigger named to sort after its table's `_publish` trigger, so its WHEN sees the `pending` an edit is sent back as):
--   * a project back to `pending` (an edit of a refused one, request_resubmit) or to `open` (a reopen, an un-approved hire);
--   * a good, a property advert or a sponsored ad back to `pending` (an edit, a renewal), switched back on, or a good or a
--     property advert taken back from sold / closed;
--   * a quote back to `pending` (re-filed, application_requote);
--   * a site visit proposed or confirmed, by either side (application_visit).
-- And contractor_contacted («تواصل», 0344), which writes no row of its own to guard: it asks first.
--
-- NOT ASKED: reading anything; taking something down (closing, withdrawing, switching off, marking sold or reserved,
-- deleting); a customer turning a quote down; a visit declined; reviews; a contractor's profile and portfolio.
--
-- THE REFUSAL: 42501, the constraint nafath_required, a message starting 'nafath_required' as the property guard has always
-- said. A raise with no constraint name fell through core's constraint switches to a 500; this one is answered by the API from
-- every route as 403 {code: 'forbidden', reason: 'nafath_required'} (isNafathRequired), the answer POST /api/v1/properties
-- has always given. Core also asks first at every door (requireNafath), so a meter taken before the write is never spent on a
-- refusal, and the refusal comes before anything is read.
--
-- Read cost: per guarded write, the switch's row by its key and the actor's account by its key; nothing on a read.

-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. The questions
-- ---------------------------------------------------------------------------------------------------------------------
-- Is the platform asking for Nafath now: the switch, true only for the JSON value true; false for an absent row or field, for
-- a value that is not an object, and for every other value. It cannot throw on what is stored.
CREATE FUNCTION nafath_required()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT c.value -> 'requiredForPublishers' = 'true'::jsonb FROM app_config c WHERE c.key = 'nafath'), false)
$$;
COMMENT ON FUNCTION nafath_required() IS
  '0498: whether the platform asks for Nafath before a publish or a contact: app_config nafath.requiredForPublishers is the '
  'JSON value true. The one reading: the guards, core''s nafathGate and GET /api/v1/config/nafath all ask this.';

-- Has this account verified with Nafath. A definer, as account_fal_current (0484): whether it is verified is a fact about the
-- account checked, never about what the caller may read of it.
CREATE FUNCTION account_nafath_verified(p_account uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT a.nafath_verified_at IS NOT NULL FROM accounts a WHERE a.id = p_account), false)
$$;
COMMENT ON FUNCTION account_nafath_verified(uuid) IS
  '0498: whether an account has verified with Nafath (nafath_verified_at set, which only nafath_assert writes); false for an '
  'id that is nobody.';

-- Does Nafath stop the caller now: a person acting (not the system, not the ETL), the switch on, and not verified. Core asks it
-- first at every door; the guards below ask it through nafath_gate.
CREATE FUNCTION nafath_stops_me()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_account_id() IS NOT NULL AND NOT app_is_etl() AND nafath_required()
     AND NOT account_nafath_verified(app_account_id())
$$;
COMMENT ON FUNCTION nafath_stops_me() IS
  '0498: whether the caller must verify with Nafath before a publish or a contact: signed in, not the ETL, the switch on, not '
  'verified. False with no caller.';

-- The refusal, raised the same way by every guard.
CREATE FUNCTION nafath_gate()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF nafath_stops_me() THEN
    RAISE EXCEPTION 'nafath_required: this account has not verified its identity with Nafath'
      USING ERRCODE = '42501', CONSTRAINT = 'nafath_required';
  END IF;
END $$;
COMMENT ON FUNCTION nafath_gate() IS
  '0498: refuses a caller nafath_stops_me() stops: 42501, constraint nafath_required. Asked by every guard of 0498 and by '
  'contractor_contacted.';

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. The guard, one function for every table
-- ---------------------------------------------------------------------------------------------------------------------
-- BEFORE INSERT: the person acting is asked. BEFORE UPDATE with an argument: only when the row is the actor's own, the
-- argument naming the column that holds its account; without one, whoever acts (a site visit is either side's). A definer,
-- so it reads the switch and the badge whoever writes (schema-audit: a trigger that reads `accounts` is one).
CREATE FUNCTION trg_needs_nafath()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND TG_NARGS > 0
     AND (to_jsonb(NEW) ->> TG_ARGV[0])::uuid IS DISTINCT FROM app_account_id() THEN
    RETURN NEW;
  END IF;
  PERFORM nafath_gate();
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_needs_nafath() IS
  '0498: the Nafath guard of every publish and every contact. On INSERT, asks the person acting; on UPDATE with an argument, '
  'only the account in that column, when it is the actor; with none, the actor. Refuses through nafath_gate.';

-- The property advert's own guard (0080, attached by 0245), unchanged in what it asks (the advert's owner, ETL excepted) and
-- now asking it through the same questions, with the constraint name the API answers by.
CREATE OR REPLACE FUNCTION trg_property_nafath()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF nafath_required() AND NOT account_nafath_verified(NEW.owner_id) THEN
    RAISE EXCEPTION 'nafath_required: this account has not verified its identity with Nafath'
      USING ERRCODE = '42501', CONSTRAINT = 'nafath_required';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Created: every new publication and every new contact
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TRIGGER requests_needs_nafath BEFORE INSERT ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER listings_needs_nafath BEFORE INSERT ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER sponsored_ads_needs_nafath BEFORE INSERT ON sponsored_ads
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER conversations_needs_nafath BEFORE INSERT ON conversations
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER messages_needs_nafath BEFORE INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER applications_needs_nafath BEFORE INSERT ON applications
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER negotiation_rounds_needs_nafath BEFORE INSERT ON negotiation_rounds
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();
CREATE TRIGGER request_invitations_needs_nafath BEFORE INSERT ON request_invitations
  FOR EACH ROW EXECUTE FUNCTION trg_needs_nafath();

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Put back before the public, by its own account
-- ---------------------------------------------------------------------------------------------------------------------
-- BEFORE triggers fire in the order of their names, and a WHEN is read just before its trigger would run, on the row the
-- earlier ones made. `<table>_publish` turns an edit into `pending`; `<table>_republish_…` sorts after it ('r' > 'p'), so its
-- WHEN sees that `pending`. Named before it, an edit would pass with the status it came with.

-- A project: back to the moderators (an edit of a refused one) or back on the board (a reopen; a hire un-approved). A
-- moderator's approval is pending -> open too, and is the moderator's, not the customer's.
CREATE TRIGGER requests_republish_needs_nafath BEFORE UPDATE ON requests
  FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('open', 'pending'))
  EXECUTE FUNCTION trg_needs_nafath('customer_id');

-- A good: back to review (an edit), switched back on, or taken back from sold.
CREATE TRIGGER listings_republish_needs_nafath BEFORE UPDATE ON listings
  FOR EACH ROW
  WHEN ((NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending')
        OR (NEW.is_active AND NOT OLD.is_active)
        OR (OLD.deal_status = 'sold' AND NEW.deal_status IS DISTINCT FROM 'sold'))
  EXECUTE FUNCTION trg_needs_nafath('owner_id');

-- A property advert: back to review (an edit, a new licence), switched back on, or taken back from closed.
CREATE TRIGGER properties_republish_needs_nafath BEFORE UPDATE ON properties
  FOR EACH ROW
  WHEN ((NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending')
        OR (NEW.is_active AND NOT OLD.is_active)
        OR (OLD.deal_status = 'closed' AND NEW.deal_status IS DISTINCT FROM 'closed'))
  EXECUTE FUNCTION trg_needs_nafath('owner_id');

-- A sponsored ad: back to review (an edit, a renewal, ad_renew), or switched back on.
CREATE TRIGGER sponsored_ads_republish_needs_nafath BEFORE UPDATE ON sponsored_ads
  FOR EACH ROW
  WHEN ((NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending')
        OR (NEW.is_active AND NOT OLD.is_active))
  EXECUTE FUNCTION trg_needs_nafath('publisher_id');

-- A quote filed again after it was turned down or withdrawn (application_requote). A customer un-approving one moves it too,
-- and is the customer's, not the contractor's.
CREATE TRIGGER applications_refile_needs_nafath BEFORE UPDATE ON applications
  FOR EACH ROW
  WHEN (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending')
  EXECUTE FUNCTION trg_needs_nafath('contractor_id');

-- A site visit proposed (or moved) or confirmed, by whichever side does it. A decline is not asked.
CREATE TRIGGER applications_visit_needs_nafath BEFORE UPDATE ON applications
  FOR EACH ROW
  WHEN (NEW.visit_status IN ('proposed', 'confirmed')
        AND (NEW.visit_status IS DISTINCT FROM OLD.visit_status OR NEW.visit_at IS DISTINCT FROM OLD.visit_at))
  EXECUTE FUNCTION trg_needs_nafath();

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. «تواصل» (0344): no row of its own to guard, so it asks first. The rest is 0344's, word for word.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION contractor_contacted(p_contractor uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF app_is_etl() OR me IS NULL OR p_contractor IS NULL OR p_contractor = me THEN RETURN 0; END IF;
  -- 0498: a contact is a contact; asked before anything is read, so a refused caller learns nothing about the contractor.
  PERFORM nafath_gate();
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN RETURN 0; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('contractor_contacted ' || me::text || ' ' || p_contractor::text, 0));
  IF EXISTS (SELECT 1 FROM notifications n
              WHERE n.account_id = p_contractor AND n.actor_id = me AND n.type = 'contactRequest' AND NOT n.by_system
                AND n.created_at > now() - interval '24 hours') THEN
    RETURN 0;
  END IF;
  IF NOT rate_limit_take('contact_notice', me::text, 10, interval '1 hour', 30) THEN RETURN 0; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'contactRequest', 'تواصل جديد',
          coalesce(my_name, 'أحد المستخدمين') || ' فتح تواصلًا معك من خلال ملفك في مقاولون',
          'worker', p_contractor, me, false);
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Who may ask
-- ---------------------------------------------------------------------------------------------------------------------
-- The app asks two questions itself: the switch (core's nafathGate, which GET /api/v1/config/nafath serves to everybody) and
-- the caller's own (core's requireNafath). The badge, the refusal and the guard are only ever reached from inside a definer or
-- a trigger, as the owner, so nobody else is granted them.
REVOKE ALL ON FUNCTION nafath_required(), account_nafath_verified(uuid), nafath_stops_me(), nafath_gate(), trg_needs_nafath()
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION nafath_required(), nafath_stops_me() TO mokawlon_app;
-- contractor_contacted's own grant, as 0344 gave it: the CREATE OR REPLACE above took it back (the bootstrap's event trigger
-- revokes every definer it sees made, the conversation_open hazard).
REVOKE ALL ON FUNCTION contractor_contacted(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION contractor_contacted(uuid) TO mokawlon_app;
