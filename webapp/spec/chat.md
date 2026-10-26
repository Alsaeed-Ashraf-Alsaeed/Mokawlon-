# Chat threads and messaging — behavioural specification

Reverse-engineered from the Flutter app at `mobile-app/` and the Cloud Functions
at `backend/functions/`, for a 1:1 rebuild in Next.js/React.

Everything below was read from source. Anything not verified is in
[Open questions](#open-questions) rather than asserted.

Primary sources:

| Concern | File |
| --- | --- |
| Thread list screen | `mobile-app/lib/ui/pages/chats_page.dart` (401 lines) |
| Conversation screen | `mobile-app/lib/ui/pages/chat_room_page.dart` (622 lines) |
| State machine | `mobile-app/lib/logic/chat_cubit/chat_cubit.dart` (365), `chat_states.dart` (59) |
| Data access | `mobile-app/lib/data/web_services/users_firestore/chat_firestore.dart` (246) |
| Models | `mobile-app/lib/data/models/chat_message_model.dart` (77), `chat_thread_model.dart` (117) |
| Entry points | `mobile-app/lib/ui/widgets/applications_section.dart` (chat opens at :512 and :566), `mobile-app/lib/logic/push/push_service.dart` (`_handleTap` :344, `_openChat` :419-:452) |
| Push fan-out | `backend/functions/index.js` → `exports.onChatMessageCreated` (:1324-:1382), `pushToUser` (:620), `hasBlocked` (:593) |
| Blocking | `mobile-app/lib/logic/moderation/blocked_users.dart`, `moderation_firestore.dart`, `ui/widgets/moderation/moderation_menu.dart`, `report_sheet.dart` |
| Word filter | `mobile-app/lib/logic/moderation/content_filter.dart` |
| Photo upload | `mobile-app/lib/data/web_services/users_firestore/firebase_storage.dart`, `lib/data/images/image_variants.dart` |
| Rules | `firestore.rules` (deployed, lines 877-905), `firestore.rules.next` (staged, lines 1086-1118), `storage.rules` |
| Index | `firestore.indexes.json` (first entry) |
| Tests | `mobile-app/test/chat_test.dart` |

## Design tokens used throughout

`flutter_screenutil` is initialised with `designSize: Size(400, 800)`
(`main.dart:149`). Suffixes on numbers mean:

* `.w` → `value * viewportWidth / 400`
* `.h` → `value * viewportHeight / 800`
* `.r` → `value * min(viewportWidth/400, viewportHeight/800)`

For the web rebuild treat every number below as **CSS px at a 400px-wide
viewport** and scale as you see fit; the phone app has no breakpoints at all.

Colours (`lib/styles/my_style.dart`, `lib/styles/app_theme.dart`):

| Token | Value |
| --- | --- |
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187, 222, 192)` = `#BBDEC0` |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48, 101, 67)` = `#306543` |
| `AppTheme.surface`, `AppTheme.card` | `#FFFFFF` |
| `AppTheme.textPrimary` (`Colors.black87`) | `rgba(0,0,0,0.867)` = `#000000DD` |
| `AppTheme.textSecondary` (`Colors.black54`) | `rgba(0,0,0,0.541)` |
| `AppTheme.textFaint` (`Colors.black38`) | `rgba(0,0,0,0.380)` |
| Incoming bubble fill | `#F1F3F2` (`chat_room_page.dart:332`) |
| `Colors.black45` (message timestamp, incoming) | `rgba(0,0,0,0.451)` |
| `Colors.white70` (message timestamp, mine) | `rgba(255,255,255,0.702)` |
| `Colors.red[700]` (footer error text) | `#D32F2F` |
| `Colors.red[300]` (full-page error icon) | `#E57373` |
| `AppTheme.shadow` | two stops: `0 1px 2px rgba(0,0,0,0.05)`, `0 5px 14px rgba(0,0,0,0.07)` |

`MyStyles.textsmall` = `font-size: 15.r; color: white` — every call site
overrides the colour with `.copyWith`.

The whole app is `locale: Locale('ar')` with RTL directionality set on
`MaterialApp` (`main.dart:194-200`). All layout below is **RTL**: "start" = right,
"end" = left.

---

## 1. Screens and entry points

### 1.1 `ChatsPage` — المحادثات (the inbox)

`lib/ui/pages/chats_page.dart`. Props: `myPhone: String`, `asTab: bool = false`.

Two presentations of the same body:

* **`asTab: true`** — the only way it is actually reached in the shipped app.
  Rendered as tab 4 of the bottom `NavigationBar` in `HomePage`
  (`home_page.dart:186-193`), label `المحادثات`, icon `chat_bubble_outline`
  (selected: `chat_bubble`). The tab is **hidden for guests**
  (`if (!isGuestUser)`, `home_page.dart:186`). Renders a white
  `Container` + `SafeArea(bottom: false)` with a hand-rolled header:
  `Text('المحادثات')` at `font-size: 20.r; font-weight: bold; color: textPrimary`,
  padding `14.h 18.w 6.h 18.w` (TRBL as `fromLTRB(18.w, 14.h, 18.w, 6.h)`).
* **`asTab: false`** — a full `Scaffold` with `AppTheme.appBar(context, 'المحادثات')`:
  white background, `elevation: 0`, centred title at `17.r` bold `textPrimary`,
  back arrow (`Icons.arrow_back`, `22.r`, `textPrimary`) shown only when the
  navigator can pop. **No call site in `lib/` uses this branch** — it is dead
  in the current build but the code exists.

The chats tab carries **no unread badge** on the navigation bar. Verified by
grepping every `unread` reference in `lib/` — the only consumers are
`chats_page.dart` and the thread model.

### 1.2 `ChatRoomPage` — one conversation

`lib/ui/pages/chat_room_page.dart`. Props: `chatId`, `myPhone`, `otherPhone`,
`otherName` — all `String`, all required. It is handed strings only; it never
loads a user document, which is why the header shows an initial rather than an
avatar photo (`chat_room_page.dart:213-216`).

Three ways in, all `Navigator.push(MaterialPageRoute(...))` wrapping the page in
`BlocProvider<ChatCubit>.value` so the app-wide cubit is reused:

1. **Tapping a row in `ChatsPage`** (`chats_page.dart:63-81`).
2. **From the applications section of a project** — `applications_section.dart`:
   * `_approve()` at `:485-:544`: after the customer accepts a contractor's
     offer, `ChatFirestore().openThread(...)` then push the room.
   * `_message()` at `:557-:592`: the `مراسلة` button on a *pending* offer, and
     the `فتح المحادثة` button on the *approved* offer
     (`applications_section.dart:1292-1321`). Same deterministic id, so asking a
     question before hiring and hiring later land in one thread.
3. **A push notification tap** — `push_service.dart:_handleTap` at `:344-:363`
   routes `targetType == 'chat'` to `_openChat` at `:419-:452`.

There is **no way for a contractor to start a conversation**, and no way to
message anyone from a profile page. Grep for `مراسلة` in `lib/` returns exactly
one button, on the customer's own project. This is deliberate: see the comment
at `applications_section.dart:546-556` — the customer's number is never exposed
and only the customer initiates.

### 1.3 Sub-surfaces opened from the room

* **Photo source sheet** — `showModalBottomSheet` from `_sendPhoto()`
  (`chat_room_page.dart:138-166`).
* **Full-screen photo viewer** — `SitePhotoViewer.open(context, urls: [imageUrl])`
  (`chat_room_page.dart:357-360`), defined at
  `lib/ui/widgets/request/site_photos.dart:437`.
* **Moderation overflow (⋮)** — `ModerationMenu` in the app bar
  (`chat_room_page.dart:233-242`), which opens the report sheet
  (`report_sheet.dart`) and/or the block confirmation dialog
  (`report_sheet.dart:266-303`).

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Open the inbox

1. User taps the المحادثات tab. `HomePage` builds the tab lazily
   (`IndexedStack` + `visitedTabs`, `home_page.dart:344-360`) so the page is
   constructed on first visit only; on later visits the widget is retained and
   `initState` does **not** re-run.
2. `_ChatsPageState.initState` (`chats_page.dart:37-43`) reads the app-wide
   `ChatCubit` from the provider and calls
   `loadThreads(myPhone, reset: true)`.
3. Cubit emits `ChatThreadsState(threads: [], loading: true)`. The page renders
   `SkeletonList(count: 6, itemHeight: 84.h, padding: 8.h/12.w)`.
4. Firestore query runs (see §4.1). On success the cubit emits
   `ChatThreadsState(threads: […], completed: hasMore == false)`.
5. Branches:
   * **Threads present** → render the list (§7.1 for the entrance stagger).
   * **`state.isEmpty`** (`threads.isEmpty && !loading && !hasError`) →
     `AppEmptyState(icon: chat_bubble_outline, title: 'لا توجد محادثات',
     message: 'ستظهر هنا محادثاتك مع المقاولين والعملاء بعد أول رسالة.')`.
   * **`state.hasError && threads.isEmpty`** → the full-page error view: a
     `cloud_off` icon at `40.r` in `#E57373`, the message in `black87`, and an
     `ElevatedButton` (background `#306543`) labelled `إعادة المحاولة` which
     calls `loadThreads(myPhone, reset: true)`.

### Journey 2 — Paginate the inbox

1. `_onScroll` (`chats_page.dart:53-61`) fires on every scroll frame. When
   `position.pixels >= maxScrollExtent - viewportDimension` (roughly one
   viewport from the bottom) it calls `loadThreads(myPhone)` — no reset.
2. If a load is already running and `reset == false`, the call returns
   immediately (`chat_cubit.dart:63-70`). Scroll spam is free to drop.
3. If `_threadsCompleted` is already true the call returns without emitting
   (`chat_cubit.dart:81`) — the footer stays in its "that's everything" state.
4. Otherwise the cubit emits `loadingMore: true` (because `_threads` is
   non-empty), the footer renders a 20.r `CircularProgressIndicator`
   (`strokeWidth: 2`, colour `#306543`), the next page is appended and a plain
   state is emitted.
5. If the page fetch throws, the cubit emits `error:` and the footer switches to
   the inline error: the message in `#D32F2F` plus a `TextButton` labelled
   `إعادة المحاولة` (colour `#306543`) wired to `loadThreads(myPhone)` —
   note: **without** reset, so it resumes from the existing cursor.
6. When neither loading nor erroring, the footer is a `SizedBox(height: 12.h)`.

### Journey 3 — Pull to refresh

1. `RefreshIndicator(color: accent)` wraps the `ListView`
   (`chats_page.dart:156-158`); `onRefresh` calls
   `loadThreads(myPhone, reset: true)`.
2. A reset **waits out** any in-flight load rather than returning:
   `while (_threadsLoad != null) { await _threadsLoad!.future; }`
   (`chat_cubit.dart:71-73`). This is load-bearing — the comment at
   `chat_cubit.dart:64-69` records that returning early made pull-to-refresh and
   the walk back from a read room into silent no-ops, leaving stale unread
   badges.
3. The reset clears `_threads`, `_threadCursor` and `_threadsCompleted`, then
   fetches page 1 again.

