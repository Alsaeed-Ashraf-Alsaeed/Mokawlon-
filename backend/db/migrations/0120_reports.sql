-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- البلاغات — one user's report of another user's content.
--
-- `content_report_model.dart:5` on why it exists: "App Store Review Guideline
-- 1.2, which requires a marketplace carrying user-generated content to give
-- users a way to flag objectionable material." Ten kinds, because the guideline
-- "asks for a mechanism to report objectionable content — every kind of it, not
-- most kinds", and each of the last four was added the day a surface appeared
-- that nothing could be reported on.
--
-- Two rules carry the whole design and both become grants here:
--
--   allow delete: if false   — "a report that can vanish is a moderation log
--                              that cannot be audited"
--   the update hasOnly       — "never rewrites what the reporter said"
--
-- so `mokawlon_app` may INSERT into this table and nothing else. The one thing
-- that closes a report is `report_resolve()`, which is the moderator check, the
-- timestamp and the takedown in one statement.
--
-- ## The labels had already drifted
--
-- The Arabic for each reason and kind lives in three places today: the Dart
-- (`content_report_model.dart`), the website (`report.ts`), and `REASON_LABELS`
-- / `KIND_LABELS` in `backend/functions/index.js:403`. The first two agree. The third
-- does not — «محاولة احتيال» against «محاولة نصب أو احتيال», «ملف شخصي» against
-- «حساب», and no entry at all for `review`, so a report of a review pushes the
-- word `review` to a moderator's lock screen. Two tables below, seeded from the
-- copy users actually read.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- The report sheet, in its order. `REPORT_REASONS` in `report.ts` is a list
-- rather than a map for the same reason this table has an ordinal: the order is
-- part of the design — «سبب آخر» is last so it is not the easy answer.
CREATE TABLE report_reasons (
  reason   report_reason PRIMARY KEY,
  ordinal  smallint NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  label_ar text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 60)
);
INSERT INTO report_reasons (reason, ordinal, label_ar) VALUES
  ('spam',            1, 'محتوى مكرر أو إعلان مزعج'),
  ('offensive',       2, 'محتوى مسيء أو غير لائق'),
  ('scam',            3, 'محاولة نصب أو احتيال'),
  ('prohibitedGoods', 4, 'سلعة أو خدمة ممنوعة'),
  ('impersonation',   5, 'انتحال شخصية أو حساب مزيف'),
  ('other',           6, 'سبب آخر');

-- What each kind of report is *about*, and what taking it down means.
--
-- `deleteReview` was "the one moderator delete no rule could express" and it
-- was written for exactly one kind. Every other kind's takedown lived in a
-- moderator's head: find the content, open the console, remove it. This is that
-- knowledge as data — the same move `stage_transitions` and `registry_decisions`
-- make — so `report_resolve()` has one branch instead of ten.
--
-- A NULL `hide_at_column` and `hide_flag_column` mean there is no automatic
-- takedown for this kind and the moderator acts on the account instead. It is
-- refused loudly rather than silently ignored.
CREATE TABLE report_targets (
  kind             report_kind PRIMARY KEY,
  ordinal          smallint NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  label_ar         text NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 40),
  target_table     text CHECK (target_table     ~ '^[a-z][a-z_]{2,40}$'),
  -- Which column of `target_table` names the person the content belongs to.
  -- `content_id` and `reported_id` are both supplied by the reporter, and until
  -- a takedown existed a mismatch was inert — the moderator opened the console
  -- and saw whose content it was. `report_resolve` turns it into one parameter,
  -- so the schema has to relate them.
  owner_column     text CHECK (owner_column     ~ '^[a-z][a-z_]{1,40}$'),
  hide_at_column   text CHECK (hide_at_column   ~ '^[a-z][a-z_]{2,40}$'),
  hide_flag_column text CHECK (hide_flag_column ~ '^[a-z][a-z_]{1,40}$'),
  actor_column     text CHECK (actor_column     ~ '^[a-z][a-z_]{2,40}$'),
  CHECK (num_nonnulls(hide_at_column, hide_flag_column) <= 1),
  CHECK (target_table IS NOT NULL
         OR num_nonnulls(hide_at_column, hide_flag_column, actor_column) = 0),
  CHECK (actor_column IS NULL OR num_nonnulls(hide_at_column, hide_flag_column) = 1)
);

