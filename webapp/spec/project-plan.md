# مراحل المشروع والدفعات — Project plan and editor

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`.
Every statement below was read out of the Dart / JS / rules source. Anything not
verified in code is listed in §11 rather than asserted.

Primary sources (all read in full):

- `lib/ui/pages/project_plan_page.dart` (554 lines) — the plan screen
- `lib/ui/pages/project_plan_editor_page.dart` (374) — the customer's stage editor
- `lib/logic/project_plan_cubit/project_plan_cubit.dart` (592)
- `lib/logic/project_plan_cubit/project_plan_states.dart` (71)
- `lib/data/models/project_plan_model.dart` (432) — `ProjectPlan`, `ProjectStage`, `StageStatus`
- `lib/data/web_services/users_firestore/project_plan_firestore.dart` (256)
- `lib/ui/widgets/project_plan/plan_widgets.dart` (655) — summary, banner, stage tile, completion card
- `lib/ui/widgets/project_plan/plan_entry_card.dart` (123) — the door
- `lib/ui/widgets/project_plan/plan_share.dart` (144) — `planAsText` + share sheet

Secondary sources read for the edges this area touches:

- `lib/ui/widgets/applications_section.dart` (the only two call sites of `PlanEntryCard`)
- `lib/data/notifications/notification_events.dart`, `notifications_firestore.dart`
- `lib/data/web_services/users_firestore/users_firestore.dart` (`recordCompletedJob`, `setAskedServiceStatus`)
- `lib/data/web_services/users_firestore/reviews_firestore.dart` (`createReview`, `AlreadyReviewedException`)
- `lib/data/models/rate__model.dart`, `asked_service_model.dart`, `json_parsing.dart`
- `lib/styles/app_theme.dart`, `lib/styles/my_style.dart`, `lib/styles/motion.dart`,
  `lib/ui/widgets/home/animations.dart`
- `firestore.rules`, `firestore.rules.next`, `firestore.indexes.json`, `backend/functions/index.js`
- `test/plan_completion_test.dart`, `test/plan_rating_cubit_test.dart`,
  `test/completed_jobs_test.dart`, `test/feed_search_test.dart` (planAsText group)

**Note on the model that `project.dart` describes.** The task hint named
`lib/data/models/project.dart`. That file is a 30-line `ProjectModel`
(`name`, `date`, `comment`, `imageUrl`) used for a contractor's portfolio
("أعمالي السابقة") and written by `UsersFirestore.addProject` into the
`projects` array on `users/{phone}`. It has **nothing** to do with the payment
plan: no file under `lib/ui/pages/project_plan*`, `lib/logic/project_plan_cubit/`
or `lib/ui/widgets/project_plan/` imports it. The "project" a plan hangs off is
`AskedService` (`lib/data/models/asked_service_model.dart`), the customer's
posted request. `ProjectModel` is out of scope for this area and is documented
in the profile spec.

**Units.** The app is built with `flutter_screenutil`, `designSize: Size(400, 800)`
(`main.dart:148-149`). `.r`, `.w`, `.h` are therefore all 1:1 with CSS pixels at
a 400-px-wide viewport, and scale linearly with viewport width above/below that.
Every dimension quoted below is the design value; in React, treat 400 px as the
reference width.

**Palette.** `MyStyles.c1 = rgb(187, 222, 192)` = `#BBDEC0` (`AppTheme.tint`),
`MyStyles.c2 = rgb(48, 101, 67)` = `#306543` (`AppTheme.accent`)
(`lib/styles/my_style.dart:6-7`). Flutter's `Colors.black87/54/38` are
`rgba(0,0,0,.87)/.54/.38`; `Colors.grey.shade300` = `#E0E0E0`;
`Colors.black12` = `rgba(0,0,0,.12)`; `Colors.red.shade700` = `#D32F2F`.

---

## 1. Screens and entry points

### 1.1 The door — `PlanEntryCard`

There is exactly one way into this area from inside the app. `PlanEntryCard`
(`plan_entry_card.dart:21-122`) is a tappable card rendered by
`ApplicationsSection`, the block on the project detail page that lists offers.
It is rendered in two, and only two, places:

1. **Contractor view** — `applications_section.dart:1091-1097`:
   ```dart
   if (_mine != null && _mine!.isApproved)
     PlanEntryCard(
       askedService: widget.askedService,
       contractorPhone: _mine!.contractorPhone,
       contractorName: _mine!.contractorName,
       quotedTotal: _mine!.price,
     ),
   ```
2. **Customer (project owner) view** — `applications_section.dart:1165-1173`:
   ```dart
   if (_approvedApplication != null) ...[
     _completionCard(_approvedApplication!),
     PlanEntryCard(
       askedService: widget.askedService,
       contractorPhone: _approvedApplication!.contractorPhone,
       contractorName: _approvedApplication!.contractorName,
       quotedTotal: _approvedApplication!.price,
     ),
   ],
   ```

`_approvedApplication` is the first element of the already-fetched application
list whose `status == approved` (`applications_section.dart:129-134`). The card
therefore **costs zero extra Firestore reads** — it is decided from data the
project page already paid for, and the plan document itself is not touched until
somebody taps.

The card does not exist before a hire. `_load()` (`applications_section.dart:162-215`)
returns immediately for a guest (`isGuestUser`), so **a guest never sees the
entry card at all**, even though `ProjectPlanPage` itself is written to render
read-only for one.

Card visuals: `margin-top 14`, `AppTheme.cardDecoration` (white, radius 16,
1 px `rgba(0,0,0,.07)` border, two-stop shadow: `0 1px 2px rgba(0,0,0,.05)` and
`0 5px 14px rgba(0,0,0,.07)`), `clipBehavior: antiAlias`, `InkWell` ripple,
padding 14. Left of the RTL row: a 40×40 `#BBDEC0` square, radius 12, holding
`Icons.receipt_long_outlined` at 21 px in `#306543`. Title
**"مراحل المشروع والدفعات"** (bold 14, `rgba(0,0,0,.87)`), then a caption
(12, `rgba(0,0,0,.54)`, `maxLines: 2`, ellipsis):

- `quotedTotal > 0` → `'ابدأ من المبلغ المتفق عليه، وقسّمه على مراحل التنفيذ والسداد'`
- otherwise → `'اتفقا على المراحل والمبالغ، وتابعا التنفيذ والسداد'`

Trailing: `Icons.chevron_left`, 22 px, `#306543`. (`chevron_left` is declared
`matchTextDirection: true` in the Flutter SDK, so under the page's RTL
`Directionality` Flutter mirrors it and it draws pointing **right**.)

### 1.2 `ProjectPlanPage`

Pushed with a plain `MaterialPageRoute` (`plan_entry_card.dart:53-74`). Because
`AppPageTransitionsBuilder` is registered on the theme, on Android that route
uses the app's shared-axis transition; on iOS it keeps the Cupertino transition
and its edge-swipe back gesture (`lib/styles/motion.dart:145-171`).

Constructor arguments (`project_plan_page.dart:23-52`):

| Prop | Source at the call site | Meaning |
|---|---|---|
| `customerPhone` | `askedService.customerPhone` | owner of the request; **the `users/{…}` path segment** |
| `serviceDate` | `askedService.date` | the `askedServices/{…}` document id |
| `contractorPhone` | approved application's `contractorPhone` | the hired contractor |
| `contractorName` | approved application's `contractorName` | denormalised display name |
| `viewerPhone` | `isGuestUser ? '' : (userPhone ?? '')` | who is looking; `''` = guest |
| `viewerName` | `isGuestUser ? '' : (usersCubit.currentUserModel?.name ?? '')` | signs a completion rating; `''` renders as `عميل` |
| `quotedTotal` | approved application's `price` (`num`) | **pre-fill only**; never written on its own |

`ProjectPlanPage.build` creates the cubit inside a `BlocProvider` and calls
`load()` immediately (`project_plan_page.dart:59-69`). The cubit is
route-scoped on purpose: an app-scoped one would carry one project's stages
into the next project opened.

Chrome: `Directionality(rtl)` → `Scaffold(backgroundColor: #FFFFFF)` →
`AppTheme.appBar(context, 'مراحل المشروع والدفعات', actions: […])`. That app bar
is white, `elevation: 0`, `centerTitle: true`, title bold 17 `rgba(0,0,0,.87)`,
and a leading `Icons.arrow_back` (22 px, `rgba(0,0,0,.87)`) only when
`Navigator.canPop()` (`app_theme.dart:90-114`). `arrow_back` is also
`matchTextDirection: true`, so in RTL it draws pointing right.

Body is `SafeArea(top: false)` wrapping a `BlocConsumer`.

### 1.3 `ProjectPlanEditorPage`

A **full route**, not a bottom sheet (`project_plan_editor_page.dart:11-19`
explains why: five stages is ten text fields, and a sheet fighting the keyboard
is how a form gets abandoned). Pushed from `_openEditor`
(`project_plan_page.dart:100-105`) as
`MaterialPageRoute<List<ProjectStage>>`, and it **pops with the edited
`List<ProjectStage>`** or `null`. It performs no I/O of any kind — the caller
owns the write, so exactly one place can report success.

Chrome: `Directionality(rtl)` → `Scaffold(backgroundColor: #FFFFFF)` →
`AppTheme.appBar(context, 'تحرير خطة الدفعات')` (no actions) →
`ListView(padding: bottom 120)` → `bottomNavigationBar: _totalBar()`.

### 1.4 Dialogs and sheets owned by this area

| Surface | Trigger | File:line |
|---|---|---|
| "تأكيد السداد" `AlertDialog` | customer taps **تأكيد سداد الدفعة** | `project_plan_page.dart:165-196` |
| `_StageNotePrompt` `AlertDialog` | contractor taps **تم إنجاز المرحلة**, or customer taps **لم تكتمل بعد** | `project_plan_page.dart:151-156`, `480-553` |
| Share `showModalBottomSheet` | app-bar share icon | `plan_share.dart:84-143` |

### 1.5 What is *not* an entry point

The five plan-related notifications (§5.2) all carry
`targetType: NotificationTarget.request` and
`targetId: '{customerPhone}/{serviceDate}'`
(`notification_events.dart:500-580`). Tapping one resolves through
`NotificationsCubit.loadTargetRequest` (`notifications_cubit.dart:618-631`) and
opens the **project detail page**, not the plan. The user then taps the entry
card. There is no deep link straight to the plan.

