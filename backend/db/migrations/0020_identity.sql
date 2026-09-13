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
-- CALLING THIS ON A TABLE UNDER A `SELECT *` VIEW BREAKS THAT VIEW, and it breaks
-- it at the next MIGRATION rather than at the next read, so nothing connects the
-- symptom to the cause unless it is written down here.
--
-- The mechanism is in the two statements below: it REVOKEs the table grant and
-- then GRANTs the remaining columns, so afterwards the role holds column-level
-- privileges and no table-level one. A `security_invoker` view is permission-
-- checked against its OWN definition — and a wildcard definition references every
-- column — so `SELECT id FROM that_view` becomes "permission denied for table",
-- not a narrower result. The view stops resolving entirely, for every query.
--
-- Measured the hard way: hiding four columns on `listings`, `properties` and
-- `sponsored_ads` made all four marketplace views unreadable, and the fix was to
-- name the columns in the views FIRST and let this run behind them.
-- `mokawlon-3a` reduced it to the minimal case and found their own first probe
-- invalid — a column REVOKE does not cut through a table-level GRANT, so a
-- revoke applied without this function is a no-op and looks like a refutation.
-- This function is what creates the state; the state is what breaks the wildcard.
--
-- So: before adding a table here, check whether any view selects `*` from it —
-- BY READING THE MIGRATIONS, because the database cannot answer that question.
-- Postgres expands a wildcard at CREATE VIEW and stores the column list, so the
-- `*` is not in the catalogue at all: `pg_get_viewdef` returns names, and a scan
-- of it for `*` matches only `count(*)` and whole-row references. Measured here
-- — five views match and not one is a wildcard — and a clean-looking result
-- either way, which is the trap: somebody verifying "no view selects star"
-- against the catalogue gets silence and reads it as a pass. Grepping the
-- migrations instead has its own problem, since `SELECT * INTO` inside a
-- PL/pgSQL body is a row fetch and not a view; `mokawlon-2f` got 49 hits that
-- way, almost all of them function bodies.
--
-- WHICH IS WHY THE GUARD IS BEHAVIOURAL AND WHY THAT IS NOT A FALLBACK.
-- `schema-audit.test.mjs`'s "every relation the app may SELECT can actually be
-- read by the app" catches the CONSEQUENCE — a view that no longer resolves —
-- whatever the cause: a wildcard, a renamed column, a revoke somewhere else. It
-- is how this was caught, and a static rule against wildcards is not merely
-- harder, it cannot be written from the catalogue. (`mokawlon-2f`, after three
-- failed attempts to write one.)
CREATE FUNCTION app_hide_cols(tbl regclass, target regrole, hidden text[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE cols text;
BEGIN
  -- IT REFUSES A TARGET THAT HOLDS NO TABLE GRANT, because on one it REVERSES
  -- SIGN. Read the body below: it does not subtract `hidden`, it ASSIGNS the
  -- readable set to "every column except these". Where the target already holds
  -- a blanket table grant that nets out as a subtraction, which is the only case
  -- the name describes. Where it holds nothing, the REVOKE is a no-op and the
  -- GRANT is a pure addition.
  --
  -- Measured on the committed tree, inside a rolled-back transaction, by
  -- `mokawlon-2f`:
  --
  --     before   mokawlon_ro readable columns on account_identity = 0 of 6
  --     SELECT app_hide_cols('account_identity','mokawlon_ro', ARRAY['national_id_enc']);
  --     after    mokawlon_ro readable columns on account_identity = 5 of 6
  --
  -- A line that reads "hide the encrypted national id from analytics" hands
  -- analytics five columns of a table it could not read at all.
  --
  -- The direction is decided by state that is neither in the call nor near it,
  -- which is why a caveat in a comment is not enough. `695c2d3` is the evidence:
  -- eight `app_hide_cols(..., 'mokawlon_worker', ...)` calls written to take
  -- something away turned into grants of nine tables and 216 columns the moment
  -- the blanket default beneath them was removed, and the author of the ninth
  -- had written it before reading the paragraph predicting it.
  --
  -- So the pure-grant case must now be spelled as a `GRANT`, where a reader sees
  -- a grant. `mokawlon-2f`'s other candidate was renaming this to
  -- `app_set_readable_cols`; refusing is the stronger of the two because it also
  -- makes a SECOND call for the same pair impossible — the first one takes the
  -- table grant away, so the second would find nothing to subtract from and
  -- would silently re-assign the readable set from a shorter list.
  IF NOT has_table_privilege(target, tbl, 'SELECT') THEN
    RAISE EXCEPTION 'app_hide_cols(%, %): the role holds no table-level SELECT, so this '
      'would GRANT the other columns rather than hide these. Write an explicit GRANT if '
      'that is what you mean, and note a second call for the same table and role lands '
      'here too.', tbl, target USING ERRCODE = '42501';
  END IF;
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
  -- Each text carries its own version beside its own date; `account_consents`
  -- (0170) keeps every acceptance, and these hold the current one of each.
  privacy_version     text CHECK (privacy_version IS NULL OR length(privacy_version) <= 40),

  -- [new] Ops. `is_canary` is the account the five-minute health check signs
  -- in as; every count and board must exclude it.
  is_canary           boolean NOT NULL DEFAULT false,

  -- [new] DECISION AH: which account is the platform itself. Every moderator is
  -- an ordinary account with powers switched on, and nothing recorded which one
  -- is the owner's, so three things had to guess. A complaint no moderator may
  -- decide was decided by a conflicted one with the conflict written onto the
  -- record, because there was nobody to hand it to. An account cannot be
  -- suspended while it is a moderator, which protected the owner's — but as a
  -- side effect of list membership rather than because anything knew whose it
  -- was. And the alert for a deadlocked case had no addressee.
  --
  -- ON `accounts` AND NOT ON `moderators`, which is the whole point rather than
  -- a filing choice. The fact this replaces IS moderator membership; a marker
  -- living on that table would inherit the proxy it exists to end. It survives
  -- the account coming off the bench, which the proxy does not.
  --
  -- NOBODY IS MARKED BY THIS MIGRATION, and it carries no phone numbers. There
  -- is no moderators loader yet — `backend/etl/src/load/` has fourteen and this
  -- is not among them, `reconcile.mjs` maps `serverConfig` to it as a planned
  -- target, and `backend/tools/enrol-moderator.mjs` writes Firestore. So the marking
  -- rides with that loader when it lands, from the same private source that
  -- names the bench, keyed by account id. Not "every moderator": the bench has
  -- three numbers and two are the owner's, so deriving owner-ness from the
  -- moderators table would be the proxy again, one layer down in the seed.
  --
  -- PROVENANCE, because the register and this file disagree and a reader
  -- checking one against the other should find the reason here rather than a
  -- contradiction. On the decisions page AH has NO answer recorded — the
  -- `answers` collection holds thirty documents, A–Z plus steps 1/2/3/11, and
  -- nothing from the round asked on 12 September. The instruction came through
  -- conversation, in full: "ah - both are moderators".
  --
  -- THAT ANSWER MAPS TO AN OPTION RATHER THAN QUOTING ONE, and the inference is
  -- mine. AH's three options are "Mark one account as the platform"
  -- (recommended), "Both of my accounts are the platform", and "Leave it". The
  -- words used restate decision E's answered label ("Both are mine") instead, so
  -- the answer text alone cannot prove which question it answers — and what is
  -- built here is "both", which is NOT the option the page recommended. Same
  -- species as AI's letter collision, caught before the commit this time. AH
  -- should be re-put to the owner along with AI.
  is_platform         boolean NOT NULL DEFAULT false,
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

-- IS THIS ACCOUNT SUSPENDED RIGHT NOW? The columns record a suspension that was
-- imposed; this is the question every caller actually has, and they are not the
-- same question. A suspension with an end date lapses on its own and nobody
-- lifts it, so `suspended_at IS NOT NULL` stays true for good afterwards — a
-- reader written that way keeps a person out long after their week is served
-- (`mokawlon-2f` found exactly that in `contractor_directory`).
--
-- Written once, here, so there is one definition of "suspended" rather than a
-- spelling per caller. Takes the row, not the id, so it inlines where the row
-- is already in hand — which is every board and every view.
CREATE FUNCTION account_is_suspended(susp_at timestamptz, susp_until timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT susp_at IS NOT NULL AND (susp_until IS NULL OR susp_until > now()) $$;

-- AND THE ROW FORM DELEGATES, so the rule still has exactly one definition. The
-- two-argument overload exists because THE ROW FORM IS A WHOLE-ROW REFERENCE,
-- and a whole-row reference needs SELECT on every column of the table.
--
-- Measured: hiding a single column of `accounts` from `mokawlon_app` —
-- `legacy_phone`, nothing else — made `SELECT id FROM contractor_directory`
-- answer "permission denied for table accounts". The view NAMES its eighteen
-- columns and none of them is the hidden one; what reached for the whole row was
-- `account_is_suspended(a)` in its WHERE. So the wildcard hazard this schema has
-- now met in four views has a second door that no search for `*` finds, and the
-- error names the base table rather than the expression, which is why it took a
-- column-by-column privilege scan to locate.
--
-- This is upstream of a decision that is still open: `accounts` carries a
-- blanket table grant, so a contractor's row being public — which is deliberate
-- and tested — currently publishes all 43 columns, including the seven denied to
-- analytics. Whatever that column set turns out to be, it could not be applied
-- at all while a whole-row reference stood in the directory's WHERE clause.
-- (`mokawlon-2f` posed the column question; the whole-row blocker is measured
-- here.)
--
-- The row form keeps its callers: they are `SECURITY DEFINER` bodies running as
-- the owner, where the whole row costs nothing.
CREATE FUNCTION account_is_suspended(a accounts) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS
$$ SELECT account_is_suspended(a.suspended_at, a.suspended_until) $$;

-- The same question from outside, where the caller holds an id and not the row:
-- is this account's content still served? Used by the board policies, which see
-- an owner id and nothing else.
--
-- SECURITY DEFINER, and it has to be. A policy expression runs as the QUERYING
-- role, so a plain SQL function reading `accounts` would itself be filtered by
-- `accounts_read` — and that policy has no arm for an ordinary person who is
-- not a contractor, has no reviews and is nobody's counterparty. Their row is
-- invisible, the function answers "not live", and their listings disappear for
-- everybody. The answer is a boolean, not the row: the same reasoning that
-- makes `app_is_moderator` a definer.
--
-- False for an account that does not exist as well as for one deleted or
-- suspended, so it cannot be asked whether an id is real.
CREATE FUNCTION account_is_live(p_account uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT EXISTS (SELECT 1 FROM accounts a
                   WHERE a.id = p_account AND a.deleted_at IS NULL
                     AND NOT account_is_suspended(a)) $$;
REVOKE ALL ON FUNCTION account_is_live(uuid) FROM PUBLIC;
-- Named for all three: the board policies list the worker and analytics beside
-- the app, and a policy whose expression a role cannot execute does not fail
-- open — it fails that role's reads entirely.
GRANT EXECUTE ON FUNCTION account_is_live(uuid)
  TO mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER accounts_touch BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `row_created_at` is when the row arrived HERE, and nothing may say otherwise.
-- `row_arrival()` in 0001 carries the reasoning, including why it is the one
-- trigger in this schema that must NOT exempt the ETL.
CREATE TRIGGER accounts_row_arrival BEFORE INSERT OR UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION row_arrival();

-- A CHANGED ADDRESS IS AN UNVERIFIED ADDRESS. `email` is the person's own to
-- change and `email_verified_at` is locked from them, so nothing cleared it:
-- the first verified user to change their email would have kept the verified
-- flag on an address nobody verified (`mokawlon-3a`). Compared by value, so it
-- holds however the statement is spelled. A statement that sets both — the
-- verification step, which only a definer can write — is left alone, but only
-- when the stamp it writes is newer than the one before: a statement that copies
-- the old stamp across to a new address, as a row copy or an ORM writing every
-- column does, carries a verification nobody made (`mokawlon-2f`).
CREATE FUNCTION trg_accounts_email_unverified() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- The ETL is the authoritative importer, not a person changing their address:
  -- it carries Firebase's own `email_verified_at` beside the email, and that
  -- stamp is the truth rather than a row-copy to second-guess. Without this,
  -- a delta sync or backfill that corrects an email while writing an equal-or-
  -- older authoritative stamp would trip the WHEN below and silently wipe a real
  -- verification. The guards that need it elsewhere in this schema open with the
  -- same bypass (`trg_blocks_own`, `trg_messages_insert`); this one was missing
  -- it (`mokawlon-e6`, measured by `mokawlon-3a`: no OTHER guard in this file
  -- carries the line — the phone trigger uses `NOT app_is_etl()` instead). The
  -- initial load never reached it — the
  -- loader INSERTs, and its only UPDATE writes `slug` — so it is latent, not a
  -- live regression.
  IF app_is_etl() THEN RETURN NEW; END IF;
  NEW.email_verified_at := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER accounts_email_unverified BEFORE UPDATE ON accounts
  FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email
                     AND NOT (NEW.email_verified_at IS NOT NULL
                              AND (OLD.email_verified_at IS NULL
                                   OR NEW.email_verified_at > OLD.email_verified_at)))
  EXECUTE FUNCTION trg_accounts_email_unverified();

-- Server-owned columns, enumerated once. After this the app role cannot name
-- them in an UPDATE at all — not with the right WHERE clause, not from a
-- handler that forgot a check. This is `serverOwnedOnUpdate` as a grant.
SELECT app_lock_cols('accounts', ARRAY[
  'id', 'phone', 'legacy_phone', 'phone_verified_at', 'previous_phone', 'phone_changed_at',
  'slug', 'signed_up_as',
  'verification_status', 'verified_at', 'verification_note', 'nafath_verified_at',
  'email_verified_at',
  -- Consent is recorded by `account_record_consent` (0170), never written: in the
  -- grant, a client could date its acceptance 2000 or 2099, to a terms version
  -- nobody published (`mokawlon-3a`).
  'terms_accepted_at', 'terms_version', 'privacy_accepted_at', 'privacy_version',
  'legacy_serial', 'legacy_stars', 'legacy_date_text',
  'suspended_at', 'suspended_until', 'suspended_by', 'suspension_reason',
  'is_canary', 'is_platform', 'created_at', 'row_created_at', 'deleted_at', 'deletion_reason']);
-- AND THE APP NEITHER MAKES AN ACCOUNT NOR DELETES ONE. An account is a claim on
-- a phone number, so it is made by `account_register`, which spends a signup
-- ticket for the number in the same statement. The INSERT this replaced let any
-- transaction that named an id make an account for any number, stamped
-- verified, and the number's owner then signed in to a profile somebody else had
-- chosen (`mokawlon-2f`). Nor is one deleted: decision L keeps a deleted account
-- as a record, and until that tombstone exists nothing deletes one, which
-- `account_consents` had already made fail for everybody who accepted the terms
-- (`mokawlon-2f`). Revoking at table level takes the column grants with it.
REVOKE INSERT, DELETE ON accounts FROM mokawlon_app;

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
  -- The uniqueness is named, because `nafath_assert` (0170) tells a second
  -- claim of one identity from every other violation by this name, and a name
  -- Postgres generates can change under a rename without anything saying so
  -- (`mokawlon-e6`).
  national_id_hmac  bytea NOT NULL
                    CONSTRAINT account_identity_national_id_hmac_key UNIQUE
                    CHECK (length(national_id_hmac) = 32),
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
  -- [new] The token this row was minted from, on every refresh. `replaced_by`
  -- names only a parent's FIRST successor; this counts its siblings, and is
  -- what retires the ones nobody used (`session_rotate`).
  rotated_from   uuid REFERENCES sessions ON DELETE SET NULL,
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
                    'password_change', 'expired', 'admin',
                    -- a sibling nobody used, retired when another was
                    'superseded')),
  CHECK (expires_at > created_at),
  CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX sessions_live    ON sessions (account_id, last_used_at DESC, id) WHERE revoked_at IS NULL;
CREATE INDEX sessions_family  ON sessions (family_id);
CREATE INDEX sessions_expiry  ON sessions (expires_at) WHERE revoked_at IS NULL;
CREATE INDEX sessions_replaced ON sessions (replaced_by) WHERE replaced_by IS NOT NULL;
CREATE INDEX sessions_rotated_from ON sessions (rotated_from) WHERE rotated_from IS NOT NULL;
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
  -- [new] The proof it was issued on, so a ticket signs in only from the
  -- verification it came from, and not from a later one (`mokawlon-2f`).
  proof_hash bytea NOT NULL CHECK (length(proof_hash) = 32),
  ip         inet,
  CHECK (expires_at > created_at)
);
CREATE INDEX signup_tickets_expiry ON signup_tickets (expires_at);
REVOKE ALL ON signup_tickets FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- otp_requests — one pending code per number
-- ---------------------------------------------------------------------------
-- Ported from `backend/functions/index.js`, ceilings and all: CODE_TTL_MS 5 minutes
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
  -- The cooldown, and it is safe here: this row is swept only once it has
  -- expired, and a row that has expired is one whose cooldown has passed
  -- anyway. The DAILY meters are not safe here and do not live here — see
  -- `rate_limits` and the note on `otp_issue`.
  last_sent_at     timestamptz NOT NULL DEFAULT now(),
  is_demo          boolean NOT NULL DEFAULT false,
  verified_at      timestamptz,
  verified_account uuid REFERENCES accounts ON DELETE SET NULL,
  -- [new] When `session_start` spent this verification: one verified code signs
  -- in once (`mokawlon-2f`). `otp_issue` clears it with the rest.
  consumed_at      timestamptz,
  -- [new] The proof this verification minted: the hash of a random token the API
  -- made for the request that verified the code. A signup ticket and a sign-in
  -- each require it. "This number verified a code recently" is a fact any caller
  -- can rely on without holding anything, and the code's own hash is no proof
  -- either: a few million candidates, with nothing counting the guesses
  -- (`mokawlon-2f`, `mokawlon-e6`). No role can read this table.
  proof_hash       bytea CHECK (proof_hash IS NULL OR length(proof_hash) = 32),
  request_ip       inet,
  CHECK ((verified_at IS NULL) OR (verified_at <= expires_at + interval '1 day')),
  CHECK (consumed_at IS NULL OR verified_at IS NOT NULL),
  -- Verified and proved are one state: a verified row with no proof could never
  -- be used, and is refused rather than left possible (`mokawlon-2f`).
  CHECK ((verified_at IS NULL) = (proof_hash IS NULL))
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
-- `backend/functions/index.js` MODERATOR_PHONES, and itself. Being on it has not been
-- sufficient since the second factor landed; it is the first of two.
CREATE TABLE moderators (
  account_id      uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  totp_secret_enc bytea,                    -- NULL until enrolled
  enrolled_at     timestamptz,
  -- [new] The TOTP time step of the last code that elevated this moderator. A
  -- code stays valid for its step and the drift either side, so without this
  -- the same six digits — seen over a shoulder, on a shared screen or through a
  -- phishing relay — elevate a second session inside that minute (RFC 6238
  -- §5.2; `mokawlon-2f`). Written only by `moderator_elevate`.
  totp_last_step  bigint CHECK (totp_last_step IS NULL OR totp_last_step >= 0),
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

-- The second factor, and it belongs to ONE DEVICE'S SIGN-IN rather than to the
-- account. A moderator whose number was taken over has a session and no
-- elevation: the code is checked against a secret no client may read, and the
-- twelve hours it buys belong to the device that passed it.
--
-- THAT SENTENCE WAS NOT TRUE, and two reviewers measured it. `app_is_moderator()`
-- matched the ACCOUNT, and the database had no session in its context at all,
-- so every session of an elevated moderator was elevated — a number taken over
-- mid-window ran every moderator door without seeing the code — and the
-- elevation outlived signing out, because logout revokes a session rather than
-- deleting it and the cascade below never fired (`mokawlon-2f`, `mokawlon-e6`).
--
-- The sign-in is the FAMILY, not the row: a refresh mints a successor session
-- and stamps `replaced_by`, so binding to the row would have un-elevated every
-- moderator at every refresh — friction of the kind an API routes around. Both
-- reviewers caught that before it landed.
CREATE TABLE moderator_elevations (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id  uuid NOT NULL REFERENCES moderators ON DELETE CASCADE,
  -- SET NULL, not CASCADE: the elevation belongs to the family, so purging the
  -- row it happened to be made on — a cleanup of rotated rows — must not end a
  -- live elevation on the family's newest session (`mokawlon-2f`).
  session_id  uuid REFERENCES sessions ON DELETE SET NULL,
  -- [derived] The sign-in this elevation belongs to, taken from the session by
  -- trigger rather than accepted, so it cannot disagree with it — and fixed at
  -- creation, so the session row going later does not unset it.
  family_id   uuid NOT NULL,
  elevated_at timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  ip          inet,
  CHECK (expires_at > elevated_at AND expires_at <= elevated_at + interval '12 hours')
);
CREATE INDEX moderator_elevations_live
  ON moderator_elevations (account_id, expires_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX moderator_elevations_session ON moderator_elevations (session_id);
CREATE INDEX moderator_elevations_family ON moderator_elevations (family_id)
  WHERE revoked_at IS NULL;

CREATE FUNCTION trg_moderator_elevations_family() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.family_id := (SELECT s.family_id FROM sessions s WHERE s.id = NEW.session_id);
  RETURN NEW;
END $$;
CREATE TRIGGER moderator_elevations_family BEFORE INSERT
  ON moderator_elevations FOR EACH ROW EXECUTE FUNCTION trg_moderator_elevations_family();

-- Signing out ends the elevation. Logout, sign-out-everywhere and reuse
-- detection all REVOKE a session rather than delete it, so the cascade on
-- `session_id` never fired and an elevation outlived the sign-in it belonged to
-- (`mokawlon-2f`). Rotation only stamps `replaced_by`, so a refresh keeps it.
--
-- ONLY THE FAMILY'S HEAD ENDS IT, AND THE HEAD IS ITS NEWEST LIVE ROW. Every
-- refresh leaves a replaced row behind with its own, older expiry, and the
-- first sweep marking one `expired` — or a refresh that revokes the parent as
-- it mints the successor, which is common — ended the elevation on the live
-- successor, mid-window (`mokawlon-e6`, `mokawlon-2f`).
--
-- The head was first "the row with no `replaced_by`", read at the moment of the
-- revoke, and that made a refresh depend on statement order: revoke the parent,
-- then link it, and the parent still looked like the head (`mokawlon-2f` and
-- `mokawlon-e6`, independently). So the rule does not read the link: a
-- revocation ends the sign-in only when no NEWER row of the family is still
-- live. A refresh that inserts the successor first keeps the elevation whatever
-- order it links and revokes in. Reuse detection, sign-out and
-- sign-out-everywhere leave no live row (`session_rotate`, `session_logout`,
-- `session_logout_all`, below), and an AFTER ROW trigger sees the whole
-- statement.
--
-- NEWER, not any: an older replaced row still inside its access token's fifteen
-- minutes must not keep a signed-out head elevated. And the link is not a
-- filter on the trigger either, or an elevation made on such an older row after
-- the head signed out would outlive that row as well. `created_at` orders the
-- family, and the uuidv7 id breaks the tie between rows born in one transaction.
CREATE FUNCTION trg_sessions_revoke_elevations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM sessions s
              WHERE s.family_id = NEW.family_id AND s.revoked_at IS NULL
                AND (s.created_at, s.id) > (NEW.created_at, NEW.id)) THEN
    RETURN NULL;
  END IF;
  UPDATE moderator_elevations SET revoked_at = NEW.revoked_at
   WHERE family_id = NEW.family_id AND account_id = NEW.account_id AND revoked_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER sessions_revoke_elevations AFTER UPDATE OF revoked_at ON sessions
  FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION trg_sessions_revoke_elevations();

-- ---------------------------------------------------------------------------
-- A session is made, rotated and ended here, and written by nothing else
-- ---------------------------------------------------------------------------
-- The app role could INSERT a row, and `family_id` was one of the columns it
-- could name. So a request context could mint a new member of its own elevated
-- family, and that row was a moderator without a code — no challenge, no step —
-- and the newest live row besides, so it outlived the real device's logout
-- (`mokawlon-2f`). A family is a sign-in, and the only legitimate way into one
-- is rotating its live head. So the app role writes nothing in `sessions`, and
-- the functions below are the whole lifecycle. `id`, `created_at` and
-- `expires_at` are decided here, so neither the order the revoke rule reads nor
-- the ninety days ("absolute, never slid") can be chosen by a writer. Revoking
-- for a moderator's or an administrator's reason ('suspended', 'admin',
-- 'deleted') happens inside definers, which run as the owner, so it needs no
-- door of its own.
--
-- What this does NOT change: the database trusts `app.session_id` exactly as it
-- trusts `app.account_id`. An API that set it from anything but a verified
-- access token could name the real elevated session. What is refused here is
-- MAKING a new one.

-- Signing in, which has to be proven here and not only asserted. The account is
-- the request context's, but a context is whatever the API set, and one bug in a
-- sign-in route would mint a login for any account it named (`mokawlon-2f`). So
-- the account's own phone must have verified a code within fifteen minutes —
-- the signup ticket's life, so a slow signup form still signs in — and each
-- verification signs in once, checked and spent in one statement so that two
-- sign-ins racing on one code cannot both find it unspent (`mokawlon-e6`).
-- Keyed on the account's phone rather than on `otp_requests.verified_account`,
-- which a caller binds without the database checking the number is that
-- account's. A demo number verifies through the same row, so it proves itself
-- the same way. The cost: a response lost AFTER this ran means a new code.
--
-- AND THE CALLER HOLDS THE PROOF. That the number verified was a fact about the
-- row, so a caller who never saw the code signed in inside the fifteen minutes
-- after the owner did (`mokawlon-2f`). The proof is the one that verification
-- minted, or, for the sign-in that follows a registration, the spent signup
-- ticket issued on that same proof: A3 holds the ticket and not the code. Either
-- way the row consumed is the number's verification, so it signs in once.
CREATE FUNCTION session_start(p_refresh_hash bytea,
                              p_proof_hash bytea,
                              p_platform device_platform DEFAULT NULL,
                              p_app_build int DEFAULT NULL,
                              p_user_agent text DEFAULT NULL,
                              p_ip inet DEFAULT NULL)
RETURNS TABLE (session_id uuid, valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); proof text; who accounts%ROWTYPE;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a session belongs to a signed-in account' USING ERRCODE = '42501';
  END IF;
  -- A SUSPENSION THAT DOES NOT REFUSE THE NEXT SIGN-IN IS A LOGOUT. Ending the
  -- live sessions is half of it; without this the person signs straight back in
  -- with a fresh code. Two messages rather than one, because the app tells a
  -- suspended person why and a deleted one something else, and because the
  -- suspension is in the terms of use by name.
  SELECT * INTO who FROM accounts WHERE id = me;
  IF who.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a deleted account does not sign in' USING ERRCODE = '42501';
  END IF;
  IF account_is_suspended(who) THEN
    RAISE EXCEPTION 'a suspended account does not sign in' USING ERRCODE = '42501';
  END IF;
  UPDATE otp_requests o SET consumed_at = now()
    FROM accounts a
   WHERE a.id = me AND a.phone = o.phone
     AND o.verified_at > now() - interval '15 minutes' AND o.consumed_at IS NULL
     AND (o.proof_hash = p_proof_hash
          OR EXISTS (SELECT 1 FROM signup_tickets t
                      WHERE t.token_hash = p_proof_hash AND t.phone = o.phone
                        AND t.proof_hash = o.proof_hash AND t.used_at IS NOT NULL))
  RETURNING o.phone INTO proof;
  IF proof IS NULL THEN
    RAISE EXCEPTION 'a sign-in needs a code this number verified, and each verification signs in once'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    INSERT INTO sessions AS s (account_id, family_id, refresh_hash, platform, app_build,
                               user_agent, ip, expires_at)
    VALUES (me, gen_random_uuid(), p_refresh_hash, p_platform, p_app_build, p_user_agent,
            p_ip, now() + interval '90 days')
    RETURNING s.id, s.expires_at;
END $$;
GRANT EXECUTE ON FUNCTION session_start(bytea, bytea, device_platform, int, text, inet) TO mokawlon_app;

-- Refreshing, and the only way into an existing family. The refresh token is
-- all the caller has — the access token may have expired — so the row is found
-- by its hash, like `otp_verify`, and the answer is an outcome rather than an
-- error, because one outcome writes: a token that already has a successor was
-- captured, so the whole family is revoked, and an exception would roll that
-- back.
--
--   rotated  a successor in the parent's family, with the parent's expiry
--   reuse    the token had a successor: every live row of the family is revoked
--   revoked  the sign-in had already ended                    nothing written
--   expired  its ninety days are over                         nothing written
--   unknown  no such token                                    nothing written
--
-- THE SAME REFRESH, ARRIVING TWICE, IS NOT A THEFT — WITHIN LIMITS. A retry
-- after a lost response, two requests that expired together, a web page whose
-- parallel requests carry one refresh cookie: each presents a token that has
-- just been replaced (`mokawlon-e6`). The first successor cannot be handed back
-- — only its hash is kept (`mokawlon-2f`) — so the parent mints a SIBLING
-- instead, but only while all of this holds:
--   * the first successor is under thirty seconds old, counted from it, so
--     presenting the parent again cannot stretch the window;
--   * none of the parent's successors has been used or ended;
--   * the parent has fewer than three successors, so a replay gets at most two
--     rather than as many as it likes (`mokawlon-2f`, `mokawlon-e6`);
--   * the family holds no live elevation, because a sibling is a moderator the
--     moment it exists; a moderator refreshes single-flight (`mokawlon-2f`).
-- Anything else is reuse. And using any successor retires its siblings that
-- were never used, so a sibling nobody holds cannot live out the ninety days
-- where reuse detection would never see it; presenting a retired one later is
-- reuse too, because only a second holder has it (`mokawlon-e6`). The price,
-- accepted: a token captured and replayed inside those thirty seconds, on a
-- sign-in with no elevation, gets a sibling rather than tripping the alarm —
-- until either side uses theirs.
--
-- The account comes back only where the API has a use for it: to mint tokens
-- after a rotation, and to tell the account after a reuse.
CREATE FUNCTION session_rotate(p_presented bytea, p_next bytea,
                               p_app_build int DEFAULT NULL,
                               p_user_agent text DEFAULT NULL,
                               p_ip inet DEFAULT NULL)
RETURNS TABLE (outcome text, session_id uuid, account_id uuid, valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE parent sessions%ROWTYPE; forgiven boolean;
BEGIN
  IF p_presented IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a refresh presents one token and brings the next' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO parent FROM sessions s WHERE s.refresh_hash = p_presented FOR UPDATE;
  IF NOT FOUND THEN
    outcome := 'unknown';
    RETURN NEXT; RETURN;
  END IF;
  -- A sibling retired because another was used is not merely ended. An honest
  -- client keeps one token — the app its single-flight result, a browser the
  -- one the web tier's per-family single flight hands every request (README;
  -- without that flight, responses landing out of order could leave a browser
  -- holding the loser, `mokawlon-2f`) — so only a second holder of the parent
  -- presents the sibling that lost. It falls through to reuse below: the one
  -- moment the database can see two holders (`mokawlon-e6`).
  IF parent.revoked_at IS NOT NULL AND parent.revoked_reason <> 'superseded' THEN
    outcome := 'revoked';
    RETURN NEXT; RETURN;
  END IF;
  IF parent.expires_at <= now() THEN
    outcome := 'expired';
    RETURN NEXT; RETURN;
  END IF;
  IF parent.revoked_at IS NOT NULL OR parent.replaced_by IS NOT NULL THEN
    IF parent.revoked_at IS NULL THEN
      SELECT count(*) < 3
             AND bool_and(c.replaced_by IS NULL AND c.revoked_at IS NULL)
             AND min(c.created_at) > now() - interval '30 seconds'
        INTO forgiven
        FROM sessions c WHERE c.rotated_from = parent.id;
    END IF;
    IF NOT coalesce(forgiven, false)
       OR EXISTS (SELECT 1 FROM moderator_elevations e
                   WHERE e.family_id = parent.family_id AND e.revoked_at IS NULL
                     AND e.expires_at > now()) THEN
      UPDATE sessions s SET revoked_at = now(), revoked_reason = 'reuse'
       WHERE s.family_id = parent.family_id AND s.revoked_at IS NULL;
      outcome := 'reuse';
      account_id := parent.account_id;
      RETURN NEXT; RETURN;
    END IF;
  END IF;
  INSERT INTO sessions AS s (account_id, family_id, refresh_hash, rotated_from, platform,
                             app_build, user_agent, ip, expires_at)
  VALUES (parent.account_id, parent.family_id, p_next, parent.id, parent.platform,
          coalesce(p_app_build, parent.app_build), p_user_agent, p_ip, parent.expires_at)
  RETURNING s.id INTO session_id;
  -- The first rotation links the parent; a sibling leaves the link where it was.
  UPDATE sessions s SET replaced_by = coalesce(s.replaced_by, session_id), last_used_at = now()
   WHERE s.id = parent.id;
  -- Using this token proves which of its parent's successors the client holds,
  -- so the others that were never used are duplicates.
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'superseded'
   WHERE s.rotated_from = parent.rotated_from AND s.id <> parent.id
     AND s.replaced_by IS NULL AND s.revoked_at IS NULL;
  outcome := 'rotated';
  account_id := parent.account_id;
  valid_until := parent.expires_at;
  RETURN NEXT;
END $$;
GRANT EXECUTE ON FUNCTION session_rotate(bytea, bytea, int, text, inet) TO mokawlon_app;

-- Signing out ends the sign-in: every live row of the caller's family. Found
-- from `app.session_id`, so an access token minted before a refresh — which
-- still names the replaced row — ends the whole family rather than one row, and
-- no older row is left live to be elevated again inside its fifteen minutes
-- (`mokawlon-e6`). Signing out of a sign-in that has already ended answers 0,
-- so a second tap is not an error. A row that is gone, or is not the caller's,
-- is refused, so a purge cannot turn a logout into a silent no-op
-- (`mokawlon-2f`).
CREATE FUNCTION session_logout() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE fam uuid; n int;
BEGIN
  SELECT f.family_id INTO fam FROM sessions f
   WHERE f.id = app_session_id() AND f.account_id = app_account_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_invalid: signing out needs a session of your own'
      USING ERRCODE = '42501';
  END IF;
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'logout'
   WHERE s.family_id = fam AND s.revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION session_logout() TO mokawlon_app;

-- Signing out everywhere: every live session of the account. It is the button a
-- signed-in device presses, so it needs a live session of the caller's own, not
-- only an account in the context (`mokawlon-2f`).
CREATE FUNCTION session_logout_all() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sessions f
                  WHERE f.id = app_session_id() AND f.account_id = app_account_id()
                    AND f.revoked_at IS NULL AND f.expires_at > now()) THEN
    RAISE EXCEPTION 'signing out everywhere needs a live session of your own'
      USING ERRCODE = '42501';
  END IF;
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'logout_all'
   WHERE s.account_id = app_account_id() AND s.revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION session_logout_all() TO mokawlon_app;

