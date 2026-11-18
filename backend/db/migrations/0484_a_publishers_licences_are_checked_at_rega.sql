-- Up Migration
-- 0484 — the publisher's licences are checked: the ad licence at REGA for every offer, FAL once per account for a
-- broker, and a broker whose FAL ends has every live advertisement hidden until it is renewed.
--
-- The owner, 18 Nov 2026, first-hand: under «صفة المعلن» an owner verifies Nafath and the ad licence; a broker Nafath,
-- FAL (once per account, again when it ends) and the ad licence; «تحقق الآن» on each; REGA down = publishing blocked;
-- every check notifies; «yes hide them and tell him and put a status on them hidden till you renew»: a broker's FAL
-- ends -> every live ad of theirs hidden, one notice, «مخفية حتى تجديد رخصة فال», and renewing brings them back. The
-- ad licence NUMBER stays on the ad (REGA م٨/١١, the owner the same day); FAL and the others are badges.
--
-- WHO ASKS REGA. The API (backend/api/src/rega-provider.ts), with no connection held, then records the answer through
-- `rega_check_record`, the one door into `rega_checks`. The API is this role's only user, so the door trusts its word
-- about REGA, as `nafath_mfa_close` trusts it about Elm. Until REGA's keys exist the API's provider is a mock.
--
-- WHAT THE DATABASE HOLDS ITSELF TO, beyond the API's own rules (core property-write.ts):
--   * an advertisement that names a check (`ad_licence_check_id`) names a VALID ad check of ITS owner, of ITS number,
--     ITS property type and city, made in the last 24 hours, and takes REGA's expiry from it;
--   * an advertisement hidden for FAL (`fal_hidden_at`) cannot be switched on by anyone — not its owner's switch, not an
--     approval — and neither can a broker's advertisement whose owner's FAL has lapsed (`accounts.fal_lapsed_at`); the
--     renewal is the only door back, and it brings back what it hid.
-- Requiring a check on every create is the API's rule, not a constraint: the loader moves the old board over with none.
--
-- 0350's warning, honoured: the new writer of `is_active = false` (the FAL sweep) leaves a mark of its own
-- (`fal_hidden_at`), read by `property_review` and `trg_properties_publish`, so an approval never reads it as a pause.
--
-- NOT HERE (needs REGA itself): the daily re-check that hides an ad or a FAL cancelled at REGA (A7, F7). The mock never
-- cancels anything, so nothing would move.

-- ---------------------------------------------------------------------------------------------------------------------
-- FAL, ONCE PER ACCOUNT
-- ---------------------------------------------------------------------------------------------------------------------
-- `fal_verified_at` the last check that said valid; `fal_expires_on` REGA's end date from it; `fal_lapsed_at` set by the
-- sweep the day it ends (and what keeps a broker's ads off), cleared by the next valid check; `fal_reminded_days` the
-- last reminder sent for this end date (30, then 7), cleared by the next valid check.
ALTER TABLE accounts
  ADD COLUMN fal_number        text,
  ADD COLUMN fal_verified_at   timestamptz,
  ADD COLUMN fal_expires_on    date,
  ADD COLUMN fal_lapsed_at     timestamptz,
  ADD COLUMN fal_reminded_days smallint,
  ADD CONSTRAINT accounts_fal_number_size CHECK (fal_number IS NULL OR length(fal_number) BETWEEN 1 AND 40),
  ADD CONSTRAINT accounts_fal_whole CHECK (fal_verified_at IS NULL
                                           OR (fal_number IS NOT NULL AND fal_expires_on IS NOT NULL)),
  ADD CONSTRAINT accounts_fal_lapse_needs_a_fal CHECK (fal_lapsed_at IS NULL OR fal_verified_at IS NOT NULL),
  ADD CONSTRAINT accounts_fal_reminded CHECK (fal_reminded_days IS NULL OR fal_reminded_days IN (30, 7));

-- Read by core (the account's own page, the badge on the board, the create's FAL rule). Written only by the doors
-- below: a new column has no grant at all, so not granting UPDATE is the lock. The number is the API's to serve to
-- its holder and to moderators only; the read-only role gets the dates, not the number.
GRANT SELECT (fal_number, fal_verified_at, fal_expires_on, fal_lapsed_at) ON accounts TO mokawlon_app;
GRANT SELECT (fal_verified_at, fal_expires_on, fal_lapsed_at) ON accounts TO mokawlon_ro;

-- Query: the FAL sweep's (`fal_expiry_sweep`): verified, not yet lapsed, ending by a date, oldest end first.
CREATE INDEX accounts_fal_ending ON accounts (fal_expires_on, id)
  WHERE fal_verified_at IS NOT NULL AND fal_lapsed_at IS NULL;

-- Is this account's FAL current: verified, not lapsed, and ending after Riyadh's today. The badge, the create's rule
-- and the switch-on guard ask the same question through this one function.
CREATE FUNCTION account_fal_current(p_account uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT a.fal_verified_at IS NOT NULL AND a.fal_lapsed_at IS NULL
                          AND a.fal_expires_on > (now() AT TIME ZONE 'Asia/Riyadh')::date
                     FROM accounts a WHERE a.id = p_account), false)
