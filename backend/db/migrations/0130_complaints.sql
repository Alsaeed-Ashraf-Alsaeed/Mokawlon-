-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- سجل الشكاوى — the complaints register.
--
-- Not a feature. **اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة
-- الثامنة، البند ٨**, quoted in `backend/functions/complaints.js:26`:
--
--   > "صفحة في المنصة لاستقبال الشكاوى، على أن تتضمن نموذج تقديم الشكوى ورقم
--   >  قيد الشكوى وتاريخها، والإجراءات التي تمت بشأنها ومدة معالجتها"
--
-- Six deliverables, and the last two are what make it a register rather than a
-- contact form:
--
--   الإجراءات التي تمت بشأنها — what was actually *done*, from a closed
--     vocabulary, per stage. "A column of prose cannot be counted, and a
--     moderator writing «تم الحل» has recorded nothing."
--   ومدة معالجتها — a duration, computed and rendered, in business days,
--     excluding time the case spent waiting on the complainant rather than on
--     us.
--
-- Three properties carry the whole design, and all three become schema here:
--
--   1. **The number is allocated inside the write.** "Two concurrent callers
--      reading the same counter would be handed the same number, which in a
--      register keyed by case number means one complaint silently overwriting
--      another." Firestore serialised on the counter document; here the counter
--      is a row and `ON CONFLICT DO UPDATE` is the lock — and because it is a
--      row rather than a sequence, a rolled-back registration gives its number
--      back. A register with holes in it invites the question the holes cannot
--      answer.
--   2. **Anyone may file, nobody may browse.** `firestore.rules` could not
--      express "anonymous may create but never read", so intake ran entirely on
--      the Admin SDK. Here the application role holds no write privilege on any
--      of these tables at all and the definer functions below are the only way
--      in — which is the same sentence, said once.
--   3. **The audited party cannot edit the audit.** `0131_complaints_guard`
--      freezes the intake record and makes the timeline append-only. It is a
--      separate file because it is the lock, and a lock should be reviewable on
--      its own.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- ---------------------------------------------------------------------------
-- The three vocabularies
-- ---------------------------------------------------------------------------
-- Each of these is a list that today lives in `backend/functions/complaints.js`, in
-- `webapp/src/lib/models/complaint.ts` and in `mobile-app/lib/data/models/
-- complaint.dart` — "three copies, because the clients draw the picker and this
-- validates it; a value they disagree on is a form that fails on submit with
-- nothing the user can fix."

CREATE TABLE complaint_categories (
  category complaint_category PRIMARY KEY,
  ordinal  smallint NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  label_ar text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 40)
);
INSERT INTO complaint_categories (category, ordinal, label_ar) VALUES
  ('ad',         1, 'إعلان عقاري'),
  ('advertiser', 2, 'سلوك معلن'),
  ('service',    3, 'خدمات المنصة'),
  ('payment',    4, 'مبالغ ورسوم'),
  ('privacy',    5, 'الخصوصية والبيانات'),
  ('other',      6, 'أخرى');

-- "Seven states rather than the obvious three, and each of the extra four earns
-- its place." `is_open` is `OPEN_STATUSES`/`CLOSED_STATUSES` — two arrays that
-- had to stay each other's complement, checked in five places — as one column.
CREATE TABLE complaint_statuses (
  status   complaint_status PRIMARY KEY,
  ordinal  smallint NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  label_ar text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 40),
  is_open  boolean NOT NULL,
  -- Whether a moderator may set it. `withdrawn` and `appealed` are the
  -- complainant's alone: "a moderator who could write them could withdraw a
  -- complaint against the platform on the complainant's behalf."
  by_moderator boolean NOT NULL
);
INSERT INTO complaint_statuses (status, ordinal, label_ar, is_open, by_moderator) VALUES
  ('received',            1, 'مقيّدة ومستلمة',   true,  true),
  ('inReview',            2, 'قيد المعالجة',      true,  true),
  ('awaitingComplainant', 3, 'بانتظار إيضاح منك', true,  true),
  ('appealed',            4, 'تظلم قيد النظر',    true,  false),
  ('resolved',            5, 'تمت المعالجة',      false, true),
  ('rejected',            6, 'مغلقة دون إجراء',   false, true),
  ('withdrawn',           7, 'مسحوبة بطلبك',      false, false);

-- **الإجراءات التي تمت بشأنها**, the fifth deliverable, "and the reason this is
-- not a free-text field. A regulator auditing this register needs to count how
-- many complaints led to an advertisement being removed."
CREATE TABLE complaint_actions (
  action   complaint_action PRIMARY KEY,
  ordinal  smallint NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  label_ar text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 60)
);
INSERT INTO complaint_actions (action, ordinal, label_ar) VALUES
  ('underStudy',             1,  'بدء دراسة الشكوى'),
  ('clarificationRequested', 2,  'طلب إيضاح من مقدم الشكوى'),
  ('adCorrected',            3,  'تصحيح بيانات الإعلان'),
  ('adRemoved',              4,  'إزالة الإعلان من المنصة'),
  ('advertiserWarned',       5,  'تنبيه المعلن'),
  ('advertiserSuspended',    6,  'إيقاف حساب المعلن'),
  ('listingLicenceChecked',  7,  'التحقق من ترخيص الإعلان'),
  ('refunded',               8,  'رد المبالغ المستحقة'),
  ('platformFixed',          9,  'تصحيح خطأ في المنصة'),
  ('referredToAuthority',    10, 'إحالة إلى الجهة المختصة'),
  ('noViolationFound',       11, 'لم يثبت وجود مخالفة'),
  ('outOfScope',             12, 'خارج نطاق اختصاص المنصة'),
  ('duplicate',              13, 'شكوى مكررة'),
  ('none',                   14, 'لا يوجد إجراء');

-- The three vocabularies are the register's, not the application's: a status
-- that could be renamed, or an action added, is a register whose closed list is
-- not closed.
REVOKE INSERT, UPDATE, DELETE ON
  complaint_categories, complaint_statuses, complaint_actions FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- The published numbers
-- ---------------------------------------------------------------------------
-- Both are commitments printed on a public page, so they live in one place and
-- a test compares them with the JavaScript they came from.
CREATE FUNCTION complaint_sla_days() RETURNS int
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 5 $$;
CREATE FUNCTION complaint_appeal_window() RETURNS interval
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT interval '15 days' $$;

