-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The helper functions every later migration builds on: the request context
-- RLS reads, the Arabic folding search and the city loader depend on, the two
-- phone normalisers, and the small trigger utilities.
--
-- Every function here that has a counterpart in the Firebase code is a port,
-- not a redesign. Where the port is faithful to a behaviour that looks wrong,
-- that is deliberate and said so at the site: the ETL has to reproduce the
-- decisions that produced today's documents, or accounts merge and split in
-- ways nobody can audit afterwards. Improvements come later, as their own
-- change, with their own test.
--
-- `backend/db/test/0001_helpers.test.mjs` pins each one against the JavaScript
-- it came from.

-- Up Migration

-- ---------------------------------------------------------------------------
-- Request context
-- ---------------------------------------------------------------------------
-- The API opens a transaction and does
--   SELECT set_config('app.account_id', $1, true), set_config('app.role', $2, true);
-- `true` makes both transaction-scoped, so they vanish at COMMIT and a pooled
-- connection cannot carry one caller's identity into the next caller's query.
--
-- Missing or empty reads as anonymous rather than as an error, so a policy on a
-- table reached without a context denies instead of throwing — fail closed.

CREATE FUNCTION app_account_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE AS
$$
  -- The claim is only believed from a login entitled to make it — the same
  -- binding `app_is_etl()` uses, and for the same reason. `app.account_id` is
  -- a parameter any role may set, so without this line the read-only analytics
  -- role could name itself a customer and every definer function that derives
  -- the caller from it would agree. The worker is deliberately not on the list:
  -- it acts as the system, never as a person.
  SELECT CASE WHEN session_user IN ('mokawlon_app', 'mokawlon_owner')
              THEN nullif(current_setting('app.account_id', true), '')::uuid END
$$;

-- The session the caller is acting in — the access token's `sid` — believed
-- from the same logins as the account, for the same reason. The second factor
-- belongs to one device's sign-in, and a database that knows only the account
-- cannot tell the device that passed the code from a taken-over one that did
-- not (`mokawlon-2f`, `mokawlon-e6`). The API sets it beside `app.account_id`.
CREATE FUNCTION app_session_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE AS
$$
  SELECT CASE WHEN session_user IN ('mokawlon_app', 'mokawlon_owner')
              THEN nullif(current_setting('app.session_id', true), '')::uuid END
$$;

CREATE FUNCTION app_role() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS
$$ SELECT coalesce(nullif(current_setting('app.role', true), ''), 'anon') $$;

-- ---------------------------------------------------------------------------
-- Arabic text
-- ---------------------------------------------------------------------------
-- A faithful port of `normalizeArabic` in
-- `mobile-app/lib/data/arabic_text.dart` — the same nine letter foldings and
-- the same two strip ranges, in the same order:
--
--   أ إ آ ٱ ء -> ا      (U+0623 U+0625 U+0622 U+0671 U+0621 -> U+0627)
--   ة        -> ه      (U+0629 -> U+0647)
--   ى ئ      -> ي      (U+0649 U+0626 -> U+064A)
--   ؤ        -> و      (U+0624 -> U+0648)
--   dropped: tatweel U+0640, and U+064B..U+0652 (fathatan through sukun,
--            shadda included) — decoration a fast typist simply omits.
--
-- IMMUTABLE, which is the point: it can carry a GENERATED column and a GIN
-- index. `simple`, never the `arabic` text-search configuration — its snowball
-- stemmer over-stems Saudi trade names, and this folding is the one already
-- proven against the product's own data.
--
-- The trim is wider than Dart's `.trim()` looks: Dart trims per the Unicode
-- White_Space property, which includes U+00A0, and `btrim` does not. A name
-- pasted from a web page routinely carries one.

