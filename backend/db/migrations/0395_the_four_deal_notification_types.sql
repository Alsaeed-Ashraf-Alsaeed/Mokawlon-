-- منصة مقاولون — S-A (the property deal), step 1 of 2: the four notification types the deal speaks with.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 10 Nov 2026: a publisher says «تم الاتفاق مع فلان»; the person named says «نعم، أخذت العقار», which closes the ad and
-- opens one rating of the publisher. contract-deal-rating-profile.md v2.2 is the design; the tables, the doors and the trigger
-- are 0396. THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the
-- transaction that added it (0377 did the same for notification_place): the doors in 0396 name these values inside function
-- bodies, which Postgres reads when they run, never when they are created.
--
-- The four, appended after the thirteen 0015 made, in the order the apps declare them (the pin is
-- backend/db/test/0015_enums.test.mjs and the lists it is held equal to):
--   dealProposed   the PUBLISHER proposed «تم الاتفاق مع فلان»; the person named is asked. To the person named.
--   dealConfirmed  the person named said yes: the ad is closed and the publisher may be rated. To the publisher.
--   dealDeclined   the person named said no: the ad stands. To the publisher.
--   propertyRated  the person named rated the publisher (S-B, a later push; the value ships with the other three so the
--                  clients learn the set once, and a client that does not know a type draws a generic notice).
-- No new mute switch. The apps route them onto the switches that exist: dealProposed rides the one that cannot be turned off (a
-- person is waiting on the answer), dealConfirmed and dealDeclined ride «updates of your work», propertyRated rides «ratings».

-- Up Migration

ALTER TYPE notification_type ADD VALUE 'dealProposed';
ALTER TYPE notification_type ADD VALUE 'dealConfirmed';
ALTER TYPE notification_type ADD VALUE 'dealDeclined';
ALTER TYPE notification_type ADD VALUE 'propertyRated';