-- The intake ceilings. Charged by the API, which is the only thing that knows
-- the caller's address — but the numbers live here, with the other published
-- ones, so they cannot quietly become different numbers in a handler.
--
-- Filing and reading are metered separately and very differently: "reading your
-- own case back, or answering a request for clarification, is something an
-- anxious complainant will legitimately do repeatedly, and unlike filing it
-- creates nothing."
CREATE FUNCTION complaint_intake_quota() RETURNS TABLE (per_hour int, per_day int)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 8, 30 $$;
CREATE FUNCTION complaint_track_quota() RETURNS TABLE (per_hour int, per_day int)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 60, 200 $$;

-- `arabicDuration` — **مدة معالجتها** as a reader sees it. "Rendering it
-- '3 days' or, worse, leaving two timestamps for them to subtract, is how a
-- compliance requirement turns into a field nobody reads."
--
-- Ported including its rounding: a case of one day and twenty-three hours
-- reads as «يوم واحد و24 ساعة», because the hours are rounded independently of
-- the days. Faithful to the JavaScript, and the register's stored labels must
-- match what the site has been showing.
CREATE FUNCTION arabic_duration(d interval) RETURNS text
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE ms numeric; n int; h int; day_part text; hour_part text;
BEGIN
  IF d IS NULL THEN RETURN '—'; END IF;
  ms := extract(epoch FROM d) * 1000;
  IF ms < 0 THEN RETURN '—'; END IF;

  IF ms < 3600000 THEN
    n := greatest(1, round(ms / 60000)::int);
    RETURN CASE WHEN n = 1 THEN 'دقيقة واحدة'
                WHEN n = 2 THEN 'دقيقتان'
                WHEN n <= 10 THEN n || ' دقائق'
                ELSE n || ' دقيقة' END;
  END IF;

  IF ms < 86400000 THEN
    n := round(ms / 3600000)::int;
    RETURN CASE WHEN n = 1 THEN 'ساعة واحدة'
                WHEN n = 2 THEN 'ساعتان'
                WHEN n <= 10 THEN n || ' ساعات'
                ELSE n || ' ساعة' END;
  END IF;

  n := floor(ms / 86400000)::int;
  h := round((ms::bigint % 86400000) / 3600000.0)::int;
  day_part := CASE WHEN n = 1 THEN 'يوم واحد'
                   WHEN n = 2 THEN 'يومان'
                   WHEN n <= 10 THEN n || ' أيام'
                   ELSE n || ' يوماً' END;
  IF h = 0 THEN RETURN day_part; END IF;
  hour_part := CASE WHEN h = 1 THEN 'ساعة'
                    WHEN h = 2 THEN 'ساعتان'
                    WHEN h <= 10 THEN h || ' ساعات'
                    ELSE h || ' ساعة' END;
  RETURN day_part || ' و' || hour_part;
END $$;

-- ---------------------------------------------------------------------------
-- The counter
-- ---------------------------------------------------------------------------
-- One row per Riyadh calendar year. Not a Postgres sequence, deliberately: a
-- sequence does not roll back, so every failed registration would leave a hole
-- in a numbered register — and «رقم قيد» ٤١ following ٣٩ is a question with no
-- good answer. A row in a table rolls back with the transaction that failed.
--
-- The year is Riyadh's, not UTC's: "for the three hours after midnight Riyadh
-- on 1 January every complaint would be numbered into the year that just ended
-- — whose counter has already been passed, so the numbers would be **reused**.
-- A duplicate case number is the one failure this whole design exists to
-- prevent."
CREATE TABLE complaint_counters (
  reg_year   smallint PRIMARY KEY CHECK (reg_year BETWEEN 2020 AND 2200),
  seq        int NOT NULL CHECK (seq >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION riyadh_year(at timestamptz DEFAULT now()) RETURNS smallint
LANGUAGE sql STABLE PARALLEL SAFE AS
$$ SELECT extract(year FROM (at AT TIME ZONE 'Asia/Riyadh'))::smallint $$;

-- `caseToken` — four characters from an alphabet with no O/0/I/1, out of the
-- CSPRNG because "the token is half of the credential that guards every
-- complaint". 256 is a whole multiple of 32, so the modulo is uniform.
CREATE FUNCTION case_token() RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
                           1 + (get_byte(g.b, i) % 32), 1), '' ORDER BY i)
    FROM (SELECT gen_random_bytes(4) AS b) g, generate_series(0, 3) AS i
$$;