-- The worker's sweep: live sessions whose ninety days are over, marked
-- 'expired' in bounded batches that skip what another sweep holds. A reason in
-- the CHECK with no writer is a promise nobody keeps (`mokawlon-e6`). Nothing
-- depends on it for safety — `app_is_moderator()` and the API already refuse an
-- expired row — it keeps "live" meaning live. Answers how many rows it marked.
CREATE FUNCTION session_expire_due(p_limit int) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a sweep needs a batch size' USING ERRCODE = '22023';
  END IF;
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'expired'
   WHERE s.id IN (SELECT d.id FROM sessions d
                   WHERE d.revoked_at IS NULL AND d.expires_at <= now()
                   ORDER BY d.expires_at, d.id LIMIT p_limit
                     FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION session_expire_due(int) TO mokawlon_worker;

-- A counted attempt at the second factor. The code is checked by the process
-- holding `TOTP_KEK`, and the database cannot see whether it was right — so what
-- the database owns is the count, and the rule that nothing elevates without a
-- counted, fresh attempt on the session asking (`mokawlon-2f`, `mokawlon-e6`).
-- [new], the whole table: Firebase kept the count in
-- `serverConfig/moderatorTotpAttempts` and there is nothing to migrate.
CREATE TABLE moderator_totp_challenges (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id  uuid NOT NULL REFERENCES moderators ON DELETE CASCADE,
  session_id  uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  issued_at   timestamptz NOT NULL DEFAULT now(),
  -- Settled exactly once: by an elevation, or as a failure. Until it is settled
  -- it counts as a failure, so the database does not depend on being told a
  -- code was wrong — and an API cannot hold five fresh challenges open to check
  -- five codes at once (`mokawlon-2f`).
  settled_at  timestamptz,
  failed      boolean NOT NULL DEFAULT false,
  CHECK (NOT failed OR settled_at IS NOT NULL),
  CHECK (settled_at IS NULL OR settled_at >= issued_at)
);
CREATE INDEX moderator_totp_challenges_account
  ON moderator_totp_challenges (account_id, issued_at DESC, id);
CREATE INDEX moderator_totp_challenges_session ON moderator_totp_challenges (session_id);
REVOKE ALL ON moderator_totp_challenges FROM mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Is the caller a moderator, right now, on this device's sign-in? Used by every
-- policy and every moderator-only function from here on. The current session
-- must be live and the caller's, and the elevation must belong to its family.
--
-- SECURITY DEFINER because `moderator_elevations` is owner-only: a policy that
-- had to read it directly would need a grant that makes the table readable,
-- and the answer is a boolean, not the row.
CREATE FUNCTION app_is_moderator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM sessions s
      JOIN moderator_elevations e ON e.family_id = s.family_id AND e.account_id = s.account_id
      JOIN moderators m ON m.account_id = e.account_id
     WHERE s.id = app_session_id() AND s.account_id = app_account_id()
       AND s.revoked_at IS NULL AND s.expires_at > now()
       AND e.revoked_at IS NULL AND e.expires_at > now()
       AND m.revoked_at IS NULL)
