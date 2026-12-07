-- Up Migration
-- منصة مقاولون — 0549 (legal issue 6): the four notices that told an owner to EDIT a published property advertisement now say to delete it and add a new one.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE (the owner, 7 Dec 2026, first-hand: «tell the user that the add can't be edited after publsihg as an alert dialog and
-- editing is not allowed due to regulations», and «but they can delete and make a new one»; REGA's advertising rules, Art. 8(9):
-- nobody, the advertiser or the platform, changes the content of a published advertisement). The door is core's `editProperty`,
-- which refuses an `approved` advertisement (409 `property_published`); the app says it in a dialog before the form opens. A
-- published advertisement whose run is over, or whose licence lapsed, came back only through an edit sent for review, and four
-- notices told its owner so. They now say what the owner can do:
--   * `ended_runs_tell_owners`, a property's run over: «عدّله وأعد إرساله» -> «الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف
--     إعلانًا جديدًا ليُعرض من جديد.» A good and a sponsored ad keep their words: neither is a property advertisement, and both
--     are still edited (or republished) as before.
--   * `property_licence_sweep`, a property's ad licence lapsed: «مخفي حتى تجديد ترخيص الإعلان … ثم عدّل الإعلان» -> «مخفي لانتهاء
--     ترخيص الإعلان … فأصدر ترخيصًا جديدًا … ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.» A renewed licence alone brings nothing back.
--   * `property_licence_remind_sweep`, a property's ad licence ends within seven days: «جدّده لدى الهيئة العامة للعقار ثم حدّث
--     الإعلان، حتى لا يُخفى» -> «بعد هذا التاريخ يُخفى الإعلان، والإعلان العقاري لا يُعدَّل بعد نشره، فلعرضه من جديد أصدر ترخيصًا
--     جديدًا من منصة الهيئة العامة للعقار وأضف إعلانًا جديدًا به.» A renewal can no longer be written onto the live advertisement.
--   * `property_review`, approved with its licence incomplete or lapsed: «عدّل الإعلان وتحقق من الترخيص» -> «… فاحذفه وأضف إعلانًا
--     جديدًا بترخيص سارٍ».
-- Each function is its current definition, read from a database migrated to the migration before this one (`pg_get_functiondef`), with that one sentence
-- changed and nothing else. GRANTS as 0454 and 0484 restated them (a replace drops them: the event trigger
-- mokawlon_no_public_functions): the three sweeps to mokawlon_worker, the decision to mokawlon_app. COST: none; no table, no index.

CREATE OR REPLACE FUNCTION public.ended_runs_tell_owners(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE told_ int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  WITH due AS (
    (SELECT 'property'::notification_target AS kind, p.id, p.owner_id, p.title, p.expires_at
       FROM properties p JOIN accounts a ON a.id = p.owner_id
      WHERE p.status = 'approved' AND p.deleted_at IS NULL AND p.owner_visible AND p.deal_status IS DISTINCT FROM 'closed'
        AND a.deleted_at IS NULL
        AND p.expires_at <= now() AND p.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'property' AND r.advert_id = p.id AND r.run_ended_at = p.expires_at)
      ORDER BY p.expires_at, p.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'listing'::notification_target, l.id, l.owner_id, l.title, l.expires_at
       FROM listings l JOIN accounts a ON a.id = l.owner_id
      WHERE l.status = 'approved' AND l.deleted_at IS NULL AND l.owner_visible AND l.deal_status IS DISTINCT FROM 'sold'
        AND a.deleted_at IS NULL
        AND l.expires_at <= now() AND l.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'listing' AND r.advert_id = l.id AND r.run_ended_at = l.expires_at)
      ORDER BY l.expires_at, l.id LIMIT app_batch(p_limit, 200))
    UNION ALL
    (SELECT 'sponsoredAd'::notification_target, s.id, s.publisher_id, s.title, s.expires_at
       FROM sponsored_ads s JOIN accounts a ON a.id = s.publisher_id
      WHERE s.status = 'approved' AND s.deleted_at IS NULL AND s.owner_visible
        AND a.deleted_at IS NULL
        AND s.expires_at <= now() AND s.expires_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM run_end_notices r
                         WHERE r.kind = 'sponsoredAd' AND r.advert_id = s.id AND r.run_ended_at = s.expires_at)
      ORDER BY s.expires_at, s.id LIMIT app_batch(p_limit, 200))
  ), marked AS (
    INSERT INTO run_end_notices (kind, advert_id, run_ended_at)
    SELECT d.kind, d.id, d.expires_at FROM due d
    ON CONFLICT DO NOTHING
    RETURNING kind, advert_id, run_ended_at
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT d.owner_id,
           CASE d.kind WHEN 'property' THEN 'propertyUpdate' WHEN 'listing' THEN 'listingUpdate'
                       ELSE 'sponsoredAdUpdate' END::notification_type,
           CASE d.kind WHEN 'property' THEN 'انتهت مدة عرض عقارك'
                       WHEN 'listing' THEN 'انتهت مدة عرض إعلانك في السوق'
                       ELSE 'انتهت مدة عرض إعلانك المموّل' END,
           'انتهت مدة عرض «' || notice_cut(coalesce(nullif(app_trim(d.title), ''), 'إعلانك'), 40) || '» فتوقف ظهوره — '
             || CASE d.kind WHEN 'sponsoredAd' THEN 'أعد نشره ليُعرض من جديد.'
                            WHEN 'property' THEN 'الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا ليُعرض من جديد.'
                            ELSE 'عدّله وأعد إرساله ليُعرض من جديد.' END,
           d.kind, d.id, true
      FROM due d JOIN marked m ON m.kind = d.kind AND m.advert_id = d.id AND m.run_ended_at = d.expires_at
    RETURNING 1
  )
  SELECT count(*) INTO told_ FROM told;
  RETURN told_;
END $function$;
REVOKE ALL ON FUNCTION ended_runs_tell_owners(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ended_runs_tell_owners(integer) TO mokawlon_worker;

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
           'إعلان «' || notice_cut(coalesce(nullif(g.title, ''), 'عقارك'), 60) || '» مخفي لانتهاء ترخيص الإعلان. '
           || 'الإعلان العقاري لا يُعدَّل بعد نشره، فأصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار، '
           || 'ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.',
           'property', g.id, true
      FROM gone g JOIN accounts a ON a.id = g.owner_id
     WHERE a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO retired FROM gone;
  RETURN retired;
END $function$;
REVOKE ALL ON FUNCTION property_licence_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_licence_sweep(integer) TO mokawlon_worker;

CREATE OR REPLACE FUNCTION public.property_licence_remind_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
           || to_char(m.ad_license_expiry, 'YYYY-MM-DD') || '. بعد هذا التاريخ يُخفى الإعلان، '
           || 'والإعلان العقاري لا يُعدَّل بعد نشره، فلعرضه من جديد أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار '
           || 'وأضف إعلانًا جديدًا به.', 'property', m.id, true
      FROM marked m JOIN accounts a ON a.id = m.owner_id AND a.deleted_at IS NULL
    RETURNING 1
  )
  SELECT count(*) INTO n FROM marked;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION property_licence_remind_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_licence_remind_sweep(integer) TO mokawlon_worker;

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
                 || 'الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا بترخيص سارٍ';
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
