-- Up Migration
-- منصة مقاولون — 0518: a LIVE sponsored advert names the person who published it, by their display name and by nothing else.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 25 Nov 2026, first-hand (pathwalk item 37, «1-a»): a sponsored ad shows the advertiser's REAL display name everywhere. Until now
-- the public advert (I1, the strip; I2, the page) named nobody — «no publisher card, only the number typed» (the owner's answer BC), and since
-- 10 Nov no number either — so the home card read «أحد المستخدمين», and the asker's chat header, opened from the page, had no name to carry.
-- That answer is overridden for the NAME and for the name alone.
--
-- WHY A DEFINER AND NOT A JOIN. `accounts_read` (0190) shows a stranger an account only through the doors that publish it (a directory
-- profile, a rating, a chat), and an advert's publisher is in none of them, so the app role cannot read the name the way the view reads
-- the advert. This function is the one more door, the narrowest one: it takes the ADVERT's id, answers only when that advert is in
-- `sponsored_ads_live` (approved, switched on, in its run, its owner neither deleted nor suspended: the strip's own definition, read through
-- the view and not restated), and returns ONE text, the account's display name trimmed, NULL when the account set none. It takes no account
-- id and returns none, so it cannot be asked about a person, only about what an advert already says, and a paused, ended, pending or taken-down
-- advert answers NULL as it answers nothing anywhere else.
--
-- NEVER PUBLISHED, then or now: the account id (`publisher_id` stays out of the strip's and the page's columns, as 0100's note says), the phone,
-- the advert's typed number, the picture, the city, the ratings. The picture is a separate decision the owner did not take.
--
-- NO INDEX: a primary-key lookup on the advert and one on its publisher, once per card the strip returns (at most 12, `STRIP_MAX`).

CREATE FUNCTION ad_publisher_name(p_ad uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nullif(app_trim(p.name), '')
    FROM sponsored_ads_live l
    JOIN accounts p ON p.id = l.publisher_id
   WHERE l.id = p_ad
$$;
COMMENT ON FUNCTION ad_publisher_name(uuid) IS
  '0518 (owner, 25 Nov 2026, item 37: the advertiser''s real display name on every ad surface): the display name of the person who published '
  'the LIVE advert p_ad (sponsored_ads_live, so a paused, ended, pending, rejected, withdrawn or taken-down advert, and one whose publisher is '
  'deleted or suspended, answer NULL), trimmed, NULL for an account with no name. Takes the advert, never an account; returns the name, never '
  'an id, a phone, a picture or anything else of the person.';
REVOKE ALL ON FUNCTION ad_publisher_name(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_publisher_name(uuid) TO mokawlon_app;