-- ---------------------------------------------------------------------------
-- complaints
-- ---------------------------------------------------------------------------
CREATE TABLE complaints (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),

  -- رقم قيد الشكوى. `MK-2026-000123-K4QM` — year, sequence, and four random
  -- characters. The sequence alone made one half of the credential free:
  -- "guessing which of a few thousand known numbers filed which of a few
  -- hundred known case numbers". Cases registered before the token keep
  -- resolving under the number their complainant was given, which is why the
  -- token is nullable and the number is generated around it.
  reg_year    smallint NOT NULL,
  reg_seq     int NOT NULL CHECK (reg_seq >= 1),
  case_token  char(4) CHECK (case_token ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$'),
  case_number text GENERATED ALWAYS AS
                ('MK-' || reg_year::text || '-' || lpad(reg_seq::text, 6, '0')
                 || CASE WHEN case_token IS NULL THEN '' ELSE '-' || case_token END) STORED,

  -- The complainant. Not an account: "someone harmed by a listing here may have
  -- no account and no reason to want one."
  complainant_name  text NOT NULL CHECK (length(complainant_name) BETWEEN 1 AND 80),
  complainant_phone text NOT NULL CHECK (complainant_phone ~ '^\+[0-9]{6,15}$'),
  complainant_email text NOT NULL DEFAULT '' CHECK (length(complainant_email) <= 120),
  -- Optional, and it stays optional: "demanding a national ID from someone
  -- reporting a fraudulent listing turns a complaints channel into an identity
  -- check."
  --
  -- **Arrives already encrypted.** The first version took the key as an
  -- argument and encrypted here, which is the pattern `moderator_enrol` was
  -- deliberately built to avoid — and the consequence is sharper than it looks:
  -- Postgres logs the whole statement, parameters included, whenever one
  -- raises, and `complaint_register` raises on every routine form-validation
  -- failure. A complainant typing a four-character subject would have written
  -- the key that protects every national ID ever collected into the log, next
  -- to the plaintext one. `log_min_duration_statement = 200` does the same
  -- thing with no error at all, and this function contends on a single counter
  -- row per year, so slow calls are expected rather than exceptional.
  --
  -- The shape check moved with the plaintext: `invalid_national_id` is the
  -- API's to raise, because the API is the only thing that can see the digits.
  complainant_national_id_enc bytea,

  -- Who it is against, when it is against somebody here.
  against_id    uuid REFERENCES accounts ON DELETE SET NULL,
  against_phone text NOT NULL DEFAULT '' CHECK (against_phone = '' OR against_phone ~ '^\+[0-9]{6,15}$'),

  category  complaint_category NOT NULL REFERENCES complaint_categories,
  subject   text NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  details   text NOT NULL CHECK (length(details) BETWEEN 1 AND 2000),
  reference text NOT NULL DEFAULT '' CHECK (length(reference) <= 200),
  source    text NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'app')),

  status    complaint_status NOT NULL DEFAULT 'received' REFERENCES complaint_statuses,

  -- وتاريخها. "Never client-supplied: a complainant who could set this could
  -- backdate a case into an SLA we already missed, or forward-date one out of
  -- it."
  registered_at timestamptz NOT NULL DEFAULT now(),
  due_at        timestamptz NOT NULL,
  closed_at     timestamptz,

  -- The clock. `slaPausedMs` was a number of milliseconds because JavaScript
  -- has nowhere else to put a duration; here it is an interval.
  sla_paused       interval NOT NULL DEFAULT interval '0'
                     CHECK (sla_paused >= interval '0'),
  sla_paused_since timestamptz,

  -- Frozen at closure. "Computed live it would shift every time the register
  -- was read, which is not what a record is."
  processing_minutes int NOT NULL DEFAULT 0 CHECK (processing_minutes >= 0),
  processing_label   text NOT NULL DEFAULT '' CHECK (length(processing_label) <= 60),
  met_sla            boolean,

  appeal_count  smallint NOT NULL DEFAULT 0 CHECK (appeal_count >= 0),
  last_action   complaint_action NOT NULL DEFAULT 'none' REFERENCES complaint_actions,
  resolution_note text NOT NULL DEFAULT '' CHECK (length(resolution_note) <= 1000),
  resolved_by   uuid REFERENCES accounts ON DELETE SET NULL,
  resolved_at   timestamptz,

  -- "Triage only, never returned to any client. A register that cannot tell one
  -- aggrieved person from one script has no way to defend itself without also
  -- refusing the person."
  intake_ip     inet,
  -- sha256 over the intake as it was filed. The ETL recomputes it from the
  -- exported line; if the two differ, the row in this register is not the
  -- complaint that was made.
  source_digest bytea NOT NULL CHECK (length(source_digest) = 32),

  updated_at    timestamptz NOT NULL DEFAULT now(),

  UNIQUE (reg_year, reg_seq),
  UNIQUE (case_number),
  CHECK (closed_at IS NULL OR closed_at >= registered_at),
  CHECK (resolved_by IS NULL OR resolved_at IS NOT NULL),
  CHECK (sla_paused_since IS NULL OR closed_at IS NULL)
);

-- الإجراءات التي تمت بشأنها, in order, each with its date. Append-only, and
-- `0131_complaints_guard` is what makes that true rather than intended.
CREATE TABLE complaint_timeline (
  complaint_id uuid NOT NULL REFERENCES complaints ON DELETE RESTRICT,
  ordinal      int  NOT NULL CHECK (ordinal >= 1),
  status       complaint_status NOT NULL REFERENCES complaint_statuses,
  action       complaint_action NOT NULL DEFAULT 'none' REFERENCES complaint_actions,
  actor        complaint_actor  NOT NULL,
  -- "Who signed the stage. Present in the register and stripped by publicView
  -- before it reaches the complainant — they are owed the decision and its
  -- date, not the moderator's phone number."
  by_id        uuid REFERENCES accounts ON DELETE SET NULL,
  note         text NOT NULL DEFAULT '' CHECK (length(note) <= 1500),
  at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (complaint_id, ordinal),
  CHECK (by_id IS NULL OR actor = 'platform')
);

CREATE TABLE complaint_evidence (
  complaint_id uuid NOT NULL REFERENCES complaints ON DELETE RESTRICT,
  ordinal      smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 5),
  -- "The stored name is ours, not theirs: a filename from an untrusted client
  -- is a path-traversal question nobody needs to answer." A key in the private
  -- bucket, never a URL — these are somebody's contracts and receipts.
  object_path  text NOT NULL CHECK (length(object_path) BETWEEN 1 AND 400
                                    AND object_path !~* '^[a-z][a-z0-9+.-]*:'),
  name         text NOT NULL DEFAULT '' CHECK (length(name) <= 120),
  content_type text NOT NULL CHECK (content_type IN
                 ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes        bigint NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (complaint_id, ordinal),
  UNIQUE (complaint_id, object_path),
  -- The shape `complaint_attach` builds, so a key that points anywhere else —
  -- another case, a traversal, a bucket root — is not storable at all.
  CHECK (object_path ~ '^evidence/MK-[0-9]{4}-[0-9]{6}(-[A-Z0-9]{4})?/[1-5]\.(jpg|png|webp|pdf)$')
);

CREATE INDEX complaints_open ON complaints (registered_at DESC, id)
  WHERE status IN ('received', 'inReview', 'awaitingComplainant', 'appealed');
CREATE INDEX complaints_due ON complaints (due_at, id)
  WHERE status IN ('received', 'inReview', 'appealed');
CREATE INDEX complaints_by_phone ON complaints (complainant_phone, registered_at DESC, id);
CREATE INDEX complaints_against  ON complaints (against_id, registered_at DESC, id)
  WHERE against_id IS NOT NULL;
CREATE INDEX complaints_resolver ON complaints (resolved_by) WHERE resolved_by IS NOT NULL;
-- The regulator's question: how many, of what, in what year, and how did they
-- end. The three single-column indexes under it are the same question asked one
-- axis at a time — «كم شكوى أدت إلى إزالة إعلان» is a count over `last_action`
-- — and they are also the child side of the vocabulary foreign keys.
CREATE INDEX complaints_report   ON complaints (reg_year, category, status);
CREATE INDEX complaints_status   ON complaints (status);
CREATE INDEX complaints_category ON complaints (category);
CREATE INDEX complaints_action   ON complaints (last_action);
CREATE INDEX complaint_timeline_status ON complaint_timeline (status);
CREATE INDEX complaint_timeline_action ON complaint_timeline (action);
CREATE INDEX complaint_timeline_by     ON complaint_timeline (by_id) WHERE by_id IS NOT NULL;

