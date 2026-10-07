-- منصة مقاولون — a notification the loader carries over is not pushed a second time.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `trg_notifications_emit` (0160) queues a push — `outbox_emit('notification.created', …)` — and a
-- realtime event for every row inserted into `notifications`. The loader inserts the Firestore inbox
-- that way (`load/notifications.mjs`): each row with its `read` flag, and each device token beside it
-- as a `legacy` push token. `push_job` (0294) sends any notification that is unread to every token it
-- may deliver to, and a legacy token is deliverable for the first thirty days after switch day. So the
-- worker's first claim after the load would have buzzed every unread notification again — each one
-- already pushed by Firebase on the day it was written, some of them months ago.
--
-- The two triggers that WRITE a notification, `trg_reports_tell_moderators` (0288, 0290) and
-- `trg_submission_tells_moderators` (0298), already return at once under `app_is_etl()`, as do the doors
-- that write one when the pipeline replays them (`application_decide`, `review_write`, `plan_stage_move`
-- and the rest): a row the loader carries over is history, not news. This trigger is the one the
-- loader's own rows pass through, and it had no such line.
--
-- ## What
--
-- The same guard, first, before both effects: under `app_is_etl()` the row is inserted and nothing is
-- queued or announced. `app_is_etl()` asks `session_user`, so only the owner's login running as the
-- pipeline can take this branch; no request handler and no definer function can (0001).
--
-- The realtime half goes with it. Nothing listens while a load runs, and a hub that did would only
-- re-read rows its clients could already list.
--
-- `CREATE OR REPLACE` keeps the function's owner and privileges, and the trigger keeps pointing at it.
-- Every database today is built from empty, so no outbox row exists for this to clean up.

CREATE OR REPLACE FUNCTION trg_notifications_emit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A row the loader carries over was pushed by Firebase when it was written: history, not news.
  IF app_is_etl() THEN RETURN NULL; END IF;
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