`ProjectPlanFirestore.deletePlan` (`project_plan_firestore.dart:249-255`) exists
but has **no caller anywhere in `lib/` or `test/`** — verified by grep. There is
no "delete the plan" affordance in the UI.

---

## 2. User journeys

Roles throughout are decided **on the client** by string comparison
(`project_plan_cubit.dart:130-136`):

```dart
bool get isCustomer   => viewerPhone.isNotEmpty && viewerPhone == customerPhone;
bool get isContractor => viewerPhone.isNotEmpty && viewerPhone == contractorPhone;
bool get isParticipant => isCustomer || isContractor;
```

The cubit's own doc comment (`:121-129`) says plainly that this is not
authentication and is not treated as such — it only decides which buttons to
draw. See §8.

### J1 — Anyone opens the plan

1. `ProjectPlanCubit` is constructed and `load()` is called
   (`project_plan_page.dart:67`).
2. `load()` emits `ProjectPlanLoading` (`cubit:159`). The builder renders
   `SkeletonList(count: 4, itemHeight: 76)` (`page:289`) — four shimmering
   stage-shaped blocks, not a spinner, so the layout does not jump.
3. One document `get()` on
   `users/{customerPhone}/askedServices/{serviceDate}/plan/agreement`.
4. **Branch A — document missing** (`snapshot.data() == null`): `fetchPlan`
   returns `null`, cubit emits `ProjectPlanReady(plan: null)`, the page renders
   the empty view (§J2 / §J3). This is the *normal* state for most projects,
   not an error.
5. **Branch B — document present**: `ProjectPlan.fromJson`, then
   `ProjectPlanReady(plan: …)` and the plan view (§J5).
6. **Branch C — throw**: `_logError('load', …)`, then
   `ProjectPlanFailure(_describeError(e))` and the full-page retry view (§J14).
7. In all three branches, if the route was popped while the read was in flight,
   `isClosed` is checked before every `emit` (`cubit:166`, `:170`) and nothing
   is emitted.

### J2 — Customer sees the empty state

`_emptyView` (`page:347-411`), centred, padding 24:

- `Icons.receipt_long_outlined`, 48 px, `rgba(0,0,0,.38)`
- gap 14
- Title (bold 16, `rgba(0,0,0,.87)`): **`'لا توجد خطة دفعات بعد'`**
- gap 8
- Caption (12, `rgba(0,0,0,.54)`, `line-height 1.7`), branching on `quotedTotal`:
  - `quotedTotal > 0`:
    `'سنبدأ بالمبلغ المتفق عليه (‹formatRiyals(quotedTotal)›) مقسّمًا على مراحل التنفيذ المعتادة، وتستطيع تعديل كل مرحلة ومبلغها قبل الحفظ.'`
  - else:
    `'قسّم المشروع إلى مراحل واضحة، وحدّد المبلغ المستحق عند إنجاز كل مرحلة. سيرى المقاول الخطة نفسها، وكل خطوة تُسجَّل للطرفين.'`
- gap 20
- Primary button, height 46, `#306543`, radius 12, elevation 0, white 14 px
  label **`'إنشاء خطة الدفعات'`**, leading `Icons.add` 18 px white — replaced by
  a 16×16 white `CircularProgressIndicator(strokeWidth: 2)` while
  `state.saving`, and `onPressed` is `null` while saving.

### J3 — Contractor / onlooker sees the empty state

Same layout, different copy, **no button** (`page:358-378`):

- Title: **`'لم يضع العميل خطة دفعات بعد'`**
- Caption: `'عندما يضع العميل مراحل المشروع ومبالغها ستظهر هنا، ويمكنك الموافقة عليها ومتابعة تنفيذها.'`

### J4 — Customer drafts the plan (the editor)

1. Tap **إنشاء خطة الدفعات** (empty state) or the app-bar pencil (plan exists)
   → `_openEditor(cubit, plan)` (`page:87-134`).
2. Seed rows (`page:96-98`):
   - `plan == null` → `ProjectPlan.stagesFromQuote(widget.quotedTotal)`
   - `plan != null` → `plan.stages` (the live objects; the editor copies out
     title/amount only, so nothing is mutated)
3. `stagesFromQuote(total)` (`project_plan_model.dart:296-318`):
   - if `!total.isFinite || total <= 0` → `defaultStages()`
   - otherwise take `defaultStages()` and set
     `amount[i] = (total * weight[i] / 100).round()` with
     `weights = [5, 15, 40, 30, 10]`
   - add `total.round() - sum(assigned)` to the largest-weight stage (index 2,
     'الهيكل الخرساني (العظم)') so the rows always sum to exactly `total`
4. `defaultStages()` (`:266-276`) — five stages, ids `s1..s5`, amounts `0`:
   1. `تجهيز الموقع والحفر`
   2. `الأساسات والقواعد`
   3. `الهيكل الخرساني (العظم)`
   4. `التشطيبات الداخلية`
   5. `التسليم النهائي`
5. The editor route opens. Each row (`editor:221-313`) is a card
   (`margin 16/10/16/0`, `padding 12`, `AppTheme.outlinedCard`: white, radius 16,
   1 px `#E0E0E0`) containing:
   - 26×26 `#BBDEC0` square, radius 8, with the 1-based index in bold 12 `#306543`
   - a borderless RTL title `TextField`, `maxLength: 80`, `counterText: ''`,
     hint `'اسم المرحلة'`
   - a delete `IconButton` (`Icons.close`, 18 px). **Disabled when
     `_drafts.length <= 1`** (`editor:267`); icon colour `rgba(0,0,0,.38)` when
     enabled, `#E0E0E0` when not. Tooltip `'حذف المرحلة'`
   - `Divider(color: rgba(0,0,0,.12), height: 14)`
   - `Icons.payments_outlined` 16 px `rgba(0,0,0,.54)`, then a borderless amount
     `TextField`: `keyboardType: number`,
     `inputFormatters: [FilteringTextInputFormatter.digitsOnly]`,
     `textDirection: ltr` (digits stay LTR inside the RTL page),
     `maxLength: 9`, `counterText: ''`, hint `'0'`, `suffixText: 'ريال'`.
     `onChanged` calls `setState(() {})` so the total bar re-computes on every
     keystroke.
   - The amount field is seeded with `amount > 0 ? amount.round().toString() : ''`
     (`editor:42-43`) — so a zero-amount stage starts **blank**, not `"0"`.
6. **إضافة مرحلة** (`editor:176-192`): outlined button, height 44, border and
   label `#306543`, radius 12. Appends a draft with
   `id: 's$_nextId${DateTime.now().millisecondsSinceEpoch}'` after `_nextId++`
   (`editor:96-100`) — monotonic + timestamped so a stage added, removed and
   re-added never reuses an id a server-side status is attached to.
7. **حفظ الخطة** in the bottom bar → `_submit()` (`editor:111-142`). See §6.1
   for every validation branch.
8. On success the route pops with the `List<ProjectStage>`
   (statuses deliberately **not** set here — the caller merges them).

### J5 — Saving the edited stages

Back in `_openEditor` (`page:107-133`):

1. `edited == null` (user pressed back) or `!mounted` → nothing happens at all.
2. Build `Map<String, ProjectStage> existing` from `plan?.stages ?? []`, keyed by
   id; for every edited stage with a matching id, copy across
   `status`, `updatedAt`, **and `note`** (`page:115-126`). The comment is
   explicit that a note not carried here would be **erased from the shared
   document by any unrelated edit**, because the save writes the whole stage list.
3. `await cubit.savePlan(edited)`.
4. `savePlan` (`cubit:179-242`):
   - returns `false` unless `state is ProjectPlanReady`
   - returns `false` unless `isCustomer`
   - `structureChanged = existing == null || _stagesDiffer(existing.stages, stages)`;
     `_stagesDiffer` (`cubit:581-591`) compares **length, and per index id +
     title + amount**. Status, `updatedAt` and `note` are ignored.
   - builds a fresh `ProjectPlan` carrying `ratedByCustomer`, `ratedByContractor`,
     `jobRecorded`, `createdAt`, `updatedAt` verbatim from the existing plan
     (`cubit:206-210` — the comment records the bug this fixed: defaulting them
     silently un-rated a finished project and could double-count a completed job)
   - `acceptedByContractor` / `acceptedAt` are reset to `false` / `''` when
     `structureChanged`, otherwise carried
   - emits `current.copyWith(saving: true, clearActionError: true)`
   - `await _firestore.savePlan(…, resetAcceptance: structureChanged)`
   - on success emits a **fresh** `ProjectPlanReady(plan: updated)` (which clears
     `saving`, `busyStageId` and `actionError`), then fires the notification, then
     returns `true`
   - on failure emits `current.copyWith(saving: false, actionError: …)` and
     returns `false`
5. Back on the page: `if (ok) showDoneToast('تم حفظ الخطة', context)`
   (`page:130-132`). A failure is surfaced by the `BlocListener` instead (§6.3).

### J6 — Contractor accepts the plan

1. The acceptance banner (`plan_widgets.dart:189-272`) sits under the summary,
   `margin 16/12/16/0`, `padding 14`, radius 16, background
   `#BBDEC0` when accepted else `#FBF0D6`.
2. Row: icon (`Icons.handshake_outlined` `#306543` when accepted, else
   `Icons.info_outline` `#B07A05`), 18 px; then text at 13 px:
   - accepted → `'وافق ‹contractorName› على هذه الخطة'`
   - not accepted and viewer is the contractor → `'راجع المراحل والمبالغ، ثم أكّد موافقتك عليها'`
   - not accepted otherwise → `'بانتظار موافقة ‹contractorName› على الخطة'`
3. Only when `!accepted && isContractor`, a 44-high `#306543` button, radius 12,
   `Icons.check` 18 px white, label **`'أوافق على الخطة'`** — spinner and
   `onPressed: null` while `busy` (= `state.saving`).
4. `acceptPlan()` (`cubit:245-282`) returns `false` immediately when the state
   is not `Ready`, the plan is `null`, the viewer is not the contractor, or
   `plan.acceptedByContractor` is already `true`.