CREATE TRIGGER complaints_touch BEFORE UPDATE ON complaints
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
-- The application role reads the register and writes none of it. Everything
-- that changes a complaint is a definer function below, which is the only way
-- to keep "anyone may file, nobody may browse, the audited party cannot edit
-- the audit" true at the same time.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  complaints, complaint_timeline, complaint_evidence, complaint_counters
  FROM mokawlon_app;
-- A complaint is a named person's account of a dispute with another named
-- person. Analytics gets the register's shape — how many, of what, how long,
-- and whether we met the commitment — and none of its contents.
SELECT app_hide_cols('complaints', 'mokawlon_ro'::regrole, ARRAY[
  'complainant_name', 'complainant_phone', 'complainant_email',
  'complainant_national_id_enc', 'against_phone', 'subject', 'details',
  'reference', 'resolution_note', 'intake_ip', 'source_digest']);
SELECT app_hide_cols('complaint_timeline', 'mokawlon_ro'::regrole, ARRAY['note']);
SELECT app_hide_cols('complaint_evidence', 'mokawlon_ro'::regrole,
                     ARRAY['object_path', 'name']);

-- ---------------------------------------------------------------------------
-- مدة معالجتها
-- ---------------------------------------------------------------------------
CREATE TYPE complaint_clock AS (elapsed interval, label text, overdue boolean, paused boolean);

-- `processingOf`. Time spent in `awaitingComplainant` is subtracted: "a case
-- waiting on the person who filed it is not a case we are late on, and counting
-- it would either overstate our own delay or push us to close live cases to
-- protect a number."
-- FIVE SCALARS, NOT THE ROW, and the row form below delegates to this one.
--
-- The clock reads exactly five columns and every one is a timestamp or an
-- interval — no name, no phone, no national id. That matters because the ROW
-- form is a whole-row reference, and a whole-row reference needs SELECT on
-- EVERY column of `complaints`, including the ones that are the whole reason
-- anybody would want to restrict this table.
--
-- Measured by `mokawlon-2f` at 9bb41f7: `complaint_queue` and `complaints_public`
-- both answered before, and after a single
-- `app_hide_cols('complaints','mokawlon_app', ARRAY['complainant_phone'])` both
-- answered "ERROR: permission denied for table complaints". Two views, and all
-- three roles read them.
--
-- Same door as `account_is_suspended(a accounts)`, found the same way and closed
-- the same way — and it is a door no search for `*` opens, because the whole-row
-- reference is spelled as a bare alias and the error names the base table rather
-- than the expression. Two instances now, both invoker functions taking a row
-- type; a catalogue scan for that shape is what found the second.
--
-- This overload is stable against whatever column decision the register
-- eventually takes, which `account_is_suspended`'s was not: the two columns that
-- one reads sit on the table whose column set is in dispute. These five never
-- will be.
CREATE FUNCTION complaint_processing(p_closed_at timestamptz, p_paused_since timestamptz,
                                     p_paused interval, p_registered_at timestamptz,
                                     p_due_at timestamptz, at timestamptz DEFAULT now())
RETURNS complaint_clock LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE ends timestamptz; paused_total interval; is_paused boolean; out_row complaint_clock;
BEGIN
  ends := coalesce(p_closed_at, at);
  is_paused := p_paused_since IS NOT NULL AND p_closed_at IS NULL;
  paused_total := p_paused
    + CASE WHEN is_paused THEN ends - p_paused_since ELSE interval '0' END;
  out_row.elapsed := greatest(interval '0', ends - p_registered_at - paused_total);
  out_row.label := arabic_duration(out_row.elapsed);
  -- "Only an open case can be late. A closed one either met the commitment or
  -- did not, and that is recorded on the row as `metSla`."
  out_row.overdue := p_closed_at IS NULL AND NOT is_paused AND at > p_due_at;
  out_row.paused := is_paused;
  RETURN out_row;
END $$;

-- The row form, kept for the two `SECURITY DEFINER` bodies that call it with a
-- row already in hand. They run as the owner, where a whole-row reference costs
-- nothing. One definition of the arithmetic, in the overload above.
CREATE FUNCTION complaint_processing(c complaints, at timestamptz DEFAULT now())
RETURNS complaint_clock LANGUAGE sql STABLE AS $$
  SELECT complaint_processing(c.closed_at, c.sla_paused_since, c.sla_paused,
                              c.registered_at, c.due_at, at)
$$;

-- ---------------------------------------------------------------------------
-- Registration
-- ---------------------------------------------------------------------------
-- The digest of the intake as filed. Both this function and the ETL compute it
-- the same way, so a row whose intake was altered stops matching the complaint
-- that was made.
CREATE FUNCTION complaint_digest(p_name text, p_phone text, p_email text,
                                 p_category complaint_category, p_subject text,
                                 p_details text, p_reference text, p_against text)
RETURNS bytea LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT sha256(convert_to(
    concat_ws(E'\n', coalesce(p_name, ''), coalesce(p_phone, ''), coalesce(p_email, ''),
              p_category::text, coalesce(p_subject, ''), coalesce(p_details, ''),
              coalesce(p_reference, ''), coalesce(p_against, '')), 'UTF8'))
$$;

-- The shortest complaint we will register, and the rest of the intake form's
-- refusals. The error is raised with the code the endpoint answered with, so
-- one vocabulary reaches the form whether the refusal came from the API or from
-- here.
CREATE FUNCTION complaint_register(
  p_name text, p_phone text, p_category complaint_category,
  p_subject text, p_details text,
  p_email text DEFAULT '', p_national_id_enc bytea DEFAULT NULL,
  p_against_phone text DEFAULT NULL, p_reference text DEFAULT '',
  p_source text DEFAULT 'web', p_ip inet DEFAULT NULL)