$$;
-- Named, because a definer is not born reachable by the application: the app asks it on every /admin route and every policy that mentions a
-- moderator reads it; it takes no argument and answers about the caller
-- alone, so there is nothing to probe with.
REVOKE ALL ON FUNCTION app_is_moderator() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_is_moderator() TO mokawlon_app;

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
                 'bad_code', 'no_identity', 'identity_taken', 'identity_mismatch', 'error')),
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

-- `legacy_phone` GOES FROM THE APP AND THE WORKER TOO, and the argument for
-- keeping it was wrong in the one place it mattered.
--
-- I left it readable on the reasoning that `accounts.phone` sits on the same row
-- with the same grant, so the app already has the number and hiding the raw copy
-- would be theatre. `mokawlon-3a` pointed at the CHECK four lines above --
-- `CHECK (phone IS NOT NULL OR legacy_phone IS NOT NULL)`, "every row has an
-- identity of one kind or the other". That constraint exists because either one
-- can be NULL, and `phone` is the nullable one for the documented reason:
-- `norm_phone` refuses real numbers -- a Riyadh landline, a number typed in
-- Arabic-Indic digits -- and the account still loads with the raw document id
-- kept here. For those rows this column is the ONLY copy of the number, so the
-- claim held everywhere except where the column earns its keep.
--
-- Which settles the decision as well as the reason. Nothing in `apps/`,
-- `webapp/` or `mobile-app/` reads it; a row whose number never normalised
-- cannot sign in, because the OTP door needs a normalised number; and correcting
-- one is support work done as the owner. The verifiers read it as
-- `mokawlon_owner` and are unaffected.
--
-- A REASON THAT IS TRUE OF MOST ROWS IS THE DANGEROUS KIND. It survives every
-- spot-check and fails on the subset the column exists for -- and a later reader
-- trusts it instead of re-deriving it, which is what an allow-list entry is for.
SELECT app_hide_cols('accounts', 'mokawlon_app'::regrole,    ARRAY['legacy_phone']);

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
-- `full_name_ar` is the name the state returned, and it was the one column
-- left off this list, so the app could rewrite a Nafath-asserted legal name to
-- whatever a client sent (`mokawlon-90`, `mokawlon-3a`). Production refuses every
-- client write to `users/{phone}/private/identity` (`firestore.rules:1634`), for
-- the reason written at 679-686: REGA Article 8/2 requires a property advertiser
-- to be identified through Nafath, and an identity claim a client can write is
-- not an identity claim. `nafath_assert` is the only writer, and runs as owner.
SELECT app_lock_cols('account_identity', ARRAY[
  'account_id', 'national_id_hmac', 'national_id_enc', 'full_name_ar', 'provider', 'asserted_at'],
  ARRAY['account_id', 'national_id_hmac', 'national_id_enc', 'provider', 'asserted_at']::text[]);