5. Otherwise: `saving: true`, one merging `set` of three fields, then **mutate
   the in-memory plan only after the write landed** (`cubit:261-263`) and emit
   `ProjectPlanReady(plan: plan)`, then notify the customer.
6. `if (ok) showDoneToast('تم تسجيل موافقتك على الخطة', context)` (`page:439`).

### J7 — Contractor starts a stage (`pending → inProgress`)

1. `StageTile._primaryAction()` (`plan_widgets.dart:338-363`) returns
   `['بدء التنفيذ', StageStatus.inProgress]` **only for the contractor** on a
   `pending` stage.
2. Tap → `_confirmAndAdvance(cubit, stage, inProgress)` (`page:158-211`).
   `next != paid`, so no confirm dialog. `next == inProgress` but
   `stage.status != submitted`, so **no note prompt** — see the condition at
   `page:200-202`.
3. `cubit.advanceStage(stage, inProgress, note: '')`.
4. **No notification is sent** for a move to `inProgress`
   (`cubit:552-557`: "Starting work, and handing a stage back for rework, both
   land on inProgress — the other party is looking at the same screen when it
   happens").
5. `if (ok) showDoneToast('تم تحديث المرحلة', context)`.

### J8 — Contractor submits a finished stage (`inProgress → submitted`)

1. Action label **`'تم إنجاز المرحلة'`**, contractor only.
2. `next == submitted` → the note prompt opens (`page:199-206`).
3. `_StageNotePrompt` (`page:480-553`), RTL `AlertDialog`:
   - title **`'ماذا أنجزت؟'`** (bold 16)
   - body caption (12, `line-height 1.6`):
     `'اكتب سطرًا عما تم إنجازه. سيظهر للعميل مع المرحلة، ويبقى مسجلًا للطرفين.'`
   - `TextField`: `maxLines: 3`, `maxLength: 280` (`ProjectStage.maxNoteLength`),
     RTL, hint **`'اختياري'`**, `OutlineInputBorder` radius 10
   - actions: **`'إلغاء'`** (`rgba(0,0,0,.54)`) pops `null`;
     **`'متابعة'`** (`#306543`) pops `_controller.text.trim()`
4. **`null` cancels the move entirely** — that includes dismissing the dialog by
   tapping the scrim (`showDialog` is barrier-dismissible by default).
   An **empty string is not a cancellation**: it means "continue without a note"
   (`page:544-547`).
5. `cubit.advanceStage(stage, submitted, note: entered)`.
6. Notification `stageSubmitted` → the customer (§5.2).

### J9 — Customer approves (`submitted → approved`)

1. Action label **`'اعتماد الإنجاز'`**, customer only.
2. No confirm dialog, **no note prompt** — so `note` stays `''`.
3. Because `updateStageStatus` assigns `target.note = note` unconditionally
   inside the transaction (`project_plan_firestore.dart:236`), approving a stage
   **erases the contractor's "ماذا أنجزت" note**. This is deliberate
   (`:232-236`: "An empty note clears whatever the previous move left, rather
   than leaving last month's sentence sitting under this month's status") but it
   is the single most surprising behaviour in this area and must be reproduced.
4. Notification `stageApproved` → the contractor.

### J10 — Customer hands a stage back (`submitted → inProgress`)

1. `_canReject` = `isCustomer && stage.status == submitted`
   (`plan_widgets.dart:366`). Renders a second, outlined button next to the
   primary one — but the customer's primary action on a `submitted` stage is
   "اعتماد الإنجاز", so the row shows **both**: filled `اعتماد الإنجاز` and
   outlined **`'لم تكتمل بعد'`** (12 px, `rgba(0,0,0,.54)`, 1 px `#E0E0E0`
   border, radius 10), separated by an 8-px gap.
2. Tap → note prompt, this time with the *reject* copy:
   - title **`'ما الذي ينقص؟'`**
   - body: `'وضّح للمقاول سبب إعادة المرحلة للتنفيذ. سيظهر له مع المرحلة.'`
3. `canAdvance` allows exactly this one backwards move
   (`project_plan_model.dart:121-128`).
4. No notification (see J7).

### J11 — Customer confirms payment (`approved → paid`)

1. Action label **`'تأكيد سداد الدفعة'`**, customer only.
2. **Confirm dialog first** (`page:165-196`), because this is the one move that
   cannot be walked back:
   - title **`'تأكيد السداد'`** (bold 16)
   - body: `'هل أكملت سداد ‹formatRiyals(stage.amount)› عن مرحلة "‹stage.title›"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.'`
   - **`'إلغاء'`** (`rgba(0,0,0,.54)`) → `false`; **`'تأكيد'`** (`#306543`) → `true`
   - `confirmed != true` (including a scrim dismiss returning `null`) aborts
3. No note prompt. `note` stays `''`, so the note is cleared (same as J9).
4. `advanceStage` commits, then **`_maybeRecordCompletedJob(plan)` runs** (§J12).
5. Notification `stagePaid` → the contractor.

### J12 — The last stage goes paid: completion

`_maybeRecordCompletedJob` (`cubit:458-483`) runs after every successful
`advanceStage`, and returns immediately unless `plan.isComplete && !plan.jobRecorded`,
and unless `contractorPhone` is non-empty.

`isComplete` (`project_plan_model.dart:366-372`) = non-empty stage list **and
every stage `paid`**. An empty list is explicitly *not* complete (`every` on an
empty list is `true`, which would declare a brand-new plan finished).

Order, which the tests pin (`test/completed_jobs_test.dart:123-143`):

1. `_recordJob(contractorPhone, '$customerPhone|$serviceDate', _jobTitle(plan))`
   → `UsersFirestore.recordCompletedJob`
2. `_markRequestCompleted(customerPhone, serviceDate)`
   → `UsersFirestore.setAskedServiceStatus(status: completed, completedAt: now)`
3. `_firestore.markJobRecorded(...)` — the idempotence flag, written **last**
4. `plan.jobRecorded = true; emit(ProjectPlanReady(plan: plan))`

`_jobTitle` (`cubit:487-495`) is the title of the **largest-amount** stage,
falling back to `'مشروع'` for an empty list or a blank title.

The whole block is wrapped in `try/catch` that only logs (`cubit:480-482`): the
stage move has already committed, and telling the customer their payment
confirmation failed when it did not would be worse than an unrecorded count. A
failure leaves `jobRecorded` false, so it retries the next time any stage moves.

### J13 — The completion card and the rating

`PlanCompletionCard` (`plan_widgets.dart:545-654`) returns
`SizedBox.shrink()` unless `plan.isComplete`. When shown:
`margin 16/16/16/0`, `padding 14`, background `#BBDEC0`, radius 14.

- Row: `Icons.verified_outlined` 18 px `#306543`, gap 8, **`'اكتمل المشروع'`**
  (bold 14)
- gap 6, subtitle (12, `line-height 1.6`), from `_subtitle()` (`:639-654`):
  - customer, not yet rated: `'تم سداد كل المراحل. كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.'`
  - customer, already rated: `'شكرًا، تم تسجيل تقييمك لهذا المقاول.'`
  - contractor, not yet rated: `'تم سداد كل المراحل. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.'`
  - contractor, already rated: `'شكرًا، تم تسجيل تقييمك لهذا العميل.'`
  - guest / onlooker: `'تم اعتماد كل المراحل وسدادها.'`
- Star row, only when `_owesRating`
  (`(isCustomer || isContractor) && plan.shouldRequestRatingFrom(asCustomer: isCustomer)`):
  five `IconButton`s, `Icons.star_border` 28 px `#306543`, tooltips `'1'`..`'5'`,
  **ascending, children[0] = 1**. In RTL that puts 1 on the right, which is what
  the reader meets first. The comment at `:618-623` records a shipped bug where a
  descending loop double-reversed this and one tap on the "best" end filed a
  permanent 1★. While `busy` (`state.saving`) the row is replaced by a centred
  20×20 `#306543` `CircularProgressIndicator(strokeWidth: 2)`.
- Tapping a star submits immediately. **There is no confirmation and no undo.**

`_rate` (`page:213-219`) calls `cubit.submitRating(rate)`, which routes on role
(`cubit:349-353`): customer → `rateContractor`, contractor → `rateCustomer`,
anyone else → `false`. On success: `showDoneToast('شكرا على تقييمك', context)`.

`_submitRating` (`cubit:363-444`) refuses, in order, when:

1. state is not `Ready`, or `plan == null`
2. the role does not match the branch (re-derived, never trusted from the caller)
3. `!plan.shouldRequestRatingFrom(asCustomer:)` — i.e. not complete, or that side
   already rated
4. `!rate.isFinite || rate <= 0 || rate > 5`
5. `subject.isEmpty || subject == viewerPhone`

Then: `saving: true` → `_rate(subject, RateModel(...))` →
`_firestore.markRated(...)` → mutate the flag → emit → notify.
**Order is the correctness argument** (`cubit:356-361`, pinned by
`test/plan_rating_cubit_test.dart:114-124`): a flag written first would suppress
the prompt forever for a rating that never got stored.

`AlreadyReviewedException` from `createReview` is **swallowed**
(`cubit:397-402`) and the flow continues to `markRated` — the same person
already reviewed this project through the profile composer, the two doors write
the same document id, and their say is on record.

The two sides are independent: `shouldRequestRatingFrom` reads
`ratedByCustomer` for the customer and `ratedByContractor` for the contractor
(`project_plan_model.dart:378-381`), so one rating never silences the other.

### J14 — Load failed

`_errorView` (`page:310-345`), centred, padding 24:

- `Icons.cloud_off` 40 px `rgba(0,0,0,.38)`
- gap 12, the message (14, `rgba(0,0,0,.87)`, centred) — one of the three strings
  in §6.2
- gap 16, a 42-high `#306543` button, radius 12, `Icons.refresh` 18 px white,
  label **`'إعادة المحاولة'`** (14 px white), `onPressed: cubit.load`

### J15 — Pull to refresh

`_planView` wraps the list in `RefreshIndicator(color: #306543, onRefresh: cubit.load)`
(`page:418-420`). Because `load()` emits `ProjectPlanLoading` first, **the whole
list is replaced by the four skeleton blocks for the duration of the refresh**.
That is the shipped behaviour, not an inference.

### J16 — Share the plan

1. App-bar `IconButton`, `Icons.ios_share` 20 px `rgba(0,0,0,.87)`, tooltip
   `'مشاركة الخطة'`. Rendered only when `state is ProjectPlanReady && state.plan != null`
   (`page:233-249`) **and** `plan.stages.isNotEmpty` (`plan_share.dart:75`).
2. `otherPartyPhone` = the participant the viewer is not; `''` for a guest
   (`page:242-246`).
3. Opens `showModalBottomSheet` (transparent barrier, card-coloured sheet,
   `border-radius: 20px 20px 0 0`, padding 16, `SafeArea(top: false)`):
   - centred bold title **`'مشاركة الخطة'`**, gap 14
   - if `otherPartyPhone.isNotEmpty`: `ListTile` `Icons.chat` `#306543` 22 px,
     **`'إرسال عبر واتساب'`** → pops the sheet, then
     `openExternalUri(context, whatsAppUri(phone:…, message: text), failureMessage: 'تعذر فتح واتساب على هذا الجهاز')`.
     `whatsAppUri` builds `whatsapp://send?phone=…&text=…` with both components
     percent-encoded (`shared.dart:45-50`).
   - always: `ListTile` `Icons.copy_all` `#306543` 22 px, **`'نسخ النص'`** →
     `Clipboard.setData`, pop, `showDoneToast('تم نسخ الخطة', context)`
4. `planAsText(plan, projectTitle:)` (`plan_share.dart:19-54`) — pure, no clock,
   no I/O. **The plan page never passes `projectTitle`**, so the title line is
   always absent in practice. Exact output:

```
خطة مراحل ودفعات المشروع
‹projectTitle, only when non-blank›
المقاول: ‹contractorName›

1. ‹title›
   المبلغ: ‹formatRiyals(amount)›
   الحالة: ‹status.label›
   ملاحظة: ‹note›          ← only when the trimmed note is non-empty
2. …

الإجمالي: ‹formatRiyals(totalAmount)›
المسدد: ‹formatRiyals(paidAmount)›
مستحق للسداد: ‹formatRiyals(dueAmount)›   ← only when dueAmount > 0
موافقة المقاول: تمت | لم تتم بعد

صادر من تطبيق مقاولون — سجل اتفاق بين الطرفين، وليس مستند دفع.
```

### J17 — Guest / onlooker

`isParticipant == false` → no primary actions on any tile, no acceptance button,
no stars, no edit pencil, and at the bottom of the list
(`page:462-470`), centred 12 px `rgba(0,0,0,.54)`:
**`'أنت تشاهد الخطة للاطلاع فقط.'`**

They can still share (copy-only, no WhatsApp row).

---

## 3. State model

### 3.1 States (`project_plan_states.dart`)

```
ProjectPlanStates (abstract)
├── ProjectPlanInitial          — cubit constructed, load() not yet returned
├── ProjectPlanLoading          — a full read is in flight
├── ProjectPlanReady            — the read succeeded
│     ProjectPlan? plan         — null == "no plan drafted yet", NOT an error
│     String?      busyStageId  — the one stage whose write is in flight
│     bool         saving       — a plan-level write is in flight
│     String?      actionError  — why the last *action* failed
└── ProjectPlanFailure(String message) — the plan could not be loaded at all
```

The distinction between `ProjectPlanFailure` and `ProjectPlanReady.actionError`
is load-bearing (`states:40-45`): the first means "the plan could not be loaded"
and drives the full-page retry; the second means "your tap did not go through"
and must **not** blank a plan that is on screen and perfectly readable.

Likewise, `plan == null` living inside the success state rather than in a
separate `Empty` state is deliberate (`states:14-21`): it stops "nothing drafted
yet" and "the load blew up" rendering identically.

`copyWith` (`states:47-63`) has explicit clear flags — `clearPlan`, `clearBusy`,
`clearActionError` — because `null` in a `copyWith` argument means "unchanged".

### 3.2 Transitions

| From | Trigger | To |
|---|---|---|
| any | `load()` entry | `Loading` |
| `Loading` | read ok | `Ready(plan: p or null)` — busy/saving/error all reset |
| `Loading` | read threw | `Failure(describeError)` |
| any | route popped mid-flight (`isClosed`) | *no emit* |
| `Ready` | `savePlan` entry (customer only) | `Ready.copyWith(saving: true, clearActionError: true)` |
| `Ready(saving)` | save ok | **fresh** `Ready(plan: updated)` — clears saving, busy, error |
| `Ready(saving)` | save threw | `Ready.copyWith(saving: false, actionError: …)` |
| `Ready` | `acceptPlan` entry (contractor, not yet accepted) | `Ready.copyWith(saving: true, clearActionError: true)` |
| `Ready(saving)` | accept ok | fresh `Ready(plan: mutated-in-place plan)` |
| `Ready(saving)` | accept threw | `Ready.copyWith(saving: false, actionError: …)` |
| `Ready` | `advanceStage` entry | `Ready.copyWith(busyStageId: stage.id, clearActionError: true)` |
| `Ready(busy)` | move ok | fresh `Ready(plan: mutated-in-place plan)` |
| `Ready(busy)` | move ok **and** plan now complete & unrecorded | a **second** fresh `Ready(plan)` after `jobRecorded = true` |
| `Ready(busy)` | move threw | `Ready.copyWith(clearBusy: true, actionError: …)` |
| `Ready` | `_submitRating` entry | `Ready.copyWith(saving: true, clearActionError: true)` |
| `Ready(saving)` | rating ok | fresh `Ready(plan: flag mutated)` |
| `Ready(saving)` | rating threw | `Ready.copyWith(saving: false, actionError: …)` |
| `Failure` | **إعادة المحاولة** | `Loading` → … |

Every guarded early return (`isCustomer` false, plan null, `canAdvance` false,
already accepted, already rated, rate out of range) returns `false`
**without emitting anything at all** — the UI simply does nothing.

### 3.3 A React-shaped equivalent

`ProjectPlan` and `ProjectStage` are **mutable** in Dart, and the cubit mutates
them in place after a write lands (`cubit:262-263`, `:315-317`, `:411-414`,
`:478`) before emitting the *same object* wrapped in a new state. Because
`ProjectPlanReady` has no `==` override, `flutter_bloc` treats every emit as a
change and rebuilds.

In React this must be rewritten as immutable updates — clone the plan, replace
the stage, set state — or nothing will re-render. Do not port the in-place
mutation.

---

## 4. Firestore reads and writes

All paths are rooted at the **request owner's** phone, not the viewer's.

```
users/{customerPhone}
  └── askedServices/{serviceDate}
        └── plan/agreement          ← the entire plan, one document
```

`_planRef` (`project_plan_firestore.dart:54-70`) throws
`ArgumentError('A project plan needs both a customer phone and a service date.')`
when either segment is empty, before touching the network.

The document id is the **literal string `'agreement'`** (`:52`). One plan per
project; two people opening it at once converge on the same document instead of
racing to create two.

There is **no query, no `orderBy`, no `limit`, no pagination cursor and no
`snapshots()` listener anywhere in this area.** The file's header
(`:10-31`) states the reasoning: a fixed document id means no composite index can
go missing in production, and a live listener would re-bill on every change for
both participants for the life of the project.

`firestore.indexes.json` contains **no `plan` entry** — verified.

### 4.1 Reads

| Operation | Path | Shape | Cost |
|---|---|---|---|
| `fetchPlan` | `users/{customerPhone}/askedServices/{serviceDate}/plan/agreement` | `.get()`; `data() == null` → `null` | 1 read |
| transaction read inside `updateStageStatus` | same | `transaction.get(ref)` | 1 read (part of the 1R+1W below) |

### 4.2 Writes

| Operation | Path | Method | Fields written |
|---|---|---|---|
| `savePlan` | `…/plan/agreement` | `set(data, SetOptions(merge: true))` | the **whole** `plan.toJson()`, with `updatedAt = DateTime.now().toString()`; `createdAt` filled in only when it was `''`; plus `acceptedByContractor: false, acceptedAt: ''` when `resetAcceptance` |
| `acceptPlan` | `…/plan/agreement` | merging `set` | `acceptedByContractor: true`, `acceptedAt: now`, `updatedAt: now`; returns `now` |
| `updateStageStatus` | `…/plan/agreement` | `runTransaction` → `transaction.update` | `stages` (the entire re-serialised list) and `updatedAt` |
| `markRated` | `…/plan/agreement` | merging `set` | one of `ratedByCustomer` / `ratedByContractor` = `true`, plus `updatedAt` |
| `markJobRecorded` | `…/plan/agreement` | merging `set` | `jobRecorded: true`, `updatedAt` |
| `deletePlan` | `…/plan/agreement` | `.delete()` | **no caller — dead code** |

Writes this area triggers in *other* collections:

| Operation | Path | Method |
|---|---|---|
| `UsersFirestore.recordCompletedJob` | `users/{contractorPhone}` | `runTransaction`: read, bail if `jobsDone` already contains an entry with this `id`, else merging `set` with `jobsDone: FieldValue.arrayUnion([{id, title, completedAt}])` |
| `UsersFirestore.setAskedServiceStatus` | `users/{customerPhone}/askedServices/{serviceDate}` | merging `set` of `status: 'completed'`, `isOpen: false`, `completedAt` (only when non-empty) |
| `ReviewsFirestore.createReview` | `users/{subjectPhone}/reviews/{raterUid}|{projectDate}` | `.set(...)` (no merge, no transaction — the id *is* the dedupe) |
| `NotificationsFirestore.create` | `users/{recipientPhone}/notifications/{autoId}` | `.set(...)` with `createdAt: FieldValue.serverTimestamp()` |

### 4.3 Document shape at `…/plan/agreement`

```jsonc
{
  "contractorPhone":      "+9665…",   // string
  "contractorName":       "مؤسسة …",  // string; reads back as "المقاول" when blank
  "stages": [                          // list, capped at 30 by the rules
    {
      "id":        "s1",              // stable; falls back to `title` if missing
      "title":     "الأساسات والقواعد",// falls back to "مرحلة" if blank
      "amount":    75000,             // num
      "status":    "pending",         // enum .name; unknown → "pending"
      "updatedAt": "2026-08-20 10:00:00.000",
      "note":      "تم صب السقف الثاني" // ≤ 280 chars, whitespace collapsed on read
    }
  ],
  "acceptedByContractor": false,
  "ratedByCustomer":      false,
  "ratedByContractor":    false,
  "jobRecorded":          false,
  "acceptedAt":           "",
  "createdAt":            "2026-08-20 09:00:00.000",
  "updatedAt":            "2026-08-20 10:00:00.000"
}
```

**Every timestamp in this document is `DateTime.now().toString()`** — a local
device clock, formatted `'yyyy-MM-dd HH:mm:ss.mmmmmm'`, stored as a **string**,
never a Firestore `Timestamp`. Nothing sorts on them; they are display-and-record
only.

`serviceDate` — the `askedServices` document id, and half of this area's
path — is the same format (`profile_sheets.dart:807`:
`date: DateTime.now().toString()`). It therefore contains **spaces and colons**,
which matters for URLs (§10).

### 4.4 Parsing tolerance

`ProjectPlan.fromJson` (`project_plan_model.dart:410-431`) and
`ProjectStage.fromJson` (`:139-151`) funnel everything through the coercion
helpers in `lib/data/models/json_parsing.dart`:

- a `stages` element that is not a `Map` is **skipped**, not thrown on
- `_statusFrom` (`:53-59`) matches on `StageStatus.name`; anything unrecognised
  reads back as `pending`, so a document written by a newer build cannot take
  down an older one
- `_clampNote` (`:47-51`) trims, collapses every whitespace run to a single
  space, and truncates to 280 — **on the way in as well as out**, because the
  document is writable by anyone and the note is rendered inside a card on both
  parties' screens (`test/plan_completion_test.dart:105-121` pins this)
- `asNum` rejects non-finite values; `asBool` accepts `0`/`1` and
  `'true'`/`'false'`

### 4.5 Derived values (`ProjectPlan` getters)

| Getter | Definition |
|---|---|
| `totalAmount` | Σ `stage.amount` |
| `paidAmount` | Σ amounts of stages whose status is `paid` |
| `dueAmount` | Σ amounts of stages whose status is **exactly** `approved` (not paid) |
| `approvedCount` | count of stages where `isApproved` (= `approved` **or** `paid`) |
| `progress` | `stages.isEmpty ? 0 : approvedCount / stages.length` — the empty guard exists because "a stored NaN has already poisoned an `orderBy` in this codebase once" (`:390-393`) |
| `isComplete` | non-empty **and** every stage `paid` |
| `shouldRequestRatingFrom({asCustomer})` | `isComplete && !(asCustomer ? ratedByCustomer : ratedByContractor)` |

`ProjectStage` helpers: `isPaid`, `isApproved` (`approved || paid`),
`isSubmitted`.

---

## 5. Cloud Function calls

### 5.1 Direct calls: none

This area makes **no `httpsCallable` call**. Everything is direct Firestore
access. `backend/functions/index.js` contains no `plan`-specific trigger.

### 5.2 Triggers this area fires indirectly

Every notification below is one client write to
`users/{recipient}/notifications/{autoId}`, which fires
`onNotificationCreated` (`backend/functions/index.js:686-733`) — the single fan-out
point for push in the whole app except chat. It reads `title`/`body`, suppresses
the push (but keeps the inbox row) when `hasBlocked(recipient, actorPhone)`, and
otherwise pushes with `data: {type, targetId, targetType, notificationId}`.

`_notify` (`cubit:566-579`) **returns immediately when the recipient is empty or
is the viewer themselves**, and swallows every failure with only a debug log —
the action it announces has already committed.

| Event | Fired by | Recipient | `type` | `title` | `body` |
|---|---|---|---|---|---|
| `planProposed(isFirstDraft: true)` | `savePlan`, no prior plan | contractor | `serviceRequested` | `خطة دفعات جديدة` | `أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك` |
| `planProposed(isFirstDraft: false)` | `savePlan`, plan existed | contractor | `serviceRequested` | `خطة دفعات جديدة` | `تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى` |
| `planAccepted` | `acceptPlan` | customer | `serviceRequested` | `تمت الموافقة على الخطة` | `‹contractorName› وافق على خطة المراحل والدفعات` |
| `stageSubmitted` | `advanceStage → submitted` | customer | `serviceRequested` | `مرحلة بانتظار الاعتماد` | `أنهى المقاول مرحلة "‹title, ≤40›" وبانتظار اعتمادك` |
| `stageApproved` | `advanceStage → approved` | contractor | `serviceRequested` | `تم اعتماد المرحلة` | `اعتمد العميل مرحلة "‹title, ≤40›"` |
| `stagePaid` | `advanceStage → paid` | contractor | `serviceRequested` | `تم تأكيد السداد` | `أكد العميل سداد دفعة مرحلة "‹title, ≤40›"` |
| `projectRating` | `_submitRating` | the rated party | `newRating` | `تقييم جديد` | `‹raterName› قام بتقييمك بـ ‹rate.toStringAsFixed(1)› من 5` |

All seven carry `targetType: 'request'` and
`targetId: '{customerPhone}/{serviceDate}'`
(`NotificationTarget.compose`, joined with **`/`**, split with `lastIndexOf('/')`
— `notification_model.dart:139-152`).

`projectRating`'s `raterName` is `asCustomer ? 'العميل' : contractorName`
(`cubit:429-434`) — i.e. it names the **rater**, not the recipient. The comment
records that this read `asCustomer ? '' : 'العميل'` and was backwards on both
branches.

`advanceStage → inProgress` (both the contractor starting work and the customer
handing a stage back) sends **nothing** (`cubit:552-557`).

Other triggers reached transitively:

- `recordCompletedJob` writes `users/{contractor}.jobsDone`. No trigger watches it;
  it is read directly by the profile ("أعمال منجزة"), the directory card and the
  profile shell.
- `setAskedServiceStatus` writes the request document. `onAskedServiceCreated`
  is `onDocumentCreated` only, so an update fires nothing.
- `createReview` writes `users/{subject}/reviews/{id}`, which fires
  `onReviewWritten` (`backend/functions/index.js:1702+`) — that is what recomputes
  `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`,
  `ratingUpdatedAt` and sends its own notification. The plan page never touches
  those aggregates.
- Account deletion: `deleteAccount` purges `plan` as one of
  `ASKED_SERVICE_SUBCOLLECTIONS = ['applications', 'plan']`
  (`backend/functions/index.js:2179`, `purgeAskedServices` at `:2214-2242`), because
  Firestore never cascades a subcollection with its parent.

### 5.3 Failure handling

`_describeError` (`cubit:139-150`) is the single mapper:

```dart
if (error is StateError)      return error.message;
if (error is FirebaseException) {
  if (error.code == 'unavailable')       return 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى';
  if (error.code == 'permission-denied') return 'لا تملك صلاحية هذا الإجراء';
}
return 'تعذر إتمام العملية، حاول مرة أخرى';
```

Note the first line: a `StateError`'s message is surfaced **verbatim**. Three of
those are Arabic and intentional (§6.2), but `ReviewsFirestore.createReview`
throws `StateError('Writing a review requires a Firebase session.')` — English —
and `_planRef` throws an `ArgumentError` (not a `StateError`), which falls
through to the generic Arabic string. See §9.

---

## 6. Validation rules and error states

### 6.1 Editor validation (`project_plan_editor_page.dart:111-142`)

`_submit()` walks the drafts **in order** and returns on the first failure, so
only one message is ever shown and there is no per-field highlighting.

| # | Condition | Message |
|---|---|---|
| 1 | any row's trimmed title is empty | **`'اكتب اسمًا لكل مرحلة'`** |
| 2 | `num.tryParse(amount.trim()) ?? -1` is `< 0` — i.e. the amount field is **blank** or unparsable | **`'اكتب مبلغًا صحيحًا لكل مرحلة'`** |
| 3 | `stages.isEmpty` | **`'أضف مرحلة واحدة على الأقل'`** |
| 4 | `_total <= 0` | **`'إجمالي الخطة لا يمكن أن يكون صفرًا'`** |

Consequences worth reproducing exactly:

- The amount input is `digitsOnly` + `maxLength: 9`, so an amount is always a
  non-negative integer `0 … 999999999`. A negative amount is unreachable from
  the UI; check 2 exists to catch the **empty** field.
- A default (`quotedTotal == 0`) draft opens with five **blank** amount fields,
  and check 2 fires on save until the customer types a digit in every one.
  Typing `0` in all of them then trips check 4.
- Check 3 is only reachable when `initialStages` is empty, because the delete
  button is disabled at one remaining row (`editor:267`).
- `_error` is **never cleared** — `_submit` only ever assigns it. A stale
  message stays on screen after the user fixes the field, until the next
  `_submit` either replaces it or pops the route.
- There is **no client-side cap on the number of stages**, but
  `firestore.rules` refuses `stages.size() > 30`. A 31-stage plan therefore
  passes the editor, fails the write with `permission-denied`, and surfaces as
  **`'لا تملك صلاحية هذا الإجراء'`** — a message that does not describe the
  actual problem.
- The title field's `maxLength: 80` is enforced by the input, not by `_submit`.
  `firestore.rules` does not bound it (rules cannot reach inside a list).

### 6.2 Runtime error strings

Transaction guards (`project_plan_firestore.dart`), thrown as `StateError` and
surfaced verbatim:

| Condition | Message |
|---|---|
| the plan document vanished between opening the page and committing | **`'لم تعد خطة المشروع موجودة'`** |
| the stage id is no longer in the server's list | **`'لم تعد هذه المرحلة موجودة في الخطة'`** |
| the server's copy says this move is illegal | **`'تم تحديث هذه المرحلة بالفعل، حدّث الصفحة'`** |

Mapped `FirebaseException`s:

| Code | Message |
|---|---|
| `unavailable` | **`'لا يوجد اتصال بالإنترنت، حاول مرة أخرى'`** |
| `permission-denied` | **`'لا تملك صلاحية هذا الإجراء'`** |
| anything else | **`'تعذر إتمام العملية، حاول مرة أخرى'`** |

### 6.3 Where errors are shown

- **Load failure** → full-page `_errorView` with **`'إعادة المحاولة'`** (§J14).
- **Action failure** → a red toast, never a page state
  (`page:271-284`). `showAlertToast` (`shared.dart:100-107`) is
  `flutter_styled_toast`: **4 s**, top position, background `Colors.redAccent`
  (`#FF5252`), 20 px horizontal margin.
- Toasts are deduplicated by `_reportedError` (`page:85`, `275-283`): the same
  message is only toasted once per occurrence; the field is cleared as soon as a
  `Ready` state with `actionError == null` arrives.

### 6.4 Success toasts

`showDoneToast` (`shared.dart:109-116`): **4 s**, top, background `Colors.green`
(`#4CAF50`), 20 px horizontal margin.

| Message | Fired after |
|---|---|
| **`'تم حفظ الخطة'`** | `savePlan` returned `true` |
| **`'تم تسجيل موافقتك على الخطة'`** | `acceptPlan` returned `true` |
| **`'تم تحديث المرحلة'`** | `advanceStage` returned `true` |
| **`'شكرا على تقييمك'`** | `submitRating` returned `true` |
| **`'تم نسخ الخطة'`** | clipboard copy from the share sheet |
| **`'تعذر فتح واتساب على هذا الجهاز'`** | WhatsApp launch failed (alert toast) |

### 6.5 Status vocabulary (`StageStatus.label`)

| `.name` (stored) | Arabic label | Meaning |
|---|---|---|
| `pending` | **لم تبدأ** | agreed, not started |
| `inProgress` | **قيد التنفيذ** | contractor has started |
| `submitted` | **بانتظار اعتماد العميل** | contractor says it is finished |
| `approved` | **معتمدة** | customer agrees the work is done |
| `paid` | **تم السداد** | customer confirms they have paid |

The enum is persisted **by `.name`, never by index** (`project_plan_model.dart:5-8`).
The declaration order **is** the workflow order, and `canAdvance` relies on it.

---

## 7. Animations and transitions

All motion tokens come from `lib/styles/motion.dart:13-47`:

| Token | Value |
|---|---|
| `AppMotion.fast` | 140 ms |
| `AppMotion.medium` | 260 ms |
| `AppMotion.slow` | 340 ms |
| `AppMotion.deliberate` | 520 ms |
| `AppMotion.shimmer` | 1250 ms |
| `AppMotion.stagger` | 55 ms |
| `AppMotion.maxStaggerIndex` | 6 |
| `AppMotion.enter` | `Curves.easeOutCubic` → `cubic-bezier(.215,.61,.355,1)` |
| `AppMotion.exit` | `Curves.easeInCubic` → `cubic-bezier(.55,.055,.675,.19)` |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` → `cubic-bezier(.2,0,0,1)` |
| `AppMotion.pop` | `Curves.easeOutBack` |

**Every animation degrades to a static frame under reduced motion**
(`MediaQuery.disableAnimationsOf`, wrapped as `reduceMotion(context)` /
`prefersReducedMotion(context)`). Reproduce with
`@media (prefers-reduced-motion: reduce)`.

| # | Trigger | Widget | Property | Duration | Curve |
|---|---|---|---|---|---|
| 1 | pushing `ProjectPlanPage` / `ProjectPlanEditorPage` (Android) | `AppPageTransitionsBuilder` | incoming page: `translateX` from `+40 px` (RTL sign) → 0, opacity 0 → 1; outgoing page: `translateX` 0 → `−24 px` (40 × 0.6), opacity 1 → 0.65 | 340 ms in, 260 ms out | `emphasized` in, `exit` reverse |
| 1b | same, iOS | `CupertinoPageTransitionsBuilder` | platform default (kept deliberately, for the edge-swipe back gesture — `motion.dart:154-158`) | — | — |
| 2 | plan or editor loading | `SkeletonBox` inside `ShimmerScope` | `ShaderMask` gradient band swept across the box; `t = clock*2−1`, stops `[t−0.3, t, t+0.3]`, colours `transparent → rgba(255,255,255,.65) → transparent`, `blendMode: srcATop`; RTL → `begin: Alignment(1, −0.3)`, `end: Alignment(−1, 0.3)` | 1250 ms, `repeat()` (linear) | linear |
| 3 | skeleton box fill | `SkeletonBox` | static `rgba(187,222,192,.45)`, radius 16 | — | — |
| 4 | editor row appears | `EntranceAnimation(index: i, horizontal: false)` | opacity 0→1 and `translateY` `+14 px`→0 | `260 + min(i,6)×55` ms total, with an `Interval(delay/total, 1)` head start | `enter` |
| 5 | editor validation message appears/disappears | `AnimatedSize(alignment: topCenter)` | height | 260 ms | `emphasized` |
| 6 | editor validation message content | `FadeSlideIn` (defaults) | opacity 0→1, `translateY` `+12 px`→0 | 520 ms | `enter` |
| 7 | editor total changes (any amount keystroke, add, remove) | `AnimatedCount` | the rendered number rolls from the currently displayed value to the new total | 260 ms (explicitly overridden from the 520 ms default) | `enter` |
| 8 | plan summary progress bar | `LinearProgressIndicator(value: progress)` | **no implicit animation** — it repaints at the new fraction. `minHeight 8`, clipped to radius 6, track `#EFF1F0`, fill `#306543` | — | — |
| 9 | pull to refresh | `RefreshIndicator(color: #306543)` | Material's own spinner | platform default | — |
| 10 | share sheet | `showModalBottomSheet` | Material's own slide-up | platform default | — |
| 11 | dialogs | `showDialog` | Material's own scale+fade | platform default | — |
| 12 | in-row spinners | `CircularProgressIndicator(strokeWidth: 2)` | indeterminate rotation | platform default | — |
| 13 | entry-card tap | `InkWell` | Material ripple | platform default | — |
| 14 | toasts | `flutter_styled_toast` | fade in/out at the top | 4 s visible | — |

**Explicitly absent:** the stage tiles on `ProjectPlanPage` carry **no**
`EntranceAnimation` and no stagger. The list is a plain `ListView`. Only the
*editor* rows animate in. Status colour changes are not animated either — a tile
repaints in its new colour when the state emits.

The editor's `EntranceAnimation` is keyed `ValueKey<Object>(_drafts[i])` — by
draft **identity, not position** (`editor:167-172`) — so deleting a middle row
does not re-run the entrance on every row below it.

---

## 8. Authorisation

### 8.1 What the client enforces

Two independent gates, both in the cubit.

**Gate 1 — who may make a move at all** (`_mayMove`, `cubit:503-517`):

| Target status | Allowed viewer |
|---|---|
| `inProgress` | **any participant** (customer or contractor) — starting work is the contractor's, handing a submitted stage back is the customer's, and both land here |
| `submitted` | contractor only |
| `approved` | customer only |
| `paid` | customer only |
| `pending` | nobody — no move ever targets `pending` |

**Gate 2 — is the move legal at all** (`ProjectStage.canAdvance`,
`project_plan_model.dart:121-128`):

```dart
if (next == status) return false;
if (status == submitted && next == inProgress) return true;   // the one step back
return next.index == status.index + 1;                        // one step forward
```

So the legal graph is:

```
pending ──▶ inProgress ──▶ submitted ──▶ approved ──▶ paid
                  ▲             │
                  └─────────────┘   (customer: "لم تكتمل بعد")
```

Nothing may skip a step, and nothing may move backwards except
`submitted → inProgress`.

Other client gates: `savePlan` requires `isCustomer`; `acceptPlan` requires
`isContractor` **and** `!plan.acceptedByContractor`; `_submitRating` re-derives
the role rather than trusting the caller and refuses when
`subject == viewerPhone`.

`canAdvance` is checked twice — once on the client to avoid paying for a write
that cannot possibly be legal (`cubit:301`), and again **inside the transaction
against the server's copy** (`project_plan_firestore.dart:226-228`).

### 8.2 What the UI draws

`StageTile._primaryAction()` (`plan_widgets.dart:338-363`) — at most one primary
action per tile, and `null` means "it is the other side's turn":

| Stage status | Contractor sees | Customer sees | Onlooker sees |
|---|---|---|---|
| `pending` | **بدء التنفيذ** → `inProgress` | — | — |
| `inProgress` | **تم إنجاز المرحلة** → `submitted` | — | — |
| `submitted` | — | **اعتماد الإنجاز** → `approved`, **and** the outlined **لم تكتمل بعد** → `inProgress` | — |
| `approved` | — | **تأكيد سداد الدفعة** → `paid` | — |
| `paid` | — | — | — |

The app-bar edit pencil (`Icons.edit_outlined`, 20 px, `rgba(0,0,0,.87)`,
tooltip **`'تعديل الخطة'`**) is drawn only when `cubit.isCustomer` **and** a plan
exists, and is disabled while `state.saving` (`page:250-265`). The **إنشاء خطة
الدفعات** button in the empty state is drawn only when `cubit.isCustomer`.

### 8.3 What the database enforces — deployed `firestore.rules`

`firebase.json` deploys `firestore.rules`. Its plan block
(`firestore.rules:530-543`):

```
match /plan/{planId} {
  allow read: if true;

  allow create, update: if sizeOk()                                   // < 60 top-level fields
                        && planId == 'agreement'
                        && request.resource.data.stages is list
                        && request.resource.data.stages.size() <= 30
                        && isString('contractorPhone', 20)
                        && isString('contractorName', 120);

  allow delete: if true;
}
```

That is **shape, not authorisation**. The header of the block says so directly
(`:536-540`): without Firebase Auth the rules cannot tell the customer from the
contractor from a stranger. Anyone who knows a phone number and a service date
can read *and rewrite* any plan, including moving a stage to `paid`.

The stated security model is **mutual visibility** (`cubit:121-129`,
`project_plan_model.dart:170-178`): both parties read the same document, so
neither can change it without the other seeing. No money moves through the app;
this is a record, not an escrow.

`note` is **not** bounded by the rules (rules cannot reach inside a list). The
cap that actually holds is `ProjectStage.fromJson`'s truncate-on-read
(`firestore.rules:521-527` says exactly this).

### 8.4 What the database will enforce — `firestore.rules.next`

The migration file (`firestore.rules.next:766-782`) tightens the plan block to
`signedIn()` on create/update/delete, and nothing more. The comment explains why
it stops there: *"Written by both sides of a project, and the contractor is not
named anywhere in this path — so the pair cannot be checked without a `get()` on
the parent, a billed read on every plan write."*

Three companion writes this area makes are specifically accommodated in `.next`:

- **`recordCompletedJob`** writes the *contractor's* user document from the
  *customer's* session. `.next` adds a second OR-branch on `users/{phone}`
  update (`:410-422`): `signedIn()`, `affectedKeys().hasOnly(['jobsDone'])`,
  `jobsDone` is a list of `≤ 2000`, and it may only grow by exactly one (with an
  explicit absent-field branch so a contractor's **first** completed job does not
  fail).
- **`setAskedServiceStatus`** is the customer writing their own request →
  `isOwner(phone)` (`:643-657`).
- **`createReview`** is gated by `hiredTogether(subject)` (`:271-274`), which
  passes for both directions: the customer→contractor rating via
  `users/{customer}/hires/{contractor}`, and the contractor→customer rating via
  the same document read the other way round. That hire index is written
  server-side by `onApplicationApproved` (`backend/functions/index.js:1955-2020`) and is
  `allow write: if false` to every client.

### 8.5 A shipped consequence of the *current* rules

`firestore.rules` (the deployed file) contains **no `match /reviews/{reviewId}`
block at all** — verified by grep; the only two hits for "reviews" are comments.
`users/{phone}/reviews/{id}` therefore falls through to the catch-all
`match /{document=**} { allow read, write: if false; }` (`firestore.rules:925-927`).

Chased end to end, that means the completion rating on this page currently:

1. `ReviewsFirestore.createReview` → `permission-denied`
2. which `createReview` converts to `AlreadyReviewedException`
   (`reviews_firestore.dart:99-104`)
3. which `_submitRating` **swallows** (`cubit:397-402`)
4. so `markRated` runs, the plan's flag is set, the star row disappears, and
   `showDoneToast('شكرا على تقييمك')` fires — **with no review document written**

I have read every line of that path but have not run it against the deployed
project, so it is listed again in §11 rather than asserted as observed
production behaviour. It matters for the web rebuild because the rating flow's
success signal is not evidence the rating landed.

---

## 9. Edge cases, races and guards

1. **Concurrent stage moves.** `updateStageStatus` runs in a
   `runTransaction` that re-reads the document and re-checks `canAdvance`
   against the **server's** copy (`project_plan_firestore.dart:194-246`). A
   double tap, a stale screen, or both parties acting at once throws
   `StateError('تم تحديث هذه المرحلة بالفعل، حدّث الصفحة')` instead of silently
   skipping a step. This is the one place the read budget is knowingly spent
   (1 read + 1 write per move): the stages are a list inside a single document,
   so a blind `set` would silently overwrite whatever the other party changed a
   second earlier.

2. **Lost update between `savePlan` and a stage move.** `savePlan` writes the
   **whole** `stages` list with a merging `set`, outside any transaction. Two
   customers' devices (or a customer saving while the contractor submits a stage)
   can still clobber each other — the merge is field-level, and `stages` is one
   field. `savePlan` mitigates only what it can: `_openEditor` carries each
   surviving stage's `status`, `updatedAt` and `note` across by id
   (`page:115-126`), so an edit does not reset a stage the contractor has already
   finished. It does **not** re-read the server first.

3. **Route popped mid-flight.** Every `await` in the cubit is followed by an
   `isClosed` check before `emit` (`cubit:166`, `:221`, `:259`, `:313`, `:408`,
   `:477`). Note that `savePlan`, `acceptPlan` and `advanceStage` return
   **`true`** when closed after a successful write (`:221`, `:259`, `:313`) —
   the write landed, so it is not a failure — but the page is gone and no toast
   shows. Every UI callback additionally guards on `mounted`.

4. **Double tap on a stage button.** `busy` is `state.busyStageId == stage.id`,
   and the button's `onPressed` becomes `null` while busy
   (`plan_widgets.dart:474-476`). Exactly one row spins; the rest of the page
   stays live.

5. **Double tap on the accept / rate buttons.** Both key off the page-wide
   `state.saving`, so while either is in flight the accept button, the star row,
   the edit pencil and the empty-state create button are all disabled together.

6. **The stage the customer is editing was renamed and the id survived.**
   Statuses are carried by **id**, not position (`page:115-126`), so reordering
   or renaming a stage never moves another stage's status onto it. That is the
   stated reason `ProjectStage.id` exists (`project_plan_model.dart:78-80`).

7. **A stage removed in the editor.** Its status, note and timestamp are gone
   with it — the whole list is rewritten. There is no tombstone.

8. **A stage added in the editor.** New ids are
   `'s{n}{millisecondsSinceEpoch}'` after a monotonic `_nextId++`
   (`editor:96-100`), so a stage added → removed → re-added inside one editing
   session never reuses an id a server-side status is attached to.

9. **Editing an accepted plan.** If `_stagesDiffer` is true, the contractor's
   acceptance is withdrawn (`acceptedByContractor = false`, `acceptedAt = ''`),
   the banner flips back to amber, and the contractor gets the
   "تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى" notification.
   If the customer opens the editor and saves **without changing anything**,
   `_stagesDiffer` is false, acceptance survives — but a `planProposed` notification
   is **still sent** (`cubit:224-231` fires unconditionally on a successful save),
   with the *edited* wording because `existing != null`.

10. **The approval erases the note.** See J9/J11. `approved` and `paid` moves
    pass `note: ''`, and the transaction assigns it unconditionally. A
    contractor's "أنجزت صب السقف الثاني" is gone the moment the customer
    approves.

11. **Completion is idempotent three ways** (`cubit:446-457`): the plan must
    actually be complete, `jobRecorded` must not already be set, and
    `recordCompletedJob` itself re-reads inside a transaction and bails when
    `jobsDone` already contains an entry with this `id`
    (`users_firestore.dart:566-585`). The job id is
    `'{customerPhone}|{serviceDate}'` — unique per project across the whole
    platform, and stable.

12. **A failed completion never fails the payment.** `_maybeRecordCompletedJob`
    swallows its own exceptions and leaves `jobRecorded` false, so it retries the
    next time any stage moves — the right direction to fail in for a count that
    must never over-report (`test/completed_jobs_test.dart:190-202`).

13. **Rating order.** The review lands on the other party's subtree **first**,
    the plan flag second. Reversing that would suppress the prompt forever for a
    rating that never got stored
    (`test/plan_rating_cubit_test.dart:114-141`).

14. **Rating a legacy / edited plan.** `savePlan` carries `ratedByCustomer`,
    `ratedByContractor` and `jobRecorded` verbatim (`cubit:206-208`). Defaulting
    them was a shipped bug: it re-opened the one-time rating prompt (whose second
    submit then failed on the server dedupe) and could record a completed job into
    the contractor's public count a second time.

15. **Both sides rate at once.** `markRated` writes a **single field** with a
    merge (`project_plan_firestore.dart:146-158`), so the two flags can never
    overwrite each other.

16. **`isComplete` on an empty plan.** Guarded — an empty stage list is never
    complete, which would otherwise declare a brand-new plan finished and ask for
    a rating before any work began (`test/plan_completion_test.dart:45-50`).

17. **`progress` on an empty plan.** Guarded against `0/0` → `NaN`
    (`project_plan_model.dart:390-393`).

18. **A malformed stage.** Skipped, not thrown on — one bad element must never
    blank the whole plan (`:408-416`).

19. **An oversized or junk note.** Truncated to 280 and whitespace-collapsed on
    read; a numeric `note: 42` reads as `'42'`
    (`test/plan_completion_test.dart:105-127`).

20. **31+ stages.** The editor allows it; the rules refuse it. The user sees
    "لا تملك صلاحية هذا الإجراء", which does not describe the problem. See §6.1.

21. **Pull-to-refresh blanks the page.** `load()` emits `Loading`, so the
    skeleton replaces the list mid-gesture (§J15).

22. **`RefreshIndicator` on a short list.** The `ListView` has no
    `AlwaysScrollableScrollPhysics`, so on a plan short enough not to overflow
    the viewport the pull gesture may not trigger a refresh.

23. **`quotedTotal` never touches an existing plan.** `stagesFromQuote` is only
    reached when `plan == null` (`page:96-98`), and nothing is written until the
    customer presses save (`project_plan_model.dart:284-286`).

24. **A corrupt quoted price** (`NaN`, `Infinity`, `≤ 0`) falls back to
    `defaultStages()`, so it can only ever cost the customer the pre-fill
    (`:288-289`).

25. **Rounding.** `stagesFromQuote` adds the remainder to the largest-weight
    stage so the rows sum to exactly the accepted price — spreading it or
    dropping it would leave the plan a few riyals off the number both parties
    shook hands on (`:290-295`).

26. **English error leak.** If a rating is attempted with no Firebase session,
    `createReview` throws `StateError('Writing a review requires a Firebase
    session.')` and `_describeError` returns `error.message` verbatim, so an
    **English** string is toasted into an otherwise entirely Arabic UI.

27. **The note dialog's controller.** It lives in the dialog's own `State`
    (`page:480-497`), not at the call site. The previous shape — create at the
    call site, `dispose()` in a `finally` around `showDialog` — disposed the
    controller the instant `pop` ran, while the exit transition was still playing
    and the `TextField` was still listening, which is a verified on-device crash
    (`'_dependents.isEmpty': is not true`). A React port has no equivalent hazard,
    but it explains why the dialog is a separate component.

28. **The plan is one document on purpose.** A subcollection would bill one read
    per stage every time either party opened the plan — an eight-stage villa
    would be eight reads (`project_plan_model.dart:61-67`,
    `project_plan_firestore.dart:10-16`). There is no per-stage history for the
    same reason: each move **overwrites** the note rather than accumulating one.

---

## 10. Web conversion notes

### 10.1 Routing and the `serviceDate` id

`serviceDate` is `DateTime.now().toString()` — e.g.
`2026-08-20 10:00:00.000` — and it is a **path segment**. In Flutter it is
passed as an object field and never appears in a URL. On the web it must be
`encodeURIComponent`-ed in the route (spaces → `%20`, colons → `%3A`) and
decoded before building the Firestore path, or every plan 404s. Same for
`customerPhone`, which begins with `+`.

Suggested route: `/requests/[customerPhone]/[serviceDate]/plan` with both
segments encoded, plus a `/plan/edit` child (or a modal route) for the editor.

The Flutter editor is a **pushed route that returns a value**
(`Navigator.push<List<ProjectStage>>` → `pop(stages)`). There is no browser
equivalent to a route that returns data. Rebuild as either:

- a modal/drawer holding the editor form, with the parent owning the draft state
  and the save; or
- a real `/plan/edit` route that writes to a shared store (or the URL) and
  navigates back.

Whichever is chosen, **keep the invariant that the editor performs no I/O**: it
must hand titles + amounts back and let one place own the Firestore write and the
success toast.

### 10.2 No listener — keep it that way, or decide deliberately

`project_plan_firestore.dart:17-20` is explicit: there is no `snapshots()`
anywhere, because a live plan would re-bill on every change for both
participants for the life of the project. The web is where a real-time
subscription is *easiest* to add and most tempting. If you add one, it changes
the cost model this whole area was designed around, and it also removes the
`'تم تحديث هذه المرحلة بالفعل، حدّث الصفحة'` error path (which exists precisely
because screens go stale). Decide explicitly; do not add it by reflex.

If you keep the fetch-on-open model, the pull-to-refresh gesture has no direct
web equivalent — replace it with an explicit refresh control, and **do not**
reproduce the "blank the page to skeletons on refresh" behaviour (§J15); prefer
keeping the current data visible with a subtle loading indicator.

### 10.3 No browser equivalent

| Flutter thing | Web replacement |
|---|---|
| `whatsapp://send?phone=…&text=…` | `https://wa.me/{phone}?text={encoded}` (strip the leading `+`). The custom scheme does nothing in a browser. Keep the copy-to-clipboard fallback as the primary path. |
| `Clipboard.setData` | `navigator.clipboard.writeText` — needs a user gesture and a secure context; keep a visible textarea fallback. |
| `flutter_styled_toast` (4 s, top, red/green) | any toast library; match 4 s, top-centre, `#FF5252` / `#4CAF50`. |
| `showModalBottomSheet` | a bottom sheet on mobile widths; on desktop widths a small centred dialog is more idiomatic than a sheet pinned to the bottom of a 1440-px viewport. |
| `RefreshIndicator` | see §10.2. |
| Material `AlertDialog` | any accessible dialog. Both dialogs here are **barrier-dismissible**, and dismissal means *cancel the move* — wire `Esc` and scrim click to the cancel path, not to "continue with an empty note". |
| `FilteringTextInputFormatter.digitsOnly` | `inputMode="numeric"` + `pattern="[0-9]*"` + a controlled `onChange` that strips non-digits. `<input type="number">` is not equivalent — it allows `e`, `+`, `-` and `.`. |
| `flutter_screenutil` `.r/.w/.h` | `clamp()` / `rem` scaling off a 400-px reference, or just fixed px with a responsive breakpoint. Do not port a JS re-implementation of ScreenUtil. |
| `matchTextDirection` icons | Flutter mirrors `arrow_back` and `chevron_left` in RTL. Pick the glyph that points the right way in RTL and be done; do not CSS-flip an icon set. |
| `AnimatedCount` | a small `requestAnimationFrame` or spring tween; 260 ms, `cubic-bezier(.215,.61,.355,1)`, rolling from the currently displayed value. |
| `AnimatedSize` | `grid-template-rows: 0fr → 1fr` or a measured max-height transition; 260 ms `cubic-bezier(.2,0,0,1)`. |
| `ShaderMask` shimmer | a CSS `linear-gradient` background sweeping via `background-position`, 1250 ms linear infinite, RTL-aware direction. |

### 10.4 Direction and typography

The **whole area is wrapped in `Directionality(rtl)` at the page level**, not at
the app level — `ProjectPlanPage`, `ProjectPlanEditorPage`, both dialogs and the
share sheet each wrap themselves. On the web set `dir="rtl"` on the container
(or the document) and rely on logical properties.

Two deliberate LTR islands to preserve:

- the editor's amount input is `textDirection: ltr` inside the RTL page
  (`editor:293`), so digits read left-to-right with the `ريال` suffix on the
  right;
- `formatAmount` (`plan_widgets.dart:13-24`) is **hand-rolled** thousands
  grouping with ASCII commas, deliberately not `intl`/`NumberFormat`, because
  `intl` is only a transitive dependency. Reproduce it exactly:
  `12000 → '12,000'`, `formatRiyals → '12,000 ريال'`, negatives as `-12,000`,
  and note that it **rounds** (`amount.round()`), so a fractional amount from a
  legacy document is displayed rounded. `Intl.NumberFormat('ar-SA')` would emit
  Arabic-Indic digits and a different separator — that is a visible behaviour
  change; use `'en-US'` grouping or the hand-rolled version.

### 10.5 Must be rebuilt differently

1. **Immutability.** The cubit mutates `ProjectPlan`/`ProjectStage` in place and
   re-emits the same object (§3.3). Port to immutable state or nothing
   re-renders.
2. **Optimistic-update policy.** The Flutter code is strict: nothing on screen
   changes until the server write lands (`cubit:261-263` — "Mutated only after
   the write landed"). Keep that. If you add optimistic updates, you must also
   add rollback for the `'تم تحديث هذه المرحلة بالفعل'` case, which currently
   cannot happen because the UI never got ahead of the server.
3. **Two error channels, not one.** `ProjectPlanFailure` (full-page retry) and
   `actionError` (toast over a still-readable plan) must stay separate — the
   comment at `states:40-45` records this as a bug already fixed once in this
   codebase's pagination states.
4. **Toast dedupe.** `_reportedError` exists because the builder can rebuild for
   unrelated reasons while `actionError` is still set. In React, fire the toast
   from an effect keyed on the error value, not during render.
5. **The rating is one tap with no undo.** Consider whether a web UI should keep
   that; the Flutter comment at `plan_widgets.dart:618-623` describes a shipped
   bug where the star order was reversed and a single tap filed a permanent 1★.
   At minimum, keep the ascending 1→5 order under RTL and make the hover/active
   affordance unambiguous.
6. **Auth.** This area's roles are decided by comparing phone strings held on the
   client, and the deployed rules cannot check them (§8.3). A web rebuild running
   against `firestore.rules.next` gets `signedIn()` and nothing more on the plan
   document — so the *client* remains the only thing enforcing who may approve or
   pay. If the web app is where a real authorisation model finally lands, the
   place to put it is a callable function that owns the stage transition, not a
   tighter rule (the rules cannot see the contractor's phone from this path
   without a billed `get()` on the parent — `firestore.rules.next:769-772`).
7. **`serverTimestamp` vs device clock.** Every timestamp on the plan document is
   a device-clock **string**. Nothing sorts on them, so a straight port is safe,
   but do not start sorting on them, and do not mix in a `serverTimestamp` for
   some fields and not others.
8. **Share text is a pure function.** `planAsText` has no widgets, no clock and
   no I/O by design and is unit-tested (`test/feed_search_test.dart:57-131`).
   Port it as a pure TS function and port the tests with it.
9. **The 30-stage rules cap needs a client guard.** Add "أضف مرحلة" disabling at
   30 with an explanatory message, rather than letting the save fail with
   "لا تملك صلاحية هذا الإجراء" (§6.1).
10. **Clear the editor's validation message when the user edits.** The Flutter
    code never clears `_error` (§6.1). That is worth fixing rather than porting.

### 10.6 Cost model to preserve

- opening the plan: **1 read**
- the entry card on the project page: **0 reads** (decided from the already-fetched
  application list)
- a stage move: **1 read + 1 write** (the transaction)
- accept / markRated / markJobRecorded: **1 write** each
- save: **1 write**
- completion: **+1 transaction on the contractor's user doc, +1 write on the
  request doc, +1 write on the plan**
- each notification: **1 write**, which triggers exactly one push

---

## 11. Open questions

1. **Does the completion rating actually store a review in production today?**
   §8.5 traces the deployed `firestore.rules` to a catch-all deny on
   `users/{phone}/reviews/{id}`, which would make `createReview` fail with
   `permission-denied`, be converted to `AlreadyReviewedException`, and be
   swallowed — leaving the plan flagged as rated with no review written. I read
   every line of that path but did not execute it against the live project. This
   needs confirming before the web version copies the swallow at
   `cubit:397-402`.
2. **Is `firestore.rules` or `firestore.rules.next` the file actually deployed
   right now?** `firebase.json` names `firestore.rules`, and `REVIEWS_MIGRATION.md`
   describes `.next` as gated on an adoption threshold. I did not check the live
   project's deployed ruleset.
3. **Does anything else write `…/plan/agreement`?** I grepped `lib/`, `test/` and
   `backend/functions/` and found only `ProjectPlanFirestore` (plus the account-deletion
   purge). I did not audit the `backend/tools/` directory or any one-off migration
   scripts.
4. **Exact `flutter_styled_toast` animation.** I read the call sites
   (`shared.dart:100-116`: 4 s, top, red/green, 20 px margin) but not the
   package's default entrance/exit curve or duration.
5. **`RefreshIndicator` on a non-overflowing list.** I reasoned from the absence
   of `AlwaysScrollableScrollPhysics` (`page:421-423`) that the pull may not
   trigger on a short plan; I did not verify it on a device.
6. **`LinearProgressIndicator` implicit animation.** The pubspec pins
   `sdk: <3.0.0`, so this is a pre-3.7 Flutter where a determinate
   `LinearProgressIndicator` repaints without a tween. I did not confirm the
   exact Flutter version in use.
7. **Whether `deletePlan` is reachable from anywhere outside `lib/`.** It has no
   caller in `lib/` or `test/`; I did not check developer tooling.
8. **Why the deleted-stage case has no tombstone.** Removing a stage in the
   editor permanently drops its status, note and timestamp from the shared
   record. Nothing in the code comments addresses whether that is intended;
   I am reporting the behaviour, not the intent.
