-- منصة مقاولون — M1 (NOTIFY-ALL), step 1 of 1: the notification type every notice a moderator's decision causes will speak with.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 11 Nov 2026 (relayed to the app lane): «make them always show». A notice a moderator's decision causes — a report closed or
-- put back, a review taken down or returned, an advert or a project turned down or approved, an account suspended or restored — must
-- not be hideable by the «updates of your work» switch, and that switch is per TYPE (channelFor in the app, the `muted=` list of the
-- badge and the inbox): those notices were `system` or `requestUpdate`, which a person may mute. So they get a type of their own and
-- the app gives it a channel that is fixed ON, as it does for messages; old rows keep the types they were written with.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that
-- added it (0395 and 0377 did the same): the writers that switch to it are later migrations, which name it inside function bodies,
-- read when they run and never when they are created.
--
-- It is appended LAST, after propertyRated: backend/db/test/0015_enums.test.mjs holds the Dart enum's values AND ORDER equal to this
-- one, and backend/core/src/notifications.ts holds NOTIFICATION_TYPES equal to it. Server-only, like the deal types: nothing on
-- Firestore creates it, so firestore.rules' client-write allowlist does NOT carry it (the same pin holds that).
-- Wire name `moderation`. The app's channel for it is «قرارات الإدارة» and has no switch.

-- Up Migration

ALTER TYPE notification_type ADD VALUE 'moderation';