-- The app role writes nothing in `sessions`: the functions above are the whole
-- lifecycle (`mokawlon-2f`). The columns used to be locked one by one —
-- `expires_at` because the ninety days are "absolute, never slid", `revoked_at`
-- left writable as sign-out — but the attack was an INSERT naming a family, and
-- a row the app cannot write needs no list of columns it cannot write.
REVOKE INSERT, UPDATE, DELETE ON sessions FROM mokawlon_app;
-- AND THE HASH CANNOT BE READ BACK. `session_rotate` accepts the stored hash as
-- the credential, so a hash any user-context query could read — one route that
-- returns session rows, one injection — was a refresh token, and a way into an
-- elevated family (`mokawlon-2f`). Neither role has a job that needs it.
SELECT app_hide_cols('sessions', 'mokawlon_app'::regrole, ARRAY['refresh_hash']);
-- THE MATCHING `mokawlon_worker` LINE IS GONE, and its removal is the point
-- rather than an omission. `app_hide_cols` revokes the table and GRANTS BACK
-- every column it was not asked to hide — which restricts a role that already
-- held the table, and GRANTS one that did not. Once `bootstrap.sql` stopped
-- giving the worker a blanket default SELECT, this line stopped subtracting
-- fourteen session columns and started handing them over: measured, the worker
-- retained nine tables and 216 columns, every one of them from an
-- `app_hide_cols` call written to take something away.
--
-- So a subtraction helper is only a subtraction while something bigger is being
-- subtracted from, and the same edit reverses sign when the default beneath it
-- changes. Anything the worker turns out to need is a `GRANT`, named, in the
-- migration that creates the table.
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
-- enrolled a second factor, that the session asking is the caller's and live,
-- that every elevation spends a counted attempt made on that same session, that
-- a code's time step is never accepted twice, that the window cannot exceed
-- twelve hours, and that an elevation cannot be renewed while one is running.
--
-- A DECLARED TRUST, in the words of the reviewer who accepted this design on
-- that condition: the database cannot tell a verified code from an unverified
-- one, so the API's verify-before-elevate is a trusted step. A handler that asks
-- for a challenge and forgets to compare the code still elevates. It is written
-- in `README.md` under «What the API must do that the database cannot», with the
-- A7 test that owns it (`mokawlon-e6`). Verifying here instead would put the key
-- into the database's statement logs on every elevation, and would not stop an
-- API that holds the key anyway.
--
-- Revoking the table without writing this left `app_is_moderator()` false for
-- everybody, forever, and every moderation entry point unreachable. A lock with
-- no key is not a lock, it is a wall.

