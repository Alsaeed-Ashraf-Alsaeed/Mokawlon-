-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Identity: the account, what proves it, and what a session is.
--
-- ## Every column has a stated origin
--
-- Columns are marked in one of three ways, and nothing is here without one:
--
--   [doc]     the field exists in `users/{phone}` today. The ETL fills it.
--   [derived] computed from something that exists — a folded name, a city id
--             resolved from a stored string, a timestamp parsed from a stamp.
--   [new]     capacity this product needs and has nowhere to put today. It is
--             NULL after the ETL and stays NULL until something writes it, and
--             saying so here is the difference between "not implemented yet"
--             and "genuinely empty" for whoever reads the table next.
--
-- The full write shape of a user document, from `company_model.dart` toJson
-- plus the read-only fields its fromJson accepts, is: name, location, date,
-- serial, services, phone, stars, wasCustomer, jobsDone, imageUrl, hourlyRate,
-- goods, aboutMe, projects, isAvailable, quoteResponses, quoteResponseMinutes,
-- assessments, comments, commulativeRating, ratingCount, ratingScore,
-- criteriaAvg, ratingUpdatedAt, verificationStatus, verifiedAt,
-- verificationNote, nafathVerified, nafathVerifiedAt. The contractor half of
-- that list — everything about trades, ratings, portfolio and availability —
-- lands in `0030_contractors`; this migration takes the account half.
--
-- ## The identity change
--
-- `uid == phone` today, all the way down: document ids, chat thread ids, review
-- keys. Here the account has a uuidv7 and the phone is a UNIQUE verified
-- attribute beside it. That costs one lookup table in the ETL and buys three
-- things: a phone can change, no foreign key carries personal data, and
-- `firestore.rules:577-593`'s bulk export — "one unbounded collection group
-- query was a bulk export of every customer in the Kingdom, the last one
-- straight off the parent id" — stops being expressible.

-- Up Migration