-- A legacy comment is free text one person wrote about another and it had no
-- route out of the app at all. Added here rather than in `0030` because this is
-- the migration that gives it a reason to exist.
ALTER TABLE contractor_comments_legacy ADD COLUMN deleted_at timestamptz;

INSERT INTO report_targets (kind, ordinal, label_ar, target_table, owner_column,
                            hide_at_column, hide_flag_column, actor_column) VALUES
  -- "an account is suspended, which is its own tool" — a profile report must
  -- not hand one button the power to delete a person.
  ('profile',      1, 'حساب',        'accounts', 'id',                   NULL,         NULL,        NULL),
  ('good',         2, 'سلعة',        'listings', 'owner_id',                   'deleted_at', NULL,        NULL),
  ('askedService', 3, 'طلب خدمة',    'requests', 'customer_id',                   'deleted_at', NULL,        NULL),
  -- Filled in by `0140_messaging`, which is where the table arrives.
  ('chatMessage',  4, 'محادثة',       NULL, NULL,                        NULL,         NULL,        NULL),
  ('comment',      5, 'تعليق',       'contractor_comments_legacy', NULL, 'deleted_at', NULL,        NULL),
  -- A quote is one half of a negotiation the other party is relying on; a
  -- moderator withdraws the contractor, not the paperwork.
  ('offer',        6, 'عرض سعر',     'applications', 'contractor_id',               NULL,         NULL,        NULL),
  ('ideaPhoto',    7, 'صورة عمل',    'contractor_portfolio', 'account_id',       NULL,         'is_hidden', NULL),
  -- The one takedown that already had a function. Stamping `deleted_at` fires
  -- `reviews_aggregate`, so the contractor's rating moves in the same statement
  -- — which is the part a console delete used to miss.
  ('review',       8, 'تقييم',       'reviews', 'rater_id',                    'deleted_at', NULL,        'deleted_by'),
  ('sponsoredAd',  9, 'إعلان ممول',  'sponsored_ads', 'publisher_id',              'deleted_at', NULL,        NULL),
  ('property',    10, 'إعلان عقاري', 'properties', 'owner_id',                 'deleted_at', NULL,        NULL);

