-- منصة مقاولون — S-C1: a person's public profile, opened THROUGH a thing (an ad, a project, a goods listing, a chat thread, a rating,
-- a contractor's address) and never by an account id, with the same rating card and ratings list the person sees on their own page.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov (item 14): «any where the avatar of any user should be seen as a profile when pressed»; a FULL profile WITHOUT ANY
-- CONTACTS, reached through the ad, the project or the chat. Item 17: the account's own city NAME, for a customer and a contractor.
-- 12 Nov: «I want that the same rating to appear to the users main profile so other users can see it» — the combined card
-- {overall, project, property, good} and the three-kind list of S-R (GET /me/ratings), now for anybody's profile.
--
-- WHY DEFINERS. Row security keeps from a stranger exactly what this page must show: a property or goods rater's name (accounts_read
-- has a reviewer arm for `reviews` only, 0190), a deal's title (property_deals_party / listing_deals_party admit the two parties), a
-- project rating's project (engagements_party). So the page is three functions that publish named columns and nothing else, and each
-- resolves the person from the THING by the same set the thing's own public page serves:
--   property   properties_live   (GET /properties/:id reads it)        listing   listings_live   (GET /listings/:id)
--   request    request_shown     (GET /requests/:id; for anybody but the customer, requests_board admits what the view's WHERE does)
--   thread     the OTHER party of a conversation the caller is in, unless the pair blocked each other (chat_threads_open's rule)
--   review     the RATER of a live rating of any kind, about a live subject (the three read policies' public arm): the avatar on a row
--   contractor contractor_directory by slug, a profile its owner shows (contractor_profiles_read's owner_visible arm)
--   me         the caller (for «my page as others see it»; no live check, it is oneself)
-- and then only a LIVE account: a deleted or suspended person is not there through any door.
-- A miss of any kind is NULL, which the API answers 404, one body for every reason.
--
-- NEVER PUBLISHED: the account id, phone, email, WhatsApp, contact_phone, location, any legacy contact field, the raters' ids, the
-- deal ids. A rater is a name and a picture, and only while their account is not deleted (the own page's rule, ratings.ts).

-- Up Migration

CREATE FUNCTION profile_subject(p_door text, p_key text) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id  uuid;
  v_key uuid;
BEGIN
  IF p_door IS NULL OR p_key IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_door = 'me' THEN
    RETURN app_account_id();
  END IF;
  IF p_door = 'contractor' THEN
    SELECT d.id INTO v_id FROM contractor_directory d WHERE d.slug = p_key AND d.owner_visible;
  ELSE
    IF p_key !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      RETURN NULL;
    END IF;
    v_key := p_key::uuid;
    IF p_door = 'property' THEN
      SELECT l.owner_id INTO v_id FROM properties_live l WHERE l.id = v_key;
    ELSIF p_door = 'listing' THEN
      SELECT l.owner_id INTO v_id FROM listings_live l WHERE l.id = v_key;
    ELSIF p_door = 'request' THEN
      SELECT q.customer_id INTO v_id FROM request_shown q WHERE q.id = v_key;
    ELSIF p_door = 'thread' THEN
      SELECT CASE WHEN c.party_low = app_account_id() THEN c.party_high ELSE c.party_low END INTO v_id
        FROM conversations c
       WHERE c.id = v_key AND app_account_id() IN (c.party_low, c.party_high)
         AND NOT blocked_between(c.party_low, c.party_high);
    ELSIF p_door = 'review' THEN
      SELECT x.rater_id INTO v_id FROM (
        SELECT r.rater_id FROM reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
        UNION ALL
        SELECT r.rater_id FROM property_reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
        UNION ALL
        SELECT r.rater_id FROM listing_reviews r
         WHERE r.id = v_key AND r.deleted_at IS NULL AND account_is_live(r.subject_id)
      ) x LIMIT 1;
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  IF v_id IS NULL OR NOT account_is_live(v_id) THEN
    RETURN NULL;
  END IF;
  RETURN v_id;
END $$;
COMMENT ON FUNCTION profile_subject(text, text) IS
  'S-C1 (0427): the person a public profile is about, resolved from the THING it is opened through (property, listing, request, '
  'thread, review = the rater, contractor slug, me), each by the set that thing''s own public page serves; NULL for any miss and for '
  'a deleted or suspended account. Never granted to the app: public_profile and public_ratings call it.';
REVOKE ALL ON FUNCTION profile_subject(text, text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE HEADER AND THE CARD. kind: 'contractor' when the person has a profile in the directory (the same rule that lists them there),
-- else 'customer'; the slug only for a contractor (it is the address C2 already publishes). The counters are account_ratings' (0402,
-- 0413: kept by delta, never counted), zeros for a person never rated; core rounds them as GET /me does (ratings.ts).
CREATE FUNCTION public_profile(p_door text, p_key text)
RETURNS TABLE (name text, image_url text, kind text, city text, joined_on text, verified boolean, nafath_verified boolean,
               contractor_slug text, project_count integer, project_sum numeric, property_count integer, property_sum numeric,
               good_count integer, good_sum numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nullif(app_trim(a.name), ''), nullif(app_trim(a.image_url), ''),
         CASE WHEN d.id IS NULL THEN 'customer' ELSE 'contractor' END,
         c.name_ar,
         to_char(a.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD'),
         a.verification_status = 'verified', a.nafath_verified_at IS NOT NULL,
         CASE WHEN d.id IS NOT NULL THEN a.slug END,
         coalesce(r.project_count, 0), coalesce(r.project_sum, 0),
         coalesce(r.property_count, 0), coalesce(r.property_sum, 0),
         coalesce(r.good_count, 0), coalesce(r.good_sum, 0)
    FROM (SELECT profile_subject(p_door, p_key) AS id) s
    JOIN accounts a ON a.id = s.id
    LEFT JOIN cities c ON c.id = a.city_id
    LEFT JOIN contractor_directory d ON d.id = a.id AND d.owner_visible
    LEFT JOIN account_ratings r ON r.account_id = a.id
$$;
COMMENT ON FUNCTION public_profile(text, text) IS
  'S-C1 (0427; owner items 14 and 17, 10 Nov; 12 Nov «the same rating ... so other users can see it»): a person''s public header '
  '(name, picture, kind, city name, joined date, the two verified flags, a contractor''s slug) and their rating counters, through '
  'profile_subject''s doors. No row for a miss. Never an id or any contact.';
REVOKE ALL ON FUNCTION public_profile(text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION public_profile(text, text) TO mokawlon_app;

-- THE LIST: the ratings the person RECEIVED, the three kinds of ratings.ts's myRatings with the person in place of the caller, each
-- branch bounded on its own subject index (reviews_subject 0325, property_reviews_subject 0410, listing_reviews_subject 0426) and
-- merged, newest first, keyset (written_at, id). p_kind narrows to one kind (NULL: all three). At most 21 rows (a page of 20 and one
-- more to know there is a next). A rater is named and pictured while their account is not deleted.
CREATE FUNCTION public_ratings(p_door text, p_key text, p_kind text, p_before_at timestamptz, p_before_id uuid, p_limit integer)
RETURNS TABLE (kind text, id uuid, thing_id uuid, title text, rate numeric, body text, written_at timestamptz, reply text,
               replied_at timestamptz, rater_live boolean, rater_name text, rater_image text, sort_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH s AS (SELECT profile_subject(p_door, p_key) AS id),
       n AS (SELECT least(greatest(coalesce(p_limit, 1), 1), 21) AS lim)
  SELECT x.* FROM (
    (SELECT 'project'::text AS kind, r.id, e.request_id AS thing_id, nullif(app_trim(pt.label), '') AS title,
            r.rate, r.body, r.written_at, r.reply, r.replied_at,
            a.id IS NOT NULL AND a.deleted_at IS NULL AS rater_live,
            nullif(app_trim(a.name), '') AS rater_name, nullif(app_trim(a.image_url), '') AS rater_image, r.written_at::text AS sort_key
       FROM reviews r
       LEFT JOIN engagements e ON e.id = r.engagement_id
       LEFT JOIN requests q ON q.id = e.request_id
       LEFT JOIN project_types pt ON pt.key = q.project_type_key
       LEFT JOIN accounts a ON a.id = r.rater_id
      WHERE r.subject_id = (SELECT s.id FROM s) AND r.deleted_at IS NULL
        AND (p_kind IS NULL OR p_kind = 'project')
        AND (p_before_at IS NULL OR (r.written_at, r.id) < (p_before_at, p_before_id))
      ORDER BY r.written_at DESC, r.id DESC
      LIMIT (SELECT n.lim FROM n))
    UNION ALL
    (SELECT 'property'::text, p.id, p.property_id, nullif(app_trim(d.property_title), ''),
            p.rate, p.body, p.written_at, p.reply, p.replied_at,
            a.id IS NOT NULL AND a.deleted_at IS NULL,
            nullif(app_trim(a.name), ''), nullif(app_trim(a.image_url), ''), p.written_at::text
       FROM property_reviews p
       LEFT JOIN property_deals d ON d.id = p.deal_id
       LEFT JOIN accounts a ON a.id = p.rater_id
      WHERE p.subject_id = (SELECT s.id FROM s) AND p.deleted_at IS NULL
        AND (p_kind IS NULL OR p_kind = 'property')
        AND (p_before_at IS NULL OR (p.written_at, p.id) < (p_before_at, p_before_id))
      ORDER BY p.written_at DESC, p.id DESC
      LIMIT (SELECT n.lim FROM n))
    UNION ALL
    (SELECT 'good'::text, g.id, g.listing_id, nullif(app_trim(d.listing_title), ''),
            g.rate, g.body, g.written_at, g.reply, g.replied_at,
            a.id IS NOT NULL AND a.deleted_at IS NULL,
            nullif(app_trim(a.name), ''), nullif(app_trim(a.image_url), ''), g.written_at::text
       FROM listing_reviews g
       LEFT JOIN listing_deals d ON d.id = g.deal_id
       LEFT JOIN accounts a ON a.id = g.rater_id
      WHERE g.subject_id = (SELECT s.id FROM s) AND g.deleted_at IS NULL
        AND (p_kind IS NULL OR p_kind = 'good')
        AND (p_before_at IS NULL OR (g.written_at, g.id) < (p_before_at, p_before_id))
      ORDER BY g.written_at DESC, g.id DESC
      LIMIT (SELECT n.lim FROM n))
  ) x
  ORDER BY x.written_at DESC, x.id DESC
  LIMIT (SELECT n.lim FROM n)
$$;
COMMENT ON FUNCTION public_ratings(text, text, text, timestamptz, uuid, integer) IS
  'S-C1 (0427): the live ratings a person received, project / property / good, newest first, keyset (written_at, id), at most 21, '
  'through profile_subject''s doors: the thing''s id and title, the stars, the words, the person''s reply, and the rater''s name and '
  'picture while their account is not deleted. Never a rater''s or a deal''s id. Empty for a miss.';
REVOKE ALL ON FUNCTION public_ratings(text, text, text, timestamptz, uuid, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION public_ratings(text, text, text, timestamptz, uuid, integer) TO mokawlon_app;