-- ---------------------------------------------------------------------------
-- app_hide_cols — the SELECT companion to app_lock_cols
-- ---------------------------------------------------------------------------
-- Same problem, other verb. `GRANT SELECT ON t` is a table-level privilege and
-- revoking one column from it does nothing: the grant is not a set of columns
-- that can have one taken out. The only way to say "every column except these"
-- is to revoke the table grant and re-grant the rest, which is a list that
-- goes stale the moment a column is added.
--
-- Discovered by a test rather than by reasoning: `mokawlon_ro` could still
-- read `accounts.phone` and `mokawlon_app` could still read
-- `moderators.totp_secret_enc`, both after a column REVOKE that looked like it
-- had worked.
CREATE FUNCTION app_hide_cols(tbl regclass, target regrole, hidden text[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO cols
    FROM pg_attribute
   WHERE attrelid = tbl AND attnum > 0 AND NOT attisdropped
     AND attname <> ALL (hidden);
  EXECUTE format('REVOKE SELECT ON %s FROM %s', tbl, target);
  IF cols IS NOT NULL THEN
    EXECUTE format('GRANT SELECT (%s) ON %s TO %s', cols, tbl, target);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- accounts
-- ---------------------------------------------------------------------------
CREATE TABLE accounts (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),

  -- [doc] The document id today, and still the thing a person proves. Verified
  -- by OTP, never a foreign key, and absent from every JWT.
  --
  -- Nullable, which looks wrong until you ask what the ETL does with a document
  -- id `norm_phone` refuses — and it refuses real ones: `9663000000000` (the
  -- number 0001's own comment says reached the WhatsApp gateway), a Riyadh
  -- landline `96612345678`, and anything typed in Arabic-Indic digits, since
  -- `norm_phone` strips them rather than folding them. `NOT NULL` there means
  -- the account does not load, and an account that does not load takes its
  -- requests, its reviews and its chats with it.
  --
  -- This is the shape the schema already uses for a place that will not
  -- resolve: `city_id` is nullable and `location_raw` keeps what was stored.
  -- The same answer, applied to identity. A row with no `phone` exists, owns
  -- its history, and cannot sign in until somebody corrects the number — which
  -- is recoverable, and a missing row is not.
  phone               text UNIQUE CHECK (phone IS NULL OR phone ~ '^\+[0-9]{6,15}$'),
  -- [doc] The document id verbatim, whatever shape it was in. UNIQUE, so two
  -- ids that normalise to the same number — `+966500000185` and `966500000185`
  -- are two documents — both load, and the collision is a row to look at rather
  -- than a unique violation the loader might read as "already done".
  legacy_phone        text UNIQUE CHECK (legacy_phone IS NULL OR length(legacy_phone) <= 40),
  -- [derived] When the OTP that proved it was accepted. NULL for a row the ETL
  -- created from a document whose owner has not signed in since.
  phone_verified_at   timestamptz,
  -- [new] A changed number, kept for support: "I used to be on +9665…".
  previous_phone      text CHECK (previous_phone IS NULL OR previous_phone ~ '^\+[0-9]{6,15}$'),
  phone_changed_at    timestamptz,

  -- [doc] name, 120 (firestore.rules isString('name', 120))
  name                text NOT NULL DEFAULT '' CHECK (length(name) <= 120),
  -- [derived] Folded for search and for the trigram index. See ar_fold.
  name_folded         text GENERATED ALWAYS AS (ar_fold(name)) STORED,
  -- [derived] The public URL. Arabic words plus a short suffix, so a profile
  -- link stops being `/contractor/+9665…` — 2,513 indexed pages that publish a
  -- phone number in the path.
  slug                text UNIQUE CHECK (slug IS NULL OR (length(slug) BETWEEN 1 AND 120 AND slug !~ '[/[:space:]]')),

  -- [derived] `location` is a city name today, matched against the catalogue.
  -- NULL means it did not resolve: the sentinel `الكل`, an empty string, or a
  -- spelling no alias covers. `location_raw` keeps what was actually stored so
  -- the row can be repaired rather than guessed at.
  city_id             smallint REFERENCES cities,
  region_id           smallint REFERENCES regions,
  location_raw        text CHECK (location_raw IS NULL OR length(location_raw) <= 60),
  -- [new] A default map pin, for a contractor who works from a yard.
  location            point CHECK (location IS NULL OR
                        (location[1] BETWEEN 15 AND 33 AND location[0] BETWEEN 34 AND 56)),

  -- [doc] imageUrl, 800
  image_url           text NOT NULL DEFAULT '' CHECK (length(image_url) <= 800),
  -- [doc] aboutMe, 2000
  about_me            text NOT NULL DEFAULT '' CHECK (length(about_me) <= 2000),
  -- [new] Contact, which no account carries today. The complaints form already
  -- collects one, REGA correspondence wants one, and a receipt has to go
  -- somewhere.
  email               text CHECK (email IS NULL OR (length(email) <= 120 AND email ~ '^[^@[:space:]]+@[^@[:space:].]+\.[^@[:space:]]+$')),
  email_verified_at   timestamptz,

  -- [doc] wasCustomer, inverted into the thing it actually means. The
  -- directory's whole filter is `where('wasCustomer', isEqualTo: false)`, and
  -- sixteen of the fifty-eight composite indexes existed to carry it. It is
  -- signup intent, not capability: a customer who later quotes for work gets a
  -- contractor profile without this changing, which is why it is kept rather
  -- than inferred from the join.
  signed_up_as        party_role NOT NULL DEFAULT 'customer',

  -- [doc] Server-owned throughout: `serverOwnedOnCreate`/`OnUpdate` refuse
  -- every client write of these five, and the column grants at the end of this
  -- file say the same thing to the app role.
  verification_status verification_status NOT NULL DEFAULT 'unverified',
  verified_at         timestamptz,
  verification_note   text NOT NULL DEFAULT '' CHECK (length(verification_note) <= 500),
  -- [doc] nafathVerified + nafathVerifiedAt collapsed: a boolean and its
  -- timestamp are one fact, and two columns can disagree.
  nafath_verified_at  timestamptz,

  -- [doc] Legacy scalars the documents still carry and nothing reads. `serial`
  -- has no stated meaning anywhere in the codebase; `stars` is a rating held
  -- as text, superseded by the aggregates in `0030_contractors` and zeroed for
  -- all 3,052 accounts by the reviews migration. Kept so the ETL loses
  -- nothing and a question about an old row can still be answered.
  legacy_serial       text,
  legacy_stars        text,

  -- [new] Suspension. `data.dart:528` — the terms of use — already promises
  -- this: «يحق للمنصة إيقاف حسابك وإدراجه ضمن قائمة الحسابات الموقوفة». There
  -- is no field for it today, so a suspension is currently a moderator
  -- remembering.
  suspended_at        timestamptz,
  suspended_until     timestamptz,
  suspended_by        uuid REFERENCES accounts ON DELETE SET NULL,
  suspension_reason   text CHECK (suspension_reason IS NULL OR length(suspension_reason) <= 500),

  -- [new] Consent, versioned. The terms change and say so; REGA and PDPL both
  -- ask when a person agreed to which text.
  terms_accepted_at   timestamptz,
  terms_version       text CHECK (terms_version IS NULL OR length(terms_version) <= 40),
  privacy_accepted_at timestamptz,

  -- [new] Ops. `is_canary` is the account the five-minute health check signs
  -- in as; every count and board must exclude it.
  is_canary           boolean NOT NULL DEFAULT false,
  locale              text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  last_seen_at        timestamptz,

  -- [doc] `date`, a `DateTime.now().toString()` stamp. `legacy_date_text`
  -- keeps the original string, because it is also the lexicographic sort key
  -- the app has always ordered by and a parse that goes wrong should be
  -- visible rather than silent.
  created_at          timestamptz NOT NULL DEFAULT now(),
  legacy_date_text    text,
  -- [new] When this ROW appeared in this database, which is not what
  -- `created_at` means for any migrated account: the ETL writes the original
  -- Firestore date there, so `created_at` for most of the table predates
  -- Postgres by years.
  --
  -- It exists because the restore drill's count floor asks the primary "how
  -- many accounts existed at the instant I am restoring to", and asking that
  -- with `created_at` answers a different question: "how many accounts have a
  -- historical date before that instant". After the ETL those differ by the
  -- whole table. A point-in-time restore to just before the migration — which
  -- is exactly what you do to get behind a bad one — has the primary reporting
  -- ~3,000 and the correctly restored cluster holding zero, and the drill fails
  -- a perfect restore. A check that cries wolf during an incident is one
  -- somebody overrides at 3am. (`mokawlon-90`.)
  --
  -- Never written by anything: no loader names it, and it is locked below, so
  -- `now()` at INSERT is the only value it can take. Rows deleted since an
  -- instant make a count over it an UNDERCOUNT of what was there, never an
  -- over-count, which is the safe direction for a floor.
  row_created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- [new] Soft delete. `deleteAccount` is a hard cascade and stays one, but a
  -- register that must keep complaints cannot lose the row they point at.
  deleted_at          timestamptz,
  deletion_reason     text CHECK (deletion_reason IS NULL OR length(deletion_reason) <= 200),

  search              tsvector GENERATED ALWAYS AS
                        (to_tsvector('simple', ar_fold(name) || ' ' || ar_fold(about_me))) STORED,

  CHECK (verification_status <> 'verified' OR verified_at IS NOT NULL),
  CHECK ((previous_phone IS NULL) = (phone_changed_at IS NULL)),
  -- Every row has an identity of one kind or the other.
  CHECK (phone IS NOT NULL OR legacy_phone IS NOT NULL),
  CHECK (suspended_at IS NOT NULL OR (suspended_until IS NULL AND suspended_by IS NULL
                                      AND suspension_reason IS NULL)),
  CHECK (city_id IS NULL OR location_raw IS NULL)   -- resolved, or kept raw, never both
);

CREATE INDEX accounts_name_trgm ON accounts USING gin (name_folded gin_trgm_ops);
CREATE INDEX accounts_search    ON accounts USING gin (search);
CREATE INDEX accounts_city      ON accounts (city_id) WHERE deleted_at IS NULL;
CREATE INDEX accounts_region    ON accounts (region_id) WHERE deleted_at IS NULL;
-- Ends in `id`, and every ordered index here does. Keyset pagination reads
-- `WHERE (created_at, id) < ($1, $2)`, and without the tiebreak two accounts
-- created in the same millisecond make a page boundary that repeats one and
-- drops the other.
CREATE INDEX accounts_created   ON accounts (created_at DESC, id) WHERE deleted_at IS NULL;
CREATE INDEX accounts_suspended ON accounts (suspended_at) WHERE suspended_at IS NOT NULL;
CREATE INDEX accounts_unresolved_city ON accounts (location_raw) WHERE city_id IS NULL AND location_raw IS NOT NULL;
-- Postgres indexes the referenced side of a foreign key automatically and the
-- referencing side never, so `DELETE FROM accounts` would scan this table in
-- full to check the constraint — and account deletion cascades through a dozen.
CREATE INDEX accounts_suspended_by ON accounts (suspended_by) WHERE suspended_by IS NOT NULL;

-- A city and its region must agree. The composite key on `cities` exists for
-- this: it is what stops a row claiming جدة is in الرياض.
ALTER TABLE accounts ADD CONSTRAINT accounts_city_in_region
  FOREIGN KEY (city_id, region_id) REFERENCES cities (id, region_id);

CREATE TRIGGER accounts_touch BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `row_created_at` is when the row arrived HERE, and nothing may say otherwise.
--
-- `app_lock_cols` keeps `mokawlon_app` out by grant. It does not keep the ETL
-- out: the ETL runs as `mokawlon_owner`, owns this table, and is the writer that
-- populates every migrated row. So the guarantee the restore drill's count floor
-- rests on held only because no loader happened to name the column — and the
-- mistake is the natural one, because `created_at` and `row_created_at` sit
-- adjacent in the column list, both `timestamptz`, and every other such pair in
-- the loaders is set from the source date for symmetry. Nothing would catch it:
-- the arithmetic would balance and the drill would go back to failing the
-- point-in-time restore aimed before the migration. (`mokawlon-90`.)
--
-- READ THIS BEFORE ADDING THE BYPASS. Every other trigger in this schema opens
-- with `IF app_is_etl() THEN RETURN NEW; END IF;`, because the ETL replays
-- history and `now()` is not the source — `touch_updated_at` above is exactly
-- that, and it is right. This trigger must NOT have it, and its absence is the
-- point rather than an oversight. The column means "when this row arrived in
-- THIS database"; for a migrated row that is load time and nothing else, so the
-- ETL is precisely the writer whose value would be wrong.
CREATE FUNCTION accounts_row_arrival() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.row_created_at := now();
  ELSE                     NEW.row_created_at := OLD.row_created_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounts_row_arrival BEFORE INSERT OR UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION accounts_row_arrival();

-- Server-owned columns, enumerated once. After this the app role cannot name
-- them in an UPDATE at all — not with the right WHERE clause, not from a
-- handler that forgot a check. This is `serverOwnedOnUpdate` as a grant.
SELECT app_lock_cols('accounts', ARRAY[
  'id', 'phone', 'legacy_phone', 'phone_verified_at', 'previous_phone', 'phone_changed_at',
  'slug', 'signed_up_as',
  'verification_status', 'verified_at', 'verification_note', 'nafath_verified_at',
  'email_verified_at',
  'legacy_serial', 'legacy_stars', 'legacy_date_text',
  'suspended_at', 'suspended_until', 'suspended_by', 'suspension_reason',
  'is_canary', 'created_at', 'row_created_at', 'deleted_at', 'deletion_reason'],
  ARRAY['id', 'phone', 'legacy_phone', 'slug', 'signed_up_as', 'phone_verified_at']::text[]);

-- ---------------------------------------------------------------------------
-- account_identity — رقم الهوية الوطنية
-- ---------------------------------------------------------------------------
-- `users/{phone}/private/identity`, whose rule is `allow read, write: if false`
-- for every client. The user document is `allow read: if true`, so a national
-- id on it would be a national id published to the open internet; the whole
-- point of the subcollection is that separation, and this table keeps it.
--
-- Two representations, for two jobs. The HMAC is a blind index: it enforces
-- one-identity-one-account without the table being able to answer "which
-- account has this id" for anyone who does not already have the id and the
-- pepper. The ciphertext is the value itself, decryptable only by the Nafath
-- callback's key, and `0180_grants` takes SELECT on it away from the app role.
CREATE TABLE account_identity (
  account_id        uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  national_id_hmac  bytea NOT NULL UNIQUE CHECK (length(national_id_hmac) = 32),
  national_id_enc   bytea,
  -- [doc-ish] The name the state returned, which is not always the name the
  -- account chose — that difference is the point of asserting identity.
  full_name_ar      text CHECK (full_name_ar IS NULL OR length(full_name_ar) <= 200),
  provider          text NOT NULL DEFAULT 'nafath' CHECK (length(provider) <= 40),
  asserted_at       timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON account_identity FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- sessions — refresh tokens, one row per signed-in device
-- ---------------------------------------------------------------------------
-- Nothing like this exists today: Firebase Auth holds the session and the only
-- way to end one is to delete the user. Here a session is a row, so "sign out
-- everywhere" is an UPDATE and a stolen token is revocable.
--
-- `family_id` is the rotation lineage. Every refresh mints a successor and
-- stamps `replaced_by` on the parent; presenting a token that already has a
-- successor means it was captured, and the whole family is revoked rather than
-- the one token — otherwise the thief and the owner simply take turns.
CREATE TABLE sessions (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),     -- the `sid` claim
  account_id     uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  family_id      uuid NOT NULL,
  refresh_hash   bytea NOT NULL UNIQUE CHECK (length(refresh_hash) = 32),
  replaced_by    uuid REFERENCES sessions ON DELETE SET NULL,
  platform       device_platform,
  app_build      int CHECK (app_build IS NULL OR app_build > 0),
  user_agent     text CHECK (user_agent IS NULL OR length(user_agent) <= 400),
  ip             inet,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_used_at   timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,                  -- absolute, never slid
  revoked_at     timestamptz,
  revoked_reason text CHECK (revoked_reason IS NULL OR revoked_reason IN
                   ('logout', 'logout_all', 'reuse', 'deleted', 'suspended',
                    'password_change', 'expired', 'admin')),
  CHECK (expires_at > created_at),
  CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX sessions_live    ON sessions (account_id, last_used_at DESC, id) WHERE revoked_at IS NULL;
CREATE INDEX sessions_family  ON sessions (family_id);
CREATE INDEX sessions_expiry  ON sessions (expires_at) WHERE revoked_at IS NULL;
CREATE INDEX sessions_replaced ON sessions (replaced_by) WHERE replaced_by IS NOT NULL;
REVOKE ALL ON sessions FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- signup_tickets — the gap between proving a number and having an account
-- ---------------------------------------------------------------------------
-- `verifyOtp` answers `isNew` only after the code matched, so the signup form
-- opens on a number that is proved but has no row. The ticket carries that
-- proof for fifteen minutes without putting a phone into a JWT, and is
-- single-use so a captured one cannot mint a second account.
CREATE TABLE signup_tickets (
  token_hash bytea PRIMARY KEY CHECK (length(token_hash) = 32),
  phone      text NOT NULL CHECK (phone ~ '^\+[0-9]{6,15}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  ip         inet,
  CHECK (expires_at > created_at)
);
CREATE INDEX signup_tickets_expiry ON signup_tickets (expires_at);
REVOKE ALL ON signup_tickets FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- otp_requests — one pending code per number
-- ---------------------------------------------------------------------------
-- Ported from `functions/index.js`, ceilings and all: CODE_TTL_MS 5 minutes
-- (:225), 60-second resend cooldown (:226), 10 sends a day (:228), 5 verify
-- attempts (:227). The hash is HMAC-SHA256 over a pepper, compared in constant
-- time (:455-464).
--
-- `verified_*` is the idempotency window (:1079-1100): a client that retries
-- the same code inside the TTL gets the same answer rather than
-- `no_pending_code`, because a dropped response is not a wrong code.
CREATE TABLE otp_requests (
  phone            text PRIMARY KEY CHECK (phone ~ '^\+[0-9]{6,15}$'),
  code_hash        bytea NOT NULL CHECK (length(code_hash) = 32),
  channel          otp_channel NOT NULL DEFAULT 'whatsapp',
  expires_at       timestamptz NOT NULL,
  attempts         smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  last_sent_at     timestamptz NOT NULL DEFAULT now(),
  sent_day         date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Riyadh')::date,
  sent_count_today smallint NOT NULL DEFAULT 1 CHECK (sent_count_today BETWEEN 0 AND 100),
  is_demo          boolean NOT NULL DEFAULT false,
  verified_at      timestamptz,
  verified_account uuid REFERENCES accounts ON DELETE SET NULL,
  request_ip       inet,
  CHECK ((verified_at IS NULL) OR (verified_at <= expires_at + interval '1 day'))
);
CREATE INDEX otp_requests_expiry  ON otp_requests (expires_at);
CREATE INDEX otp_requests_account ON otp_requests (verified_account) WHERE verified_account IS NOT NULL;
REVOKE ALL ON otp_requests FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- rate_limits — the seven counter collections, as one table
-- ---------------------------------------------------------------------------
-- `otp_ip_limits`, `otp_verify_ip_limits`, `actor_push_quota`,
-- `complaint_ip_limits`, `complaint_track_ip_limits`, the TOTP attempt budget
-- and the Nafath start counter are seven Firestore collections with one shape.
--
-- Both windows in one row because both kinds exist: a rolling hour (12 OTP
-- sends per IP) and a Riyadh calendar day (40 per IP, 60 pushes per actor).
--
-- Firestore's version fails OPEN when the datastore errors (:660-663) — a
-- limiter that cannot be read lets the request through. Here the counter is in
-- the request's own transaction, so a failure fails the request: with the
-- database down there is nothing to protect anyway, and fail-closed is the
-- honest answer.
CREATE TABLE rate_limits (
  scope         text     NOT NULL CHECK (scope ~ '^[a-z_]{1,40}$'),
  key           text     NOT NULL CHECK (length(key) BETWEEN 1 AND 200),
  window_start  timestamptz NOT NULL DEFAULT now(),
  window_count  int      NOT NULL DEFAULT 0 CHECK (window_count >= 0),
  day_stamp     date     NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Riyadh')::date,
  day_count     int      NOT NULL DEFAULT 0 CHECK (day_count >= 0),
  blocked_until timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
CREATE INDEX rate_limits_sweep ON rate_limits (updated_at);
REVOKE ALL ON rate_limits FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- moderators — the list that lives in five places
-- ---------------------------------------------------------------------------
-- `webapp/src/lib/auth/moderators.ts:5-14` names them: `data.dart`
-- Moderators.phones, `firestore.rules` isModerator(), `storage.rules`,
-- `functions/index.js` MODERATOR_PHONES, and itself. Being on it has not been
-- sufficient since the second factor landed; it is the first of two.
CREATE TABLE moderators (
  account_id      uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  totp_secret_enc bytea,                    -- NULL until enrolled
  enrolled_at     timestamptz,
  added_at        timestamptz NOT NULL DEFAULT now(),
  added_by        uuid REFERENCES accounts ON DELETE SET NULL,
  note            text CHECK (note IS NULL OR length(note) <= 200),
  revoked_at      timestamptz,
  CHECK ((totp_secret_enc IS NULL) = (enrolled_at IS NULL))
);
CREATE INDEX moderators_live     ON moderators (account_id) WHERE revoked_at IS NULL;
CREATE INDEX moderators_added_by ON moderators (added_by) WHERE added_by IS NOT NULL;
REVOKE ALL ON moderators FROM mokawlon_ro;
-- The app role may see who a moderator is — the list ships inside every client
-- already — and may never see the secret that makes being one mean something.
SELECT app_hide_cols('moderators', 'mokawlon_app'::regrole, ARRAY['totp_secret_enc']);
REVOKE INSERT, UPDATE, DELETE ON moderators FROM mokawlon_app;

-- The second factor, and it is per SESSION rather than per account. A moderator
-- whose number was taken over has a session and no elevation: `elevateModerator`
-- checks a TOTP against a secret no client may read, and the twelve hours it
-- buys belong to the device that passed it.
CREATE TABLE moderator_elevations (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id  uuid NOT NULL REFERENCES moderators ON DELETE CASCADE,
  session_id  uuid REFERENCES sessions ON DELETE CASCADE,
  elevated_at timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  ip          inet,
  CHECK (expires_at > elevated_at AND expires_at <= elevated_at + interval '12 hours')
);
CREATE INDEX moderator_elevations_live
  ON moderator_elevations (account_id, expires_at DESC) WHERE revoked_at IS NULL;
-- Signing a session out deletes its elevations; without this that is a scan.
CREATE INDEX moderator_elevations_session ON moderator_elevations (session_id);

-- Is the caller a moderator, right now, on this session? Used by every policy
-- and every moderator-only function from here on.
--
-- SECURITY DEFINER because `moderator_elevations` is owner-only: a policy that
-- had to read it directly would need a grant that makes the table readable,
-- and the answer is a boolean, not the row.
CREATE FUNCTION app_is_moderator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM moderator_elevations e
      JOIN moderators m ON m.account_id = e.account_id
     WHERE e.account_id = app_account_id()
       AND e.revoked_at IS NULL AND m.revoked_at IS NULL
       AND e.expires_at > now())
$$;

-- ---------------------------------------------------------------------------
-- nafath_transactions — the handshake, in flight
-- ---------------------------------------------------------------------------
-- `nafathTransactions/{state}`, whose rule is closed to every client. `state`
-- and `nonce` are single-use, and the claim happens before anything slow, so a
-- replayed callback finds the row already consumed.
CREATE TABLE nafath_transactions (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  state       text NOT NULL UNIQUE CHECK (length(state) BETWEEN 16 AND 200),
  nonce       text NOT NULL CHECK (length(nonce) BETWEEN 16 AND 200),
  provider    text NOT NULL DEFAULT 'mock' CHECK (length(provider) <= 40),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  outcome     text CHECK (outcome IS NULL OR outcome IN
                ('ok', 'unknown_state', 'state_used', 'state_expired', 'nonce_mismatch',
                 'bad_code', 'no_identity', 'identity_taken', 'error')),
  ip          inet,
  CHECK (expires_at > created_at)
);
CREATE INDEX nafath_transactions_account ON nafath_transactions (account_id, created_at DESC, id);
CREATE INDEX nafath_transactions_expiry  ON nafath_transactions (expires_at) WHERE consumed_at IS NULL;
REVOKE ALL ON nafath_transactions FROM mokawlon_ro;

-- The analytics role gets everything about an account except the ways to
-- contact or identify the person behind it.
-- `location_raw` is hidden from analytics WITH the phone columns, and for the
-- same reason rather than a related one.
--
-- `phone` is denied to `mokawlon_ro` deliberately. `location_raw` sat beside it
-- readable — and production's location field, being free text, contains at
-- least two Saudi mobile numbers and three values in the national-ID/iqama
-- shape. People type whatever into a free-text box; that is unremarkable. What
-- matters is that the ETL carries it into a column analytics can read, past a
-- privacy boundary drawn around column NAMES: `schema-audit` matched
-- `attname LIKE '%phone%'`, and data does not respect column names.
--
-- It is a repair field for an operator — the string somebody typed, kept so a
-- NULL `city_id` can be fixed — not an analytics dimension. Nothing in a funnel
-- needs it. (`mokawlon-90`, whose finding this is, and who noted it is an
-- ETL-time defect rather than a schema one: the grants are as designed and the
-- problem only exists once real data is in them.)
SELECT app_hide_cols('accounts', 'mokawlon_ro'::regrole, ARRAY[
  'phone', 'legacy_phone', 'previous_phone', 'email', 'suspension_reason',
  'deletion_reason', 'location_raw']);

-- An account created by the product has a number it proved. Only the ETL may
-- write one without, and the rows it writes that way are findable rather than
-- silent: they are the ones somebody has to go and fix a phone number for.
CREATE FUNCTION trg_accounts_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT app_is_etl() AND NEW.phone IS NULL THEN
    RAISE EXCEPTION 'an account signs up with a number it can prove'
      USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounts_identity BEFORE INSERT OR UPDATE OF phone ON accounts
  FOR EACH ROW EXECUTE FUNCTION trg_accounts_identity();
CREATE INDEX accounts_unresolved_phone ON accounts (legacy_phone) WHERE phone IS NULL;
-- ## The rows that say who somebody is
--
-- A grant that lets the application role rewrite a parent key is a grant that
-- lets a bug move a record onto a different person. Rotation never changes a
-- session's account; a Nafath identity never moves between accounts; and an
-- elevation belongs to the moderator it was issued to — clearing its own
-- `revoked_at` is precisely what a moderator who has just lost it would want.
SELECT app_lock_cols('account_identity', ARRAY[
  'account_id', 'national_id_hmac', 'national_id_enc', 'provider', 'asserted_at'],
  ARRAY['account_id', 'national_id_hmac', 'national_id_enc', 'provider', 'asserted_at']::text[]);
-- `expires_at` is locked because 0020 says the ninety days are "absolute, never
-- slid" — and sliding it is exactly what a refresh handler does by accident.
-- `revoked_at` stays writable: that is sign-out.
SELECT app_lock_cols('sessions', ARRAY[
  'id', 'account_id', 'family_id', 'refresh_hash', 'created_at', 'platform',
  'app_build', 'expires_at'],
  ARRAY['id', 'account_id', 'family_id', 'refresh_hash', 'created_at', 'platform', 'app_build', 'expires_at']::text[]);
-- Locking the columns is not enough here, because the attack is an INSERT: a
-- taken-over session belonging to a moderator could write its own elevation row
-- and buy the twelve hours that `elevateModerator` sells for a TOTP code. The
-- table is owner-only, and elevation becomes a definer function that checks the
-- code — the same shape as every other privileged transition here.
REVOKE INSERT, UPDATE, DELETE ON moderator_elevations FROM mokawlon_app;
-- And analytics has no business knowing which moderator was elevated, from
-- which address, when.
REVOKE ALL ON moderator_elevations FROM mokawlon_ro;

-- ## Where the second factor is actually checked, and where it is not
--
-- Not here, and it cannot be: the TOTP secret is encrypted with a key this
-- database does not hold — `TOTP_KEK` lives in sops and the API decrypts with
-- it — so the code is verified by the process that can read the secret. Saying
-- otherwise would be theatre.
--
-- What the database enforces is everything else, and it is not nothing: that
-- the account is on the moderators list and has not been revoked, that it has
-- actually enrolled a second factor, that the session being elevated belongs to
-- that same account and is live, that the window cannot exceed twelve hours,
-- and that an elevation cannot be renewed while one is already running — which
-- is the difference between a twelve-hour window and a permanent one.
--
-- Revoking the table without writing this left `app_is_moderator()` false for
-- everybody, forever, and every moderation entry point unreachable. A lock with
-- no key is not a lock, it is a wall.
CREATE FUNCTION moderator_elevate(p_session uuid, p_ip inet DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); until timestamptz := now() + interval '12 hours';
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM moderators m
                  WHERE m.account_id = me AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM moderators m
                  WHERE m.account_id = me AND m.enrolled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'not_enrolled' USING ERRCODE = '42883';
  END IF;
  -- The elevation belongs to the device that passed the code, so a SIM-swapped
  -- second session gets a session and no elevation.
  IF NOT EXISTS (SELECT 1 FROM sessions s
                  WHERE s.id = p_session AND s.account_id = me
                    AND s.revoked_at IS NULL AND s.expires_at > now()) THEN
    RAISE EXCEPTION 'session_invalid' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM moderator_elevations e
              WHERE e.session_id = p_session AND e.revoked_at IS NULL
                AND e.expires_at > now()) THEN
    RAISE EXCEPTION 'already_elevated' USING ERRCODE = '23505';
  END IF;

  INSERT INTO moderator_elevations (account_id, session_id, expires_at, ip)
  VALUES (me, p_session, until, p_ip);
  RETURN until;
END $$;

-- Enrolling the second factor, which is the moderator's own act in the app.
-- There is deliberately no way to *un*-enrol: `totp_secret_enc` and
-- `enrolled_at` are owner-only, so a moderator who loses their authenticator is
-- restored by hand, out of band. Self-service re-enrolment would be a way past
-- the factor for whoever holds the session.
--
-- the secret arrives already encrypted, for the same reason the code is checked
-- outside: the key is not here. Re-enrolment while one is live is refused, so a
-- taken-over session cannot quietly replace the factor it could not pass.
CREATE FUNCTION moderator_enrol(p_secret_enc bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL OR NOT EXISTS (SELECT 1 FROM moderators m
                                WHERE m.account_id = me AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE moderators
     SET totp_secret_enc = p_secret_enc, enrolled_at = now()
   WHERE account_id = me AND enrolled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'already_enrolled' USING ERRCODE = '23505';
  END IF;
END $$;

-- Signing out of the elevation, which is the one thing the holder may do to it.
CREATE FUNCTION moderator_step_down(p_session uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE moderator_elevations SET revoked_at = now()
   WHERE session_id = p_session AND account_id = app_account_id() AND revoked_at IS NULL;
END $$;
SELECT app_lock_cols('nafath_transactions', ARRAY[
  'id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip'],
  ARRAY['id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip']::text[]);
SELECT app_lock_cols('otp_requests', ARRAY['phone', 'verified_account', 'request_ip'],
  ARRAY['phone', 'request_ip']::text[]);