-- ---------------------------------------------------------------------------
-- reports  (`reports/{reportId}`)
-- ---------------------------------------------------------------------------
CREATE TABLE reports (
  id             uuid PRIMARY KEY DEFAULT uuidv7(),

  -- [doc] reporterPhone. NULL is a guest: "guests can browse, so they can
  -- report". The rules could not express that — they had to require a session,
  -- because a phone in a field is not a caller — so this is the first place the
  -- model's own sentence is actually true.
  reporter_id    uuid REFERENCES accounts ON DELETE SET NULL,
  -- [doc] reportedPhone. "This is what BlockedUsers blocks on."
  --
  -- SET NULL, not CASCADE. A report is a moderation log, and cascading it meant
  -- that deleting the account a history of reports names took the history with
  -- it — including reports other people filed and reports a moderator had
  -- already actioned. `reporter_id` and `resolved_by` were already SET NULL, so
  -- CASCADE here erased the record in exactly the one direction that has an
  -- incentive behind it. The insert trigger is what requires it to be present
  -- when the report is filed; nothing requires it to stay.
  reported_id    uuid REFERENCES accounts ON DELETE SET NULL,

  kind           report_kind   NOT NULL REFERENCES report_targets,
  reason         report_reason NOT NULL REFERENCES report_reasons,

  -- [doc] details, 500 — free text the reporter typed, may be empty.
  details        text NOT NULL DEFAULT '' CHECK (length(details) <= 500),
  -- [doc] contentId, 200. A uuid once the content is a row here; the string the
  -- client sent is kept beside it, because a legacy date key or a Firestore id
  -- is still what a moderator will be shown in an old notification.
  content_id     uuid,
  content_key    text CHECK (content_key IS NULL OR length(content_key) <= 200),
  -- [doc] contentSummary, 1000. "Kept because the author can delete the content
  -- the moment it is reported, which would otherwise leave the moderator with
  -- nothing to judge."
  content_summary text NOT NULL DEFAULT '' CHECK (length(content_summary) <= 1000),

  -- [doc] createdAt
  filed_at       timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),

  -- [doc] status / resolvedBy / resolvedAt / resolutionNote
  status         report_status NOT NULL DEFAULT 'pending',
  resolved_by    uuid REFERENCES accounts ON DELETE SET NULL,
  resolved_at    timestamptz,
  resolution_note text NOT NULL DEFAULT '' CHECK (length(resolution_note) <= 300),
  -- [new] Whether closing it actually removed something, and when. The console
  -- left no trace of that at all, so «تمت المعالجة» and «حُذف المحتوى» were the
  -- same row. The timestamp is what makes the undo safe: a restore puts back
  -- only the hiding this report did, so an owner who deleted their own content
  -- afterwards does not have it republished under them.
  took_down      boolean NOT NULL DEFAULT false,
  took_down_at   timestamptz,

  CHECK (reporter_id IS NULL OR reporter_id <> reported_id),
  CHECK (status = 'pending' OR resolved_at IS NOT NULL),
  CHECK (resolved_by IS NULL OR resolved_at IS NOT NULL),
  -- `took_down` is a historical fact and is never cleared, so a reopened report
  -- keeps it while losing its resolution — which the first version of this
  -- CHECK made impossible for precisely the reports worth reopening.
  CHECK (NOT took_down OR resolved_at IS NOT NULL OR status = 'pending'),
  CHECK (took_down = (took_down_at IS NOT NULL))
);

-- "Ordered in the query ... past 100 pending reports, which ones a moderator
-- could see had nothing to do with when they arrived."
CREATE INDEX reports_queue    ON reports (filed_at DESC, id) WHERE status = 'pending';
-- The two questions a moderator actually asks: how many about this person, and
-- how many about this thing.
CREATE INDEX reports_against  ON reports (reported_id, filed_at DESC, id);
CREATE INDEX reports_content  ON reports (kind, content_id, filed_at DESC, id)
  WHERE content_id IS NOT NULL;
CREATE INDEX reports_reporter ON reports (reporter_id, filed_at DESC, id)
  WHERE reporter_id IS NOT NULL;
CREATE INDEX reports_resolver ON reports (resolved_by) WHERE resolved_by IS NOT NULL;
CREATE INDEX reports_reason   ON reports (reason, filed_at DESC, id);

-- A report is filed once and closed once. `allow delete: if false` and the
-- update `hasOnly` are the same sentence said twice; here they are one grant,
-- and `report_resolve()` is the only thing on the other side of it.
REVOKE UPDATE, DELETE, TRUNCATE ON reports FROM mokawlon_app;
-- What the reporter and the moderator wrote is about a named third party;
-- analytics gets the shape of the queue and none of the words.
SELECT app_hide_cols('reports', 'mokawlon_ro'::regrole, ARRAY[
  'details', 'content_summary', 'resolution_note', 'content_key']);

CREATE FUNCTION trg_reports_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.reported_id IS NULL THEN
    RAISE EXCEPTION 'a report names the party it is about' USING ERRCODE = '23502';
  END IF;
  IF NEW.status <> 'pending' OR NEW.resolved_by IS NOT NULL
     OR NEW.resolved_at IS NOT NULL OR NEW.resolution_note <> ''
     OR NEW.took_down THEN
    RAISE EXCEPTION 'a report is filed, not closed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER reports_insert BEFORE INSERT ON reports
  FOR EACH ROW EXECUTE FUNCTION trg_reports_insert();

