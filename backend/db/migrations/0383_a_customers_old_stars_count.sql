-- منصة مقاولون — G2, the old stars: the reviews a customer received in the old app count in their rating as a customer.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0382 took a review as one of the customer's AS A CUSTOMER by its hire: the engagement it was written on, with the
-- account as that hire's customer. A review loaded from the old app has no hire: the ETL's reviews loader writes it
-- `legacy`, with no `engagement_id` ("no engagement exists to attach to"). So 0382's inner join dropped every one of
-- them, and a customer whose stars all came from the old app read «لا يوجد تقييم بعد» on the very row meant to bring
-- those stars back (the owner, 6 Nov, first-hand: the old app's lost features come back, "Yes, all of them"). The old
-- app's number, commulativeRating, was the average of exactly these documents (backend/functions' onReviewWritten).
--
-- In the old app an account was one role or the other, and a review on its document was a review of it in that role.
-- The loader keeps which as `accounts.signed_up_as` (wasCustomer === false → contractor, otherwise customer), written
-- once and changed by nothing since. So a review with no hire — which `reviews_check1` makes a legacy one — counts here
-- when its subject signed up as a customer. One received by an account that signed up as a contractor is that
-- contractor's rating, already public on its profile, and still does not count here. A review on a hire is decided by
-- the hire, as 0382 decided it.
--
-- Same door, the same answer, the same rule for live (`deleted_at IS NULL`); restated whole, with its grants. The read
-- is still one customer's live reviews on `reviews_subject`, each one's hire by its key, and the customer's own
-- account row by its key.

-- Up Migration

CREATE OR REPLACE FUNCTION request_poster_rating(p_request uuid, OUT average numeric, OUT ratings integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT round(avg(v.rate), 2), count(v.rate)::int
    FROM requests q
    LEFT JOIN LATERAL (
      SELECT rv.rate
        FROM reviews rv
        LEFT JOIN engagements e ON e.id = rv.engagement_id
       WHERE rv.subject_id = q.customer_id AND rv.deleted_at IS NULL
         AND (e.customer_id = rv.subject_id
              OR (rv.engagement_id IS NULL AND rv.legacy
                  AND EXISTS (SELECT 1 FROM accounts a WHERE a.id = rv.subject_id AND a.signed_up_as = 'customer')))) v ON true
   WHERE q.id = p_request
$$;
COMMENT ON FUNCTION request_poster_rating(uuid) IS
  'G2 (0382, 0383; owner, 6 Nov: shown to "Everyone"): the average and count of the live reviews a project''s customer '
  'received as a customer: on a hire where they were the customer, or, from the old app, on an account that signed up '
  'as a customer. Computed, never stored (0272). Never the customer''s id. D2 calls it for a project its caller may see.';
REVOKE ALL ON FUNCTION request_poster_rating(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_poster_rating(uuid) TO mokawlon_app;
