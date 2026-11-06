# حسابي — User profile and completeness

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`.
Every statement below was read out of the Dart/JS/rules source; anything not
verified is listed in §11.

Primary sources:

- `lib/ui/pages/profile_page.dart` (961 lines) — the حسابي tab
- `lib/ui/widgets/profile/profile_shell.dart` (827) — header, groups, tiles, sheet frame
- `lib/ui/widgets/profile/profile_sheets.dart` (1447) — every editing bottom sheet
- `lib/ui/widgets/profile/profile_sub_pages.dart` (423) — خدماتي / أعمالي السابقة
- `lib/ui/widgets/profile/completeness_card.dart` (104)
- `lib/data/models/profile_completeness.dart` (135)
- `lib/data/models/company_model.dart` (236) — `UserModel`
- `lib/logic/users_cubit/user_cubit.dart` (2270)
- `lib/data/web_services/users_firestore/users_firestore.dart` (1166)
- `lib/data/web_services/users_firestore/firebase_storage.dart`, `session.dart`, `functions_api.dart`
- `firestore.rules`, `firestore.rules.next`, `storage.rules`, `backend/functions/index.js`

---

## 1. Screens and entry points

### 1.1 The tab

حسابي is tab `_TabId.profile` of the bottom `NavigationBar` in
`lib/ui/pages/home_page.dart:194-203`. The bar's contents vary by role, so the
profile tab's *index* varies: an "أعلن" action destination is spliced into the middle at
`content.length ~/ 2` (`home_page.dart:214-226`), so a guest's bar is
`[home, publish, services, profile]` (profile at index 3 of 4), a signed-in user's is
`[home, services, publish, requests, chats, profile]` (index 5 of 6), and a moderator's is
`[home, services, requests, publish, chats, profile, admin]` (index 5 of 7). Tabs are lazily built and then
kept alive in an `IndexedStack` (`home_page.dart:341-361`), so profile scroll
position survives tab switches.

`ProfilePage` is constructed as:

```dart
ProfilePage(phone: widget.phone, requestServiceSignal: requestServiceSignal)
```

`widget.phone` is `HomePage.phone`: the phone read from `SharedPreferences['phone']` at
startup (`main.dart:290-318`), or the literal string `'guest'` when the user tapped
"continue as guest" on the welcome screen, which also sets the global `isGuestUser = true`
(`welcome_screen.dart:323-330`).

`requestServiceSignal` is an int counter bumped by `HomePage.openRequestService()`
(`home_page.dart:131-134`). Bumping it and selecting the profile tab makes
`ProfilePage` open the "اطلب خدمة" sheet in a post-frame callback
(`profile_page.dart:80-93`). It fires both from `initState` (if > 0) and from
`didUpdateWidget` when the value changes.

### 1.2 The حسابي scroll, top to bottom

A `ListView` with `padding: top 12.h, bottom 32.h`, on `AppTheme.surface` (white),
inside `SafeArea(bottom: false)`. `BlocBuilder<UsersCubit, UserStates>` with
`buildWhen: (p, c) => c is UserDataStates` (`profile_page.dart:116`) — i.e. the
page only rebuilds for profile-shaped states, never for feed pagination states.

1. **Notifications bell** — signed-in only. `NotificationsBell(iconSize: 22.r)`
   aligned `centerLeft`, padding `right: 16.w, bottom: 4.h`. Opens
   `NotificationsPage`. This is the app's only route to the inbox.
2. **`ProfileHeaderCard`** — avatar, name, role pill, city, and (contractors only)
   a three-stat strip. Not animated in.
3. Then, each wrapped in `EntranceAnimation(index: i, horizontal: false)`:
   - **guest** → `ProfileGuestCard` (its button runs `_signOut`)
   - **signed-in but `currentUserModel == null`** → `_ProfileLoadingCard` (retry)
   - **loaded** →
     - `VerificationStatusCard` (contractors only; renders `SizedBox.shrink()` for customers)
     - `ProfileCompletenessCard` (renders nothing at ≥70% or for customers)
     - `ProfileGroup 'الملف الشخصي'`
     - `ProfileGroup 'خدماتي و أعمالي'` (contractors only)
     - `ProfileGroup 'نشاطي'`
   - `CommissionPanel` (contractors only)
   - `ProfileGroup 'الحساب'`

### 1.3 Row-by-row entry points

**الملف الشخصي** (`_buildProfileGroup`, `profile_page.dart:196-231`)

| Row title | Value shown | Icon | Action |
|---|---|---|---|
| `الأسم` | `user.name`, or `أضف اسمك` when blank | `drive_file_rename_outline` | `_openEditName` → bottom sheet |
| `الصورة الشخصية` | `إضغط لتغيير صورتك` | `photo_camera_outlined` | `_updateProfileImage` (gallery picker, no sheet) |
| `نبذة عني` *(contractor only)* | `user.aboutMe`, or `قم بأضافه نبذه عنك لكي تصل إلي أصحاب العمل` | `my_library_books` | `_openAboutMe` → bottom sheet |
| `المدينة` | `user.location`, or `لم تحدد المدينة` | `location_on_outlined` | **none** — `showChevron: false`, no `onTap`. The city is set at signup and cannot be changed in-app. |

**خدماتي و أعمالي** (contractors only, `profile_page.dart:236-273`)

| Row | Value | Action |
|---|---|---|
| `الخدمات التي أقدمها` | `user.services.join(' * ')`, or `'لا توجد خدمات '` | push `ProfileServicesPage` |
| `سعر ساعة العمل` | `'${hourlyRate.trim()} ريال \ الساعه'`, or `لم تحدد سعر الساعه` | sheet |
| `أعمالي و مشاريعي السابقة` | `'${projects.length} مشروع'`, or `لم تضف أي مشروع بعد` | push `ProfileProjectsPage` |
| `صفحتي كما تظهر لطالب الخدمه` | — | push `EachWorkerPage(worker: user)` with the **in-memory** model (no re-read) |

**نشاطي** (`_buildActivityGroup`, `profile_page.dart:275-434`) — order as written:

- `أطلب تنفيذ خدمة أو مشروع` / `سيظهر طلبك للمقاولين` — **customers only** → ask-service sheet
- `إعلاناتي` / `الإعلانات الممولة التي نشرتها` — signed-in → `MySponsoredAdsPage(user:)`; if `currentUserModel == null`, toasts `جارٍ تحميل بياناتك، حاول بعد لحظة` and does nothing
- `إعدادات الإشعارات` / `اختر ما يصلك من تنبيهات` → `NotificationSettingsPage`
- `المفضلة` / `المقاولون الذين حفظتهم` → `SavedContractorsPage` (open to guests by design, though the whole group is behind sign-in in `build`)
- `الطلبات المحفوظة` — `AnimatedBuilder(animation: SavedRequests.instance)`; hidden entirely when the viewer is a customer with an empty list; value is `'${SavedRequests.instance.count} مشروع محفوظ'` or `احفظ المشاريع لتقدّم عروضك لاحقًا`
- `دفاتر أفكاري` — `AnimatedBuilder(animation: Ideabooks.instance)`; value `'${bookCount} دفتر · ${photoCount} صورة'` or `احفظ صور الأعمال التي تعجبك`
- `عرضي الافتراضي` / `وفّر وقتك عند التقديم على المشاريع` — contractors → `BidDefaultsPage`
- `متاح لاستقبال أعمال` — contractors; a `Switch` (`activeThumbColor: AppTheme.accent`), no chevron, `busy: _savingAvailability`; value `يظهر ملفك للعملاء كمتاح للعمل` / `سيظهر للعملاء أنك غير متاح حاليًا`; icon `event_available_outlined` / `event_busy_outlined`
- `عروضي` / `كل العروض التي قدمتها ونتائجها` — contractors → `MyOffersPage`
- `حاسبة تكلفة البناء` / `اعرف التكلفة التقريبية قبل أن تطلب` → `CostEstimatorPage`, whose `onRequestQuote` pops the estimator and re-opens the ask-service sheet pre-filled
- `منتجاتي` / `أدر منتجاتك وضع علامة مباع` — signed-in → `MyGoodsPage`
- `إضافه سلعة للبيع` / `أضف سلعة أو معدات للتأجير` → add-good sheet

**الحساب** (`_buildAccountGroup`, `profile_page.dart:436-487`)

- `تواصل معنا` / `واتساب الدعم` → `showSupportSheet` (lists `Moderators.phones`: `+966559020008`, `+966539783865`, each with WhatsApp / call / copy)
- `الحسابات المحظورة` / `إدارة من حظرتهم` → `BlockedAccountsPage`
- `سياسة الخصوصية` / `ما نجمعه ولماذا وكيف تحذفه` → `PrivacyPolicyPage`
- `الشروط والأحكام` / `اتفاقية استخدام منصة مقاولون` → `TermsPage`
- `تسجيل الخروج` (guests: `تسجيل الدخول`), red when signed in, `busy: isSigningOut`
- `حذف الحساب` / `حذف نهائي لا يمكن التراجع عنه` — signed-in only, red, `busy: isDeletingAccount`

### 1.4 Pushed sub-pages and sheets owned by this area

| Surface | Type | File |
|---|---|---|
| تعديل الأسم | bottom sheet | `profile_sheets.dart:183-259` |
| نبذة عن نفسك | bottom sheet | `profile_sheets.dart:276-360` |
| سعر ساعة العمل | bottom sheet | `profile_sheets.dart:366-441` |
| خدماتي | pushed page | `profile_sub_pages.dart:48-279` |
| أعمالي السابقة | pushed page | `profile_sub_pages.dart:284-351` |
| أضافة مشروع سابق | bottom sheet | `profile_sheets.dart:1305-1440` |
| إضافه سلعة للبيع | bottom sheet | `profile_sheets.dart:1127-1300` |
| ماذا تريد ؟ (اطلب خدمة) | bottom sheet | `profile_sheets.dart:513-1113` |
| توثيق الحساب | pushed page | `ui/pages/verification_page.dart` |

---

## 2. User journeys (numbered, step by step, including every branch)

### J1 — Opening حسابي

1. Tab selected → `ProfilePage.build`.
2. `_user` = `usersCubit.currentUserModel`; `_isSignedIn = !isGuestUser && _user != null`;
   `_isContractor = _isSignedIn && !_user!.wasCustomer`; `_isCustomer = _isSignedIn && _user!.wasCustomer`.
3. Branches:
   - **Guest** (`isGuestUser == true`): header shows `زائر`, avatar is a person icon on
     `AppTheme.tint`, role pill `زائر`, city line `لم تسجل الدخول`, no stat strip, no
     camera badge. Body is `ProfileGuestCard`: lock icon, `سجل الدخول لاستخدام حسابك`,
     `أنت تتصفح كزائر. سجل الدخول لتتمكن من نشر طلباتك و سلعك و تعديل بيانات حسابك.`,
     and a full-width `تسجيل الدخول` button that runs **`_signOut`** (unbind push, Firebase
     sign-out, clear stored phone, restart app).
   - **Signed in, profile not loaded** (`user == null`): `_ProfileLoadingCard` —
     `جاري تحميل حسابك…` / `إذا طال الانتظار تحقق من اتصالك بالإنترنت ثم أعد المحاولة.` /
     text button `إعادة المحاولة`. This card exists specifically so a failed read is not
     misdiagnosed as "guest" and handed a sign-out button (`profile_page.dart:148-157`).
   - **Customer**: header without the stat strip; no verification card, no completeness
     card (`ProfileCompleteness.of` returns 100% for `wasCustomer`), no "خدماتي و أعمالي"
     group, no commission panel. The نشاطي group leads with `أطلب تنفيذ خدمة أو مشروع`.
   - **Contractor**: everything.
4. Where the profile document was loaded: `HomePage.loadCurrentUserData()`
   (`home_page.dart:100-121`) calls `usersCubit.getCurrentUserData(phone)`, retrying once
   after a 2-second delay, then giving up silently. (On success it showed the commission
   pledge once: removed from the app, owner, 24 Oct 2026; P-3 f496bf8a; `shell.md` §6.4.)

### J2 — Retry a failed profile load

1. Tap `إعادة المحاولة`.
2. `_retryProfileLoad` reads `usersCubit.phone` (Firebase uid first, else stored phone);
   returns immediately if empty.
3. `await usersCubit.getCurrentUserData(phone)`.
4. On throw → red toast `تعذر تحميل حسابك، تحقق من الإنترنت`; otherwise `setState`.

### J3 — Edit name

1. Tap the name in the header (`InkWell`, disabled for guests/`null` user) or the `الأسم` row.
2. Guard: `if (user == null || isGuestUser) { showAlertToast('سجل الدخول لاستخدام حسابك'); return; }`.
3. `showEditNameSheet(context, cubit, phone: widget.phone, currentName: user.name)`
   opens `_EditNameSheet` in a `showModalBottomSheet(isScrollControlled: true, backgroundColor: transparent)`.
4. Sheet: title `تعديل الأسم`, one field pre-filled with the current name,
   `maxLength: 60`, hint `الأسم الجديد هنا`, then a `حفظ` button.
5. Tap `حفظ`:
   - `name = text.trim()`; if `name.length < 3` → inline banner `يجب ان لا يقل الأسم عن 3 أحرف`, no write.
   - `ContentFilter.rejectionReason(name)`; if non-null → banner with that message, no write.
   - `busy = true`, banner cleared.
   - `await cubit.updateNameFromCubit(context:, name:, phone: widget.phone)`.
   - On throw → `busy = false`, banner `تعذر إتمام العملية, برجاء المحاولة مرة أخرى`, sheet stays open.
   - On success → `Navigator.pop(true)`. The cubit already showed a green toast `تم تعديل الأسم`
     and emitted `UserDataStates`.
6. Caller `setState`s so the row re-renders.

### J4 — Change avatar

1. Tap the camera badge on the avatar, or the `الصورة الشخصية` row.
2. Guard: not signed in → toast `سجل الدخول لاستخدام حسابك`.
3. `uploadingAvatar = true` → the row shows a spinner in place of its chevron, and the
   avatar gets a 45%-black circular scrim with a white spinner.
4. `usersCubit.updateProfileImageUrl()`:
   - `ImagePicker().pickImage(source: ImageSource.gallery)`.
   - **If the user cancels** (`xFile == null`) → no upload, no write; the method still
     emits `UserDataStates` and returns normally, so the UI just stops spinning.
   - Otherwise `storage.uploadImage(file, basename)` → compresses to a 3-rung ladder and
     returns the full-size download URL.
   - `usersFirestore.updateImageUrl(url:, phone: cubit._currentPhone, wasCustomer:)`.
   - `currentUserModel.imageUrl = url`, emit `UserDataStates`.
5. On any throw → `uploadingAvatar = false`, red toast `تعذر رفع الصورة, برجاء المحاولة مرة أخرى`.
6. There is **no crop, no camera source, no remove-photo** action.

### J5 — Edit نبذة عني (contractor)

1. Row `نبذة عني` → `showAboutMeSheet`. (No guest guard here beyond `user == null`,
   because the row only renders for a loaded contractor.)
2. Sheet: title `نبذة عن نفسك`, subtitle `حتى 40 كلمة...`, textarea `maxLines: 6`,
   `maxLength: 600`, hint `حتى 40 كلمة...`, button `حفظ النبذه`.
3. Validation, in order:
   - empty after trim → `برجاء ملئ الحقل الخاص بالنبذه الشخصيه`
   - `_Limits.wordCount(text) > 40` → `يجب أن لا يتعدي عدد الكلمات 40 كلمه`
     (word count splits on `RegExp(r'\s+')`, so newlines count as separators)
   - content filter → its message
4. `await cubit.updateUserAboutMe(aboutMe, context)` → green toast `تم إضافه نبذه`,
   local model updated, `UserDataStates` emitted, sheet pops `true`.
5. Failure → banner `تعذر إتمام العملية, برجاء المحاولة مرة أخرى`, sheet stays open.

### J6 — Edit سعر ساعة العمل (contractor)

1. Row → `showHourlyRateSheet`, pre-filled with `currentRate.trim()`.
2. Sheet: title `سعر ساعة العمل`, subtitle `بالريال السعودي`, numeric field
   (`TextInputType.numberWithOptions(decimal: true)`, formatter `FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))`,
   `maxLength: 9`), hint `' سعر ساعة العمل هنا ....'`, button `حفظ`.
3. `_priceError(raw)`:
   - empty → `الحقل مطلوب`
   - `double.tryParse == null` → `أدخل رقماً صحيحاً`
   - `<= 0` → `يجب أن يكون الرقم أكبر من صفر`
   The banner shows `'سعر الساعة: ' + error`.
4. **The stored value is deliberately padded**: `rate: ' ${text.trim()}   '` — one leading
   space and three trailing spaces (`profile_sheets.dart:404`), "so the worker cards that
   print it verbatim keep rendering the same way". Every reader calls `.trim()`.
5. Success → green toast `تم تعديل سعر ساعه العمل`, local model updated, sheet pops `true`.

### J7 — Manage services (contractor)

1. Row `الخدمات التي أقدمها` → push `ProfileServicesPage(cubit:)`. White scaffold,
   app bar `خدماتي` (`AppTheme.appBar`: white, centred, bold 17.r black87 title, back arrow).
2. Top card explains: `اختر من القائمة حتى 10 خدمات تظهر لأصحاب العمل — الاختيار من القائمة هو ما يجعل العملاء يجدونك عند التصفية`.
3. `TradePicker(selected: _picked, maxSelection: 10)`: a search box (`ابحث عن تخصص`,
   folded through `normalizeArabic`), then a wrapped chip grid of all `jobs` (78 trades,
   `data.dart:400-478`), bounded to `maxHeight: 190.h` and scrollable. Empty search result
   shows `لا يوجد تخصص بهذا الاسم`. Exceeding `maxSelection` shows a `SnackBar`
   `يمكنك اختيار 10 تخصصات على الأكثر`.
4. `onChanged` filters out trades already on the account and, if any were, sets the inline
   error `هذه الخدمة مضافة بالفعل`.
5. Button label is `'إضافة الخدمات المحددة (${_picked.length})'` when more than one is
   ticked, else `'إضافه خدمه '`.
6. Tap add:
   - nothing picked → `اختر خدمة من القائمة أولًا`
   - `user.services.length + _picked.length > 10` → `لا يمكن إضافة أكثر من 10 خدمات`
   - otherwise **one write per trade, sequentially**; each success removes that trade from
     `_picked` before the next write, so a mid-list failure keeps what landed and leaves the
     rest ticked. A failure sets `تعذر إضافة الخدمة, برجاء المحاولة مرة أخرى` and returns.
   - Each successful `addNewService` shows its own green top toast `تم إضافه خدمه جديده`
     (2 s) and emits `UserDataStates`.
7. The list below shows each service as a row: red `delete_outline` (22.r) on the leading
   edge, the trade name, and a 9.r green dot. Empty → `AppEmptyState(icon: design_services,
   title: 'لم تضف أي خدمة بعد', message: 'أضف الخدمات التي تقدمها ليجدك العملاء الباحثون عنها.')`.
8. Delete: confirm dialog (`حذف الخدمة` / `هل تريد حذف "<trade>" من خدماتك ؟` / confirm `حذف`
   / cancel `إلغاء`). On confirm, that row's icon becomes a red spinner and every other
   row's delete is disabled (`removing == null` gate). Failure →
   `تعذر حذف الخدمة, برجاء المحاولة مرة أخرى`. Success removes it from the in-memory model.
   **No `UserDataStates` is emitted for a removal** — only the page's local `setState`.

### J8 — Past projects (contractor)

1. Row → push `ProfileProjectsPage`. App bar `أعمالي السابقة`.
2. On the new backend (both stacks: the app since API-ONLY f4894927, the site since PORTFOLIO-site fc05faa8) the
   list is read from `GET /me/portfolio` (core's `readPortfolio`), in the portfolio's own order (`ordinal, id`),
   **hidden rows included**: a project a moderator took off the public pages is still the owner's to see and to
   remove, and carries the badge `مخفي عن الزوار`. A failed read shows its sentence with `إعادة المحاولة`.
   (The Firebase app read `user.projects`, a raw `List` of maps on the user document, sorted by `date` descending.)
3. Empty → `AppEmptyState(icon: construction, title: 'لم تضف أي مشروع بعد',
   message: 'صور أعمالك السابقة تعطي العميل سبباً لاختيارك.')`.
4. Each card: name (13.r bold, green `#306543`), description (11.r black54, max 3 lines,
   ellipsis), and a 68.r rounded thumbnail on the trailing side.
