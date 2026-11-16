-- منصة مقاولون — what was viewed yesterday is told once in the morning: each person whose property, listing, announcement or
-- project someone else viewed the day before gets ONE notice, from nine in the morning Riyadh time, saying how many viewed it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 16 Nov 2026, first-hand: «tell everyone about evevrything», answering whether views are told too. Never a push per
-- view (a board is viewed all day long). The form is decided here and told to the owner as correctable: ONE notice per PERSON per
-- day, not one per thing. An account's pushes stop at sixty a day (0229), and a notice per thing would spend a busy advertiser's
-- whole day of pushes at nine in the morning and silence their messages until midnight.
--
-- WHAT IS COUNTED: content_views (0160), one row per viewer per thing per Riyadh day: the account for a signed-in viewer, a device
-- key for a guest. The owner's own looks are not counted (the person who acted is left out). A thing deleted since, and an owner
-- who left, are told nothing.
-- WHEN: between 09:00 and 21:00 Riyadh time, about the day before; outside those hours nothing, so nobody is woken by a count. A
-- worker down for the whole of those hours misses that day; the next morning is about the next day, never a stale one.
-- WHAT IT SAYS:
--   one thing viewed  «مشاهدات إعلانك أمس» or «مشاهدات مشروعك أمس», «عدد من شاهد «…» أمس: 12.», opening the thing;
--   several           «مشاهدات إعلاناتك أمس» (or «مشاريعك», or «إعلاناتك ومشاريعك»),
--                     «عدد من شاهدها أمس: 57. أكثرها مشاهدة «…»: 12.», opening the person's own list of that kind
--                     (myProperties, myListings, myAds, myRequests), or the most viewed thing when they are of several kinds.
-- The numbers in Western digits with a thousands comma, as every notice that quotes an amount (0400); after a colon, so no number
-- needs a counted noun and its plural. A title is quoted as 0454 quotes one (notice_cut, 40); a project by its type's label.
-- THE TYPE is the thing's own update type (propertyUpdate, listingUpdate, sponsoredAdUpdate, requestUpdate): the thing's icon, and
-- the app's switch «تحديثات أعمالك وعروضك» silences it. No new type and no app change: an older build draws and opens it as it is.
-- HOW: two steps, both the worker's (app_is_system()), each a batch the worker repeats until it answers 0:
--   1. the day's viewed things in key order, each tallied once into view_digest_items (its owner, its count): a cursor, so the
--      whole day is one pass over its views however many batches it takes;
--   2. once nothing is left to tally, each owner in key order, once, into view_digests, with the notice in the same statement.
-- Up Migration

-- THE QUERIES THIS SERVES, view_digest_sweep's step 1, once a day:
--   SELECT DISTINCT target, content_id FROM content_views WHERE day = $d AND (target, content_id) > $cursor
--    ORDER BY target, content_id LIMIT n
-- and each thing's viewers who are not its owner, WHERE day = $d AND target = $t AND content_id = $c AND viewer_key <> $owner.
-- Both are ranges of this index, read without the table. The primary key leads with the thing, not the day, and serves neither.
-- The cost: one more entry per row on a busy write, which is at most one row per viewer per thing per day.
CREATE INDEX content_views_by_day ON content_views (day, target, content_id, viewer_key);

CREATE TABLE view_digest_items (
  day        date NOT NULL,
  target     notification_target NOT NULL,
  -- The thing, with NO foreign key: four tables (view_targets), and the record outlives nothing it needs (rating_reminders).
  content_id uuid NOT NULL,
  -- Who is told about it; NULL when the thing was deleted or its owner left, so it is passed over and still counts as tallied.
  owner_id   uuid,
  -- How many viewed it that day who are not its owner.
  views      integer NOT NULL CHECK (views >= 0),
  PRIMARY KEY (day, target, content_id)
);
COMMENT ON TABLE view_digest_items IS
  '0473 (owner, 16 Nov 2026: «tell everyone about evevrything», views too): each thing viewed on a day, its owner and how many others viewed it, tallied once by view_digest_sweep. Written by that sweep only.';
ALTER TABLE view_digest_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON view_digest_items FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE QUERY THIS SERVES, step 2: WHERE day = $d AND owner_id > $cursor (and the predicate) GROUP BY owner_id ORDER BY owner_id
-- LIMIT n: the owners still to tell, in the index's order, which the LIMIT stops.
CREATE INDEX view_digest_items_owner ON view_digest_items (day, owner_id) WHERE owner_id IS NOT NULL AND views > 0;

