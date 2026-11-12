-- منصة مقاولون — NOTIFY-ALL, item 12, G1: a deal proposal voided because its ad left the live set tells the person named.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. The owner, 10 Nov 2026: «every single action should send a notification», and 12 Nov: «EVERY ACTION SHOULD PUSH A
-- NOTIFICATION». 0396 chose «void -> NOBODY», and named this change as the way out: «If the owner later wants the person named
-- told, it is one more `system` row from the void trigger, not a type»; 0413 copied the choice for goods. A person asked «هل
-- أخذت هذا العقار؟» (or the goods' question) saw the strip in the chat simply disappear, with nothing in their inbox.
--
-- WHAT IT DOES. trg_properties_void_deals (0396) and trg_listings_void_deals (0413) keep their one UPDATE and gain one INSERT, in ONE
-- statement: the UPDATE is a data-modifying WITH, which runs to its end whatever the INSERT reads (0428's method), so the set voided
-- and the set told are the same set, and in ETL mode, where the INSERT lets nothing through, the proposals are voided all the same.
-- Every proposal the UPDATE voids writes ONE notice to its person named:
--   type    `system`, as the owner's withdrawal (0396, 0413): the question is gone; a fifth deal type would break the agreed four.
--   by      the system (by_system true, no actor). The cause is any of seven (closed, paused, edited back to review, rejected,
--           deleted, the publisher suspended, the publisher deleted), by the publisher, a moderator or the worker; the notice names
--           none of them, so a takedown or a suspension is not disclosed to the person named.
--   opens   'myChats', as the withdrawal: where the question's strip was.
--   words   title «أُلغي طلب التأكيد»; body «لم يعد مطلوبًا منك تأكيد أخذ «…»، لأن الإعلان لم يعد معروضًا.» with the ad's title trimmed
--           to 40, as the withdrawal's. One wording for both boards, as the withdrawal has.
--
-- WHO IS NOT TOLD.
--   a person named whose account is deleted: nobody reads that inbox (0435 voids those proposals when the account leaves).
--   the caller, when the caller is the person named: nobody is told what they did themselves.
--   anyone, in ETL mode (`NOT app_is_etl()`, as every notice writer): the load writes no proposal (transitions.mjs), and a
--     maintenance write in ETL mode is not an action anyone took in the app.
-- A SUSPENDED person named IS told: a suspension ends, and the notice waits in the inbox.
--
-- WHAT IS NOT A VOID, and so writes nothing here.
--   a confirmation: both answer doors write 'confirmed' BEFORE they close or sell the ad (0406, 0413), so the trigger finds nothing
--     open (its test reads the person named's inbox after a «نعم»).
--   a withdrawal: it has its own notice, from its door.
--   leaving BY TIME: no row changes, so no trigger runs; the answer door answers `voided` to the person named, who is the one asking.
--     When the worker then retires such an ad (retire_expired_listings, and retire_expired_properties for a lapsed licence, set
--     is_active false: a row change), a proposal still open is voided at that moment and its person named IS told, here.
--
-- BLOCKS. A by_system notice is not person to person, so a block between the two does not stop it, as with every by_system notice.
-- It names only the ad the person named contacted, which they already know, and nobody who acted.
--
-- COST. One INSERT per voided proposal. At most one proposal is open per ad (property_deals_one_open, listing_deals_one_open), so an
-- ad leaving writes at most one notice, and a publisher who leaves writes one per open proposal on their ads. The account read is
-- by primary key.
--
-- LOCKS. The INSERT's foreign key takes KEY SHARE on the person named's account row. Every account path locks it FOR NO KEY
-- UPDATE (0412), which does not wait for KEY SHARE, so the notice holds nothing up and waits for nothing that holds the ad.
--
-- NOT HERE. The person named LEAVING while a proposal is open: 0435 (account_delete). What a suspension tells: the suspension batch
-- (account_suspend has no route in the API today). The trigger definitions (their WHEN) are unchanged: only the two function bodies.

-- Up Migration

CREATE OR REPLACE FUNCTION trg_properties_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  WITH voided AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE property_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, property_title
  )
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || left(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         'myChats', true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_properties_void_deals() IS
  'S-A (0396): an ad that left the live set voids its open proposal in the same transaction. Fired by properties_void_deals. 0434: the person named is told, one system notice by the system that opens myChats; not a deleted account, not the caller, not in ETL mode.';

CREATE OR REPLACE FUNCTION trg_listings_void_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  WITH voided AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE listing_id = NEW.id AND state = 'proposed'
    RETURNING taker_id, listing_title
  )
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT v.taker_id, 'system', 'أُلغي طلب التأكيد',
         'لم يعد مطلوبًا منك تأكيد أخذ «' || left(v.listing_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',
         'myChats', true
    FROM voided v
    JOIN accounts a ON a.id = v.taker_id
   WHERE a.deleted_at IS NULL
     AND NOT app_is_etl()
     AND v.taker_id IS DISTINCT FROM app_account_id();
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_listings_void_deals() IS
  'S-G1 (0413): a listing that left the live set voids its open proposal in the same transaction. Fired by listings_void_deals. 0434: the person named is told, one system notice by the system that opens myChats; not a deleted account, not the caller, not in ETL mode.';

-- CREATE OR REPLACE keeps the function's grants; restated as installed (0396, 0413): no role but the owner executes either.
REVOKE ALL ON FUNCTION trg_properties_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION trg_listings_void_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
