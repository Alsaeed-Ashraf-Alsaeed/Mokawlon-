-- منصة مقاولون — S-R, step 1 of 2: the ratings page is a place a notice opens.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 12 Nov 2026: «when one party accepts and rates, the other party gets a notification; when the party that got rated presses
-- it, it redirects them to a ratings page that has everything, all the rating types: projects, properties and goods; this should also
-- open when the user presses the rating card in their profile page». The page is the caller's own (GET /api/v1/me/ratings), so it has
-- no row id, and a notice about no one row opens a PLACE (`notifications.opens`, 0374): this adds the place `ratings`.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that
-- added it (0377 and 0404 did the same): the writers that switch to it are 0410's, which name it inside function bodies, read when
-- they run and never when they are created.
--
-- It is appended LAST, after myChats: backend/core/src/notifications.ts holds NOTIFICATION_PLACES equal to this enum, in order (0374's
-- test). The apps read the name as `targetType`, with `targetId` null; an app built before it reads a place it does not know and opens
-- nothing, which is what `NotificationTarget.opens` answers for any unknown place (no crash, no wrong page).

-- Up Migration

ALTER TYPE notification_place ADD VALUE 'ratings';
