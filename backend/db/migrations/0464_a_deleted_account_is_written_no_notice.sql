-- 0464: a deleted account is written no notice, by any writer (AGENTS.md: three are left out, «an account that is deleted
-- (nobody reads it)»; the owner, 16 Nov 2026, of the ratings audit: deleted accounts get no notice). 0461 filtered the six
-- rating doors one by one; the end-to-end check of the same day (.git/mokawlon-2a/e2e-notify/server-actions.md, 3c-3) found
-- at least sixteen more writers with no such filter: account_delete leaves a hire open, so plan_save_structure,
-- plan_stage_move, plan_close, plan_accept, plan_recount, plan_close_ask / _withdraw / _answer, plan_stage_photos_set,
-- request_complete_tells_contractor, request_cancel, application_visit on a hired quote, application_withdraw / _round to a
-- customer whose project the deletion closed, and the moderators' verdicts on a deleted account's pending items, all still
-- wrote to the party that had left. No push left (its tokens are dead), but the row was written and counted.
--
-- One guard on the table instead of a filter in each writer: a row whose account is deleted is not inserted (a BEFORE INSERT
-- trigger answering NULL), so no AFTER trigger fires for it — no outbox event, no realtime ping — and a writer added later is
-- covered without anyone remembering. The loader's history (ETL mode) is still loaded as it was. A writer that counts what
-- it inserted (RETURNING) counts only the living; none of the six that read RETURNING needs the skipped row (read on 16 Nov:
-- account_welcome's account is new, the three sweeps count, request_review keeps its first tier, suspension_end_sweep
-- tells the counterparties of the accounts it told, and a deleted account is not «back»).

CREATE FUNCTION trg_notifications_skip_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND deleted_at IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION trg_notifications_skip_deleted() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER notifications_skip_deleted BEFORE INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION trg_notifications_skip_deleted();