-- A LIMIT WORTH KNOWING BEFORE SEARCH QUALITY IS EVER INVESTIGATED
-- (`mokawlon-3a`, measured while checking something else). The hamza arm maps ء
-- to ا, which MANGLES rather than normalises: «شركة الماء» folds to «شركه الماا»,
-- which is not a word anyone writes. It is unlikely to make two different names
-- collide — the partner would have to be a non-word too — so it is a matching
-- quality issue rather than a correctness one. But `name_folded` and every
-- `search` column are generated from this, so a name carrying one matches worse
-- than it looks like it should.
--
-- AND IT IS NOT ONLY THE STANDALONE CASE (`mokawlon-2f`, correcting the line
-- above). The substitution applies wherever ء appears, including the ordinary
-- ـاء ending: «شركة البناء» folds to «شركه البناا». البناء is in a large share of
-- the trade names on this platform, so the reach is much wider than "a name with
-- a hamza in it" suggests — someone typing البناء is matching against البناا
-- rather than against a near-miss of it. Which is the whole of why the scope
-- matters: the consequence is search, and search is where the corpus size is.
--
-- AND IT IS THE WHOLE HAMZA-CARRIER FAMILY, MID-WORD (`mokawlon-3a`, extending
-- their own correction rather than stopping at 2f's). `translate` is
-- character-by-character, so ء, ئ and ؤ are all rewritten wherever they stand,
-- not only at a word ending: «مؤسسة الإنشاء» folds to «موسسه الانشاا» and «خدمات
-- مسائية» to «خدمات مساييه». If البناء is the instance that matters
-- commercially, مسائية-shaped words are the same mechanism a syllable earlier. Not changed here: this
-- function feeds generated columns and indexes, so touching it is a reindex and
-- a decision of its own, not a tidy-up.
CREATE FUNCTION ar_fold(t text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS
$$
  SELECT lower(
           regexp_replace(
             btrim(
               regexp_replace(
                 translate(t, U&'\0623\0625\0622\0671\0621\0629\0649\0626\0624',
                              U&'\0627\0627\0627\0627\0627\0647\064A\064A\0648'),
                 U&'[\0640\064B-\0652]', '', 'g'),
               U&' \0009\000A\000D\00A0\200B\FEFF'),
             '[[:space:]]+', ' ', 'g'))
$$;

-- `toLatinDigits`, same file. Arabic-Indic (U+0660-0669) and Persian/Urdu
-- (U+06F0-06F9) digits to ASCII.
--
-- Deliberately NOT folded into `ar_fold`: that one folds letters for search,
-- where a digit is already itself. This converts digits; it does not parse
-- numbers, and it is not applied by `norm_phone` — see there.

CREATE FUNCTION ar_digits(t text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS
$$ SELECT translate(t, U&'\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669'
                     || U&'\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9',
                        '01234567890123456789') $$;

-- ---------------------------------------------------------------------------
-- Phone numbers — two functions, because production has two
-- ---------------------------------------------------------------------------
-- `norm_phone` is `normalizePhone` (`backend/functions/index.js`) plus the `+` its one
-- caller prepends. Returning the composed form is what makes it the key shape:
-- a document id is `users/+966500000185`, and `verifyOtp` mints its uid as
-- `` `+${phone}` `` for exactly that reason. NULL means "not a number we accept".
--
-- Three faithful behaviours that look like bugs and are not:
--
--   1. It does NOT compose Saudi local forms. `0512345678` is ten digits, does
--      not start with 966, passes the length check, and comes back as
--      `+0512345678`. That is what production does, so that is what the ETL
--      must reproduce — inventing the conversion here would silently merge two
--      accounts that Firebase has always kept apart. `complaint_phone` below is
--      the one place composition is correct, and it is a separate function in
--      production too.
--   2. It strips non-ASCII digits rather than converting them, because JS `\D`
--      does. Callers hand it text the client already ran through
--      `toLatinDigits`; apply `ar_digits` yourself if yours might not have.
--   3. A `966…` number that is not `9665` + eight digits is rejected outright.
--      The generic length check once let `9663000000000` through to the
--      WhatsApp gateway, which refused it with a bare 401 — a paid round trip
--      to learn what this line knows for free.

CREATE FUNCTION norm_phone(t text) RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE d text;
BEGIN
  IF t IS NULL THEN RETURN NULL; END IF;
  d := regexp_replace(t, '[^0-9]', '', 'g');
  IF length(d) < 8 OR length(d) > 15 THEN RETURN NULL; END IF;
  IF d LIKE '966%' AND d !~ '^9665[0-9]{8}$' THEN RETURN NULL; END IF;
  RETURN '+' || d;
END $$;

-- `complaintPhone` (`backend/functions/complaints.js:553`). The complaint form has no
-- country picker — it asks a person for their number and they write
-- `0512345678`, the way it is on every business card in the country. Passed
-- through `norm_phone` that becomes `+0512345678`: a number matching no
-- account, that no moderator can dial, and that the complainant could only
-- track their own case with by repeating the mistake.
--
-- The composition is deliberately narrow — nine digits beginning with 5, after
-- the trunk zero — so a foreign number that also carries a leading zero is not
-- silently rewritten as Saudi.

CREATE FUNCTION complaint_phone(t text) RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE d text; local_part text;
BEGIN
  IF t IS NULL THEN RETURN NULL; END IF;
  d := regexp_replace(t, '[^0-9]', '', 'g');
  IF d LIKE '00%' THEN d := substr(d, 3); END IF;       -- dialled out of landline habit
  local_part := regexp_replace(d, '^0+', '');
  IF d NOT LIKE '966%' AND local_part ~ '^5[0-9]{8}$' THEN
    d := '966' || local_part;
  END IF;
  RETURN norm_phone(d);
END $$;

-- ---------------------------------------------------------------------------
-- Numbers and dates
-- ---------------------------------------------------------------------------

CREATE FUNCTION jsonb_key_count(j jsonb) RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT CASE WHEN jsonb_typeof(j) = 'object'
                THEN (SELECT count(*)::int FROM jsonb_object_keys(j))
                ELSE 0 END $$;

-- `ratingScoreFor` (`backend/functions/index.js:2616`), with RATING_PRIOR_MEAN = 4.0
-- (:2533) and RATING_PRIOR_WEIGHT = 5 (:2553):
--
--   (average * count + 4.0 * 5) / (count + 5)
--
-- The directory's sort key, not the displayed rating. It pulls a single
-- five-star review toward the mean so one review cannot outrank a contractor
-- with forty — and NULL at zero reviews is load-bearing: `ORDER BY rating_score
-- DESC NULLS LAST` then places unrated accounts last instead of at 0.0, which
-- is the behaviour the trigger got by *deleting* the field in Firestore.

CREATE FUNCTION rating_score(n int, avg_rate numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT CASE WHEN n > 0 AND avg_rate IS NOT NULL
                THEN round((avg_rate * n + 4.0 * 5) / (n + 5), 4) END $$;

-- `addBusinessDays` (`backend/functions/complaints.js`). Advances in exact 24-hour
-- steps, keeping the time of day, and counts a day only when it is not a
-- Riyadh Friday or Saturday. `extract(dow)` numbers days the same way
-- `riyadhWeekday` does — 0 = Sunday — so 5 and 6 are the weekend in both.
--
-- Public holidays are not modelled, faithfully: Eid moves with the lunar
-- calendar and a hardcoded table goes stale silently, which is worse than a due
-- date that is occasionally strict. The plan adds a `non_business_days` table
-- later; that is a change to the published SLA and needs its own decision, not
-- a quiet default.
--
-- STABLE, not IMMUTABLE: converting to a named zone reads the tz database.

CREATE FUNCTION add_business_days(from_ts timestamptz, days int) RETURNS timestamptz
LANGUAGE plpgsql STABLE PARALLEL SAFE AS $$
DECLARE out_ts timestamptz := from_ts; left_n int := days;
BEGIN
  WHILE left_n > 0 LOOP
    -- 24 hours, not '1 day': the JavaScript adds a fixed `DAY_MS`, and
    -- `interval '1 day'` is DST-sensitive in whatever timezone the session
    -- happens to be set to. Riyadh has no DST, so the two agree in production
    -- — but the difference is not something a due date should depend on.
    out_ts := out_ts + interval '24 hours';
    IF extract(dow FROM (out_ts AT TIME ZONE 'Asia/Riyadh')) NOT IN (5, 6) THEN
      left_n := left_n - 1;
    END IF;
  END LOOP;
  RETURN out_ts;
END $$;

-- ---------------------------------------------------------------------------
-- Trigger and grant utilities
-- ---------------------------------------------------------------------------

-- Append-only guard. Attached BEFORE UPDATE OR DELETE on the tables where a row
-- is a record of something that happened — negotiation rounds, stage events,
-- the complaints timeline.
--
-- The ETL is let through, and it has to SAY it is the ETL: `SET LOCAL app.role
-- = 'etl'`, not merely connect as the owner. Ownership alone was the first
-- version and it is too wide — every psql session poking at the database
-- inherits it, and so does every test, which is how a whole set of gate tests
-- came to pass without ever running the gate.
-- ## Authority comes from the SQL role; the GUC only narrows it
--
-- `app.role` is a customized parameter, and PostgreSQL lets **any** role set
-- one. So `app_role() = 'etl'` is not a gate: `mokawlon_app` can say
-- `set_config('app.role','etl',true)` and walk past the first line of every
-- guard that trusts it — which was thirteen of them, including the one that
-- keeps a review attributable to the person who wrote it.
--
-- The answer is the conjunction, not the substitution. 0001's original
-- reasoning still holds — ownership alone is too wide, because every psql
-- session and every test inherits it — so the ETL must be the owner *and* say
-- it is the ETL. A stray owner session has not set the role; the app role is
-- not the owner. Neither half is sufficient and that is the point.
CREATE FUNCTION app_is_etl() RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS
-- `session_user`, not `current_user`: inside a SECURITY DEFINER function
-- `current_user` is the function's owner, so a predicate written that way is
-- true for every caller of every definer function — which is precisely where
-- these two are load-bearing. `session_user` is the role that logged in and no
-- function body can change it.
$$ SELECT session_user = 'mokawlon_owner' AND app_role() = 'etl' $$;

-- The worker, which makes the paid external calls and reports what they said.
-- Its authority is its own login, not a string: the API and the worker would
-- otherwise be indistinguishable, and "the registry confirmed this contractor"
-- is exactly the sentence an API caller must not be able to say.
CREATE FUNCTION app_is_system() RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS
$$ SELECT session_user IN ('mokawlon_owner', 'mokawlon_worker') $$;

CREATE FUNCTION deny_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  RAISE EXCEPTION 'append_only: % is a record, not a working copy', TG_TABLE_NAME
    USING ERRCODE = '42501';
END $$;

CREATE FUNCTION touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  -- The ETL sets timestamps from the source, and `now()` is not the source.
  --
  -- `deny_change()` already carries this bypass; this did not, and the effect
  -- was invisible for fourteen tables because a loader INSERTs and this fires
  -- on UPDATE. It bites where a CHILD's trigger updates its parent:
  -- `trg_ideabook_items_touch` sets `ideabooks.updated_at = now()` on every
  -- item, so a book migrated with its real history came out stamped with the
  -- moment of migration, and there was no UPDATE that could put it back —
  -- this trigger would overwrite that too. Found by the loader's own fidelity
  -- verifier on its first run, which is what that verifier is for.
  IF app_is_etl() THEN RETURN NEW; END IF;
  NEW.updated_at := now(); RETURN NEW;
END $$;

-- Column-level UPDATE locking.
--
-- This exists because PostgreSQL grants do not subtract: a table-level
-- `GRANT UPDATE` — which every table gets from the default privileges in
-- bootstrap.sql — cannot be narrowed by revoking one column. The only way to
-- express "every column except these" is to revoke the table grant and re-grant
-- the columns you meant, which is a list nobody will keep current by hand as
-- tables gain columns.
--
-- So later migrations say what is *server-owned* and this computes the rest:
--
--   SELECT app_lock_cols('accounts',
--            '{id,phone,created_at,verification_status}',   -- server-owned
--            '{id,phone}');                                 -- ...but set at signup
--
-- After it, `UPDATE accounts SET verification_status = 'verified'` from the app
-- role fails on the grant, whatever the WHERE clause says and whatever a
-- handler forgot to check — and so does an INSERT that names it, which is the
-- half the first version of this function did not have. Generated columns are
-- skipped: they cannot be granted and including one raises.
-- ---------------------------------------------------------------------------
-- A batch size, and the fact that NULL is not one
-- ---------------------------------------------------------------------------
-- `LIMIT NULL` IS NO LIMIT. Four functions here take a batch size and put it
-- straight into a LIMIT — `outbox_claim` and the three `retire_expired_*` — and
-- a caller that passes NULL where a batch size goes got the whole table in one
-- transaction: every row updated, every RETURNING row returned, one lock. That
-- is the opposite of what a batch size is for, and `LIMIT 200` is named in the
-- migration plan as the blast-radius cap.
--
-- Measured by `mokawlon-40`, on twelve expired announcements:
--
--     retire_expired_ads(3)    retired 3
--     retire_expired_ads(NULL) retired 9      -- i.e. all of them
--
-- A DEFAULT covers an omitted argument and says nothing whatever about an
-- explicit NULL. `least(greatest(p_limit, 1), 200)` would also have contained
-- it, because `greatest` ignores NULLs — which is how `outbox_claim` survived
-- the same call, claiming one row. That is a property of `greatest` that nobody
-- here chose, and a ceiling that holds for a reason its author did not pick is
-- a coincidence with a good record. (`mokawlon-40` again, whose rule this is.)
--
-- A FUNCTION RATHER THAN FOUR COPIES OF A GUARD: three of the four are
-- `LANGUAGE sql` and have nowhere to put an `IF` at all, which is the reason
-- the bare `LIMIT p_limit` is in three places and the clamp in one.
CREATE FUNCTION app_batch(p_limit int, p_max int) RETURNS int
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a batch size is required, and it is at least one'
      USING ERRCODE = '22023';
  END IF;
  -- The cap is a literal at all four call sites, so this cannot fire today. It
  -- is here because the sentence above is about the caller who supplied least,
  -- and a NULL cap would silently restore exactly the unbounded batch.
  IF p_max IS NULL OR p_max < 1 THEN
    RAISE EXCEPTION 'a batch ceiling is required, and it is at least one'
      USING ERRCODE = '22023';
  END IF;
  RETURN least(p_limit, p_max);
END $$;
COMMENT ON FUNCTION app_batch(int, int) IS
  'A batch size, clamped to a ceiling. Refuses NULL: LIMIT NULL is no limit.';

CREATE FUNCTION app_lock_cols(tbl regclass, locked text[],
                              insertable text[] DEFAULT '{}') RETURNS void
LANGUAGE plpgsql AS $$
DECLARE upd text; ins text; missing text;
BEGIN
  -- A name in either array that is not a column of `tbl` would silently leave
  -- the column it was meant to protect writable. Fail-open is the one behaviour
  -- this function must not have.
  SELECT string_agg(l.n, ', ') INTO missing
    FROM unnest(locked || insertable) AS l(n)
   WHERE NOT EXISTS (SELECT 1 FROM pg_attribute
                      WHERE attrelid = tbl AND attname = l.n
                        AND attnum > 0 AND NOT attisdropped);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'app_lock_cols(%): no such column: %', tbl, missing;
  END IF;
  SELECT string_agg(i.n, ', ') INTO missing FROM unnest(insertable) AS i(n)
   WHERE i.n <> ALL (locked);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'app_lock_cols(%): % is not locked, so naming it insertable says nothing',
      tbl, missing;
  END IF;

  SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO upd
    FROM pg_attribute
   WHERE attrelid = tbl AND attnum > 0 AND NOT attisdropped
     AND attgenerated = '' AND attname <> ALL (locked);
  -- The INSERT half. A column locked against UPDATE but grantable at INSERT is
  -- a column the row can simply be BORN with, which is how an account could be
  -- created already verified, a contractor profile created holding a perfect
  -- rating, and a request created straight onto the board — every one of them
  -- past a lock that looked closed. So `insertable` is the list of locked
  -- columns a row may nevertheless be created with — its identity, usually —
  -- and everything else locked is refused at creation too.
  SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO ins
    FROM pg_attribute
   WHERE attrelid = tbl AND attnum > 0 AND NOT attisdropped
     AND attgenerated = ''
     AND (attname <> ALL (locked) OR attname = ANY (insertable));

  EXECUTE format('REVOKE UPDATE, INSERT ON %s FROM mokawlon_app', tbl);
  IF upd IS NOT NULL THEN
    EXECUTE format('GRANT UPDATE (%s) ON %s TO mokawlon_app', upd, tbl);
  END IF;
  IF ins IS NOT NULL THEN
    EXECUTE format('GRANT INSERT (%s) ON %s TO mokawlon_app', ins, tbl);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- row_arrival() — when this row appeared in THIS database
-- ---------------------------------------------------------------------------
-- The counterpart to `touch_updated_at`, and the one place where the rule it
-- embodies inverts.
--
-- Every business date in this schema is history: the ETL replays Firestore, so
-- `accounts.created_at` and `requests.posted_at` hold dates from years before
-- Postgres existed. That is correct and every trigger that stamps `now()`
-- exempts the ETL for it.
--
-- `row_created_at` asks the other question — not when did this happen, but when
-- did this ROW land here — and for a migrated row the answer is load time and
-- nothing else. So this trigger has NO `app_is_etl()` bypass, and its absence is
-- the point rather than an oversight: the ETL is the writer whose value would be
-- wrong. `schema-audit.test.mjs` enforces the rule and names this function as
-- its declared exception, with a staleness check under it so the exemption
-- cannot outlive the trigger.
--
-- The restore drill is what needs it. Both of its bounds on the target ask an
-- ARRIVAL question — did the restore bring back rows that did not exist at the
-- instant asked for, and did it bring back enough — and both were reading
-- business dates, which after the ETL answer something else entirely.
CREATE FUNCTION row_arrival() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.row_created_at := now();
  ELSE                     NEW.row_created_at := OLD.row_created_at;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION row_arrival() IS
  'Forces row_created_at to the load instant. Deliberately has no app_is_etl() bypass.';

