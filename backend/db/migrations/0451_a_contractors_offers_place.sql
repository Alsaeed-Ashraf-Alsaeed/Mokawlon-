-- منصة مقاولون — every notice opens its exact place, step 1 of 2: «عروضي», a contractor's own quotes, is a place a notice opens.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation , fo
-- example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so on», and
-- «every notifcation should redirect to the exact location». Several notices to a contractor are about their quote on a project
-- that can no longer be opened (hidden by its customer's suspension, closed by the customer's deletion, withdrawn by the customer,
-- taken down by a moderator), and so opened nothing: no place listed a contractor's quotes. «عروضي» does (the app's my_offers_page,
-- GET /api/v1/me/offers, core's myOffers), and it lists EVERY quote the contractor filed, its project gone or not (`request: null`).
-- It is the reader's own page, with no row id, so a PLACE (`notifications.opens`, 0374). This adds it; 0452 names it.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that
-- added it (0446 did the same for 0447, 0449 for 0450): the writers that name it are 0452's, inside function bodies.
--
-- WHERE IT GOES: right after `myClosedChats`, the last of the reader's own lists (0377's six and 0446's), not appended: `ratings`
-- stays the last place (0410's test, and the app's own pin of core's list, my_ratings_wire_pin_test, which reads `ratings` as the
-- last the server added). backend/core/src/notifications.ts holds NOTIFICATION_PLACES equal to this enum, in order (0374's test).
-- An app built before it reads a place it does not know and opens nothing (`NotificationTarget.opens`), as 0409 said of `ratings`.

-- Up Migration

ALTER TYPE notification_place ADD VALUE 'myOffers' AFTER 'myClosedChats';
