-- منصة مقاولون — closed chats, step 1 of 2: «مغلقة» on the chats page is a place a notice opens.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 13 Nov 2026, first-hand: the chats page has two tabs, «مفتوحة» and «مغلقة», four tabs under each, and a chat is
-- closed when its listing is closed. 0447 tells the people whose chat a listing's close made read-only, and a tap on that notice
-- opens the chats page on «مغلقة»: the reader's own page, with no row id, so a PLACE (`notifications.opens`, 0374). This adds it.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that
-- added it (0377, 0404 and 0409 did the same): the writer that names it is 0447's sync, which reads it inside a function body, when
-- it runs and never when it is created.
--
-- WHERE IT GOES: right after `myChats`, not appended. It is one of the reader's own lists (0377's six), and `ratings` stays the last
-- place (0410's test, «`ratings` is the last place, after the reader's own lists», and the app's own pin of core's list, which reads
-- `ratings` as the last the server added). backend/core/src/notifications.ts holds NOTIFICATION_PLACES equal to this enum, in order
-- (0374's test), and the site's PLACE_MINE names its page (/me/chats, until the site's closed tab exists). An app built before it
-- reads a place it does not know and opens nothing (`NotificationTarget.opens`), as 0409 said of `ratings`.

-- Up Migration

ALTER TYPE notification_place ADD VALUE 'myClosedChats' AFTER 'myChats';
