-- Up Migration
-- منصة مقاولون — 0560 (legal issue 8): REGA's request for a user's details is answered from one lookup, and every lookup is logged.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RULE (REGA's advertising rules, 2026, Art. 8(10); docs/REGA_LAUNCH_CHECKLIST.md B-10 and E-1): when the Authority asks
-- about an advertisement or an advertiser, the platform hands over what it holds within two working days. The owner, 8 Dec
-- 2026, first-hand: «good do it», to: the owner handles the requests; the lookup is a command only the owner runs on the
-- server; the record carries the ID number, for the Authority's request only. The procedure is
-- docs/REGA_INFORMATION_REQUESTS.md; the command is `bash box.sh authority-lookup` (backend/staging/box.sh).
--
-- WHO MAY: the OWNER ROLE ONLY. Nothing here is granted to the app, the worker or analytics, and the log has row security
-- with no policy, so no internet-facing role can run the lookup or read the log. The owner role bypasses row security (it
-- owns the tables, and none of them FORCEs it), which is why the lookup can read every account's rows.
--
-- WHAT IT WRITES: one `authority_requests` row per account the lookup returns, or one row naming nobody, in the same
-- statement as the read, so a lookup that answered is a lookup that was logged. Never updated, never deleted.
--
-- WHAT IT RETURNS: the record as jsonb, the ID number still SEALED (`national_id_sealed`, base64): only the API's key
-- (NID_ENC_KEY) opens it, and that key is not in the database. backend/api/src/tools/authority-report.ts opens it and
-- writes the report.
--
-- NOT TOLD: the person is written no notice. Asked of the owner, 8 Dec 2026 (a request can be part of the Authority's
-- inquiry); built without one until the owner answers.
--
-- COST: run by hand, a few times a year. The phone and the account id are found by their unique keys; an ad licence, a
-- FAL number or a slug may scan, and no index is added for a query this rare (an index nobody issues is a cost on every
-- write). Every list is capped: 20 accounts, and 200 advertisements and 200 checks per account, newest first, each with a
-- «more» flag so a cap is never read as «that was all».

CREATE TABLE authority_requests (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  -- Who asked. Only REGA today; another authority is a new value and a decision, not a free text. Spelled as ANY: Postgres
  -- prints a one-value IN as `= 'rega'`, which bounds it just the same but does not read as a list.
  authority     text NOT NULL CHECK (authority = ANY (ARRAY['rega'])),
  -- The Authority's own reference: its letter's or its email's number, as the request gives it.
  reference     text NOT NULL CHECK (length(reference) BETWEEN 1 AND 200 AND app_trim(reference) <> ''),
  -- Who ran the lookup, by name, as they typed it.
  handled_by    text NOT NULL CHECK (length(handled_by) BETWEEN 1 AND 100 AND app_trim(handled_by) <> ''),
  looked_up_by  text NOT NULL CHECK (looked_up_by IN ('phone', 'ad_licence', 'fal', 'ad', 'account')),
  -- What was typed, trimmed, Arabic-Indic digits read as digits.
  looked_up     text NOT NULL CHECK (length(looked_up) BETWEEN 1 AND 200 AND app_trim(looked_up) <> ''),
  -- The account the lookup returned; NULL: it found nobody. NO ACTION on delete: an account is never erased (soft delete,
  -- the owner, 17 Sep 2026), and erasing one the Authority asked about is refused rather than losing the record of it.
  account_id    uuid REFERENCES accounts,
  looked_at     timestamptz NOT NULL DEFAULT now()
);
-- Query: «was this person asked about before?» (every request about one account), and the foreign key's own check.
CREATE INDEX authority_requests_account_idx ON authority_requests (account_id);
ALTER TABLE authority_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON authority_requests FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

CREATE FUNCTION authority_lookup(p_kind text, p_value text, p_reference text, p_handled_by text)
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
    -- Query: accounts_phone_key, and previous_phone (the number before a change) by a scan.
    SELECT array_agg(a.id ORDER BY a.id DESC) INTO ids
      FROM (SELECT id FROM accounts WHERE phone = v_phone OR previous_phone = v_phone ORDER BY id DESC LIMIT 21) a;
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
