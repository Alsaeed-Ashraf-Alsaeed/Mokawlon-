-- منصة مقاولون — 0507: an item sent back to the moderators' queue after a decision tells each of them with a notice of its own, never ridden on the quarter-hour digest.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 22 Nov 2026, first-hand, on the walk of the live server (pathwalk item 5, «5-fix it»): a refused PROJECT edited
-- and sent again told no moderator, and the open «مراجعة المشاريع» stayed «لا توجد مشاريع بانتظار المراجعة» until it was
-- pulled; a refused PROPERTY the same (F32). The cause is 0298's digest: one notice per moderator per kind per quarter hour, and
-- a moderator who had READ that quarter hour's «عقارات جديدة بانتظار المراجعة» was told nothing more by it. With no notice there
-- was no push, and with no push the queue on screen had nothing to read again on (the app reads the page shown on every push:
-- ReadsAgainWhenShown, ShownPageNudge).
--
-- WHAT CHANGES. The doorbell that rings on a move BACK to pending — `*_tell_moderators_again` on listings, properties,
-- sponsored_ads and requests (0298, 0373) — writes a notice of its own for that one item, every time, whatever the digest did
-- in the quarter hour: unread, so it is pushed and counted on the badge. It is `system`, by the system, no actor, and it opens
-- the kind's queue (0374), as the digest does; its title is its own, so it never answers the digest's «told already» and the
-- digest never answers it. The body names the item, cut at a word (notice_cut, 0454), quoted the way the owners' decision
-- notices quote it.
--   * A move back to pending is every way an item returns to the queue: a refused item edited (the resubmission the walk found;
--     request_resubmit for a project, 0486; trg_*_publish and the gallery doors for the three boards, 0347), a published one
--     edited (the app's own word for that save is «إعادة الإرسال للمراجعة»), and an ended announcement renewed (ad_renew, 0349).
--   * A verification request counts only when a MODERATOR decided the one before (OLD.decided_by, which only verification_decide
--     writes): a number the registry or the format check refused leaves no moderator's decision, and a resubmission while the
--     last one still waits is not a return to the queue. Both stay on the digest, as before.
--   * A new submission (the INSERT doorbells) stays the digest: a born-pending item is the one a stranger can make in numbers.
--
-- WHY NO QUARTER HOUR HERE. 0290 coalesced because a by-system notice has no actor for the push meter to count, so nothing else
-- bounds it. A return to the queue is bounded without one: each needs a decision on the item since its last return (an approval,
-- a refusal, or an ended run), and only a moderator — or the ad's run running out — makes one. So the moderators hear of an item
-- at most once per decision they took on it. The verification rule above is that same bound, made explicit, because a
-- verification's refusal can be the format check's, which the submitter controls.
--
-- WHO. Every live moderator but the account that sent it back (app_account_id(): the owner, through the edit or renewal door; a
-- moderator who puts an item back is not told of their own doing), as the digest. A deleted moderator's account is written no
-- notice (0464's BEFORE trigger). The ETL tells nobody.
--
-- Read cost: none added on the return path — no «told already» read at all, one INSERT per live moderator. The digest's read is
-- unchanged (notifications_system_recent, 0298).

-- Up Migration

CREATE OR REPLACE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text; v_opens notification_place;
  v_back boolean := false;  -- 0507: a move back to pending after a decision, told on its own
  v_name text;              -- 0507: the item, cut at a word, for that notice
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  -- Each table's columns are read only in its own branch (a field the row does not have is an error when its statement runs),
  -- and OLD only on an UPDATE.
  CASE TG_TABLE_NAME
    WHEN 'listings' THEN
      v_opens := 'listingQueue';
      v_title := 'عروض جديدة بانتظار المراجعة';
      v_body := 'وردت عروض جديدة للسوق بانتظار المراجعة في قائمة العروض.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'عرض أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال العرض' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة العروض.';
      END IF;
    WHEN 'properties' THEN
      v_opens := 'propertyQueue';
      v_title := 'عقارات جديدة بانتظار المراجعة';
      v_body := 'وردت عقارات جديدة بانتظار المراجعة في قائمة العقارات.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'عقار أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال العقار' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة العقارات.';
      END IF;
    WHEN 'sponsored_ads' THEN
      v_opens := 'adQueue';
      v_title := 'إعلانات جديدة بانتظار المراجعة';
      v_body := 'وردت إعلانات ممولة جديدة بانتظار المراجعة في قائمة الإعلانات.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'إعلان أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال الإعلان' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة الإعلانات.';
      END IF;
    WHEN 'requests' THEN
      v_opens := 'projectQueue';
      v_title := 'مشاريع جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات مشاريع جديدة بانتظار المراجعة في قائمة المشاريع.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        -- A project has no title: its description names it, as the customer's own decision notice does (0466).
        v_name := notice_cut(app_trim(coalesce(NEW.details, '')), 40);
        v_title := 'مشروع أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال المشروع' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة المشاريع.';
      END IF;
    WHEN 'verification_requests' THEN
      v_opens := 'verificationQueue';
      v_title := 'طلبات توثيق جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات توثيق جديدة بانتظار المراجعة في قائمة التوثيق.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending' AND OLD.decided_by IS NOT NULL; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.contractor_name, '')), 40);
        v_title := 'طلب توثيق أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال طلب التوثيق' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة التوثيق.';
      END IF;
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT m.account_id, 'system', v_title, v_body, true, v_opens
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM app_account_id()
     -- A new submission rides a notice of its kind from the quarter hour; a return to the queue is told on its own (0507).
     AND (v_back OR NOT EXISTS (SELECT 1 FROM notifications n
                                 WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                                   AND n.title = v_title AND n.created_at > now() - interval '15 minutes'));
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_submission_tells_moderators() IS
  'A listing, property, sponsored announcement (0298), project request or verification request (0373) submitted tells each live '
  'moderator once per kind per quarter hour; one sent BACK to pending after a decision tells each of them on its own, naming it '
  '(0507). Either opens that kind''s queue (0374).';
REVOKE ALL ON FUNCTION trg_submission_tells_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
