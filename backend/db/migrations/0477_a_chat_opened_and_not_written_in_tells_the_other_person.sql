-- منصة مقاولون — 0477: a chat opened and not written in tells the other person, once, ten minutes on: «تواصل جديد».
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 16 Nov 2026, first-hand: «tell everyone about evevrything»; and 12 Nov: every action pushes a notification and
-- updates its page. Opening a chat is an action the other person sees: the thread is in their «المحادثات» at once, placed by
-- when it was opened (J1, 0348), «لا توجد رسائل بعد» on its card. Nothing told them. Every door that opens one writes the
-- thread alone: conversation_open (0436), by account, by advert and by hire; advert_contact_note (0413) writes the contact a
-- deal can later name, and no notice; and contractor_contacted (0344), the lead notice «تواصل جديد» Firebase wrote when
-- somebody tapped call or WhatsApp on a contractor's page, has had no caller in the app since contact became the app's alone
-- (10 Nov) and those buttons went.
--
-- WHEN: ten minutes after the thread was opened, if nobody has written in it. The first message is its own push (the
-- message's, push_message_job), and a thread is opened to be written in, nearly always at once: told at the open, the other
-- person would have two pushes for one approach. So the worker's sweep tells only an approach that stayed silent, ten minutes
-- on, within the worker's round (WORKER_EVERY_SECONDS, five minutes by default). A thread more than a day old when the sweep
-- first reaches it (the worker was down) is marked and told nothing: news, not history.
--
-- WHO: the thread's other party, never the one who opened it (they know). The opener is new on the row, `opened_by`, written
-- at the insert by a trigger from the caller's account: every thread is opened through conversation_open, a definer called as
-- the person opening it. NULL for a thread written in ETL mode (the loader's history, a seed's), so those are never told. Not
-- told either: a thread closed already (its advert closed it, 0447); a pair with a block either way (the thread is closed to
-- both, chat_threads_open); a thread with a message in it, withdrawn or not (the message was its own push); an opener who
-- has since left or is suspended (their thread shows a blank name, or nothing); a receiver who has left (0464 writes them
-- nothing anyway).
--
-- HOW OFTEN: ONCE PER THREAD (`opened_told_at`, set by the sweep whether it told or not), and at most once a day per pair, as
-- 0344's lead notice: a person who opens three adverts of one owner and writes in none tells that owner once, of the first.
-- And within the opener's lead meter, 0344's `contact_notice` (ten an hour, thirty a day): opening a thread by account takes
-- no meter (chat-routes' J2), so without one a person holding many accounts' ids could make a push of each. A thread past the
-- meter is marked and told nothing.
--
-- WHAT: 0344's words for a lead, «تواصل جديد». The body names the opener and, for a chat about an advert, what it is about in
-- the app's own words for it (chat_about.dart): «<name> فتح محادثة معك بخصوص العقار "<title>"» (السلعة, الإعلان, المشروع),
-- the label cut at 40 at a word (notice_cut, 0454); for a general chat «<name> فتح محادثة معك». Type contactRequest, the
-- leads switch (the app's reputationAndLeads), which the person can mute. IT OPENS THE CHAT: target 'chat' and the thread's
-- id (0449), as a deal's notice opens its chat; the app routes a tap and a push there (notifications_page's
-- NotificationTarget.chat; push_service's isChatMessagePush reads a contactRequest as a notice, not a message). The opener is
-- the actor, not the system: it is their approach (0337 hides it from a receiver who blocks them, and the push spends the
-- opener's sixty a day, push_quota_take).
--
-- COST: the sweep reads a partial index of the threads opened, unwritten and untold, oldest first; a thread leaves it when it
-- is written in or reached. Per thread reached: the opener's and the receiver's rows by key, one probe of messages_thread, one
-- of the pair's lead notice (0344's notifications_contact_told), the meter's row. The trigger costs an insert nothing it reads.

-- Up Migration

ALTER TABLE conversations
  ADD COLUMN opened_by uuid,
  ADD COLUMN opened_told_at timestamptz,
  -- One of the two people in it, or nobody (a thread written in ETL mode). No foreign key of its own: both parties have one.
  ADD CONSTRAINT conversations_opened_by_party CHECK (opened_by IS NULL OR opened_by IN (party_low, party_high));
COMMENT ON COLUMN conversations.opened_by IS
  '0477: who opened the thread, one of its two parties: the caller of conversation_open, written at the insert by trg_conversation_opened_by. NULL for a thread written in ETL mode (the loader''s, a seed''s), which nobody is told of.';
COMMENT ON COLUMN conversations.opened_told_at IS
  '0477: when conversation_opened_sweep reached this thread, opened and not written in, and told its other party or decided not to. NULL until then; never reset.';

-- The opener, from the caller. Not a definer, as 0439's label: every insert into `conversations` is the owner's (the door is a
-- definer; the loader and the seeds are the owner), so no other role needs to run it, and none is left able to.
CREATE FUNCTION trg_conversation_opened_by() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  NEW.opened_by := CASE WHEN NOT app_is_etl() AND me IN (NEW.party_low, NEW.party_high) THEN me END;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_conversation_opened_by() IS
  '0477: a thread inserted by one of its parties names them as its opener (opened_by); in ETL mode, or by anyone else, nobody. Fired by conversations_opened_by.';
REVOKE ALL ON FUNCTION trg_conversation_opened_by() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER conversations_opened_by BEFORE INSERT ON conversations
  FOR EACH ROW EXECUTE FUNCTION trg_conversation_opened_by();

-- conversation_opened_sweep's scan: the threads opened, not written in and not yet reached, oldest first, the id the tiebreak.
CREATE INDEX conversations_opened_untold ON conversations (created_at, id)
  WHERE opened_by IS NOT NULL AND opened_told_at IS NULL AND last_message_at IS NULL;

CREATE FUNCTION conversation_opened_sweep(p_limit int DEFAULT 200, p_at timestamptz DEFAULT now())
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n_ int := app_batch(p_limit, 200);
  t record;
  other_ uuid;
  name_ text;
  done_ int := 0;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  -- One at a time, so the pair's once-a-day probe below reads every notice an earlier batch wrote.
  PERFORM pg_advisory_xact_lock(hashtextextended('conversation_opened_sweep', 0));
  -- NO KEY UPDATE, as the message's own trigger takes (messages_fanout): a message being written in a thread right now holds it,
  -- and the sweep passes it by; it is written in, so it is never due again. Never FOR UPDATE, which every message insert's key
  -- check (messages.conversation_id) would wait on.
  FOR t IN
    SELECT c.id, c.party_low, c.party_high, c.opened_by, c.created_at, c.closed_at, c.advert_kind, c.project_summary
      FROM conversations c
     WHERE c.opened_by IS NOT NULL AND c.opened_told_at IS NULL AND c.last_message_at IS NULL
       AND c.created_at <= p_at - interval '10 minutes'
     ORDER BY c.created_at, c.id
     LIMIT n_
       FOR NO KEY UPDATE SKIP LOCKED
  LOOP
    UPDATE conversations SET opened_told_at = p_at WHERE id = t.id;
    done_ := done_ + 1;
    other_ := CASE WHEN t.opened_by = t.party_low THEN t.party_high ELSE t.party_low END;
    CONTINUE WHEN t.created_at <= p_at - interval '1 day' OR t.closed_at IS NOT NULL OR blocked_between(t.party_low, t.party_high);
    CONTINUE WHEN EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = t.id);
    name_ := NULL;
    SELECT coalesce(notice_cut(nullif(app_trim(a.name), ''), 40), 'أحد المستخدمين') INTO name_
      FROM accounts a
     WHERE a.id = t.opened_by AND a.deleted_at IS NULL AND NOT account_is_suspended(a.suspended_at, a.suspended_until);
    CONTINUE WHEN name_ IS NULL;
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = other_ AND a.deleted_at IS NULL);
    CONTINUE WHEN EXISTS (SELECT 1 FROM notifications n
                           WHERE n.account_id = other_ AND n.actor_id = t.opened_by AND n.type = 'contactRequest'
                             AND NOT n.by_system AND n.created_at > p_at - interval '24 hours');
    CONTINUE WHEN NOT rate_limit_take('contact_notice', t.opened_by::text, 10, interval '1 hour', 30);
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (other_, 'contactRequest', 'تواصل جديد',
            name_ || ' فتح محادثة معك'
              || CASE WHEN t.advert_kind IS NULL OR nullif(app_trim(t.project_summary), '') IS NULL THEN ''
                      ELSE ' بخصوص ' || CASE t.advert_kind WHEN 'property' THEN 'العقار' WHEN 'listing' THEN 'السلعة'
                                                           WHEN 'sponsoredAd' THEN 'الإعلان' ELSE 'المشروع' END
                           || ' "' || notice_cut(app_trim(t.project_summary), 40) || '"' END,
            'chat', t.id, t.opened_by, false);
  END LOOP;
  RETURN done_;
END $$;
COMMENT ON FUNCTION conversation_opened_sweep(int, timestamptz) IS
  '0477 (owner, 16 Nov 2026: «tell everyone about evevrything»): a thread opened and not written in for ten minutes tells its other party once, «تواصل جديد», opening the chat; once a day per pair and within the opener''s contact_notice meter; never a thread the loader wrote, a closed or blocked one, or one whose opener left. The worker''s alone; p_at is the clock, for a test.';
-- The worker's alone: the app does not run sweeps, the reporting role does nothing.
REVOKE ALL ON FUNCTION conversation_opened_sweep(int, timestamptz) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION conversation_opened_sweep(int, timestamptz) TO mokawlon_worker;
