-- Up Migration
-- منصة مقاولون — 0580 (legal issue 29-a): «أقر بأن عمري 18 سنة أو أكثر» at sign-up, recorded.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE: the age of majority is 18 Hijri years (Civil Transactions Law Art. 12(2)), and a minor's data and consent are a
-- guardian's to handle (the data law's Implementing Regulation Art. 13), so the platform is for adults and every sign-up
-- says so. The owner, 12 Dec 2026, first-hand: «29-a» =
-- build the line «أقر بأن عمري 18 سنة أو أكثر» at sign-up. (Asking existing accounts again when the texts change waits
-- for publishing: the owner, 9 Dec, «no need the app is not published yet».)
--
-- HOW: its own box on every sign-up screen, under «أوافق على الشروط والأحكام وسياسة الخصوصية»: a statement of fact, not a
-- consent to a text, so it is not a row of `account_consents` (which records a VERSION of a published text). The account
-- keeps WHEN it was stated: `accounts.adult_declared_at`, set once by `account_declare_adult()` inside the registration's
-- transaction (the API refuses a sign-up without it), and NULL for an account made before this line.
--
-- The copy of one's data (0577, 0578) carries it beside the consents; it is 0578's text with that one field added.

ALTER TABLE accounts ADD COLUMN adult_declared_at timestamptz;

-- The one way it is set: by the account itself, signed in, not deleted; the first date is kept.
CREATE FUNCTION account_declare_adult() RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); gone timestamptz; stamped timestamptz;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a statement belongs to a signed-in account' USING ERRCODE = '42501';
  END IF;
  SELECT a.deleted_at INTO gone FROM accounts a WHERE a.id = me FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF gone IS NOT NULL THEN
    RAISE EXCEPTION 'a deleted account states nothing' USING ERRCODE = '42501';
  END IF;
  UPDATE accounts SET adult_declared_at = coalesce(adult_declared_at, now()) WHERE id = me
  RETURNING adult_declared_at INTO stamped;
  RETURN stamped;
END $$;
REVOKE ALL ON FUNCTION account_declare_adult() FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION account_declare_adult() TO mokawlon_app;

