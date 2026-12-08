-- Up Migration
-- منصة مقاولون — 0563 (pathwalk F-sweep F10): the Nafath notice says what the verification opens: publishing and contact on the platform.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULT: the notice a verified account receives says «ويمكنك الآن نشر الإعلانات العقارية.», the words of the first gate
-- (0293), which asked Nafath before a property advert only. The gate now asks it before every publish and every contact, and
-- the sheet the person has just used says so: «… ويمكنك الآن النشر والتواصل على المنصة.» (nafath_verify_sheet.dart). The notice
-- now ends in the sheet's words.
--
-- WHAT MOVES: that one sentence. The title, the refusals, the moderators' notice, what the tap opens and every rule are 0452's.
-- Notices already sent keep their words. Grants restated as 0452 wrote them (the worker's door only).

-- nafath_bind: 0452's statement; the verified notice says what the badge opens
CREATE OR REPLACE FUNCTION public.nafath_bind(p_transaction uuid, p_hmac bytea, p_enc bytea, p_name text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t nafath_transactions%ROWTYPE; verdict text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the binding answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- 0452: the sealed identity is the binding's, as the settlement requires it (nafath_identity_required). Without it a call bound
  -- an identity with no sealed copy (the suite's null probe, its first run over this door); the worker never sends one.
  IF p_enc IS NULL THEN
    RAISE EXCEPTION 'a binding carries the sealed identity' USING ERRCODE = '22023', CONSTRAINT = 'nafath_identity_required';
  END IF;
  SELECT * INTO t FROM nafath_transactions WHERE id = p_transaction AND outcome = 'ok' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'nothing'; END IF;
  verdict := nafath_assert(t.account_id, p_hmac, p_enc, p_name);
  UPDATE nafath_transactions SET outcome = CASE verdict WHEN 'verified' THEN 'ok' ELSE verdict END WHERE id = t.id;
  IF verdict = 'verified' THEN
    -- 0452: a tap opens the account's own page (`account`), where its verification shows; the refusal below opens it too.
    -- 0563: what the badge opens, as the sheet says it (nafath_verify_sheet.dart): publishing AND contact, not property adverts alone.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    VALUES (t.account_id, 'system', 'تم توثيق هويتك عبر نفاذ', 'اكتمل توثيق هويتك عبر النفاذ الوطني الموحد، ويمكنك الآن النشر والتواصل على المنصة.', 'account', true);
  ELSE
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    VALUES (t.account_id, 'system', 'تعذّر توثيق الهوية',
            CASE verdict WHEN 'identity_taken' THEN 'الهوية التي تم التحقق منها مرتبطة بحساب آخر. تواصل مع الدعم إن كان هذا حسابك.'
                         ELSE 'الهوية التي تم التحقق منها لا تطابق الهوية المسجلة لهذا الحساب.' END, 'account', true);
    -- The moderators hear of either refusal, each in its own words: an identity already
    -- another account's, or an account asserting an identity other than the one it holds.
    -- 0452: it still opens nothing: no screen of the app shows a moderator an account, and the notice names none.
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT m.account_id, 'system', 'هوية نفاذ مكررة',
           CASE verdict WHEN 'identity_taken' THEN 'حاول حساب توثيق هوية مرتبطة بحساب آخر.'
                        ELSE 'حاول حساب توثيق هوية تختلف عن هويته المسجلة.' END, true
      FROM moderators m WHERE m.revoked_at IS NULL;
  END IF;
  RETURN verdict;
END $function$;
REVOKE ALL ON FUNCTION nafath_bind(uuid, bytea, bytea, text) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION nafath_bind(uuid, bytea, bytea, text) TO mokawlon_worker;
