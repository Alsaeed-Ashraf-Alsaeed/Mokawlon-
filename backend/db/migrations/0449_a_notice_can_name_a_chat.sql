-- منصة مقاولون — a deal's notice opens its chat, step 1 of 2: a notice can name a chat.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation , fo
-- example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so on», and
-- «every notifcation should redirect to the exact location». A deal's notice opened the chats page or the advert, never the chat
-- the deal is in. 0450 points each of them at that chat, by its id: a content target (`target_type` + `target_id`, as a property
-- or a project is one), so the target vocabulary needs the word. This adds it.
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that
-- added it (0446 did the same for 0447): the writers that name it are 0450's, inside function bodies.
--
-- THE WORD IS THE ONE THE APPS ALREADY READ ON A PUSH. A chat message's push carries `targetType` 'chat' and the conversation's id
-- (push_message_job, 0273), and the Dart has declared `NotificationTarget.chat` since Firebase, where it rode on pushes only and no
-- inbox row ever carried it. From 0450 an inbox row carries it too, with the same id.
--
-- WHERE IT GOES: last, as every addition to this type. The six before it are content kinds that also key content_view and
-- slug_resolve; 'chat' is neither, and nothing writes it there: content_view's callers name their kind in code (views.ts's closed
-- map, request-write.ts's literal), slug_resolve's callers a constant per page or H12's map (resolve.ts, which refuses 'chat'), and
-- view_targets, which content_views and content_view_counts reference, holds no 'chat' row.

-- Up Migration

ALTER TYPE notification_target ADD VALUE 'chat';
