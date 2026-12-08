-- Up Migration
-- منصة مقاولون — 0559 (legal issue 7): a licence counts only when it is the poster's own: REGA's holder, by ID number, is the person asking.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE (the owner, 8 Dec 2026, first-hand: «names can be difrent … can we compare the ids ? the nafath id and the rega id ?»,
-- then «plan it end to end perfectly and tell me when done , be preseise and cover all the cases»; REGA's advertising rules,
-- Arts. 4 and 8(3): the advertisement belongs to the licence's holder). A licence REGA calls valid is the caller's only when
-- REGA's HOLDER, by ID number, is the caller's own Nafath identity. IDs only, never a name. Both kinds: the ad licence (an owner
-- or a broker posting) and FAL (a broker's). Licence numbers are printed on every advertisement, so without this a copied
-- number from another platform's advertisement passed «تحقق الآن» here.
--
-- WHO COMPARES. The API (backend/api/src/rega-routes.ts): it keys REGA's holder ID the way Nafath's is keyed
-- (`identityHmac`, NAFATH_HMAC_KEY) and asks `rega_holder_is_me` below, which compares it with the caller's own
-- `account_identity.national_id_hmac`: true theirs, false someone else's, NULL no Nafath identity (the API answers 403
-- `nafath_required` and records nothing). Someone else's is recorded as `not_holder` through the one door, and told to the
-- person in its own words. The door trusts the API's word about REGA (0484), so it trusts this word too.
--
-- WHAT DOES NOT CHANGE. A `not_holder` check is not valid, so it never fits an advertisement (`rega_ad_check_fits` asks for
-- `valid`) and never becomes the account's FAL (only a valid FAL does). Every check made before this migration is the mock's
-- (no real REGA client exists), and the mock's answers are the same except its new tester code 06, which never said valid
-- before: nothing to re-check. Nobody but the caller is told: nothing changes for anybody else.
--
-- `rega_check_record` is its current definition (0484), read from a database migrated to 0558 (`pg_get_functiondef`), with the
-- new outcome in its list and one sentence per kind added; nothing else. GRANTS restated (a replace drops them: the event
-- trigger mokawlon_no_public_functions): both functions to mokawlon_app only. COST: no index; one primary-key read of
-- `account_identity` per valid check.

-- The outcome's list, by name now (0484's CHECK was the column's, named by Postgres).
ALTER TABLE rega_checks DROP CONSTRAINT rega_checks_outcome_check;
ALTER TABLE rega_checks ADD CONSTRAINT rega_checks_outcome_known CHECK (outcome IS NOT NULL AND outcome IN
  ('valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'not_holder', 'unavailable'));

-- Is REGA's holder the caller: the holder's ID keyed as Nafath's is, against the caller's own Nafath identity. True theirs,
-- false someone else's, NULL when the caller has no Nafath identity to compare with. Signed in only; a key is 32 bytes.
-- Only a yes or no leaves: the caller's own hash is never returned. The API's question, asked for the caller only.
CREATE FUNCTION rega_holder_is_me(p_holder bytea)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  IF p_holder IS NULL OR length(p_holder) <> 32 THEN
    RAISE EXCEPTION 'a holder is a 32-byte key' USING ERRCODE = '22023';
  END IF;
  -- Query: account_identity's primary key (account_id).
  RETURN (SELECT i.national_id_hmac = p_holder FROM account_identity i WHERE i.account_id = me);
END $$;
REVOKE ALL ON FUNCTION rega_holder_is_me(bytea) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION rega_holder_is_me(bytea) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.rega_check_record(p_kind text, p_number text, p_type text, p_city smallint, p_outcome text, p_expires date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); id_ uuid; title_ text; body_ text; back_ int; today date;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'signed in only' USING ERRCODE = '42501'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('ad', 'fal') THEN
    RAISE EXCEPTION 'a check is of an ad licence or a FAL licence' USING ERRCODE = '22023';
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'not_holder', 'unavailable') THEN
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
          WHEN 'not_holder' THEN 'ترخيص الإعلان بهذا الرقم صادر لمعلن آخر لدى الهيئة العامة للعقار، ولا يُنشر الإعلان إلا من حساب صاحب الترخيص.'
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
          WHEN 'not_holder' THEN 'رخصة فال بهذا الرقم صادرة لشخص آخر لدى الهيئة العامة للعقار، ولا تُضاف إلى حسابك إلا رخصة فال الصادرة باسمك.'
          ELSE 'رخصة فال منتهية لدى الهيئة العامة للعقار. جدّدها ثم تحقق منها مرة أخرى.' END;
      END IF;
    END IF;
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (me, 'system', title_, body_, true);
  END IF;
  RETURN id_;
END $function$;

REVOKE ALL ON FUNCTION rega_check_record(text, text, text, smallint, text, date) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION rega_check_record(text, text, text, smallint, text, date) TO mokawlon_app;
