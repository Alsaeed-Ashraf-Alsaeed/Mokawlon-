-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- الإعلانات الممولة — the strip at the top of the home screen.
--
-- `firestore.rules:1759` on why this collection is governed harder than any
-- other: the home screen "shows them to people who did not go looking".
-- Everything else in this database is opt-in by scrolling and moderated after
-- the fact, by report; by the time a report on an ad arrives it has already
-- been on the first screen of every session that day. So an ad is reviewed
-- *before* it is shown, is born `pending`, and the four server-owned fields are
-- refused on create by name rather than by a helper.
--
-- `sponsored_ad_model.dart:325` defines "live" once, for the strip, the detail
-- page and the admin panel together — "so they cannot come to different
-- conclusions about the same document". Here that definition is a view.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source, added because this board needs what the other two
-- already have.

-- Up Migration

CREATE TABLE sponsored_ads (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  -- [doc] publisherPhone — "the authority for who published this is
  -- publisherPhone and only publisherPhone". A phone was the authority because
  -- it was the account key; here the account is.
  publisher_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  slug          text NOT NULL UNIQUE
                  CHECK (length(slug) BETWEEN 1 AND 120 AND slug !~ '[/[:space:]]'),
  legacy_key    text UNIQUE CHECK (legacy_key IS NULL OR length(legacy_key) <= 200),

  -- [doc] title 80 · details 1500 · kind · contactPhone 20. The caps are
  -- `_Limits` in `sponsored_ad_form_page.dart`, which `AD_LIMITS` in
  -- `sponsoredAd.ts` and `firestore.rules:1686` both repeat.
  title         text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  details       text NOT NULL DEFAULT '' CHECK (length(details) <= 1500),
  kind          ad_kind NOT NULL DEFAULT 'offering',
  -- "The number to call about this ad, which is **not** always
  -- publisherPhone" — an office line for a broadcast. NULL means callablePhone
  -- falls back to the publisher, which is what every ad published without
  -- touching the field stores.
  -- [doc] contactPhone, as the seller typed it.
  --
  -- `contact_phone` is E.164 or nothing — the CHECK refuses anything else,
  -- which is right, because a malformed number in that column is a button that
  -- does not dial. But 48 of 623 listings carry a contact number `norm_phone`
  -- refuses, and every one of them is the same shape as the 626 accounts:
  -- `+966` followed by the trunk zero, often with spaces — «+966050 000 0311».
  --
  -- Dropping it makes the advertisement unreachable, which is most of what an
  -- advertisement is for. So the raw string is kept beside the normalised one,
  -- the way `accounts.legacy_phone` keeps the document id: the column is the
  -- evidence for a decision nobody has made yet, and it is findable in SQL
  -- rather than only in the export.
  legacy_contact_phone text CHECK (length(legacy_contact_phone) <= 40),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[0-9]{6,15}$'),

  -- [doc] location, 60. A NULL city is a real answer here rather than an
  -- unresolved one: "empty means the ad is not tied to one, which is honest for
  -- a supplier who delivers Kingdom-wide". `location_raw` keeps what was
  -- stored when it did not resolve to a city.
  city_id       smallint REFERENCES cities,
  region_id     smallint REFERENCES regions,
  location_raw  text CHECK (location_raw IS NULL OR length(location_raw) <= 60),
  -- [new] district and map link. The ad form asks for a city and no more, but
  -- the other two public boards carry both and an ad for a shop is exactly the
  -- case that wants them; a column that exists costs nothing until it is used.
  district_id   int,
  district_raw  text CHECK (district_raw IS NULL OR length(district_raw) <= 60),
  location_url  text NOT NULL DEFAULT '' CHECK (length(location_url) <= 500),

  -- [doc] price — a String "for exactly the reason GoodModel.price is one:
  -- real listings hold «قابل للتفاوض» and «حسب الكمية» as often as they hold a
  -- number". `numericPrice` is `parseLoosePrice(price)`, "byte for byte the
  -- behaviour of GoodPrice.numericPrice — both delegate", so the number is
  -- [derived] from the seller's words rather than stored beside them.
  price_text    text NOT NULL DEFAULT '' CHECK (length(price_text) <= 40),
  -- Bounded like every other money column here. A parse that lands outside the
  -- range reads as no usable number rather than refusing the whole
  -- advertisement — which is already what `numericPrice` means for text it
  -- cannot parse, and this is a free-text field whose whole point is that it
  -- often holds «قابل للتفاوض» instead of a number.
  price         numeric(15,2) GENERATED ALWAYS AS
                  (CASE WHEN parse_loose_price(price_text) BETWEEN 0 AND 100000000000
                        THEN round(parse_loose_price(price_text), 2) END) STORED,

  -- [doc] status / isActive / views / reviewNote / reviewedAt / reviewedBy.
  -- The last four are the ones `firestore.rules:1702` refuses on create by
  -- name, and `toJson` leaves out for the same reason.
  status        moderation_status NOT NULL DEFAULT 'pending',
  is_active     boolean NOT NULL DEFAULT true,
  -- [derived] Whether the OWNER may be shown, as distinct from whether the
  -- advertiser paused it. Maintained by trigger from `accounts`; false while the
  -- owner is deleted or suspended. A column rather than a join in the view,
  -- because the join was measured and defeats the partial indexes below — the
  -- argument in full is at `listings.owner_visible`.
  owner_visible boolean NOT NULL DEFAULT true,
  review_note   text NOT NULL DEFAULT '' CHECK (length(review_note) <= 300),
  reviewed_at   timestamptz,
  reviewed_by   uuid REFERENCES accounts ON DELETE SET NULL,

  -- [new] What "sponsored" will mean when a slot is sold. Nothing sets it
  -- today and every row is 0, so the strip is newest-first exactly as it is
  -- now; it leads the strip index so that selling a placement later is a
  -- write, not a migration. Locked away from the app role with the other
  -- moderator-owned fields — an advertiser must not be able to promote
  -- themselves.
  priority      smallint NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 100),

  -- [doc] date / expiresAt, both `DateTime.now().toString()` strings.
  -- kSponsoredAdDurationDays is 30: "an advertisement that never expires is not
  -- an advertisement, it is a permanent fixture — and the top of the home
  -- screen is the most valuable space in the app."
  posted_at     timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),
  -- NULL never expires. Both clients read an absent or unparseable `expiresAt`
  -- that way on purpose — "the alternative would silently empty the strip".
  expires_at    timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,

  -- matchesQuery() folds the title, the body, the city and the trades. The
  -- first two are here; the city and the trades are joins.
  search        tsvector GENERATED ALWAYS AS
                  (to_tsvector('simple', ar_fold(title) || ' ' || ar_fold(details))) STORED,

  FOREIGN KEY (city_id, region_id)   REFERENCES cities (id, region_id),
  FOREIGN KEY (district_id, city_id) REFERENCES districts (id, city_id),
  CHECK (city_id IS NULL OR location_raw IS NULL),
  CHECK (district_id IS NULL OR district_raw IS NULL),
  CHECK (status <> 'approved' OR reviewed_at IS NOT NULL)
);