### Journey 4 — Open a thread from the inbox

1. Tap a row → `_open(thread)` (`chats_page.dart:63-81`).
2. `other = thread.otherParticipant(myPhone)`; `otherName = thread.otherName(myPhone)`
   (falls back to the raw phone number when `participantNames` has no entry —
   `chat_thread_model.dart:80-84`).
3. Push `ChatRoomPage` with the same `ChatCubit` instance.
4. **On return** (`await` resolves), if still mounted, call
   `loadThreads(myPhone, reset: true)` — unread counts and previews changed
   while inside the room.

### Journey 5 — Read a conversation

1. `_ChatRoomPageState.initState` (`chat_room_page.dart:63-72`):
   * `_cubit.watchRoom(chatId)` — attaches the live listener.
   * `_cubit.markRead(chatId, myPhone)` — clears my badge immediately.
   * `_roomSub = _cubit.stream.listen(_markIncomingRead)` — keeps clearing it
     while the room is open.
   * Scroll listener and composer listener attached.
2. `watchRoom` (`chat_cubit.dart:161-203`) resets `_older`, `_recent`,
   `_reachedStart`, `_uploadingImage`, cancels any previous subscription and
   emits `ChatRoomState(messages: [], loading: true)`.
3. While `loading && messages.isEmpty`, the page renders `_MessageSkeleton`
   (§7.4).
4. First snapshot arrives (newest-first, 25 docs max). The cubit reverses it to
   oldest-first, stores it in `_recent`, and emits.
5. Branches:
   * **`messages.isEmpty && !uploadingImage`** →
     `AppEmptyState(icon: forum_outlined, title: 'ابدأ المحادثة برسالة',
     message: 'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.')`.
     Explicitly *not* shown while a photo is uploading
     (`chat_room_page.dart:257-262`) — the first message in a thread can be an
     image, and showing "start the conversation" over a running upload reads as
     the upload being lost.
   * **Otherwise** → the reversed message list.
6. Every emission passes through `_markIncomingRead`
   (`chat_room_page.dart:74-81`): if the newest message is **not** mine and its
   id differs from `_lastMarkedMessageId`, record the id and fire another
   `markRead`. This is what stops a live-read message re-badging the thread the
   moment you walk back (see the comment at `chat_room_page.dart:51-57`).

### Journey 6 — Scroll back through history

1. The list is `reverse: true`, so "max scroll extent" is the **oldest** end.
2. `_onScroll` (`chat_room_page.dart:103-109`): when
   `position.pixels >= maxScrollExtent - 200` call `_cubit.loadOlder()`.
3. `loadOlder` (`chat_cubit.dart:208-240`) returns immediately when there is no
   open chat, a load is running, or `_reachedStart` is set, or the current
   message list is empty.
4. It sets `_loadingOlder`, emits `loadingOlder: true` (which renders a spinner
   at the oldest end of the list — a 20.r indicator, `strokeWidth: 2`, colour
   `#306543`, padding `12.r`).
5. It resolves a cursor: `messageSnapshot(chatId, current.first.id)` — a direct
   `get()` on the oldest displayed message.
   * **If that document no longer exists** (`anchor == null`) → set
     `_reachedStart = true` and emit. Scroll-back is over.
6. `fetchOlderMessages(chatId, before: anchor)` returns up to 25 docs
   newest-first; they are reversed and `insertAll(0, …)` into `_older`.
7. `_reachedStart = !page.hasMore` (a short page proves the end).
8. On throw → `_emitRoom(error: …)`; `_loadingOlder` is cleared either way.

### Journey 7 — Send a text message

1. User types. `_onComposerChanged` (`chat_room_page.dart:83-87`) toggles
   `_canSend` on `text.trim().isNotEmpty`, and only calls `setState` when the
   boolean actually flips.
2. Send is triggered by the circular send button, or by the keyboard's
   `TextInputAction.send` (`onSubmitted`).
3. `_send()` (`chat_room_page.dart:111-133`):
   * `text = _composer.text.trim()`; if empty, return.
   * **Clear the composer immediately** (optimistic).
   * `await _cubit.send(...)`.
4. `ChatCubit.send` (`chat_cubit.dart:242-273`):
   * `if (text.trim().isEmpty) return false`.
   * Run `ContentFilter.rejectionReason(text)`. On a hit, emit
     `_emitRoom(error: reason)` and return `false` — nothing is written.
   * Emit `sending: true`.
   * `ChatFirestore.sendMessage(...)` (one batch, §4.4).
   * Emit plain state, return `true`.
   * On throw, emit `error: _describe(error)`, return `false`.
5. Back in `_send`, when `ok == false`:
   * If the composer is *still empty*, restore the original text
     (`if (_composer.text.trim().isEmpty) _composer.text = text;`). If the user
     typed something new during the await, the new text wins — restoring would
     silently destroy it (`chat_room_page.dart:125-128`).
   * Show a `SnackBar`: `تعذر إرسال الرسالة، حاول مرة أخرى`.
6. The message reaches the UI **only via the live listener** — there is no local
   optimistic bubble for text.

### Journey 8 — Send a photo

1. Tap the `add_a_photo_outlined` button. It is disabled (`onPressed: null`,
   icon colour `Colors.black26`) while `state.uploadingImage` is true
   (`chat_room_page.dart:419-433`).
2. A bottom sheet offers two rows (`chat_room_page.dart:139-166`):
   * `التقط صورة` — `Icons.photo_camera_outlined`, accent, `22.r` → `ImageSource.camera`
   * `اختر من المعرض` — `Icons.photo_library_outlined`, accent, `22.r` → `ImageSource.gallery`
   Sheet is white, top corners `18.r`, wrapped in `SafeArea`, with `8.h` spacers
   top and bottom. Dismissing returns `null` and aborts.
3. `ImagePicker().pickImage(source: source)`. On throw, `SnackBar`:
   * camera → `تعذر فتح الكاميرا`
   * gallery → `تعذر فتح معرض الصور`
   Cancelling the picker returns `null` and aborts silently.
4. `_cubit.sendImage(chatId, senderPhone, recipientPhone, file)`
   (`chat_cubit.dart:284-313`):
   * `if (_uploadingImage) return false` — one photo at a time.
   * Set `_uploadingImage = true` and emit. The room renders
     `_UploadingImageBubble` at index 0 of the reversed list, i.e. the newest
     end (§7.5).
   * `await _storage.uploadImage(file, file.path.split('/').last)` — compresses
     and uploads (§5.3), returns the full-size **download URL**.
   * `await _firestore.sendMessage(..., text: '', imageUrl: url)`.
   * Clear `_uploadingImage`, emit, return `true`.
   * On throw: clear `_uploadingImage`, emit `error:`, return `false`.
5. On `false`, `SnackBar`: `تعذر إرسال الصورة، حاول مرة أخرى`.
6. **No `ContentFilter` runs on an image** — the filter reads text and there is
   none (`chat_cubit.dart:281-283`). Abuse via images goes through
   report/block.
7. A photo message can carry a caption in the data model, but the UI has no way
   to attach one: `sendImage` always passes `text: ''`. The bubble renderer and
   the thread preview both handle the caption case anyway
   (`chat_firestore.dart:219-221`, `chat_room_page.dart:376-389`).

### Journey 9 — Tap a photo in a message

`GestureDetector` → `SitePhotoViewer.open(context, urls: [message.imageUrl])`.
A fullscreen `PageRouteBuilder` (`opaque: false`, `barrierColor: Colors.black`,
in `AppMotion.medium` = 260ms, out `AppMotion.fast` = 140ms, `FadeTransition`).
Inside: black `Scaffold`, `InteractiveViewer(minScale: 1, maxScale: 4)`,
`RemoteImage(fit: BoxFit.contain)` sized to the screen, and a circular
`Colors.black54` close button (`Icons.close`, `20.r` white) positioned
`top: safeAreaTop + 8`, `start: 8`. The `n / total` pill is only drawn when
`urls.length > 1`, so chat never shows it.

### Journey 10 — Open a chat from a push notification

1. FCM payload (`backend/functions/index.js:1372-1379`) carries
   `{type: 'newMessage', targetType: 'chat', targetId: <chatId>,
   senderPhone, senderName}`, plus `notification: {title, body}`.
2. **App in foreground:** `_handleForeground` (`push_service.dart:300-336`).
   * `NotificationPrefs.instance.allows(type)` is consulted, but
     `NotificationChannel.messages` has `canMute == false`
     (`notification_prefs.dart:65`), so a chat push is **never** suppressed.
   * If `AppVersionGate.current.mustUpdate` the push is discarded entirely.
   * On iOS the OS draws its own banner (`_systemDrawsForegroundBanner` is
     `Platform.isIOS`) and nothing in-app is drawn. On Android, `PushBanner.show`
     draws an in-app heads-up (§7.7).
3. **Tap** → `_handleTap` (`push_service.dart:344-386`) → since
   `targetType == 'chat'` and `targetId` is non-empty, `_openChat`
   (`push_service.dart:419-452`):
   * `myPhone = PushService._phone` (set by `bind()`), `otherPhone = data['senderPhone']`.
   * **If either is empty**, fall back to opening the notifications inbox.
   * `otherName = data['senderName']`, falling back to `otherPhone` when empty.
   * Push `ChatRoomPage` with those four values.
4. **App launched from terminated by a tap:** `getInitialMessage` is read during
   `PushService.initialize()` (before `runApp`) and *parked* in `_launchMessage`;
   `SplashPage` spends it via `routeLaunchTap(phone:)` once a screen exists
   (`push_service.dart:148-171`). A guest / signed-out launch discards it.

### Journey 11 — Report the other party

1. ⋮ in the app bar → `ModerationMenu`. Two items
   (`moderation_menu.dart:61-90`):
   * `الإبلاغ عن محادثة` — `Icons.flag_outlined`, `18.r`, `black87`.
     (The label is `'الإبلاغ عن ${kind.label}'`; `ReportedContentKind.chatMessage.label`
     is `'محادثة'` — `content_report_model.dart:108-109`.)
   * `حظر هذا الحساب` — `Icons.block`, `18.r`, red.
   Tooltip on the button itself: `خيارات`.
