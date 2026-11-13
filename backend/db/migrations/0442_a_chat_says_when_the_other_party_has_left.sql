-- منصة مقاولون — 0442: a chat says when the other party has deleted their account (the owner, 13 Nov 2026, item-12 answer 3,
-- first-hand: «just in the chat write this account does not exist»).
--
-- WHY. An account that leaves tells nobody it chatted with (the owner's same answer: no notice), and its threads stay: nothing is
-- erased (17 Sep 2026). Until now the thread said nothing either. The other party's name and picture went blank (0210), and blank
-- alone is not gone, since a live account can have no name; the app then calls it «أحد المستخدمين», and the composer stayed open
-- on a person who will never read it. The app's half is on origin (mokawlon-25, 4593036f): it reads `otherGone`, names the other
-- party «حساب غير موجود» on the card and in the room, says «هذا الحساب غير موجود» where the composer was, and hides the deal strip.
-- It reads only `true`, so it was safe before this.
--
-- WHAT. `chat_threads` carries two more columns, at the end, which is what CREATE OR REPLACE allows: `gone_low` and `gone_high`,
-- true when that party's account is deleted (`deleted_at` set) and false otherwise. A suspended account is not gone: it can come
-- back, and what a suspension shows in a chat waits for the batch that gives account_suspend a route. `chat_threads_open` is
-- restated so its `t.*` takes the two columns up (its column list is fixed when it is created, 0436's note). Both keep
-- `security_invoker`, restated because a CREATE OR REPLACE without it would drop it, and both keep their grants. Nothing else
-- moves: the blanked name and picture are 0210's, the rows are the same rows, and a block still closes the open view.
--
-- WHO READS IT. Only a thread's two parties (`conversations_party`, under the invoker's row security), and only about each other.
-- They are the people the owner asked to be told. The account's own row was already joined (its `deleted_at` decided the blank
-- name), so the view reads no new table and no new column.
--
-- COST. None: the two accounts rows are the ones the view already joins, by primary key.
--
-- core/src/chat.ts serves it as `otherGone` on J1 and J3; core/src/deals.ts offers no deal in a thread whose other party the propose
-- doors would refuse (`account_is_live`, the doors' own question).
CREATE OR REPLACE VIEW chat_threads WITH (security_invoker = true) AS
  SELECT c.id, c.party_low, c.party_high, c.project_summary, c.request_id,
         c.last_message_text, c.last_message_at, c.last_message_sender,
         c.unread_low, c.unread_high, c.created_at,
         -- A deleted party shows blank, as the blanked row used to make it (0210).
         CASE WHEN lo.deleted_at IS NULL THEN lo.name ELSE '' END AS name_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.name ELSE '' END AS name_high,
         CASE WHEN lo.deleted_at IS NULL THEN lo.image_url ELSE '' END AS image_low,
         CASE WHEN hi.deleted_at IS NULL THEN hi.image_url ELSE '' END AS image_high,
         c.advert_kind, c.advert_id,
         -- 0442: that party deleted their account. Blank alone is not gone: a live account can have no name.
         lo.deleted_at IS NOT NULL AS gone_low,
         hi.deleted_at IS NOT NULL AS gone_high
    FROM conversations c
    JOIN accounts lo ON lo.id = c.party_low
    JOIN accounts hi ON hi.id = c.party_high;
CREATE OR REPLACE VIEW chat_threads_open WITH (security_invoker = true) AS
  SELECT t.* FROM chat_threads t
   WHERE NOT blocked_between(t.party_low, t.party_high);
