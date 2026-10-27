-- منصة مقاولون — a customer invites a named contractor to quote on one of their projects: «دعوة لتقديم عرض».
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- On Firebase the app's InviteToBidSheet offers the customer their OPEN projects, and inviteContractorToBid writes
-- NotificationEvents.invitedToBid into the contractor's inbox — once per project per contractor, for ever, FROM THIS
-- DEVICE (a SharedPreferences flag, `invited|…`), and returns false when the flag is set so the sheet says «سبق أن دعوت
-- هذا المقاول لهذا المشروع». On the new backend a client writes no inbox row (0160), and nothing wrote this one (the
-- phone lane's W-8i ask, item 2).
--
-- request_invite(p_request, p_contractor) is the door, called by core for POST /requests/:id/invitations:
--
--   - THE PROJECT IS THE CALLER'S, AND OPEN. Not theirs and not there are one answer (0257's rule), named
--     `invitation_request_yours`, and so is a withdrawn one; a project that is theirs and not open — under review,
--     refused, closed, under way, done, or its customer's account hidden (owner_visible) — is
--     `invitation_request_open`, the state the quote's gate refuses a quote in (trg_applications_gate, 0341).
--   - THE CONTRACTOR IS ONE THE PUBLIC CAN SEE: in contractor_directory with a shown page, as C9 asks (0344) —
--     `invitation_contractor_shown`, which tells the caller only what the directory tells everybody. Not oneself:
--     `invitation_not_self`.
--   - ONCE PER PROJECT AND CONTRACTOR, FOR EVER — STORE THE ANSWER, DON'T COMPUTE IT. The invitation is a row of
--     request_invitations, keyed by the pair, written by this door and nothing else. Not a probe of the inbox: the
--     notice's type, `serviceRequested`, has other writers of the same shape (0308 dropped exactly such a probe for
--     the quote's notice), and a contractor may delete a notice, which would hand the customer a second invitation.
--     The pair's check comes first and spends nothing; a second ask answers false, which is the sheet's «سبق أن دعوت».
--     ONE AT A TIME PER PAIR, as C9 (0344, the W-8i review's F2): two asks arriving together — two devices, a retry —
--     would both pass the check before either wrote, and the second would spend a share of the meter before the key
--     stopped it. A transaction lock on the pair, before the check and before the meter's row lock, in every call.
--   - METERED per caller (`invitation`: ten an hour, thirty a day — C9's numbers), after the pair's check, so a
--     customer cannot spray every contractor's inbox: `invitation_metered`, which the route answers 429. The meter
--     is the caller's own, so naming it tells them nothing about anybody else.
--   - THE COPY IS THE SERVER'S, NotificationEvents.invitedToBid's: «دعوة لتقديم عرض» / «دعاك {name} لتقديم عرض على
--     مشروع[ في {place}]: {details, fifty characters}». The name is the caller's account name, «أحد المستخدمين» when
--     blank (app_trim, 0339); the place is the project's city by name, as 0264's announcement prints it; the excerpt
--     is the project's details trimmed and cut at fifty with «...», as 0339's chat notice cuts at sixty. Target: the
--     project. WHAT IT PUBLISHES: the customer's name, to the one contractor they chose, about a project whose place
--     and details are public (0316) — where Firebase's row carried the customer's phone, and K1/K3 publish no actor.
--   - A contractor who blocked the customer still gets the row, as every door's notice does (0344); their inbox and
--     badge leave it out (0337) and the push worker drops the push, and the customer is answered as anybody is, so
--     the answer says nothing of the block.
--   - None from the ETL: Firebase kept no invitation but the notice and a device's flag, so the table starts empty and
--     a customer who invited on Firebase may invite that contractor to that project once more here.

-- Up Migration

CREATE TABLE request_invitations (
  request_id    uuid NOT NULL REFERENCES requests ON DELETE CASCADE,
  contractor_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  invited_at    timestamptz NOT NULL DEFAULT now(),
  -- The door's "invited already?" probe and its race: two asks for one pair meet on this key.
  PRIMARY KEY (request_id, contractor_id)
);
COMMENT ON TABLE request_invitations IS
  'A customer''s invitation of a named contractor to quote on one of their projects (0345): one row per pair, for '
  'ever. Written by request_invite alone.';
-- The FK's referencing side: an account's deletion finds its invitations by it.
CREATE INDEX request_invitations_contractor ON request_invitations (contractor_id);
-- Row security on, no policy, and no grant to any role: the door's alone, FORCE off as everywhere (0190, 0284).
ALTER TABLE request_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON request_invitations FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION request_invite(p_request uuid, p_contractor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); r requests%ROWTYPE; my_name text; place text; summary text;
BEGIN
  IF app_is_etl() THEN RETURN false; END IF;
  SELECT * INTO r FROM requests WHERE id = p_request;
  -- ONE ANSWER for not-yours, not-there and withdrawn, and for a caller with no session, who owns nothing.
  IF NOT FOUND OR me IS NULL OR r.customer_id IS DISTINCT FROM me OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  IF p_contractor IS NOT DISTINCT FROM me THEN
    RAISE EXCEPTION 'a customer does not invite themself' USING ERRCODE = '23514', CONSTRAINT = 'invitation_not_self';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN
    RAISE EXCEPTION 'no such contractor' USING ERRCODE = '23503', CONSTRAINT = 'invitation_contractor_shown';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('request_invite ' || p_request::text || ' ' || p_contractor::text, 0));
  -- Invited already: false, and nothing spent.
  IF EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = p_request AND i.contractor_id = p_contractor) THEN
    RETURN false;
  END IF;
  IF NOT rate_limit_take('invitation', me::text, 10, interval '1 hour', 30) THEN
    RAISE EXCEPTION 'too many invitations' USING ERRCODE = '54000', CONSTRAINT = 'invitation_metered';
  END IF;
  -- The pair's lock above makes a second ask wait and then answer false at the check; the key refuses a duplicate outright
  -- rather than passing over it, should anything ever write the table but this door.
  INSERT INTO request_invitations (request_id, contractor_id) VALUES (p_request, p_contractor);
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  summary := app_trim(r.details);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'serviceRequested', 'دعوة لتقديم عرض',
          'دعاك ' || coalesce(my_name, 'أحد المستخدمين') || ' لتقديم عرض على مشروع'
            || CASE WHEN nullif(app_trim(place), '') IS NULL THEN '' ELSE ' في ' || app_trim(place) END
            || ': ' || CASE WHEN length(summary) > 50 THEN left(summary, 50) || '...' ELSE summary END,
          'request', p_request, me, false);
  RETURN true;
END $$;

COMMENT ON FUNCTION request_invite(uuid, uuid) IS
  'A customer invites a named contractor to quote on their open project (0345): the caller''s own project, a contractor '
  'the public can see, once per pair for ever (request_invitations), metered per caller (invitation); the server''s '
  'copy. Answers true when this call invited, false when the pair was invited already; refusals by name.';

REVOKE ALL ON FUNCTION request_invite(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_invite(uuid, uuid) TO mokawlon_app;