5. Pinned bottom button `أضف مشروع جديد` → `showAddProjectSheet`.
6. Sheet ` أضافة مشروع سابق` / `أعمالك السابقة هي أفضل دعاية لك`:
   - name field, `maxLength: 100`, hint `أسم المشروع......`
   - description textarea, `maxLines: 8`, `maxLength: 600`, hint `أضف تفاصيل أكثر عن المشروع......`
   - `ProfileImagePicker` labelled `قم بأضافه صوره مشروعك` (fallback icon `construction`)
   - button `تاكيد`
   - Validation: any of name/description/image empty → `يجب وضع أسم و وصف للمشروع مع إرفاق صوره له`;
     then `ContentFilter.rejectionReasonForAll([name, comment])`.
   - Success → green toast `تم إضافة المشروع`, pop `true`.
7. **A project is removed, never edited.** Each card has `حذف` behind the confirm
   `هل تريد حذف "<title>" من أعمالك السابقة ؟`; B5 `DELETE /me/portfolio/:id`, where a 404 (already gone) counts as
   done. Success → `تم حذف المشروع` and the list is read again; failure → the API's sentence, or
   `تعذر حذف المشروع, برجاء المحاولة مرة أخرى`, and the row stays. An add is B4 `POST /me/portfolio`
   (`{uploadIds: [one upload], title, note}`), refused by name: `too_many_projects` (the 200th), and the conflicts
   `already_used`, `unknown_photo`, `not_a_contractor`, each with its sentence. (The Firebase app had no removal:
   `arrayUnion` was its only project write.)

