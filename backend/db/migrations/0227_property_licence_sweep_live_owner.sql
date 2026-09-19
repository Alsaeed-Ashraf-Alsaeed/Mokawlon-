-- منصة مقاولون — the licence notice goes to a live owner only.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 18a: a DELETED owner's lapsed property was still told — a notice, and
-- a push queued for tokens nobody can sign in to use. The notice now goes only to an owner
-- whose account is not deleted. A SUSPENDED owner is still told: they read it when the
-- suspension ends, and it explains why the advert is gone.
--
-- And 0226's other filter, `ad_license_expiry IS NOT NULL`, excluded nothing and is gone:
-- `properties_check1` (validated) requires a licence date on every non-wanted property, and
-- the sweep never takes a wanted one. Its comment read as if it excluded migrated rows with
-- no licence date; the table refuses such rows, and the ETL quarantines them.

-- Up Migration

CREATE OR REPLACE FUNCTION property_licence_sweep(p_limit int DEFAULT 200)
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
      FROM gone g JOIN accounts a ON a.id = g.owner_id
     WHERE a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO retired FROM gone;
  RETURN retired;
END $$;
REVOKE ALL ON FUNCTION property_licence_sweep(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_licence_sweep(int) TO mokawlon_worker;
