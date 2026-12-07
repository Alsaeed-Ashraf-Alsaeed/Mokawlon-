-- Up Migration
-- منصة مقاولون — 0543 (privacy batch R, follow-up): the log of who viewed what is deleted ninety days after the day it was written for.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 7 Dec 2026, first-hand: what the platform keeps about a person is kept ninety days past its end (0540, 0541), and the published policy says of this log, under «عدد المشاهدات»:
-- «ونحذف سجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة، ويبقى العدد وحده.» and, in its retention paragraph: «…وسجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة.»
-- (mobile-app/lib/data/privacy_policy.dart; the count alone stays is `content_view_counts`, below). `content_views` (0160) is one row per viewer per thing per Riyadh day: the viewer is the ACCOUNT for a signed-in viewer and a DEVICE KEY
-- for a guest, so the table is a record of what each person looked at, and nothing in this schema ever deleted a row of it.
--
-- WHO READS IT, checked by grep across the migrations, the core, the API, the ETL, the site's server code and the app, every spelling:
--   * `trg_content_views_count` (0160), AFTER INSERT: bumps the total in `content_view_counts` (one number per thing, `views`, the number the boards show). INSERT only: there is no
--     DELETE trigger, so deleting a row of the log does NOT lower the total, and the count a contractor sees on an advert never goes down because a day aged out. Nothing recomputes
--     the total from the log (no reconciliation, no backfill: the ETL seeds the counts from Firestore's own field and writes no per-day rows).
--   * `content_view` (0160), the door: `INSERT ... ON CONFLICT DO NOTHING` on the primary key (target, content_id, viewer_key, day). That key is the once-a-day rule, and it ends the
--     day it names: a row from a day ninety days gone can never be written again, so deleting it lets no second view of that day in.
--   * `view_digest_sweep` (0473): reads the rows of YESTERDAY only (`day = day_`, `day_ := local date - 1`), once a morning, to tell each owner how many viewed the thing. It never
--     reads a day older than that, so nothing it does needs an older row. The tallies it makes (`view_digest_items`: a day, a thing, an owner and a count) hold NO viewer, and stay.
--   * the policy `content_views_own` (0190), SELECT of one's own rows: no route, core query or screen uses it (grep); only tests read it.
--   * NO unique-viewer count over a period exists anywhere: nothing asks «how many different people viewed this in a month». Nothing needs a row older than yesterday.
--
-- WHAT IS DELETED: a row whose view DAY is more than `identity_record_retention()` ago, the same period as the sign-in records (0540): ninety days. A view's day is a Riyadh date, so the
-- cut is a Riyadh date too: the date `identity_record_retention()` ago, as Riyadh reads the clock, and every day BEFORE it. So the row of day D goes on the Riyadh date D + 91 days, which is
-- «بعد ٩٠ يومًا من يوم المشاهدة» with a whole day to spare: a view is never deleted early, and never kept past the day after its ninety days are up.
--
-- WORKER ONLY, BOUNDED, IDEMPOTENT, in the shape of the seven of 0540 and 0541: `app_is_system()` first, a batch size that is never NULL, `FOR UPDATE SKIP LOCKED` (a view being written is
-- never waited for), the count answered, and the worker (api/src/worker.ts) runs it to 0. What it handles leaves its own predicate, so the loop ends and a second run changes nothing.
--
-- THE INDEX, and the query it serves: `content_views_prune`:
--   WHERE day < <the cut> ORDER BY day, target, content_id, viewer_key LIMIT 500   (the primary key, in the order of `content_views_by_day`)
-- is a range of `content_views_by_day` (0473): (day, target, content_id, viewer_key), which leads with the day and carries the whole primary key. No new index: an index nobody asks for is a
-- write on the most frequent insert in the product. The table is hot and its sweep removes at most 500 rows a round, one probe of an empty range when there is nothing to do.

CREATE FUNCTION content_views_prune(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  WITH due AS (
    SELECT v.target, v.content_id, v.viewer_key, v.day FROM content_views v
     WHERE v.day < ((now() - identity_record_retention()) AT TIME ZONE 'Asia/Riyadh')::date
     ORDER BY v.day, v.target, v.content_id, v.viewer_key
     LIMIT app_batch(p_limit, 500)
     FOR UPDATE SKIP LOCKED
  ), gone AS (
    DELETE FROM content_views v USING due
     WHERE v.target = due.target AND v.content_id = due.content_id AND v.viewer_key = due.viewer_key AND v.day = due.day
    RETURNING 1
  )
  SELECT count(*) INTO n FROM gone;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION content_views_prune(integer) FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION content_views_prune(integer) TO mokawlon_worker;