$$;
-- Has this account's FAL lapsed (the sweep said so, and no check since has said valid). Only an account that verified
-- FAL here can lapse; one that never did is not held by this (its old ads were posted under the typed number).
CREATE FUNCTION account_fal_lapsed(p_account uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT a.fal_lapsed_at IS NOT NULL FROM accounts a WHERE a.id = p_account), false)
$$;
-- Both are public reads, not doors: a badge's question about an account id, false for one that is nobody, so there is
-- nothing to enumerate. The app asks both (the board, the create, the trigger); the worker the second only, because the
-- trigger names it on every UPDATE the sweeps make and a function's privilege is checked when the trigger's expression
-- is prepared, not when its arm is reached.
REVOKE ALL ON FUNCTION account_fal_current(uuid), account_fal_lapsed(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION account_fal_current(uuid), account_fal_lapsed(uuid) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION account_fal_lapsed(uuid) TO mokawlon_worker;

-- ---------------------------------------------------------------------------------------------------------------------
-- EVERY «تحقق الآن», AS REGA ANSWERED IT
-- ---------------------------------------------------------------------------------------------------------------------
-- The trail moderators read, and what an advertisement's create points at. `unavailable` is kept too (REGA did not
-- answer): it is the trail of why a person could not send. The type and city are the ad's, as sent with the check; no
-- foreign key on them: a record of what was asked, not a relation.
CREATE TABLE rega_checks (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  -- Cascades as the account's other records do: an account is only ever soft-deleted outside a test's fixture.
  account_id    uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IS NOT NULL AND kind IN ('ad', 'fal')),
  number        text NOT NULL CHECK (length(number) BETWEEN 1 AND 40),
  property_type text CHECK (property_type IS NULL OR length(property_type) BETWEEN 1 AND 40),
  city_id       smallint,
  outcome       text NOT NULL CHECK (outcome IS NOT NULL AND outcome IN
                  ('valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'unavailable')),
  expires_on    date,
  checked_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rega_checks_fal_has_no_place CHECK (kind <> 'fal' OR (property_type IS NULL AND city_id IS NULL
                                                 AND outcome NOT IN ('city_mismatch', 'type_mismatch'))),
  CONSTRAINT rega_checks_ad_names_its_type CHECK (kind <> 'ad' OR property_type IS NOT NULL),
  CONSTRAINT rega_checks_valid_has_an_end CHECK (outcome <> 'valid' OR expires_on IS NOT NULL)
);
COMMENT ON TABLE rega_checks IS
  '0484 (owner, 18 Nov 2026): each «تحقق الآن» on an ad licence or a FAL licence, with REGA''s answer. Written by rega_check_record only.';
ALTER TABLE rega_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rega_checks FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Query: the advertisement's check (`rega_ad_check_fits`: WHERE id = $1, the primary key) and the account's newest
-- checks of one kind for the moderators' trail and the form's reopen (WHERE account_id = $1 AND kind = $2 ORDER BY
-- id DESC LIMIT n). The id is a uuidv7, so its order is the time order. Also the foreign key's referencing side.
CREATE INDEX rega_checks_by_account ON rega_checks (account_id, kind, id DESC);

-- ---------------------------------------------------------------------------------------------------------------------
-- THE ADVERTISEMENT'S SIDE
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE properties
  ADD COLUMN ad_licence_check_id     uuid REFERENCES rega_checks ON DELETE SET NULL,
  ADD COLUMN fal_hidden_at           timestamptz,
  ADD COLUMN licence_reminded_expiry date;
-- The API names the check at create and edit; the trigger below holds it to the rules. The other two are the
-- worker's and the renewal's, never the app's.
GRANT SELECT (ad_licence_check_id, fal_hidden_at, licence_reminded_expiry) ON properties TO mokawlon_app;
GRANT INSERT (ad_licence_check_id), UPDATE (ad_licence_check_id) ON properties TO mokawlon_app;
GRANT SELECT (ad_licence_check_id, fal_hidden_at) ON properties TO mokawlon_ro;

-- Query: the foreign key's referencing side (a check is never deleted, but the audit holds every key to it).
CREATE INDEX properties_ad_licence_check ON properties (ad_licence_check_id) WHERE ad_licence_check_id IS NOT NULL;
-- Query: «مستخدم في إعلان آخر» (`ad_licence_in_use`: WHERE ad_license_number = $1 AND deleted_at IS NULL AND …), and
-- the renewal's (`rega_check_record`: WHERE owner_id = $1 AND fal_hidden_at IS NOT NULL).
CREATE INDEX properties_by_ad_licence ON properties (ad_license_number)
  WHERE deleted_at IS NULL AND offer_group <> 'wanted';
CREATE INDEX properties_fal_hidden ON properties (owner_id) WHERE fal_hidden_at IS NOT NULL;
-- Query: the FAL sweep's (`fal_expiry_sweep`: WHERE owner_id = $1 AND advertiser_role = 'broker' AND is_active …):
-- served by `properties_owner` (owner_id, posted_at DESC, id DESC), whose prefix is the owner.

-- Does a check fit this advertisement: a VALID ad check of this owner, of this number, type and city, made in the last
-- 24 hours. REGA's end date when it does, NULL when it does not. The trigger's question, and core's before it writes.
-- The caller's own: the owner writing their advertisement (a moderator never edits one), so another caller is answered
-- NULL, as a check that does not fit.
CREATE FUNCTION rega_ad_check_fits(p_check uuid, p_owner uuid, p_number text, p_type text, p_city smallint)
RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL OR p_owner IS NULL OR app_account_id() IS DISTINCT FROM p_owner THEN RETURN NULL; END IF;
  RETURN (SELECT c.expires_on FROM rega_checks c
   WHERE c.id = p_check AND c.kind = 'ad' AND c.outcome = 'valid'
     AND c.account_id = p_owner AND c.number = p_number
     AND c.property_type = p_type AND c.city_id IS NOT DISTINCT FROM p_city
     AND c.checked_at > now() - interval '24 hours'
     AND c.expires_on > (now() AT TIME ZONE 'Asia/Riyadh')::date);
END $$;
-- Is this ad licence on another advertisement still standing (not deleted, not refused, not retired for its licence).
-- A definer: another owner's pending advertisement is not the caller's to read, and only the yes/no leaves.
-- Signed in only: the create's question, asked for the caller's own advertisement.
CREATE FUNCTION ad_licence_in_use(p_number text, p_except uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  RETURN EXISTS (SELECT 1 FROM properties p
                  WHERE p.ad_license_number = p_number AND p.deleted_at IS NULL AND p.offer_group <> 'wanted'
                    AND p.id IS DISTINCT FROM p_except
                    AND p.status <> 'rejected' AND p.licence_retired_at IS NULL);
END $$;
REVOKE ALL ON FUNCTION rega_ad_check_fits(uuid, uuid, text, text, smallint), ad_licence_in_use(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rega_ad_check_fits(uuid, uuid, text, text, smallint), ad_licence_in_use(text, uuid)
  TO mokawlon_app;

-- The check an advertisement names fits it, whenever the check or what it was made for changes; REGA's date is the
-- advertisement's. A changed number, type or city with the old check is refused (A3): the API sends a new check or
-- none. What holds is a PERSON's write, through the app role: the database's own sessions (the loader, a migration, the
-- worker, a test's fixture — `app_is_system()`) are not held, and the loader moves the old board over with no checks.
CREATE FUNCTION trg_properties_ad_licence_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE ends date;
BEGIN
  IF app_is_system() OR NEW.ad_licence_check_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.ad_licence_check_id IS NOT DISTINCT FROM OLD.ad_licence_check_id
     AND NEW.ad_license_number IS NOT DISTINCT FROM OLD.ad_license_number
     AND NEW.property_type IS NOT DISTINCT FROM OLD.property_type
     AND NEW.city_id IS NOT DISTINCT FROM OLD.city_id THEN
    RETURN NEW;
  END IF;
  ends := rega_ad_check_fits(NEW.ad_licence_check_id, NEW.owner_id, NEW.ad_license_number,
                             NEW.property_type, NEW.city_id);
  IF ends IS NULL THEN
    RAISE EXCEPTION 'the advertisement licence was not checked for this advertisement, or the check is over a day old'
      USING ERRCODE = '23514', CONSTRAINT = 'properties_ad_licence_unchecked';
  END IF;
  NEW.ad_license_expiry := ends;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_properties_ad_licence_check
  BEFORE INSERT OR UPDATE OF ad_licence_check_id, ad_license_number, property_type, city_id ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_properties_ad_licence_check();
GRANT EXECUTE ON FUNCTION trg_properties_ad_licence_check() TO mokawlon_app, mokawlon_worker;

-- 0350's trigger, with three arms added (0484): a switch-on is refused while the advertisement is hidden for FAL, or
-- while its broker's FAL has lapsed; and the two new marks are not content (the sweep writing them is not an edit).
CREATE OR REPLACE FUNCTION trg_properties_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'an advertisement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before advertising'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
    END IF;
    -- 0484: a broker whose FAL has lapsed advertises again only after renewing it.
    IF NEW.is_active AND NEW.offer_group <> 'wanted' AND NEW.advertiser_role = 'broker'
       AND account_fal_lapsed(NEW.owner_id) THEN
      RAISE EXCEPTION 'the broker''s FAL licence has ended; renew it before advertising'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_fal_hidden';
    END IF;
    IF NEW.fal_hidden_at IS NOT NULL THEN
      RAISE EXCEPTION 'an advertisement is not born hidden' USING ERRCODE = '23514', CONSTRAINT = 'properties_fal_hidden';
    END IF;
  ELSE
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before reactivating'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
    END IF;
    -- 0484: hidden for FAL, it comes back only through the renewal (which clears the mark in the same UPDATE); and a
    -- broker's advertisement paused by its owner stays off while their FAL has lapsed.
    IF NEW.is_active AND NOT OLD.is_active
       AND (NEW.fal_hidden_at IS NOT NULL
            OR (NEW.offer_group <> 'wanted' AND NEW.advertiser_role = 'broker' AND account_fal_lapsed(NEW.owner_id))) THEN
      RAISE EXCEPTION 'the advertisement is hidden until the broker''s FAL licence is renewed'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_fal_hidden';
    END IF;
    IF NEW.is_active AND NOT OLD.is_active THEN
      NEW.licence_retired_at := NULL;
      NEW.licence_retired_expiry := NULL;
    END IF;
    -- Any edit to the CONTENT goes back for review (0204, 0350). 0484 adds the FAL mark and the reminder's date to
    -- what is not content: the worker writes them, and a sweep is not an edit.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'fal_hidden_at' - 'licence_reminded_expiry'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'fal_hidden_at' - 'licence_reminded_expiry'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors') THEN
      NEW.status := 'pending';
      NEW.review_note := '';
      NEW.reviewed_at := NULL;
      NEW.reviewed_by := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
GRANT EXECUTE ON FUNCTION trg_properties_publish() TO mokawlon_app, mokawlon_worker;

-- ---------------------------------------------------------------------------------------------------------------------
-- THE ONE DOOR INTO rega_checks
-- ---------------------------------------------------------------------------------------------------------------------
-- Records REGA's answer for the caller and tells them (every check notifies, the owner's rule), except `unavailable`:
-- REGA said nothing, and the form already says so. A FAL that is valid becomes the account's, ends any lapse, and
-- brings back the advertisements its lapse hid: each whose ad licence is still complete and current goes back on (to
-- the board if approved, to the queue if pending), one notice «عادت إعلاناتك»; one whose ad licence has ended in the
-- meantime moves to the licence's own retirement, for its owner to renew as any lapsed licence.
CREATE FUNCTION rega_check_record(p_kind text, p_number text, p_type text, p_city smallint,
                                  p_outcome text, p_expires date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); id_ uuid; title_ text; body_ text; back_ int; today date;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('ad', 'fal') THEN
    RAISE EXCEPTION 'a check is of an ad licence or a FAL licence' USING ERRCODE = '22023';
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'unavailable') THEN
    RAISE EXCEPTION 'a check ends in one of REGA''s answers' USING ERRCODE = '22023';
  END IF;
  -- A NULL type or city is meaningful for a FAL, which names no place, and a NULL city for an ad licence is an
  -- advertisement that names none (the fit then compares it with none). A FAL that names one is refused, not emptied.
  IF p_kind = 'fal' AND (p_type IS NOT NULL OR p_city IS NOT NULL) THEN
    RAISE EXCEPTION 'a FAL licence names no place' USING ERRCODE = '23514', CONSTRAINT = 'rega_checks_fal_has_no_place';
  END IF;
  today := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  -- A "valid" whose end is not after today is not valid: REGA's own date decides, not the word.
  IF p_outcome = 'valid' AND (p_expires IS NULL OR p_expires <= today) THEN
    RAISE EXCEPTION 'a valid licence ends after today' USING ERRCODE = '22023', CONSTRAINT = 'rega_checks_valid_has_an_end';
  END IF;
  INSERT INTO rega_checks (account_id, kind, number, property_type, city_id, outcome, expires_on)
  VALUES (me, p_kind, app_trim(p_number), CASE WHEN p_kind = 'ad' THEN p_type END,
          CASE WHEN p_kind = 'ad' THEN p_city END, p_outcome, CASE WHEN p_outcome = 'valid' THEN p_expires END)
  RETURNING id INTO id_;

  IF p_kind = 'fal' AND p_outcome = 'valid' THEN
    UPDATE accounts SET fal_number = app_trim(p_number), fal_verified_at = now(), fal_expires_on = p_expires,
                        fal_lapsed_at = NULL, fal_reminded_days = NULL
     WHERE id = me;
    -- The lapse's advertisements, back. The account's lapse is already cleared above, so the switch-on guard lets
    -- these through; the mark goes in the same UPDATE.
    WITH back AS (
      UPDATE properties p
         SET fal_hidden_at = NULL,
             is_active = property_licence_complete(p.ad_license_number, p.ad_license_expiry, p.advertiser_role,
                                                   p.fal_license_number)
                         AND p.ad_license_expiry > today,
             licence_retired_at = CASE WHEN property_licence_complete(p.ad_license_number, p.ad_license_expiry,
                                                                      p.advertiser_role, p.fal_license_number)
                                            AND p.ad_license_expiry > today
                                       THEN p.licence_retired_at ELSE now() END,
             licence_retired_expiry = CASE WHEN property_licence_complete(p.ad_license_number, p.ad_license_expiry,
                                                                          p.advertiser_role, p.fal_license_number)
                                                AND p.ad_license_expiry > today
                                           THEN p.licence_retired_expiry ELSE p.ad_license_expiry END
       WHERE p.owner_id = me AND p.fal_hidden_at IS NOT NULL AND p.deleted_at IS NULL
      RETURNING p.is_active
    )
    SELECT count(*) FILTER (WHERE is_active) INTO back_ FROM back;
    IF back_ > 0 THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      VALUES (me, 'system', 'عادت إعلاناتك',
              'بعد تجديد رخصة فال عادت إعلاناتك العقارية المخفية للظهور.', 'myProperties', true);
    END IF;
  END IF;

  IF p_outcome <> 'unavailable' THEN
    IF p_kind = 'ad' THEN
      IF p_outcome = 'valid' THEN
        title_ := 'تم التحقق من ترخيص الإعلان';
        body_ := 'ترخيص الإعلان صالح لدى الهيئة العامة للعقار حتى ' || to_char(p_expires, 'YYYY-MM-DD')
                 || '. أكمل إرسال إعلانك للمراجعة.';
      ELSE
        title_ := 'لم يتم التحقق من ترخيص الإعلان';
        body_ := CASE p_outcome
          WHEN 'not_found' THEN 'لم نجد ترخيص الإعلان بهذا الرقم لدى الهيئة العامة للعقار. تأكد من الرقم وحاول مرة أخرى.'
          WHEN 'expired' THEN 'ترخيص الإعلان منتهي لدى الهيئة العامة للعقار. جدّده ثم تحقق منه مرة أخرى.'
          WHEN 'city_mismatch' THEN 'مدينة ترخيص الإعلان لدى الهيئة العامة للعقار لا تطابق مدينة إعلانك.'
          ELSE 'نوع العقار في ترخيص الإعلان لا يطابق نوع العقار في إعلانك.' END;
      END IF;
    ELSE
      IF p_outcome = 'valid' THEN
        title_ := 'تم التحقق من رخصة فال';
        body_ := 'رخصة فال صالحة لدى الهيئة العامة للعقار حتى ' || to_char(p_expires, 'YYYY-MM-DD')
                 || '. تظهر علامة «مرخّص من فال» على حسابك وإعلاناتك.';
      ELSE
        title_ := 'لم يتم التحقق من رخصة فال';
        body_ := CASE p_outcome
          WHEN 'not_found' THEN 'لم نجد رخصة فال بهذا الرقم لدى الهيئة العامة للعقار. تأكد من الرقم وحاول مرة أخرى.'
          ELSE 'رخصة فال منتهية لدى الهيئة العامة للعقار. جدّدها ثم تحقق منها مرة أخرى.' END;
      END IF;
    END IF;
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (me, 'system', title_, body_, true);
  END IF;
  RETURN id_;
END $$;
REVOKE ALL ON FUNCTION rega_check_record(text, text, text, smallint, text, date) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION rega_check_record(text, text, text, smallint, text, date) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------------------------------------
-- THE WORKER'S
-- ---------------------------------------------------------------------------------------------------------------------
-- FAL: a reminder 30 days and 7 days before the end (once each, per end date); on the end date the lapse: the badge
-- goes (account_fal_current is false), every advertisement of the broker that is on — on the board or in the queue —
-- is switched off and marked, and one notice. A deleted account lapses too, but is not told (nobody reads it); a
-- suspended one is told, as the licence sweep tells it (0227: they read it when the suspension ends).
CREATE FUNCTION fal_expiry_sweep(p_limit integer DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- The reminders, first: an account whose end is within 30 days, or 7, and not yet told for that step.
  WITH due AS (
    SELECT a.id, a.fal_expires_on, CASE WHEN a.fal_expires_on <= today + 7 THEN 7 ELSE 30 END AS step
      FROM accounts a
     WHERE a.fal_verified_at IS NOT NULL AND a.fal_lapsed_at IS NULL
       AND a.fal_expires_on > today AND a.fal_expires_on <= today + 30
       AND coalesce(a.fal_reminded_days, 999) > CASE WHEN a.fal_expires_on <= today + 7 THEN 7 ELSE 30 END
     ORDER BY a.fal_expires_on, a.id
     LIMIT app_batch(p_limit, 200)
     -- An account row is locked FOR NO KEY UPDATE, never the stronger lock every foreign key check waits on (0412).
     FOR NO KEY UPDATE SKIP LOCKED
  ), marked AS (
    UPDATE accounts a SET fal_reminded_days = due.step FROM due WHERE a.id = due.id
    RETURNING a.id, a.deleted_at, due.fal_expires_on
  )
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT m.id, 'system', 'رخصة فال تنتهي قريبًا',
         'تنتهي رخصة فال في ' || to_char(m.fal_expires_on, 'YYYY-MM-DD')
         || '. جدّدها لدى الهيئة العامة للعقار ثم تحقق منها في التطبيق، حتى لا تُخفى إعلاناتك.', 'account', true
    FROM marked m WHERE m.deleted_at IS NULL;

  -- The lapse.
  WITH due AS (
    SELECT a.id FROM accounts a
     WHERE a.fal_verified_at IS NOT NULL AND a.fal_lapsed_at IS NULL AND a.fal_expires_on <= today
     ORDER BY a.fal_expires_on, a.id
     LIMIT app_batch(p_limit, 200)
     FOR NO KEY UPDATE SKIP LOCKED
  ), lapsed AS (
    UPDATE accounts a SET fal_lapsed_at = now() FROM due WHERE a.id = due.id
    RETURNING a.id, a.deleted_at
  ), hidden AS (
    UPDATE properties p SET is_active = false, fal_hidden_at = now()
      FROM lapsed l
     WHERE p.owner_id = l.id AND p.advertiser_role = 'broker' AND p.offer_group <> 'wanted'
       AND p.is_active AND p.deleted_at IS NULL AND p.fal_hidden_at IS NULL
    RETURNING p.owner_id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT l.id, 'system', 'انتهت رخصة فال',
           CASE WHEN EXISTS (SELECT 1 FROM hidden h WHERE h.owner_id = l.id)
                THEN 'انتهت رخصة فال، فأُخفيت إعلاناتك العقارية حتى تجديدها. جدّد الرخصة لدى الهيئة العامة للعقار '
                     || 'ثم تحقق منها في التطبيق لتعود إعلاناتك للظهور.'
                ELSE 'انتهت رخصة فال. جدّدها لدى الهيئة العامة للعقار ثم تحقق منها في التطبيق قبل نشر إعلان جديد كوسيط.'
           END,
           'myProperties', true
      FROM lapsed l WHERE l.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO n FROM lapsed;
  RETURN n;
END $$;

-- The ad licence: a reminder 7 days before its end (A8), once per end date, to the owner of an advertisement that is on
-- the board. The end itself is `property_licence_sweep`'s, as before.
CREATE FUNCTION property_licence_remind_sweep(p_limit integer DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    -- `properties_licence_sweep` (ad_license_expiry) WHERE approved AND is_active AND not wanted: a range on it.
    SELECT p.id FROM properties p
     WHERE p.status = 'approved' AND p.is_active AND p.offer_group <> 'wanted'
       AND p.ad_license_expiry > today AND p.ad_license_expiry <= today + 7
       AND p.licence_reminded_expiry IS DISTINCT FROM p.ad_license_expiry
     ORDER BY p.ad_license_expiry, p.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE SKIP LOCKED
  ), marked AS (
    UPDATE properties p SET licence_reminded_expiry = p.ad_license_expiry FROM due WHERE p.id = due.id
    RETURNING p.id, p.owner_id, p.title, p.ad_license_expiry
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT m.owner_id, 'system', 'ترخيص إعلانك العقاري ينتهي قريبًا',
           'ينتهي ترخيص إعلان «' || notice_cut(coalesce(nullif(m.title, ''), 'عقارك'), 60) || '» في '
           || to_char(m.ad_license_expiry, 'YYYY-MM-DD') || '. جدّده لدى الهيئة العامة للعقار ثم حدّث الإعلان، '
           || 'حتى لا يُخفى.', 'property', m.id, true
      FROM marked m JOIN accounts a ON a.id = m.owner_id AND a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO n FROM marked;
  RETURN n;
END $$;

-- 0454's statement, with the owner's new words (0484): the ad is hidden until the licence is renewed, and the remedy is
-- a check, not a typed date.
CREATE OR REPLACE FUNCTION public.property_licence_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE retired int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH gone AS (
    SELECT r.id, r.owner_id, r.title FROM retire_expired_properties(p_limit) r
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT g.owner_id, 'system', 'انتهى ترخيص إعلانك العقاري',
           'إعلان «' || notice_cut(coalesce(nullif(g.title, ''), 'عقارك'), 60) || '» مخفي حتى تجديد ترخيص الإعلان. '
           || 'جدّد الترخيص لدى الهيئة العامة للعقار، ثم عدّل الإعلان وتحقق من الترخيص ليعود للنشر.',
           'property', g.id, true
      FROM gone g JOIN accounts a ON a.id = g.owner_id
     WHERE a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO retired FROM gone;
  RETURN retired;
END $function$;

REVOKE ALL ON FUNCTION fal_expiry_sweep(integer), property_licence_remind_sweep(integer), property_licence_sweep(integer)
  FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION fal_expiry_sweep(integer), property_licence_remind_sweep(integer), property_licence_sweep(integer)
  TO mokawlon_worker;

-- property_review: 0454's statement, with 0484's two changes: an approval never switches on an advertisement hidden for
-- FAL (or a broker's whose FAL has lapsed), and its notice says so; and the licence remedy is a check, not a typed date.
CREATE OR REPLACE FUNCTION public.property_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 60)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ properties%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        after_ properties%ROWTYPE; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0249).
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT (0080, 0249): `now() + NULL` is NULL, and a NULL `expires_at`
  -- means «never expires». On this board it is also the licence window.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is the SAME predicate the queue uses (0249).
  SELECT * INTO row_ FROM properties WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: an advertisement retired for its licence is switched back on by the approval once the licence is complete
  -- and current — `trg_properties_publish`'s own question, so this never trips its refusal. The trigger then clears
  -- the retirement columns, as it does at any switch-on.
  -- 0361: and one whose RUN had ended (the OLD `expires_at` <= now(); the SET list reads the row as it was), as
  -- listing_review does: a pause left over from a run that has ended does not carry into the next one.
  UPDATE properties
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         -- 0362: an ended run's pause whose switch-on the licence blocks is marked as the licence sweep marks a
         -- retirement, so the approval after the licence is fixed switches it on by 0350's path.
         licence_retired_at = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                   THEN now() ELSE licence_retired_at END,
         licence_retired_expiry = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                       THEN ad_license_expiry ELSE licence_retired_expiry END,
         is_active = CASE WHEN p_status = 'approved' AND NOT is_active
                               AND (licence_retired_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= now()))
                               AND (offer_group = 'wanted'
                                    OR (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                  advertiser_role, fal_license_number)
                                        AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
                               -- 0484: never while hidden for FAL, or while a broker's FAL has lapsed: the renewal's.
                               AND fal_hidden_at IS NULL
                               AND NOT (offer_group <> 'wanted' AND advertiser_role = 'broker'
                                        AND account_fal_lapsed(owner_id))
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING * INTO after_;

  -- A moderator deciding on their own advertisement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns an advertisement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349). Otherwise the licence first: an advertisement
    -- whose licence is incomplete or lapsed cannot be switched on, so it is also off, and the switch is not its remedy.
    SELECT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك العقاري';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن في قسم العقارات';
    ELSE
      title_ := 'تم اعتماد إعلانك العقاري';
      IF after_.offer_group <> 'wanted'
         AND (NOT property_licence_complete(after_.ad_license_number, after_.ad_license_expiry,
                                            after_.advertiser_role, after_.fal_license_number)
              OR after_.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. '
                 || 'عدّل الإعلان وتحقق من الترخيص ليعود للنشر';
      -- 0484: hidden for FAL (or a broker's lapsed FAL): the renewal is the remedy, not the switch.
      ELSIF after_.fal_hidden_at IS NOT NULL
         OR (after_.offer_group <> 'wanted' AND after_.advertiser_role = 'broker'
             AND account_fal_lapsed(after_.owner_id)) THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو مخفي حتى تجديد رخصة فال. '
                 || 'جدّد الرخصة وتحقق منها في التطبيق ليعود للظهور';
      ELSIF after_.is_active IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := notice_cut(row_.title, 30);
    body_ := 'إعلانك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := notice_cut(row_.title, 40);
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'property', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;
