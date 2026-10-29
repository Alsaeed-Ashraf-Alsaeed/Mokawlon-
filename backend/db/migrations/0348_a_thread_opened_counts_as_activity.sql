-- منصة مقاولون — a thread opened and not yet written in is placed by when it was opened, as Firebase places it (J1).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- J1 (core's myThreads) ordered `last_message_at DESC NULLS LAST, id DESC`, so a thread nobody had written in was
-- below every written one, however new. On Firebase it is not: both clients write `lastMessageAt` when they OPEN a
-- thread (StartChatButtonLive.tsx, chat_firestore.dart's openThread) and the inbox orders by it (webapp/spec/chat.md
-- §4.1, §4.2), so a thread just opened from a contractor's page is at the top of المحادثات. The app's chat port for
-- the API build places a thread with no message by its `createdAt` and sorts the list itself, so the server's order
-- and the screen's disagreed, and the list moved under the person when a page was patched in (the phone lane's
-- reviewer, E5).
--
-- J1 now orders by `coalesce(last_message_at, created_at) DESC, id DESC`: the last message's time, else the time the
-- thread was opened. `created_at` is NOT NULL, so the key never is, and the keyset loses its two NULL arms. A
-- migrated thread's `created_at` is Firestore's `lastMessageAt` (load/chats.mjs), so a migrated thread nobody wrote
-- in keeps Firebase's place; one whose `lastMessageAt` did not parse is at the loader's stand-in, 1 January 2000, at
-- the end of the list with every other undated one, in id order.
--
-- THE TWO INDEXES ARE J1'S, and they are rebuilt on its key: the party, then the time J1 orders by, then the id, in
-- J1's direction. They were `(party, last_message_at DESC, id)`, which matched J1's order in no column but the
-- first: DESC is NULLS FIRST, and the id ascended where J1's descends.
--
-- WHAT THE PLAN DOES WITH THEM, measured on 29 Oct 2026 (20,000 accounts, 53,391 threads, one account in 3,000 of
-- them, a tenth never written; J1's first page as that account, as the app role): the policy's
-- `app_account_id() IN (party_low, party_high)` is an OR, so the planner reads the caller's threads as a bitmap over
-- the two indexes' leading columns and sorts the page — 3,000 rows read for 21: 22,855 buffers, 33.1 ms, where the
-- old order on the old indexes took the same plan, 22,586 buffers and 28.6 ms. No index order serves an OR, before
-- or after. One party alone, read through `chat_threads`, walks the new index in J1's order and stops at the page
-- (153 buffers, 0.36 ms); through `chat_threads_open`, the blocked-pair filter at the planner's estimate of an
-- account's threads (the average, a few) makes the sort the cheaper plan, which it is for a few. So a caller with
-- thousands of threads reads them all on every page, here and before: outstanding, not changed here. The order's
-- columns stay on J1's key rather than coming off: the index is as wide as before, and a J1 read one side at a time
-- is the shape that would walk it. The leading columns are also the indexes of the two foreign keys.
--
-- Every database today is built from empty, so the rebuild meets no rows.

-- J1: my threads, newest activity first (core/src/chat.ts, myThreads), on each of the two sides a caller can be.
DROP INDEX conversations_of_low;
CREATE INDEX conversations_of_low ON conversations (party_low, coalesce(last_message_at, created_at) DESC, id DESC);

DROP INDEX conversations_of_high;
CREATE INDEX conversations_of_high ON conversations (party_high, coalesce(last_message_at, created_at) DESC, id DESC);
