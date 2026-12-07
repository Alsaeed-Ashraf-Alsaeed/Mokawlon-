-- Up Migration
-- منصة مقاولون — 0552 (goods PT1e): a good sold in parts keeps an open chat with each buyer who took a part (goods partial plan §2.5).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- When a good is sold, its chats close (0447): the pair who agreed keep theirs open ('agreed'), every other chat is read-only. The pair
-- is ONE: `advert_closure` returns the latest confirmed deal that the good has not been put back on sale since (LIMIT 1), and the two
-- functions that mark a chat compare it to that one pair. The owner's 25 Nov answer (option b) lets a buyer take part of the stock and
-- the good stay on sale; the take that ends the stock sells it. Then the earlier buyers are agreed too, and with one pair their chats
-- would close and they would be told «أُغلقت المحادثة».
--
-- ## What changes
--
-- For a good, the two functions ask whether ANY confirmed deal of the good that it has not been put back on sale since
-- (`reopened_at IS NULL`) names the chat's two people, with an EXISTS over `listing_deals` (its index `listing_deals_listing_taker`,
-- led by `listing_id`, serves it):
--   * `advert_chats_sync` (0454), which marks the chats about an advert at COMMIT when its deal status or deletion moves;
--   * `trg_conversation_born_closed` (0447), which marks a chat opened about an advert already closed.
-- Each body is the live one (0454, 0447) with that one comparison changed. A property and a project keep their one pair, and
-- `advert_closure` is unchanged (its `closed` and `since` are still what both read).
--
-- Today this changes nothing anybody can see. A confirmed deal sells the whole good (listing_deal_answer), putting the good back on
-- sale stamps every confirmed deal of it (`trg_listings_reopen_deals`, 0447), and no loader writes `listing_deals`; so a good has
-- at most one such deal, and the EXISTS finds the same pair. It comes first because the part take (goods PT1c) needs it.
-- Both stay the owner's alone, as 0447 and 0454 left them: a replace keeps an ACL that names nobody else, and the event trigger
-- (`mokawlon_no_public_functions`) revokes from PUBLIC, the app and the worker whatever a replace of a definer could add. So
-- there is no grant to restate (the test reads both ACLs).
--
-- 0447's comment on `listing_deals.reopened_at` names `advert_closure` and «the pair who agreed»; restated below.

