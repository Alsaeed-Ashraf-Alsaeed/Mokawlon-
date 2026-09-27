-- منصة مقاولون — a project's description is for contractors (H5-0a).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner's answer AM (12 September): a project's description is visible to a signed-in contractor
-- and not to search engines. The note filed beside the answer reads it precisely: the PAGE stays public
-- and indexed with its trades, city, budget and date, and only the DESCRIPTION is gated. A crawler is
-- signed out by definition, so "not to search engines" follows from the gate and needs no second
-- mechanism — nothing leaves the sitemap and nothing is marked noindex.
--
-- THE BOARD VIEW DECIDES, not a route. `request_board` is what D1, D2 and the website's project pages
-- read, so the gate is a column of the view and every reader inherits it: the website's server code
-- calls core in-process as nobody, the API calls it as the signed-in caller, and neither has a flag to
-- forget. The answer is for WHOEVER THE TRANSACTION SAYS IS ASKING (`app_account_id()`), so a
-- transaction that names nobody — the default of every pooled connection — reads none.
--
-- Who reads it:
--   * a contractor — an account with a `contractor_profiles` row, the test every contractor-only door
--     already makes (0222, 0237, 0283). A suspended or deleted one does not get this far: `withActor`
--     refuses a sign-in whose account is either (0221) before the read runs.
--   * the project's own customer — a person reads what they wrote, on the public page as in «طلباتي».
-- Everyone else reads NULL: a visitor, a search engine, a signed-in customer browsing other people's
-- projects, and the reporting login — which reads `requests` itself and is not narrowed by this.
--
-- THREE COLUMNS, because the description is in this view three times:
--   details  the text itself.
--   search   `ar_fold(details)` as a tsvector — the same words in another shape. Gating `details`
--            alone would close the visible half and keep the payload, and a guest who could filter on
--            it could ask the description yes-or-no questions a word at a time.
--   specs    the form's answers. Most are numbers, choices and yes-or-no, bounded by the catalogue, and
--            they stay public: they are what a contractor sizes a job by. Six of the project
--            catalogue's 93 questions take free text («ملاحظات على الوصول», «موعد نهائي ملزم (إن وجد)»,
--            «النقل من», «النقل إلى», …), and a phone typed there is a phone typed into the description.
--            A reader gets the answers whole; anyone else gets only the keys the catalogue declares, and
--            declares as something other than text — an ALLOWLIST, so a key nobody declared is dropped
--            rather than kept for want of a rule naming it. Core's `filterRequestSpecs` still composes
--            the answers per project type after this; the view narrows what reaches it.
--
-- NOT GATED, deliberately: the photographs, the trades, the place, the budget, the dates and the
-- counts. AM named the description, and the photographs were public on Firebase and on the new
-- website alike.
--
-- CREATE OR REPLACE may only append columns and may not change a type, so the list below is 0160's, in
-- 0160's order: each gated column keeps its name, position and type, and a non-reader gets NULL (for
-- `specs`, the narrowed object) where the value was. `WITH (security_invoker = true)` is restated —
-- a replace without it makes the view run as its owner and bypass every policy beneath it.

-- Up Migration

-- True when the transaction's caller may read this project's description: its customer, or any
-- contractor. INVOKER, on purpose: it reads the caller's OWN `contractor_profiles` row, which the
-- own-row policy shows them, and a caller who names no account matches nothing at all.
CREATE FUNCTION request_details_visible(p_customer uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT app_account_id() IS NOT NULL
     AND (p_customer = app_account_id()
          OR EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = app_account_id()))
$$;

-- A project's answers without the free text: the keys the project catalogue declares, where no
-- declaration of that key is `text`. `specs` is CHECKed to be an object (0040); the guard is for a
-- caller that passes anything else, which gets an empty object rather than an error.
CREATE FUNCTION request_specs_without_text(p_specs jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_specs) = 'object' THEN p_specs ELSE '{}'::jsonb END) e
   WHERE EXISTS (SELECT 1 FROM spec_fields f WHERE f.catalogue = 'project' AND f.key = e.key)
     AND NOT EXISTS (SELECT 1 FROM spec_fields f
                      WHERE f.catalogue = 'project' AND f.key = e.key AND f.kind = 'text')
$$;

-- The event trigger took both from PUBLIC and from the reporting login. The app and the worker keep
-- the default grant; the reporting login reads this view (0040's grant) and a view calls its functions
-- as the caller, so without its own grant every SELECT it made here would be refused.
GRANT EXECUTE ON FUNCTION request_details_visible(uuid), request_specs_without_text(jsonb) TO mokawlon_ro;

CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug,
         CASE WHEN request_details_visible(r.customer_id) THEN r.details END AS details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent,
         CASE WHEN request_details_visible(r.customer_id) THEN r.specs
              ELSE request_specs_without_text(r.specs) END AS specs,
         r.applications_count, r.published_at,
         CASE WHEN request_details_visible(r.customer_id) THEN r.search END AS search,
         r.customer_id,
         coalesce(v.views, 0) AS views
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL;