RETURNS TABLE (case_number text, registered_at timestamptz, due_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- Truncated here, once, and the same values are both stored and hashed.
  -- `trimmed()` truncates rather than refuses — "an 85-character name is an
  -- Arabic full name with father, grandfather and tribe, not an attack" — and a
  -- digest taken over the untruncated text could never be recomputed from the
  -- row it is stored on, which is the one thing it exists to allow.
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := complaint_phone(p_phone);
  v_email text := left(btrim(coalesce(p_email, '')), 120);
  v_subject text := left(btrim(coalesce(p_subject, '')), 120);
  v_details text := left(btrim(coalesce(p_details, '')), 2000);
  v_reference text := left(btrim(coalesce(p_reference, '')), 200);
  v_against text := complaint_phone(p_against_phone);
  v_year smallint := riyadh_year();
  v_seq int; v_id uuid; v_now timestamptz := now();
BEGIN
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'invalid_name' USING ERRCODE = '23514';
  END IF;
  -- "The one field we insist on being reachable by. A complaint we cannot
  -- answer is a complaint we cannot resolve."
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'invalid_phone' USING ERRCODE = '23514';
  END IF;
  IF v_email <> '' AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$' THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '23514';
  END IF;
  IF length(v_subject) < 5 THEN
    RAISE EXCEPTION 'invalid_subject' USING ERRCODE = '23514';
  END IF;
  -- MIN_COMPLAINT_DETAILS: "a register whose rows say «مشكلة» is one nobody —
  -- not the moderator, not the Authority — can act on."
  IF length(v_details) < 20 THEN
    RAISE EXCEPTION 'invalid_details' USING ERRCODE = '23514';
  END IF;

  INSERT INTO complaint_counters (reg_year, seq) VALUES (v_year, 1)
  ON CONFLICT (reg_year) DO UPDATE
    SET seq = complaint_counters.seq + 1, updated_at = now()
  RETURNING seq INTO v_seq;

  INSERT INTO complaints (
    reg_year, reg_seq, case_token, complainant_name, complainant_phone,
    complainant_email, complainant_national_id_enc, against_id, against_phone,
    category, subject, details, reference, source, registered_at, due_at,
    intake_ip, source_digest)
  VALUES (
    v_year, v_seq, case_token(), v_name, v_phone, v_email,
    p_national_id_enc,
    (SELECT id FROM accounts WHERE phone = v_against AND deleted_at IS NULL),
    coalesce(v_against, ''),
    p_category, v_subject, v_details, v_reference,
    CASE WHEN p_source = 'app' THEN 'app' ELSE 'web' END,
    v_now, add_business_days(v_now, complaint_sla_days()),
    p_ip,
    complaint_digest(v_name, v_phone, v_email, p_category, v_subject, v_details,
                     v_reference, coalesce(v_against, '')))
  RETURNING id INTO v_id;

  -- "The audit trail, opened here so that no complaint exists without a first
  -- stage."
  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note)
  VALUES (v_id, 1, 'received', 'none', 'platform',
          'تم قيد الشكوى في السجل وإصدار رقم القيد.');

  RETURN QUERY SELECT c.case_number, c.registered_at, c.due_at
                 FROM complaints c WHERE c.id = v_id;
