-- منصة مقاولون — a reply to a rating opens that rating, step 1 of 2: «a rating I gave» is a place a notice opens.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a banner with reply to this
-- notifcation and when reply push a notifcation to the one who got replied». The person who rated is told of the reply
-- (review_reply, property_review_reply, listing_review_reply), and the tap should open the rating they wrote with the reply
-- under it: the rated person's ratings page, on that rating. That page is not the reader's own and is ONE rating, so a place
-- (`notifications.opens`, 0374) that carries the rating's id, as 'complaint' carries its case's. This adds it; 0460 names it.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction
-- that added it (0446 did the same for 0447, 0449 for 0450, 0451 for 0452): its writers are 0460's, inside function bodies.
--
-- WHERE IT GOES: appended, after `ratings`, the place of the ratings the reader was given; this one is of a rating they gave.
-- The pins that read `ratings` as the last place (0410's, 0446's and 0452's tests, and the app's own pin of core's list,
-- my_ratings_wire_pin_test) now read this after it: the app's pin asks that the last place the server added is one the app
-- names. backend/core/src/notifications.ts holds NOTIFICATION_PLACES equal to this enum, in order (0374's test).
-- An app built before it reads a place it does not know and opens nothing (NotificationTarget's resolver has no branch for it),
-- as 0409 said of `ratings`.

-- Up Migration

ALTER TYPE notification_place ADD VALUE 'ratingGiven' AFTER 'ratings';
