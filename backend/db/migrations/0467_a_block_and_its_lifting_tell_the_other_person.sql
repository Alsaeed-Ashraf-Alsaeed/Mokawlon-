-- 0467: a block, and its lifting, tell the person blocked (the owner, 16 Nov 2026, first-hand, asked whether to: «tell eveyone
-- about everything yes», then «tell everyone about evevrything»; .git/mokawlon-2a/e2e-notify/server-actions.md 3a-1). The
-- blocked person loses the chat from their list (0447) and hears nothing from the blocker (0337): until now nobody told them.
--
-- WHO is not said: a block by content (M2b, 0354) is made by somebody who only saw an advert, and the advertiser does not know
-- them, so naming the blocker would hand them a viewer's account. The notice names no actor either (no actor_id: the inbox
-- would draw the actor). Whether to name the blocker is the owner's to decide; this ships the version that discloses nothing.
--
-- One trigger on the table, as the doors write it: M2 and M2b insert (twice is once: ON CONFLICT DO NOTHING inserts no row,
-- so no second notice), M3 deletes (a lift of no block deletes nothing). No database function writes `blocks`, and account
-- deletion keeps them (soft), so a deleted blocker lifts nothing. The loader's history (ETL) tells nobody. A deleted account
-- is written nothing (0464).

CREATE FUNCTION trg_blocks_tell() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (NEW.blocked_id, 'system', 'تم حظرك',
            'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.', true);
  ELSE
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (OLD.blocked_id, 'system', 'أُلغي حظرك',
            'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.', true);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_blocks_tell() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER blocks_tell AFTER INSERT OR DELETE ON blocks
  FOR EACH ROW EXECUTE FUNCTION trg_blocks_tell();
