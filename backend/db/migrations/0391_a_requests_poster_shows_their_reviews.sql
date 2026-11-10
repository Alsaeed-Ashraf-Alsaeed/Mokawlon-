-- منصة مقاولون — G2, the comments: a project's page lists its customer's ratings as a customer, each a rate and a comment.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 9 Nov, first-hand to main2 (owner-answers-2026-11-09 items 15 and 17): the ratings a customer received
-- "should appear too so contractors see them", and asked whether that meant the reviews themselves on the project page,
-- "a, with a comment of course so the rating is a rate and comment". 0382/0383 put the average and the count there;
-- this is the list behind them.
--
-- THE DOOR, request_poster_reviews(project, before_at, before_id, limit): the live reviews the project's customer received
-- AS A CUSTOMER, by 0383's rule word for word — on a hire where they were the customer, or, from the old app, a legacy
-- review with no hire on an account that signed up as a customer — newest first, keyset on (written_at, id). Each row is
-- the rate, the comment, the customer's own reply (the right of reply the review carries, as C3 sends a contractor's),
-- when, whether it came from the old app, and the id and `::text` key the caller mints its cursor from (core's
-- cursor.ts; the id is not sent on).
--
-- A definer for 0382's reason: the "as a customer" rule reads the hire, which a guest cannot. It answers by the project,
-- never by an account, and core calls it only through `request_shown` read as the caller, as D2 calls
-- request_poster_rating, so it answers for no project its caller may not open.
--
-- WHAT IT DISCLOSES, said so it is a decision and not an accident. The reviewer is not returned, neither name nor id:
-- the owner's words are "a rate and comment", and a contractor's name on a customer's project would say whom that
-- customer hired, on a page that withholds who the customer is. The comment itself is the reviewer's text and may name
-- anything; it is already public on the feed (`reviews_read`: any live subject's live review). Every project of one
-- customer lists the same reviews, so a reader comparing pages can tell which share a customer; 0382 made that pair
-- linkable already, and the text makes it surer. A contractor posts no project (0369), so a customer's list is not
-- the review list of any contractor profile, except for an account that became a contractor after posting, whose
-- old reviews C3 lists as it lists every live review of its subject.
--
-- READ COST, MEASURED (EXPLAIN ANALYZE, BUFFERS, as the definer runs it, on a rolled-back fixture of one customer with
-- 3,000 reviews among 33,000, and 60,000 customer accounts): the customer's id by the project's key, once, and the old
-- app's role by the account's key, once — two InitPlans, so the index scan binds the customer as a constant and walks
-- `reviews_subject` (subject_id, written_at DESC, id DESC) WHERE deleted_at IS NULL in order, stopping at the limit; each
-- review's hire by its key. 10 buffers, 0.07 ms for D2's four; a deep page the same.
--
-- AND THE AVERAGE, RESTATED IN THE SAME SHAPE. 0383 asked the old app's role as `EXISTS (… accounts a WHERE a.id =
-- rv.subject_id …)`, correlated per review, and the planner hashed it: a seq scan of EVERY customer account, then of every
-- review, on every project page (10.5 ms on that fixture, and growing with both tables). The first draft of this list
-- copied it and paid the same (7.9 ms). The role is the one customer's, so it is asked once. request_poster_rating keeps
-- 0383's rule and answer word for word — (NULL, 0) for an unrated customer and for a project that does not exist, as
-- schema-audit's OPEN_BY_DESIGN says — read as the list reads.
--
-- The limit is clamped to 1..51 here (core asks for its page plus one), so no caller can ask for the whole list at once.

-- Up Migration

CREATE FUNCTION request_poster_reviews(p_request uuid, p_before_at timestamptz, p_before_id uuid, p_limit integer)
RETURNS TABLE (id uuid, rate numeric, body text, reply text, replied_at timestamptz, written_at timestamptz,
               legacy boolean, sort_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT rv.id, rv.rate, rv.body, rv.reply, rv.replied_at, rv.written_at, rv.legacy, rv.written_at::text
    FROM reviews rv
    LEFT JOIN engagements e ON e.id = rv.engagement_id
   WHERE rv.subject_id = (SELECT q.customer_id FROM requests q WHERE q.id = p_request)
     AND rv.deleted_at IS NULL
     AND (e.customer_id = rv.subject_id
          OR (rv.engagement_id IS NULL AND rv.legacy
              AND (SELECT a.signed_up_as = 'customer' FROM requests q JOIN accounts a ON a.id = q.customer_id
                    WHERE q.id = p_request)))
     AND (p_before_at IS NULL OR (rv.written_at, rv.id) < (p_before_at, p_before_id))
   ORDER BY rv.written_at DESC, rv.id DESC
   LIMIT least(greatest(coalesce(p_limit, 1), 1), 51)
$$;
COMMENT ON FUNCTION request_poster_reviews(uuid, timestamptz, uuid, integer) IS
  'G2''s list (0391; owner, 9 Nov, items 15 and 17: "a rate and comment"): the live reviews a project''s customer received '
  'as a customer, by request_poster_rating''s rule (0383), newest first, keyset (written_at, id), at most 51. Never the '
  'reviewer or the customer. Core calls it through request_shown as the caller, for a project its caller may open.';
REVOKE ALL ON FUNCTION request_poster_reviews(uuid, timestamptz, uuid, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_poster_reviews(uuid, timestamptz, uuid, integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION request_poster_rating(p_request uuid, OUT average numeric, OUT ratings integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT round(avg(rv.rate), 2), count(rv.rate)::int
    FROM reviews rv
    LEFT JOIN engagements e ON e.id = rv.engagement_id
   WHERE rv.subject_id = (SELECT q.customer_id FROM requests q WHERE q.id = p_request)
     AND rv.deleted_at IS NULL
     AND (e.customer_id = rv.subject_id
          OR (rv.engagement_id IS NULL AND rv.legacy
              AND (SELECT a.signed_up_as = 'customer' FROM requests q JOIN accounts a ON a.id = q.customer_id
                    WHERE q.id = p_request)))
$$;
COMMENT ON FUNCTION request_poster_rating(uuid) IS
  'G2 (0382, 0383; owner, 6 Nov: shown to "Everyone"): the average and count of the live reviews a project''s customer '
  'received as a customer: on a hire where they were the customer, or, from the old app, on an account that signed up '
  'as a customer. Computed, never stored (0272); the role asked once (0391). Never the customer''s id. D2 calls it for '
  'a project its caller may see.';
REVOKE ALL ON FUNCTION request_poster_rating(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_poster_rating(uuid) TO mokawlon_app;
