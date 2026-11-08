-- منصة مقاولون — G2: a project's page shows its customer's rating, the stars contractors gave them as a customer.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 6 Nov, first-hand: the old app's lost features come back, "Yes, all of them"; G2, the customer's star rating
-- on a request page, is shown to "Everyone", signed in or not, as the old app's ReputationBadge on
-- full_asked_service_page showed it. The old app read it off the poster's own document; here it is the reviews
-- contractors wrote of that account AS A CUSTOMER — on a hire where the account was the customer — and live
-- (`deleted_at IS NULL`, the contractor aggregate's rule, 0070). A review an account received as a contractor is the
-- contractor rating, already public on its profile, and is not counted here.
--
-- COMPUTED, NOT STORED, by the owner's decision of 23 September (0272): a customer's reviews "feed no cache and no
-- rank"; the stored rating is the contractors' alone. The read is one customer's live reviews on the partial index
-- `reviews_subject` (subject_id … WHERE deleted_at IS NULL) and each one's hire by its key — a handful of rows, once per
-- project page.
--
-- THE DOOR, request_poster_rating(request): the average (two places; the page shows one) and the count, for the
-- customer behind that project — never who they are. A definer because a guest cannot read the hires the rating is
-- filtered by. It answers by the project, not the account, so it is not a lookup of any account's rating by id; D2
-- (core's requestById) calls it only for a project its caller may already see. Unrated: no average, a count of 0.
--
-- WHAT IT DISCLOSES BEYOND THE STARS, said so it is a decision and not an accident: one customer's projects all carry
-- the same rating and count, so a reader comparing pages can guess which projects share a customer — the linkage
-- core's requests.ts keeps `customer_id` off every response to avoid. The owner chose "Everyone" for the rating; the
-- id stays withheld, and the pair is coarse (one decimal on the page, and a count).

-- Up Migration

CREATE FUNCTION request_poster_rating(p_request uuid, OUT average numeric, OUT ratings integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT round(avg(v.rate), 2), count(v.rate)::int
    FROM requests q
    LEFT JOIN LATERAL (
      SELECT rv.rate
        FROM reviews rv
        JOIN engagements e ON e.id = rv.engagement_id AND e.customer_id = rv.subject_id
       WHERE rv.subject_id = q.customer_id AND rv.deleted_at IS NULL) v ON true
   WHERE q.id = p_request
$$;
COMMENT ON FUNCTION request_poster_rating(uuid) IS
  'G2 (0382; owner, 6 Nov: shown to "Everyone"): the average and count of the live reviews a project''s customer received '
  'as a customer — computed, never stored (0272). Never the customer''s id. D2 calls it for a project its caller may see.';
REVOKE ALL ON FUNCTION request_poster_rating(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_poster_rating(uuid) TO mokawlon_app;
