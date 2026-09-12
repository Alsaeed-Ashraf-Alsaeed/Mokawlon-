-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The inbox, the outbox, the devices, and the view counter.
--
-- ## Why there is an outbox at all
--
-- Thirteen Firestore triggers fan work out today, and every one of them has the
-- same two problems: it runs *after* the transaction that caused it, so a push
-- can be sent for a write that rolled back; and Eventarc can redeliver, so it
-- can be sent twice. `onNotificationCreated` and `onVerificationRequestCreated`
-- both carry hand-written defences against the second — deterministic document
-- ids and `create()` instead of `set()` — and the comments say what the first
-- one cost: "an Eventarc redelivery of the create event arrives with no
-- `before`, so the guard above cannot catch it, and this whole handler re-runs
-- — a second Vision call, a second Wathq lookup, and (before this) a second
-- inbox row and push."
--
-- A row inserted in the same transaction as the thing it is about has neither
-- problem. It exists only if the work committed, and `dedupe_key` makes a
-- redelivery a no-op by construction rather than by remembering to write an id
-- a particular way.
--
-- ## Why the view counter moves off the advertisement
--
-- `views` was a column on `requests`, `properties`, `listings` and
-- `sponsored_ads` — the four widest rows in the schema, each carrying a
-- `tsvector` — and a view bump is the single most frequent write the product
-- makes. Measured on this schema: 3,000 bumps against `properties` cost 1,200 ms
-- with the publish trigger attached and 860 ms without, because that trigger is
-- `BEFORE UPDATE` with no column list and serialises the whole row twice through
-- `to_jsonb` to decide whether the advert was edited.
--
-- Narrowing the trigger's column list would fix the cost and break the
-- guarantee: the diff is fail-safe on purpose, so a content column added by a
-- later migration is protected without anyone remembering to list it. The
-- counter is what should move. It lands in a two-column row with no trigger and
-- no tsvector on it, and the wide row is not touched by a view at all.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- ---------------------------------------------------------------------------
-- outbox
-- ---------------------------------------------------------------------------
CREATE TABLE outbox (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  event_type   text NOT NULL CHECK (event_type ~ '^[a-z_]+\.[a-z_]+$'),
  aggregate    text NOT NULL CHECK (length(aggregate) BETWEEN 1 AND 40),
  aggregate_id text NOT NULL CHECK (length(aggregate_id) BETWEEN 1 AND 200),
  -- What makes a redelivery a no-op. The Firestore triggers achieved this with
  -- deterministic document ids and `create()`; here it is a unique index, and
  -- the emitter cannot forget to construct it because the column is NOT NULL.
  dedupe_key   text NOT NULL UNIQUE CHECK (length(dedupe_key) BETWEEN 1 AND 200),
  payload      jsonb NOT NULL DEFAULT '{}'
                 CHECK (jsonb_typeof(payload) = 'object' AND jsonb_key_count(payload) <= 40),

  status       outbox_status NOT NULL DEFAULT 'pending',
  attempts     int NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts int NOT NULL DEFAULT 8 CHECK (max_attempts BETWEEN 1 AND 50),
  run_after    timestamptz NOT NULL DEFAULT now(),
  -- The lease. A claimed row is invisible to other workers until it expires, so
  -- a worker that dies mid-handler releases its work by doing nothing.
  locked_until timestamptz,
  last_error   text CHECK (last_error IS NULL OR length(last_error) <= 2000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  done_at      timestamptz,

  CHECK (status <> 'done' OR done_at IS NOT NULL)
);
-- The only query the worker runs, and it is a partial index over the two
-- statuses that can still become work.
CREATE INDEX outbox_due ON outbox (run_after, id)
  WHERE status IN ('pending', 'processing');
CREATE INDEX outbox_dead ON outbox (created_at DESC, id) WHERE status = 'dead';
CREATE INDEX outbox_aggregate ON outbox (aggregate, aggregate_id);

-- Nothing but the worker touches this table, and the worker touches it only
-- through the four functions below.
REVOKE INSERT, UPDATE, DELETE ON outbox FROM mokawlon_app;
REVOKE ALL ON outbox FROM mokawlon_ro;

-- Emitting. Called inside the transaction that did the work, which is the whole
-- point: no row without the work, and no work without the row.
CREATE FUNCTION outbox_emit(p_type text, p_aggregate text, p_aggregate_id text,
                            p_dedupe text, p_payload jsonb DEFAULT '{}',
                            p_run_after timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO outbox (event_type, aggregate, aggregate_id, dedupe_key, payload, run_after)
  VALUES (p_type, p_aggregate, p_aggregate_id, p_dedupe, coalesce(p_payload, '{}'), p_run_after)
  ON CONFLICT (dedupe_key) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;   -- NULL when the same event was already emitted
END $$;
REVOKE ALL ON FUNCTION outbox_emit(text, text, text, text, jsonb, timestamptz)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Claiming. `FOR UPDATE SKIP LOCKED` is what lets a second worker exist.
CREATE FUNCTION outbox_claim(p_limit int DEFAULT 10, p_lease interval DEFAULT interval '60 seconds')
RETURNS SETOF outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the queue is the worker''s' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  UPDATE outbox o
     SET status = 'processing', attempts = o.attempts + 1,
         locked_until = now() + p_lease
   WHERE o.id IN (
     SELECT q.id FROM outbox q
      WHERE q.status IN ('pending', 'processing')
        AND q.run_after <= now()
        AND (q.locked_until IS NULL OR q.locked_until <= now())
      ORDER BY q.run_after, q.id
      LIMIT app_batch(p_limit, 100)
      FOR UPDATE SKIP LOCKED)
  RETURNING o.*;
END $$;

CREATE FUNCTION outbox_ack(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the queue is the worker''s' USING ERRCODE = '42501';
  END IF;
  UPDATE outbox SET status = 'done', done_at = now(), locked_until = NULL WHERE id = p_id;
END $$;

-- Failing. Backoff is `30s × 2^attempts` capped at an hour, and a row that has
-- spent its attempts becomes `dead` rather than retrying forever — which is
-- what makes "dead rows > 0" an alert somebody can act on.
CREATE FUNCTION outbox_fail(p_id uuid, p_error text) RETURNS outbox_status
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE row_ outbox%ROWTYPE; next_status outbox_status;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the queue is the worker''s' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO row_ FROM outbox WHERE id = p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  next_status := CASE WHEN row_.attempts >= row_.max_attempts THEN 'dead' ELSE 'pending' END;
  UPDATE outbox
     SET status = next_status,
         last_error = left(coalesce(p_error, ''), 2000),
         locked_until = NULL,
         run_after = now() + least(interval '1 hour',
                                   interval '30 seconds' * power(2, row_.attempts)),
         done_at = CASE WHEN next_status = 'dead' THEN now() ELSE NULL END
   WHERE id = p_id;
  RETURN next_status;
END $$;

-- The worker sleeps on `LISTEN outbox` rather than polling, and this is what
-- wakes it. `pg_notify` inside a transaction is delivered on commit and not
-- before, so it cannot wake a worker for a row that never existed.
CREATE FUNCTION trg_outbox_wake() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('outbox', NEW.id::text);
  RETURN NULL;
END $$;
CREATE TRIGGER outbox_wake AFTER INSERT ON outbox
  FOR EACH ROW EXECUTE FUNCTION trg_outbox_wake();

-- ---------------------------------------------------------------------------
-- notifications  (`users/{phone}/notifications/{id}`)
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,

  -- [doc] type / title / body / read / createdAt
  type       notification_type NOT NULL,
  title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body       text NOT NULL DEFAULT '' CHECK (length(body) <= 500),
  read       boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- "A Timestamp, never an ISO string. The inbox is `orderBy('createdAt',
  -- descending: true)`, and Firestore orders across types before it orders
  -- within one — strings sort *after* timestamps, so a string here does not
  -- land at 'now', it lands above every real notification this user will ever
  -- receive, permanently." A timestamptz column cannot hold a string at all.
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),

  -- [doc] targetType / targetId — the deep link. `targetId` was a composite
  -- string for the two subcollection targets (`{ownerPhone}/{date}`), which is
  -- what `NotificationTargetPath` exists to unpack; the uuid is here and the
  -- string is kept for the notifications the ETL carries over.
  target_type notification_target,
  target_id   uuid,
  legacy_target text CHECK (legacy_target IS NULL OR length(legacy_target) <= 200),

  -- [doc] actorPhone — who caused it, and what the per-actor ceiling meters.
  actor_id   uuid REFERENCES accounts ON DELETE SET NULL,
  -- [doc] bySystem — "a key `firestore.rules` refuses to every client". The
  -- project fan-out reaches 25 inboxes under one customer's number "and is the
  -- product doing its job"; everything else is metered.
  by_system  boolean NOT NULL DEFAULT false,

  CHECK (actor_id IS NULL OR actor_id <> account_id),
  CHECK ((target_type IS NULL) = (target_id IS NULL AND legacy_target IS NULL))
);
-- The inbox: newest first, twenty at a time.
CREATE INDEX notifications_inbox  ON notifications (account_id, id DESC);
-- The badge: "a capped query — `where('read', == false).limit(20)` — costs at
-- most 20 reads on attach and then only the deltas".
CREATE INDEX notifications_unread ON notifications (account_id, id DESC) WHERE NOT read;
CREATE INDEX notifications_actor  ON notifications (actor_id) WHERE actor_id IS NOT NULL;

-- An inbox row is written by whatever caused it, never by a client: every
-- client-side notification writer in both front ends is deleted by this
-- migration's design, not merely discouraged.
REVOKE INSERT, UPDATE, DELETE ON notifications FROM mokawlon_app;
-- `legacy_target` is here WITH the title and body, and for the same reason.
--
-- Firestore's `targetId` is `+9665…` for a worker and `{phone}/{date}` for a
-- request or a good, so 83 of these carry a phone number — and a notification is
-- private to the person who received it. `app_hide_cols` already denies
-- `mokawlon_ro` the phone columns; this is the same data through a column whose
-- name says `target`.
--
-- Third instance of one class, and a reviewer predicted the rest before this one
-- was found: `location_raw` was a user typing into the wrong box, the chat
-- `legacy_key`s are a Firestore id that IS two phone numbers, and this is a
-- Firestore id that IS one. It will keep being true of `legacy_*` columns this
-- migration has not written yet — which is why `P1` scans CONTENT rather than
-- column names, and why `P1` is what found this one. (`mokawlon-90`.)
SELECT app_hide_cols('notifications', 'mokawlon_ro'::regrole,
  ARRAY['title', 'body', 'legacy_target']);
-- THE PARAGRAPH ABOVE IS RIGHT AND NAMES ONE ROLE. It counted 83 rows carrying
-- a phone number, called a notification private to the person who received it,
-- and then denied the column to analytics only -- leaving it readable by the
-- role that answers the public. That is the fourth instance of one class in
-- this schema and the prediction three lines up is what came true, so the
-- correction is structural rather than another entry on a list: `P2` in
-- `packages/db/test/0180_grants.test.mjs` now holds EVERY `legacy_*` column to
-- being unreadable by `mokawlon_app` unless it is named with a reason, so the
-- next one is refused when it is written instead of found afterwards.
-- (`mokawlon-2f` found three of the four; this is the fourth.)
SELECT app_hide_cols('notifications', 'mokawlon_app'::regrole, ARRAY['legacy_target']);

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
SELECT app_hide_cols('notifications', 'mokawlon_worker'::regrole,
  ARRAY['legacy_target']);

-- Reading one, and reading all of them. The only two things a client does to
-- its own inbox.
--
-- The writers here refuse a caller with no session, the way
-- `notifications_mark_all_read` always did, instead of matching nothing and
-- returning. Matching nothing was safe. It was also an answer to a caller who
-- proved nothing, and the schema audit's no-session probe over every definer
-- the app may execute cannot tell that answer from a leak — which is the test
-- these have to pass now that the app may execute them.
CREATE FUNCTION notification_mark_read(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  UPDATE notifications SET read = true
   WHERE id = p_id AND account_id = app_account_id() AND NOT read;
END $$;

CREATE FUNCTION notifications_mark_all_read() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  UPDATE notifications SET read = true
   WHERE account_id = app_account_id() AND NOT read;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE FUNCTION notification_delete(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  DELETE FROM notifications
   WHERE id = p_id AND account_id = app_account_id();
END $$;

-- "The unread documents are what the badge counts, and 20+ is all a badge needs
-- to say."
-- No parameter, deliberately. It took one — defaulting to the caller — and a
-- default is not a check: supplying somebody else's id read their badge, which
-- made this an oracle over any account. The badge is always the caller's own,
-- so the caller is the only account it can name.
CREATE FUNCTION notifications_unread_count()
RETURNS TABLE (count int, capped boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n::int, n > 20 FROM (
    SELECT count(*) AS n FROM (
      SELECT 1 FROM notifications
       WHERE account_id = app_account_id() AND NOT read
       LIMIT 21) capped_scan) t
$$;

-- The inbox, granted by name: the four things a client does to its own
-- notifications, each scoped to `app_account_id()` inside. Until now only the
-- worker could call them, and a user's request on the worker's connection is
-- one `app_is_system()` believes. (`mokawlon-e6`.)
REVOKE ALL ON FUNCTION notification_mark_read(uuid), notifications_mark_all_read(),
                       notification_delete(uuid), notifications_unread_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION notification_mark_read(uuid), notifications_mark_all_read(),
                          notification_delete(uuid), notifications_unread_count() TO mokawlon_app;

-- Every inbox row asks for a push, and the ceilings that decide whether it gets
-- one are the worker's — a block and a per-actor quota, both of which suppress
-- the push and leave the row: "the recipient still sees it if they open the
-- app; what they do not get is a hundred buzzes from a stranger."
CREATE FUNCTION trg_notifications_emit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM outbox_emit('notification.created', 'notification', NEW.id::text,
                      'push:' || NEW.id::text,
                      jsonb_build_object('account', NEW.account_id,
                                         'actor', NEW.actor_id,
                                         'bySystem', NEW.by_system));
  -- The SSE hub listens on this and re-reads the row; ids only, so the payload
  -- cannot outgrow what `NOTIFY` will carry.
  PERFORM pg_notify('realtime',
    json_build_object('t', 'notification', 'to', NEW.account_id, 'id', NEW.id)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER notifications_emit AFTER INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION trg_notifications_emit();

-- Does the RECIPIENT want to hear from this actor at all?
--
-- THE CALLER MUST FAIL CLOSED: a push that cannot be checked is a push that is
-- not sent. This function used to answer two questions at once — the block AND
-- the sixty-a-day ceiling — under one instruction, "the caller must fail open",
-- and that instruction was right for one of them and wrong for the other.
-- A quota is a courtesy and a missed push is worse than an unmetered one; a
-- block is a protection, and failing open on it buzzes somebody with a message
-- from the person they blocked, which is the exact outcome the feature exists to
-- prevent. Two rules with opposite failure policies cannot share a call.
--
-- So the ceiling moved out, to `push_quota_take` below, which was already the
-- better mechanism: this counted with a SELECT that two concurrent workers both
-- pass at fifty-nine, and that one checks and increments in a single statement.
-- Two meters for one ceiling also meant whichever the worker happened to call
-- decided the semantics, and calling both would have metered twice.
--
-- `p_by_system` went with it. It never affected the block — a system
-- notification does not get to ignore one — it only exempted the fan-out from
-- the quota, and that exemption now lives in the meter.
--
-- Directional, and it has to be: `hasBlocked(recipient, senderPhone)` asks
-- whether the RECIPIENT blocked the actor. The symmetric question would also
-- silence a blocker's own notifications about the person they blocked — which
-- is the same answer by luck — and silence the blocked party's notifications
-- from their blocker, which is wrong: blocking somebody does not stop them
-- hearing from you in a thread you are both still in.
--
-- SECURITY DEFINER because it must see a block it is not a party to: `blocks_own`
-- shows a block only to the person who made it, and the worker's
-- `app_account_id()` is NULL by design. As an invoker this would see no rows,
-- return "not blocked", and let every push through — see `blocked_between` in
-- 0150 for the same analysis applied to the whole family.
--
-- AND IT AUTHORISES ITS CALLER. A definer that reads a private table and takes
-- two arbitrary ids is an oracle: `mokawlon_app` held EXECUTE by nothing more
-- than `bootstrap.sql`'s blanket default, so any signed-in caller could ask
-- whether any account had blocked any other — reading back, one pair at a time,
-- the table whose whole design is that the blocked person cannot see the block.
-- Measured: a stranger reads zero rows from `blocks` and still gets `false` for
-- the blocked direction and `true` for the other. (`mokawlon-40`, auditing the
-- rewrite that split this function rather than the function itself.)
--
-- `blocked_between` in 0150 had already been given exactly this guard, for
-- exactly this reason, and the audit exempted this one on a sentence that was
-- true and beside the point — "answers a question about two accounts it is
-- given and writes nothing". Writing was never the harm.
--
-- Refusing returns false, the same answer for every unauthorised pair, so a
-- caller who is not entitled learns nothing rather than learning "no block".
-- And the grant below confines it anyway: the worker is the only caller there
-- has ever been, and the comment above describes the worker's need start to
-- finish.
CREATE FUNCTION push_allowed(p_actor uuid, p_recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- THE PERMIT BRANCH IS THE `WHEN`, AND REFUSAL IS THE `ELSE`. It was written
  -- the other way round — `WHEN NOT (app_is_system() OR app_account_id() IN
  -- (...)) THEN false` — and that guard could not fire for the caller who had
  -- proved least: with no session `app_account_id()` is NULL, `NULL IN (...)`
  -- is NULL, `false OR NULL` is NULL, `NOT NULL` is NULL, and `CASE WHEN NULL`
  -- is not `WHEN true`, so it fell to the ELSE and answered. Measured: a
  -- signed-out caller reads zero rows from `blocks` and gets the whole graph
  -- back through this function, direction intact. (`mokawlon-90`.)
  --
  -- Written this way the safe answer is the default of the construct rather
  -- than something a reader has to notice is needed — the same argument as the
  -- event trigger in `bootstrap.sql` over a rule each migration must remember.
  -- `coalesce(..., false)` would also work and is the version you have to know
  -- to add.
  SELECT CASE
    WHEN app_is_system() OR app_account_id() IN (p_actor, p_recipient)
      THEN NOT EXISTS (SELECT 1 FROM blocks
                        WHERE blocker_id = p_recipient AND blocked_id = p_actor)
    ELSE false
  END
$$;
REVOKE EXECUTE ON FUNCTION push_allowed(uuid, uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_allowed(uuid, uuid) TO mokawlon_worker;

-- ---------------------------------------------------------------------------
-- push_tokens  (`users/{phone}/fcmTokens/{token}`)
-- ---------------------------------------------------------------------------
CREATE TABLE push_tokens (
  token      text PRIMARY KEY CHECK (length(token) BETWEEN 20 AND 400),
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  platform   device_platform NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Set when FCM says the token is gone. Kept briefly rather than deleted, so a
  -- device that re-registers the same token is a resurrection rather than a
  -- second row.
  dead_at    timestamptz,
  dead_reason text CHECK (dead_reason IS NULL OR length(dead_reason) <= 60)
);
-- ---------------------------------------------------------------------------
-- push_quota — the sixty-a-day ceiling, per person, per Riyadh day
--
-- `functions/index.js` meters pushes per actor so a busy conversation cannot
-- empty somebody's battery, and `actor_push_quota` in Firestore is where that
-- count lives. It is live data — four rows, today's and yesterday's stamps —
-- and it had no table here until the profile of the real database went looking
-- for one. Losing it at cutover would reset every counter to zero on E-day,
-- which is a bad day to have no ceiling.
--
-- The day is a `date` in **Asia/Riyadh**, not UTC. `dayStamp` was written by a
-- server thinking in local time, and a quota that rolls over at 3am local is a
-- quota that resets in the middle of the evening people actually use the app.
CREATE TABLE push_quota (
  account_id   uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  day          date NOT NULL,
  sent         int  NOT NULL DEFAULT 0 CHECK (sent >= 0),
  last_sent_at timestamptz,
  PRIMARY KEY (account_id, day)
);
-- The sweeper deletes yesterday's rows; this is the index it walks.
CREATE INDEX push_quota_old ON push_quota (day);

-- Nobody writes this table directly. The worker holds no write grant at all,
-- and the ceiling is only a ceiling if the check and the increment are the same
-- statement — two calls with a read between them is how sixty becomes sixty-one
-- under concurrency.
REVOKE ALL ON push_quota FROM mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE ONLY METER. Returns true if this send is allowed, and counts it in the
-- same breath. `ON CONFLICT ... WHERE` is what makes it atomic: the row is only
-- updated while it is still under the ceiling, so a refused send updates nothing
-- and `FOUND` is false.
--
-- THE CALLER MAY FAIL OPEN, and this is the one place in the schema where that
-- is true. `0020_identity` argues the house rule correctly — with the database
-- down there is nothing left to protect, so refusing is honest — but a meter
-- that fails closed silences every notification in the product the moment the
-- datastore hiccups. A quota is a courtesy; delivery is the feature. The block
-- check above is NOT this, and must fail closed; they were one function and one
-- instruction until the two policies were separated.
--
-- ORDER, which the worker cannot infer and which carries a deliberate
-- divergence from `functions/index.js`: TAKE THE METER FIRST, then ask
-- `push_allowed`. The JS checks the block first and returns before
-- `countActorPush`, so an actor whose notifications are all suppressed burns no
-- quota. Metering first is stricter, and stricter for precisely the actor the
-- ceiling is aimed at — somebody messaging people who have blocked them. So
-- `sent` counts pushes ATTEMPTED, not delivered, and that is the intended
-- reading of the column.
--
-- `p_by_system` is here rather than in the worker so there is no branch to
-- forget: the fan-out reaches twenty-five inboxes under one customer's number
-- and is the product doing its job, so it is exempt — and the exemption is
-- inside the one call every push makes.
--
-- TWO FURTHER DIVERGENCES from the JS, both deliberate:
--
--  * THE DAY IS RIYADH'S, NOT UTC'S. `dayStamp()` is
--    `new Date().toISOString().slice(0,10)`, so the original's quota resets at
--    03:00 local. This resets at local midnight, for the reason `riyadh_year()`
--    exists and `rate_limits.day_stamp` already uses. It matters for anyone
--    comparing push volumes across the cutover: the same actor's sixty land in
--    a different twenty-four hours.
--
--  * THE COUNT SURVIVES CUTOVER. `actor_push_quota` is live data and the ETL
--    carries it, so E-day does not reset every ceiling to zero.
CREATE FUNCTION push_quota_take(p_actor uuid, p_limit int DEFAULT 60,
                                p_by_system boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the push meter answers to the worker' USING ERRCODE = '42501';
  END IF;
  -- THE SAME NULL CEILING, in the function that spent the week being cited as
  -- the one that got this right. `p_limit` NULL: the INSERT below has no WHERE
  -- to satisfy so the first take of the day lands, and afterwards
  -- `sent < NULL` is NULL so the ON CONFLICT can never admit — "the first push
  -- of the day works and nothing after it does".
  --
  -- No regex over `IF` was ever going to find it, because this ceiling is not
  -- in an `IF` at all; it is in a `WHERE`. Third instance of one shape in three
  -- functions, and the third spelling of it. (`mokawlon-40`, who went looking
  -- for the class rather than the pattern.)
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'a push meter with no ceiling is not a meter' USING ERRCODE = '22023';
  END IF;
  -- The system and an actorless notification are both outside the ceiling, and
  -- neither consumes it.
  IF p_by_system OR p_actor IS NULL THEN RETURN true; END IF;
  INSERT INTO push_quota (account_id, day, sent, last_sent_at)
       VALUES (p_actor, d, 1, now())
  ON CONFLICT (account_id, day) DO UPDATE
          SET sent = push_quota.sent + 1, last_sent_at = now()
        WHERE push_quota.sent < p_limit;
  RETURN FOUND;
END $$;
REVOKE EXECUTE ON FUNCTION push_quota_take(uuid, int, boolean)
  FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_quota_take(uuid, int, boolean) TO mokawlon_worker;

-- The token is the primary key, which is the fix for the thing the Dart guards
-- against by hand: "Firestore document ids may not contain '/'", so `register`
-- and `unregister` had to apply the same substitution or they would address
-- different documents. A column has no such rule.
CREATE INDEX push_tokens_of ON push_tokens (account_id, updated_at DESC, token)
  WHERE dead_at IS NULL;

REVOKE UPDATE ON push_tokens FROM mokawlon_app;
SELECT app_hide_cols('push_tokens', 'mokawlon_ro'::regrole, ARRAY['token']);

-- Registering, with the twenty-device ceiling and the eviction that makes it a
-- ceiling rather than a refusal — a person's twenty-first device is not an
-- error, it is a new phone.
CREATE FUNCTION push_token_register(p_token text, p_platform device_platform)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  INSERT INTO push_tokens (token, account_id, platform)
  VALUES (p_token, me, p_platform)
  ON CONFLICT (token) DO UPDATE
    SET account_id = me, platform = p_platform, updated_at = now(),
        dead_at = NULL, dead_reason = NULL;

  DELETE FROM push_tokens
   WHERE account_id = me
     AND token NOT IN (SELECT token FROM push_tokens
                        WHERE account_id = me ORDER BY updated_at DESC LIMIT 20);
END $$;

-- Signing out. "Without this, the previous user's notifications keep arriving on
-- a device somebody else is now signed in on, which is a privacy leak rather
-- than a cosmetic bug."
CREATE FUNCTION push_token_forget(p_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  DELETE FROM push_tokens WHERE token = p_token AND account_id = app_account_id();
END $$;

-- Registering and forgetting are the device's, and both arrive on a signed-in
-- request. `push_token_forget` was missing from the reviewer's list of nine
-- and belongs on it: signing out is the privacy half of registering, and a
-- sign-out that cannot run leaves the last user's pushes on the phone.
REVOKE ALL ON FUNCTION push_token_register(text, device_platform), push_token_forget(text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION push_token_register(text, device_platform), push_token_forget(text)
  TO mokawlon_app;

-- What the worker prunes when FCM answers UNREGISTERED or INVALID_ARGUMENT.
CREATE FUNCTION push_token_bury(p_token text, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'only the sender knows a token is dead' USING ERRCODE = '42501';
  END IF;
  -- `coalesce`, the way `outbox_fail` four hundred lines up already does it.
  -- The same shape written twice, one handling a NULL and one not: a token
  -- buried with no reason at all is a token nobody can explain later, and the
  -- reason is the only part of the row a human ever reads. (The one-NULL probe
  -- flagged the spelling that did not; the one that did was cleared by its own
  -- coalesce, which is how the two came to be compared.)
  UPDATE push_tokens SET dead_at = now(), dead_reason = left(coalesce(p_reason, ''), 60)
   WHERE token = p_token;
END $$;

-- ---------------------------------------------------------------------------
-- The view counter, off the wide row
-- ---------------------------------------------------------------------------
-- Four kinds are viewable, and the vocabulary already exists: `notification_target`
-- is what a deep link is addressed by. `worker` and `good` are not viewable
-- surfaces of their own, so they are absent here rather than pointing nowhere.
CREATE TABLE view_targets (
  target       notification_target PRIMARY KEY,
  target_table text NOT NULL CHECK (target_table ~ '^[a-z][a-z_]{1,40}$')
);
INSERT INTO view_targets (target, target_table) VALUES
  ('request', 'requests'), ('property', 'properties'),
  ('listing', 'listings'), ('sponsoredAd', 'sponsored_ads');

REVOKE INSERT, UPDATE, DELETE ON view_targets FROM mokawlon_app;

-- The ledger: one row per viewer per thing per day, which is the dedup the app
-- does in `shared_preferences` today — "so it costs at most one write per user
-- per ad, ever".
--
-- For a signed-in viewer the ceiling is real and the caller cannot move it: the
-- key is the account, not anything the client sends. For a guest it is
-- best-effort, because a guest key is a device string and a device can always
-- send a new one — but a guest can only inflate a number, never read one, and
-- the boards are readable signed out, so a view by somebody who never signs in
-- is still a view worth counting. That distinction is the honest version and it
-- is why the two are not written as one rule.
CREATE TABLE content_views (
  target     notification_target NOT NULL REFERENCES view_targets,
  content_id uuid NOT NULL,
  -- The account, or a device key for a guest: the boards are readable signed
  -- out, and a view by somebody who never signs in is still a view.
  viewer_key text NOT NULL CHECK (length(viewer_key) BETWEEN 8 AND 64),
  day        date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Riyadh')::date,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target, content_id, viewer_key, day)
);

-- The counter. Two columns and no trigger of its own, so a view bump never
-- touches a row carrying a tsvector and never re-runs a publish diff.
CREATE TABLE content_view_counts (
  target     notification_target NOT NULL REFERENCES view_targets,
  content_id uuid NOT NULL,
  views      bigint NOT NULL DEFAULT 0 CHECK (views >= 0),
  last_at    timestamptz,
  PRIMARY KEY (target, content_id)
);

CREATE FUNCTION trg_content_views_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO content_view_counts (target, content_id, views, last_at)
  VALUES (NEW.target, NEW.content_id, 1, NEW.at)
  ON CONFLICT (target, content_id)
    DO UPDATE SET views = content_view_counts.views + 1, last_at = EXCLUDED.last_at;
  RETURN NULL;
END $$;
CREATE TRIGGER content_views_count AFTER INSERT ON content_views
  FOR EACH ROW EXECUTE FUNCTION trg_content_views_count();

-- AND A VIEW IS OF THE THING IT WAS OF. The counter trigger is INSERT-only, so
-- moving a row from one piece of content to another leaves both counts wrong —
-- `mokawlon-40` measured A=1 B=0 before and A=1 B=0 after moving the view, so
-- A keeps a view it no longer has and B never gets the one it does.
--
-- Same standing as `engagements` two files back: `app_write_surface` says
-- `content_views: upd=false`, so the application cannot do this and it is owner
-- and ETL only. That is the argument for closing it — «an ETL correction to a
-- mis-mapped id» is exactly what moves a view row from one property to another.
--
-- IMMUTABILITY RATHER THAN A WIDER TRIGGER, and 40 put the general reason
-- better than the specific one: keeping a derived table in step with an edit
-- makes the edit SUPPORTED, and nothing else here is built for a view that
-- changes what it is a view of. A trigger that quietly repairs the consequence
-- of an operation is a decision to allow the operation, taken by whoever wrote
-- the trigger rather than by anyone who considered it.
CREATE FUNCTION trg_content_views_frozen() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.target IS DISTINCT FROM OLD.target
     OR NEW.content_id IS DISTINCT FROM OLD.content_id
     OR NEW.viewer_key IS DISTINCT FROM OLD.viewer_key
     OR NEW.day IS DISTINCT FROM OLD.day THEN
    RAISE EXCEPTION 'a view records what somebody saw; it is not a row to re-point'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER content_views_frozen BEFORE UPDATE ON content_views
  FOR EACH ROW EXECUTE FUNCTION trg_content_views_frozen();

REVOKE UPDATE, DELETE ON content_views FROM mokawlon_app;
REVOKE INSERT, UPDATE, DELETE ON content_view_counts FROM mokawlon_app;

-- One call, and it is idempotent per viewer per day by the primary key rather
-- than by anybody remembering.
CREATE FUNCTION content_view(p_target notification_target, p_content uuid,
                             p_viewer text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
-- The account first, and the supplied key only when there is no account. The
-- other order let a signed-in caller choose its own dedup key and count itself
-- fifty times against one advertisement — a delivery number an advertiser may
-- pay against, moved by the client being measured, and an unbounded row count
-- on the most frequent write in the product.
DECLARE key text := coalesce(app_account_id()::text,
                             nullif(btrim(coalesce(p_viewer, '')), ''));
BEGIN
  IF key IS NULL THEN RETURN false; END IF;
  INSERT INTO content_views (target, content_id, viewer_key)
  VALUES (p_target, p_content, key)
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $$;

-- Named, because a definer is not born reachable by the application — see the
-- event trigger in `bootstrap.sql`. A view counter is open by design: a guest
-- key is the point, and it counts once a day for whoever asks. It writes only
-- its own row and can neither read one back nor name a person.
REVOKE ALL ON FUNCTION content_view(notification_target, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION content_view(notification_target, uuid, text) TO mokawlon_app;

-- ## The column that moves
--
-- `views` came off `requests`, `properties`, `listings` and `sponsored_ads` and
-- into `content_view_counts`. It is a contraction, which this schema does not
-- normally allow — but nothing has been deployed and no data exists, and the
-- alternative is a counter on the hot path of the four widest rows in the
-- database for the life of the product.
--
-- The ETL seeds `content_view_counts` from each document's `views` field, so the
-- number a contractor sees on their own advert does not reset.
-- `views` is not a column on the four wide tables at all — it was removed where
-- each one is defined, rather than dropped here, because their own publish
-- triggers name it and a contraction would leave those broken at runtime. What
-- lands here is the board's access to the number.
-- `CREATE OR REPLACE` may only append columns, never reorder them, so the new
-- one goes on the end and the existing list is byte-identical to `0040`.
CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details, r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs, r.applications_count, r.published_at,
         r.search, r.customer_id,
         coalesce(v.views, 0) AS views
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL;

-- The boards read the count through this, so a row with no views yet reads as
-- zero rather than as missing.
CREATE VIEW content_views_of WITH (security_invoker = true) AS
  SELECT t.target, c.id AS content_id, coalesce(v.views, 0) AS views, v.last_at
    FROM view_targets t
    JOIN LATERAL (
      SELECT id FROM requests      WHERE t.target = 'request'
      UNION ALL SELECT id FROM properties    WHERE t.target = 'property'
      UNION ALL SELECT id FROM listings      WHERE t.target = 'listing'
      UNION ALL SELECT id FROM sponsored_ads WHERE t.target = 'sponsoredAd') c ON true
    LEFT JOIN content_view_counts v ON v.target = t.target AND v.content_id = c.id;

-- The catalogue drives nothing dynamic here, but it names four tables and a
-- typo in one would be found by a reader rather than by the database. Checked
-- once, at migration time, the same as `report_targets`.
DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(t.target::text, ', ') INTO bad FROM view_targets t
   WHERE to_regclass(t.target_table) IS NULL;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'view_targets names tables that do not exist: %', bad;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Where every field lands
-- ---------------------------------------------------------------------------
--   notifications: type title body read createdAt targetType targetId
--                  actorPhone bySystem -> the columns of the same name,
--                  with `targetId` split into `target_id` (a row) and
--                  `legacy_target` (the composite string it used to be)
--   fcmTokens/{token}: token platform updatedAt -> push_tokens, keyed by the
--                  token itself, so the `/`-substitution guard disappears
--   views (on four documents) -> content_view_counts, and the per-device
--                  dedup that lived in `shared_preferences` becomes
--                  `content_views`' primary key
--
-- Nothing is dropped. `readAt` is not a field the client ever wrote — `read` is
-- a boolean and the moment was never recorded — so there is nothing to carry.