CREATE OR REPLACE FUNCTION public.advert_chats_sync(p_kind text, p_advert uuid, p_tell boolean DEFAULT NULL::boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record; owner_ uuid; owner_left boolean; since_now uuid; marked integer;
BEGIN
  IF p_kind IS NULL OR p_advert IS NULL OR p_kind NOT IN ('property', 'listing', 'request') THEN RETURN 0; END IF;
  SELECT * INTO c FROM advert_closure(p_kind, p_advert);
  owner_ := CASE p_kind
              WHEN 'property' THEN (SELECT p.owner_id FROM properties p WHERE p.id = p_advert)
              WHEN 'listing'  THEN (SELECT l.owner_id FROM listings l WHERE l.id = p_advert)
              WHEN 'request'  THEN (SELECT q.customer_id FROM requests q WHERE q.id = p_advert)
            END;
  -- The leaver rule (0442): read here, at COMMIT, after account_delete has marked the account.
  owner_left := EXISTS (SELECT 1 FROM accounts o WHERE o.id = owner_ AND o.deleted_at IS NOT NULL);
  -- The smallest id a notice written in this transaction can carry (uuidv7: its first 48 bits are the millisecond it was made, at or
  -- after now()), so "already told in this transaction" reads that person's newest notices through notifications_inbox, not all.
  since_now := (lpad(to_hex(floor(extract(epoch FROM now()) * 1000)::bigint), 12, '0') || repeat('0', 20))::uuid;
  WITH want AS (
    SELECT v.id, v.closed_as AS was,
           CASE WHEN NOT c.closed THEN NULL
                -- PT1e: a good is agreed with EVERY buyer whose confirmed take it has not been put back on sale since (a take of
                -- part of the stock leaves several); a property and a project keep their one pair.
                WHEN CASE WHEN p_kind = 'listing'
                          THEN EXISTS (SELECT 1 FROM listing_deals d
                                        WHERE d.listing_id = p_advert AND d.state = 'confirmed' AND d.reopened_at IS NULL
                                          AND least(d.owner_id, d.taker_id) = v.party_low
                                          AND greatest(d.owner_id, d.taker_id) = v.party_high)
                          ELSE v.party_low = c.agreed_low AND v.party_high = c.agreed_high END THEN 'agreed'
                ELSE 'readOnly' END AS now_as
      FROM conversations v
     WHERE v.advert_kind = p_kind AND v.advert_id = p_advert
  ), changed AS (
    UPDATE conversations x
       SET closed_as = w.now_as,
           closed_at = CASE WHEN w.now_as IS NULL THEN NULL ELSE coalesce(x.closed_at, c.since, now()) END
      FROM want w
     WHERE x.id = w.id AND x.closed_as IS DISTINCT FROM w.now_as
    RETURNING x.id, x.party_low, x.party_high, x.project_summary, w.now_as
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT t.who, 'system'::notification_type,
           CASE WHEN t.now_as IS NULL
                THEN CASE WHEN p_kind = 'request' THEN 'أُعيد فتح المشروع' ELSE 'أُعيد فتح الإعلان' END
                ELSE CASE WHEN p_kind = 'request' THEN 'تم إغلاق المشروع' ELSE 'تم إغلاق الإعلان' END END,
           CASE WHEN p_kind = 'request' THEN 'المشروع' ELSE 'الإعلان' END
             || CASE WHEN t.label = '' THEN '' ELSE ' «' || t.label || '»' END
             || CASE WHEN t.now_as IS NULL THEN ' الذي تواصلت بشأنه متاح من جديد، ويمكنك متابعة المحادثة.'
                     ELSE ' الذي تواصلت بشأنه لم يعد متاحًا، وأُغلقت المحادثة بشأنه.' END,
           -- 0450: the chat it changed, closed or open again (until 0450 the chats page, on «مغلقة» for a close).
           'chat'::notification_target, t.id,
           true
      FROM (SELECT CASE WHEN ch.party_low = owner_ THEN ch.party_high WHEN ch.party_high = owner_ THEN ch.party_low END AS who,
                   ch.id, ch.party_low, ch.party_high, ch.now_as,
                   coalesce(notice_cut(app_trim(regexp_replace(ch.project_summary, '[[:space:]]+', ' ', 'g')), 40), '') AS label
              FROM changed ch
             -- Into 'agreed': the pair's own agreement told them.
             WHERE ch.now_as IS DISTINCT FROM 'agreed') t
      JOIN accounts a ON a.id = t.who AND a.deleted_at IS NULL
     -- NULL (the default) tells; only the backfill's false does not.
     WHERE p_tell IS NOT FALSE
       AND NOT app_is_etl()
       AND NOT owner_left
       AND t.who IS DISTINCT FROM app_account_id()
       AND NOT EXISTS (SELECT 1 FROM blocks k
                        WHERE (k.blocker_id = t.party_low AND k.blocked_id = t.party_high)
                           OR (k.blocker_id = t.party_high AND k.blocked_id = t.party_low))
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = t.who AND n.id >= since_now AND n.created_at = now())
    RETURNING 1
  )
  SELECT count(*)::int INTO marked FROM changed;
  RETURN marked;
END $function$;

CREATE OR REPLACE FUNCTION public.trg_conversation_born_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c record;
BEGIN
  -- The advert's row FOR SHARE first: a closer still open is waited for, and what it committed is read (the header).
  IF NEW.advert_kind = 'property' THEN
    PERFORM 1 FROM properties WHERE id = NEW.advert_id FOR SHARE;
  ELSIF NEW.advert_kind = 'listing' THEN
    PERFORM 1 FROM listings WHERE id = NEW.advert_id FOR SHARE;
  ELSIF NEW.advert_kind = 'request' THEN
    PERFORM 1 FROM requests WHERE id = NEW.advert_id FOR SHARE;
  END IF;
  SELECT * INTO c FROM advert_closure(NEW.advert_kind, NEW.advert_id);
  IF c.closed THEN
    -- PT1e: the same pairs as advert_chats_sync: every buyer of a good whose confirmed take it has not been put back on sale since.
    NEW.closed_as := CASE WHEN CASE WHEN NEW.advert_kind = 'listing'
                                    THEN EXISTS (SELECT 1 FROM listing_deals d
                                                  WHERE d.listing_id = NEW.advert_id AND d.state = 'confirmed' AND d.reopened_at IS NULL
                                                    AND least(d.owner_id, d.taker_id) = NEW.party_low
                                                    AND greatest(d.owner_id, d.taker_id) = NEW.party_high)
                                    ELSE NEW.party_low = c.agreed_low AND NEW.party_high = c.agreed_high END
                          THEN 'agreed' ELSE 'readOnly' END;
    NEW.closed_at := coalesce(c.since, now());
  ELSE
    NEW.closed_as := NULL;
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END $function$;

COMMENT ON COLUMN listing_deals.reopened_at IS
  '0447: when the good this confirmed deal was taken from was put back on sale (left deal_status sold). NULL until then, and while it is NULL its two people are agreed: their chat about the good stays open when the good is sold (advert_chats_sync and trg_conversation_born_closed ask whether ANY such deal names a chat''s pair, goods PT1e). The twin of property_deals.reopened_at (0424).';
