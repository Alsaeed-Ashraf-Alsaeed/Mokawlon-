-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Settings, the cutover lever, the old URLs, and the ETL's own bookkeeping.
--
-- `firestore.rules:2736` — `match /config/{docId} { allow read: if true; allow
-- write: if false; }`. Readable by everyone including a guest, writable by no
-- client at all. That is the shape here too, and it is worth being explicit
-- about why: **a settings table the application can write is a way to change
-- behaviour without changing code**, which is a deploy nobody reviewed. So the
-- application role holds SELECT on all of this and nothing else.
--
-- ## The one setting that can lock every iPhone out of the product
--
-- `app_version` is the force-update lever, and `SECURITY.md:85` names the trap
-- by name: "The gate reads the per-platform URL first and falls back to
-- `updateUrl`, which is a Google Play link. Raise `minBuildIos` before setting
-- `updateUrlIos` and every iPhone user is walled out of the app with a button
-- that sends them to a store they cannot install from."
--
-- In Firestore that was a discipline — "set the App Store URL first, in the same
-- edit" — and a discipline is a thing somebody does at midnight on cutover day.
-- Here it is a CHECK: a platform cannot carry a minimum build without the URL
-- that tells its users where to go.
--
-- The gate itself fails open on every path — "a gate that blocked on a Firestore
-- hiccup, an offline start, a malformed document or a missing one would be a
-- self-inflicted outage far worse than the problem it exists to prevent" — and
-- that stays the client's behaviour. What changes is that the malformed document
-- it would have to tolerate can no longer be written.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- ---------------------------------------------------------------------------
-- app_version  (`config/appVersion`)
-- ---------------------------------------------------------------------------
CREATE TABLE app_version (
  platform     device_platform PRIMARY KEY,
  -- [doc] minBuildIos / minBuildAndroid. Zero means "serve every build", which
  -- is what an absent field meant.
  min_build    int NOT NULL DEFAULT 0 CHECK (min_build BETWEEN 0 AND 100000),
  -- [doc] updateUrlIos / updateUrlAndroid, and the `updateUrl` they fall back
  -- to. Per-platform because "the stores approve releases separately".
  update_url   text NOT NULL DEFAULT '' CHECK (length(update_url) <= 500),
  note         text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- A real reference rather than a bare uuid, and `ON DELETE SET NULL` so it
  -- tolerates the account being gone: "who last raised the minimum build" is a
  -- question that should join to a person, and this is the one lever in the
  -- product where that answer is worth having. The cost is that these tables
  -- become cascade dependents of `accounts` — see the note above the seed.
  updated_by   uuid REFERENCES accounts ON DELETE SET NULL,

  -- The trap, closed. A minimum with no destination is a wall with no door.
  CHECK (min_build = 0 OR update_url <> ''),
  -- And the destination has to be a store, not a placeholder somebody meant to
  -- come back to.
  CHECK (update_url = '' OR update_url ~ '^https://')
);
-- Seeded here, and re-seeded by anything that empties it. Worth knowing that
-- `updated_by` makes these tables dependents of `accounts`, so a
-- `TRUNCATE accounts CASCADE` — which no production path does and every test
-- file does — takes the lever's rows with it.
--
-- AND THREE TEST FILES PUT THEM BACK, which is why a test that reads this table
-- must OWN ITS ROWS rather than merely beware of TRUNCATE. Measured, each file
-- run alone against an empty `app_version` (`mokawlon-2f` and `mokawlon-52`,
-- independently):
--
--     0020_identity           leaves 0 rows   (TRUNCATE accounts … CASCADE)
--     0175_account_deletion   leaves 0 rows   (same)
--     0170_config             leaves 3
--     0190_rls                leaves 3        -- inserts for its own fixture
--     as-the-app-role         leaves 3        -- same
--
-- `backend/db`'s test script pins `--test-concurrency=1`, so the order is fixed
-- and `0190_rls` runs after `0175_account_deletion`: the last word always
-- belongs to a file that recreates the rows. A test reading this table therefore
-- sees a state decided by which files ran before it, the standard order happens
-- to end in a restore, and CI can never surface the dependency. It bites only
-- someone running a single file.
--
-- So the rule is INSERT … ON CONFLICT in the test that needs the rows, not a
-- restore added to the files that truncate — adding restores there would make
-- the masking stronger. `backend/api/test/app-version.db.test.ts` carries the
-- worked example, including why the resulting failure accused a CHECK
-- constraint that was never absent.
INSERT INTO app_version (platform, min_build, note) VALUES
  ('ios',     0, 'يُرفع يوم التحويل بعد نشر البناء في المتجر'),
  ('android', 0, 'يُرفع يوم التحويل بعد نشر البناء في المتجر'),
  ('web',     0, 'لا ينطبق على الويب');