END $$;
-- Named, because a definer is not born reachable by the application: Q1, and the register is a public intake by design: a complaints channel
-- that refuses an anonymous complainant is not a complaints channel.
REVOKE ALL ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- Opening a case: the pair, and nothing else
-- ---------------------------------------------------------------------------
-- "The phone is the key, not the case number." Returns NULL for both "no such
-- case" and "wrong phone", "so that the two are indistinguishable to the
-- caller".
CREATE FUNCTION complaint_open(p_case text, p_phone text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM complaints c
   WHERE c.case_number = upper(btrim(coalesce(p_case, '')))
     AND c.complainant_phone = complaint_phone(p_phone)
$$;

-- ---------------------------------------------------------------------------
-- The stages
-- ---------------------------------------------------------------------------
-- Appends one stage. Internal: its EXECUTE is revoked below, and it has to be,
-- for two separate reasons.
--
-- It is a SECURITY DEFINER INSERT into a table that `0131` makes append-only —
-- so a row written through it can never be removed, by anyone, including the
-- owner. An unrevoked EXECUTE therefore let any role that could connect write a
-- permanent «لم يثبت وجود مخالفة» into a REGA-facing register, attributed to
-- the platform, and analytics could do it too: PostgreSQL grants EXECUTE on new
-- functions to PUBLIC by default, so "the app cannot call it" is never true
-- until somebody writes the REVOKE.
--
-- And `max(ordinal) + 1` is only safe under a lock, so **every caller takes
-- `FOR UPDATE` on the complaint row first** — a discipline that only holds
-- while the guarded functions are the only way in.
CREATE FUNCTION complaint_stage(p_id uuid, p_status complaint_status,
                                p_action complaint_action, p_actor complaint_actor,
                                p_note text, p_by uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, by_id)
  SELECT p_id, coalesce(max(ordinal), 0) + 1, p_status, p_action, p_actor,
         left(coalesce(p_note, ''), 1500), p_by
    FROM complaint_timeline WHERE complaint_id = p_id
$$;

-- A moderator's decision. `onComplaintDecided` did this in a trigger because
-- the moderator's client could only write four fields; here the four fields and
-- everything they imply are one statement.
CREATE FUNCTION complaint_decide(p_case text, p_status complaint_status,
                                 p_action complaint_action DEFAULT 'none',
                                 p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now();
        closes boolean; allowed boolean; conflicted boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- A decision is three values and none of them is optional. Without this the
  -- refusals still happened, but by accident and in three different dialects: a
  -- NULL status fell through to `INTO STRICT` and said «query returned no
  -- rows», a NULL action reached the UPDATE and said «null value in column
  -- last_action», and the idempotency short-circuit below quietly stopped being
  -- an equality at all. Each of those is an argument check written by the
  -- component that happened to be standing next to the mistake. This one says
  -- what it means, and it is what makes the short-circuit below an equality
  -- rather than a three-valued expression. (`mokawlon-90`'s lint, which listed
  -- that short-circuit among the guards nothing was looking at.)
  IF p_case IS NULL OR p_status IS NULL OR p_action IS NULL THEN
    RAISE EXCEPTION 'a decision needs a case, a status and an action'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO c FROM complaints WHERE case_number = upper(btrim(p_case)) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such case' USING ERRCODE = '23503';
  END IF;

  -- DECISION W ON THE REGISTER, AND THE ONE DOOR WHERE THE BAR HAS AN EXCEPTION.
  -- The other three refuse outright: another moderator decides, and nothing is
  -- lost but a routing hop. Here the artefact is regulated and carries a clock,
  -- so refusing when NOBODY may decide would breach an SLA silently rather than
  -- delay something.
  --
  -- But the exception is deadlock alone. A bar on one moderator is routing, not
  -- an SLA risk. Permitting a conflicted decision as the ordinary path would put
  -- the weakest conflict protection on the highest-stakes door, and a decision
  -- on this register is not unwindable — "reviewed by whom, on what trigger, and
  -- with what remedy once the complainant has already been answered by their own
  -- counterparty?" has no good answer (`mokawlon-2f`). A suspension is
  -- reversible and can carry a flag; this cannot (`mokawlon-e6`, correcting
  -- their own position).
  conflicted := complaint_conflict(app_account_id(), c.id);
  IF conflicted AND NOT complaint_undecidable(c.id) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  SELECT by_moderator, NOT is_open INTO STRICT allowed, closes
    FROM complaint_statuses WHERE status = p_status;
  IF NOT allowed THEN
    RAISE EXCEPTION 'a moderator may not set %; that is the complainant''s', p_status
      USING ERRCODE = '42501';
  END IF;

  -- The same decision twice — a double-clicked button — is not a second stage.
  -- A different action or note on the same status IS one: that is الإجراءات
  -- التي تمت بشأنها, and Firestore's trigger recorded nothing at all for it.
  IF c.status = p_status AND c.last_action = p_action
     AND c.resolution_note = coalesce(left(p_note, 1000), c.resolution_note) THEN
    RETURN;
  END IF;

  UPDATE complaints SET
    status = p_status,
    last_action = p_action,
    -- A move with no note keeps the note the complainant has been reading.
    resolution_note = coalesce(left(p_note, 1000), c.resolution_note),
    -- Only a closure resolves anything. Stamping these on a move to `inReview`
    -- dates a live case as resolved on the page its complainant is watching;
    -- who moved it is on the stage, which is where that belongs.
    resolved_by = CASE WHEN closes THEN app_account_id() ELSE c.resolved_by END,
    resolved_at = CASE WHEN closes THEN v_now ELSE c.resolved_at END,
    -- The clock stops while we are waiting on them, and starts again when they
    -- answer or when a moderator moves the case on regardless.
    sla_paused = c.sla_paused + CASE
        WHEN c.status = 'awaitingComplainant' AND p_status <> 'awaitingComplainant'
             AND c.sla_paused_since IS NOT NULL
        THEN v_now - c.sla_paused_since ELSE interval '0' END,
    sla_paused_since = CASE WHEN p_status = 'awaitingComplainant' AND NOT closes
                            THEN coalesce(c.sla_paused_since, v_now) END,
    closed_at = CASE WHEN closes THEN v_now ELSE c.closed_at END
  WHERE id = c.id
  RETURNING * INTO c;

  IF closes THEN
    clock := complaint_processing(c, v_now);
    UPDATE complaints SET
      processing_minutes = round(extract(epoch FROM clock.elapsed) / 60)::int,
      processing_label = clock.label,
      -- Measured on the same clock as the label beside it. Raw wall time
      -- against `due_at` would print «يومان» and `met_sla = false` on one row,
      -- because the eleven days the case spent waiting on the complainant are
      -- subtracted from one and not the other.
      met_sla = clock.elapsed <= (c.due_at - c.registered_at)
    WHERE id = c.id;
  END IF;

  PERFORM complaint_stage(c.id, p_status, p_action, 'platform', p_note, app_account_id());

  -- A DEADLOCK DECISION SAYS SO, ON THE RECORD AND TO THE OWNER. Reaching here
  -- while related means no other live moderator could have decided, so the
  -- conflict is documented as the reason rather than discovered later.
  --
  -- The emit is HERE and not at the refusal, and that is forced rather than
  -- chosen: a refusal RAISEs, which rolls the transaction back and takes the
  -- outbox row with it — the same reason the moderation record cannot hold a
  -- refusal. So an untouched undecidable case is surfaced by
  -- `complaints_no_decider` on the clock's own schedule, and this event covers
  -- only the decisions that actually happened.
  IF conflicted THEN
    PERFORM complaint_stage(c.id, p_status, 'none', 'platform',
      'بُت في الشكوى مع وجود صلة، لعدم وجود وسيط آخر مؤهل.', app_account_id());
    PERFORM outbox_emit('complaint.decided_in_conflict', 'complaint', c.id::text,
      'conflict:' || c.id::text || ':'
        || (SELECT max(ordinal) FROM complaint_timeline WHERE complaint_id = c.id)::text,
      jsonb_build_object('case', c.case_number, 'by', app_account_id(),
                         'status', p_status));
  END IF;
END $$;
-- Decision W's machinery for this register — `complaint_conflict`,
-- `complaint_undecidable` and `complaints_no_decider()` — lives in 0165, beside
-- `accounts_related`, which it needs. It cannot live here: those are
-- `LANGUAGE sql` and a sql body is name-resolved when the function is CREATED,
-- so at 0130 the create fails outright. `complaint_decide` below calls forward
-- into 0165 and that is fine, because a plpgsql body resolves its names when it
-- RUNS. 0165's own header carries the full note on that asymmetry — including
-- the warning that the plpgsql call working is a bad guide to whether the sql
-- one will, which is how this landed here first.

-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION complaint_decide(text, complaint_status, complaint_action, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complaint_decide(text, complaint_status, complaint_action, text) TO mokawlon_app;

-- The complainant answering a request for clarification. Banks the pause, and
-- "only if the clock was actually paused".
CREATE FUNCTION complaint_respond(p_case text, p_phone text, p_message text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_message, ''))) < 2 THEN
    RAISE EXCEPTION 'invalid_message' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'case_closed' USING ERRCODE = '23514';
  END IF;

  IF c.status = 'awaitingComplainant' THEN
    UPDATE complaints SET
      status = 'inReview',
      sla_paused = c.sla_paused + CASE WHEN c.sla_paused_since IS NOT NULL
                                       THEN v_now - c.sla_paused_since
                                       ELSE interval '0' END,
      sla_paused_since = NULL
    WHERE id = c.id;
  END IF;

  PERFORM complaint_stage(c.id,
    CASE WHEN c.status = 'awaitingComplainant' THEN 'inReview' ELSE c.status END,
    'none', 'complainant', left(btrim(p_message), 1500));
  RETURN true;
END $$;

-- A تظلم, "on the **original case number**, not as a new complaint that mentions
-- the old one. One grievance, one number, one history."
CREATE FUNCTION complaint_appeal(p_case text, p_phone text, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 10 THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  -- Closed, not withdrawn — "a complainant who withdrew has nothing to appeal
  -- against, and may simply file afresh" — and inside the published window.
  IF (SELECT is_open FROM complaint_statuses WHERE status = c.status)
     OR c.status = 'withdrawn' OR c.closed_at IS NULL
     OR v_now - c.closed_at > complaint_appeal_window() THEN
    RAISE EXCEPTION 'appeal_closed' USING ERRCODE = '23514';
  END IF;

  UPDATE complaints SET
    status = 'appealed',
    -- "A fresh clock: an appeal is new work, and inheriting the original due
    -- date would mark it late the instant it was filed."
    due_at = add_business_days(v_now, complaint_sla_days()),
    closed_at = NULL, met_sla = NULL, last_action = 'none',
    appeal_count = c.appeal_count + 1
  WHERE id = c.id;

  -- The prefix is 22 characters; the reason is cut to fit under it rather than
  -- being cut off by it.
  PERFORM complaint_stage(c.id, 'appealed', 'none', 'complainant',
                          'تظلم من نتيجة الشكوى: ' || left(btrim(p_reason), 1478));
  RETURN true;
END $$;

-- "Someone who settled the matter privately should not have to leave a
-- grievance standing against a named person, and deleting the row is not an
-- option in a register."
CREATE FUNCTION complaint_withdraw(p_case text, p_phone text, p_reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'case_closed' USING ERRCODE = '23514';
  END IF;

  c.closed_at := v_now;
  clock := complaint_processing(c, v_now);
  UPDATE complaints SET
    status = 'withdrawn', closed_at = v_now, sla_paused_since = NULL,
    processing_minutes = round(extract(epoch FROM clock.elapsed) / 60)::int,
    processing_label = clock.label,
    -- "Not a service-level outcome either way: the case did not close on our
    -- judgement, so scoring it for or against us would be noise in the only
    -- number the register reports about itself."
    met_sla = NULL
  WHERE id = c.id;

  PERFORM complaint_stage(c.id, 'withdrawn', 'none', 'complainant',
                          coalesce(nullif(btrim(coalesce(p_reason, '')), ''),
                                   'سحب مقدم الشكوى شكواه.'));
  RETURN true;
END $$;

-- The key is **chosen here**, not accepted from the caller. `attachComplaintEvidence`
-- built the path from the case number it had just authenticated, so a file
-- could not be written under somebody else's case; a caller-supplied string
-- would hand that back. The stored name is ours too: "a filename from an
-- untrusted client is a path-traversal question nobody needs to answer."
--
-- Returns the key the caller must upload the bytes to, or NULL when the pair
-- did not open a case.
CREATE FUNCTION complaint_attach(p_case text, p_phone text,
                                 p_name text, p_content_type text, p_bytes bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; n smallint; ext text; key text;
BEGIN
  SELECT * INTO c FROM complaints WHERE id = complaint_open(p_case, p_phone) FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- ONLY WHILE THE CASE CAN STILL BE ANSWERED OR APPEALED. It asked neither, so
  -- a withdrawn, resolved or rejected case — the record REGA reads — kept
  -- taking evidence and a complainant line in its timeline after it closed,
  -- while `complaint_respond` refused with `case_closed` and `complaint_appeal`
  -- with `appeal_closed` (`mokawlon-2f`, `mokawlon-e6`). Production does the
  -- same, so this is a decision rather than a regression, and it is the one the
  -- public view already publishes: `can_respond` while the case is open, and
  -- `can_appeal` — closed, not withdrawn, inside the window — because evidence
  -- for an appeal is legitimate.
  IF NOT (SELECT s.is_open FROM complaint_statuses s WHERE s.status = c.status)
     AND (c.status = 'withdrawn' OR c.closed_at IS NULL
          OR now() - c.closed_at > complaint_appeal_window()) THEN
    RAISE EXCEPTION 'case_closed' USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(max(ordinal), 0) INTO n FROM complaint_evidence WHERE complaint_id = c.id;
  IF n >= 5 THEN
    RAISE EXCEPTION 'too_many_files' USING ERRCODE = '23514';
  END IF;
  ext := CASE p_content_type WHEN 'application/pdf' THEN 'pdf'
                             WHEN 'image/png'  THEN 'png'
                             WHEN 'image/webp' THEN 'webp'
                             WHEN 'image/jpeg' THEN 'jpg' END;
  IF ext IS NULL THEN
    RAISE EXCEPTION 'unsupported_type' USING ERRCODE = '23514';
  END IF;
  key := 'evidence/' || c.case_number || '/' || (n + 1) || '.' || ext;
  INSERT INTO complaint_evidence (complaint_id, ordinal, object_path, name, content_type, bytes)
  VALUES (c.id, n + 1, key,
          coalesce(nullif(left(btrim(coalesce(p_name, '')), 120), ''), 'مرفق ' || (n + 1)),
          p_content_type, p_bytes);
  PERFORM complaint_stage(c.id, c.status, 'none', 'complainant',
                          'أرفق مقدم الشكوى مستنداً.');
  RETURN key;
END $$;

-- ---------------------------------------------------------------------------
-- What each reader may see
-- ---------------------------------------------------------------------------
-- `publicView`: the decision and its date, never the moderator who took it,
-- never the intake address, never another complainant's existence. The live
-- clock is computed here because for an open case a stored one is wrong the
-- moment it is written.
CREATE VIEW complaints_public WITH (security_invoker = true) AS
  SELECT c.case_number, c.registered_at, c.due_at, c.closed_at,
         c.status, s.label_ar AS status_label,
         c.category, k.label_ar AS category_label,
         c.subject, c.details, c.reference,
         c.last_action, a.label_ar AS action_label,
         c.resolution_note, c.resolved_at, c.appeal_count,
         -- ONE LATERAL, NOT FOUR CALLS. The clock was invoked once per output
         -- column; naming it in the FROM computes it once, and keeps the SELECT
         -- list readable now that its arguments are five columns rather than a
         -- bare alias.
         CASE WHEN c.closed_at IS NOT NULL AND c.processing_label <> ''
              THEN c.processing_label ELSE clk.label END AS processing_label,
         CASE WHEN c.closed_at IS NOT NULL THEN c.processing_minutes
              ELSE round(extract(epoch FROM clk.elapsed) / 60)::int
         END AS processing_minutes,
         clk.overdue AS overdue,
         clk.paused  AS paused,
         c.met_sla,
         s.is_open AS can_respond,
         s.is_open AS can_withdraw,
         (NOT s.is_open AND c.status <> 'withdrawn' AND c.closed_at IS NOT NULL
          AND now() - c.closed_at <= complaint_appeal_window()) AS can_appeal,
         c.id
    FROM complaints c
    JOIN complaint_statuses  s ON s.status = c.status
    JOIN complaint_categories k ON k.category = c.category
    JOIN complaint_actions    a ON a.action = c.last_action
    CROSS JOIN LATERAL complaint_processing(c.closed_at, c.sla_paused_since,
                                            c.sla_paused, c.registered_at, c.due_at) clk;

-- الإجراءات التي تمت بشأنها as the complainant is shown them: the decision, its
-- date and the note, never the moderator who signed it. publicView dropped `by`
-- on every stage and the guarantee lived in that one function; here it is a
-- view, so it cannot be lost by an API route writing `SELECT *`.
CREATE VIEW complaint_timeline_public WITH (security_invoker = true) AS
  SELECT t.complaint_id, t.ordinal, t.status, s.label_ar AS status_label,
         t.action, a.label_ar AS action_label, t.actor, t.note, t.at
    FROM complaint_timeline t
    JOIN complaint_statuses s ON s.status = t.status
    JOIN complaint_actions  a ON a.action = t.action;

-- And the evidence as `publicView` returned it: `{name, at}`. The key is the
-- server's business — it is how the file is fetched, not what the complainant
-- needs to see they attached it.
CREATE VIEW complaint_evidence_public WITH (security_invoker = true) AS
  SELECT e.complaint_id, e.ordinal, e.name, e.content_type, e.bytes, e.at
    FROM complaint_evidence e;

CREATE FUNCTION complaint_track(p_case text, p_phone text)
RETURNS SETOF complaints_public
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.* FROM complaints_public p
   WHERE p.id = complaint_open(p_case, p_phone)
$$;

-- THE COMPLAINANT'S DOORS, NAMED. `complaint_register` was granted and these
-- five were not, so on the new backend a complaint could be filed and then
-- never tracked, answered, appealed, withdrawn or given evidence — the register
-- REGA reviews, dark to the one person it exists for, at cutover
-- (`mokawlon-e6`). They take no account because a complainant has none: the
-- credential is the case number with the phone it was filed under, asked
-- inside each through `complaint_open`, which answers the same NULL for a case
-- that does not exist and a phone that does not match. The per-address
-- ceilings are the API's, as they are for filing.
REVOKE ALL ON FUNCTION complaint_track(text, text), complaint_respond(text, text, text),
                       complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
                       complaint_attach(text, text, text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION complaint_track(text, text), complaint_respond(text, text, text),
                          complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
                          complaint_attach(text, text, text, text, bigint) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- The doors that are not doors
-- ---------------------------------------------------------------------------
-- `FROM PUBLIC`, not from one role: a new function is granted EXECUTE to PUBLIC
-- by default, so revoking it from `mokawlon_app` leaves it open to the worker
-- and to analytics — which is a read-only role writing to an audit trail.
REVOKE ALL ON FUNCTION complaint_stage(uuid, complaint_status, complaint_action,
                                       complaint_actor, text, uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- The moderator's queue, with the live clock and the things a complainant is
-- not shown.
CREATE VIEW complaint_queue WITH (security_invoker = true) AS
  SELECT c.*, s.label_ar AS status_label, s.is_open,
         k.label_ar AS category_label, a.label_ar AS action_label,
         clk.label   AS elapsed_label,
         clk.overdue AS overdue,
         clk.paused  AS paused,
         (SELECT count(*) FROM complaint_evidence e WHERE e.complaint_id = c.id) AS evidence_count,
         (SELECT count(*) FROM complaint_timeline t WHERE t.complaint_id = c.id) AS stage_count
         -- KNOWN, AND NOT CLOSED BY THE LATERAL BELOW: this view is `SELECT c.*`,
         -- expanded at CREATE VIEW to every column of `complaints`. So it needs
         -- SELECT on all of them and is a SECOND, independent blocker on any
         -- column decision for this table — taking the whole-row reference out of
         -- the clock was necessary and is not sufficient. Left as a wildcard on
         -- purpose: naming the columns IS the decision about what a moderator
         -- queue should carry, and that one is the owner's.
    FROM complaints c
    JOIN complaint_statuses  s ON s.status = c.status
    JOIN complaint_categories k ON k.category = c.category
    JOIN complaint_actions    a ON a.action = c.last_action
    CROSS JOIN LATERAL complaint_processing(c.closed_at, c.sla_paused_since,
                                            c.sla_paused, c.registered_at, c.due_at) clk;

-- ---------------------------------------------------------------------------
-- Where every field of a `complaints` document lands
-- ---------------------------------------------------------------------------
--   caseNumber        -> case_number [derived] from reg_year + reg_seq + case_token
--   createdAt         -> registered_at        dueAt      -> due_at
--   complainantName   -> complainant_name     ...Phone   -> complainant_phone
--   complainantEmail  -> complainant_email    ...NationalId -> ..._national_id_enc
--   againstPhone      -> against_phone + against_id when it is an account here
--   category subject details reference source status -> the columns of the same name
--   timeline[]        -> complaint_timeline, one row per stage
--   evidence[]        -> complaint_evidence, one row per file
--   slaPausedMs       -> sla_paused (an interval)   slaPausedSince -> sla_paused_since
--   closedAt processingMinutes processingLabel metSla appealCount lastAction
--                     -> the columns of the same name
--   resolutionNote resolvedBy resolvedAt ip -> resolution_note, resolved_by,
--                                              resolved_at, intake_ip
--
-- Nothing is dropped, and one thing is added: `source_digest`, so the row can be
-- checked against the complaint that was filed.
