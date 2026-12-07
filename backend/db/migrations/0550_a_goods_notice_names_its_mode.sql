-- Up Migration
-- منصة مقاولون — 0550 (goods B11): a good's notices name what it is and the state it is in, per mode (goods plan §4.3, §7.7).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- Five notices about a good said the words of a sale whatever it was offered as:
--   * «محجوز» on or off (0468): «السلعة "X" محجوز الآن.», «… متاح من جديد.»: السلعة is feminine. A wanted post is no «سلعة», and its
--     reserved word is «قيد الاتفاق» (the app's card and page say so); a hire free again is «متاحة للتأجير».
--   * a moderator's decision (0420, 0454): «تم نشر عرضك في السوق», «تم اعتماد عرضك», «لم يتم نشر عرضك», «عرضك "X" …» to the person who
--     ASKED for something on «مطلوب»: it is their «طلب».
--   * a saved post back or gone (0471): «السلعة "X" التي حفظتها …» for a wanted post.
--   * a post saved by someone (0378): «أُضيف عرضك إلى المفضلة» to the person who asked.
--   * a chat opened and not written in (0477): «… فتح محادثة معك بخصوص السلعة "X"» when X is a wanted post.
--
-- ## What changes
--
-- The words only, read from `listings.offer_group` (sale, rent, wanted; held to `offer_type` by its foreign key, so the old rent keys
-- read as rent). Every receiver, type, target, actor, dedupe and the property branch are as they were, byte for byte. Each body is
-- the live one at 0548 with the mode read and the words changed. A replaced function keeps no grant here, so the two callable ones
-- restate theirs at the end (the test reads all five).
--   reserved on  sale/rent «أصبح الإعلان محجوزًا» «السلعة "X" محجوزة الآن.»   wanted «أصبح الطلب قيد الاتفاق» «الطلب "X" قيد الاتفاق الآن.»
--   reserved off sale «… متاحة من جديد.»  rent «… متاحة للتأجير من جديد.»  wanted «لم يعد الطلب قيد الاتفاق» «الطلب "X" مفتوح من جديد.»
--   decision     wanted «طلبك» where a sale and a rent say «عرضك».
--   saved        wanted «الطلب "X" الذي حفظته معروض من جديد / لم يعد معروضًا.»
--   saved by     wanted «أُضيف طلبك إلى المفضلة».
--   chat opened  wanted «… بخصوص الطلب "X"» (one read of the listing by its key, only when a notice is written about one).
--
-- The deal's verb and parties («هل أخذت هذه السلعة؟», «التعامل مع البائع») are NOT changed here: the app's chat strip says «أخذ» on
-- every deal, so they change with it, in goods B10. Old notices keep their words.

CREATE OR REPLACE FUNCTION public.trg_advert_reserved_tells()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  kind_ text := CASE TG_TABLE_NAME WHEN 'properties' THEN 'property' ELSE 'listing' END;
  -- 0550: a GOOD's words follow what it is offered as (goods plan §4.3); a property's are as they were.
  want_ boolean := TG_TABLE_NAME = 'listings' AND NEW.offer_group = 'wanted';
  rent_ boolean := TG_TABLE_NAME = 'listings' AND NEW.offer_group = 'rent';
  noun_ text := CASE WHEN TG_TABLE_NAME = 'properties' THEN 'العقار' WHEN want_ THEN 'الطلب' ELSE 'السلعة' END;
  on_ boolean := NEW.deal_status::text = 'reserved';
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT who,
         CASE kind_ WHEN 'property' THEN 'propertyUpdate' ELSE 'listingUpdate' END::notification_type,
         CASE WHEN want_ AND on_ THEN 'أصبح الطلب قيد الاتفاق' WHEN want_ THEN 'لم يعد الطلب قيد الاتفاق'
              WHEN on_ THEN 'أصبح الإعلان محجوزًا' ELSE 'لم يعد الإعلان محجوزًا' END,
         noun_ || ' "' || notice_cut(NEW.title, 40) || '" '
           || CASE WHEN kind_ = 'property' AND on_ THEN 'محجوز الآن.'
                   WHEN kind_ = 'property' THEN 'متاح من جديد.'
                   WHEN want_ AND on_ THEN 'قيد الاتفاق الآن.'
                   WHEN want_ THEN 'مفتوح من جديد.'
                   WHEN on_ THEN 'محجوزة الآن.'
                   WHEN rent_ THEN 'متاحة للتأجير من جديد.'
                   ELSE 'متاحة من جديد.' END,
         kind_::notification_target, NEW.id, NEW.owner_id, false
    FROM (SELECT c.other_id AS who FROM advert_contacts c WHERE c.kind = kind_ AND c.advert_id = NEW.id
          UNION
          SELECT s.account_id FROM saved_properties s WHERE kind_ = 'property' AND s.property_id = NEW.id
          UNION
          SELECT s.account_id FROM saved_listings s WHERE kind_ = 'listing' AND s.listing_id = NEW.id) t
   WHERE who IS DISTINCT FROM NEW.owner_id;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 90)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ listings%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        active_ boolean; live_ boolean; your_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0243): `IF p_status = 'approved'` is NULL when the status is NULL.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A caller passing NULL explicitly is different from one omitting the argument, and the
  -- run window is what decides when the advert leaves the board.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'a run of at least one day' USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is 0244's, the SAME predicate the queue uses.
  SELECT * INTO row_ FROM listings WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  -- 0550: a wanted post is the person's «طلب», not an «عرض» (goods plan §4.3); the words are otherwise the same.
  your_ := CASE WHEN row_.offer_group = 'wanted' THEN 'طلبك' ELSE 'عرضك' END;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: the SET list reads the row as it was, so `expires_at` on the right is the run being replaced. Its end is
  -- what the sweep switched off; the approval's new run switches it back on.
  UPDATE listings
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         is_active = CASE WHEN p_status = 'approved' AND expires_at IS NOT NULL AND expires_at <= now()
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING is_active INTO active_;

  -- A moderator deciding on their own listing is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns a listing to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349): looked up in the view the board reads.
    SELECT EXISTS (SELECT 1 FROM listings_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر ' || your_ || ' في السوق';
      body_ := your_ || ' "' || excerpt || '" ظاهر الآن في سوق المواد والمعدات';
    ELSE
      title_ := 'تم اعتماد ' || your_;
      IF active_ IS NOT TRUE THEN
        body_ := your_ || ' "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في سوق المواد والمعدات';
      ELSE
        body_ := your_ || ' "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر ' || your_;
    excerpt := notice_cut(row_.title, 30);
    body_ := your_ || ' "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر ' || your_;
    excerpt := notice_cut(row_.title, 40);
    body_ := your_ || ' "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'listing', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;

CREATE OR REPLACE FUNCTION public.trg_saved_advert_tells_savers()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  prop_ boolean := TG_TABLE_NAME = 'properties';
  was_ boolean; now_ boolean; title_ text; body_ text;
  -- 0550: a wanted good is «الطلب … الذي حفظته» (goods plan §4.3).
  want_ boolean := TG_TABLE_NAME = 'listings' AND NEW.offer_group = 'wanted';
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  was_ := OLD.status = 'approved' AND OLD.is_active AND OLD.deal_status::text IN ('available', 'reserved')
          AND OLD.deleted_at IS NULL AND OLD.owner_visible AND (OLD.expires_at IS NULL OR OLD.expires_at > now());
  now_ := NEW.status = 'approved' AND NEW.is_active AND NEW.deal_status::text IN ('available', 'reserved')
          AND NEW.deleted_at IS NULL AND NEW.owner_visible AND (NEW.expires_at IS NULL OR NEW.expires_at > now());
  IF prop_ THEN
    was_ := was_ AND (OLD.offer_group = 'wanted' OR (OLD.ad_license_expiry IS NOT NULL
                       AND OLD.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date));
    now_ := now_ AND (NEW.offer_group = 'wanted' OR (NEW.ad_license_expiry IS NOT NULL
                       AND NEW.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date));
  END IF;
  IF was_ IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  title_ := CASE WHEN now_ THEN 'عاد إعلان محفوظ متاحًا' ELSE 'إعلان محفوظ لم يعد متاحًا' END;
  body_ := CASE WHEN prop_ THEN 'العقار "' WHEN want_ THEN 'الطلب "' ELSE 'السلعة "' END || notice_cut(NEW.title, 40) || '" '
           || CASE WHEN (prop_ OR want_) AND now_ THEN 'الذي حفظته معروض من جديد.'
                   WHEN prop_ OR want_ THEN 'الذي حفظته لم يعد معروضًا.'
                   WHEN now_ THEN 'التي حفظتها معروضة من جديد.'
                   ELSE 'التي حفظتها لم تعد معروضة.' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT s.who, CASE WHEN prop_ THEN 'propertyUpdate' ELSE 'listingUpdate' END::notification_type,
         title_, body_, CASE WHEN prop_ THEN 'property' ELSE 'listing' END::notification_target, NEW.id, true
    FROM (SELECT account_id AS who FROM saved_properties WHERE prop_ AND property_id = NEW.id
          UNION
          SELECT account_id FROM saved_listings WHERE NOT prop_ AND listing_id = NEW.id) s
   WHERE s.who IS DISTINCT FROM NEW.owner_id
     AND s.who IS DISTINCT FROM app_account_id()
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.who AND n.target_id = NEW.id AND n.title = title_
                        AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.trg_saved_advert_tells_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_kind saved_kind; v_target uuid; v_owner uuid; v_title text; v_type notification_type;
        v_points notification_target; fresh int; v_group text;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'saved_listings' THEN
    v_kind := 'listing'; v_target := NEW.listing_id; v_type := 'goodInterest'; v_points := 'listing';
    SELECT l.owner_id, l.title, l.offer_group INTO v_owner, v_title, v_group FROM listings l WHERE l.id = v_target;
  ELSE
    v_kind := 'property'; v_target := NEW.property_id; v_type := 'propertyUpdate'; v_points := 'property';
    SELECT p.owner_id, p.title INTO v_owner, v_title FROM properties p WHERE p.id = v_target;
  END IF;
  IF v_owner IS NULL OR v_owner = NEW.account_id THEN RETURN NULL; END IF;
  INSERT INTO save_notices (account_id, kind, target_id) VALUES (NEW.account_id, v_kind, v_target)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS fresh = ROW_COUNT;
  IF fresh = 0 THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  -- 0550: a wanted good is the owner's «طلب» (goods plan §4.3); a property, as it was.
  SELECT a.id, v_type, CASE WHEN v_group = 'wanted' THEN 'أُضيف طلبك إلى المفضلة' ELSE 'أُضيف عرضك إلى المفضلة' END,
         'حفظ أحد المستخدمين "' || coalesce(notice_cut(v_title, 40), '') || '" في المفضلة.',
         v_points, v_target, NEW.account_id, false
    FROM accounts a WHERE a.id = v_owner AND a.deleted_at IS NULL;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.conversation_opened_sweep(p_limit integer DEFAULT 200, p_at timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  n_ int := app_batch(p_limit, 200);
  t record;
  other_ uuid;
  name_ text;
  done_ int := 0;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  -- One at a time, so the pair's once-a-day probe below reads every notice an earlier batch wrote.
  PERFORM pg_advisory_xact_lock(hashtextextended('conversation_opened_sweep', 0));
  -- NO KEY UPDATE, as the message's own trigger takes (messages_fanout): a message being written in a thread right now holds it,
  -- and the sweep passes it by; it is written in, so it is never due again. Never FOR UPDATE, which every message insert's key
  -- check (messages.conversation_id) would wait on.
  FOR t IN
    SELECT c.id, c.party_low, c.party_high, c.opened_by, c.created_at, c.closed_at, c.advert_kind, c.advert_id, c.project_summary
      FROM conversations c
     WHERE c.opened_by IS NOT NULL AND c.opened_told_at IS NULL AND c.last_message_at IS NULL
       AND c.created_at <= p_at - interval '10 minutes'
     ORDER BY c.created_at, c.id
     LIMIT n_
       FOR NO KEY UPDATE SKIP LOCKED
  LOOP
    UPDATE conversations SET opened_told_at = p_at WHERE id = t.id;
    done_ := done_ + 1;
    other_ := CASE WHEN t.opened_by = t.party_low THEN t.party_high ELSE t.party_low END;
    CONTINUE WHEN t.created_at <= p_at - interval '1 day' OR t.closed_at IS NOT NULL OR blocked_between(t.party_low, t.party_high);
    CONTINUE WHEN EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = t.id);
    name_ := NULL;
    SELECT coalesce(notice_cut(nullif(app_trim(a.name), ''), 40), 'أحد المستخدمين') INTO name_
      FROM accounts a
     WHERE a.id = t.opened_by AND a.deleted_at IS NULL AND NOT account_is_suspended(a.suspended_at, a.suspended_until);
    CONTINUE WHEN name_ IS NULL;
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = other_ AND a.deleted_at IS NULL);
    CONTINUE WHEN EXISTS (SELECT 1 FROM notifications n
                           WHERE n.account_id = other_ AND n.actor_id = t.opened_by AND n.type = 'contactRequest'
                             AND NOT n.by_system AND n.created_at > p_at - interval '24 hours');
    CONTINUE WHEN NOT rate_limit_take('contact_notice', t.opened_by::text, 10, interval '1 hour', 30);
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (other_, 'contactRequest', 'تواصل جديد',
            name_ || ' فتح محادثة معك'
              || CASE WHEN t.advert_kind IS NULL OR nullif(app_trim(t.project_summary), '') IS NULL THEN ''
                      ELSE ' بخصوص ' || CASE t.advert_kind WHEN 'property' THEN 'العقار' WHEN 'listing' THEN
                                                             -- 0550: a wanted good is «الطلب» (goods plan §4.3); one read by key.
                                                             CASE WHEN EXISTS (SELECT 1 FROM listings l WHERE l.id = t.advert_id AND l.offer_group = 'wanted')
                                                                  THEN 'الطلب' ELSE 'السلعة' END
                                                           WHEN 'sponsoredAd' THEN 'الإعلان' ELSE 'المشروع' END
                           || ' "' || notice_cut(app_trim(t.project_summary), 40) || '"' END,
            'chat', t.id, t.opened_by, false);
  END LOOP;
  RETURN done_;
END $function$;

-- A replaced function keeps no grant here (each migration says who may call what): the two callable ones, as 0454 and 0477 left them.
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;
REVOKE ALL ON FUNCTION conversation_opened_sweep(int, timestamptz) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION conversation_opened_sweep(int, timestamptz) TO mokawlon_worker;