-- ---------------------------------------------------------------------------
-- app_config — everything else the platform reads about itself
-- ---------------------------------------------------------------------------
-- `config/wathq` seeds itself on first use "so it exists and is editable in the
-- console from the moment this is deployed", which is the right instinct and
-- the reason this is a key/value table rather than a column per setting.
--
-- `serverConfig` does NOT land here, and that is deliberate: it held the OTP
-- pepper, and `firestore.rules` denies it to every client in both directions.
-- A secret in a table is a secret in every backup and every replica of that
-- table. It lives in sops now and reaches the API as an environment variable,
-- which is the only place it was ever safe.
CREATE TABLE app_config (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z][a-zA-Z0-9_]{2,40}$'),
  value      jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object'
                                   AND jsonb_key_count(value) <= 60),
  note       text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  -- A setting a client may read. `false` is for anything the API reads on the
  -- caller's behalf but never hands over.
  is_public  boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES accounts ON DELETE SET NULL
);
INSERT INTO app_config (key, value, note) VALUES
  ('wathq', jsonb_build_object(
     'baseUrl', 'https://api.wathq.sa',
     'crPath', '/v5/commercialregistration/info',
     'authHeader', 'apiKey', 'authPrefix', '',
     'namePaths', jsonb_build_array('crName', 'name', 'entityName',
                                    'data.crName', 'data.name',
                                    'commercialRegistration.name')),
   'إعدادات واثق. المفتاح نفسه في sops وليس هنا.');

CREATE INDEX app_config_editor  ON app_config  (updated_by) WHERE updated_by IS NOT NULL;
CREATE INDEX app_version_editor ON app_version (updated_by) WHERE updated_by IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Consent, recorded rather than written
-- ---------------------------------------------------------------------------
-- The three consent columns on `accounts` were in the app's UPDATE grant, so a
-- client could record acceptance dated 2000, or 2099, of a terms version never
-- published (`mokawlon-3a`). Production has never recorded consent at all — the
-- «الموافقة على الشروط» checkbox is local widget state — so these rows are the
-- first consent record the platform will have. They carry the server's clock
-- and the version actually published.
--
-- EACH TEXT HAS ITS OWN VERSION, AND EACH IS ACCEPTED WHERE IT IS SHOWN. A
-- version is a fingerprint of the text itself: the terms the sign-up screen
-- shows, and the privacy policy the app shows. A test recomputes both from the
-- generated copies, and the website's drift test holds those copies to the Dart
-- they come from, so an edit to either text fails until its version moves with
-- it, which is exactly the moment consent has to be asked for again. The privacy
-- half used to be a date, and the website's copy had already drifted under that
-- same date (`mokawlon-2f`). They are accepted separately because they are shown
-- separately: both sign-up screens show the terms, and the privacy policy only
-- later, from the profile page, so recording privacy acceptance from the terms
-- checkbox recorded consent to a text nobody was shown (`mokawlon-2f`).
INSERT INTO app_config (key, value, note) VALUES
  ('legal', jsonb_build_object('terms', 'terms-6b5c2e4f8c80', 'privacy', 'privacy-bef9fcef67c2'),
   'the terms and the privacy policy, each named by a fingerprint of its own text');

-- A published version has to fit the column that records it. One that did not
-- would fail that column's CHECK inside the acceptance, and read to the screen
-- as "not the version currently published", looping (`mokawlon-2f`).
ALTER TABLE app_config ADD CONSTRAINT app_config_legal_versions_fit
  CHECK (key <> 'legal'
         OR (coalesce(length(value->>'terms'), 0) BETWEEN 1 AND 40
             AND coalesce(length(value->>'privacy'), 0) BETWEEN 1 AND 40));

-- Every acceptance, kept. `accounts` holds the current one of each text; this
-- holds them all, so a person who accepted one version of the terms and later
-- another has both on record, each with its date: the evidence a PDPL question
-- asks for (`mokawlon-e6`, `mokawlon-2f`). Re-accepting a version already
-- accepted adds nothing and moves no date. A row is a record, so `deny_change`
-- refuses UPDATE and DELETE to everyone but the ETL, and the account it is about
-- is never removed (decision L), so the reference refuses a delete rather than
-- taking the evidence with it.
CREATE TABLE account_consents (
  account_id  uuid NOT NULL REFERENCES accounts ON DELETE RESTRICT,
  document    text NOT NULL CHECK (document IN ('terms', 'privacy')),
  version     text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, document, version)
);
CREATE TRIGGER account_consents_append_only BEFORE UPDATE OR DELETE ON account_consents
  FOR EACH ROW EXECUTE FUNCTION deny_change();
REVOKE INSERT, UPDATE, DELETE ON account_consents FROM mokawlon_app;
-- Every row is somebody's, and analytics is nobody, so a SELECT here could only
-- ever answer zero, which reads as "nobody consented".
REVOKE ALL ON account_consents FROM mokawlon_ro;

