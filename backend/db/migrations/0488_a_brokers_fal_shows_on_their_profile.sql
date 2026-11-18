-- منصة مقاولون — «مرخّص من فال» on a person's public profile and on the chat card that names them.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 18 Nov 2026, first-hand: «yes» to showing the account's FAL badge on the person's profile and chat card, not only on
-- their property adverts. The badge is the account's FAL verified at الهيئة العامة للعقار and current, the one question
-- account_fal_current (0484) answers for the board, the create's rule and the switch-on guard: it goes when the FAL ends and
-- comes back on its renewal. A BADGE, never the number (the 13 Nov rule stands: no licence number to a viewer).
--
-- public_profile (0427) is the one door both read: the profile page (core profiles.ts) and the chat card's person (core chat.ts,
-- through the 'thread' door). It gains one column, last, so every reader that names its columns (the property, listing and request
-- pages, the projects board's poster picture) reads what it read before. A RETURNS TABLE cannot change in place, so the function is
-- dropped and made again, with the same body, the same comment's rule (never an id or any contact) and the same grants.
DROP FUNCTION public_profile(text, text);

CREATE FUNCTION public_profile(p_door text, p_key text)
RETURNS TABLE (name text, image_url text, kind text, city text, joined_on text, verified boolean, nafath_verified boolean,
               contractor_slug text, project_count integer, project_sum numeric, property_count integer, property_sum numeric,
               good_count integer, good_sum numeric, fal_verified boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nullif(app_trim(a.name), ''), nullif(app_trim(a.image_url), ''),
         CASE WHEN d.id IS NULL THEN 'customer' ELSE 'contractor' END,
         c.name_ar,
         to_char(a.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD'),
         a.verification_status = 'verified', a.nafath_verified_at IS NOT NULL,
         CASE WHEN d.id IS NOT NULL THEN a.slug END,
         coalesce(r.project_count, 0), coalesce(r.project_sum, 0),
         coalesce(r.property_count, 0), coalesce(r.property_sum, 0),
         coalesce(r.good_count, 0), coalesce(r.good_sum, 0),
         account_fal_current(a.id)
    FROM (SELECT profile_subject(p_door, p_key) AS id) s
    JOIN accounts a ON a.id = s.id
    LEFT JOIN cities c ON c.id = a.city_id
    LEFT JOIN contractor_directory d ON d.id = a.id AND d.owner_visible
    LEFT JOIN account_ratings r ON r.account_id = a.id
$$;
COMMENT ON FUNCTION public_profile(text, text) IS
  'S-C1 (0427; owner items 14 and 17, 10 Nov; 12 Nov «the same rating ... so other users can see it»): a person''s public header '
  '(name, picture, kind, city name, joined date, the two verified flags, a contractor''s slug) and their rating counters, through '
  'profile_subject''s doors; 0488 (owner, 18 Nov: «yes»): and whether their FAL is current (account_fal_current), a badge only. '
  'No row for a miss. Never an id, any contact or any licence number.';
REVOKE ALL ON FUNCTION public_profile(text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION public_profile(text, text) TO mokawlon_app;