-- The copy (0578's), with the statement beside the consents. The rest is 0578's text, word for word.
CREATE OR REPLACE FUNCTION account_data_copy() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id();
  last timestamptz;
  a accounts%ROWTYPE;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a copy is the signed-in person''s own' USING ERRCODE = '42501';
  END IF;
  -- The account row's lock orders two requests at once: the second reads the first's row and answers too_soon.
  SELECT * INTO a FROM accounts WHERE id = me AND deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'a copy is the signed-in person''s own' USING ERRCODE = '42501';
  END IF;
  SELECT max(r.requested_at) INTO last FROM data_requests r WHERE r.account_id = me AND r.kind = 'copy';
  IF last > now() - interval '10 minutes' THEN
    RETURN jsonb_build_object('outcome', 'too_soon',
      'retry_after_seconds', greatest(1, ceil(extract(epoch FROM last + interval '10 minutes' - now())))::int);
  END IF;
  INSERT INTO data_requests (account_id, kind, completed_at) VALUES (me, 'copy', now());

  RETURN jsonb_build_object('outcome', 'ok', 'copy', jsonb_build_object(
    'about', jsonb_build_object(
      'made_at', now(),
      'by', 'مؤسسة فوز المدنية (الرقم الوطني الموحد 7055348895)، منصة مقاولون',
      'note', 'هذه نسخة من بياناتك الشخصية لدى منصة مقاولون كما هي وقت إنشائها. تبدأ كل قائمة بالأحدث، وإن كانت قيمة حقل '
              || 'ينتهي اسمه بـ _more هي true فللقائمة بقية تطلبها عبر حسابي ← تواصل معنا. ورقم هويتك الوطنية محفوظ مشفّرًا فلا يظهر هنا.'),

    'account', jsonb_build_object(
      'id', a.id, 'phone', a.phone, 'previous_phone', a.previous_phone, 'phone_changed_at', a.phone_changed_at,
      -- 0578: every number the person left, and when.
      'earlier_phones', coalesce((SELECT jsonb_agg(jsonb_build_object('phone', h.phone, 'until', h.held_until)
                                                   ORDER BY h.held_until DESC, h.phone)
                                    FROM account_phones h WHERE h.account_id = me), '[]'::jsonb),
      'name', a.name, 'slug', a.slug, 'about_me', a.about_me, 'email', a.email, 'email_verified_at', a.email_verified_at,
      'image_url', nullif(a.image_url, ''), 'signed_up_as', a.signed_up_as,
      'city', (SELECT c.name_ar FROM cities c WHERE c.id = a.city_id),
      'region', (SELECT g.name_ar FROM regions g WHERE g.id = a.region_id),
      'location_typed', a.location_raw, 'location', app_point_json(a.location),
      'verification_status', a.verification_status, 'verified_at', a.verified_at, 'nafath_verified_at', a.nafath_verified_at,
      'fal_number', a.fal_number, 'fal_verified_at', a.fal_verified_at, 'fal_expires_on', a.fal_expires_on,
      'terms_version', a.terms_version, 'terms_accepted_at', a.terms_accepted_at,
      'privacy_version', a.privacy_version, 'privacy_accepted_at', a.privacy_accepted_at, 'adult_declared_at', a.adult_declared_at,
      'locale', a.locale, 'joined_at', a.created_at, 'last_seen_at', a.last_seen_at,
      'suspended_at', a.suspended_at, 'suspended_until', a.suspended_until, 'suspension_reason', a.suspension_reason),

    'identity', (SELECT jsonb_build_object('full_name_ar', i.full_name_ar, 'provider', i.provider, 'checked_at', i.asserted_at,
                                           'national_id', 'محفوظ مشفّرًا')
                   FROM account_identity i WHERE i.account_id = me),

    'consents', coalesce((SELECT jsonb_agg(jsonb_build_object('document', k.document, 'version', k.version,
                                                               'accepted_at', k.accepted_at) ORDER BY k.accepted_at DESC)
                            FROM (SELECT * FROM account_consents WHERE account_id = me ORDER BY accepted_at DESC LIMIT 500) k),
                         '[]'::jsonb),

    'moderation_decisions', coalesce((SELECT jsonb_agg(jsonb_build_object('action', m.action, 'reason', m.reason,
                                                                            'until', m.until, 'at', m.at) ORDER BY m.at DESC, m.id DESC)
                                        FROM (SELECT * FROM account_moderation WHERE account_id = me
                                               ORDER BY at DESC, id DESC LIMIT 500) m), '[]'::jsonb),

    'contractor_profile', (SELECT jsonb_build_object(
        'is_available', p.is_available, 'hourly_rate', p.hourly_rate_text, 'services_typed', p.services_freetext,
        'travel_radius_km', p.travel_radius_km, 'contact_phone', p.contact_phone, 'contact_phone_proved_at', p.contact_phone_proved_at,
        'whatsapp_phone', p.whatsapp_phone, 'whatsapp_phone_proved_at', p.whatsapp_phone_proved_at, 'website', p.website,
        'team_size', p.team_size, 'founded_year', p.founded_year,
        'min_project_value', p.min_project_value, 'max_project_value', p.max_project_value,
        'rating', p.rating_overall, 'rating_count', p.rating_overall_count, 'created_at', p.created_at,
        'trades', coalesce((SELECT jsonb_agg(t.label ORDER BY ct.ordinal) FROM contractor_trades ct
                              JOIN trades t ON t.id = ct.trade_id WHERE ct.account_id = me), '[]'::jsonb),
        'service_cities', coalesce((SELECT jsonb_agg(c.name_ar ORDER BY sa.is_primary DESC, c.name_ar) FROM contractor_service_areas sa
                                      JOIN cities c ON c.id = sa.city_id WHERE sa.account_id = me), '[]'::jsonb),
        'rating_by_criterion', coalesce((SELECT jsonb_agg(jsonb_build_object('criterion', x.criterion, 'average', x.avg_score,
                                                                             'count', x.score_count) ORDER BY x.criterion)
                                           FROM contractor_criteria_avg x WHERE x.account_id = me), '[]'::jsonb),
        'portfolio', coalesce((SELECT jsonb_agg(jsonb_build_object('title', w.title, 'note', w.note, 'image_url', w.image_url,
                                                                   'completed_on', w.completed_on, 'project_value', w.project_value,
                                                                   'hidden', w.is_hidden, 'created_at', w.created_at)
                                                ORDER BY w.ordinal, w.id)
                                 FROM (SELECT * FROM contractor_portfolio WHERE account_id = me ORDER BY ordinal, id LIMIT 500) w),
                              '[]'::jsonb),
        'jobs_done', coalesce((SELECT jsonb_agg(jsonb_build_object('title', j.title, 'completed_at', j.completed_at,
                                                                   'date_text', j.legacy_date_text) ORDER BY j.id DESC)
                                 FROM (SELECT * FROM contractor_jobs_done WHERE account_id = me ORDER BY id DESC LIMIT 500) j),
                              '[]'::jsonb),
        'old_app_comments', coalesce((SELECT jsonb_agg(jsonb_build_object('body', q.body, 'author_name', q.author_name,
                                                                          'date_text', q.legacy_date_text, 'deleted_at', q.deleted_at)
                                                       ORDER BY q.ordinal)
                                        FROM (SELECT * FROM contractor_comments_legacy WHERE account_id = me
                                               ORDER BY ordinal LIMIT 500) q), '[]'::jsonb),
        'old_app_assessments', coalesce((SELECT jsonb_agg(jsonb_build_object('payload', s.payload, 'date_text', s.legacy_date_text)
                                                          ORDER BY s.ordinal)
                                           FROM (SELECT * FROM contractor_legacy_assessments WHERE account_id = me
                                                  ORDER BY ordinal LIMIT 500) s), '[]'::jsonb))
      FROM contractor_profiles p WHERE p.account_id = me),

    'ratings', (SELECT jsonb_build_object('projects', r.project_count, 'projects_sum', r.project_sum,
                                          'properties', r.property_count, 'properties_sum', r.property_sum,
                                          'goods', r.good_count, 'goods_sum', r.good_sum)
                  FROM account_ratings r WHERE r.account_id = me),

    'properties', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT q.id, q.slug, q.title, q.description, q.advertiser_role, q.property_type, q.offer_type, q.offer_group,
               (SELECT c.name_ar FROM cities c WHERE c.id = q.city_id) AS city,
               coalesce((SELECT d.name_ar FROM districts d WHERE d.id = q.district_id), q.district_raw) AS district,
               q.location_raw AS location_typed, app_point_json(q.location) AS location, q.location_url, q.national_address,
               q.area, q.price, q.price_negotiable, q.rooms, q.bedrooms, q.bathrooms, q.floors, q.specs,
               q.ad_license_number, q.ad_license_expiry, q.fal_license_number, q.extra_license_number,
               q.has_disputes, q.rights_notes, q.contact_phone, q.legacy_contact_phone AS old_app_contact_phone, q.status, q.deal_status, q.review_note,
               q.is_active, q.posted_at, q.expires_at, q.deleted_at,
               coalesce((SELECT jsonb_agg(pi.url ORDER BY pi.ordinal) FROM property_images pi WHERE pi.property_id = q.id),
                        '[]'::jsonb) AS images
          FROM properties q WHERE q.owner_id = me ORDER BY q.id DESC LIMIT 500) x), '[]'::jsonb),
    'properties_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM properties WHERE owner_id = me LIMIT 501) n),

    'goods', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT g.id, g.slug, g.title, g.description, g.category_key, g.offer_type, g.offer_group, g.condition,
               g.brand, g.model, g.quantity, g.sold_quantity, coalesce(g.unit_key, g.unit_raw) AS unit, g.min_order,
               g.price, g.price_unit, g.price_negotiable, g.price_text, g.vat_included,
               (SELECT c.name_ar FROM cities c WHERE c.id = g.city_id) AS city,
               coalesce((SELECT d.name_ar FROM districts d WHERE d.id = g.district_id), g.district_raw) AS district,
               g.location_raw AS location_typed, app_point_json(g.location) AS location, g.location_url,
               g.delivery_scope, g.delivery_available, g.specs, g.contact_phone,
               g.legacy_contact_phone AS old_app_contact_phone, g.status, g.deal_status, g.review_note,
               g.is_active, g.posted_at, g.expires_at, g.deleted_at,
               coalesce((SELECT jsonb_agg(li.url ORDER BY li.ordinal) FROM listing_images li WHERE li.listing_id = g.id),
                        '[]'::jsonb) AS images
          FROM listings g WHERE g.owner_id = me ORDER BY g.id DESC LIMIT 500) x), '[]'::jsonb),
    'goods_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM listings WHERE owner_id = me LIMIT 501) n),

    'projects', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT r.id, r.slug, r.project_type_key, r.contract_scope, r.details, r.specs, r.budget_min, r.budget_max,
               r.is_urgent, (SELECT c.name_ar FROM cities c WHERE c.id = r.city_id) AS city,
               (SELECT d.name_ar FROM districts d WHERE d.id = r.district_id) AS district,
               r.location_raw AS location_typed, app_point_json(r.location) AS location, r.location_url,
               r.status, r.review_note, r.posted_at, r.published_at, r.completed_at, r.cancelled_at, r.deleted_at,
               coalesce((SELECT jsonb_agg(rp.url ORDER BY rp.kind, rp.ordinal) FROM request_photos rp WHERE rp.request_id = r.id),
                        '[]'::jsonb) AS photos
          FROM requests r WHERE r.customer_id = me ORDER BY r.id DESC LIMIT 500) x), '[]'::jsonb),
    'projects_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM requests WHERE customer_id = me LIMIT 501) n),

    'adverts', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT s.id, s.slug, s.title, s.details, s.kind, s.contact_phone, s.legacy_contact_phone AS old_app_contact_phone,
               (SELECT c.name_ar FROM cities c WHERE c.id = s.city_id) AS city,
               coalesce((SELECT d.name_ar FROM districts d WHERE d.id = s.district_id), s.district_raw) AS district,
               s.location_raw AS location_typed, s.location_url, s.price_text, s.price, s.status, s.review_note,
               s.is_active, s.posted_at, s.expires_at, s.deleted_at,
               coalesce((SELECT jsonb_agg(si.url ORDER BY si.ordinal) FROM sponsored_ad_images si WHERE si.ad_id = s.id),
                        '[]'::jsonb) AS images
          FROM sponsored_ads s WHERE s.publisher_id = me ORDER BY s.id DESC LIMIT 500) x), '[]'::jsonb),
    'adverts_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM sponsored_ads WHERE publisher_id = me LIMIT 501) n),

    'offers_made', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT o.id, o.request_id AS project_id, o.message, o.price_mode, o.price, o.filed_price, o.cost_labour,
               o.cost_materials, o.cost_equipment, o.cost_other, o.materials, o.vat, o.vat_rate, o.duration_days,
               o.valid_days, o.starts_on, o.ends_on, o.warranty, o.visit_at, o.visit_status, o.status, o.negotiation,
               o.filed_at, o.decided_at, o.withdrawn_at
          FROM applications o WHERE o.contractor_id = me ORDER BY o.id DESC LIMIT 500) x), '[]'::jsonb),
    'offers_made_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM applications WHERE contractor_id = me LIMIT 501) n),

    'negotiation_steps', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT n.id, n.application_id AS offer_id, n.by_role, n.kind, n.price, n.duration_days, n.note, n.at
          FROM negotiation_rounds n WHERE n.by_id = me ORDER BY n.id DESC LIMIT 500) x), '[]'::jsonb),
    'negotiation_steps_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM negotiation_rounds WHERE by_id = me LIMIT 501) n),

    'invitations', coalesce((SELECT jsonb_agg(jsonb_build_object('project_id', v.request_id, 'invited_at', v.invited_at)
                                              ORDER BY v.invited_at DESC)
                               FROM (SELECT * FROM request_invitations WHERE contractor_id = me
                                      ORDER BY invited_at DESC LIMIT 500) v), '[]'::jsonb),

    'hires', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT e.id, e.request_id AS project_id, e.application_id AS offer_id,
               CASE WHEN e.customer_id = me THEN 'customer' ELSE 'contractor' END AS my_role,
               app_public_name(CASE WHEN e.customer_id = me THEN e.contractor_id ELSE e.customer_id END) AS other_party,
               e.agreed_price, e.agreed_duration_days, e.agreed_starts_on, e.agreed_ends_on, e.hired_at, e.completed_at,
               e.cancelled_at, (e.cancelled_by = me) AS cancelled_by_me, e.cancel_reason
          FROM engagements e WHERE e.customer_id = me OR e.contractor_id = me ORDER BY e.id DESC LIMIT 500) x), '[]'::jsonb),

    'goods_deals', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT k.id, k.listing_id AS good_id, k.listing_title AS title,
               CASE WHEN k.owner_id = me THEN 'owner' ELSE 'taker' END AS my_role,
               app_public_name(CASE WHEN k.owner_id = me THEN k.taker_id ELSE k.owner_id END) AS other_party,
               k.offer_group, k.quantity, coalesce(k.unit_key, k.unit_raw) AS unit, k.state,
               k.proposed_at, k.answered_at, k.reopened_at
          FROM listing_deals k WHERE k.owner_id = me OR k.taker_id = me ORDER BY k.id DESC LIMIT 500) x), '[]'::jsonb),

    'property_deals', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT k.id, k.property_id, k.property_title AS title,
               CASE WHEN k.owner_id = me THEN 'owner' ELSE 'taker' END AS my_role,
               app_public_name(CASE WHEN k.owner_id = me THEN k.taker_id ELSE k.owner_id END) AS other_party,
               k.offer_group, k.state, k.proposed_at, k.answered_at, k.reopened_at
          FROM property_deals k WHERE k.owner_id = me OR k.taker_id = me ORDER BY k.id DESC LIMIT 500) x), '[]'::jsonb),

    'reviews_written', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.written_at DESC) FROM (
        SELECT 'project' AS about, app_public_name(v.subject_id) AS of_whom, v.rate, v.body, v.reply, v.written_at, v.deleted_at
          FROM reviews v WHERE v.rater_id = me
        UNION ALL
        SELECT 'property', app_public_name(v.subject_id), v.rate, v.body, v.reply, v.written_at, v.deleted_at
          FROM property_reviews v WHERE v.rater_id = me
        UNION ALL
        SELECT 'good', app_public_name(v.subject_id), v.rate, v.body, v.reply, v.written_at, v.deleted_at
          FROM listing_reviews v WHERE v.rater_id = me
        ORDER BY written_at DESC LIMIT 500) x), '[]'::jsonb),

    'reviews_received', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.written_at DESC) FROM (
        SELECT 'project' AS about, app_public_name(v.rater_id) AS by_whom, v.rate, v.body, v.reply, v.replied_at,
               v.written_at, v.deleted_at
          FROM reviews v WHERE v.subject_id = me
        UNION ALL
        SELECT 'property', app_public_name(v.rater_id), v.rate, v.body, v.reply, v.replied_at, v.written_at, v.deleted_at
          FROM property_reviews v WHERE v.subject_id = me
        UNION ALL
        SELECT 'good', app_public_name(v.rater_id), v.rate, v.body, v.reply, v.replied_at, v.written_at, v.deleted_at
          FROM listing_reviews v WHERE v.subject_id = me
        ORDER BY written_at DESC LIMIT 500) x), '[]'::jsonb),

    'conversations', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT cv.id, app_public_name(CASE WHEN cv.party_low = me THEN cv.party_high ELSE cv.party_low END) AS with_whom,
               cv.request_id AS project_id, cv.advert_kind, cv.advert_id, cv.created_at, cv.last_message_at,
               cv.closed_at, cv.closed_as
          FROM conversations cv WHERE cv.party_low = me OR cv.party_high = me ORDER BY cv.id DESC LIMIT 500) x), '[]'::jsonb),
    'conversations_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM conversations WHERE party_low = me OR party_high = me
                                                         LIMIT 501) n),

    'messages_sent', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sent_at DESC, x.id DESC) FROM (
        SELECT ms.id, ms.conversation_id, ms.text, ms.image_url, ms.sent_at, ms.deleted_at
          FROM messages ms WHERE ms.sender_id = me ORDER BY ms.sent_at DESC, ms.id DESC LIMIT 2000) x), '[]'::jsonb),
    'messages_sent_more', (SELECT count(*) > 2000 FROM (SELECT 1 FROM messages WHERE sender_id = me LIMIT 2001) n),

    'reports_filed', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id DESC) FROM (
        SELECT rp.id, rp.kind, rp.reason, rp.details, rp.content_summary, rp.filed_at, rp.status, rp.resolved_at
          FROM reports rp WHERE rp.reporter_id = me ORDER BY rp.id DESC LIMIT 500) x), '[]'::jsonb),

    'blocked', coalesce((SELECT jsonb_agg(jsonb_build_object('whom', app_public_name(b.blocked_id), 'at', b.at,
                                                             'from', b.via_title) ORDER BY b.at DESC)
                           FROM (SELECT * FROM blocks WHERE blocker_id = me ORDER BY at DESC LIMIT 500) b), '[]'::jsonb),

    'saved', jsonb_build_object(
      'contractors', coalesce((SELECT jsonb_agg(jsonb_build_object('name', app_public_name(s.contractor_id), 'at', s.at)
                                                ORDER BY s.at DESC)
                                 FROM (SELECT * FROM saved_contractors WHERE account_id = me ORDER BY at DESC LIMIT 500) s),
                              '[]'::jsonb),
      'properties', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.property_id, 'title', p.title, 'at', s.at)
                                               ORDER BY s.at DESC)
                                FROM (SELECT * FROM saved_properties WHERE account_id = me ORDER BY at DESC LIMIT 500) s
                                LEFT JOIN properties p ON p.id = s.property_id), '[]'::jsonb),
      'goods', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.listing_id, 'title', g.title, 'at', s.at)
                                          ORDER BY s.at DESC)
                           FROM (SELECT * FROM saved_listings WHERE account_id = me ORDER BY at DESC LIMIT 500) s
                           LEFT JOIN listings g ON g.id = s.listing_id), '[]'::jsonb),
      'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.request_id, 'at', s.at) ORDER BY s.at DESC)
                              FROM (SELECT * FROM saved_requests WHERE account_id = me ORDER BY at DESC LIMIT 500) s),
                           '[]'::jsonb)),

    'idea_books', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'title', ib.title, 'created_at', ib.created_at,
        'items', coalesce((SELECT jsonb_agg(jsonb_build_object('title', it.title, 'image_url', it.image_url, 'note', it.note,
                                                               'contractor_name', it.contractor_name, 'saved_at', it.saved_at)
                                            ORDER BY it.ordinal)
                             FROM ideabook_items it WHERE it.book_id = ib.id), '[]'::jsonb)) ORDER BY ib.id DESC)
        FROM (SELECT * FROM ideabooks WHERE account_id = me ORDER BY id DESC LIMIT 500) ib), '[]'::jsonb),

    'notifications', coalesce((SELECT jsonb_agg(jsonb_build_object('type', nt.type, 'title', nt.title, 'body', nt.body,
                                                                   'read', nt.read, 'at', nt.created_at)
                                                ORDER BY nt.created_at DESC, nt.id DESC)
                                 FROM (SELECT * FROM notifications WHERE account_id = me
                                        ORDER BY created_at DESC, id DESC LIMIT 500) nt), '[]'::jsonb),
    'notifications_more', (SELECT count(*) > 500 FROM (SELECT 1 FROM notifications WHERE account_id = me LIMIT 501) n),

    -- One entry per sign-in (a session's family), with the device and the address of its latest token, until they are
    -- cleared ninety days after it ended (0540).
    'sign_ins', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.signed_in_at DESC) FROM (
        SELECT min(se.created_at) AS signed_in_at, max(se.last_used_at) AS last_used_at,
               (array_agg(se.platform::text ORDER BY se.created_at DESC))[1] AS platform,
               (array_agg(se.app_build ORDER BY se.created_at DESC))[1] AS app_build,
               (array_agg(se.user_agent ORDER BY se.created_at DESC))[1] AS device,
               (array_agg(host(se.ip) ORDER BY se.created_at DESC))[1] AS ip,
               max(se.expires_at) AS expires_at, max(se.revoked_at) AS ended_at
          FROM sessions se WHERE se.account_id = me
         GROUP BY se.family_id ORDER BY min(se.created_at) DESC LIMIT 500) x), '[]'::jsonb),

    'notification_devices', coalesce((SELECT jsonb_agg(jsonb_build_object('platform', t.platform, 'added_at', t.created_at,
                                                                          'updated_at', t.updated_at, 'stopped_at', t.dead_at)
                                                       ORDER BY t.created_at DESC)
                                        FROM (SELECT * FROM push_tokens WHERE account_id = me
                                               ORDER BY created_at DESC LIMIT 500) t), '[]'::jsonb),

    'verification', (SELECT jsonb_build_object(
        'name_given', vr.contractor_name, 'document', vr.document, 'document_number', vr.document_number,
        'status', vr.status, 'note', vr.note, 'submitted_at', vr.submitted_at, 'submissions', vr.submissions,
        'decided_at', vr.decided_at,
        'documents', coalesce((SELECT jsonb_agg(jsonb_build_object('type', vd.content_type, 'bytes', vd.bytes,
                                                                   'uploaded_at', vd.uploaded_at) ORDER BY vd.ordinal)
                                 FROM verification_documents vd WHERE vd.account_id = me), '[]'::jsonb))
      FROM verification_requests vr WHERE vr.account_id = me),

    'nafath_checks', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', nf.kind, 'provider', nf.provider,
                                                                   'started_at', nf.created_at, 'finished_at', nf.consumed_at,
                                                                   'outcome', nf.outcome, 'ip', host(nf.ip))
                                                ORDER BY nf.created_at DESC, nf.id DESC)
                                 FROM (SELECT * FROM nafath_transactions WHERE account_id = me
                                        ORDER BY created_at DESC, id DESC LIMIT 500) nf), '[]'::jsonb),

    'licence_checks', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', rc.kind, 'number', rc.number,
                                                                    'property_type', rc.property_type, 'outcome', rc.outcome,
                                                                    'expires_on', rc.expires_on, 'checked_at', rc.checked_at)
                                                 ORDER BY rc.checked_at DESC, rc.id DESC)
                                  FROM (SELECT * FROM rega_checks WHERE account_id = me
                                         ORDER BY checked_at DESC, id DESC LIMIT 500) rc), '[]'::jsonb),

    'complaints_filed', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.registered_at DESC) FROM (
        SELECT cp.case_number, cp.complainant_name AS name_given, cp.complainant_phone AS phone_given,
               cp.complainant_email AS email_given, cp.category, cp.subject, cp.details, cp.reference, cp.status,
               cp.registered_at, cp.closed_at, host(cp.intake_ip) AS ip,
               coalesce((SELECT jsonb_agg(jsonb_build_object('status', tl.status, 'note', tl.note, 'at', tl.at)
                                          ORDER BY tl.ordinal)
                           FROM complaint_timeline tl WHERE tl.complaint_id = cp.id AND tl.public), '[]'::jsonb) AS steps
          FROM complaints cp
          -- 0578: filed with the person's number, or with an earlier one while it was theirs.
          JOIN app_account_numbers(me) n ON n.phone = cp.complainant_phone AND cp.registered_at < n.held_until
         ORDER BY cp.registered_at DESC LIMIT 500) x), '[]'::jsonb),

    'complaints_about_me', coalesce((SELECT jsonb_agg(jsonb_build_object('case_number', cp.case_number, 'status', cp.status,
                                                                         'registered_at', cp.registered_at,
                                                                         'closed_at', cp.closed_at)
                                                      ORDER BY cp.registered_at DESC)
                                       FROM (SELECT * FROM complaints WHERE against_id = me
                                              ORDER BY registered_at DESC LIMIT 500) cp), '[]'::jsonb),

    'data_requests', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', dr.kind, 'requested_at', dr.requested_at,
                                                                   'completed_at', dr.completed_at)
                                                ORDER BY dr.requested_at DESC, dr.id DESC)
                                 FROM (SELECT * FROM data_requests WHERE account_id = me
                                        ORDER BY requested_at DESC, id DESC LIMIT 500) dr), '[]'::jsonb)
  ));
END $$;
REVOKE ALL ON FUNCTION account_data_copy() FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION account_data_copy() TO mokawlon_app;
