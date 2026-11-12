-- منصة مقاولون — S-C2: a person's public profile lists what they publish — their live property ads, their live goods listings and
-- their projects — through the same doors as S-C1 (0427), each item the very card its public board serves.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov (item 14): «any where the avatar of any user should be seen as a profile when pressed», a FULL profile WITHOUT ANY
-- CONTACTS. S-C1 gave the header, the rating card and the ratings; this gives the rest of a full profile: what the person publishes.
--
-- WHY A DEFINER. The person is resolved by profile_subject (0427), which is not granted to the app, so the app never holds an account
-- id. This function publishes the ids of the person's items and nothing else of theirs; core (profiles.ts) then reads each card AS THE
-- CALLER from the board's own view (saved-cards.ts), so an item the caller's board would not show is not shown here either.
--
-- THE SETS, each the set its board and its public page serve:
--   property  properties_live (approved, active, available or reserved, not deleted, not expired, licensed, owner_visible)
--   listing   listings_live   (approved, active, owner_visible, available or reserved, not deleted, not expired)
--   request   request_shown   (open, closed, in progress or completed; not deleted; owner_visible) and published: the board's
--             sort key is published_at, and a project never published was never on a board.
-- A caller who BLOCKED the person gets an empty list, as the boards hide a blocked owner's items from the one who blocked (0207's
-- clause, properties.ts / listings.ts / requests.ts); a guest blocks nobody. Newest first, keyset (posted_at or published_at, id), at
-- most 21 rows (a page of 15 and one more to know there is a next, with room for the page to grow to 20).

-- Up Migration

-- The projects list: one customer's published projects, newest first. requests_customer (0319) is on posted_at, the board's sort is
-- published_at; this one serves public_items' request branch and nothing else.
CREATE INDEX requests_customer_published ON requests (customer_id, published_at DESC, id DESC)
  WHERE deleted_at IS NULL AND published_at IS NOT NULL;

-- properties_owner and listings_owner (0321: owner_id, posted_at DESC, id DESC) serve the other two branches.
CREATE FUNCTION public_items(p_door text, p_key text, p_list text, p_before_at timestamptz, p_before_id uuid, p_limit integer)
RETURNS TABLE (id uuid, sort_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH s AS (SELECT profile_subject(p_door, p_key) AS id),
       v AS (SELECT s.id FROM s
              WHERE s.id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = s.id)),
       n AS (SELECT least(greatest(coalesce(p_limit, 1), 1), 21) AS lim)
  (SELECT p.id, p.posted_at::text FROM properties_live p
    WHERE p_list = 'property' AND p.owner_id = (SELECT v.id FROM v)
      AND (p_before_at IS NULL OR (p.posted_at, p.id) < (p_before_at, p_before_id))
    ORDER BY p.posted_at DESC, p.id DESC
    LIMIT (SELECT n.lim FROM n))
  UNION ALL
  (SELECT l.id, l.posted_at::text FROM listings_live l
    WHERE p_list = 'listing' AND l.owner_id = (SELECT v.id FROM v)
      AND (p_before_at IS NULL OR (l.posted_at, l.id) < (p_before_at, p_before_id))
    ORDER BY l.posted_at DESC, l.id DESC
    LIMIT (SELECT n.lim FROM n))
  UNION ALL
  (SELECT b.id, b.published_at::text FROM request_shown b
    WHERE p_list = 'request' AND b.customer_id = (SELECT v.id FROM v) AND b.published_at IS NOT NULL
      AND (p_before_at IS NULL OR (b.published_at, b.id) < (p_before_at, p_before_id))
    ORDER BY b.published_at DESC, b.id DESC
    LIMIT (SELECT n.lim FROM n))
$$;
COMMENT ON FUNCTION public_items(text, text, text, timestamptz, uuid, integer) IS
  'S-C2 (0429; owner item 14, 10 Nov: a full profile): the ids of a person''s live property ads (p_list ''property''), live goods '
  'listings (''listing'') or published projects (''request''), newest first, keyset, at most 21, through profile_subject''s doors; '
  'empty when the caller blocked the person, and for a miss. Only ids and the sort key: core reads each card as the caller.';
REVOKE ALL ON FUNCTION public_items(text, text, text, timestamptz, uuid, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION public_items(text, text, text, timestamptz, uuid, integer) TO mokawlon_app;