-- The one way consent is recorded, for either text. The caller names the
-- version it showed, and one that is not the published version is refused, so a
-- screen still showing yesterday's text cannot consent to today's. The first
-- acceptance of a version is the record: accepting it again returns that first
-- date, and two acceptances in flight together leave one row and one date,
-- because the second waits on the first's insert and then reads it. The screen
-- names the text it showed, and a name that is neither text is refused as the
-- caller's mistake: read as a stale screen, it would be told to show the text
-- again, forever.
CREATE FUNCTION account_record_consent(p_document text, p_version text) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); published text; stamped timestamptz; gone timestamptz;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'consent belongs to a signed-in account' USING ERRCODE = '42501';
  END IF;
  -- A SESSION MAY NAME AN ACCOUNT THAT IS NOT THERE. `app.account_id` is a
  -- string the API sets, and nothing above proves it points at a row — so an id
  -- that never existed reached the INSERT and came back as a raw foreign-key
  -- violation naming a constraint, which reads in a log as a schema fault
  -- rather than a caller one (`mokawlon-e6`).
  SELECT a.deleted_at INTO gone FROM accounts a WHERE a.id = me;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- AND A DELETED ACCOUNT DOES NOT AGREE TO ANYTHING. Decision L keeps the row
  -- as a record, not as somebody who can consent, and a consent stamped after a
  -- deletion is evidence of something that did not happen (`mokawlon-e6`).
  IF gone IS NOT NULL THEN
    RAISE EXCEPTION 'a deleted account does not record consent' USING ERRCODE = '42501';
  END IF;
  IF p_document IS NULL OR p_document NOT IN ('terms', 'privacy') THEN
    RAISE EXCEPTION 'consent is to the terms or to the privacy policy' USING ERRCODE = '22023';
  END IF;
  IF p_version IS NULL THEN
    RAISE EXCEPTION 'consent names the version it was shown' USING ERRCODE = '22023';
  END IF;
  SELECT c.value->>p_document INTO published FROM app_config c WHERE c.key = 'legal';
  IF published IS NULL OR p_version <> published THEN
    RAISE EXCEPTION 'that is not the version currently published; show the current text again'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO account_consents (account_id, document, version)
  VALUES (me, p_document, published)
  ON CONFLICT (account_id, document, version) DO NOTHING;
  SELECT k.accepted_at INTO stamped FROM account_consents k
   WHERE k.account_id = me AND k.document = p_document AND k.version = published;
  IF p_document = 'terms' THEN
    UPDATE accounts SET terms_accepted_at = stamped, terms_version = published
     WHERE id = me AND (terms_version IS DISTINCT FROM published
                        OR terms_accepted_at IS DISTINCT FROM stamped);
  ELSE
    UPDATE accounts SET privacy_accepted_at = stamped, privacy_version = published
     WHERE id = me AND (privacy_version IS DISTINCT FROM published
                        OR privacy_accepted_at IS DISTINCT FROM stamped);
  END IF;
  RETURN stamped;
END $$;
GRANT EXECUTE ON FUNCTION account_record_consent(text, text) TO mokawlon_app;

CREATE VIEW app_config_public WITH (security_invoker = true) AS
  SELECT key, value FROM app_config WHERE is_public;

-- Read by everyone, written by nobody but a deploy. Both tables.
REVOKE INSERT, UPDATE, DELETE ON app_version, app_config FROM mokawlon_app;
CREATE TRIGGER app_config_touch BEFORE UPDATE ON app_config
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER app_version_touch BEFORE UPDATE ON app_version
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------------------
-- legacy_slugs — the 301s
-- ---------------------------------------------------------------------------
-- Every public URL in this product is about to change shape. `/contractor/+966…`
-- is 2,513 sitemap entries where the phone IS the URL; `/marketplace/{phone}__{date}`
-- is 624 more; `/requests/{date}` is a timestamp with spaces in it. They keep
-- working, as 301s, for at least a year.
--
-- The application role cannot write this table at all, and `slug_retire()` —
-- the only door — derives the slug from the row rather than accepting one. Both
-- halves are needed: a redirect somebody can re-point sends a crawler at a row
-- its owner does not own, and a redirect somebody can CLAIM takes an address
-- its owner earned. The second is the one worth more, because the sitemap
-- publishes the addresses.
CREATE TABLE legacy_slugs (
  entity      notification_target NOT NULL,
  old_slug    text NOT NULL CHECK (length(old_slug) BETWEEN 1 AND 200),
  entity_id   uuid NOT NULL,
  -- Kept so a 301 that turns out to be wrong can be traced to the run that
  -- wrote it rather than argued about.
  moved_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity, old_slug)
);
CREATE INDEX legacy_slugs_target ON legacy_slugs (entity, entity_id);
REVOKE INSERT, UPDATE, DELETE ON legacy_slugs FROM mokawlon_app;