### J9 — Availability toggle (contractor)

1. `متاح لاستقبال أعمال` switch.
2. `_savingAvailability = true` → the tile shows a spinner and the switch's `onChanged`
   becomes `null`.
3. `cubit.setAvailabilityFromCubit(next)`:
   - returns `false` when there is no model or the user is a customer;
   - returns `true` immediately when the value already matches (no write);
   - writes `{isAvailable: next}` merged onto `users/{phone}`;
   - on failure logs and returns `false` — **the local model is not touched**;
   - on success sets `me.isAvailable`, mirrors the flag onto any copy of this contractor
     already sitting in `workers` / `workersByRating`, emits `UserDataStates`.
4. `false` → red toast `تعذر تحديث حالتك، حاول مرة أخرى`.

### J10 — Profile completeness card (contractor)

1. `ProfileCompleteness.of(user)` runs on every build (pure, no I/O).
2. If `percent >= 70` (`shouldPrompt == false`) or there is no top gap, the card renders
   `SizedBox.shrink()`.
3. Otherwise: tinted card with `trending_up` icon, heading `'ملفك مكتمل ${percent}%'`,
   a `LinearProgressIndicator(value: percent/100, minHeight: 6.h, background: white,
   valueColor: accent)`, then the top gap's `label` (bold) and `why` (caption, line-height 1.6),
   then a full-width accent button whose label **is the gap's label**.
4. Tapping the button calls `_fixProfileGap(gap)`, which switches on `gap.label`
   (deliberately on the label, not an index — `profile_page.dart:667-681`):
   - `أضف تخصصاتك` → `_openServices()`
   - `حدد سعر ساعة العمل` → `_openHourlyRate()`
   - `اكتب نبذة عنك` → `_openAboutMe()`
   - `أضف صورة لملفك` → `_updateProfileImage()`
   - `أضف أعمالًا سابقة` → `_openProjects()`
5. The card disappears the moment the fix pushes the score to ≥70.

### J11 — Verification (contractor)

1. `VerificationStatusCard` sits **above** the completeness card. It renders for every
   status; customers get nothing.
2. Per status: heading `'توثيق الحساب: ${status.label}'` where label ∈
   `غير موثق` / `قيد المراجعة` / `موثق` / `مرفوض`, with icon+colour:
   - verified → `Icons.verified`, `AppTheme.accent` (`#306543`)
   - pending → `Icons.hourglass_top`, `#B07A05`
   - rejected → `Icons.error_outline`, `#C0392B`
   - unverified → `Icons.verified_outlined`, `black54`
3. Body copy:
   - verified: `يظهر لعملائك أنك مقاول موثق. هذا يزيد فرص اختيارك.`
   - pending: `استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.`
   - rejected: `لم يتم قبول الطلب. راجع السبب أدناه وأعد الإرسال.` plus, when
     `verificationNote` is non-empty, a white inset box with the note in the status colour.
   - unverified: `أضف رقم سجلك التجاري أو وثيقة العمل الحر ليظهر لعملائك أنك مقاول موثق.`
4. Button shown only when `status.canSubmit` (unverified or rejected), labelled
   `وثّق حسابك` or `إعادة إرسال الطلب` → pushes `VerificationPage`.
5. `VerificationPage`: document-type segmented pair (`السجل التجاري` / `وثيقة العمل الحر`),
   a digits-only number field (`maxLength: 20`, hint from the document type), an optional
   photo (`إرفاق صورة الوثيقة (مستحسن)`), and `إرسال الطلب`.
6. `submitVerificationFromCubit` returns a problem string or `null`:
   - not a contractor → `التوثيق متاح للمقاولين فقط`
   - `VerificationRules.describeProblem`: no digits → `أدخل رقم الوثيقة`; CR not exactly
     10 digits → `رقم السجل التجاري يتكون من 10 أرقام`; freelance outside 6–20 digits →
     `رقم الوثيقة غير صحيح`
   - photo upload failure → `تعذر رفع صورة الوثيقة، حاول مرة أخرى`
   - Firestore failure → `تعذر إرسال الطلب، حاول مرة أخرى`
7. On success the cubit **optimistically** sets `me.verificationStatus = pending` and
   `me.verificationNote = 'تم استلام طلبك وهو قيد المراجعة'` locally, emits `UserDataStates`,
   and the page pops with green toast `تم إرسال طلب التوثيق`. These fields are never sent
   back to Firestore (`UserModel.toJson` omits them).

### J12 — Public preview

`صفحتي كما تظهر لطالب الخدمه` pushes `EachWorkerPage(worker: user)` with the loaded
`UserModel` instance. No fetch, so the preview reflects unsaved local mutations exactly
as the profile does.

### J13 — Ask for a service (customer) — sheet lives in this file

Full detail belongs to the requests area; what this area owns is the entry point and the
draft store.

1. Opened from the نشاطي row, from `requestServiceSignal`, or from the cost estimator's
   `اطلب عرض سعر` (which pops itself first and passes `details`, `budgetMin`, `budgetMax`).
2. Guard: `user == null || isGuestUser` → toast `سجل الدخول لاستخدام حسابك`.
3. **Draft restore**: `_RequestDraftStore` keeps one draft per phone in
   `SharedPreferences` under `'askServiceDraft|<phone>'`, JSON-encoded, with a `savedAt`
   ISO timestamp. Drafts older than 7 days are deleted and not restored. A draft is only
   restored into a *pristine* sheet (no seeded details/budget/services/images/inspiration),
   so an estimator or ideabook pre-fill always wins. When restored, a notice
   `استعدنا مسودة طلبك غير المنشور` appears with a red `تجاهل` button that clears both
   screen and disk. Text changes are debounced at **600 ms**; a finished photo upload saves
   immediately; `dispose` flushes a pending debounce.
