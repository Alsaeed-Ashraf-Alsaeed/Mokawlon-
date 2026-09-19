-- منصة مقاولون — the worker's hourly property sweep, and the notice the owner gets.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `retire_expired_properties` (0080) takes an approved property off the board once its ad
-- licence has lapsed, and tells nobody — on purpose: the ETL runs it at cutover, and a
-- cutover must not send thousands of notices about adverts that lapsed on Firestore
-- (`etl/src/sweep.mjs`). The Firebase function this replaces, `retireExpiredListings`
-- (functions/index.js), did tell the owner, every hour, in their inbox. So the WORKER's
-- sweep is this one: it retires the same rows and, in the same statement, writes each
-- owner the notice Firebase wrote, word for word.
--
-- Only for a property that HAD a licence date. `retire_expired_properties` also retires a
-- non-wanted property with no licence expiry at all — rows the ETL migrated that way — and
-- the notice says the licence's date has passed, which would be untrue of those. Firebase's
-- query skipped them too (an empty expiry sorted below every date and never matched).
--
-- `by_system`, as Firebase set `bySystem`: the push fan-out exempts the product's own
-- notices from the per-actor ceiling. Answers how many properties it retired, so the
-- worker calls it until it answers 0.

-- Up Migration

CREATE FUNCTION property_licence_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
           'تم إيقاف عرض إعلان «' || left(coalesce(nullif(g.title, ''), 'عقارك'), 60) || '» '
           || 'لانتهاء تاريخ صلاحية ترخيص الإعلان. جدّد الترخيص من الهيئة العامة '
           || 'للعقار ثم حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر.',
           'property', g.id, true
      FROM gone g JOIN properties p ON p.id = g.id
     -- `ad_license_expiry`, NOT `licence_retired_expiry`: every part of one statement sees the
     -- table as it was when the statement began, so the column the sweep writes above is
     -- still NULL here — the first version filtered on it and told nobody (caught by its test).
     WHERE g.owner_id IS NOT NULL AND p.ad_license_expiry IS NOT NULL
    RETURNING 1
  )
  SELECT count(*) INTO retired FROM gone;
  RETURN retired;
END $$;
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION property_licence_sweep(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_licence_sweep(int) TO mokawlon_worker;