-- Retiring a slug. **The slug is derived from the row, never supplied**, and
-- that is the whole guard rather than a detail of it.
--
-- The first version took `p_old` and checked only that the row it pointed AT
-- belonged to the caller. But the value here is in the slug, not the
-- destination: the sitemap publishes 2,513 contractor URLs, so an attacker does
-- not have to guess which strings are worth taking — they are listed. Claiming
-- every one of them, pointed at your own page, was a single `generate_series`,
-- and a genuine ETL run afterwards was discarded by `ON CONFLICT DO NOTHING`
-- without being told. A year of inbound links and all the crawler equity for
-- those contractors would have redirected to the squatter.
--
-- A slug you can only register if your row already holds it cannot be squatted,
-- and there is no string left to validate. The ETL does not call this at all —
-- it owns the table and writes the legacy map directly, which is right, because
-- it is the only thing that knows what a Firestore path used to mean.
CREATE FUNCTION slug_retire(p_entity notification_target, p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner_ uuid; slug_ text; held uuid;
BEGIN
  SELECT o, s INTO owner_, slug_ FROM (
    SELECT customer_id  AS o, slug AS s FROM requests      WHERE p_entity = 'request'     AND id = p_id
    UNION ALL
    SELECT owner_id,     slug           FROM properties    WHERE p_entity = 'property'    AND id = p_id
    UNION ALL
    SELECT owner_id,     slug           FROM listings      WHERE p_entity = 'listing'     AND id = p_id
    UNION ALL
    SELECT publisher_id, slug           FROM sponsored_ads WHERE p_entity = 'sponsoredAd' AND id = p_id
    UNION ALL
    SELECT id,           slug           FROM accounts      WHERE p_entity = 'worker'      AND id = p_id
  ) row_;
  IF owner_ IS NULL THEN
    RAISE EXCEPTION 'no such row to redirect from' USING ERRCODE = '23503';
  END IF;
  IF NOT app_is_etl() AND owner_ IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a redirect is retired by the row that holds it' USING ERRCODE = '42501';
  END IF;
  -- `accounts.slug` is the one of the five that is nullable, so an account that
  -- never had a directory page can ask to retire one. Refused here rather than
  -- left to the NOT NULL on `legacy_slugs`: a constraint violation in the log
  -- reads like a schema bug rather than a caller mistake, and the next person
  -- reading it will not know which it is.
  IF coalesce(slug_, '') = '' THEN
    RAISE EXCEPTION 'this row has no address to retire' USING ERRCODE = '42704';
  END IF;

  -- And a conflict is never silent. Two rows cannot hold one slug — each table
  -- has a UNIQUE on it — so a clash means this string already redirects
  -- somewhere else, and discarding that quietly is how a real mapping is lost.
  SELECT entity_id INTO held FROM legacy_slugs
   WHERE entity = p_entity AND old_slug = slug_;
  -- Same correction as `nafath_assert`, same reason: `held <> NULL` is NULL, so
  -- "that address already redirects somewhere else" stopped refusing when the
  -- caller passed no id. `IS DISTINCT FROM` returns a boolean and never NULL,
  -- which is the idiom this schema already uses everywhere else — including
  -- eight lines below, in this same function.
  IF held IS NOT NULL AND held IS DISTINCT FROM p_id THEN
    RAISE EXCEPTION 'that address already redirects somewhere else' USING ERRCODE = '23505';
  END IF;

  INSERT INTO legacy_slugs (entity, old_slug, entity_id)
  VALUES (p_entity, slug_, p_id)
  ON CONFLICT (entity, old_slug) DO NOTHING;
  RETURN slug_;
END $$;

-- ## The other half: an address has one owner
--
-- Deriving the slug at retirement moved the trust boundary from the parameter
-- to the row's own `slug` — and the row's slug is supplied by the same caller,
-- one statement earlier. Create a row holding a valuable old address, retire
-- it, and the squat is back.
--
-- Running the ETL first does not fix that; it splits the address instead. The
-- clash guard refuses the retire, correctly, and the caller keeps the live slug
-- anyway — so one address means two things and which one a visitor gets is the
-- handler's lookup order. That is a worse end state than the original, because
-- the original at least left the redirect map internally consistent.
--
-- So the constraint belongs at assignment. Once the ETL has loaded the legacy
-- map, that namespace is reserved: a live row may not take an address that
-- already redirects to a different row. It also gives the load order a reason —
-- `legacy_slugs` wants loading early, not at cutover.
-- slug_resolve — what a 301 actually needs, and the only thing it needs.
--
-- `legacy_slugs` is unreadable to every role. That is not caution: `old_slug`
-- for a `worker` IS `accounts.legacy_phone`, verbatim, beside the account id,
-- and `app_hide_cols` denies `mokawlon_ro` that column deliberately. Granting
-- `SELECT` on this table — which an earlier version did, to make redirects
-- work — hands out 3,071 phone numbers through a column whose name contains
-- nothing phone-shaped. The listing form is `{phone}__{date}`, which the
-- sitemap already declines to publish for the same reason.
--
-- The distinction that was missed: "a crawler already holds this address" is
-- true of a LOOKUP and false of a grant. Holding `/contractor/+9665…` is
-- holding one number. `USING (true)` grants the SET, and nobody holds the set.
--
-- So: one address in, one row out, and no way to enumerate. A caller who
-- already has an address learns where it went; a caller who has none learns
-- nothing. No authorisation check, deliberately — resolving a published address
-- is what an anonymous visitor following a year-old link does, and it is the
-- whole purpose. (`mokawlon-40`.)
CREATE FUNCTION slug_resolve(p_entity notification_target, p_old_slug text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT entity_id FROM legacy_slugs
   WHERE entity = p_entity AND old_slug = p_old_slug
$$;
REVOKE ALL ON FUNCTION slug_resolve(notification_target, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION slug_resolve(notification_target, text) TO mokawlon_app;

-- SECURITY DEFINER, and it is not optional.
--
-- This ran as the INVOKING role. `legacy_slugs` had RLS enabled with no policy,
-- so for `mokawlon_app` the SELECT below returned nothing, `held` came back
-- NULL, and the guard fell through — every published address adoptable by a
-- live row, with every test green, because the tests run as the owner and a
-- table owner is not subject to its own RLS.
--
-- The policy is fixed too, and this does not depend on it: a guard that
-- consults a table the caller may not see is a guard that fails open, and that
-- property must not rest on a policy somebody could narrow later.
-- (`mokawlon-3a`.)
CREATE FUNCTION trg_slug_not_reserved() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE held uuid; kind notification_target;
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  kind := CASE TG_TABLE_NAME
            WHEN 'requests'      THEN 'request'
            WHEN 'properties'    THEN 'property'
            WHEN 'listings'      THEN 'listing'
            WHEN 'sponsored_ads' THEN 'sponsoredAd'
            WHEN 'accounts'      THEN 'worker'
          END::notification_target;
  SELECT entity_id INTO held FROM legacy_slugs
   WHERE entity = kind AND old_slug = NEW.slug;
  IF held IS NOT NULL AND held <> NEW.id THEN
    RAISE EXCEPTION 'that address already belongs to somebody else'
      USING ERRCODE = '23505', CONSTRAINT = 'legacy_slugs_reserved';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER requests_slug_not_reserved BEFORE INSERT OR UPDATE OF slug ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_slug_not_reserved();
CREATE TRIGGER properties_slug_not_reserved BEFORE INSERT OR UPDATE OF slug ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_slug_not_reserved();
CREATE TRIGGER listings_slug_not_reserved BEFORE INSERT OR UPDATE OF slug ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_slug_not_reserved();
CREATE TRIGGER sponsored_ads_slug_not_reserved BEFORE INSERT OR UPDATE OF slug ON sponsored_ads
  FOR EACH ROW EXECUTE FUNCTION trg_slug_not_reserved();
CREATE TRIGGER accounts_slug_not_reserved BEFORE INSERT OR UPDATE OF slug ON accounts
  FOR EACH ROW EXECUTE FUNCTION trg_slug_not_reserved();

-- ---------------------------------------------------------------------------
-- The migration's own bookkeeping
-- ---------------------------------------------------------------------------
-- `REVIEWS_MIGRATION.md:41` records four defects from migrating ONE collection's
-- shape, two of them data loss, none caught by the emulator. These three tables
-- are what make the next one diagnosable in SQL instead of by re-reading a log.
CREATE TABLE migration_runs (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  collection  text NOT NULL CHECK (length(collection) BETWEEN 1 AND 60),
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  source_rows int  CHECK (source_rows  IS NULL OR source_rows  >= 0),
  loaded_rows int  CHECK (loaded_rows  IS NULL OR loaded_rows  >= 0),
  quarantined int  CHECK (quarantined  IS NULL OR quarantined  >= 0),
  -- sha256 over the exported JSONL, so "is this the file we loaded" is a
  -- question with an answer.
  source_digest bytea CHECK (source_digest IS NULL OR length(source_digest) = 32),
  notes       text NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
  -- The acceptance test, as a column: every source row is either loaded or
  -- quarantined, and a run that cannot say so is not finished.
  CHECK (finished_at IS NULL
         OR (source_rows IS NOT NULL AND loaded_rows IS NOT NULL
             AND quarantined IS NOT NULL
             AND source_rows = loaded_rows + quarantined))
);
CREATE INDEX migration_runs_of ON migration_runs (collection, started_at DESC, id);

-- The identity map, and it is never dropped: it is the only thing that can
-- answer "which row is `users/+966501234567` now" once the phones are gone.
-- ---------------------------------------------------------------------------
-- migration_files — the checksum `node-pg-migrate` does not keep
--
-- It matches applied migrations by NAME and stores nothing else, so a database
-- that ran an older version of `0090_listings.sql` sees nothing to do and says
-- nothing. §"When these files freeze" permits editing an applied migration in
-- place until the first ETL run against real data, and justifies it because
-- "every database is one `./sql/dev-up.sh` away from being rebuilt from
-- empty" — which is true, and leaves nothing to tell you WHICH database is one
-- of the ones that needs it.
--
-- That is not hypothetical: `legacy_contact_phone` was added to three tables
-- in place, and a reviewer's container ran 29 tests green against a schema
-- without it. The listings loader then dies with "column does not exist",
-- which is loud and points at the loader rather than at the database.
--
-- So the hash is recorded when a migration is first applied and NEVER updated
-- — `ON CONFLICT DO NOTHING` is the whole mechanism. A stale database keeps
-- the old hash and `schema-audit` names the file on the next `npm test`,
-- instead of a loader finding out three commits later.
CREATE TABLE migration_files (
  name        text PRIMARY KEY CHECK (length(name) BETWEEN 1 AND 120),
  sha256      bytea NOT NULL CHECK (length(sha256) = 32),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON migration_files FROM mokawlon_app, mokawlon_worker, mokawlon_ro;

-- The key is (source_path, entity), not source_path alone.
--
-- One Firestore document becomes rows in several tables — that IS the
-- migration. `users/{phone}` is an account AND a contractor profile AND its
-- trades and portfolio; keying on the path alone can record only the first of
-- those, and the second loader to touch a document collides with the first.
--
-- Found by the loaders: `contractors` could not write its own row, which
-- matters because a loader that writes no identity-map row cannot have its
-- self-reported count checked against what actually landed. So this key is
-- what makes the runner's independent count possible for every loader rather
-- than only the first one.
CREATE TABLE migration_id_map (
  source_path text NOT NULL CHECK (length(source_path) BETWEEN 1 AND 300),
  entity      text NOT NULL CHECK (length(entity) BETWEEN 1 AND 60),
  -- The row it became: a uuid for the domain tables, a TEXT key for the few
  -- whose primary key is not one — `app_config.key`, `app_version.platform`.
  --
  -- `uuid NOT NULL` meant this map could not answer for those at all, so a
  -- loader writing them had to choose between counting documents it could not
  -- map — and failing the runner's identity-map gate — and not counting them,
  -- which puts them outside the arithmetic entirely. That second option is the
  -- failure `chats` had with its nine messages. Neither is a decision anybody
  -- should be making about a settings table.
  entity_id   uuid,
  entity_key  text CHECK (entity_key IS NULL OR length(entity_key) BETWEEN 1 AND 200),
  -- Exactly one: a row naming both is ambiguous about which is the answer, and
  -- a row naming neither is not a map entry.
  CONSTRAINT migration_id_map_names_one CHECK (num_nonnulls(entity_id, entity_key) = 1),
  run_id      uuid REFERENCES migration_runs ON DELETE SET NULL,
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_path, entity)
);
-- Answering "where did this row come from" from the row's own id.
CREATE INDEX migration_id_map_by_path ON migration_id_map (source_path);
CREATE INDEX migration_id_map_entity ON migration_id_map (entity, entity_id);
CREATE INDEX migration_id_map_run ON migration_id_map (run_id) WHERE run_id IS NOT NULL;

-- What did not load, and why — by a reason code from a named list, so the
-- question "how many phones were unparseable" is a GROUP BY rather than a grep.
CREATE TABLE migration_quarantine (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  run_id      uuid REFERENCES migration_runs ON DELETE SET NULL,
  collection  text NOT NULL CHECK (length(collection) BETWEEN 1 AND 60),
  source_path text NOT NULL CHECK (length(source_path) BETWEEN 1 AND 300),
  reason      text NOT NULL CHECK (reason ~ '^[a-z][a-z_]{3,40}$'),
  -- THREE kinds of not-loaded, not two.
  --
  -- `migration_runs_check` says every source document is loaded or quarantined,
  -- and the word "quarantined" carries "somebody has to look at this". Most
  -- documents a loader produces nothing from need no look: `contractors` reads
  -- `users` and 548 of them are customers, which is the data being correct.
  -- Filtering them before counting was the original bug — the loader chose its
  -- own denominator, so `2521 = 2518 + 3` balanced regardless of what the
  -- filter dropped, and five documents matching neither `wasCustomer === false`
  -- nor `=== true` fell through a strict equality into nothing at all.
  --
  -- Recording them instead makes the arithmetic cover every source document.
  -- `kind` is what keeps the register readable afterwards: without it, three
  -- rows a person must decide about sit among 553 they must not, which is the
  -- same "counted and undecided reads as handled" this table was built against.
  --
  --   blocked  — a real thing is missing. Decide what to do about it.
  --   expected — the loader correctly produced nothing. Recorded so it can be
  --              counted and audited, not so it can be read every morning.
  --
  -- Text plus a CHECK rather than an enum with a vocabulary table, which is
  -- what `complaint_statuses` and `report_targets` next door do. Deliberate:
  -- those exist because a label has to be rendered to a user in Arabic, and
  -- nothing renders this — it is an operator's word, it has two values, and
  -- `reason` beside it is already text plus a regex.
  kind        text NOT NULL DEFAULT 'blocked' CHECK (kind IN ('blocked','expected')),
  -- A DIFFERENT question from `kind`, and the reason it is a second column.
  --
  --   kind               — must a person decide about this row?
  --   counts_as_document — is this row a source document?
  --
  -- `addPart` records `{doc}#services[21]` for a service that did not load
  -- while its contractor did. That row is `blocked` (somebody should look) and
  -- is NOT a document: the document is on both sides of the arithmetic, so
  -- counting it would make the run refuse to close. Both facts were carried by
  -- one column and a `#` in a string, which is a convention to grep, not a
  -- thing to build a gate on. (`mokawlon-90`.)
  counts_as_document boolean NOT NULL DEFAULT true,
  detail      text NOT NULL DEFAULT '' CHECK (length(detail) <= 2000),
  -- The line as exported. A quarantined row that does not carry its own source
  -- is a row nobody can re-decide about.
  source_json jsonb,
  at          timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution  text NOT NULL DEFAULT '' CHECK (length(resolution) <= 300)
);
CREATE INDEX migration_quarantine_reason ON migration_quarantine (reason, at DESC, id);
-- The queue a person actually works: open AND blocked. Partial on both, so the
-- 553 expected rows are not paged through to find the three that matter.
CREATE INDEX migration_quarantine_open ON migration_quarantine (collection, at DESC, id)
  WHERE resolved_at IS NULL AND kind = 'blocked';
CREATE INDEX migration_quarantine_kind ON migration_quarantine (run_id, kind)
  WHERE run_id IS NOT NULL;
CREATE INDEX migration_quarantine_run ON migration_quarantine (run_id) WHERE run_id IS NOT NULL;

-- None of it is the application's, in either direction: these tables name
-- Firestore paths, which are phone numbers.
REVOKE ALL ON migration_runs, migration_id_map, migration_quarantine
  FROM mokawlon_app, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- One identity, one account
-- ---------------------------------------------------------------------------
-- `nafathIdentities` existed to answer exactly this, and `account_identity`
-- answers it with a UNIQUE on the blind index instead. This is the door the
-- callback comes through — it cannot read whose identity a hash belongs to, and
-- neither can its caller: it answers `taken`, and the account it names is
-- always the caller's own.
-- ONE NATIONAL ID, ONE ACCOUNT — and a user could undo that for themselves.
-- `mokawlon-3a` proved it as the app role across four connections:
--
--     A inserts national_id_hmac X         succeeds
--     B inserts the SAME X                 REFUSED  (the unique index working)
--     A deletes its own binding            succeeds
--     B inserts X again                    SUCCEEDS
--
-- So the constraint that enforces one identity per person was removable by the
-- person it constrains — and `accounts.nafath_verified_at` SURVIVES the
-- deletion, so A keeps everything Nafath bought it while holding no identity
-- record. That column gates property posting at `0080`, which makes it one
-- national ID standing behind two posting-enabled accounts.
--
-- The grants were redundant: `nafath_assert` below is the only legitimate
-- writer, it runs as owner, and it does the INSERT with `ON CONFLICT DO UPDATE`
-- and sets `nafath_verified_at` in the same body. Revoking INSERT also closes
-- the lesser half 3a was careful to grade separately — a user could insert an
-- arbitrary hmac with `provider = 'nafath'`, which buys nothing directly
-- because only the definer sets the trust column, but is still a row claiming
-- an identity provider asserted something it did not.
--
-- UPDATE was left to the column grants, on the grounds that 3a's measurement
-- covered INSERT and DELETE, and those grants still reached `full_name_ar`: the
-- app rewrote a Nafath-asserted name, one row (`mokawlon-90`, then `mokawlon-3a`
-- measuring the fix). It is closed at its cause, the lock list in `0020`, which
-- now names that column too, so the app holds no UPDATE here at all. One
-- mechanism rather than a second REVOKE beside it, so that each is a guard a
-- test can see go.
REVOKE INSERT, DELETE ON account_identity FROM mokawlon_app;

CREATE FUNCTION nafath_assert(p_account uuid, p_hmac bytea, p_enc bytea,
                              p_name text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE holder uuid; bound bytea; broken text;
BEGIN
  IF NOT app_is_system() AND NOT app_is_etl() THEN
    RAISE EXCEPTION 'the identity provider answers to the worker' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR p_hmac IS NULL THEN
    RAISE EXCEPTION 'an assertion names the account it binds and the identity it binds it to'
      USING ERRCODE = '22023';
  END IF;
  -- ONE ASSERTION PER ACCOUNT AT A TIME. Everything below reads the binding and
  -- then writes it, and two assertions for one account in flight together each
  -- read "no binding yet", so the second's upsert replaced the first's identity
  -- instead of being told it differs (`mokawlon-e6`). Holding the account row
  -- makes the second wait, and then read what the first wrote. An account that
  -- is not there is refused here by name, rather than by a constraint on the
  -- insert.
  --
  -- LOCK ORDER: `accounts`, then `account_identity`. Anything else that writes
  -- both, such as an identity loader or the deletion tombstone, takes them in
  -- this order, or two of them can deadlock.
  PERFORM 1 FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- A DIFFERENT PERSON IS NOT A NEW NAME. An account bound to one identity that
  -- passed Nafath as another was silently re-bound by the upsert below: the
  -- person behind every listing it holds changed, with no record that the first
  -- ever held it, and the first identity was freed for another account
  -- (`mokawlon-e6`). Whether a re-bind should ever be allowed is the owner's
  -- question (YOUR-STEPS, "Still to ask"); until it is answered it is refused,
  -- which is the side that loses nothing. Asked before the holder check, so the
  -- answer describes this account's own binding and never confirms that the
  -- other identity belongs to somebody.
  SELECT i.national_id_hmac INTO bound FROM account_identity i WHERE i.account_id = p_account;
  IF bound IS NOT NULL AND bound IS DISTINCT FROM p_hmac THEN
    RETURN 'identity_mismatch';
  END IF;
  SELECT account_id INTO holder FROM account_identity WHERE national_id_hmac = p_hmac;
  -- `IS DISTINCT FROM`, not `<>`, and `holder IS NOT NULL AND` is not enough:
  -- the NULL that matters is `p_account`, and `holder <> NULL` is NULL, so
  -- `true AND NULL` is NULL and this refusal never fired. "This identity
  -- already belongs to somebody else" stopped refusing for a caller who passed
  -- no account. Latent — only the worker and the ETL reach this — and it is the
  -- same shape as the one that was not latent two functions over.
  --
  -- The `IS NOT NULL` on the line was on the COLUMN, which is why a lint that
  -- cleared a guard for containing the phrase would have cleared exactly this.
  -- (`mokawlon-90`, listing the eight guards their own lint could not see.)
  IF holder IS NOT NULL AND holder IS DISTINCT FROM p_account THEN
    RETURN 'identity_taken';
  END IF;

  -- AND ONE ACCOUNT PER IDENTITY, EVEN AT THE SAME MOMENT. The holder check
  -- cannot see a claim of the same identity still in flight for another
  -- account, so the second insert waited on the unique index and then failed
  -- with a raw unique violation: a person who tapped Nafath on two devices got
  -- an error instead of this function's answer (`mokawlon-e6`). The index stays
  -- the arbiter, and its refusal is translated by the constraint's declared
  -- name, so any other violation still surfaces as itself. The name is kept to
  -- the column's own width.
  BEGIN
    INSERT INTO account_identity (account_id, national_id_hmac, national_id_enc,
                                  full_name_ar, provider, asserted_at)
    VALUES (p_account, p_hmac, p_enc, left(coalesce(p_name, ''), 200), 'nafath', now())
    ON CONFLICT (account_id) DO UPDATE
      SET national_id_hmac = EXCLUDED.national_id_hmac,
          national_id_enc = EXCLUDED.national_id_enc,
          full_name_ar = EXCLUDED.full_name_ar,
          asserted_at = now();
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS broken = CONSTRAINT_NAME;
    IF broken = 'account_identity_national_id_hmac_key' THEN
      RETURN 'identity_taken';
    END IF;
    RAISE;
  END;

  UPDATE accounts SET nafath_verified_at = now() WHERE id = p_account;
  RETURN 'verified';
END $$;

-- ---------------------------------------------------------------------------
-- Where every field lands
-- ---------------------------------------------------------------------------
--   config/appVersion: minBuildIos minBuildAndroid updateUrlIos
--     updateUrlAndroid updateUrl  -> app_version, one row per platform, with
--     the fallback resolved at write time rather than at read time
--   config/wathq                  -> app_config['wathq']
--   serverConfig/*                -> dropped: it held the OTP pepper, and a
--     secret in a table is a secret in every backup of that table. sops.
--   nafathIdentities/{hash}       -> account_identity, whose UNIQUE on the
--     blind index IS the collection's whole purpose
--
-- `legacy_slugs`, `migration_runs`, `migration_id_map` and `migration_quarantine`
-- are [new]: there is no Firestore document behind any of them, because Firestore
-- had no migration to record.
