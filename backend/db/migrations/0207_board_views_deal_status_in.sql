-- منصة مقاولون — the two boards name the deal statuses they show, rather than the one they hide.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `properties_live` filtered `deal_status <> 'closed'` and `listings_live`
-- `deal_status <> 'sold'`. Under row security the planner estimates a `<>` on a
-- column whose statistics it may not read from the distinct count alone, and when
-- that column holds ONE value in pg_stats it estimates no rows — so the app role,
-- and only the app role, drops the ordered board index and scans the whole offer
-- group with `account_is_live` on every row. `mokawlon-3e` measured it: listings all
-- `available`, as the app, 52,023 buffers; the same listings with three statuses,
-- an ordered scan of 449. One value in the column is exactly what a first load with
-- no closed or reserved advert looks like, which is the moment the boards go live.
--
-- An equality list is estimated through `=`, which the planner can use: on the same
-- one-valued data, `IN ('available', 'reserved')` gave an ordered scan on
-- properties_board at 563 buffers (3e). A stored boolean measured the same and
-- costs a table rewrite, grants and a trigger exemption per board; this is a view
-- replacement and nothing else.
--
-- ## What it changes, and what it does not
--
-- THE ROW SET IS UNCHANGED TODAY. Each enum holds exactly three values:
--   property_deal_status  available, reserved — shown;  closed — hidden
--   listing_deal_status   available, reserved — shown;  sold   — hidden
-- and `deal_status` is NOT NULL on both tables, so the list and the `<>` admit the
-- same rows. What differs is a value added LATER: `<>` would show it, the list hides
-- it. That errs toward hiding, and the test pins the enum to these literals, so an
-- `ALTER TYPE … ADD VALUE` fails until somebody decides which side it belongs on.
--
-- The column lists, the other conditions and the grants are the views' current ones
-- (0204 for properties, 0198 for listings), and `security_invoker` is restated on
-- both: a replace without it silently drops row security through the view.

CREATE OR REPLACE VIEW properties_live WITH (security_invoker = true) AS
  SELECT p.id, p.owner_id, p.slug, p.title, p.description, p.contact_phone,
         p.advertiser_role, p.property_type, p.offer_type, p.offer_group,
         p.city_id, p.region_id, p.district_id, p.district_raw, p.location,
         p.location_url, p.national_address, p.area, p.price, p.price_negotiable,
         p.specs, p.ad_license_number, p.ad_license_expiry, p.fal_license_number,
         p.extra_license_number, p.has_disputes, p.rights_notes, p.status,
         p.deal_status, p.is_active,
         p.posted_at, p.legacy_date_text, p.expires_at, p.updated_at, p.deleted_at,
         p.licence_retired_at, p.licence_retired_expiry,
         p.rooms, p.bedrooms, p.bathrooms, p.floors
    FROM properties p
   WHERE p.status = 'approved'
     AND p.is_active
     AND p.deal_status IN ('available', 'reserved')
     AND p.deleted_at IS NULL
     AND (p.expires_at IS NULL OR p.expires_at > now())
     -- Strictly after Riyadh's today: `>` is deliberate, see 0080.
     AND (p.offer_group = 'wanted'
          OR (p.ad_license_expiry IS NOT NULL
              AND p.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
     AND p.owner_visible;

CREATE OR REPLACE VIEW listings_live WITH (security_invoker = true) AS
  SELECT l.id, l.owner_id, l.slug, l.migrated, l.contact_phone, l.title, l.description,
         l.category_key, l.offer_type, l.offer_group, l.was_large_equipment,
         l.condition, l.brand, l.model, l.quantity, l.unit_key, l.unit_raw,
         l.min_order, l.price, l.price_unit, l.price_negotiable, l.price_text,
         l.vat_included, l.city_id, l.region_id, l.district_id, l.district_raw,
         l.location, l.location_url, l.delivery_scope, l.delivery_available,
         l.specs, l.status, l.deal_status,
         l.is_active, l.posted_at, l.legacy_date_text, l.expires_at, l.updated_at,
         l.deleted_at,
         l.brand_folded
    FROM listings l
   WHERE l.status = 'approved'
     AND l.is_active
     AND l.owner_visible
     AND l.deal_status IN ('available', 'reserved')
     AND l.deleted_at IS NULL
     AND (l.expires_at IS NULL OR l.expires_at > now());