4. Fields: details textarea (`maxLength: 1000`), `TradePicker` (default `maxSelection: 5`),
   optional inspiration strip (removable, carried in from a دفتر أفكار), `SitePhotoPicker`
   (max `kMaxRequestImages = 6`), budget من/إلى (`maxLength: 9`, digit formatter,
   prefix `ريال`), maps URL (`maxLength: 500`, LTR, hint `https://maps.app.goo.gl/…`),
   and the `هذا الطلب عاجل` toggle (`#C62828` when on).
5. Publish validation: `<3` words → `لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات`;
   content filter; `budgetMin > budgetMax` (both > 0) → `أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية`;
   a pasted URL that fails `AskedService.mapsUrlOrEmpty` →
   `رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل`.
6. Duplicate check `cubit.hasSimilarOpenRequest(details)` compares Arabic-folded,
   whitespace-collapsed text against the customer's already-loaded open requests and, on a
   match, shows a confirm dialog `طلب مشابه منشور بالفعل` / `لديك طلب مفتوح بنفس التفاصيل.
   نشر طلب مكرر يوزّع العروض على طلبين ويربك المقاولين. هل تريد النشر على أي حال؟` with
   `إلغاء` / `نشر`.
7. Success → green toast `تم نشر الطلب`, the draft is cleared, sheet pops `true`.

### J14 — Add a good for sale — sheet lives in this file

1. Guard: `user == null || isGuestUser` → `سجل الدخول لاستخدام حسابك`.
2. Sheet `إضافه سلعة للبيع`: name (`maxLength: 100`, hint `إسم السلعة هنا بأختصار...`),
   price (numeric, `maxLength: 9`, hint `سعر السلعه`), `ProfileImagePicker` labelled
   `أرفق صوره للسلعه`, a switch `هل السلعة هي معدات ثقيلة للتأجير ؟`, button `إضافه ...`.
3. Validation: missing image or empty name →
   `يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه`; then `'سعر السلعة: ' + _priceError`;
   then the content filter on the name only.
4. `GoodModel` is built with `location: user.location`, `user: user.name`,
   `phone: user.phone`, `comment: 'comment'` (a literal placeholder), `date: DateTime.now().toString()`.
5. Success → green toast `تم إضافة منتج جديد`, and the sheet pops `true`. (The profile
   then showed the commission pledge again: removed from the app, owner, 24 Oct 2026;
   P-3 f496bf8a; `shell.md` §6.4.)

### J15 — Sign out

1. `isSigningOut = true` (row spinner).
2. `await PushService.instance.unbind()` — retires this device's FCM token first, so the
   next person on the device does not receive the previous user's pushes.
3. `await Session.signOut()` — ends the Firebase session (never throws).
4. `SharedPreferences.remove('phone')`.
5. `userPhone = null; isGuestUser = false;` — the in-memory globals, because
   `Phoenix.rebirth` does not re-run `main()`.
6. `restartApp(context)`: `Phoenix.rebirth` then, post-frame,
   `pushNamedAndRemoveUntil('/', ...)` through `PushService.instance.navigatorKey`.
   The reset of the route stack is required because the navigator key is a `GlobalKey` on a
   singleton and survives the rebirth (`main.dart:262-288`).

### J16 — Delete account

1. Confirm dialog: title `حذف الحساب`, message
   `هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.`,
   confirm `حذف الحساب` (red), cancel `إلغاء`.
2. `isDeletingAccount = true`; `await PushService.instance.unbind()`.
3. `await FunctionsApi().deleteAccount()` — loops the callable until `{done: true}`, up to
   25 rounds, then throws `StateError`.
4. Any throw → `isDeletingAccount = false`, red toast
   `تعذر حذف الحساب, برجاء المحاولة مرة أخرى`, nothing else changes.
5. Success → `Session.signOut()`, remove stored phone, clear globals, `restartApp`.

---

## 3. State model (cubit/bloc states and every transition)

### 3.1 `UsersCubit` (`Cubit<UserStates>`) — the profile-relevant surface

Fields that matter here:

- `UserModel? currentUserModel` — the single source of truth for the whole app's role
  checks. **Mutated in place** by every profile write.
- `String get phone` — `Session.phone` (the Firebase uid, which *is* the phone number)
  when non-empty, else `_storedPhone` (`user_cubit.dart:72-76`).
- `String get _currentPhone` — same, but throws `StateError` when empty.
- `UsersFirestore usersFirestore` — has its **own** `phone` field, set only by
  `gettUserDataByPhone`. Two writes rely on it rather than on the cubit's getter (see §4.3).

States emitted (`lib/logic/users_cubit/users_states.dart`):

| State | Emitted by (profile area) | Payload |
|---|---|---|
| `UserInitialStates` | constructor | — |
| `UserDataStates` | `getCurrentUserData`, `updateNameFromCubit`, `updateProfileImageUrl`, `addNewService`, `updateHourRateFormCubit`, `updateUserAboutMe`, `addNewProject`, `setAvailabilityFromCubit`, `submitVerificationFromCubit` | `userModel` |
| `UserGoodsStates` | `addNewGoodFromCubit2`, `setGoodAvailabilityFromCubit`, `deleteGood` | `goods`, `completed`, `error?` |
| `MyGoods` | `paginateMyGoods`, `setGoodAvailabilityFromCubit` | `goods`, `completed`, `error?` |
| `CustomersAskedServices` / `MyAskedServices` | `uploadAskedService` | request lists |

`ProfilePage` only listens for `UserDataStates` (`buildWhen`), so goods/requests traffic
never rebuilds the tab.

**Transitions that do NOT emit**: `removeUserService` (service deletion) — the sub-page
`setState`s locally instead. This is a real asymmetry: adding a service emits and toasts,
removing one does neither.

### 3.2 Per-widget state

| Widget | State | Notes |
|---|---|---|
| `_ProfilePageState` | `uploadingAvatar`, `isSigningOut`, `isDeletingAccount`, `_savingAvailability` | all `bool`, all drive a `busy` spinner on a tile |
| `_EditNameSheetState` | `busy`, `error?`, controller | `error` renders `ProfileErrorBanner` above the field |
| `_AboutMeSheetState` | `busy`, `error?` | same |
| `_HourlyRateSheetState` | `busy`, `error?` | same |
| `_AddProjectSheetState` | `busy`, `uploadingImage`, `imageUrl`, `error?` | image uploads before save |
| `_AddGoodSheetState` | `busy`, `uploadingImage`, `wasLargeEquipment`, `imageUrl`, `error?` | |
| `_AskServiceSheetState` | `busy`, `error?`, `isUrgent`, `services`, `images`, `inspiration`, `_restoredDraft`, `_draftTimer` | draft debounce 600 ms |
| `_ProfileServicesPageState` | `_picked`, `adding`, `removing?` (the trade being deleted), `error?` | |
| `_ProfileProjectsPageState` | `projects` (null while loading), `loadError`, `removing` (the id in flight); the list is read again after an add or a removal | |

Shared sheet contract (`profile_sheets.dart:29-33` (doc comment)): controllers are disposed; the write is
awaited before anything is called success; a failure keeps the sheet open and shows
`ProfileErrorBanner`; every `setState`/`context` use after an `await` is `mounted`-guarded.

### 3.3 Device-local stores read by this screen

`SavedRequests.instance` and `Ideabooks.instance` are `ChangeNotifier` singletons backed by
`SharedPreferences` and mirrored to Firestore. The profile rows wrap them in
`AnimatedBuilder`, so counts update live without any cubit involvement.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

Database: project `mokawlon-2c4da`. Persistence enabled, cache size unlimited
(`main.dart:52-56`).

### 4.1 Reads

| Purpose | Path / query | Notes |
|---|---|---|
| Load own profile | `users/{phone}` — `.doc(phone).get()` | `UsersFirestore.gettUserDataByPhone:193`. Throws `StateError('No user document found for $phone.')` when the document is missing. Also sets `UsersFirestore.phone`. |
| Public preview | none | `EachWorkerPage` is handed the in-memory model |
| Directory (affected by profile edits) | `users` where `wasCustomer == false` [+ `services array-contains <trade>`] [+ `location == <city>`] `orderBy('date', desc)` `limit(15)` | `paginateAllWorkers:232` |
| Top-rated | `users` where `wasCustomer == false` `orderBy('ratingScore', desc)` `limit(15)` | `ratingScore` is server-written only |
| معرض الأفكار | same shape as the directory, own cursor `ideas\|<service>\|<location>` | reads whole user docs to flatten `projects` |
| Matching contractors on publish | `users` where `wasCustomer == false` + `services array-contains <trade>` [+ `location`] `orderBy('date', desc)` `limit(perTrade=12)`, once per trade, ≤5 trades, ≤30 total | `findContractorsForTrades:371` |

**Pagination mechanics** (`users_firestore.dart:20-163`): one `_QueryCursor` per query
shape, keyed by a `cursorKey` string. `pageSize = 15`. `startAfterDocument(lastDoc)`.
A page shorter than 15 (or empty) marks the cursor `exhausted`, and an exhausted cursor
issues no further query at all (`QueryPage.end`). No `count()` aggregations anywhere.