-- [doc] images, ≤4. kMaxAdImages: "the card shows one photo and the detail page
-- lays the rest out in a strip, and past four the strip becomes a scroll of its
-- own" — and it is the number the rules enforce, "so this is a ceiling on what
-- somebody can push into a document other people's screens render".
CREATE TABLE sponsored_ad_images (
  ad_id   uuid     NOT NULL REFERENCES sponsored_ads ON DELETE CASCADE,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 4),
  url     text     NOT NULL CHECK (length(url) BETWEEN 1 AND 800),
  PRIMARY KEY (ad_id, ordinal)
);

-- [doc] services, ≤3. "An empty list means uncategorised, and uncategorised ads
-- stay visible to everyone" — so this table having no row for an ad is a state
-- the strip must keep showing, not a filter that hides it.
CREATE TABLE sponsored_ad_trades (
  ad_id    uuid     NOT NULL REFERENCES sponsored_ads ON DELETE CASCADE,
  trade_id smallint NOT NULL REFERENCES trades,
  ordinal  smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 3),
  PRIMARY KEY (ad_id, trade_id),
  UNIQUE (ad_id, ordinal) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX sponsored_ad_trades_trade ON sponsored_ad_trades (trade_id, ad_id);

-- "All three conditions, every time. `status` is the admin's answer,
-- `isActive` is the author's, and `isExpired` is the clock's, and an ad needs
-- all three to say yes."
-- THE COLUMNS ARE NAMED, for the reason set out at `listings_live`: a `SELECT *`
-- view inherits whatever the table grows later, so the privacy decision falls to
-- whoever adds the next column in a file that never mentions this view. Excluded
-- here: `legacy_key` (the publisher's login phone, arriving as a document key),
-- `legacy_contact_phone` and `location_raw`. `contact_phone` is kept — it is the
-- number on the advert.
-- KNOWN GAP: THIS VIEW DOES NOT ASK WHETHER THE OWNER STILL EXISTS.
--
-- It filters on the advert and never joins `accounts`, so suspending a seller
-- kills their login and leaves their approved adverts running here, with the
-- advert's contact number on them and no way for the seller to sign in and take
-- them down. `account_suspend` touches `accounts`, `sessions` and
-- `account_moderation` and nothing else, and no trigger cascades to adverts. A
-- moderator can remove each advert by hand; nothing links the two actions.
--
-- It is an omission rather than a position, and this schema contains the
-- evidence: `contractor_directory` has excluded deleted and suspended accounts
-- since it was written. Two surfaces disagree about the same fact.
-- (`mokawlon-2f`, who found it while checking a consequence of the owner's
-- deletion decision and noticed it was already true without it.)
--
-- THE OBVIOUS FIX HAS A MEASURED COST, WHICH IS WHY IT IS NOT APPLIED HERE.
-- Adding `AND EXISTS (SELECT 1 FROM accounts … NOT account_is_suspended …)`
-- works and closes it — and it defeats the index that serves the strip. Measured
-- on a database built from empty: the planner stops using `sponsored_ads_strip`,
-- joins `accounts` first and adds a Sort, which
-- `0100_sponsored_ads.test.mjs`'s "the index answers it in order, with no sort
-- and no over-fetch" catches. A board that sorts instead of walking its index is
-- a worse outcome than the gap, so the EXISTS was written, measured, and taken
-- back out.
--
-- The shape that keeps both is a column on the advert maintained from
-- `accounts`, so the view's predicate stays indexable and the partial index can
-- include it.
--
-- AND IT IS NOT THE SAME AS THE DENORMALISATIONS ALREADY HERE, which is a
-- correction to the first version of this note. `applications_count` and the
-- rating aggregates are triggers on the CHILD updating the PARENT — one child
-- write touching one parent row, and exactly one write path each: a new
-- application always increments, a new review always re-aggregates. A flag on
-- adverts driven by `accounts` is the other direction: one account write
-- touching every advert that account owns, and the completeness problem that
-- comes with fan-out. (`mokawlon-2f`, who checked the precedents rather than
-- taking my word that they were precedents.)
--
-- The write paths, which is what the estimate has to include:
--
--     account suspended        set on every advert that account owns
--     account unsuspended      clear on every one
--     account deleted          set, and never cleared      (if AA lands as "keep")
--     ADVERT INSERTED          compute from the owner's current state
--     advert owner changed     recompute, if that is possible at all
--
-- The fourth is the one a fan-out design forgets, because the trigger anybody is
-- thinking about is on the other table: an advert created by an ALREADY
-- suspended seller must be hidden at insert, and a trigger on `accounts` never
-- fires for it. That is a second trigger, not a detail of the first.
--
-- So: a column, TWO triggers, a backfill in the import, index changes and their
-- tests. Not urgent — no endpoint reads these views yet and the live site still
-- reads Firestore — and worth doing once rather than twice.
--
-- The alternatives, for whoever picks this up: a partial index including the
-- flag only helps once the flag exists, and hiding at the API layer moves the
-- guarantee out of the database, which is the direction this schema has
-- consistently refused.
CREATE VIEW sponsored_ads_live WITH (security_invoker = true) AS
  SELECT a.id, a.publisher_id, a.slug, a.title, a.details, a.kind, a.contact_phone,
         a.city_id, a.region_id, a.district_id, a.district_raw, a.location_url,
         a.price_text, a.price, a.status, a.is_active, a.review_note, a.reviewed_at,
         a.reviewed_by, a.priority, a.posted_at, a.legacy_date_text, a.expires_at,
         a.updated_at, a.deleted_at
    FROM sponsored_ads a
   WHERE a.status = 'approved' AND a.is_active AND a.deleted_at IS NULL
     AND (a.expires_at IS NULL OR a.expires_at > now())
     -- The owner is neither deleted nor suspended; see the column's note.
     AND a.owner_visible;

-- `liveAds()` fetched `limit * 3` and filtered in memory because Firestore
-- could not put `isActive` and an expiry in the same query as the sort — "once
-- more than 60 ads were approved, a newly approved one could never reach the
-- strip no matter how recent it was, and an advertiser paid for a placement
-- they did not get". A partial index answers it exactly, in order, with no
-- over-fetch: this is the most-read index in the schema, on the first screen of
-- every session.
CREATE INDEX sponsored_ads_strip ON sponsored_ads (priority DESC, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX sponsored_ads_strip_city ON sponsored_ads (city_id, priority DESC, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- The moderation queue, oldest first: an ad waiting on a person is the one
-- thing here that must not be sorted newest-first.
CREATE INDEX sponsored_ads_queue     ON sponsored_ads (posted_at, id) WHERE status = 'pending';
-- myAds(): every ad I published, whatever its status, newest first.
CREATE INDEX sponsored_ads_publisher ON sponsored_ads (publisher_id, posted_at DESC, id);
CREATE INDEX sponsored_ads_reviewer  ON sponsored_ads (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX sponsored_ads_expiry    ON sponsored_ads (expires_at, id)
  WHERE status = 'approved' AND is_active AND expires_at IS NOT NULL;
CREATE INDEX sponsored_ads_search    ON sponsored_ads USING gin (search);
CREATE INDEX sponsored_ads_district  ON sponsored_ads (district_id) WHERE district_id IS NOT NULL;

CREATE TRIGGER sponsored_ads_touch BEFORE UPDATE ON sponsored_ads
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `legacy_key` joins them, and the line eight above already says what is in
-- it: "the publisher's login phone, arriving as a document key". It was
-- excluded from this VIEW for that reason and left readable on the TABLE,
-- while `listings`' identical column was denied to analytics in the file
-- next door. Same semantics, two treatments, and the asymmetry was the only
-- evidence either was deliberate. (`mokawlon-3a`.)
--
-- `properties.legacy_key` stays readable and the difference is real: it is
-- `d.id` from a TOP-LEVEL `properties/{firestoreId}` collection, so a
-- generated id. This one and `listings`' are keyed by phone.
SELECT app_hide_cols('sponsored_ads', 'mokawlon_ro'::regrole,
  ARRAY['contact_phone', 'legacy_contact_phone', 'location_raw', 'legacy_key']);

-- AND THE SAME COLUMNS ARE HIDDEN FROM THE ROLE THAT ANSWERS THE PUBLIC WEB.
--
-- The list above protects ANALYTICS. `mokawlon_app` — the login every HTTP
-- response is served through — could read every one of them, and the view a
-- public board will read is `SELECT *`, so the column list of whatever query
-- somebody writes was the only thing standing between the seller's LOGIN phone
-- and an indexed page. Measured across the schema: of twenty-one `app_hide_cols`
-- calls, eighteen named the reporting role and two named the app role, and not
-- one content table hid a contact column from the service. The privacy boundary
-- was drawn around the wrong role. (`mokawlon-e6` found it on this table,
-- `mokawlon-3a` enumerated how far it reached.)
--
-- `contact_phone` IS DELIBERATELY NOT IN THIS LIST. It is the number ON the
-- advert — the live detail page renders a call button from it — and a classified
-- whose contact number cannot be read is not a classified. The schema already
-- draws exactly this line and it is worth keeping: a number the seller PUBLISHED
-- versus the LOGIN number that arrives as a document key. Do not add it here to
-- make a rule tidy.
--
-- ONE THING NOT TO CARRY ACROSS when the detail route is built: the live page
-- falls back to the owner's login phone when `contact_phone` is null, so the
-- call button dials the seller's account number for any advert without one. A
-- null contact means NO call button. That fallback is how the login phone would
-- re-enter a page even with every column below revoked. (`mokawlon-e6`.)
--
-- WHY KEEP THE REVOKE WHEN THE LIST ABOVE ALREADY EXCLUDES THEM — which is the
-- question a future simplifier asks, so here is the answer. The list protects
-- THIS view. The revoke protects the NEXT one: a careless `SELECT *` view over
-- this table does not quietly inherit the login phone, it fails at its first
-- read with "permission denied for table", because a security_invoker view is
-- checked against its own wildcard expansion. The belt converts somebody's
-- shortcut into a red instead of a disclosure shipped to the public web.
-- (`mokawlon-e6`, who reproduced the whole mechanism with a control proving the
-- revoke had bitten before reading the view — two earlier attempts of theirs
-- were void, one because the owner bypasses column ACLs and one because a
-- table-level grant makes a column revoke a no-op.)
SELECT app_hide_cols('sponsored_ads', 'mokawlon_app'::regrole,
  ARRAY['legacy_key', 'legacy_contact_phone', 'location_raw']);

-- AND THE SAME LIST FOR `mokawlon_worker`, WHICH HAD IT ALL. The line above was
-- written twice — once for the adverts, once for reviews, chats and the inbox —
-- and both times it named `mokawlon_app` and stopped. `mokawlon-3a` measured the
-- third role at 9bb41f7 and found it holding every column both rounds had closed.
-- The count that says it plainly: app 106 readable relations, worker 117.
--
-- Three roles, and a subtraction that names one of them is not a boundary. The
-- guard is `P2` in `packages/db/test/0180_grants.test.mjs`, which now asks the
-- question of EVERY non-owner role rather than of the app — the defect it was
-- written to stop, repeated one level up inside the fix for it.
SELECT app_hide_cols('sponsored_ads', 'mokawlon_worker'::regrole,
  ARRAY['legacy_key', 'legacy_contact_phone', 'location_raw']);
SELECT app_lock_cols('sponsored_ads', ARRAY[
  'id', 'publisher_id', 'slug', 'legacy_key', 'legacy_date_text', 'posted_at',
  'status', 'review_note', 'reviewed_at', 'reviewed_by', 'priority',
  'expires_at', 'deleted_at',
  -- Maintained by trigger; an advertiser must not un-hide themselves. In THIS
  -- call because app_lock_cols revokes and re-grants: a second call empties it.
  'owner_visible'],
  ARRAY['id', 'publisher_id', 'slug']::text[]);
SELECT app_lock_cols('sponsored_ad_images', ARRAY['ad_id'],
  ARRAY['ad_id']::text[]);
SELECT app_lock_cols('sponsored_ad_trades', ARRAY['ad_id'],
  ARRAY['ad_id']::text[]);

-- The three writers of `firestore.rules:1706-1748`, as one trigger: a reader
-- counting a view, the author pausing or editing, an admin deciding. The
-- moderation fields are excluded from the "was this edited" comparison
-- alongside the author's own switch — without them an approval reads as an edit
-- and resets itself to pending, and nothing could ever be approved.
CREATE FUNCTION trg_sponsored_ads_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.review_note <> ''
       OR NEW.reviewed_at IS NOT NULL OR NEW.reviewed_by IS NOT NULL
       OR NEW.priority <> 0 THEN
      RAISE EXCEPTION 'an announcement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  -- "Turning it back on must not re-open review — it was approved, and pausing
  -- it changed nothing about the content."
  IF (to_jsonb(NEW) - 'is_active' - 'updated_at' - 'search' - 'price'
                    - 'priority' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'is_active' - 'updated_at' - 'search' - 'price'
                    - 'priority' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible') THEN
    NEW.status := 'pending';
    NEW.review_note := '';
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sponsored_ads_publish BEFORE INSERT OR UPDATE ON sponsored_ads
  FOR EACH ROW EXECUTE FUNCTION trg_sponsored_ads_publish();

-- An admin's decision, signed with their own account "so one moderator cannot
-- file a takedown under the other's name". Approval starts the 30-day run.
CREATE FUNCTION ad_review(p_id uuid, p_status moderation_status,
                          p_note text DEFAULT NULL, p_run_days int DEFAULT 30)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT. `make_interval(days =>
  -- NULL)` is NULL and `now() + NULL` is NULL, so `expires_at` came out NULL —
  -- and a NULL `expires_at` means «never expires», which is the one value a
  -- moderator approving a advertisement cannot have meant. On this board it is
  -- also the licence window, so the row outlives the licence behind it.
  --
  -- The DEFAULT covers a caller who says nothing; this covers a caller who says
  -- NULL, and they are different acts. (`mokawlon-90` drew that distinction
  -- about the probe's filter; the probe then found this, by asking whether
  -- passing NULL writes the same thing as omitting the argument — comparing the
  -- WRITTEN VALUES, because both variants update exactly one row and a count
  -- cannot tell them apart.)
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;
  UPDATE sponsored_ads
     SET status = p_status, review_note = coalesce(left(p_note, 300), ''),
         reviewed_at = now(), reviewed_by = app_account_id(),
         expires_at = CASE WHEN p_status = 'approved'
                           THEN coalesce(expires_at, now() + make_interval(days => p_run_days))
                           ELSE expires_at END
   WHERE id = p_id;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- The 30-day window, swept. `isExpired` kept it honest on the client "with no
-- Cloud Function behind it" — this is that guard moved to the one place both
-- clients read through, and the sweep only takes the row out of the strip so
-- the author still sees it, and its note, on their own page.
CREATE FUNCTION retire_expired_ads(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, publisher_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- THE SWEEP ANSWERS TO THE WORKER. Named in the README's debt list as
  -- «cron functions with no caller check and an unbounded limit»; the limit
  -- half is `app_batch` above, and this is the other. `retire_expired_ads` is granted to
  -- `mokawlon_worker`, so without this any worker-role connection could retire
  -- the whole board in one call — and the worker is one process running many
  -- handlers, which is exactly the position where a caller check stops being
  -- ceremony. `app_is_system()` is `session_user IN (owner, worker)`, so the
  -- cron and the ETL keep working and nothing else does.
  --
  -- plpgsql rather than sql, because a `LANGUAGE sql` body has nowhere to put
  -- an `IF` — the same reason the bare `LIMIT p_limit` lived in these three and
  -- the clamp lived in `outbox_claim`. `#variable_conflict use_column` because
  -- `RETURNS TABLE` declares variables named `id`, `title` and the owner
  -- column, and an unqualified reference would otherwise resolve to the
  -- variable rather than the row.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  UPDATE sponsored_ads a SET is_active = false
   WHERE a.id IN (SELECT q.id FROM sponsored_ads q
                   WHERE q.status = 'approved' AND q.is_active
                     AND q.expires_at IS NOT NULL AND q.expires_at <= now()
                   ORDER BY q.expires_at, q.id LIMIT app_batch(p_limit, 200))
  RETURNING a.id, a.publisher_id, a.title;
END $$;

-- ---------------------------------------------------------------------------
-- Where every field of a `sponsoredAds` document lands
-- ---------------------------------------------------------------------------
--   title details kind contactPhone  -> the columns of the same name
--   publisherPhone                   -> publisher_id
--   location                         -> city_id / region_id / location_raw
--   price                            -> price_text, and price [derived]
--   services                         -> sponsored_ad_trades
--   images                           -> sponsored_ad_images
--   date / expiresAt                 -> posted_at + legacy_date_text / expires_at
--   status isActive views            -> the columns of the same name
--   reviewNote reviewedAt reviewedBy -> review_note / reviewed_at / reviewed_by
--   publisherName                    -> dropped: a snapshot of accounts.name
--   publisherImageUrl                -> dropped: a snapshot of accounts.image_url
--
-- The last two were copied onto the document because "reading
-- users/{publisherPhone} for each of them would make one strip of five ads cost
-- five extra document reads every time the home screen is built". A join costs
-- nothing, so the snapshot goes and with it the drift it accepted: "an author
-- who later changes their photo keeps the old one on ads already published".