2. Report → `showReportSheet(...)` with:
   * `reportedPhone: otherPhone`
   * `kind: ReportedContentKind.chatMessage`
   * `contentId: chatId`
   * `contentSummary: 'محادثة مع ${otherName}'` (P-22b; it named both phones before, the reporter's own included)
     (`chat_room_page.dart:240`)
3. The sheet (`report_sheet.dart`): drag handle, title `الإبلاغ عن محادثة`
   (`19.r` bold black), the SLA line
   `نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.`
   (`13.r`, `black54`), a radio group over `ReportReason` (default
   `ReportReason.offensive`), a 3-line details field capped at 500 chars with
   hint `تفاصيل إضافية (اختياري)`, and a 44.h submit button `إرسال البلاغ`
   (background `#306543`, radius `10.r`) that shows a 20.r white spinner while
   sending. Cancel: `إلغاء` in `black54`.
4. On write failure the sheet **stays open** and shows
   `تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى` in red at `13.r`.
5. On success the sheet pops `true`, a green top toast (4s) reads
   `تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة`, and the block dialog is then
   **offered** (not forced) — `moderation_menu.dart:117-125`.

### Journey 12 — Block the other party

1. ⋮ → `حظر هذا الحساب`, or accepting the follow-up offer after a report.
2. `confirmBlock` dialog (`report_sheet.dart:266-303`), forced RTL:
   * Title: `حظر {otherName}` (18.r, black)
   * Body: `لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.` (14.r, black87)
   * Actions: `إلغاء` (black54) → false, `حظر` (red) → true
3. `_applyBlock` (`moderation_menu.dart`), on the Firebase build. On the API build (P-22a) the
   menu offers a block only for an author named by an account id (`_canBlock`: `isApiId(authorPhone)`),
   because that build's list is the server's (M1–M3, by account); the room's other party is still a
   Firestore phone, so the room offers a report and no block there:
   * `BlockedUsers.instance.block(otherPhone, ownerPhone: userPhone ?? '')`
     — writes the local set first, persists to `SharedPreferences`, calls
     `notifyListeners()`, then best-effort mirrors to
     `users/{owner}/blocked/{blocked}`.
   * `usersCubit.purgeBlockedFromLoadedLists()`
   * Green top toast `تم حظر {otherName}` (4s)
   * `onBlocked?.call()` → in the chat room this is
     `Navigator.of(context).maybePop()` (`chat_room_page.dart:241`), so the room
     closes.
4. `ChatCubit` subscribes to `BlockedUsers` in its constructor
   (`chat_cubit.dart:20`). `_onBlockListChanged` re-emits the thread list with
   the new filter, so the blocked conversation disappears from the inbox behind
   the popping room without any refetch (`chat_cubit.dart:109-111`).
5. **Messages inside an already-open room are not filtered.** Blocking is
   enforced by (a) hiding the thread from the inbox and (b) suppressing the
   push server-side. Nothing hides an individual message.

### Journey 13 — The thread is created

`ChatFirestore.openThread` (`chat_firestore.dart:62-89`) is called only from
`applications_section.dart:512` and `:566`, both on the **customer's** side.

1. `chatId = ChatThreadModel.idFor(myPhone, otherPhone)`.
2. A Firestore **transaction**: `tx.get(ref)`; if it exists, return without
   writing. Otherwise `tx.set(...)` the full seed document (§4.2).
   The transaction is load-bearing — a plain get-then-set let two racing openers
   each see "no document" and the second `set` wiped whatever `lastMessage*` and
   `unread` a message sent in between had written (`chat_firestore.dart:48-53`).
3. `projectSummary` is written **only at creation** and never updated on a later
   `openThread` for the same pair (`chat_firestore.dart:55-61`,
   `chat_thread_model.dart:37-52`). It is the label for how the conversation
   began, not a live link.
4. The label itself is `_projectLabel`
   (`applications_section.dart:120-124`): the project's `serviceDetails`,
   trimmed, all whitespace runs collapsed to single spaces, and truncated to
   80 characters with a literal `...` appended when longer.
5. `ChatCubit.openThread` (`chat_cubit.dart:146-158`) exists but **has no
   callers** and does not forward `projectSummary`. Dead code; do not port it.

### Journey 14 — Approve an offer (the original door to chat)

`applications_section.dart:_approve` at `:485`:

1. Confirmation `AlertDialog` (RTL) titled `قبول المقاول`, body assembled from:
   * `سيتم قبول عرض {name} بمبلغ {price}، وفتح محادثة بينكما.` (or without the
     price when the offer has none)
   * `سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة.` when
     other pending offers exist
   * `هل تريد المتابعة؟`
   Actions `إلغاء` / `قبول`.
2. `approveApplicationFromCubit(...)`. On throw → `SnackBar`
   `تعذر قبول الطلب، حاول مرة أخرى` and stop; **no chat is opened**.
3. Then `openThread(...)` and push the room. If *that* throws, the SnackBar is
   deliberately different — the hire has already landed:
   `تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات`
   (`applications_section.dart:536-542`).
4. `_message()` on a non-approved offer has no such distinction; its failure
   message is `تعذر فتح المحادثة، حاول مرة أخرى`.

---

## 3. State model (cubit/bloc states and every transition)

One cubit, `ChatCubit extends Cubit<ChatStates>`, **provided app-wide** in
`main.dart:155` and shared by the inbox and every open room. There is exactly
one instance for the app's lifetime.

### 3.1 States

```
abstract class ChatStates
├── ChatInitialState                      // constructor default, never re-emitted
├── ChatThreadsState                      // the inbox
│     threads      : List<ChatThreadModel>  (unmodifiable, already block-filtered)
│     loading      : bool = false
│     loadingMore  : bool = false
│     completed    : bool = false
│     error        : String?               // Arabic, ready to render
│     hasError     => error != null
│     isEmpty      => threads.isEmpty && !loading && !hasError
└── ChatRoomState                         // one conversation
      messages      : List<ChatMessageModel>  (OLDEST FIRST)
      loading       : bool = false
      loadingOlder  : bool = false
      reachedStart  : bool = false
      sending       : bool = false
      uploadingImage: bool = false
      error         : String?
      hasError      => error != null
```

`error` is kept separate from `completed` on purpose — conflating "no more data"
with "the request failed" is what made every network error look like an empty
list elsewhere in this app (`chat_states.dart:8-12`).

Both screens guard with `buildWhen: (_, s) => s is ChatThreadsState` /
`s is ChatRoomState`, so the inbox keeps its last threads state painted while a
room is open, and vice versa.

### 3.2 Private fields (the real state)

Inbox: `_threads` (raw, *unfiltered* list), `_myPhone`, `_threadCursor`,
`_threadsCompleted`, `_loadingThreads`, `_threadsLoad` (a `Completer`).

Room: `_messageSub`, `_older` (scroll-back buffer, oldest-first),
`_recent` (the live window, oldest-first), `_reachedStart`, `_loadingOlder`,
`_uploadingImage`, `_openChatId`.

`_allMessages` = `[..._older, ..._recent]`.

`_uploadingImage` is a **field, not a parameter**, precisely because the live
message stream re-emits the room whenever the other party sends something — an
upload driven through an `_emitRoom` parameter would have its placeholder
bubble wiped mid-flight (`chat_cubit.dart:48-51`).

### 3.3 Transitions

| Trigger | Guard | Emits |
| --- | --- | --- |
| `loadThreads(p, reset: false)` while loading | — | nothing (returns) |
| `loadThreads(p, reset: true)` while loading | awaits the running load first | as below |
| `loadThreads` when `_threadsCompleted` and not reset | — | nothing |
| `loadThreads` start | — | `ChatThreadsState(loading: _threads.isEmpty, loadingMore: _threads.isNotEmpty)` |
| `loadThreads` success | — | `ChatThreadsState(threads, completed: !hasMore)` |
| `loadThreads` failure | — | `ChatThreadsState(threads, error: …)` |
| `BlockedUsers` change | only when `state is ChatThreadsState` | `ChatThreadsState` re-emitted with the new filter |
| `watchRoom(id)` | — | `ChatRoomState(messages: [], loading: true)` then one per snapshot |
| snapshot arrives | — | `ChatRoomState(messages: _allMessages, uploadingImage: _uploadingImage)` |
| snapshot error | — | `ChatRoomState(messages: _allMessages, error: …)` |
| `loadOlder` start | not loading, not `_reachedStart`, `_openChatId != null`, messages non-empty | `ChatRoomState(loadingOlder: true)` |
| `loadOlder` cursor missing | — | `ChatRoomState(reachedStart: true)` |
| `loadOlder` success | — | `ChatRoomState(reachedStart: !hasMore)` |
| `send` blocked by filter | — | `ChatRoomState(error: <filter message>)`, returns `false` |
| `send` start | — | `ChatRoomState(sending: true)` |
| `send` success / failure | — | plain / `error:` |
| `sendImage` while uploading | — | nothing, returns `false` |
| `sendImage` start | — | `ChatRoomState(uploadingImage: true)` |
| `sendImage` end | — | plain / `error:`, `uploadingImage: false` |
| `markRead` | — | **emits nothing at all** |
| `leaveRoom()` | — | cancels the subscription, nulls `_openChatId`; **emits nothing** |

`_safeEmit` wraps every emission in `if (!isClosed)` (`chat_cubit.dart:54-56`).

`close()` removes the `BlockedUsers` listener and cancels `_messageSub`.

### 3.4 Local widget state

`_ChatRoomPageState`:
* `_canSend: bool` — mirrors `composer.text.trim().isNotEmpty`, drives the send
  button's scale/opacity. `setState` only on a flip.
* `_lastMarkedMessageId: String?` — de-duplicates `markRead` writes across
  re-emits of the same window.
* `_roomSub: StreamSubscription<ChatStates>` — a **second** subscription to the
  same cubit stream, separate from the `BlocBuilder`.

React equivalent: a `useChat()` hook or a Zustand/Redux slice holding exactly
the fields in §3.2; `messages` derived as `[...older, ...recent]`.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

Collections: `chats/{chatId}` and `chats/{chatId}/messages/{messageId}`.
Nothing else in the chat area.

### 4.0 Thread id derivation — `ChatThreadModel.idFor`

`chat_thread_model.dart:58-73`:

```
idFor(a, b):
  clean(x) = x.replaceAll(/[^0-9]/g, '')
  pair = [clean(a), clean(b)].sort()      // lexicographic sort of the DIGIT strings
  return `${pair[0]}_${pair[1]}`
```

**Clean before sorting, not after.** Sorting raw strings ordered by whatever
punctuation the numbers carried — `'+'` (0x2B) precedes every digit, so
`+966…2` sorted before `966…1` and the same two people produced two different
thread ids depending on whether one number was written with the leading `+`.
Two conversations, each invisible from the other side
(`chat_thread_model.dart:60-68`).

Verified by `test/chat_test.dart:10-54`, which pins:
* symmetry (`idFor(a,b) == idFor(b,a)`)
* punctuation/spacing stripped
* stability when one side omits the `+`
* `idFor('+966500000002', '+966500000001') === '966500000001_966500000002'`
* exactly one `_` in the result

### 4.1 Thread list query — `fetchThreads`

`chat_firestore.dart:92-119`.

```js
let q = query(
  collection(db, 'chats'),
  where('participants', 'array-contains', myPhone),
  orderBy('lastMessageAt', 'desc'),
  limit(20),                              // ChatFirestore.threadsPageSize
);
if (cursor) q = query(q, startAfter(cursor));   // startAfterDocument
const snap = await getDocs(q);
```

* `myPhone` is the raw `+966…` string, **not** the cleaned digits used for the
  thread id. `participants` stores the phones exactly as passed to `openThread`.
* Composite index required and declared as the first entry of
  `firestore.indexes.json`: `chats` COLLECTION scope,
  `participants CONTAINS` + `lastMessageAt DESCENDING` + `__name__ DESCENDING`,
  `density: SPARSE_ALL`.
* Malformed documents are caught per-row and skipped — one bad thread must not
  blank the list (`chat_firestore.dart:106-110`).
* Returned page: `{items, cursor, hasMore}` where
  * `cursor = snap.docs.isEmpty ? <the cursor passed in> : snap.docs.last`
    — an empty page keeps the previous cursor rather than nulling it.
  * `hasMore = snap.docs.length >= 20` — a short page proves the end without
    paying for a `count()` aggregation.
* The cursor is a `DocumentSnapshot` returned **to the caller**, never stored on
  the service (`chat_firestore.dart:6-10`).

### 4.2 Thread document shape

`chats/{chatId}`:

| Field | Type | Written by | Notes |
| --- | --- | --- | --- |
| `participants` | `string[2]` | `openThread` | `[myPhone, otherPhone]` in creator order |
| `participantNames` | `map<string,string>` | `openThread` | phone → display name. Denormalised so the inbox needs no user reads |
| `lastMessageText` | `string` | `openThread` (`''`), `sendMessage` | |
| `lastMessageAt` | `serverTimestamp` | `openThread`, `sendMessage` | the inbox `orderBy` key |
| `lastMessageSender` | `string` | `openThread` (`''`), `sendMessage` | sender's phone |
| `unread` | `map<string,int>` | `openThread` (`{me:0, other:0}`), `sendMessage` (increment), `markRead` (zero) | phone → count |
| `projectSummary` | `string` (≤200) | `openThread` **only** | may be absent on legacy threads |

Read model (`ChatThreadModel.fromJson`, `chat_thread_model.dart:88-116`) is
deliberately tolerant:
* `participants` — non-list → `[]`; empty/null entries dropped.
* `participantNames` — non-map → `{}`; values coerced via `asString`.
* `unread` — non-map → `{}`; values coerced via `asNum(...).toInt()`, so a count
  stored as the string `'3'` or the double `2.0` both read correctly
  (pinned by `test/chat_test.dart:108-115`).
* `lastMessageAt` → `parseChatDate` (§4.6).
* `otherParticipant(myPhone)` = first participant `!= myPhone`, falling back to
  `myPhone` itself in a one-sided thread (`chat_thread_model.dart:75-78`).
* `otherName(myPhone)` = `participantNames[other]`, or the raw phone when empty.
* `unreadFor(myPhone)` = `unread[myPhone] ?? 0`.

### 4.3 Message stream — `watchRecentMessages`

`chat_firestore.dart:125-141`.

```js
onSnapshot(query(
  collection(db, 'chats', chatId, 'messages'),
  orderBy('sentAt', 'desc'),
  limit(25),                              // ChatFirestore.messagesPageSize
));
```

Deliberately limited: streaming a whole history would re-read every message on
every attach and grow without bound. Unparseable documents are skipped rather
than failing the stream.

**Window-slide handling** (`chat_cubit.dart:174-196`) — this is the subtlest
part of the whole feature and must be ported exactly:

```
incoming = snapshot.reverse()             // oldest-first
if (incoming.length && recent.length) {
  windowStart = incoming[0].id
  cut = recent.findIndex(m => m.id === windowStart)
  if (cut > 0)       older.push(...recent.slice(0, cut))
  else if (cut < 0)  older.push(...recent)     // window jumped past the whole batch
}
recent = incoming
```

Rationale, verbatim from `chat_cubit.dart:176-184`: the stream is a fixed-size
window over the newest messages, so once the conversation is longer than 25,
every arrival slides the window forward and pushes the previously-oldest message
out of its tail. Whatever falls off has to move into the scroll-back buffer;
dropped on the floor it is in neither `_older` nor `_recent` — it vanishes from
the middle of the open transcript — and `loadOlder` can never recover it,
because that anchors below the oldest message still displayed.

### 4.4 Older-messages page — `fetchOlderMessages`

`chat_firestore.dart:144-166`.

```js
const snap = await getDocs(query(
  collection(db, 'chats', chatId, 'messages'),
  orderBy('sentAt', 'desc'),
  startAfter(beforeSnapshot),
  limit(25),
));
// { items, cursor: snap.empty ? before : snap.docs.at(-1), hasMore: snap.size >= 25 }
```

The cursor snapshot itself comes from `messageSnapshot(chatId, messageId)`
(`chat_firestore.dart:169-176`) — a plain `getDoc` on
`chats/{chatId}/messages/{messageId}`, returning `null` when it does not exist.

### 4.5 Sending — `sendMessage`

`chat_firestore.dart:191-232`. **One `WriteBatch`, two writes.** Two separate
writes would double the write cost of every message and could leave the preview
stale if the second failed.

```js
const body = text.trim();
if (!body && !imageUrl) return;           // silent no-op

const batch = writeBatch(db);
const messageRef = doc(collection(db, 'chats', chatId, 'messages'));   // auto-id

batch.set(messageRef, {
  senderPhone,
  text: body,
  sentAt: serverTimestamp(),
  ...(imageUrl ? { imageUrl } : {}),      // OMITTED, not empty, on a text message
});

batch.set(doc(db, 'chats', chatId), {
  lastMessageText: body || '📷 صورة',      // ChatFirestore.imagePreviewText
  lastMessageAt: serverTimestamp(),
  lastMessageSender: senderPhone,
  unread: { [recipientPhone]: increment(1) },
}, { merge: true });

await batch.commit();
```

Notes:
* `imageUrl` is **omitted** on a text message, never written as `''` — the rules
  validate the field only when present, and every message sent before photos
  existed already lacks the key, so absence is the canonical "no image"
  (`chat_message_model.dart:46-49`; pinned by `test/chat_test.dart:168-179`).
* A photo **with** a caption previews as the caption; the 📷 glyph only stands in
  when there are no words (`chat_firestore.dart:219-221`).
* `set(..., {merge: true})` on `unread` deep-merges the map, so incrementing the
  recipient's count leaves the sender's own count untouched.
* `sentAt` is a server timestamp so ordering cannot be skewed by a device with a
  wrong clock (pinned by `test/chat_test.dart:193-203`).
* The upload happens **before** this is called, so a failed upload never writes a
  message pointing at nothing (`chat_firestore.dart:188-190`).

### 4.6 Marking read — `markRead`

`chat_firestore.dart:235-245`:

```js
await setDoc(doc(db, 'chats', chatId),
  { unread: { [myPhone]: 0 } },
  { merge: true });
```

Called from `initState` and from every emission where the newest message is not
mine and has an id not yet marked.

**The doc comment says "One write, and only when it would change" — the code has
no such check and writes unconditionally.** Port the behaviour, not the comment.

### 4.7 Message document shape and date parsing

`chats/{chatId}/messages/{id}`:

| Field | Type | Notes |
| --- | --- | --- |
| `senderPhone` | `string` | the `+966…` phone; this app identifies users by phone, not uid |
| `text` | `string` | may be `''` for a photo-only message |
| `sentAt` | `Timestamp` (server) | |
| `imageUrl` | `string` (optional) | full-size Firebase Storage download URL |

`parseChatDate(value)` (`chat_message_model.dart:65-77`) tolerates every shape
the field has ever been written in:

| Input | Result |
| --- | --- |
| `Timestamp` | `.toDate()` |
| `DateTime` | as-is |
| `int > 99_999_999_999` | `fromMillisecondsSinceEpoch(value)` |
| `int <= 99_999_999_999` | `fromMillisecondsSinceEpoch(value * 1000)` (epoch seconds) |
| non-empty `String` | `DateTime.tryParse(...)` else `now()` |
| anything else, incl. `null` | `now()` |

The `null → now()` fallback matters: a `serverTimestamp` reads back as `null` on
the writing client for one frame, and sending that message to the epoch would
jump it to the wrong end of the list (`test/chat_test.dart:237-246`).

### 4.8 Reads and writes outside `chats/`

| Path | Operation | Where |
| --- | --- | --- |
| `users/{owner}/blocked/{blockedPhone}` | `set {phone, createdAt: ISO}` | `ModerationFirestore.block` |
| `users/{owner}/blocked/{blockedPhone}` | `delete` | `ModerationFirestore.unblock` |
| `users/{owner}/blocked` | `getDocs` (ids only) | `BlockedUsers.syncFromServer` at sign-in |

The three `blocked` rows are the Firebase build's. On the API build (P-22a) the list is the server's: M1
(`GET /api/v1/me/blocked`) at sign-in and each time «المحظورون» opens, with what is still to send laid over it,
and M2/M3 (`PUT`/`DELETE /api/v1/me/blocked/:id`) for a block and an unblock, kept until taken.
| `reports/{auto}` | `add(...)` | report sheet |
| `users/{phone}/fcmTokens/*` | read (Admin SDK) | `backend/functions/index.js:tokensFor` |
| `users/{recipient}/blocked/{sender}` | read (Admin SDK) | `backend/functions/index.js:hasBlocked` |

Chat **never** writes into `users/{phone}/notifications` — see §5.1.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

### 5.1 `onChatMessageCreated` — Firestore trigger, not a callable

`backend/functions/index.js:1324-1382`.

```
trigger : onDocumentCreated('chats/{chatId}/messages/{messageId}')
region  : us-central1   (TRIGGER_REGION — must match the nam5 database's
                         Eventarc location; backend/functions/index.js:99-123)
```

The client never invokes this. It fires from the message write itself. There is
**no callable function anywhere in the chat area** — the whole feature is
Firestore reads and writes plus this one trigger.

Flow:

1. `if (!event.data) return`.
2. Read `senderPhone`, `text` (only if a string, else `''`), `imageUrl` (same).
3. `if (!senderPhone || (!text && !imageUrl)) return` — an empty message pushes
   nothing.
4. `getDoc('chats/{chatId}')`. `if (!chat || !Array.isArray(chat.participants)) return`.
5. `recipient = chat.participants.find(p => p !== senderPhone)`; return if none.
   The recipient is read from `participants` rather than parsed out of the id —
   a phone number contains no separator this code should be guessing at
   (`backend/functions/index.js:1345-1347`).
6. `if (await hasBlocked(recipient, senderPhone)) return` — logs
   `onChatMessageCreated suppressed by block`. **The message is still written**;
   the thread is a shared record and the sender is not told they have been
   blocked (`backend/functions/index.js:1350-1352`). Only the push is suppressed.
7. `senderName = chat.participantNames[senderPhone] || 'رسالة جديدة'`.
8. `pushToUser(recipient, {...})`.
9. Log `{chatId, delivered}`.

Push payload:

```jsonc
{
  "notification": {
    "title": "<senderName, or 'رسالة جديدة'>",
    "body":  "<text truncated to 120 chars + '...'>  |  '📷 صورة'"
  },
  "data": {
    "type": "newMessage",
    "targetType": "chat",
    "targetId": "<chatId>",
    "senderPhone": "<senderPhone>",
    "senderName": "<senderName>"
  },
  "android": { "priority": "high",
               "notification": { "channelId": "mokawlon_default", "sound": "default" } },
  "apns":    { "payload": { "aps": { "sound": "default" } } }   // deliberately NO badge
}
```

`'📷 صورة'` is duplicated between `backend/functions/index.js:1370` and
`ChatFirestore.imagePreviewText` (`chat_firestore.dart:181`) because the function
cannot import Dart. Both files carry a **KEEP THE TWO IN SYNC** comment.

`stringifyData` (`backend/functions/index.js:604-612`) coerces every data value to a
string and drops `undefined`/`null` — FCM's data payload must be flat strings.

Chat is **the one event in the app that does not write an inbox document**
(`backend/functions/index.js:1317-1322`): a thread already carries its own unread
counter, so an inbox row per message would double the write cost of sending a
message and bury every other kind of notification under conversation.

`pushToUser` (`backend/functions/index.js:620-681`) reads
`users/{phone}/fcmTokens`, multicasts in chunks of 500
(`FCM_MULTICAST_LIMIT`), counts successes, and deletes tokens whose error code
is in `DEAD_TOKEN_CODES`. A whole-batch failure is logged and never deletes
tokens.

`hasBlocked` (`backend/functions/index.js:593-602`) is one document read by known path,
and **fails open**: a Firestore blip must not silence every notification in the
app.

### 5.2 Failure handling

The trigger has no client-visible failure mode. There is no response, no retry
surfaced to the user, and no UI state that depends on delivery. A failed push
means the recipient sees the message the next time they open the app; the unread
counter on the thread document is the durable record.

### 5.3 Firebase Storage upload (not a function, but a remote call)

`Storage.uploadImage(file, name)` (`firebase_storage.dart:86-174`):

1. `uniqueId = '<microsecondsSinceEpoch>_<random 32-bit hex>'`. The picked
   file's `name` is **ignored** — uploading to `images/$name` verbatim meant two
   users picking `IMG_0001.jpg` overwrote each other.
2. **GIFs** go up as-is to `images/{uniqueId}.gif`, after a client-side check
   against the 8 MB cap `storage.rules` enforces; throws
   `StateError('GIF exceeds the 8 MB upload limit')` if too large. No ladder.
3. Otherwise: read the source's pixel size from its header (no decode), compress
   the full-size rung (WebP preferred, JPEG fallback), then the two smaller rungs
   pinned to the same extension.
4. Ladder (`image_variants.dart:82-122`):
   | Rung | suffix | shortEdge | longEdge | quality |
   | --- | --- | --- | --- | --- |
   | small | `_s` | 240 | 360 | 78 |
   | medium | `_m` | 480 | 720 | 80 |
   | full | `` (none) | 1280 | 1920 | 82 |
5. If **all** smaller rungs compressed successfully, the object id is prefixed
   with the scheme marker `t2_`. That prefix is a promise that every rung exists;
   without it `ImageVariants.urlFor` declines to derive sibling URLs and every
   renderer falls back to the full size.
6. Uploads run in parallel with metadata
   `cacheControl: 'public, max-age=31536000, immutable'`; a failed *smaller* rung
   is logged and swallowed.
7. Returns `fullRef.getDownloadURL()` — that URL is what goes into `imageUrl`.
8. EXIF (including GPS) is dropped: `keepExif: false`.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Client-side validation

| Rule | Where | Behaviour |
| --- | --- | --- |
| Empty text cannot be sent | `chat_room_page.dart:113`, `chat_cubit.dart:248`, `chat_firestore.dart:198-199` | three layers; the send button is also visually dimmed |
| One photo at a time | `chat_cubit.dart:290` | `sendImage` returns `false` immediately; the picker button is disabled |
| Profanity filter | `chat_cubit.dart:253-257` | rejected before any write |
| Composer max lines | `chat_room_page.dart:438-439` | `minLines: 1, maxLines: 4` — the field grows to 4 lines then scrolls. **No character cap in the UI.** |
| Report details cap | `report_sheet.dart:62`, `:189` | `maxLength: 500`, counter shown |

### 6.2 `ContentFilter` — the profanity gate

`lib/logic/moderation/content_filter.dart`. Applied to chat text only.

Rejection message (the *only* one it produces — the matched word is never quoted
back, since that would put the slur on screen):

> `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.`

Matching algorithm (`_tokenize` at `:99-117`, `_matches` at `:82-91`):

1. `text.toLowerCase()` → `normalizeArabic(...)` (folds أ/إ/آ→ا, ة→ه, ى→ي,
   strips harakat — see `lib/data/arabic_text.dart`).
2. De-leetify: `0→o 1→i 3→e 4→a 5→s 7→t @→a $→s`.
3. Split on `/[^؀-ۿ a-z0-9]+/` (Arabic block, Latin letters, digits are
   the only word characters).
4. For each token: a direct set hit, **or** strip one Arabic proclitic from the
   front and re-test. Proclitics, longest first:
   `وال، فال، بال، كال، لل، ال، و، ف، ب، ل، ك`.
   Only a prefix is stripped, never a suffix, and the remainder must match a
   full entry — so `الكسارة` ("the crusher") strips to `كساره`, which is not
   `كس`, and posts.
5. Whole-word matching only. Substring matching would reject "assessment",
   "class", "passage" and the Arabic "الأمريكنيك", and teach users the filter is
   broken (`content_filter.dart:29-33`).

Blocked set (`content_filter.dart:129-148`), stored already folded:

* Arabic: `كس كسم كسمك طيز زبر نيك ناك انيك ينيك متناك متناكه شرموط شرموطه
  شراميط عاهر عاهره قحبه قحاب خول لوطي زاني زانيه سكس عرص معرص منيك منيوك اغتصاب`
* English: `fuck fucking fucker motherfucker shit bullshit bitch bastard cunt
  dick cock pussy whore slut porn porno sex anal blowjob nigger nigga faggot
  retard rape rapist asshole`

Deliberately excluded because they have innocent readings in a construction
marketplace: كلب، حمار، غبي، مص، ابن (`content_filter.dart:131-136`).

### 6.3 Cubit error messages — `_describe`

`chat_cubit.dart:338-350`. Applies to both the inbox and the room.

| Firebase error code | Arabic string |
| --- | --- |
| `permission-denied` | `لا تملك صلاحية للوصول إلى هذه المحادثة` |
| `unavailable` | `تعذر الاتصال، تحقق من الإنترنت` |
| any other `FirebaseException`, and any non-Firebase error | `حدث خطأ، حاول مرة أخرى` |

### 6.4 Every user-visible string in this area

**Inbox (`chats_page.dart`)**

| String | Context |
| --- | --- |
| `المحادثات` | tab header / app-bar title |
| `لا توجد محادثات` | empty-state title |
| `ستظهر هنا محادثاتك مع المقاولين والعملاء بعد أول رسالة.` | empty-state body |
| `لا توجد رسائل بعد` | preview line when `lastMessageText` is empty |
| `إعادة المحاولة` | both the footer `TextButton` and the full-page button |
| `؟` | avatar letter when the name is empty |
| `99+` | unread badge when count > 99 |
| `📷 صورة` | preview text for an uncaptioned photo (written server-side into `lastMessageText`) |

Relative time (`arabic_relative_time.dart:63-85`) formats `lastMessageAt`:

| Elapsed | Output |
| --- | --- |
| negative (clock skew / unresolved serverTimestamp) | clamped to zero |
| `< 1` minute | `الآن` |
| `< 60` minutes | `منذ دقيقة` / `منذ دقيقتين` / `منذ N دقائق` (3-10) / `منذ N دقيقة` (11+) |
| `< 24` hours | `منذ ساعة` / `منذ ساعتين` / `منذ N ساعات` / `منذ N ساعة` |
| `< 30` days | `منذ يوم` / `منذ يومين` / `منذ N أيام` / `منذ N يومًا` |
| `< 365` days | `منذ شهر` / `منذ شهرين` / `منذ N أشهر` / `منذ N شهرًا` (days ÷ 30) |
| otherwise | `منذ سنة` / `منذ سنتين` / `منذ N سنوات` / `منذ N سنة` (days ÷ 365) |

Arabic counts nouns in four buckets (1 / 2 / 3-10 / 11+), and 1 and 2 **drop the
numeral entirely**. A naive `منذ $n دقيقة` is wrong for every value except 11+.

**Room (`chat_room_page.dart`)**

| String | Context |
| --- | --- |
| `ابدأ المحادثة برسالة` | empty-state title |
| `اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.` | empty-state body |
| `اكتب رسالتك` | composer placeholder |
| `إرسال صورة` | photo-button tooltip |
| `التقط صورة` | camera row of the source sheet |
| `اختر من المعرض` | gallery row |
| `جارٍ إرسال الصورة…` | the in-flight upload bubble |
| `تعذر إرسال الرسالة، حاول مرة أخرى` | SnackBar, failed text send |
| `تعذر إرسال الصورة، حاول مرة أخرى` | SnackBar, failed photo send |
| `تعذر فتح الكاميرا` | SnackBar, picker threw for `camera` |
| `تعذر فتح معرض الصور` | SnackBar, picker threw for `gallery` |
| `خيارات` | ⋮ tooltip |
| `الإبلاغ عن محادثة` | ⋮ menu item and report-sheet title |
| `حظر هذا الحساب` | ⋮ menu item |
| `محادثة مع {otherName}` | `contentSummary` written into the report |

**Entry points (`applications_section.dart`)**

| String | Context |
| --- | --- |
| `مراسلة` | button on a pending offer |
| `فتح المحادثة` | button on the approved offer |
| `قبول المقاول` | approval dialog title |
| `سيتم قبول عرض {name} بمبلغ {price}، وفتح محادثة بينكما.` | approval body (with price) |
| `سيتم قبول عرض {name} وفتح محادثة بينكما.` | approval body (no price) |
| `تعذر فتح المحادثة، حاول مرة أخرى` | `_message` failure |
| `تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات` | `_approve` succeeded but `openThread` failed |

**Block / report**

| String | Context |
| --- | --- |
| `حظر {name}` | dialog title |
| `لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.` | dialog body |
| `إلغاء` / `حظر` | dialog actions |
| `تم حظر {name}` | green top toast, 4s |
| `تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة` | green top toast, 4s |
| `نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.` | report-sheet SLA line |
| `تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى` | in-sheet error |
| `تفاصيل إضافية (اختياري)` | details field hint |
| `إرسال البلاغ` | submit |

**Notification settings** (`notification_prefs.dart:40-65`)

`الرسائل` / `رسائل المحادثات المباشرة`, with `canMute == false` — the switch is
listed but fixed on. A direct message is a person waiting for an answer, and
silently swallowing it is how a marketplace loses a deal and gets blamed for it.

### 6.5 Server-side validation (`firestore.rules`, deployed)

`firestore.rules:882-905`:

```
match /chats/{chatId} {
  allow read: if true;
  allow create, update: if sizeOk()
                        && request.resource.data.participants is list
                        && request.resource.data.participants.size() == 2
                        && isString('projectSummary', 200);
  allow delete: if false;

  match /messages/{messageId} {
    allow read: if true;
    allow create: if sizeOk()
                  && isString('text', 4000)
                  && isString('imageUrl', 2048);
    allow update, delete: if false;
  }
}
```

* `sizeOk()` = `request.resource.data.size() < 60` (field count).
* `isString(f, max)` = absent, **or** a string of `.size() <= max`. Optional by
  design, so a merge write that does not mention the field still passes.
* `request.resource.data` on a merge write is the **resulting** document, which
  is why `sendMessage`'s thread update — which never mentions `participants` —
  still satisfies the `size() == 2` clause on an existing thread. A merge write
  against a thread that does **not** exist would fail.
* Messages are immutable: `allow update, delete: if false`. Nobody can edit or
  unsend, including the sender, including a moderator through a client SDK.
* `imageUrl` is *validated*, not required, precisely because text messages omit
  it.

Rules tests: `backend/rules-tests/rules.test.js:435-459` pins that a thread with a
project label is accepted, a 201-character `projectSummary` is refused, and a
one-participant thread is refused.

### 6.6 Staged rules (`firestore.rules.next`, not yet deployed)

`firestore.rules.next:1086-1118` adds identity checks:

```
allow create, update: if signedIn()
                      && request.auth.uid in request.resource.data.participants
                      && ...
match /messages/{messageId} {
  allow create: if signedIn()
                && request.resource.data.senderPhone == request.auth.uid
                && ...
}
```

`read: if true` stays open on both. `request.auth.uid` is the phone in
`+966…` form, minted by `verifyOtp` as a Firebase custom token and exchanged in
`Session.signIn` (`lib/data/web_services/users_firestore/session.dart:53-97`).

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Motion vocabulary from `lib/styles/motion.dart`:

| Token | Value | CSS |
| --- | --- | --- |
| `AppMotion.fast` | 140 ms | |
| `AppMotion.medium` | 260 ms | |
| `AppMotion.slow` | 340 ms | |
| `AppMotion.deliberate` | 520 ms | |
| `AppMotion.shimmer` | 1250 ms | |
| `AppMotion.stagger` | 55 ms | |
| `AppMotion.maxStaggerIndex` | 6 | |
| `AppMotion.enter` (`Curves.easeOutCubic`) | | `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `AppMotion.exit` (`Curves.easeInCubic`) | | `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` |
| `AppMotion.pop` (`Curves.easeOutBack`) | | `cubic-bezier(0.175, 0.885, 0.32, 1.275)` |

**Every animation degrades to a static frame under reduced motion.**
`prefersReducedMotion(context)` = `MediaQuery.disableAnimationsOf(context)`;
in the browser that is `@media (prefers-reduced-motion: reduce)`.

### 7.1 Thread-row entrance — `EntranceAnimation`

`lib/ui/widgets/home/animations.dart:20-65`. Used as
`EntranceAnimation(index: index, horizontal: false)` on every thread row
(`chats_page.dart:218-220`).

* `delay = clamp(index, 0, 6) * 55ms`
* `total = 260ms + delay`
* One `TweenAnimationBuilder` from 0→1 over `total`, curve
  `Interval(delay/total, 1, curve: easeOutCubic)`.
* Animated properties: `opacity: value`, and `translate(0, (1 - value) * 14)`
  (vertical, because `horizontal: false`).

CSS equivalent: `opacity 0→1` and `transform: translateY(14px)→none`, duration
260 ms, `animation-delay: min(index,6) * 55ms`, `easeOutCubic`.

### 7.2 Thread-row press — `PressableCard`

`animations.dart:71-120`, used with `scale: 0.98` (`chats_page.dart:225`).

On pointer down: `AnimatedScale` to `0.98` and `AnimatedOpacity` to `0.92`, both
140 ms, `easeOutCubic`. On up/cancel, back to `1` / `1`. Hit test is
`HitTestBehavior.opaque`.

### 7.3 Inbox skeleton — `SkeletonList` + `SkeletonBox`

`animations.dart:176-326`.

* `SkeletonList(count: 6, itemHeight: 84.h, padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h))`,
  separator `10.h`, non-scrollable.
* Each box: fill `rgba(187,222,192,0.45)` (`c1` at 45%), radius `16.r`.
* Shimmer: a `ShaderMask` with `BlendMode.srcATop` over a 3-stop
  `LinearGradient` — `transparent → rgba(255,255,255,0.65) → transparent` —
  whose stops are `[t-0.3, t, t+0.3]` clamped to `[0,1]`, with
  `t = clock.value * 2 - 1` and the clock a 1250 ms repeating linear controller.
* Gradient direction is RTL-aware: `begin: Alignment(1.0, -0.3)`,
  `end: Alignment(-1.0, 0.3)` in RTL (mirrored in LTR).
* `ShimmerScope` provides **one shared controller** for the whole skeleton
  screen. Twenty independently-started controllers produce twenty sweeps out of
  phase, which looks like static rather than loading
  (`animations.dart:122-127`).

### 7.4 Room skeleton — `_MessageSkeleton`

`chat_room_page.dart:552-584`. `ShimmerScope` over a `reverse: true`,
non-scrollable `ListView` of 5 boxes, padding `12.h 14.w`, each wrapped in
`5.h` vertical padding:

| # | side | width |
| --- | --- | --- |
| 0 | start (incoming) | `0.55 × screenWidth` |
| 1 | end (mine) | `0.40 ×` |
| 2 | start | `0.70 ×` |
| 3 | start | `0.35 ×` |
| 4 | end | `0.60 ×` |

Height `40.h`, radius `14.r`. Alternating sides and widths so it reads as a
conversation arriving rather than a list of identical grey bars.

### 7.5 In-flight photo bubble — `_UploadingImageBubble`

`chat_room_page.dart:504-546`. Not an animation of its own, but a placeholder
that occupies the exact slot the finished bubble will land in — index 0 of the
reversed list, i.e. the newest end.

* `AlignmentDirectional.centerEnd` (the sender's side)
* `width = height = 210.w + 10.r`, `margin: 4.h` vertical
* fill `rgba(48,101,67,0.35)` (`c2` at 35%)
* radius: `topStart 14.r, topEnd 14.r, bottomStart 14.r, bottomEnd 2.r`
* contents: a 22.r white `CircularProgressIndicator` (`strokeWidth: 2`), a
  `10.h` gap, and `جارٍ إرسال الصورة…` at `11.r` white.

### 7.6 Send button

`chat_room_page.dart:458-474`. Two simultaneous transitions on `_canSend`:

* `AnimatedScale`: `0.9 → 1`, 140 ms, `easeOutCubic`
* `AnimatedOpacity`: `0.45 → 1`, 140 ms (default linear curve)

Wrapping a `CircleAvatar(radius: 20.r, backgroundColor: #306543)` containing an
`IconButton(Icons.send, size: 18.r, color: white)` whose `onPressed` is `null`
when `!_canSend`.

### 7.7 Foreground push banner (Android only)

`lib/ui/widgets/notifications/push_banner.dart`.

* Slides in from `Offset(0, -1)` to `Offset.zero` over `AppMotion.medium`
  (260 ms), `Curves.easeOutCubic`.
* Dwell: `PushBanner.dwell = Duration(seconds: 5)`, matched to the Android
  heads-up dwell time.
* Only one at a time — showing a new banner calls `dismiss()` first, so the
  newest message wins and the timer restarts.
* Swipe **up** dismisses (`Dismissible(direction: DismissDirection.up)`).
* Forced `TextDirection.rtl`, `Align(topCenter)`, `SafeArea(bottom: false)`,
  padding `8.h 10.w 0 10.w`.
* Card: white, radius `14.r`, border `accent @ 30%`, shadow
  `0 4px 16px rgba(0,0,0,0.16)`, inner padding `12.r`.
* Leading tile: `34.r` square, radius `10.r`, fill `accent @ 12%`, icon at
  `18.r`. For a chat push the accent is `#2E6FA8` and the icon is
  `Icons.forum_outlined` (`notification_tile.dart`, `newMessage` branches).
* Title `13.r` bold, 1 line; body `12.r` with `line-height: 1.45`, 2 lines,
  both right-aligned and ellipsised.
* Tap → `dismiss()` then the same `_handleTap` a real notification tap uses.
* A no-op when there is no `Overlay` (e.g. mid route transition) — a dropped
  banner is not worth an exception.

### 7.8 Page transitions

`AppPageRoute` / `AppPageTransitionsBuilder` (`motion.dart:73-171`) applies to
every `MaterialPageRoute` on Android via `ThemeData.pageTransitionsTheme`; iOS
keeps `CupertinoPageTransitionsBuilder` so the edge-swipe back gesture survives.

* Forward: 340 ms; reverse: 260 ms.
* Incoming page: `translateX((1 - t) * 40 * -sign)` and `opacity: t`, curve
  `emphasized` forward / `easeInCubic` reverse. `sign = +1` in RTL.
* Outgoing page: `translateX(-t' * 40 * 0.6 * sign)` and
  `opacity: 1 - t' * 0.35`. The shorter travel is what reads as depth rather
  than two sheets swapping.
* Under reduced motion, both collapse to a plain `FadeTransition`.

### 7.9 Empty state

`AppEmptyState` (`lib/ui/widgets/empty_state.dart`). Both chat empty states use
the neutral tone.

* Disc: `84.r` circle, fill `AppTheme.tint`, icon `38.r` in `accent`. Scales in
  from 0 with `AppMotion.deliberate` (520 ms) and `Curves.easeOutBack`; opacity
  is clamped to `[0,1]` because `easeOutBack` overshoots past 1.
* Title: `16.r` bold `textPrimary`, `FadeSlideIn(delay: 60ms)`.
* Message: `13.r`, `line-height: 1.5`, `textSecondary`, `FadeSlideIn(delay: 110ms)`.
* `FadeSlideIn` = opacity 0→1 and `translateY(12px)→0` over
  `520ms + delay`, curve `Interval(delay/total, 1, easeOutCubic)`.
* Gaps: 16.h under the disc, 6.h between title and message.

### 7.10 Remote image fade-in

`RemoteImage` (`lib/ui/widgets/home/remote_image.dart:234-256`) cross-fades the
decoded bitmap over its skeleton with an `AnimatedSwitcher` at
`AppMotion.medium` (260 ms), `switchInCurve: easeOutCubic`. A synchronously
available (already-cached) image short-circuits the fade so a cached list does
not flicker on rebuild.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 What the shipped rules actually enforce

`firestore.rules` header states the constraint plainly: **the shipped app has no
Firebase Auth on this path, so `request.auth` is null and no rule can express
"only a participant may read this."** For `chats`:

* `allow read: if true` on both the thread and its messages. **Any client can
  read any conversation whose id it can construct**, and the id is
  `<digits>_<digits>` from the two phone numbers sorted — guessable by anyone who
  knows both numbers (`firestore.rules:877-881`).
* `allow create, update` on a thread requires only shape: `< 60` fields, a
  2-element `participants` list, and a `projectSummary` of ≤ 200 characters. No
  check that the writer is one of the participants.
* `allow create` on a message requires only `< 60` fields, `text` ≤ 4000, and
  `imageUrl` ≤ 2048. **No check that `senderPhone` is the writer.** Anyone can
  write a message into any thread under any name.
* `allow delete: if false` on the thread; `allow update, delete: if false` on
  messages. Nothing can be edited or removed by a client, ever — not by the
  sender, not by a moderator.

`firestore.rules.next` (staged, not deployed) closes both holes with
`signedIn() && request.auth.uid in participants` and
`senderPhone == request.auth.uid`. Read stays open even there.

### 8.2 Who can see what, in practice

| Actor | Inbox | Room |
| --- | --- | --- |
| Guest | **No chats tab at all** (`home_page.dart:186`) | no route in |
| Signed-in customer | their own threads (`array-contains` their phone) | any thread they can navigate to |
| Signed-in contractor | same | same |
| Moderator | no special chat powers; the ⋮ report captures `chatId` + `'محادثة مع {otherName}'` so a human can look the thread up in the console | — |

### 8.3 Who can act

* **Only a customer can start a thread.** The two `openThread` call sites are
  both inside `applications_section.dart`, which is rendered under the
  customer's own project.
* **Either party can send** once the thread exists.
* **Either party can block**, from the ⋮ in the room, on the Firebase build (on the
  API build the room offers a report and no block, P-22a: its list is by account, and the
  room's party is a phone). Blocking is
  device-local-first (`BlockedUsers`), mirrored to
  `users/{owner}/blocked/{blocked}` for signed-in users, and honoured by
  `onChatMessageCreated` for push suppression.
* **Nobody can delete a message or a thread**, including via account deletion:
  `deleteAccount` (`backend/functions/index.js:2267`) purges
  `ACCOUNT_SUBCOLLECTIONS = [goods, notifications, fcmTokens, blocked, saved,
  savedGoods, savedRequests, ideabooks, hires, reviews]` plus `askedServices`,
  and sweeps `reviews`/`hires` by collection group. **`chats` is not in that
  list and is never touched.** This is documented to users in
  `lib/data/privacy_policy.dart:96`:
  *"وتبقى بعد الحذف: الرسائل التي أرسلتها داخل محادثة مشتركة، لأنها جزء من سجل الطرف الآخر أيضًا"*.

### 8.4 Storage authorisation for chat photos

`storage.rules` — chat photos go to the world-readable `images/` prefix, exactly
like every other public photo:

```
match /images/{objectId} {
  allow read: if true;
  allow write: if request.resource == null
               || (request.resource.size < 8 * 1024 * 1024
                   && request.resource.contentType.matches('image/.*'));
}
```

`ChatMessageModel.imageUrl` carries a *download URL*, not a storage path — and
the doc comment justifies it (`chat_message_model.dart:23-29`): the thread is
already readable under the deployed rules, so the photo is no more exposed than
the text beside it.

---

## 9. Edge cases, races and guards

Ordered roughly by how likely they are to be missed in a rebuild.

1. **The sliding-window data loss.** §4.3. Without the `cut` splice, messages
   that fall out of the 25-document window while the room is open vanish from
   the middle of the transcript and `loadOlder` can never recover them, because
   it anchors below the oldest *displayed* message.

2. **Reset must wait, not skip.** `loadThreads(reset: true)` awaits any running
   load in a `while (_threadsLoad != null)` loop rather than returning
   (`chat_cubit.dart:63-74`). Returning made pull-to-refresh and the walk-back
   from a just-read room into silent no-ops whenever a page fetch was in flight
   — the thread kept its unread badge and stale preview.

3. **Live `markRead` while the room is open.** `markRead` originally ran only in
   `initState`, so messages arriving *after* entry kept incrementing the
   reader's counter: the user read three messages live, walked back, and found
   the conversation bold with a "3" badge for exactly those messages
   (`chat_room_page.dart:51-57`). Fixed by `_markIncomingRead` + the
   `_lastMarkedMessageId` de-dupe so re-emits of the same window don't fire a
   write per rebuild.

4. **Thread-creation race.** `openThread` runs its exists-check and create in a
   transaction. Two racing openers (same account on two devices, or an approval
   firing both quote buttons) each saw "no document" under get-then-set, and the
   second `set` wiped whatever `lastMessage*` and `unread` a message sent in
   between had already written (`chat_firestore.dart:48-53`).

5. **The `+` sorting bug.** §4.0. Cleaning after sorting produced two thread ids
   for one pair. Regression-pinned at `test/chat_test.dart:25-32`.

6. **Empty page keeps its cursor.** `cursor: snap.docs.isEmpty ? cursor : snap.docs.last`
   in both paged fetches. Nulling it would restart the list from the top on the
   next call.

7. **A failed page must not look like the end.** `_threadsCompleted` is only set
   from a *successful* page; the error path emits `error:` and leaves
   `completed` alone (`chat_cubit.dart:98-102`).

8. **Blocked threads are filtered on the way out, not the way in.**
   `_emitThreads` filters a *copy*; `_threads` keeps the raw fetched page so
   `_threadCursor` keeps advancing over real documents. Dropping items before
   storing them would let a run of blocked threads look like the end of the
   list — and an unblock re-shows the conversation without refetching
   (`chat_cubit.dart:118-131`).

9. **`_myPhone` is only set by `loadThreads`.** If the block list changes before
   any load has run, `_onBlockListChanged` filters against `''` and
   `otherParticipant('')` returns `participants[0]` for every thread.

10. **The composer restore race.** A failed send restores the original text only
    if the composer is *still empty*. Restoring unconditionally would silently
    destroy whatever the user typed during a long offline await
    (`chat_room_page.dart:125-128`).

11. **`ContentFilter` rejection does not clear the composer** — `send` returns
    `false` *before* any write, and `_send` already cleared the field, so the
    restore branch in (10) puts the text back for the user to edit. The error
    surfaces through `ChatRoomState.error`, and the SnackBar
    `تعذر إرسال الرسالة، حاول مرة أخرى` is shown *as well*, which is a slightly
    misleading pairing (the real reason is in the state, not the SnackBar).

12. **Upload before write.** `sendImage` uploads first and writes second, so a
    dropped connection mid-upload costs nothing but the retry and never leaves a
    bubble pointing at a file that isn't there (`chat_cubit.dart:277-279`).

13. **Empty-state suppression during upload.** `state.messages.isEmpty && !state.uploadingImage`
    — the first message in a thread can be a photo, and "ابدأ المحادثة" over a
    running upload reads as the upload having been lost
    (`chat_room_page.dart:257-262`).

14. **`_uploadingImage` is a field, not an emit parameter**, so the live stream's
    re-emits (triggered by the *other* party sending something) cannot wipe the
    placeholder bubble mid-flight (`chat_cubit.dart:48-51`).

15. **The listener must be detached.** `ChatRoomPage.dispose` calls
    `_cubit.leaveRoom()`; a live Firestore listener left attached keeps billing
    reads forever (`chat_cubit.dart:352`).

16. **Per-document parse guards.** Both the thread mapper and the message mapper
    wrap each row in `try/catch` and skip failures rather than failing the whole
    page/stream.

17. **Pending server timestamps.** `parseChatDate(null) → now()`, so an
    optimistic message stays in order instead of being thrown to 1970. Same
    guard in `arabicRelativeTime`: a negative elapsed duration is clamped to
    zero and reads `الآن`.

18. **Block fails open server-side.** `hasBlocked` returns `false` on a
    Firestore error, so a blip costs one push that should have been suppressed
    rather than silencing the whole notification system
    (`backend/functions/index.js:589-592`).

19. **The blocked sender is not told.** The message is written and appears in
    the thread; only the push is suppressed (`backend/functions/index.js:1350-1352`).

20. **`markRead` failures are swallowed.** `ChatCubit.markRead` catches
    everything and emits nothing — "cosmetic only; never surface a failure to
    clear a badge" (`chat_cubit.dart:315-321`).

21. **Version gate discards chat pushes.** If `AppVersionGate.current.mustUpdate`
    a foreground tap is dropped rather than parked, because pushing a route on
    top of `UpdateRequiredPage` walks the user past the wall into an app whose
    every write the rules will refuse (`push_service.dart:325-331`).

22. **Push without a `senderPhone` degrades to the inbox.** `_openChat` needs
    both phones; missing either opens the notifications page instead
    (`push_service.dart:424-428`).

23. **Bidi guard on the unread badge.** The count is rendered with
    `textDirection: TextDirection.ltr` so bidi reordering cannot turn `99+` into
    `+99` (`chats_page.dart:347-349`).

24. **Bubble corner radius is directional.** `BorderRadiusDirectional` with
    `topStart/topEnd/bottomStart/bottomEnd`. Naming `bottomLeft/bottomRight` put
    the tail on the wrong corner as soon as the app started resolving RTL, under
    which the sender's own bubbles move to the *left*
    (`chat_room_page.dart:337-347`).

25. **Message text direction follows the content, not the page.** `_directionOf`
    (`chat_room_page.dart:482-490`) scans runes for the first strong character:
    `U+0600–U+06FF` → RTL, `A-Z`/`a-z` → LTR, nothing → RTL. So an English
    message reads correctly inside an Arabic screen. (Note it does **not**
    handle Arabic Presentation Forms or other RTL scripts.)

26. **`_InitialAvatar` refuses numeric initials.** If the first non-space
    character matches `[0-9+]` it renders `Icons.person` instead — a name that
    is really just a phone number should not show a "+" in a circle
    (`chat_room_page.dart:594-599`).

27. **The ⋮ is invisible.** `ModerationMenu` defaults `iconColor` to
    `Colors.white` (`moderation_menu.dart:58`), and `chat_room_page.dart:233-242`
    does **not** pass one, on an app bar whose background is
    `AppTheme.surface` (white). Every other call site that sits on a light bar
    passes an explicit colour (`sponsored_ad_page.dart:203`,
    `each_worker_page.dart:411`). This is a live defect in the Flutter app; the
    web build should use `AppTheme.textPrimary`, and you should decide
    deliberately rather than reproducing the bug.

28. **Unread count has no ceiling in the data.** The UI caps the *display* at
    `99+`; `unread[phone]` itself grows unbounded via `FieldValue.increment(1)`.

29. **`markRead` on a non-existent thread would be refused** by the rules, since
    the resulting document would have no 2-element `participants`. In practice
    the room is only ever reached after `openThread` or from a thread that
    exists.

30. **`ChatsPage` is inside an `IndexedStack`.** `initState` runs once, on first
    visit to the tab. Re-selecting the tab does **not** refresh the list — the
    only refreshes are pull-to-refresh, the walk-back from a room, and the retry
    buttons. A message arriving while the user sits on another tab does not
    update the inbox until one of those fires.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Direct ports — no change needed

* The Firestore query shapes, cursors and page sizes map 1:1 onto the modular
  JS SDK (`query`, `where`, `orderBy`, `limit`, `startAfter`, `onSnapshot`,
  `writeBatch`, `setDoc(..., {merge:true})`, `increment`, `serverTimestamp`).
* `ChatThreadModel.idFor` is pure string work: `[a,b].map(s => s.replace(/[^0-9]/g,'')).sort().join('_')`.
  Careful: JS `Array.prototype.sort()` on strings is lexicographic by UTF-16
  code unit, same as Dart's default `List<String>.sort()`. Matching behaviour.
* `parseChatDate` maps to a small function over `Timestamp | Date | number | string | null`.
* The transaction in `openThread` → `runTransaction(db, async tx => {...})`.
* The composite index is already declared and deployed.

### 10.2 No browser equivalent — must be rebuilt

| Flutter | Browser |
| --- | --- |
| `image_picker` camera/gallery sheet | `<input type="file" accept="image/*">` for the gallery; `capture="environment"` for the camera on mobile browsers. **Desktop browsers have no camera row** — either hide it or fall back to `getUserMedia` + `<canvas>`. The two-row bottom sheet should collapse to a single file input on desktop. |
| `dart:io File` throughout `sendImage`/`Storage.uploadImage` | `File`/`Blob` from the input. `putFile` does not exist on web — use `uploadBytes` / `uploadBytesResumable`. Already called out in `webapp/_README.keep.md`. |
| `FlutterImageCompress.compressAndGetFile` (WebP/JPEG ladder) | Rebuild with `createImageBitmap` + `OffscreenCanvas.convertToBlob({type:'image/webp', quality})`. WebP encode support is universal in modern browsers; keep the JPEG fallback path. `keepExif: false` is free — canvas re-encode drops EXIF including GPS. |
| `ui.ImageDescriptor.encoded` (header-only pixel size) | `createImageBitmap(blob)` then read `.width/.height`, or `img.decode()`. There is no header-only read; you will decode. Budget memory accordingly. |
| `firebase_messaging` + APNs/FCM channels | A service worker (`firebase-messaging-sw.js`) plus a VAPID key, and the deployed origin added to Firebase Auth's authorised domains. Web push has no `channelId`, no `apns` block, and no foreground/background distinction in the same shape — `onMessage` fires only while a tab is focused. |
| `PushBanner` overlay (Android-only workaround) | On web there is no OS banner while the tab is focused, so the in-app banner becomes the **only** foreground notification on every platform, not just Android. Drop the `Platform.isIOS` branch and always draw it. |
| `SharedPreferences` for `BlockedUsers` | `localStorage` (key `blockedPhones`, a JSON string array). Keep the "local first, mirror second, union on sync" semantics exactly on the Firebase build — a block made offline must survive a later `syncFromServer`. On the new backend the list is the server's (M1–M3), as the site's /me/blocked reads it (W-2e) and the app's API build does (P-22a). |
| Reversed `ListView` (`reverse: true`) | A flex column with `flex-direction: column-reverse` and `overflow-y: auto`, or a virtualiser configured for reverse. Note that `scrollTop` semantics invert: `_onScroll`'s `pixels >= maxScrollExtent - 200` becomes "within 200px of the top" in a `column-reverse` container. |
| `RefreshIndicator` (pull to refresh) | No native equivalent. Replace with a visible refresh button in the المحادثات header, or a touch-only pull gesture. Do **not** silently drop the refresh path — it is the only thing that clears a stale unread badge after leaving a room. |
| `showModalBottomSheet` | A bottom sheet component (Radix Dialog / Vaul). Keep the RTL direction and the `18.r` top radius. |
| `SnackBar` | A toast. The app uses `ScaffoldMessenger` snackbars for send failures and a green top toast (`showDoneToast`, 4 s, `position: top`, `backgroundColor: Colors.green`, `horizontalMargin: 20.w`) for block/report confirmations. Two different affordances — keep them distinct. |
| `InteractiveViewer(minScale: 1, maxScale: 4)` | Pinch-zoom lightbox; `react-zoom-pan-pinch` or a CSS `touch-action` + wheel handler. |
| `flutter_screenutil` (400×800 design) | Everything is sized against a 400px-wide phone. On a desktop viewport the Flutter web build renders as a stretched phone. **This area needs real responsive design**: the inbox should become a two-pane master/detail above ~768px, with the thread list on the right (RTL) and the open room on the left. Nothing in the Dart anticipates this. |
| `ShaderMask` shimmer | A CSS `background-image: linear-gradient(...)` sweep with `background-position` animated over 1250 ms, or `mask-image`. Keep the single shared clock — synchronise by using one CSS animation name so all boxes share the document timeline. |
| `AnimatedScale` / `AnimatedOpacity` / `TweenAnimationBuilder` | CSS transitions/keyframes with the cubic-beziers in §7. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` — the app expects **every** animation to degrade to a static frame, not just be shortened. |
| `AppPageRoute` shared-axis transition | On the web the room is likely a route (`/chats/[chatId]`) or a pane. If you keep a route, replicate the 340 ms in / 260 ms out translate+fade with `sign = +1` for RTL. |
| `Directionality` / bidi bubble corners | `dir="rtl"` on the document, CSS logical properties (`border-start-start-radius` etc.), and `dir="auto"` on each message's text node, which reproduces `_directionOf` for free and handles more scripts than the rune scan does. |

### 10.3 Behaviour that changes on the web

1. **Reading a thread now leaks further.** The deployed rules are
   `allow read: if true` on `chats/**`, and a browser build puts that surface one
   `fetch` away from anyone with the bundle. The phone app has the same hole but
   a much higher friction floor. **Deploy `firestore.rules.next` before shipping
   the web build**, and consider tightening `read` to participants-only at the
   same time — nothing in the client depends on the open read.

2. **Anyone can currently forge a message.** With the shipped rules there is no
   `senderPhone == request.auth.uid` check. A web console makes this trivial.
   Same fix: ship `firestore.rules.next`.

3. **The Firebase SDK version wall.** `webapp/_README.keep.md` records that
   `flutter build web` dies inside `firebase_storage_web 3.6.22`. A React
   rebuild sidesteps this entirely by using the modular JS SDK directly — but
   note the phone app is on `cloud_firestore 4.17` and any rules or schema
   change has to keep both working.

4. **Storage CORS.** `images/` objects are fetched by URL, and derived variant
   URLs (`?alt=media`, tokenless) are fetched cross-origin. The bucket needs a
   CORS rule for the deployed origin before any chat photo will render.

5. **Image variant derivation still works.** `ImageVariants.urlFor` is pure
   string manipulation on the download URL and depends only on `images/` being
   publicly readable (`image_variants.dart:52-76`). Port it as-is:
   * Find `/o/`, take the percent-encoded object name up to `?`.
   * Split on the last `%2f` (case-insensitive) to get the object id.
   * Bail (`null` → use the URL you have) if the id does not start with `t2_`,
     or if it already ends with `_s`/`_m` before the extension.
   * Otherwise insert the suffix before the extension and replace the query with
     `?alt=media`.
   Then pick a rung with `bestFor(boxW, boxH)` = the first rung whose
   `shortEdge >= max(boxW, boxH)`, measured in **device pixels**
   (`logical × devicePixelRatio`), falling back to full.
   Browsers already do progressive decode, so the "preview underneath the
   full-size" `Stack` in `RemoteImage` can be replaced with `srcset`/`sizes` —
   which is simpler and better.

6. **`markRead` write amplification is worse on the web.** A browser tab left
   open on a busy thread fires one `setDoc` per incoming message (de-duped only
   by message id). Consider debouncing to, say, one write per 2 s while the tab
   is visible, and one on `visibilitychange`/`beforeunload`. The Flutter app does
   not do this; the tab lifetime is what makes it matter.

7. **The 25-message live window is a cost decision, not a UI one.** Keep it.
   A browser tab is *more* likely to be left open for hours than a phone screen,
   so an unbounded listener would be worse here, not better.

8. **No unread badge anywhere in the chrome today.** If you add one for the web
   (a tab title `(3) مقاولون`, a favicon dot, a nav badge) you are adding a
   feature, not porting one — and it needs a second listener over
   `where('participants','array-contains',me)` summing `unread[me]`, which the
   phone app deliberately never pays for.

9. **`window.focus` replaces "the room is open".** The Flutter room marks read
   on every incoming message while mounted. On the web, a background tab is
   still "mounted". Gate `markRead` on `document.visibilityState === 'visible'`
   or you will clear badges for messages nobody has seen.

10. **File-size guard.** `storage.rules` caps uploads at 8 MB. The Flutter app
    pre-checks this only for GIFs; everything else is compressed below the cap by
    construction. On the web, check `file.size` **before** the canvas re-encode
    for the GIF path, and rely on the re-encode for everything else — but add an
    explicit post-encode check, because a canvas re-encode of a very large PNG
    can still exceed 8 MB at quality 82.

### 10.4 Suggested React shape

```
app/(shell)/chats/page.tsx            → ChatsPage (list)
app/(shell)/chats/[chatId]/page.tsx   → ChatRoomPage
lib/chat/ids.ts                       → threadIdFor
lib/chat/firestore.ts                 → fetchThreads / watchRecentMessages /
                                        fetchOlderMessages / messageSnapshot /
                                        sendMessage / markRead / openThread
lib/chat/useThreads.ts                → the ChatThreadsState machine (§3)
lib/chat/useRoom.ts                   → the ChatRoomState machine, incl. the
                                        window-slide splice of §4.3
lib/moderation/blockedUsers.ts        → localStorage-backed singleton + a
                                        React context so the thread list
                                        re-filters on change
lib/moderation/contentFilter.ts       → the §6.2 port
```

Keep `useRoom`'s `older` and `recent` as two separate arrays exactly as the
cubit does, and derive `messages = [...older, ...recent]`. Merging them into one
array loses the invariant the splice depends on.

---

## Open questions

Things I could not verify from the code and did not want to assert:

1. **Ordering of a locally-pending message.** `sentAt` is a `serverTimestamp`, so
   on the writing client it reads back `null` for one snapshot. `parseChatDate`
   handles the *display*, but I did not verify how the Firestore local query
   engine positions a document with a null sort key under
   `orderBy('sentAt', 'desc')` — whether the just-sent message appears at the
   newest end immediately or flashes at the oldest end for one frame. Worth
   testing against the emulator before choosing whether the web build needs an
   explicit optimistic bubble.
2. **Whether `chats` documents are ever cleaned up.** Nothing in `backend/functions/` or
   `lib/` deletes a thread or a message, and `deleteAccount` skips `chats`
   entirely. I found no TTL policy in `firestore.indexes.json`
   (`fieldOverrides` set `ttl: false` for the fields it names, none of them
   chat's). Confirm with the console whether a TTL exists on `sentAt`.
3. **`AppVersionGate.current.mustUpdate` semantics** — I read only its use in
   `push_service.dart`, not `app_version_gate.dart` in full, so the exact
   condition under which a chat push is discarded is unverified.
4. **`showToast` / `showDoneToast` styling** beyond the four parameters at
   `lib/shared.dart:109-116` (it comes from the `flutter_styled_toast` package;
   its default text style and animation are not specified in this repo).
5. **Whether `_ChatsPageState` is ever rebuilt with a different `myPhone`.** The
   phone comes from `HomePage.widget.phone` and is not watched for changes, so
   an account switch inside a live session may leave the cubit holding the
   previous `_myPhone`. I did not trace the sign-out path far enough to confirm
   whether the whole tree is rebuilt (there is a `Phoenix` restart wrapper in
   `main.dart:140`, which suggests it is).
6. **The exact `deleteAccount` interaction with `participantNames`.** After a
   user deletes their account, their name stays denormalised on every thread
   document they were part of. That looks intentional given the privacy-policy
   text, but nothing states it explicitly.