CREATE TABLE view_digests (
  day        date NOT NULL,
  -- Who was told, once that day. No foreign key, as rating_reminders: a record, not a relation.
  account_id uuid NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, account_id)
);
COMMENT ON TABLE view_digests IS
  '0473: each person told, once a day, how many viewed what is theirs the day before. Written by view_digest_sweep only.';
ALTER TABLE view_digests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON view_digests FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- p_at is the clock, now() but for a test: the day before it, in Riyadh, is the day told, and its hour is the window.
CREATE FUNCTION view_digest_sweep(p_limit int DEFAULT 200, p_at timestamptz DEFAULT now())
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  local_ timestamp := p_at AT TIME ZONE 'Asia/Riyadh';
  day_ date := (p_at AT TIME ZONE 'Asia/Riyadh')::date - 1;
  n_ int := app_batch(p_limit, 200);
  -- The cursors, never NULL so the comparison stays a range of the index: no view row and no owner has the nil uuid.
  at_t notification_target := enum_first(NULL::notification_target);
  at_c uuid := '00000000-0000-0000-0000-000000000000';
  at_a uuid := '00000000-0000-0000-0000-000000000000';
  done_ int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  IF local_::time < time '09:00' OR local_::time >= time '21:00' THEN RETURN 0; END IF;
  -- One at a time: each step reads its cursor, then writes past it.
  PERFORM pg_advisory_xact_lock(hashtextextended('view_digest_sweep', 0));

  -- 1. The next things viewed that day, after the last one tallied.
  SELECT i.target, i.content_id INTO at_t, at_c FROM view_digest_items i
   WHERE i.day = day_ ORDER BY i.target DESC, i.content_id DESC LIMIT 1;
  IF NOT FOUND THEN at_t := enum_first(NULL::notification_target); at_c := '00000000-0000-0000-0000-000000000000'; END IF;
  WITH next AS (
    SELECT DISTINCT v.target, v.content_id FROM content_views v
     WHERE v.day = day_ AND (v.target, v.content_id) > (at_t, at_c)
     ORDER BY v.target, v.content_id LIMIT n_
  )
  INSERT INTO view_digest_items (day, target, content_id, owner_id, views)
  SELECT day_, x.target, x.content_id, o.owner_id,
         CASE WHEN o.owner_id IS NULL THEN 0
              ELSE (SELECT count(*) FROM content_views v
                     WHERE v.day = day_ AND v.target = x.target AND v.content_id = x.content_id
                       AND v.viewer_key <> o.owner_id::text)::int END
    FROM next x
    LEFT JOIN LATERAL (
      SELECT p.owner_id FROM properties p JOIN accounts a ON a.id = p.owner_id AND a.deleted_at IS NULL
       WHERE x.target = 'property' AND p.id = x.content_id AND p.deleted_at IS NULL
      UNION ALL
      SELECT l.owner_id FROM listings l JOIN accounts a ON a.id = l.owner_id AND a.deleted_at IS NULL
       WHERE x.target = 'listing' AND l.id = x.content_id AND l.deleted_at IS NULL
      UNION ALL
      SELECT s.publisher_id FROM sponsored_ads s JOIN accounts a ON a.id = s.publisher_id AND a.deleted_at IS NULL
       WHERE x.target = 'sponsoredAd' AND s.id = x.content_id AND s.deleted_at IS NULL
      UNION ALL
      SELECT r.customer_id FROM requests r JOIN accounts a ON a.id = r.customer_id AND a.deleted_at IS NULL
       WHERE x.target = 'request' AND r.id = x.content_id AND r.deleted_at IS NULL
    ) o ON true
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS done_ = ROW_COUNT;
  IF done_ > 0 THEN RETURN done_; END IF;

  -- 2. Nothing left to tally: the next owners to tell, after the last one told.
  SELECT g.account_id INTO at_a FROM view_digests g WHERE g.day = day_ ORDER BY g.account_id DESC LIMIT 1;
  IF NOT FOUND THEN at_a := '00000000-0000-0000-0000-000000000000'; END IF;
  WITH owners AS (
    SELECT i.owner_id AS account_id, sum(i.views)::bigint AS total, count(*)::int AS things,
           count(DISTINCT i.target)::int AS kinds, max(i.views) AS top_views,
           -- The most viewed, ties by key, so the same day always names the same thing.
           (array_agg(i.target ORDER BY i.views DESC, i.target, i.content_id))[1] AS top_target,
           (array_agg(i.content_id ORDER BY i.views DESC, i.target, i.content_id))[1] AS top_id,
           bool_or(i.target = 'request') AS any_project, bool_or(i.target <> 'request') AS any_advert
      FROM view_digest_items i
     WHERE i.day = day_ AND i.owner_id IS NOT NULL AND i.views > 0 AND i.owner_id > at_a
     GROUP BY i.owner_id ORDER BY i.owner_id LIMIT n_
  ), named AS (
    SELECT o.*, t.label,
           -- Several things of one kind open that kind's own list; one thing, or several kinds, the (most viewed) thing.
           CASE WHEN o.things > 1 AND o.kinds = 1 THEN
             (CASE o.top_target WHEN 'property' THEN 'myProperties' WHEN 'listing' THEN 'myListings'
                                WHEN 'sponsoredAd' THEN 'myAds' ELSE 'myRequests' END)::notification_place END AS place
      FROM owners o
      LEFT JOIN LATERAL (
        SELECT notice_cut(app_trim(p.title), 40) AS label FROM properties p WHERE o.top_target = 'property' AND p.id = o.top_id
        UNION ALL
        SELECT notice_cut(app_trim(l.title), 40) FROM listings l WHERE o.top_target = 'listing' AND l.id = o.top_id
        UNION ALL
        SELECT notice_cut(app_trim(s.title), 40) FROM sponsored_ads s WHERE o.top_target = 'sponsoredAd' AND s.id = o.top_id
        UNION ALL
        SELECT nullif(app_trim(pt.label), '') FROM requests r LEFT JOIN project_types pt ON pt.key = r.project_type_key
         WHERE o.top_target = 'request' AND r.id = o.top_id
      ) t ON true
  ), marked AS (
    INSERT INTO view_digests (day, account_id)
    SELECT day_, n.account_id FROM named n
    ON CONFLICT DO NOTHING
    RETURNING account_id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT n.account_id,
           (CASE n.top_target WHEN 'property' THEN 'propertyUpdate' WHEN 'listing' THEN 'listingUpdate'
                              WHEN 'sponsoredAd' THEN 'sponsoredAdUpdate' ELSE 'requestUpdate' END)::notification_type,
           CASE WHEN n.things = 1 THEN CASE WHEN n.any_project THEN 'مشاهدات مشروعك أمس' ELSE 'مشاهدات إعلانك أمس' END
                WHEN n.any_project AND n.any_advert THEN 'مشاهدات إعلاناتك ومشاريعك أمس'
                WHEN n.any_project THEN 'مشاهدات مشاريعك أمس'
                ELSE 'مشاهدات إعلاناتك أمس' END,
           CASE WHEN n.things = 1
                THEN 'عدد من شاهد '
                     || CASE WHEN n.top_target = 'request'
                             THEN CASE WHEN n.label IS NULL THEN 'مشروعك' ELSE 'مشروعك «' || n.label || '»' END
                             ELSE CASE WHEN n.label IS NULL THEN 'إعلانك' ELSE '«' || n.label || '»' END END
                     || ' أمس: ' || to_char(n.total, 'FM999,999,999,999') || '.'
                ELSE 'عدد من شاهدها أمس: ' || to_char(n.total, 'FM999,999,999,999') || '. أكثرها مشاهدة '
                     || CASE WHEN n.top_target = 'request'
                             THEN CASE WHEN n.label IS NULL THEN 'أحد مشاريعك' ELSE 'مشروع «' || n.label || '»' END
                             ELSE CASE WHEN n.label IS NULL THEN 'أحد إعلاناتك' ELSE '«' || n.label || '»' END END
                     || ': ' || to_char(n.top_views, 'FM999,999,999,999') || '.' END,
           CASE WHEN n.place IS NULL THEN n.top_target END,
           CASE WHEN n.place IS NULL THEN n.top_id END,
           n.place,
           true
      FROM named n JOIN marked m ON m.account_id = n.account_id
    RETURNING 1
  )
  SELECT count(*) INTO done_ FROM marked;
  RETURN done_;
END $$;
COMMENT ON FUNCTION view_digest_sweep(int, timestamptz) IS
  '0473 (owner, 16 Nov 2026: «tell everyone about evevrything», views too): between 09:00 and 21:00 Riyadh, tallies each thing viewed the day before, then tells each owner once how many others viewed what is theirs. The worker''s alone; p_at is the clock, for a test.';
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION view_digest_sweep(int, timestamptz) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION view_digest_sweep(int, timestamptz) TO mokawlon_worker;