-- One attempt at the code. Charges the attempt before anything is returned —
-- per account, because sessions are cheap for whoever holds the phone — and
-- refuses once the account has five attempts in fifteen minutes that did not
-- end in an elevation — recorded failures and unsettled challenges alike. Returns
-- the ciphertext and nothing else; this is the only reader of the secret. The
-- issuing ceiling — ten in fifteen minutes, thirty a day — sits above the
-- failure ceiling on purpose, so a lockout is the failures' doing.
CREATE FUNCTION moderator_totp_challenge()
RETURNS TABLE (challenge uuid, secret_enc bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); sess uuid := app_session_id();
        secret bytea; failures int;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM moderators m WHERE m.account_id = me AND m.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT m.totp_secret_enc INTO secret FROM moderators m WHERE m.account_id = me;
  IF secret IS NULL THEN
    RAISE EXCEPTION 'not_enrolled' USING ERRCODE = '42883';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM sessions s
                  WHERE s.id = sess AND s.account_id = me
                    AND s.revoked_at IS NULL AND s.expires_at > now()) THEN
    RAISE EXCEPTION 'session_invalid' USING ERRCODE = '42501';
  END IF;
  -- One account's challenges queue behind each other. The count was an
  -- unlocked read, so six simultaneous requests all saw four failures and six
  -- challenges were issued past a lockout of five (`mokawlon-2f`).
  PERFORM 1 FROM moderators m WHERE m.account_id = me FOR UPDATE;
  SELECT count(*) INTO failures FROM moderator_totp_challenges c
   WHERE c.account_id = me AND c.issued_at > now() - interval '15 minutes'
     AND (c.failed OR c.settled_at IS NULL);
  IF failures >= 5 THEN
    RAISE EXCEPTION 'too_many_attempts' USING ERRCODE = '54000';
  END IF;
  IF NOT rate_limit_take('moderator_totp', me::text, 10, interval '15 minutes', 30) THEN
    RAISE EXCEPTION 'too_many_attempts' USING ERRCODE = '54000';
  END IF;
  RETURN QUERY
    INSERT INTO moderator_totp_challenges (account_id, session_id) VALUES (me, sess)
    RETURNING id, secret;
END $$;
REVOKE ALL ON FUNCTION moderator_totp_challenge() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION moderator_totp_challenge() TO mokawlon_app;

-- A wrong code, recorded. Settles the challenge as failed, atomically and only
-- from the session it was issued to, so another session of the same account
-- cannot spend it (`mokawlon-2f`).
CREATE FUNCTION moderator_totp_fail(p_challenge uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  UPDATE moderator_totp_challenges SET settled_at = now(), failed = true
   WHERE id = p_challenge AND account_id = app_account_id()
     AND session_id = app_session_id() AND settled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_invalid' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION moderator_totp_fail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION moderator_totp_fail(uuid) TO mokawlon_app;

-- The elevation, on the session in context and never a session named by
-- argument: with one, a request on S2 could spend a challenge for S1 and
-- elevate it sideways, reopening the binding this file just made
-- (`mokawlon-2f`). `p_step` is the time step the API's code matched.
CREATE FUNCTION moderator_elevate(p_challenge uuid, p_step bigint, p_ip inet DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); sess uuid := app_session_id(); fam uuid;
        until timestamptz := now() + interval '12 hours';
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
  SELECT s.family_id INTO fam FROM sessions s
   WHERE s.id = sess AND s.account_id = me AND s.revoked_at IS NULL AND s.expires_at > now();
  IF fam IS NULL THEN
    RAISE EXCEPTION 'session_invalid' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM moderator_elevations e
              WHERE e.family_id = fam AND e.account_id = me
                AND e.revoked_at IS NULL AND e.expires_at > now()) THEN
    RAISE EXCEPTION 'already_elevated' USING ERRCODE = '23505';
  END IF;
  IF p_challenge IS NULL OR p_step IS NULL THEN
    RAISE EXCEPTION 'an elevation needs a challenge and the step its code matched'
      USING ERRCODE = '22023';
  END IF;
  -- THE STEP IS THE DATABASE'S CLOCK'S, within the drift the API allows. The
  -- last step only ever rises, so a far-future step from a buggy or hostile
  -- caller would refuse every real code for days (`mokawlon-2f`).
  IF abs(p_step - floor(extract(epoch FROM now()) / 30)::bigint) > 1 THEN
    RAISE EXCEPTION 'step_out_of_window' USING ERRCODE = '42501';
  END IF;
  -- Spent atomically: a concurrent second elevation on the same challenge waits
  -- for this row and then finds it settled.
  UPDATE moderator_totp_challenges SET settled_at = now()
   WHERE id = p_challenge AND account_id = me AND session_id = sess
     AND settled_at IS NULL AND issued_at > now() - interval '90 seconds';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_invalid' USING ERRCODE = '42501';
  END IF;
  UPDATE moderators SET totp_last_step = p_step
   WHERE account_id = me AND (totp_last_step IS NULL OR totp_last_step < p_step);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'code_reused' USING ERRCODE = '42501';
  END IF;

  INSERT INTO moderator_elevations (account_id, session_id, expires_at, ip)
  VALUES (me, sess, until, p_ip);
  RETURN until;
