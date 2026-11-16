-- 0463: the rating walk's chat finding (the owner, 16 Nov 2026, first-hand: «do a full rating logic sensrio and everything the ui to
-- check the the whole rating system end to end is perfect»; walk: .git/mokawlon-2a/rating/e2e/ui/, shot F2).
--
-- THE PAIR WHO AGREED READ THEIR CHAT AS CLOSED. The demo seed wrote each chat BEFORE its deal: conversations_born_closed (0447)
-- marked the chat from advert_closure as it was inserted, read an ad already closed with no confirmed deal yet, and marked the
-- pair who then agreed `readOnly` — «تم إغلاق هذا الإعلان», no box to write in, and no «قيّم» on the deal strip, while the banner
-- and the door (canRate) asked for the rating. The seed now marks its chats after its deals (seed.mjs); this re-runs 0447's own
-- backfill once, so a database seeded before that (the shared server's, 14 Nov) reads every advert chat from the truth again.
--
-- Through the sync itself, so a re-marked row is a door's row: telling nobody (p_tell false), as the backfill told nobody. Idempotent:
-- a chat already right is left as it is.
SELECT advert_chats_sync(a.advert_kind, a.advert_id, false)
  FROM (SELECT DISTINCT advert_kind, advert_id FROM conversations
         WHERE advert_kind IN ('property', 'listing', 'request')) a;
