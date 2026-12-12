-- Up Migration
-- منصة مقاولون — 0578 (legal issue 28-a, batch B): a person changes the number they sign in with, with a code to each number.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE (the data law, PDPL Art. 4(4); Implementing Regulation Art. 5): a person may have their personal data corrected.
-- Their number is the one piece of it the app cannot let them type: it is how they sign in. The owner, 12 Dec 2026,
-- first-hand: «28 -a» = «download my data» (0577, batch A), a phone-number change (this), and a record of requests.
--
-- HOW: two codes at once, one to the CURRENT number (`phone_change_old`) and one to the NEW number (`phone_change_new`), and
-- the change lands only when BOTH are typed: the current one proves the account is the person's (a stolen sign-in alone moves
-- nothing), the new one that the new number is. Each code's stored form is an HMAC under the sign-in pepper bound to the
-- account and its side (the API's `phoneChangeHash`); the row also keeps the two numbers the codes went to, and the change
-- lands only if the account's number is still the one the first code went to. Five tries over both, five minutes, 60 s
-- between issues, three issues a day per account and three a day per new number (a person cannot be made to receive codes
-- without end). Whether the new number has an account is told only at the confirm, after its code proved it: sign-in tells
-- the holder of a number the same, and nobody else learns it.
--
-- WHAT THE CHANGE DOES, in one transaction, under the account row's lock (the order every account path takes):
--   * `accounts.phone` is the new number, `phone_verified_at` now, and `previous_phone` / `phone_changed_at` (0020's columns,
--     both null or both set) the number left and when;
--   * `account_phones` keeps every number an account LEFT, with when (the primary key is the number: a number is ever held by
--     one account). Changing back to an earlier number of one's own takes it out of the list again;
--   * every OTHER sign-in of the account ends (`phone_change`); the device that changed it stays signed in. A deletion code
--     sent to the old number is voided;
--   * a `phone_change` row in `data_requests` (0577's record).
--
-- A NUMBER LEFT NEVER SIGNS IN AGAIN, to this account or to a new one: `otp_account` refuses it, as a deleted account's number
-- is refused (the owner, 11 Sep 2026: the account keeps the number). A SIM a carrier hands on later reaches nobody's data, and
-- the person themselves goes back to it only by changing to it from the signed-in account, with a code to each side again.
--
-- WHO MATCHES BY NUMBER: the copy (0577) lists the earlier numbers and the complaints filed with each while it was the
-- person's; the authority lookup (0560) finds an account by any number it held. The complaint register's own matches move in
-- 0579.
--
-- NO NOTICE: the person who changed it is the person who acted (AGENTS.md). The code to the old number is its own warning: no
-- change lands without it.

-- The numbers an account left. Read by the owner role and the functions below only.
CREATE TABLE account_phones (
  phone       text PRIMARY KEY CHECK (phone ~ '^\+[0-9]{6,15}$'),
  account_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  held_until  timestamptz NOT NULL DEFAULT now()
);
-- Query: app_account_numbers(account) — a person's earlier numbers (the copy; the complaints that follow them, 0579).
CREATE INDEX account_phones_account_idx ON account_phones (account_id);
ALTER TABLE account_phones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON account_phones FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

-- One pending change per account, the deletion code's pattern (0224): owner-only, row security on with no policy.
CREATE TABLE phone_change_codes (
  account_id  uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  old_phone   text NOT NULL CHECK (old_phone ~ '^\+[0-9]{6,15}$'),
  new_phone   text NOT NULL CHECK (new_phone ~ '^\+[0-9]{6,15}$'),
  old_hash    bytea NOT NULL CHECK (length(old_hash) = 32),
  new_hash    bytea NOT NULL CHECK (length(new_hash) = 32),
  attempts    smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  issued_at   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  CHECK (expires_at > issued_at),
  CHECK (old_phone <> new_phone)
);
ALTER TABLE phone_change_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON phone_change_codes FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

-- The record takes the new kind, and a sign-in ended by a change says so.
ALTER TABLE data_requests DROP CONSTRAINT data_requests_kind_check,
  ADD CONSTRAINT data_requests_kind_check CHECK (kind IN ('copy', 'account_delete', 'phone_change'));
ALTER TABLE sessions DROP CONSTRAINT sessions_revoked_reason_check,
  ADD CONSTRAINT sessions_revoked_reason_check CHECK (revoked_reason IS NULL OR revoked_reason IN (
    'logout', 'logout_all', 'reuse', 'deleted', 'suspended', 'password_change', 'expired', 'admin', 'superseded',
    'phone_change'));

-- Every number an account has signed in with, each with the moment it stopped being the account's (the current one: never).
-- A complaint filed with a number counts as the account's while the account held it.
CREATE FUNCTION app_account_numbers(p_account uuid)
RETURNS TABLE (phone text, held_until timestamptz)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT a.phone, 'infinity'::timestamptz FROM accounts a WHERE a.id = p_account AND a.phone IS NOT NULL
  UNION ALL
  SELECT h.phone, h.held_until FROM account_phones h WHERE h.account_id = p_account
$$;
REVOKE ALL ON FUNCTION app_account_numbers(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

-- Two codes for one change. The API sends them; this stores their hashes and answers the two numbers to send them to.
CREATE FUNCTION phone_change_issue(p_new_phone text, p_old_hash bytea, p_new_hash bytea,
                                   OUT outcome text, OUT old_phone text, OUT new_phone text, OUT retry_after int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); num text; last timestamptz;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_old_hash IS NULL OR length(p_old_hash) <> 32 OR p_new_hash IS NULL OR length(p_new_hash) <> 32 THEN
    RAISE EXCEPTION 'two 32-byte code hashes are required' USING ERRCODE = '22023';
  END IF;
  IF p_old_hash = p_new_hash THEN
    RAISE EXCEPTION 'the two codes are bound to their sides and are never one hash' USING ERRCODE = '22023';
  END IF;
  IF p_new_phone IS NULL OR p_new_phone !~ '^\+[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'the new number comes normalised (+ and digits)' USING ERRCODE = '22023';
  END IF;
  -- The account first: the lock order every account path uses (0210, 0224).
  SELECT a.phone INTO num FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR num IS NULL THEN outcome := 'no_number'; RETURN; END IF;
  IF p_new_phone = num THEN outcome := 'same_number'; RETURN; END IF;
  SELECT c.issued_at INTO last FROM phone_change_codes c WHERE c.account_id = me;
  IF last IS NOT NULL AND last > now() - interval '60 seconds' THEN
    outcome := 'cooldown';
    retry_after := greatest(1, ceil(extract(epoch FROM last + interval '60 seconds' - now()))::int);
    RETURN;
  END IF;
  IF NOT rate_limit_take('phone_change_code', me::text, NULL, NULL, 3)
     OR NOT rate_limit_take('phone_change_to', p_new_phone, NULL, NULL, 3) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;
  INSERT INTO phone_change_codes (account_id, old_phone, new_phone, old_hash, new_hash, expires_at)
  VALUES (me, num, p_new_phone, p_old_hash, p_new_hash, now() + interval '5 minutes')
  ON CONFLICT (account_id) DO UPDATE
    SET old_phone = EXCLUDED.old_phone, new_phone = EXCLUDED.new_phone, old_hash = EXCLUDED.old_hash,
        new_hash = EXCLUDED.new_hash, attempts = 0, issued_at = now(), expires_at = EXCLUDED.expires_at;
  outcome := 'sent'; old_phone := num; new_phone := p_new_phone;
END $$;

-- Both codes, or nothing. A wrong pair is counted and COMMITS (an outcome, never a throw), as every code check here.
CREATE FUNCTION phone_change_confirm(p_old_hash bytea, p_new_hash bytea,
                                     OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); num text; cur phone_change_codes%ROWTYPE; here uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_old_hash IS NULL OR p_new_hash IS NULL THEN RAISE EXCEPTION 'two code hashes are required' USING ERRCODE = '22023'; END IF;
  -- The account first, then the code: issue's order.
  SELECT a.phone INTO num FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR NO KEY UPDATE;
  SELECT * INTO cur FROM phone_change_codes c WHERE c.account_id = me FOR UPDATE;
  -- A code sent to a number that is no longer the account's proves nothing about it.
  IF NOT FOUND OR num IS DISTINCT FROM cur.old_phone THEN outcome := 'no_pending_code'; RETURN; END IF;
  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;
  IF cur.attempts >= 5 THEN outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN; END IF;
  UPDATE phone_change_codes SET attempts = attempts + 1 WHERE account_id = me RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(5 - cur.attempts, 0);
  IF cur.old_hash <> p_old_hash OR cur.new_hash <> p_new_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  attempts_remaining := NULL;
  DELETE FROM phone_change_codes WHERE account_id = me;
  -- Told only now, the new number proved: another account's, now or ever.
  IF EXISTS (SELECT 1 FROM accounts a WHERE a.phone = cur.new_phone)
     OR EXISTS (SELECT 1 FROM account_phones h WHERE h.phone = cur.new_phone AND h.account_id <> me) THEN
    outcome := 'phone_taken'; RETURN;
  END IF;
  BEGIN
    DELETE FROM account_phones WHERE phone = cur.new_phone AND account_id = me;
    INSERT INTO account_phones (phone, account_id, held_until) VALUES (num, me, now());
    UPDATE accounts SET phone = cur.new_phone, phone_verified_at = now(), previous_phone = num, phone_changed_at = now()
     WHERE id = me;
  EXCEPTION WHEN unique_violation THEN
    -- Another account took the number between the check and the write (a sign-up, or a change of its own): nothing moved.
    outcome := 'phone_taken'; RETURN;
  END;
  -- Every other sign-in ends; this device's stays.
  SELECT s.family_id INTO here FROM sessions s WHERE s.id = app_session_id() AND s.account_id = me;
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'phone_change'
   WHERE s.account_id = me AND s.revoked_at IS NULL AND s.family_id IS DISTINCT FROM here;
  DELETE FROM account_delete_codes WHERE account_id = me;
  INSERT INTO data_requests (account_id, kind, completed_at) VALUES (me, 'phone_change', now());
  outcome := 'changed';
END $$;

REVOKE ALL ON FUNCTION phone_change_issue(text, bytea, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION phone_change_confirm(bytea, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION phone_change_issue(text, bytea, bytea) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION phone_change_confirm(bytea, bytea) TO mokawlon_app;

-- A number an account left signs in to nothing: not to that account (the SIM may be someone else's now) and not to a new one.
CREATE OR REPLACE FUNCTION otp_account(p_phone text, p_proof_hash bytea)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who uuid;
BEGIN
  -- A missing argument is a caller that failed to compute one, never "no account":
  -- the safe spelling of every guard in 0020, for the reason `otp_verify` records.
  IF p_phone IS NULL OR p_proof_hash IS NULL THEN
    RAISE EXCEPTION 'a phone and the proof of its verification are both required'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM otp_requests o
                  WHERE o.phone = p_phone AND o.proof_hash = p_proof_hash
                    AND o.verified_at > now() - interval '15 minutes'
                    AND o.consumed_at IS NULL) THEN
    RAISE EXCEPTION 'proof_missing: which account a number signs in to is told only to the caller that verified it'
      USING ERRCODE = '42501';
  END IF;
  SELECT a.id INTO who FROM accounts a WHERE a.phone = p_phone;
  -- 0578: and a number some account changed away from is no new number.
  IF who IS NULL AND EXISTS (SELECT 1 FROM account_phones h WHERE h.phone = p_phone) THEN
    RAISE EXCEPTION 'a number its account changed away from does not sign in' USING ERRCODE = '42501';
  END IF;
  RETURN who;
END $$;
REVOKE ALL ON FUNCTION otp_account(text, bytea) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION otp_account(text, bytea) TO mokawlon_app;

-- The copy (0577), as it was but for two things: the account lists every number the person left, and the complaints they
-- filed are found by each of their numbers while it was theirs. The rest is 0577's text, word for word.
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
      'privacy_version', a.privacy_version, 'privacy_accepted_at', a.privacy_accepted_at,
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

-- The authority lookup (0560), as it was but for two things: a number finds an account that ever held it, and the report
-- lists every number the account left. The rest is 0560's text, word for word.
CREATE OR REPLACE FUNCTION authority_lookup(p_kind text, p_value text, p_reference text, p_handled_by text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  -- Arabic-Indic and Persian digits read as digits, then trimmed as either client trims (app_trim, 0339): what was typed is
  -- what is logged.
  v text := app_trim(translate(coalesce(p_value, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'));
  digits text;
  v_phone text;
  v_slug text;
  ids uuid[];
  more boolean;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('phone', 'ad_licence', 'fal', 'ad', 'account') THEN
    RAISE EXCEPTION 'a lookup is by phone, ad_licence, fal, ad or account' USING ERRCODE = '22023';
  END IF;
  IF v = '' OR length(v) > 200 THEN
    RAISE EXCEPTION 'a lookup names what it looks for' USING ERRCODE = '22023';
  END IF;
  IF p_reference IS NULL OR app_trim(p_reference) = '' OR length(app_trim(p_reference)) > 200 THEN
    RAISE EXCEPTION 'a request carries the Authority''s reference' USING ERRCODE = '22023';
  END IF;
  IF p_handled_by IS NULL OR app_trim(p_handled_by) = '' OR length(app_trim(p_handled_by)) > 100 THEN
    RAISE EXCEPTION 'a request names who handled it' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'phone' THEN
    -- Any way a Saudi number is written: +9665…, 9665…, 009665…, 05…, 5…, with spaces or dashes.
    digits := regexp_replace(v, '[^0-9]', '', 'g');
    v_phone := CASE
      WHEN digits ~ '^05[0-9]{8}$' THEN '+966' || substr(digits, 2)
      WHEN digits ~ '^5[0-9]{8}$' THEN '+966' || digits
      WHEN digits ~ '^00[0-9]{6,15}$' THEN '+' || substr(digits, 3)
      WHEN digits ~ '^[0-9]{6,15}$' THEN '+' || digits
    END;
    -- Query: accounts_phone_key, previous_phone (the number before a change) by a scan, and 0578's account_phones by its
    -- key: every number an account ever left.
    SELECT array_agg(a.id ORDER BY a.id DESC) INTO ids
      FROM (SELECT id FROM accounts WHERE phone = v_phone OR previous_phone = v_phone
            UNION
            SELECT account_id FROM account_phones WHERE phone = v_phone
            ORDER BY id DESC LIMIT 21) a;
  ELSIF p_kind = 'ad_licence' THEN
    -- Each poster once, by their newest advertisement under the number.
    SELECT array_agg(a.owner_id ORDER BY a.id DESC) INTO ids
      FROM (SELECT owner_id, id FROM (SELECT DISTINCT ON (owner_id) owner_id, id FROM properties
                                       WHERE ad_license_number = v ORDER BY owner_id, id DESC) n
             ORDER BY id DESC LIMIT 21) a;
  ELSIF p_kind = 'fal' THEN
    SELECT array_agg(a.id ORDER BY a.id DESC) INTO ids
      FROM (SELECT id FROM accounts WHERE fal_number = v
            UNION
            SELECT owner_id FROM properties WHERE fal_license_number = v
            ORDER BY id DESC LIMIT 21) a;
  ELSIF p_kind = 'ad' THEN
    -- The ad's id, or its slug: the last part of its link, without what follows a ? or a #.
    v_slug := regexp_replace(regexp_replace(v, '[?#].*$', ''), '^.*/', '');
    IF v_slug ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT array_agg(owner_id) INTO ids FROM properties WHERE id = v_slug::uuid;
    ELSE
      SELECT array_agg(owner_id) INTO ids FROM properties WHERE slug = v_slug;
    END IF;
  ELSE
    IF v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT array_agg(id) INTO ids FROM accounts WHERE id = v::uuid;
    END IF;
  END IF;

  more := coalesce(array_length(ids, 1), 0) > 20;
  ids := coalesce(ids[1:20], '{}');

  INSERT INTO authority_requests (authority, reference, handled_by, looked_up_by, looked_up, account_id)
  SELECT 'rega', app_trim(p_reference), app_trim(p_handled_by), p_kind, v, x
    FROM unnest(CASE WHEN cardinality(ids) = 0 THEN ARRAY[NULL::uuid] ELSE ids END) AS x;

  RETURN jsonb_build_object(
    'authority', 'rega', 'reference', app_trim(p_reference), 'handled_by', app_trim(p_handled_by),
    'looked_up_by', p_kind, 'looked_up', v, 'looked_at', now(), 'accounts_more', more,
    'accounts', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'phone', a.phone, 'previous_phone', a.previous_phone,
        'earlier_phones', coalesce((SELECT jsonb_agg(jsonb_build_object('phone', h.phone, 'until', h.held_until)
                                                     ORDER BY h.held_until DESC, h.phone)
                                      FROM account_phones h WHERE h.account_id = a.id), '[]'::jsonb),
        'joined_at', a.created_at, 'deleted_at', a.deleted_at,
        'suspended_at', a.suspended_at, 'suspended_until', a.suspended_until,
        'nafath', (SELECT jsonb_build_object('full_name_ar', i.full_name_ar, 'provider', i.provider,
                                             'asserted_at', i.asserted_at,
                                             'national_id_sealed', encode(i.national_id_enc, 'base64'))
                     FROM account_identity i WHERE i.account_id = a.id),
        'fal', jsonb_build_object('number', a.fal_number, 'verified_at', a.fal_verified_at,
                                  'expires_on', a.fal_expires_on, 'lapsed_at', a.fal_lapsed_at),
        'properties', coalesce((
          SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id DESC)
            FROM (SELECT q.id, q.slug, q.title, q.description, q.property_type, pt.label AS property_type_label,
                         q.offer_type, po.label AS offer_type_label, po.price_unit_label,
                         c.name_ar AS city, coalesce(d.name_ar, q.district_raw) AS district, q.price, q.area,
                         q.ad_license_number, q.ad_license_expiry, q.fal_license_number,
                         q.advertiser_role::text AS advertiser_role, q.contact_phone, q.status::text AS status,
                         q.is_active, q.posted_at, q.expires_at, q.deleted_at
                    FROM properties q
                    LEFT JOIN property_types pt ON pt.key = q.property_type
                    LEFT JOIN property_offer_types po ON po.key = q.offer_type AND po.group_key = q.offer_group
                    LEFT JOIN cities c ON c.id = q.city_id
                    LEFT JOIN districts d ON d.id = q.district_id
                   WHERE q.owner_id = a.id
                   ORDER BY q.id DESC LIMIT 200) p), '[]'::jsonb),
        'properties_more', (SELECT count(*) > 200 FROM (SELECT 1 FROM properties WHERE owner_id = a.id LIMIT 201) m),
        'rega_checks', coalesce((
          SELECT jsonb_agg(to_jsonb(r) ORDER BY r.checked_at DESC, r.id DESC)
            FROM (SELECT k.id, k.kind, k.number, k.property_type, k.outcome, k.expires_on, k.checked_at
                    FROM rega_checks k WHERE k.account_id = a.id
                   ORDER BY k.checked_at DESC, k.id DESC LIMIT 200) r), '[]'::jsonb),
        'rega_checks_more', (SELECT count(*) > 200 FROM (SELECT 1 FROM rega_checks WHERE account_id = a.id LIMIT 201) m)
      ) ORDER BY u.ord)
        FROM unnest(ids) WITH ORDINALITY AS u(id, ord)
        JOIN accounts a ON a.id = u.id), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION authority_lookup(text, text, text, text) FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;