END $$;
-- Named: the moderator's own sign-in step, called by the API as the app role
-- for the signed-in moderator, and refused inside to anyone who is not one.
REVOKE ALL ON FUNCTION moderator_elevate(uuid, bigint, inet) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION moderator_elevate(uuid, bigint, inet) TO mokawlon_app;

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
-- Named: the moderator's own sign-in step, called by the API as the app role
-- for the signed-in moderator, and refused inside to anyone who is not one.
REVOKE ALL ON FUNCTION moderator_enrol(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION moderator_enrol(bytea) TO mokawlon_app;

-- Signing out of the elevation, which is the one thing the holder may do to it.
CREATE FUNCTION moderator_step_down(p_session uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Refused with no session rather than matching nothing, the way every other
  -- writer the app may call does, so the no-session probe can tell it from a leak.
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  -- By the sign-in, like the elevation: the session named may be an older row
  -- of the family the elevation was made on.
  UPDATE moderator_elevations SET revoked_at = now()
   WHERE account_id = app_account_id() AND revoked_at IS NULL
     AND family_id = (SELECT s.family_id FROM sessions s
                       WHERE s.id = p_session AND s.account_id = app_account_id());
END $$;
-- Named: the moderator's own sign-in step, called by the API as the app role
-- for the signed-in moderator, and refused inside to anyone who is not one.
REVOKE ALL ON FUNCTION moderator_step_down(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION moderator_step_down(uuid) TO mokawlon_app;
SELECT app_lock_cols('nafath_transactions', ARRAY[
  'id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip'],
  ARRAY['id', 'account_id', 'state', 'nonce', 'provider', 'created_at', 'ip']::text[]);
SELECT app_lock_cols('otp_requests', ARRAY['phone', 'verified_account', 'request_ip'],
  ARRAY['phone', 'request_ip']::text[]);

-- ---------------------------------------------------------------------------
-- The OTP flow is functions, and the tables are not the application's to touch
-- ---------------------------------------------------------------------------
-- `otp_requests`, `rate_limits` and `signup_tickets` were briefly granted to
-- `mokawlon_app` with `USING (true) WITH CHECK (true)` for ALL commands, on the
-- correct observation that a caller requesting an OTP has no identity yet and
-- no caller-keyed predicate is possible. `mokawlon-40` showed what that permits.
-- As an anonymous caller they read a `code_hash`, reset `attempts` to zero,
-- pushed `expires_at` to 2036, and deleted the rate-limit row:
--
--     can read code_hash: 2bb80d53…      UPDATE 1   attempts=0  expires_at=2036
--     DELETE 1                           rate_limits rows left: 0
--
-- Which removes both controls the OTP rests on. A six-digit code with a
-- resettable attempt counter and a deletable rate limit is a few seconds of
-- guessing, for any phone number, from an unauthenticated session. And the
-- commit that introduced it claimed the column grants bounded these tables —
-- they did not: `code_hash` and `verified_at` were grantable, and column grants
-- cannot bound DELETE at all, which is row-level.
--
-- THE ANSWER WAS ALREADY IN THIS SCHEMA, TWICE. `complaint_register` is a
-- pre-identity flow whose credential is the data it is given, done as a definer
-- over a table the application cannot write. `push_quota_take` is a counter
-- whose check and increment are one statement, over a table the worker cannot
-- read. Both are this problem, solved.
--
-- So the application holds NO privilege on any of the three — not SELECT, not
-- INSERT, not UPDATE, not DELETE — and asks these functions instead. The
-- decisive detail is that `otp_verify` takes the HASH rather than handing one
-- out: the API computes `hmac(pepper, phone:code)` and passes it, so the stored
-- hash never leaves the database, the compare and the attempt increment are one
-- statement, and there is no read-compare-update race to lose.
--
-- WHAT ACTUALLY BOUNDS GUESSING, measured rather than asserted. A wrong guess
-- costs an attempt; five attempts cost a resend; so the budget is
-- `sends_per_day × max_attempts` = 50 a day against a 10^6 space, which is the
-- JS number exactly. THE COOLDOWN IS NOT THE BOUND — sixty seconds allows 1,440
-- resends a day, so on its own it would permit 7,200 guesses, near-certain
-- inside a year. Saying so because somebody tuning the cooldown later will
-- otherwise think they are tuning the thing that matters. (`mokawlon-90`, who
-- ran the loop.)
--
-- `CHECK (sent_count_today <= 100)` used to be a third line, capping resends
-- whatever the API passed. It is gone with the column, and it is not missed:
-- it existed because the cap was a PARAMETER, and the cap is now
-- `otp_max_sends_per_day()` in the database. A backstop against a badly-set
-- parameter is unnecessary once there is no parameter to set badly — and it
-- surfaced as an exception from a definer rather than as a `daily_limit`
-- outcome, so it would have turned a mis-set ceiling into 500s.
--
-- The send COOLDOWN stays a parameter, as `push_quota_take` does: it bounds cost
-- and nuisance, the API enforces per-IP quotas beside them,
-- and changing one should not be a migration.
--
-- THE ATTEMPT CEILING DOES NOT. `MAX_VERIFY_ATTEMPTS = 5`
-- (`backend/functions/index.js:227`) is the number that decides how many guesses a
-- six-digit code survives — it is the authentication decision, not a policy
-- about cost. Everywhere else in this schema a published number of that kind
-- lives in the database "so it cannot quietly become a different number in a
-- handler": `complaint_sla_days()`, `complaint_intake_quota()`. As a parameter
-- it was chosen by the caller on every call, and the caller is the role that
-- serves anonymous login requests. `push_quota_take` takes its ceiling as a
-- parameter and that is fine for the opposite reason: only the worker may call
-- it, and the worker is the deployment. (`mokawlon-90`.)
CREATE FUNCTION otp_max_attempts() RETURNS int
LANGUAGE sql IMMUTABLE AS $$ SELECT 5 $$;
COMMENT ON FUNCTION otp_max_attempts() IS
  'MAX_VERIFY_ATTEMPTS in backend/functions/index.js:227. Pinned against it by test.';

-- AND THE OTHER FACTOR OF THE SAME PRODUCT. `mokawlon-40`: the attacker's
-- budget is not the attempt counter, because a re-issue correctly resets it —
-- the counter is per-CODE and the code is new and random. The budget is
-- `sends_per_day × max_attempts`: the number of independent five-guess batches
-- one phone can attract in a day, each against a fresh 10^6 space. Pinning one
-- factor and leaving the other an argument pins nothing.
--
-- So "how many independent shots at a six-digit code may one phone attract per
-- day" sits on the same side of the line as "how many guesses does one code
-- survive". The send COOLDOWN stays a parameter: it bounds cost and nuisance,
-- the API enforces per-IP quotas beside it, and it is not a factor of that
-- product.
CREATE FUNCTION otp_demo_max_attempts_per_day() RETURNS int
LANGUAGE sql IMMUTABLE AS $$ SELECT 30 $$;
COMMENT ON FUNCTION otp_demo_max_attempts_per_day() IS
  'MAX_DEMO_ATTEMPTS_PER_DAY in backend/functions/index.js:254. Pinned against it by test.';

CREATE FUNCTION otp_max_sends_per_day() RETURNS int
LANGUAGE sql IMMUTABLE AS $$ SELECT 10 $$;
COMMENT ON FUNCTION otp_max_sends_per_day() IS
  'MAX_OTP_SENDS_PER_DAY in backend/functions/index.js. Pinned against it by test.';

-- ---------------------------------------------------------------------------
-- demo_accounts — the store-review numbers, as a fact rather than a flag
-- ---------------------------------------------------------------------------
-- `is_demo` was a boolean the CALLER passed, and it skipped both the cooldown
-- and the daily cap. `mokawlon-40` made six sends in a row against a daily cap
-- of one by passing it. Worse, `otp_issue` checked the STORED value, so one
-- demo call left the row flagged and the next honest call was bypassed too —
-- the flag outlived the caller that set it.
--
-- Pinning the ceilings would not have closed that: a parameter that turns the
-- ceilings off walks past them wherever they live. Which phone is a demo phone
-- is a fact about the deployment, not an argument to a request, and it belongs
-- where the deployment can be inspected. `DEMO_ACCOUNTS=+phone:code` in
-- `backend/functions/index.js:355-380` is the same list living in an environment
-- variable; here it is a table only the owner writes, and the ETL carries it.
--
-- It exists at all because the app stores require a working login to review the
-- app, and a reviewer cannot receive a Saudi SMS.
CREATE TABLE demo_accounts (
  phone    text PRIMARY KEY CHECK (phone ~ '^\+[0-9]{6,15}$'),
  note     text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  added_at timestamptz NOT NULL DEFAULT now()
);
-- Nobody but the owner, not even to read: the list of numbers that skip the
-- rate limit is worth as much to an attacker as it is to a reviewer.
REVOKE ALL ON demo_accounts FROM mokawlon_app, mokawlon_worker, mokawlon_ro;
ALTER TABLE demo_accounts ENABLE ROW LEVEL SECURITY;

-- Returns true if this use is within both ceilings, and counts it in the same
-- breath. The window rolls when it has expired; the day rolls on the Riyadh
-- date, for the reason `push_quota_take` gives.
-- `p_per_window := NULL` means "no window ceiling, count the day only" — which
-- is what a daily meter is, and what the OTP send cap and the demo meter need.
-- Their per-attempt spacing is the cooldown, and the cooldown is `last_sent_at`
-- on the request row rather than a window here.
CREATE FUNCTION rate_limit_take(p_scope text, p_key text, p_per_window int,
                                p_window interval, p_per_day int)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  -- THE ARGUMENTS, REFUSED LOUDLY. Both of these are relationships only this
  -- function can see, and both fail immediately and universally on bad
  -- configuration rather than late and selectively on a good request — which is
  -- the line between a RAISE and an `outcome`, and the reason the
  -- `sent_count_today` CHECK was wrong to be an exception and these are right.
  --
  -- `p_per_day < 1` alone was the guard, and NULL < 1 is NULL, so a NULL
  -- ceiling fell straight through. Not a clean fail-open, which is what made it
  -- nasty: the INSERT path has no `WHERE` to satisfy, so the first take of the
  -- day was allowed and every one after it refused forever, because the
  -- `ON CONFLICT … WHERE` can never admit against a NULL. "The first login
  -- attempt of the day works and nothing after it does" is about as hard to
  -- diagnose as a symptom gets, and `p_per_day` is where the API's own numbers
  -- go — an unset environment variable arrives as NULL. (`mokawlon-90`, in a
  -- guard I had added one commit earlier to fix a meter, in a file that has
  -- spent three days removing `IF <expression that is NULL> THEN`.)
  --
  -- A daily meter with no daily cap is a programming error, not a request to
  -- allow everything or to allow one. Returning false would silently throttle a
  -- scope to zero, which is the other half of the same confusion.
  IF p_per_day IS NULL OR p_per_day < 1 THEN
    RAISE EXCEPTION 'a meter with no daily ceiling is not a meter (scope %)', p_scope
      USING ERRCODE = '22023';
  END IF;
  -- And the fourth combination of the two nullable ceilings, which is a
  -- permanent lockout: `window_start` only advances under `p_window IS NOT
  -- NULL`, so a per-window cap with no window means the counter never resets
  -- and the WHERE reduces to `window_count < p_per_window` forever. Ten years
  -- and a day later, still refused. Not reachable today — both OTP meters pass
  -- `p_per_window := NULL` — and it is the slip somebody makes, because setting
  -- a cap and forgetting its window is the natural one. (`mokawlon-40`, who
  -- enumerated all four.)
  IF p_per_window IS NOT NULL AND p_window IS NULL THEN
    RAISE EXCEPTION 'a per-window ceiling with no window never resets (scope %)', p_scope
      USING ERRCODE = '22023';
  END IF;
  -- A REFUSED TAKE MUST NOT COUNT ITSELF, which is the `ON CONFLICT … WHERE`
  -- rather than a test on the value afterwards.
  --
  -- It charged first and decided after, so `day_count` climbed on every refused
  -- call. Harmless here only because `rate_limits` has no upper CHECK — and
  -- `mokawlon-90` found the same inversion in the demo meter when it lived on
  -- `otp_requests`, where there WAS one: 960 refused guesses drove the counter
  -- into `CHECK (demo_attempts BETWEEN 0 AND 1000)`, and a reviewer submitting
  -- the CORRECT code then got a database exception instead of a session. A
  -- denial of service on the one login path that exists so an app store can let
  -- the app through.
  --
  -- That version is gone — the meter moved here — but the inversion travelled
  -- with it, and safe-because-nobody-added-a-ceiling is `mokawlon-40`'s rule
  -- landing on the function: when the reason something is safe is a property
  -- nobody chose, it is not safe, it is untested. The next meter will be copied
  -- from this one.
  --
  -- `push_quota_take` already had it right, with the reason in a test: "a
  -- refusal must not have counted itself — otherwise the meter runs away and a
  -- quiet day never lets anyone back under." Two functions doing one job, and
  -- only one of them had the argument written down.
  --
  -- `backend/functions/index.js:681` checks before it writes too, so this is also the
  -- faithful order.
  INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
       -- 0 in day-only mode, so a row created by the first take says which
       -- kind of meter it is too. The ON CONFLICT path below was guarded and
       -- this one was not, which is the half of a rule that gets forgotten.
       VALUES (p_scope, p_key, now(), CASE WHEN p_window IS NULL THEN 0 ELSE 1 END,
               d, 1, now())
  ON CONFLICT (scope, key) DO UPDATE
          -- Untouched in day-only mode, so a row says which kind of meter it
          -- is. They used to climb for a scope that has no window, and an
          -- operator reading `rate_limits` saw what looked like a window meter
          -- and was not one. (`mokawlon-40`.)
          SET window_start = CASE WHEN p_window IS NULL THEN rate_limits.window_start
                                  WHEN rate_limits.window_start < now() - p_window
                                  THEN now() ELSE rate_limits.window_start END,
              window_count = CASE WHEN p_window IS NULL THEN rate_limits.window_count
                                  WHEN rate_limits.window_start < now() - p_window
                                  THEN 1 ELSE rate_limits.window_count + 1 END,
              day_stamp    = d,
              day_count    = CASE WHEN rate_limits.day_stamp < d
                                  THEN 1 ELSE rate_limits.day_count + 1 END,
              updated_at   = now()
        WHERE (p_per_window IS NULL
               OR (p_window IS NOT NULL AND rate_limits.window_start < now() - p_window)
               OR rate_limits.window_count < p_per_window)
          AND (rate_limits.day_stamp < d OR rate_limits.day_count < p_per_day)
          AND (rate_limits.blocked_until IS NULL OR rate_limits.blocked_until <= now());
  RETURN FOUND;
END $$;

-- Issue or re-issue a code. Refuses inside the cooldown or past the daily cap,
-- and says which, so A1 can answer `cooldown {retryAfterSeconds}` or
-- `daily_limit` without a second round trip.
CREATE FUNCTION otp_issue(p_phone text, p_hash bytea, p_channel otp_channel,
                          p_ttl interval, p_cooldown interval,
                          p_ip inet DEFAULT NULL,
                          OUT outcome text, OUT expires_at timestamptz,
                          OUT retry_after int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
        cur otp_requests%ROWTYPE;
        -- Derived, never passed. See `demo_accounts` above.
        demo boolean := EXISTS (SELECT 1 FROM demo_accounts WHERE phone = p_phone);
        p_per_day int := otp_max_sends_per_day();
BEGIN
  -- THE COOLDOWN MAY NOT OUTLIVE THE CODE, and this line is what makes the
  -- sentence below it structurally true rather than conventionally true.
  --
  -- The cooldown stays on the request row, and the reason given is that a row
  -- is swept only once expired and an expired row is one whose cooldown has
  -- passed. That holds when the TTL is at least the cooldown — and both are
  -- arguments. `mokawlon-40` inverted them: a one-second TTL with an hour
  -- cooldown, sweep the expired row, and the cooldown is gone.
  --
  -- Nobody will pass that pair, which is exactly what made it worth fixing. It
  -- is the same shape as "the column grants bound these tables" from two nights
  -- ago: a bound stated in prose, resting on a relationship nobody checks. That
  -- one was false on inspection; this one is true for every sensible input and
  -- still not the standard the rest of this file holds itself to.
  --
  -- `IS NULL` FIRST, because this guard shipped without it and carried the very
  -- bug it was added to prevent: `cur.last_sent_at > now() - NULL` is NULL, the
  -- cooldown check never fires, and there is no cooldown at all — silently,
  -- since the mechanism works perfectly for every value that is not NULL. A
  -- NULL `p_ttl` is loud by accident, because `expires_at` is NOT NULL, but it
  -- arrives as a constraint violation rather than as anything about the TTL.
  -- (`mokawlon-40`, who asked for this line and then asked what it does when
  -- either side is NULL.)
  --
  -- Fourth instance in three days, and the last two were added by someone who
  -- had just read the previous one: `NOT (false OR NULL)` in the definer
  -- checks, `p_per_day < 1`, and this. Not carelessness — three-valued logic
  -- makes the safe spelling and the natural spelling different, and the natural
  -- one is what you write while thinking about the thing the guard is for. Which
  -- is an argument for a cheap wide lint rather than for trying harder.
  IF p_cooldown IS NULL OR p_ttl IS NULL OR p_cooldown > p_ttl THEN
    RAISE EXCEPTION 'a cooldown and a ttl are both required, and the cooldown may not outlive the code it guards (% > %)',
      p_cooldown, p_ttl USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM otp_requests WHERE phone = p_phone FOR UPDATE;
  IF FOUND AND NOT demo THEN
    IF cur.last_sent_at > now() - p_cooldown THEN
      outcome := 'cooldown';
      retry_after := ceil(extract(epoch FROM cur.last_sent_at + p_cooldown - now()))::int;
      RETURN;
    END IF;
  END IF;

  -- THE DAILY CAP IS CHARGED IN `rate_limits`, NOT ON THIS ROW, and that is not
  -- tidiness. It was `sent_count_today` here, and `mokawlon-40` pointed out that
  -- the expired-OTP sweeper nobody has written yet would reset it: deleting a
  -- row whose expiry says it is finished with hands that phone a fresh five
  -- sends, and five sends is the outer factor of `sends_per_day × max_attempts`.
  -- A tidy-up commit that reads only `expires_at` would quietly reset a rate
  -- limit for every number on the platform.
  --
  -- Third time this week a guard's second job was invisible from where the edit
  -- would be made — `messages_immutable` bounding a `conversations` DELETE,
  -- `complaints_guard` freezing `against_id`, and now this. The other two were
  -- treated with a comment, because they had no better home. This one does:
  -- `rate_limits` is a daily meter keyed independently of any request, with
  -- `rate_limit_take` already its operator, and "ten sends per phone per Riyadh
  -- day" is the same sentence as everything else in it.
  --
  -- The COOLDOWN stays on the row, and is safe there for the reason the daily
  -- cap is not: the row is swept only once expired, and an expired row is one
  -- whose cooldown has already passed.
  IF NOT demo AND NOT rate_limit_take('otp_send', p_phone, NULL, NULL,
                                      otp_max_sends_per_day()) THEN
    outcome := 'daily_limit'; RETURN;
  END IF;

  INSERT INTO otp_requests (phone, code_hash, channel, expires_at, attempts,
                            last_sent_at, is_demo, request_ip)
       VALUES (p_phone, p_hash, p_channel, now() + p_ttl, 0, now(), demo, p_ip)
  ON CONFLICT (phone) DO UPDATE
          SET code_hash = EXCLUDED.code_hash, channel = EXCLUDED.channel,
              expires_at = EXCLUDED.expires_at,
              -- A new code starts a new attempt budget, and never inherits a
              -- verification: the old `verified_at` must not survive a re-issue
              -- or a resend would hand back a verified session for a code
              -- nobody entered.
              attempts = 0, verified_at = NULL, verified_account = NULL, consumed_at = NULL,
              proof_hash = NULL,
              last_sent_at = now(), is_demo = EXCLUDED.is_demo,   -- always the derived value
              request_ip = coalesce(EXCLUDED.request_ip, otp_requests.request_ip)
    RETURNING otp_requests.expires_at INTO expires_at;
  outcome := 'sent';
END $$;

-- Compare, count the attempt, and record the verification, in one statement's
-- worth of transaction. The API never sees the stored hash.
--
-- THE CONSTANT-TIME COMPARE DOES NOT CARRY OVER, and that is a decision rather
-- than an oversight. `backend/functions/index.js:1072` is
-- `constantTimeEquals(hashCode(...), data.codeHash)`; this is `=` and `<>` on
-- `bytea`, which PostgreSQL does not promise to run in constant time. Both
-- sides are a 32-byte HMAC by CHECK constraint, so there is no length oracle,
-- and `pg_catalog` offers no constant-time compare to use instead — the honest
-- options were this note or writing one in C. A timing oracle across a network,
-- against a comparison that also costs a `FOR UPDATE` row lock and an index
-- probe, is not a practical attack on a 256-bit digest. Written down because
-- this file's discipline is that every divergence from `backend/functions/index.js` is,
-- and "we considered it and it does not carry over" is a different artefact
-- from silence. (`mokawlon-90`.)
CREATE FUNCTION otp_verify(p_phone text, p_hash bytea, p_proof_hash bytea,
                           OUT outcome text, OUT attempts_remaining int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur otp_requests%ROWTYPE; p_max_attempts int := otp_max_attempts();
BEGIN
  -- A NULL HASH IS NOT A WRONG CODE, IT IS A CALLER THAT FAILED TO COMPUTE ONE
  -- — and without this line it was a LOGIN.
  --
  -- `IF cur.code_hash <> p_hash THEN … RETURN` is the wrong-code branch, and
  -- `x <> NULL` is NULL, so with a NULL hash the branch did not fire and
  -- execution fell through to `SET verified_at = now()` and `outcome := 'ok'`.
  -- Measured: `otp_verify(phone, NULL)` returned ok and marked the row
  -- verified, for any phone with a pending code. `otp_verify` is granted to
  -- `mokawlon_app`, so that is the whole of login, for anybody.
  --
  -- Found by `mokawlon-90`, and not as a finding: they were showing that the
  -- plpgsql lint matched none of the eight guards in this schema that compare a
  -- parameter, and listed this one among the eight. The lint's green had been
  -- read as "there are none unsafe left" when it meant "it is looking at
  -- nothing", and an authentication bypass was sitting inside the difference.
  --
  -- RAISE rather than `wrong_code`, on the same line as every other argument
  -- check here: it fails immediately and universally on a caller bug rather
  -- than late and selectively on a user's request, and an outcome is a value a
  -- missing branch can default past.
  IF p_phone IS NULL OR p_hash IS NULL OR p_proof_hash IS NULL THEN
    RAISE EXCEPTION 'a phone, a hash and a proof are all required to verify a code'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM otp_requests WHERE phone = p_phone FOR UPDATE;
  IF NOT FOUND THEN outcome := 'no_pending_code'; RETURN; END IF;

  -- The idempotent retry `backend/functions/index.js:1079-1100` relies on: a second
  -- correct verify inside the TTL answers `ok` again rather than `expired`,
  -- because the client may not have received the first answer. The retry's own
  -- proof replaces the first, so the request that retried can go on, and a proof
  -- somebody kept from the first stops working (`mokawlon-2f`, `mokawlon-e6`).
  IF cur.verified_at IS NOT NULL AND cur.expires_at > now() AND cur.code_hash = p_hash THEN
    UPDATE otp_requests SET proof_hash = p_proof_hash WHERE phone = p_phone;
    outcome := 'ok'; attempts_remaining := p_max_attempts - cur.attempts; RETURN;
  END IF;

  IF cur.expires_at <= now() THEN outcome := 'expired'; RETURN; END IF;

  -- THE DEMO METER, charged before the per-code budget is consulted. A demo
  -- number pays no cooldown and no daily send cap, and a resend resets
  -- `attempts` — so the per-code budget bounds nothing for it, and the ceiling
  -- has to be per DAY across resends. Counted on the Riyadh day, like every
  -- other daily number here.
  -- In `rate_limits` for the same reason as the send cap: a meter attached to
  -- a row that a sweeper may delete is a meter the sweeper resets, and this one
  -- is the only thing bounding guesses at a demo code.
  IF cur.is_demo AND NOT rate_limit_take('otp_demo', p_phone, NULL, NULL,
                                         otp_demo_max_attempts_per_day()) THEN
    outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN;
  END IF;

  IF cur.attempts >= p_max_attempts THEN
    outcome := 'too_many_attempts'; attempts_remaining := 0; RETURN;
  END IF;

  UPDATE otp_requests SET attempts = attempts + 1 WHERE phone = p_phone
    RETURNING attempts INTO cur.attempts;
  attempts_remaining := greatest(p_max_attempts - cur.attempts, 0);

  -- Safe only because `p_hash` is NULL-checked at the top; `<>` against NULL
  -- is NULL, and a NULL here used to mean the wrong-code branch was skipped.
  IF cur.code_hash <> p_hash THEN outcome := 'wrong_code'; RETURN; END IF;
  UPDATE otp_requests SET verified_at = now(), proof_hash = p_proof_hash WHERE phone = p_phone;
  outcome := 'ok';
END $$;

-- Bind a verified code to the account it logged in, after A2 has found or made
-- one. Separate from `otp_verify` because the account does not exist yet when
-- the code is checked — A2 returns `isNew` and A3 creates it.
-- `expires_at > now()` is not decoration. `otp_verify`'s idempotent-retry
-- branch checks it and this must too, because splitting the two halves apart
-- split the argument that made the first one safe: `backend/functions/index.js:1085-99`
-- keeps the hash after a match on the grounds that the replay window is
-- "exactly the window the code was already valid for — five minutes — so it
-- widens nothing that was not already open". Nothing in this schema ever
-- deletes an `otp_requests` row, so without this a code verified last month is
-- still bindable, and the sentence stops being true the moment the binding
-- lives in its own function. (`mokawlon-90`, reading it before it landed.)
CREATE FUNCTION otp_bind_account(p_phone text, p_account uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean;
BEGIN
  -- A NULL ACCOUNT BOUND NOTHING AND ANSWERED `true`. The clause below is
  -- `verified_account IS NULL OR verified_account = p_account`, so a NULL
  -- account matched every unbound row, wrote NULL over NULL, and RETURNING
  -- reported a row — a caller that had lost its account id was told the
  -- verification was bound to it. Found by the one-NULL probe: the suite binds
  -- accounts with real ids, so the fixture was there and only the argument was
  -- wrong, which is the whole class.
  --
  -- plpgsql rather than sql, because a `LANGUAGE sql` body cannot raise and the
  -- honest answer here is a refusal rather than `false`: `false` means "there
  -- was no verified code to bind", which is a thing a caller retries.
  IF p_phone IS NULL OR p_account IS NULL THEN
    RAISE EXCEPTION 'a phone and an account are both required to bind a verification'
      USING ERRCODE = '22023';
  END IF;
  WITH bound AS (
    UPDATE otp_requests SET verified_account = p_account
     WHERE phone = p_phone AND verified_at IS NOT NULL AND expires_at > now()
       -- Bind once. Re-binding the SAME account is the idempotent retry A3 may
       -- make; re-binding a different one would let the last caller inside the
       -- window take a verification it did not earn. (`mokawlon-40` asked which
       -- of the two this was, which is how it became a decision.)
       AND (verified_account IS NULL OR verified_account = p_account)
     RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM bound) INTO ok;
  RETURN ok;
END $$;

-- A signup ticket carries a phone across the wall between "this number proved
-- itself" and "this person told us who they are", and it is single-use.
--
-- It is issued only to the caller holding the proof a verification of that
-- number minted, in the last fifteen minutes and not yet spent on a sign-in.
-- Taking the phone on the caller's word let one bug in A2 hand a ticket to any
-- number, and taking the number's verification as the proof let any caller take
-- one inside that window, without the code (`mokawlon-2f`, `mokawlon-e6`). It
-- records that proof, and lives until
-- fifteen minutes after that verification rather than after it was issued, the
-- window `session_start` asks for, so a registration that succeeds is always
-- followed by a sign-in that can. The life used to be the caller's, and a ticket
-- asked for with ten years lasted ten years (`mokawlon-2f`).
CREATE FUNCTION signup_ticket_issue(p_phone text, p_proof_hash bytea, p_ticket_hash bytea,
                                    p_ip inet DEFAULT NULL)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE proved timestamptz; until timestamptz;
BEGIN
  -- The ticket is what the caller comes back with, so a missing or wrong-sized
  -- one is a caller mistake and has to say so. Without this it fell through to
  -- `token_hash`'s NOT NULL as a raw 23502, or to its length CHECK as a raw
  -- 23514 — a constraint name in a log, which reads as a schema fault
  -- (`mokawlon-2f`).
  --
  -- AND IT GOES FIRST, WHICH IS THE HALF THAT IS NOT TIDYING. Below the proof
  -- lookup, a null ticket answered 23502 for a number holding a live verified
  -- proof and 42501 for one that was not — so a caller who supplied no ticket at
  -- all could tell the two apart by the error code, on any number they liked.
  -- Validating the argument before the lookup collapses both to one answer that
  -- says nothing about the number. `p_phone` is deliberately NOT checked here:
  -- it is the lookup key, a null one genuinely has no proof, and `proof_missing`
  -- is the honest answer that leaks nothing (`mokawlon-2f` measured both).
  IF p_ticket_hash IS NULL OR length(p_ticket_hash) <> 32 THEN
    RAISE EXCEPTION 'a signup ticket is found by a 32-byte token hash'
      USING ERRCODE = '22023';
  END IF;
  SELECT o.verified_at INTO proved FROM otp_requests o
   WHERE o.phone = p_phone
     AND o.proof_hash = p_proof_hash
     AND o.verified_at > now() - interval '15 minutes'
     AND o.consumed_at IS NULL;
  IF proved IS NULL THEN
    RAISE EXCEPTION 'proof_missing: a signup ticket needs the proof of a code this number verified in the last fifteen minutes'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO signup_tickets (token_hash, phone, expires_at, proof_hash, ip)
  VALUES (p_ticket_hash, p_phone, proved + interval '15 minutes', p_proof_hash, p_ip)
  RETURNING expires_at INTO until;
  RETURN until;
END $$;

-- Registration, and the only way the product makes an account. The ticket is
-- spent in the same statement that makes the row for its number, so neither
-- happens without the other: a failure leaves the ticket to be used again, and a
-- used or expired ticket makes nothing. What a registration chooses is what the
-- app can never change afterwards, customer or contractor and the public
-- address; the rest of the profile is the new account's own UPDATE, in the same
-- transaction, before `session_start`. The date the number was proved is the
-- server's. A number that already has an account is told to sign in rather than
-- shown a constraint name (`mokawlon-2f`).
CREATE FUNCTION account_register(p_ticket bytea, p_signed_up_as party_role,
                                 p_slug text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE made uuid; broke text;
BEGIN
  BEGIN
    WITH spent AS (
      UPDATE signup_tickets SET used_at = now()
       WHERE token_hash = p_ticket AND used_at IS NULL AND expires_at > now()
       RETURNING phone)
    INSERT INTO accounts (phone, phone_verified_at, signed_up_as, slug)
    SELECT phone, now(), p_signed_up_as, p_slug FROM spent
    RETURNING id INTO made;
  -- An address refused by its shape, or held by somebody, is said by name too,
  -- and leaves the ticket as the taken number does (`mokawlon-2f`).
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS broke = CONSTRAINT_NAME;
      IF broke = 'accounts_phone_key' THEN
        RAISE EXCEPTION 'already_registered: this number has an account; sign in instead'
          USING ERRCODE = '23505';
      END IF;
      IF broke IN ('accounts_slug_key', 'legacy_slugs_reserved') THEN
        RAISE EXCEPTION 'slug_taken: that address belongs to somebody else; choose another'
          USING ERRCODE = '23505';
      END IF;
      RAISE;
    WHEN check_violation THEN
      GET STACKED DIAGNOSTICS broke = CONSTRAINT_NAME;
      IF broke = 'accounts_slug_check' THEN
        RAISE EXCEPTION 'slug_invalid: an address is 1 to 120 characters, with no slash or space'
          USING ERRCODE = '22023';
      END IF;
      RAISE;
  END;
  IF made IS NULL THEN
    RAISE EXCEPTION 'ticket_invalid: that signup ticket is unknown, used or expired; verify the number again'
      USING ERRCODE = '42501';
  END IF;
  RETURN made;
END $$;

-- Named, because a definer is not born reachable by the application. Each of
-- these is open by design in the same sense as `complaint_register`: the caller
-- has no identity yet, and that is what the function is for. What bounds them
-- is that none hands out anything it was given — `otp_verify` takes a hash and
-- returns an outcome, never the stored hash — and that every ceiling is
-- enforced inside, where the caller cannot reach it.
REVOKE ALL ON FUNCTION rate_limit_take(text, text, int, interval, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_issue(text, bytea, otp_channel, interval, interval, inet) FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_max_sends_per_day() FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_demo_max_attempts_per_day() FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_verify(text, bytea, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_max_attempts() FROM PUBLIC;
REVOKE ALL ON FUNCTION otp_bind_account(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION signup_ticket_issue(text, bytea, bytea, inet) FROM PUBLIC;
REVOKE ALL ON FUNCTION account_register(bytea, party_role, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION rate_limit_take(text, text, int, interval, int) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_issue(text, bytea, otp_channel, interval, interval, inet) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_max_sends_per_day() TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_demo_max_attempts_per_day() TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_verify(text, bytea, bytea) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_max_attempts() TO mokawlon_app;
GRANT EXECUTE ON FUNCTION otp_bind_account(text, uuid) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION signup_ticket_issue(text, bytea, bytea, inet) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION account_register(bytea, party_role, text) TO mokawlon_app;

-- And the tables themselves are the application's to ask about, never to touch.
REVOKE ALL ON otp_requests, rate_limits, signup_tickets
  FROM mokawlon_app, mokawlon_worker, mokawlon_ro;