-- ---------------------------------------------------------------------------
-- Closing one
-- ---------------------------------------------------------------------------
-- Reopening is allowed — the rules allow `pending` back — because a moderator
-- who dismissed something in error has to be able to say so.
--
-- The takedown reads its target out of `report_targets` and stamps it. Only the
-- tables named there can be touched, only in the column named there, and only
-- by primary key: `format(%I)` quotes the identifier, and the identifier came
-- from a row this migration wrote.
CREATE FUNCTION report_resolve(p_report uuid, p_status report_status,
                               p_note text DEFAULT NULL,
                               p_takedown boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE; hidden int := 0; owner uuid;
        v_now timestamptz := now();
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such report' USING ERRCODE = '23503';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- BOTH parties. Barring only on the reported side leaves protect-my-side open:
  -- a moderator tied to the REPORTER who upholds the report has favoured their
  -- own counterparty, which is the same fault mirrored. Either id may be NULL —
  -- both are ON DELETE SET NULL — and relatedness to nobody is false, so a
  -- departed party cannot bar.
  IF accounts_related(app_account_id(), r.reported_id)
     OR accounts_related(app_account_id(), r.reporter_id) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  IF p_takedown THEN
    SELECT * INTO t FROM report_targets WHERE kind = r.kind;
    IF num_nonnulls(t.hide_at_column, t.hide_flag_column) = 0 THEN
      RAISE EXCEPTION 'a % report has no automatic takedown; act on the account',
        r.kind USING ERRCODE = '23514';
    END IF;
    IF r.content_id IS NULL THEN
      RAISE EXCEPTION 'this report does not name a row to take down'
        USING ERRCODE = '23514';
    END IF;
    -- The reporter chose both the party and the row. They have to be the same
    -- person, or a takedown is a way to remove anybody's content by naming its
    -- owner in one field and their rival's row in the other.
    IF t.owner_column IS NOT NULL THEN
      EXECUTE format('SELECT %I FROM %I WHERE id = $1', t.owner_column, t.target_table)
        INTO owner USING r.content_id;
      IF owner IS DISTINCT FROM r.reported_id THEN
        RAISE EXCEPTION 'that content does not belong to the reported party'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    EXECUTE format('UPDATE %I SET %I = %s%s WHERE id = $2 AND %I IS %s',
                   t.target_table,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN quote_literal(v_now) ELSE 'true' END,
                   CASE WHEN t.actor_column IS NOT NULL
                        THEN format(', %I = $1', t.actor_column) ELSE '' END,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'FALSE' END)
      USING app_account_id(), r.content_id;
    GET DIAGNOSTICS hidden = ROW_COUNT;
  END IF;

  UPDATE reports
     SET status = p_status,
         resolution_note = coalesce(left(p_note, 300), ''),
         resolved_by = CASE WHEN p_status = 'pending' THEN NULL ELSE app_account_id() END,
         resolved_at = CASE WHEN p_status = 'pending' THEN NULL ELSE now() END,
         took_down = took_down OR hidden > 0,
         took_down_at = CASE WHEN hidden > 0 THEN v_now ELSE took_down_at END
   WHERE id = p_report;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION report_resolve(uuid, report_status, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION report_resolve(uuid, report_status, text, boolean) TO mokawlon_app;

-- Undoing one. A takedown is one moderator's judgement made in a second, and
-- until now the only state a wrongly-hidden photo could reach was hidden with no
-- report standing against it. `took_down` is not cleared — it happened — and the
-- restoration is its own recorded act.
CREATE FUNCTION report_restore(p_report uuid, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND OR NOT r.took_down OR r.content_id IS NULL THEN
    RAISE EXCEPTION 'this report took nothing down' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO t FROM report_targets WHERE kind = r.kind;
  -- Only the hiding this report did. A timestamp that is no longer the one the
  -- takedown wrote means somebody else — very likely the owner — has acted
  -- since, and undoing that is not this function's business.
  EXECUTE format('UPDATE %I SET %I = %s WHERE id = $1 AND %I IS NOT DISTINCT FROM %s',
                 t.target_table,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'false' END,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL
                      THEN quote_literal(r.took_down_at) || '::timestamptz' ELSE 'true' END)
    USING r.content_id;
  UPDATE reports
     SET status = 'dismissed',
         resolution_note = coalesce(left(p_note, 300), 'أعيد المحتوى بعد المراجعة'),
         resolved_by = app_account_id(), resolved_at = now()
   WHERE id = p_report;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;

-- How many open reports name this account, and this row. The number a triage
-- screen leads with, and the one Firestore could only get by reading the queue.
CREATE FUNCTION reports_open_against(p_account uuid) RETURNS int
LANGUAGE sql STABLE AS $$
  SELECT count(*)::int FROM reports
   WHERE reported_id = p_account AND status = 'pending'
$$;

CREATE VIEW report_queue WITH (security_invoker = true) AS
  SELECT r.*,
         rt.label_ar   AS kind_label,
         rr.label_ar   AS reason_label,
         rt.target_table,
         a.phone       AS reported_phone,
         a.name        AS reported_name,
         w.phone       AS reporter_phone,
         (SELECT count(*) FROM reports o
           WHERE o.reported_id = r.reported_id AND o.status = 'pending') AS open_against_reported
    FROM reports r
    JOIN report_targets rt ON rt.kind = r.kind
    JOIN report_reasons rr ON rr.reason = r.reason
    LEFT JOIN accounts a ON a.id = r.reported_id
    LEFT JOIN accounts w ON w.id = r.reporter_id;

-- ---------------------------------------------------------------------------
-- Where every field of a `reports` document lands
-- ---------------------------------------------------------------------------
--   reporterPhone   -> reporter_id (NULL for a guest)
--   reportedPhone   -> reported_id
--   kind / reason   -> kind / reason, each a foreign key into its vocabulary
--   details         -> details
--   contentId       -> content_id (the row) + content_key (what was sent)
--   contentSummary  -> content_summary
--   createdAt       -> filed_at + legacy_date_text
--   status          -> status
--   resolvedBy      -> resolved_by
--   resolvedAt      -> resolved_at
--   resolutionNote  -> resolution_note
--
-- Nothing is dropped. The one thing added is `took_down`: whether closing the
-- report removed anything, which the console never recorded.

-- A closed vocabulary is data the schema depends on, not data the application
-- owns — and this one is worse than most: `report_targets` names the table and
-- the column a takedown writes to, so an UPDATE here is a takedown pointed
-- anywhere. It was writable, and the write-surface declaration in `0180` is
-- what found that.
REVOKE INSERT, UPDATE, DELETE ON report_targets, report_reasons FROM mokawlon_app;

-- `report_targets` drives `format(%I)`, so a typo in it is a takedown that fails
-- in a moderator's hands rather than here. Checked once, at migration time, the
-- same argument as the audit's unindexed-foreign-key test.
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(t.kind || '.' || c.col, ', ') INTO bad
    FROM report_targets t,
         LATERAL (VALUES ('owner_column', t.owner_column),
                         ('hide_at_column', t.hide_at_column),
                         ('hide_flag_column', t.hide_flag_column),
                         ('actor_column', t.actor_column)) AS c(which, col)
   WHERE c.col IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                      WHERE a.attrelid = t.target_table::regclass
                        AND a.attname = c.col AND a.attnum > 0 AND NOT a.attisdropped);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'report_targets names columns that do not exist: %', bad;
  END IF;
END $$;