Cubit-level caching: `cacheTtl = 5 minutes` per cache key, plus a family-wide in-flight
`Completer` map so a scroll-triggered load and a refresh cannot interleave.

### 4.2 Writes made by this area

All target `users/{phone}` unless stated. All are field-level `update()` or merged `set()`
— never a whole-document `set` (that shape is reserved for signup and would drop the
server-owned fields).

| Action | Write | Source |
|---|---|---|
| Edit name | `update({'name': name.trim()})` | `updateName:208` |
| Change avatar | `update({'imageUrl': url})` | `updateImageUrl:217` |
| Add service | `update({'services': FieldValue.arrayUnion([service])})` | `addNewService:226` |
| Remove service | `update({'services': FieldValue.arrayRemove([service])})` | `removeService:617` |
| Hourly rate | `update({'hourlyRate': ' <n>   '})` | `updateUserHourRate:438` |
| About me | `update({'aboutMe': aboutMe})` | `updateAboutMe:445` |
| Add project | `update({'projects': FieldValue.arrayUnion([{name, date, comment, imageUrl}])})` | `addProject:611` |
| Availability | `set({'isAvailable': bool}, merge: true)` | `setAvailability:589` |
| Verification claim | `verificationRequests/{contractorPhone}`, `set(request.toJson())` — replaces, never queues | `submitVerification:483` |
| Add good | `users/{phone}/goods/{good.date}`, `set(good.toJson())` | `addNewGood2:426` |
| Publish request | `users/{phone}/askedServices/{date}`, `set(askedService.toJson())` | `addAskedService:623` |
| Completed job (written from the **customer's** session) | `users/{contractorPhone}` transaction + `arrayUnion` on `jobsDone`, idempotent by `jobId = '{customerPhone}\|{serviceDate}'` | `recordCompletedJob:555`, called by `completeAskedServiceFromCubit` |
| Response-time stats (written from the **contractor's** offer flow) | `users/{contractorPhone}`, `set({'quoteResponses': increment(1), 'quoteResponseMinutes': increment(minutes)}, merge: true)`; only on a *first* offer, and only when the project was published within the last 14 days | `recordQuoteResponseTime:1078`, called by `UsersCubit._recordResponseTime:1106` |

`users/{phone}/goods` is also read as `orderBy('date', desc)` for منتجاتي
(`paginateMyGoods:523`) and written as `set({'isAvailable': bool}, merge: true)` on
`users/{phone}/goods/{date}`.

### 4.3 The phone-source subtlety (load-bearing)

Three different phone sources reach these writes:

- `updateName` is passed **`ProfilePage.widget.phone`** — the phone the tab was built with,
  i.e. `SharedPreferences['phone']` (`profile_page.dart:563-568` — `showEditNameSheet(..., phone: widget.phone, ...)`).
- `updateImageUrl`, `updateUserHourRate`, `addNewService`, `removeService`, `addNewGood2`
  are passed **`UsersCubit._currentPhone`** — Firebase uid first, stored phone as fallback.
- `updateAboutMe` and `addProject` take **no phone at all** and use
  `UsersFirestore._currentPhone`, which is only ever set inside `gettUserDataByPhone`
  (`users_firestore.dart:194`). If the profile document was never loaded through that
  method, both throw `StateError('UsersFirestore.phone is not set: ...')`.

Under `firestore.rules.next` (`isOwner(phone)` = `request.auth.uid == phone`) all three must
resolve to the same string or the write is denied. On the web this must collapse to one
source: the authenticated uid.

### 4.4 Server-owned fields on `users/{phone}`

Never written by the client, and `UserModel.toJson` deliberately omits every one
(`company_model.dart:161-193`):

`verificationStatus`, `verifiedAt`, `verificationNote`, `commulativeRating`, `ratingCount`,
`ratingScore`, `criteriaAvg`, `ratingUpdatedAt`, `assessments`, `comments`.

The comment at `company_model.dart:185-190` records why this is not tidiness: sending
`commulativeRating: null` on signup would be denied by the create rule and would break
account creation outright.

### 4.5 Full field list of `users/{phone}` as this area sees it

| Field | Type | Written by | Read as |
|---|---|---|---|
| `phone` | string `^\+[0-9]{6,15}$` | signup only (immutable afterwards) | doc id and field |
| `name` | string ≤120 (rules), ≤60 (UI) | name sheet | header, every card |
| `location` | string ≤60 | signup only | `المدينة` row, header |
| `date` | string (`DateTime.toUtc().toString()`) | signup | directory sort key |
| `serial` | string | signup (company CR, contractors) | not shown on حسابي |
| `imageUrl` | string ≤800 | avatar picker | avatar, cards |
| `hourlyRate` | string, padded `' n   '` | rate sheet | header stat + row |
| `aboutMe` | string ≤2000 (rules), ≤600 (UI) | about sheet | row + public page |
| `services` | list of strings from `jobs` | services page | row, directory filter |
| `projects` | list of `{name,date,comment,imageUrl}` | add-project sheet | count, gallery |
| `jobsDone` | list of `{id,title,completedAt}` | `recordCompletedJob` (customer's session) | header stat `أعمال منجزة` |
| `wasCustomer` | bool | signup | role everywhere |
| `isAvailable` | bool, **absent ⇒ true** | availability switch | switch, badges |
| `stars` | string | legacy | unused here |
| `goods`, `comments`, `assessments` | lists | legacy/frozen | not shown here |
| `commulativeRating` | num? | `onReviewWritten` | header `التقييم` |
| `ratingCount`, `ratingScore`, `criteriaAvg`, `ratingUpdatedAt` | server | `onReviewWritten` | reviews area |
| `quoteResponses`, `quoteResponseMinutes` | num, bounded 0..1e6 / 0..2.016e10 | offer flow | `responseLabel` |
| `verificationStatus` | `unverified\|pending\|verified\|rejected` | Admin SDK only | verification card |
| `verifiedAt`, `verificationNote` | string | Admin SDK only | verification card |

`UserModel.fromJson` is deliberately tolerant (`json_parsing.dart`): numbers stringify,
`NaN`/`Infinity` become the fallback, `'true'`/`0`/`1` parse as bools, missing lists become
empty growable lists, and `isAvailable` defaults to `true` when absent.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

### 5.1 `deleteAccount` — callable, the only one this area invokes

- Region pinned to `us-central1` (`FunctionsApi.region`, matching `TRIGGER_REGION` at `backend/functions/index.js:504`), timeout 2 minutes per call.
- **Request**: no payload at all. The server reads `request.auth.uid` and nothing else —
  "there is no 'delete somebody else's account' parameter to get wrong"
  (`backend/functions/index.js:2270-2276`).
- **Response**: `{done: boolean, deleted: number}`.
- **Client loop** (`functions_api.dart:32-44`): call repeatedly until `data['done'] == true`,
  max 25 rounds, then `throw StateError('deleteAccount never finished after 25 rounds')`.
- **Server behaviour**: 45-second time budget, 300 deletes per batch. Order:
  1. `users/{phone}/askedServices/*` — each request's `applications` and `plan`
     subcollections first, then the request document;
  2. `ACCOUNT_SUBCOLLECTIONS` = `goods, notifications, fcmTokens, blocked, saved,
     savedGoods, savedRequests, ideabooks, hires, reviews`;
  3. cross-path sweeps: `collectionGroup('reviews').where('raterPhone','==',phone)` and
     `collectionGroup('hires').where('contractorPhone','==',phone)` — both need
     COLLECTION_GROUP-scoped indexes, declared in `firestore.indexes.json`;
  4. `users/{phone}` document — **last**, so an interrupted purge is resumable;
  5. `admin.auth().deleteUser(phone)`; `auth/user-not-found` is normal and ignored.
- **Errors**: `unauthenticated` ('sign-in required') when there is no uid;
  `internal` ('purge failed' / 'account delete failed'). A failure in the cross-path sweep
  deliberately returns `{done: false}` instead of throwing, because by then the subtree is
  already gone and only another call can finish the job.
- **Client failure handling**: any throw → toast `تعذر حذف الحساب, برجاء المحاولة مرة أخرى`
  and the session is left intact.

### 5.2 Functions this area triggers indirectly

- **`onVerificationRequestCreated`** — fires on the `verificationRequests/{phone}` write.
  Only it (Admin SDK, rules bypassed) may set `verificationStatus`/`verifiedAt`/
  `verificationNote` on the user document. The client's optimistic `pending` is a local
  mirror only.
- **`onReviewWritten`** — recomputes `commulativeRating`, `ratingCount`, `ratingScore`,
  `criteriaAvg`, and posts an inbox row. Relevant here because the header's `التقييم` stat
  reads `commulativeRating`, and the "زero reviews" shape is `{commulativeRating: 0,
  ratingCount: 0, criteriaAvg: {}}` with `ratingScore` deleted.
- **`onAskedServiceCreated`** — the request fan-out; the ask-service sheet deliberately does
  **not** notify contractors itself (doing both would double-notify, `user_cubit.dart:2053-2066`).
- **`verifyOtp`** (auth area) — mints the Firebase custom token whose **uid is the phone
  number**. Everything in §8 depends on that.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Length caps enforced at the point of entry (`_Limits`, `profile_sheets.dart:49-68`)

| Constant | Value | Applied to |
|---|---|---|
| `name` | 60 | name field |
| `aboutMe` | 600 | about-me textarea |
| `serviceDetails` | 1000 | request details |
| `goodName` | 100 | good name **and** project name |
| `price` | 9 | hourly rate, good price, budget min/max |
| `projectComment` | 600 | project description |
| — | 500 | request maps URL |
| — | 20 | verification document number |

`CustomField` renders the character counter only when `maxLength != null && maxLines > 1`
(`custom_textformfield.dart:80-83`), so single-line fields silently truncate at the cap.

### 6.2 Field-by-field rules and exact messages

**Name**
- `trim().length < 3` → `يجب ان لا يقل الأسم عن 3 أحرف`
- content filter → `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.`
- write failure → `تعذر إتمام العملية, برجاء المحاولة مرة أخرى`
- success toast → `تم تعديل الأسم`

**About me**
- empty → `برجاء ملئ الحقل الخاص بالنبذه الشخصيه`
- `> 40` words (split on `\s+`) → `يجب أن لا يتعدي عدد الكلمات 40 كلمه`
- content filter, write failure as above
- success toast → `تم إضافه نبذه`

**Hourly rate** (`_priceError`, prefixed `سعر الساعة: `)
- empty → `سعر الساعة: الحقل مطلوب`
- unparseable → `سعر الساعة: أدخل رقماً صحيحاً`
- `<= 0` → `سعر الساعة: يجب أن يكون الرقم أكبر من صفر`
- success toast → `تم تعديل سعر ساعه العمل`

**Services**
- nothing ticked → `اختر خدمة من القائمة أولًا`
- would exceed 10 → `لا يمكن إضافة أكثر من 10 خدمات`
- already on the account → `هذه الخدمة مضافة بالفعل`
- picker cap → SnackBar `يمكنك اختيار 10 تخصصات على الأكثر`
- add failure → `تعذر إضافة الخدمة, برجاء المحاولة مرة أخرى`
- delete failure → `تعذر حذف الخدمة, برجاء المحاولة مرة أخرى`
- add success toast → `تم إضافه خدمه جديده`

**Project**
- any of name/description/image missing → `يجب وضع أسم و وصف للمشروع مع إرفاق صوره له`
- content filter over **both** text fields (first problem wins)
- image upload failure → `تعذر رفع الصورة, برجاء المحاولة مرة أخرى`
- success toast → `تم إضافة المشروع`

**Avatar**
- upload/write failure → toast `تعذر رفع الصورة, برجاء المحاولة مرة أخرى`
- cancelled picker → silent no-op

**Availability**
- failure → toast `تعذر تحديث حالتك، حاول مرة أخرى`

**Good**
- missing image or empty name → `يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه`
- price → `سعر السلعة: <price error>`
- content filter on the name
- success toast → `تم إضافة منتج جديد`

**Request** — see J13 §5–6.

**Verification** — see J11 §6.

**Sign-in required** (guests hitting an owner action) → `سجل الدخول لاستخدام حسابك`
**Profile still loading** (إعلاناتي, publish ad) → `جارٍ تحميل بياناتك، حاول بعد لحظة`
**Profile load failed** → `تعذر تحميل حسابك، تحقق من الإنترنت`
**Delete failed** → `تعذر حذف الحساب, برجاء المحاولة مرة أخرى`

### 6.3 The content filter (`lib/logic/moderation/content_filter.dart`)

Applied to the name, the about-me, project name+description, good name, and request details.

- Text is lowercased, folded through `normalizeArabic` (strips tatweel `U+0640` and harakat
  `U+064B`–`U+0652`; folds أ/إ/آ/ٱ/ء→ا, ة→ه, ى→ي, ئ→ي, ؤ→و), then de-leetified:
  `0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s`.
- Tokenised on `RegExp(r'[^؀-ۿa-z0-9]+')`.
- Whole-word matching only, plus Arabic proclitic stripping, longest first:
  `وال, فال, بال, كال, لل, ال, و, ف, ب, ل, ك`. Only the prefix is stripped and the
  remainder must be a full list entry (so "الكسارة" → "كساره" passes).
- Blocked set: 30 folded Arabic terms plus 27 English terms (see the file for the list).
- Single message for every hit: `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.`
  The matched word is deliberately never echoed.

### 6.4 The completeness algorithm (`profile_completeness.dart`, verbatim)

```
if (user.wasCustomer) return ProfileCompleteness(percent: 100, gaps: []);

score = 0
services.isNotEmpty        ? score += 35 : gap('أضف تخصصاتك',       35,
    why: 'بدون تخصصات لن تصلك إشعارات المشاريع الجديدة ولن تظهر في نتائج العملاء')
hourlyRate.trim().isNotEmpty ? score += 20 : gap('حدد سعر ساعة العمل', 20,
    why: 'العملاء يقارنون الأسعار قبل التواصل')
aboutMe.trim().isNotEmpty    ? score += 20 : gap('اكتب نبذة عنك',      20,
    why: 'اشرح خبرتك ونوع الأعمال التي تنفذها')
imageUrl.trim().isNotEmpty   ? score += 15 : gap('أضف صورة لملفك',     15,
    why: 'الملفات التي تحمل صورة تحظى بثقة أكبر')
projects.isNotEmpty          ? score += 10 : gap('أضف أعمالًا سابقة',   10,
    why: 'صور أعمالك السابقة أقوى دليل على جودة تنفيذك')

gaps.sort((a, b) => b.weight.compareTo(a.weight))   // most costly first
```

- `percent` ∈ {0,10,15,20,25,30,35,45,…,100} — every subset sum of {35,20,20,15,10}.
- `isComplete` ⇔ `gaps.isEmpty` ⇔ 100%.
- `topGap` = `gaps.first` (highest weight; ties keep source order — `hourlyRate` before
  `aboutMe`, both weight 20, because Dart's `List.sort` is not stable but the comparator
  returns 0 and the insertion order is rate-then-about).
- `shouldPrompt` ⇔ `percent < 70`. So the card is invisible at 70, 75, 80, 85, 90, 100 —
  i.e. a contractor who has trades + rate + about (75) never sees it again even without a
  photo or portfolio.
- **`services`, `projects` are checked with `isNotEmpty`; the three strings with
  `trim().isNotEmpty`** — a whitespace-only about-me does not count (tested,
  `test/prefs_and_profile_test.dart:185-190`).
- Note the interaction with §J6: because the stored `hourlyRate` is `' 120   '`, the trim
  check is what makes it count.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

All motion tokens live in `lib/styles/motion.dart` and every one of them degrades to a
static frame when `MediaQuery.disableAnimationsOf(context)` is true.

| Token | Value |
|---|---|
| `AppMotion.fast` | 140 ms |
| `AppMotion.medium` | 260 ms |
| `AppMotion.slow` | 340 ms |
| `AppMotion.deliberate` | 520 ms |
| `AppMotion.shimmer` | 1250 ms |
| `AppMotion.enter` | `Curves.easeOutCubic` |
| `AppMotion.exit` | `Curves.easeInCubic` |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` |
| `AppMotion.pop` | `Curves.easeOutBack` |
| `AppMotion.stagger` | 55 ms |
| `AppMotion.maxStaggerIndex` | 6 |

**Profile group entrance** (`EntranceAnimation`, `horizontal: false`)
- Trigger: first build of each group.
- `delay = clamp(index, 0, 6) * 55 ms`; `total = 260 + delay`; curve
  `Interval(delay / total, 1, curve: easeOutCubic)`.
- Animates `opacity 0→1` and `translateY (1-v) * 14 px → 0`. No horizontal travel.
- Indices for a contractor: 0 verification, 1 completeness, 2 الملف الشخصي,
  3 خدماتي و أعمالي, 4 نشاطي, 5 commission panel, 6 الحساب — so the last group starts
  330 ms in and finishes at 590 ms.
- The header card is deliberately excluded ("sliding it as well makes the whole tab look
  like it is settling twice", `profile_page.dart:122-124`).

**Tab switch** (`home_page.dart:46-50`, `home_page.dart:272-291`, `home_page.dart:330-341`)
- `AnimationController(duration: 260 ms)`, driven `forward(from: 0.35)` on a change.
- Animates the whole `IndexedStack`: `opacity = value`, `scale = 0.98 + 0.02 * value`.
- Skipped entirely under reduced motion.

**Selected tab icon** (`_LiftedIcon`) — 260 ms, `easeOutBack`, `translateY -2px * v`,
`scale 1 + 0.08 * v`.

**Bottom sheets** — Flutter framework defaults, not app code: enter 250 ms, exit 200 ms,
curve `Easing.legacyDecelerate` = `Cubic(0, 0, 0.2, 1)`; barrier `Colors.black54`; drag to
dismiss with a 0.5 progress threshold and a 700 px/s fling velocity.

**Page pushes** — `AppPageTransitionsBuilder` is installed on `ThemeData` for **Android
only**; iOS keeps `CupertinoPageTransitionsBuilder` so the edge-swipe back gesture survives.
The Android transition: 340 ms in / 260 ms out, `emphasized` in and `easeInCubic` on
reverse, travel 40 px along the reading direction (RTL ⇒ incoming from the left),
outgoing page moves 0.6× as far and fades to 0.65 opacity. Reduced motion ⇒ plain fade.

**Empty states** (`AppEmptyState`) — the tinted 84.r disc scales in over 520 ms with
`easeOutBack` (opacity clamped to ≤1 because the curve overshoots); the title, message and
action fade+rise 12 px with delays of 60 / 110 / 160 ms over `520 + delay` ms.

**Progress / busy indicators**
- Avatar upload: a 45%-black circular scrim with a 26.r white `CircularProgressIndicator`
  (`strokeWidth: 2.5`).
- `ProfileTile(busy: true)`: the trailing chevron is replaced by an 18.r spinner
  (`strokeWidth: 2`) in the accent (or red, if destructive) colour, and `onTap` is nulled.
- `ProfileActionButton(busy: true)`: 18.r white spinner, button disabled, background
  drops to 60% alpha.
- Completeness bar: a plain `LinearProgressIndicator` with a fixed `value` — **it does not
  animate between values**; a re-render jumps to the new percentage.

**Not animated**: the completeness card's appearance/disappearance, the availability
switch beyond Material's own thumb transition, and the verification card.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Identity

There are two rulesets in the repo. **`firestore.rules` (live)** predates Firebase Auth:
"this app has no Firebase Auth … treat the data here as publicly writable"
(`firestore.rules:5-22`). **`firestore.rules.next` (staged)** requires
`request.auth.uid == phone`. The app already mints sessions: `verifyOtp` returns a custom
token whose **uid is the phone number**, `Session.signIn` exchanges it, and
`Session.migrationRequired = true` forces anyone whose stored phone has no Firebase session
back through login (`session.dart:119-143` and `main.dart:311-317`, `main.dart:311-316`).

`UsersCubit.phone` therefore prefers `FirebaseAuth.currentUser.uid` over the stored phone,
precisely so a write and a rule agree (`user_cubit.dart:59-76`).

### 8.2 Who sees what

| Surface | Visibility |
|---|---|
| `users/{phone}` document | `allow read: if true` in **both** rulesets — the whole directory is public, guests included |
| حسابي tab | anyone, including guests (guest card instead of controls) |
| Verification card | contractors only, and only on their own profile |
| Completeness card | contractors only, own profile, `< 70%` |
| `verificationRequests/*` documents and `verificationDocs/` storage objects | only the two moderator phones (`+966559020008`, `+966539783865`) and the Admin SDK |
| `users/{phone}/hires` | live rules: public; `.next`: only the customer and the contractor |

### 8.3 What the rules enforce on a profile write (`firestore.rules.next:320-422`)

`allow create` (signup): `isOwner(phone)` + `sizeOk()` (fewer than 60 top-level fields) +
`looksLikePhone(phone)` + `data.phone == phone` + `serverOwnedOnCreate` for
`verificationStatus:'unverified'`, `verifiedAt:''`, `verificationNote:''`,
`commulativeRating:0`, `ratingCount:0`, `ratingScore:0`, `criteriaAvg:{}`,
`ratingUpdatedAt:''`, `assessments:[]`, `comments:[]` + `isBool('isAvailable')` +
`isString('name',120)` + `isString('location',60)` + `isString('imageUrl',800)` +
`isString('aboutMe',2000)` + `respondsStatsBounded()`.

`allow update`, branch A (the profile edit path): `isOwner(phone)` + `sizeOk()` +
`data.phone == resource.data.phone` (the phone is immutable) + `serverOwnedOnUpdate` for
all ten server fields + the same four string caps + `isBool('isAvailable')` +
`respondsStatsBounded()` (`quoteResponses` 0..1 000 000, `quoteResponseMinutes` 0..20 160 000 000).

`allow update`, branch B: `signedIn()` and the diff touches **only** `jobsDone`, which must
be a list of ≤2000 that either appears for the first time with exactly one element or grows
by exactly one — this is `recordCompletedJob` writing the *contractor's* document from the
*customer's* session.

`allow delete: if isOwner(phone)`. Note the rules comment: deleting the document does not
delete its subcollections, which is why `deleteAccount` exists.

**Not bounded by any rule**: `hourlyRate` length, `services` length/contents, `projects`
length/contents. The 10-services cap and the 78-entry trade list are **UI-only**
conventions today. `sizeOk()` counts top-level fields, not array lengths.

The live ruleset differs only in dropping `isOwner`/`signedIn` — i.e. today any anonymous
caller can write any user document that satisfies the shape checks. Do not port that.

### 8.4 Storage (`storage.rules`)

- `images/{objectId}` — `allow read: if true`; write allowed for any request under
  8 MiB with `contentType` matching `image/.*`. Avatars, portfolio photos, goods and
  request photos all live here.
- `verificationDocs/{contractorPhone}/{objectId}` — read only for the two moderator uids;
  write bounded the same way. The app persists the **storage path**, never a download URL,
  because a Firebase download token bypasses these rules.
- Everything else: `allow read, write: if false`.

---

## 9. Edge cases, races and guards

1. **Failed profile read ≠ guest.** `_ProfileLoadingCard` exists because the guest card's
   button runs `_signOut`; showing it to a real account over a network blip genuinely
   logged people out (`profile_page.dart:148-157`).
2. **Two retry layers.** `HomePage.loadCurrentUserData` retries once after 2 s; حسابي's own
   `إعادة المحاولة` is the manual third attempt and reads the phone off the cubit rather
   than the route.
3. **Availability double-tap.** `_savingAvailability` nulls the switch's `onChanged` while
   the write is in flight, so a state the server never saw cannot be shown.
4. **Optimism is one-directional.** Every write mutates `currentUserModel` **after** the
   Firestore call resolves. Failures leave the model untouched, which is why the sheet stays
   open with a banner instead of popping.
5. **Sequential service writes.** Adding N trades is N round trips, each removing its trade
   from `_picked` on success — so a failure at trade 3 of 5 keeps 1 and 2 and leaves 4 and 5
   ticked for a retry.
6. **Service removal emits nothing**, so any other widget bound to `UserDataStates` keeps
   rendering the deleted trade until something else emits.
7. **Cancelled image picker** is indistinguishable from success at the call site:
   `updateProfileImageUrl` returns normally and emits `UserDataStates` with no change.
8. **`updateAboutMe` / `addProject` depend on `UsersFirestore.phone`**, set only by
   `gettUserDataByPhone`. If the model arrived by any other path they throw `StateError`,
   which the sheets report as the generic failure.
9. **Name writes use the route's phone**, not the session uid (§4.3). Under the staged rules
   a mismatch is a silent `permission-denied`.
10. **Guest guards are inconsistent by design.** `_openEditName`, `_openAskService`,
    `_openAddGood`, `_updateProfileImage`, `_openMyOffers` all check `isGuestUser`;
    `_openAboutMe`, `_openHourlyRate`, `_openServices`, `_openProjects` check only
    `user == null` — safe today only because those rows do not render for guests.
11. **Draft store races** (ask-service): the debounce is cancelled *before* clearing on
    publish so a pending 600 ms timer cannot resurrect a published draft; `dispose` flushes a
    pending save while the controllers are still alive; a draft is never restored over a
    seeded sheet; restored `services` are filtered against `jobs` so a renamed trade is dropped.
12. **`hasSimilarOpenRequest` only sees loaded requests** — it is free but silently
    ineffective if "طلباتي" was never opened.
13. **`isAvailable` and every other new bool default to `true`/absent-tolerant**, because a
    server-side `where('isAvailable', '==', true)` would exclude the entire pre-existing
    contractor base (documents lacking the field are not matched). This is why availability
    is filtered client-side.
14. **`commulativeRating` can be `NaN`** in old documents; `asNullableNum` maps non-finite
    values to `0` while keeping `null` distinct, because the UI uses `null` for "not rated".
    The header's `_ratingLabel` shows `جديد` when the rating is null, non-finite, or ≤0 —
    deliberately **not** gated on the legacy `assessments` array, which is empty post-migration
    (`profile_shell.dart:238-250`).
15. **Sign-out ordering matters**: push token first (else the next user on the device gets
    the previous user's notifications), then the Firebase session (else a valid
    `request.auth.uid` outlives the app's own routing), then the stored phone, then the
    in-memory globals, then `Phoenix.rebirth` **and** a route-stack reset.
16. **Account deletion is resumable and idempotent**; the account document is deleted last
    and the Auth record after it, so a live token cannot re-create the account
    (`firestore.rules.next` grants `create` to whoever holds a uid equal to the phone).
17. **Deleting an account deletes the reviews that account wrote on other people's
    profiles**, which recomputes those contractors' aggregates via `onReviewWritten`.
18. **The 402 note**: several comments state Firebase Storage is answering 402 for every
    file, and `RemoteImage`/`RemoteAvatar` degrade to an asset or icon rather than a broken
    image glyph. Do not assume images resolve.
19. **`adjustCursor(controller, setState)`** (`shared.dart:66-74`) is called from every
    field's `onTap`. Its `setState;` line is a no-op expression; the function only nudges the
    caret to the end when it sits one character short. Nothing on the web needs it.
20. **Two fields on a contractor's own profile document are written by other people's
    sessions**: `jobsDone` (by the customer who marks a project complete) and
    `quoteResponses`/`quoteResponseMinutes` (by the contractor's own offer flow, but on a
    document keyed by their phone rather than by the acting session in the general case).
    This is exactly why `firestore.rules.next` needs its second `allow update` branch, and
    why `respondsStatsBounded()` exists — the counters are a public claim the client
    increments itself. The header's `أعمال منجزة` stat is `jobsDone.length`, rendered raw.
21. **`responseMinutes` needs three data points**: `UserModel.responseMinutes` returns
    `null` below `quoteResponses < 3` or a non-positive total, so `responseLabel`
    (`خلال ساعة` / `خلال N ساعات` / `خلال يوم` / `خلال يومين` / `خلال N أيام`) is absent for
    new contractors. It is **not** rendered on حسابي — only on the cards and the public
    profile — but it lives on the same document this area edits.
22. **RTL is app-wide** via `locale: Locale('ar')` and `supportedLocales: [Locale('ar')]`
    (`main.dart:194-200`), but roughly twenty screens still wrap themselves in an explicit
    `Directionality(rtl)`, and several rows hand-simulate RTL by putting the icon first in a
    logical `Row`. `Icons.chevron_right` is used because Material's directional icons carry
    `matchTextDirection: true` and therefore *draw* pointing left under RTL
    (`profile_shell.dart:120-131`).

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 No browser equivalent — must be rebuilt differently

| Flutter thing | Web replacement |
|---|---|
| `ImagePicker(source: gallery)` + `File` | `<input type="file" accept="image/*">`; there is no gallery/camera distinction. Keep the same "cancel is a silent no-op" behaviour. |
| `flutter_image_compress` 3-rung ladder (WebP→JPEG fallback, EXIF stripped, quality 78/80/82, short edges 240/480/1280, long-edge caps 360/720/1920) | Browser-side `canvas`/`createImageBitmap` + `canvas.toBlob('image/webp', q)`, or move compression to a Cloud Function. **The ladder is load-bearing**: `ImageVariants.urlFor` derives sibling URLs by string surgery on the download URL and only when the object id starts with the scheme marker `t2_`. If the web uploader does not write all three rungs, it must not emit the marker, or every list will request URLs that 404. |
| `SharedPreferences` | `localStorage`. Keys used by this area: `phone`, `askServiceDraft\|<phone>`, `savedRequests`, `savedGoods`, `savedContractors`, ideabooks, notification prefs, bid defaults. |
| `Phoenix.rebirth` + `pushNamedAndRemoveUntil('/')` | `window.location.assign('/')` after clearing state — but the whole reason that dance exists (a `GlobalKey` navigator surviving the rebuild) has no web analogue. |
| `flutter_styled_toast` toasts | A top-anchored toast component: 4 s, `#F44336`-ish `Colors.redAccent` for errors, `Colors.green` for success, 20 px horizontal margin. The service-added toast is 2 s. |
| `showModalBottomSheet` | On mobile widths, a bottom sheet with the same 22 px top radius, 42×4 grabber, and keyboard-inset padding (`MediaQuery.viewInsets.bottom` → `visualViewport` on web, or just let the browser scroll). On desktop widths a centred modal reads better; the app has no desktop layout to copy. |
| `MediaQuery.viewInsetsOf(context).bottom` keyboard padding | iOS Safari's `visualViewport` API; there is no equivalent inset on desktop. |
| `flutter_screenutil` (`designSize: 400×800`, `.r/.w/.h/.sp`) | Every number in this document is a *design* pixel against a 400 px-wide artboard. Do **not** scale linearly on the web; convert to a fixed rem/px scale and a max content width. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)`. |
| `PushService` FCM token bind/unbind | Firebase Web Messaging with a service worker, or drop it. Sign-out must still retire the token. |
| WhatsApp `whatsapp://send` URIs | `https://wa.me/<phone>?text=<encoded>` — the custom scheme will not resolve in a browser. `tel:` links do. |
| Android/iOS page transitions | The 40 px RTL shared-axis slide is easy to reproduce with CSS, but the iOS edge-swipe back gesture it deliberately preserves has no web analogue — use browser history. |

### 10.2 Changes forced by the web

1. **One phone source.** Collapse §4.3's three sources into the Firebase Auth uid. Every
   profile write should target `users/{auth.currentUser.uid}`. The uid *is* the E.164 phone
   number (`+` then 6–15 digits) — the web must not normalise or reformat it.
2. **Deploy `firestore.rules.next` before shipping the web app**, or a web client is writing
   into a database where any anonymous caller can overwrite any profile. The web SDK makes
   this trivially exploitable from the browser console.
3. **The 402 Storage state** means the web app must have the same graceful fallbacks:
   an `onerror` handler that swaps in the role asset (`owner1.png` for customers,
   `const.png` for contractors) or an icon, never a broken-image glyph.
4. **RTL should be real** (`<html dir="rtl" lang="ar">`) rather than hand-simulated.
   Anywhere this spec says "icon first in the row so RTL puts it on the right", that is a
   Flutter workaround; in CSS use logical properties and let `dir=rtl` do it.
5. **`hourlyRate` padding** (`' 120   '`) must be preserved on write for compatibility with
   the mobile app's verbatim renderers, and every read must `.trim()`. A web app that writes
   a clean `'120'` is fine for the web but changes what the Flutter cards render.
6. **`user.projects` is an array on the user document**, not a subcollection. Adding a
   project is an `arrayUnion`; there is no edit and no delete. If the web adds either, it
   must read-modify-write the whole array (and `arrayRemove` needs a byte-identical map).
   On the new backend this note no longer applies: a project is a row of its own, added by B4 and removed by B5
   on both stacks (J8, points 2 and 7), and the site's `/me/portfolio` is that page.
7. **Firestore array limits**: `services` and `projects` are unbounded by rules. A web
   client should enforce the same 10-service cap and should consider bounding `projects`,
   since the document also carries `jobsDone` (≤2000) and must stay under 1 MiB.
8. **Draft autosave** (600 ms debounce, 7-day expiry, per-phone key) ports directly to
   `localStorage` + a debounced effect. Keep the "never restore over a seeded form" rule.
9. **The completeness algorithm is pure and testable** (`ProfileCompleteness.of`) — port it
   verbatim, including the 70% prompt threshold and the label-based dispatch in
   `_fixProfileGap`, which exists so reordering weights cannot point a button at the wrong
   editor.
10. **Content filter**: port `normalizeArabic` and `ContentFilter` verbatim. The Dart regex
    `[^؀-ۿa-z0-9]+` is a literal Arabic-block range; in JS use
    `/[^؀-ۿ a-z0-9]+/` carefully (the Dart class does **not** include a space —
    whitespace is a separator). Note the filter is a client-side courtesy only; nothing
    server-side enforces it.
11. **Guest mode** is an app concept (`isGuestUser` global + a `'guest'` sentinel in prefs),
    not a Firebase anonymous session. On the web, either keep it as a client flag with the
    same read-only affordances, or use Firebase anonymous auth — but note the staged rules
    key ownership on the phone-number uid, so an anonymous uid can write nothing.
12. **Account deletion** ports as-is: call the `deleteAccount` callable in a loop until
    `done`, max 25 rounds, then sign out and hard-navigate to `/`. Keep the two-minute
    timeout and the Arabic failure copy.
13. **Verification documents** must not be uploaded through a URL the browser can hand back
    to the user: keep storing the storage *path*, and never call `getDownloadURL()` on a
    `verificationDocs/` object.
14. **Design tokens** to carry over: brand green `#306543` (`MyStyles.c2`), tint
    `#BBDEC0` (`MyStyles.c1`), page/card white `#FFFFFF`, border `grey.shade300` `#E0E0E0`,
    text `rgba(0,0,0,.87)` / `.54` / `.38`, card radius 16, tile icon-chip radius 10,
    pill radius 20, group soft shadow `0 3px 8px rgba(0,0,0,.10)`, destructive
    `Colors.red.shade700` `#D32F2F`, urgent `#C62828`, pending `#B07A05`, rejected `#C0392B`.
15. **Do not port `adjustCursor`**, the `showChevron` `Icons.chevron_right` trick, or the
    `SizedBox(width: 4.w)` spacer used as a chevron placeholder.

---

## 11. Open questions

1. Which ruleset is actually deployed today. `firestore.rules` (permissive) and
   `firestore.rules.next` (owner-checked) are both in the repo; the header of the former
   says it is the live one, but that comment may be stale.
2. Whether `commulativeRating` on the header is the same figure other surfaces show for an
   account mid-migration — `REVIEWS_MIGRATION.md` describes a phase where `ratingScore` is
   absent and the top-rated query returns nothing. I did not read that document.
3. Whether `TweenAnimationBuilder`-based `EntranceAnimation` actually replays when the
   حسابي list changes shape (guest card → loaded groups). Element reuse makes this
   framework-dependent and I did not verify it at runtime.
4. Exact behaviour of `PushService.instance.unbind()` (which token document it deletes) —
   I read only its call sites, not `lib/logic/push/push_service.dart`.
5. Whether any server-side job enforces the 10-service cap or the `jobs` whitelist. I found
   no rule and no function that does, but I did not read `backend/functions/index.js` in full.
6. What `serial` (the commercial-registration number captured at contractor signup) is used
   for after signup. It is on the model and written at signup, but I found no read of it in
   the profile area.
7. Whether the `EachWorkerPage` preview differs from what a real visitor sees (it is handed
   the in-memory model, so unsaved local mutations would show). I did not read that page in
   full — it belongs to another area.
8. *Moot: the commission pledge and its `showAgain` key were removed from the app
   (owner, 24 Oct 2026; P-3 f496bf8a).*
