-- منصة مقاولون — a project's description is public, and reaches search engines (OC-2).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 29 September 2026 (docs/YOUR-STEPS.md):
--   * "it should be in the search engin", which reverses AM (12 September) — the decision 0305 built;
--   * asked about the phone numbers customers type into a description: publish every description as
--     typed.
--
-- WHAT CHANGES. 0305 gated three of the board's columns on `request_details_visible(customer)`: the
-- description, the search vector folded from it, and the form's free-text answers inside `specs`.
-- All three now go to every reader of `request_board`, in the same places and with the same types.
-- The two functions the gate was made of are dropped: a gate kept with no caller is a sentence
-- nobody can check. Core's two base-table readers, D2's party read and D19, stop asking it in the
-- same change.
--
-- WHAT DOES NOT CHANGE:
--   * 0306's rule that only a contractor may quote (`trg_applications_gate`, D13's
--     `not_a_contractor`). 0305 was its occasion, not its reason: a quote is a contractor's.
--   * The address. 0306 mints it from the trade and the city, never the description, and it stays
--     that way so a project's link does not change with its text.
--   * The photographs, the place, the budget, the dates and the counts: public before and after.
--
-- A phone number in a description now reaches a visitor, a search engine and any scraper. That was
-- put to the owner as its own question and answered "publish as typed"; it is recorded there.
--
-- CREATE OR REPLACE keeps each column's name, position and type (the list is 0310's).
-- `WITH (security_invoker = true)` is restated because a replace without it makes the view run as
-- its owner, bypassing every policy beneath it.

CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL;

DROP FUNCTION request_specs_without_text(jsonb);
DROP FUNCTION request_details_visible(uuid);
