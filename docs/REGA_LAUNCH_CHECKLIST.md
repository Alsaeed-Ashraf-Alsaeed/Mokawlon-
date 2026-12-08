# The full list — everything to do before re-applying to REGA

> **To work through it task by task, use [REGA_MASTER_PLAN.md](REGA_MASTER_PLAN.md).** This file explains *why*
> each item exists and what state it is in; the plan is the ordered
> list of what to do, with dependencies.

Built from the regulation itself, from REGA's eight-point refusal, and from
SAIP's own guidance in `requirements/`. Every item says what the source is,
what state it is in today, and what "done" means.

**Read this first:** REGA's refusal listed eight points. The regulation they
come from — **اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة** —
imposes **fifteen** obligations on a real-estate platform. REGA flagged three
of them. The other twelve are still binding and will be checked. Two of them
this platform does not currently meet, and one of those is a hard blocker that
nothing in the refusal notice mentions.

---

## 0. Scoreboard

| Group | Items | Done | Left |
|---|---|---|---|
| A — Complaints (REGA points 2–6) | 5 | 5 | 0 |
| B — Article 8, the rest of it | 12 | 8 | 4 |
| C — Article 5, advertisement data | 8 | 7 | 1 |
| D — Certificates and registrations | 3 | 0 | 3 |
| E — Operational commitments | 4 | 0 | 4 |

**The blocker:** item **B-11**, server hosting inside the Kingdom. Everything
else is work; that one is a migration.

---

## A. Complaints — REGA points 2, 3, 4, 5, 6 ✅ DONE

Built and tested. Full detail in [REGA_COMPLIANCE.md](REGA_COMPLIANCE.md).

- [x] **A-1** صفحة لاستقبال الشكاوى — `/complaints`, and حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر in the app
- [x] **A-2** نموذج تقديم الشكوى — no account required
- [x] **A-3** رقم قيد الشكوى — `MK-2026-000123-K4QM`, sequential, allocated in the same transaction that writes the row; four random trailing characters so the number cannot be walked
- [x] **A-4** تاريخ القيد — server-stamped, sent to the complainant's phone
- [x] **A-5** الإجراءات التي تمت بشأنها — a dated stage per action, from a fixed 14-value vocabulary
- [x] **A-6** مدة معالجتها — computed in business days, excluding time spent waiting on the complainant
- [x] **A-7** Published procedure (6 stages) and policy document (`/complaints/policy`)
- [x] **A-8** Tracking, clarification replies, تظلم, withdrawal, evidence attachments

**Left to do here:** deploy it. See §F.

---

## B. المادة الثامنة — the other twelve obligations

The full article, audited against the codebase.

### ⬜ B-1 — تسجيل المنصة وربطها تقنياً مع الهيئة بعد توثيقها

**Not started.** This is the technical integration with REGA's systems, and it
is gated on the Business Center authentication (D-2). There is no REGA API
client in this codebase — `backend/functions/wathq.js` integrates **Wathq**, the
commercial-registry service used to verify contractors' CRs, which is a
different system entirely.

**Done means:** platform registered with REGA, integration credentials issued,
and the connection live. Ask REGA for the technical integration pack
(دليل الربط التقني) when you reply — it is not public, and its scope decides
how much of B-3 and B-9 is work.

### 🟨 B-2 — توثيق حسابات المعلنين عن طريق النفاذ الوطني (REGA point 1)

**Built end to end and switched off, 9 September 2026.** Sign-in stays phone OTP
over WhatsApp/SMS (`requestOtp` / `verifyOtp`, uid = phone number); النفاذ
**attaches** an identity assertion to an account that is already signed in and
the server writes a badge. المادة الثامنة/٢ asks that a publisher be
*identified* through النفاذ, not that they log in with it.

Server: `backend/functions/nafath.js`, `nafathStart`, `nafathCallback`. Clients: a
skippable post-sign-in introduction, a profile banner, a red dot on the account
tab, and a publish interception — all four in both the app and the site. Runs
today against a mock provider that **cannot be reached in production**: it needs
`provider: 'mock'` in `serverConfig/nafath` and `NAFATH_ALLOW_MOCK` in the
environment, which is unset there, and that is pinned by a test.

Still needs the onboarding agreement with the Digital Government Authority,
which normally expects the FAL licence in hand — so raise the sequencing with
REGA directly. When it lands, the change is a configuration document (issuer,
client id, redirect URI), a Secret Manager value, and `mapClaims`, whose claim
names are a guess until دليل الربط التقني arrives.

**Done means:** an advertiser cannot publish without Nafath verification —
i.e. `/config/nafath { requiredForPublishers: true }`, which is deliberately
still false because nobody carries the badge yet and switching it on today
would refuse every publisher on the platform.

### ⬜ B-3 — إضافة بيانات الإعلانات العقارية وفق المعلومات المسترجعة من أنظمة الهيئة

**Not started, blocked on B-1.** Today the advertiser types the licence number
and expiry by hand; the regulation wants the ad's data populated from what
REGA's systems return for that licence.

**Done means:** entering an ad licence number pulls the authoritative data and
the advertiser cannot contradict it.

### ✅ B-4 — إزالة الإعلان المتضمن معلومات مضللة فور اكتشاف ذلك

Moderators can remove a listing, reports and complaints both reach them, and
`onComplaintCreated` pushes to every moderator the moment a complaint lands.
The complaint action vocabulary includes `adRemoved` and `adCorrected`, so
removals are recorded against the case.

### ✅ B-5 — عدم إتاحة نشر أي إعلان عقاري غير مرخص

Enforced in `firestore.rules`: `adLicenseNumber` and `adLicenseExpiry` are
**required and non-empty** for every offer group except `wanted` — and the
rules also stop a listing claiming `offerType: 'sale'` under the `wanted`
group to dodge the check.

### ✅ B-6 — إزالة الإعلان فور انتهاء تاريخ صلاحية ترخيصه

`isLive()` in `webapp/src/lib/models/property.ts` retires a listing whose
licence has expired, independently of its approval state.

### ⬜ B-7 — تحديث نُسخ عمليات وإجراءات الربط التقني حسب متطلبات الهيئة

**Blocked on B-1.** An ongoing obligation, not a one-off.

### ✅ B-8 — إتاحة صفحة في المنصة لاستقبال الشكاوى

Group A. Done.

### ⚠️ B-9 — عدم التغيير أو إتاحة التغيير للمستخدمين على محتوى الإعلان

**Partly met, and the gap is tied to B-3.** Today an author can edit their own
listing, and `firestore.rules` forces every edit back through review — which is
the right shape. But the clause is about not altering the *licensed* content
retrieved from REGA. Until B-3 exists there is no authoritative content to
protect, so this cannot be finished before B-1/B-3.

**Done means:** REGA-sourced fields are read-only to everyone, including
moderators, and only the advertiser's own free text is editable.

### ✅ B-10 — الاستجابة لطلبات الهيئة خلال يومي عمل

**Operational, not code.** See E-1. The procedure and the lookup it uses are in
[REGA_INFORMATION_REQUESTS.md](REGA_INFORMATION_REQUESTS.md) (8 Dec 2026, migration 0560).

### 🚨 B-11 — أن يكون مقر استضافة خادم المنصة في المملكة

**NOT MET. This is the blocker, and nothing in REGA's refusal notice mentions
it.** Current hosting:

| Component | Where it runs now | Compliant? |
|---|---|---|
| Firestore | `nam5` — US multi-region | ❌ |
| Cloud Functions | `us-central1` (Iowa) | ❌ |
| Cloud Storage | default bucket, US | ❌ |
| Website (Next.js) | Vercel | ❌ |

The good news: **`me-central2` (Dammam) exists and supports what this project
needs** — Firestore, and Cloud Functions **2nd gen**, which is what this
codebase already uses (`firebase-functions/v2`).

The hard part: **a Firestore database's location is immutable.** You cannot
move `nam5` to `me-central2`. That means a new Firebase project (or a new
database) in Dammam and a full data migration — users, properties, chats,
reviews, the complaints register — plus re-deploying every function, moving
Storage objects, and re-pointing both clients.

The website is a separate decision: Vercel has no Saudi region, so the Next.js
app would move to Cloud Run or Firebase App Hosting in `me-central2`.

**Before starting this, ask REGA one question:** whether hosting inside the
Kingdom is required *at licensing* or is a commitment to be met within a stated
period. The answer changes this from "do it before applying" to "plan it" — and
it is a large, risky migration to attempt inside seven days. **Do not start the
migration on assumption.**

### ⬜ B-12 — إشعار الهيئة قبل التوقف بـ10 أيام عمل

**Operational.** See E-2.

### ⬜ B-13 — حذف كافة البيانات والمعلومات عند التوقف عن ممارسة النشاط

**Operational policy.** See E-3. The technical means exist (`deleteAccount`
already erases a user's subtree through the Admin SDK).

### ✅ B-14 — حذف أي محتوى مخالف لأحكام النظام

Moderator delete controls, the report queue, and now the complaints register
with `adRemoved` / `advertiserSuspended` as recorded actions.

### ✅ B-15 — الالتزام بالأنظمة ذات العلاقة بعمل المنصة

Terms, privacy policy, complaints policy published; moderation and blocking in
place. Ongoing rather than a checkbox.

---

## C. المادة الخامسة — what every advertisement must show

| Required | State |
|---|---|
| الحقوق العينية أو الشخصية المراد الإعلان عنها | ✅ offer type + deed type in the schema |
| وصف العقار وحالته وبياناته وموقعه | ✅ type, area, description, city, district, map pin |
| الخدمات والحقوق المرتبطة بالعقار | ✅ per-type attributes in `propertySchema` |
| وسيلة تواصل مطابقة | ✅ `contactPhone` |
| اسم المعلن | ✅ `ownerName` + `advertiserRole` (مالك / وسيط / وكيل) |
| **إبراز رقم ترخيص الإعلان** | ✅ `adLicenseNumber`, required |
| **تاريخ انتهاء صلاحية ترخيص الإعلان** | ✅ `adLicenseExpiry`, required, enforced by `isLive` |
| **رقم رخصة ممارسة النشاط للمرخص له (فال)** | ⚠️ `falLicenseNumber` exists on the model but is **not required** by the rules |

- [ ] **C-1** Decide whether `falLicenseNumber` must be mandatory, and if so
  enforce it in `firestore.rules` beside the two licence fields, and display it
  on the listing. It is the platform's own FAL number, so it may be a single
  site-wide value rather than per-ad — **confirm which REGA expects.**
- [ ] **C-2** Verify on a live listing page that the licence number and expiry
  are actually *visible to a visitor*, not merely stored. "إبراز" means shown.

---

## D. Certificates and registrations

### ⬜ D-1 — النفاذ الوطني (REGA point 1)

Same as B-2. Contact the Digital Government Authority; ask REGA about
sequencing in the same reply.

### ⬜ D-2 — توثيق المنصة لدى المركز السعودي للأعمال (REGA point 7)

The regulation words it as "توثيقها لدى المركز السعودي للتنافسية والأعمال" —
in practice the Maroof (معروف) e-commerce authentication.

- [ ] Register the establishment and the platform on معروف
- [ ] Complete authentication and obtain the certificate
- [ ] Display the Maroof badge and number in the site footer and the app
- [ ] Keep the certificate for the REGA file

### ⬜ D-3 — تسجيل اسم المنصة لدى الهيئة السعودية للملكية الفكرية (REGA point 8)

Confirmed from `requirements/`. Two separate filings:

**D-3a — حق مؤلف: مصنفات برمجية.** Portal → حقوق المؤلف → تسجيل مصنف جديد →
نوع المصنف: برمجيات وتطبيقات الحاسب الآلي. Sign-in via Nafath.

**D-3b — علامة تجارية** for the name "مقاولون" and the logo. This is the half
that produces a certificate for the platform *name*, which is what REGA asked
for. SAIP's own guidance recommends it explicitly.

#### What SAIP requires for D-3a, from their guide

- [ ] **Source code as a PDF.** The guide is explicit: *"يجب تقديم أكواد
  البرمجة المصدرية … كاملة بنسخها على ملف بصيغة PDF ولا يقبل تقديم الأكواد عبر
  الروابط."* A link, screenshots, or partial code is a listed rejection reason.
  If you will not submit the whole codebase for confidentiality, SAIP accepts a
  **خطاب سرية** (template on p.19 of the guide) — that is what makes the
  "first and last 20–30 pages" approach legitimate. Attach the letter.
- [ ] **Exclude what SAIP will not register.** Listed rejections that apply
  directly here:
  - HTML/CSS interface files
  - **database code** — so `firestore.rules` / `firestore.indexes.json` are not
    the subject of the filing
  - incomplete code and prototypes
  - **large amounts of open-source code** — strip `node_modules`, `build/`,
    `.dart_tool/`, generated files, and third-party packages. Submit *your*
    code.
- [ ] **Separate applications per work.** *"لا يتم الجمع بين اكواد التطبيق
  وصفحات الويب في طلب واحد مالم تكن لغة واحدة … مثال لـ Flutter."* For this
  project that means:
  - **Work 1:** the Flutter app (`mobile-app/lib`) — Dart covers Android and
    iOS in one work
  - **Work 2:** the website and backend (`webapp/src`, `backend/functions/`) —
    TypeScript/JavaScript
- [ ] **Author name must match the code.** *"يجب أن يتطابق اسم المبرمج في
  المصنَّف مع اسم المؤلف في الطلب."* Add copyright/author headers to the source
  files, in the style SAIP shows (`// Copyright 2026 …` / `// Author: …`).
- [ ] **Fill the description field with:** programming languages (Dart /
  TypeScript / JavaScript), operating systems (Android, iOS, Web), and runtime
  environment (جوال / ويب / سحابي SaaS).
- [ ] **User manual PDF** — screenshots of every screen plus how the app works.
- [ ] **Ownership proof** — the commercial registration, **plus an
  عقد تنازل عن حقوق الملكية الفكرية from anyone outside the establishment who
  wrote any part of this code.** SAIP lists "إرفاق عقد عمل … لا يحتوي على بند
  ينص على حقوق الملكية الفكرية" as a rejection reason. This is the item most
  likely to hold the application up.
- [ ] **National ID or Iqama** for the owner or authorised representative.
- [ ] If filing in the establishment's name, the **authorisation letter on
  letterhead** (نموذج 1 in the guide, p.7) and the letter confirming the work
  was created for the establishment (نموذج 3, p.9).

#### 🚨 D-3c — the AI declaration. Read this before filing.

SAIP's guide states plainly (p.19, and again in الأخطاء الشائعة p.47):

> "لا يمكن تسجيل البرمجيات الصادرة من الذكاء الاصطناعي التوليدي، إلا إذا تم
> تعديله أو الإضافة عليه بحيث يكون للمؤلف مساهمة إبداعية واضحة في العمل المولد
> وتعبئة نموذج (إقرار استخدام الذكاء الاصطناعي)"

**A large amount of this codebase was written by an AI assistant, including
most of the complaints register built this week.** That is a fact about this
repository and SAIP asks about it directly. It does not make registration
impossible — the rule is that the human author must have a clear creative
contribution and must declare the use — but it does mean:

- [ ] Fill in **نموذج إقرار استخدام الذكاء الاصطناعي**, naming the tool used
  and describing the modifications and additions you made
- [ ] Attach both the originally generated work and the modified work, as the
  form requires
- [ ] Be ready to describe your own creative contribution — the product design,
  the domain rules, the Arabic copy, the decisions about what the platform does

Do not file a declaration that says no AI was used. A false declaration to a
government authority is a far worse problem than a slow application, and the
code's own history is discoverable.

#### Fees (from the SAIP portal, p.45 of the guide)

| | شخص طبيعي | شخص معنوي (مؤسسة/شركة) |
|---|---|---|
| فحص تسجيل مصنف | 100 ريال | 200 ريال |
| تسجيل مصنف | 200 ريال | 400 ريال |
| **Per work** | **300 ريال** | **600 ريال** |
| **Two works** | **600 ريال** | **1,200 ريال** |

Trademark registration (D-3b) is priced separately.

Process: تقديم الطلب ودفع رسم الفحص → فحص ومراجعة → قبول ودفع رسم التسجيل →
صدور الشهادة.

---

## E. Operational commitments to write down

REGA will expect these as documented procedures, not intentions.

- [x] **E-1** A named contact and an internal procedure to answer REGA requests
  **within two working days** (B-10). Put the contact in the REGA file.
  Written 8 Dec 2026: [REGA_INFORMATION_REQUESTS.md](REGA_INFORMATION_REQUESTS.md), which also holds the contact for the
  REGA file (the establishment, its unified number, the owner as the person who handles requests, the email and the
  support numbers). On the shared server since 8 Dec 2026.
- [ ] **E-2** A written procedure to notify REGA **10 working days before**
  suspending the platform (B-12).
- [ ] **E-3** A written data-deletion procedure for ceasing activity (B-13).
- [ ] **E-4** Name the compliance officer who works the complaints queue and
  owns the published SLA. The queue currently notifies two hardcoded moderator
  numbers (`+966559020008`, `+966539783865`) — confirm those are the right
  people and that both have notifications on.

---

## F. Deploy what is already built

None of Group A counts until it is live.

- [ ] **F-1** Deploy the eight complaint functions
- [ ] **F-2** Deploy `firestore:rules`, `firestore:indexes`, `storage`
- [ ] **F-3** Deploy the website with `NEXT_PUBLIC_FUNCTIONS_BASE_URL` set
- [ ] **F-4** Deploy Firebase Hosting (the linked support page)
- [ ] **F-5** Confirm `WEB_ORIGINS` includes the production domain — a refused
  CORS preflight reads as "no internet" inside the complaint form
- [ ] **F-6** Confirm `SITE_URL` points at the live site — it is the tracking
  link in every message the register sends
- [ ] **F-7** Confirm `APPSENDER_APP_KEY` / `APPSENDER_AUTH_KEY` reach the
  complaint handlers, or acknowledgements silently do not send
- [ ] **F-8** **Test the whole flow on production**: file a complaint, check the
  WhatsApp message arrives, look the case up, attach a document, request a
  clarification from the admin queue, reply to it, close it, and confirm the
  duration and the action appear
- [ ] **F-9** Ship an app build to both stores — until it does, the app
  satisfies points 2–6 only through the website

---

## G. Order of work

**This week, before replying:**

1. F-1…F-9 — deploy and prove the complaints register works (Group A is five
   of the eight points; it is the reply)
2. C-1, C-2 — settle and display the FAL number
3. Reply to REGA with three questions: whether Nafath is required *before* the
   licence; whether in-Kingdom hosting (B-11) is required at licensing or is a
   commitment with a period; and a request for the technical integration pack
4. Start D-2 (معروف) — it is paperwork with a queue, so start it now
5. Start D-3 — assemble the source-code PDFs, the manual, the ownership
   documents and the AI declaration

**After the reply lands:**

6. B-2 / D-1 — Nafath, once DGA onboarding is open
7. B-1, B-3, B-7, B-9 — REGA technical integration
8. **B-11** — the hosting migration, scoped against REGA's answer. Plan it
   properly: a new project in `me-central2`, a data migration, functions and
   Storage moved, the website off Vercel, and both clients re-pointed.

---

## H. What "good to go" means

You can re-apply with confidence when:

- Groups A and F are live and demonstrable end-to-end
- C-1 and C-2 are settled
- D-2 and D-3 certificates are in hand, or filed with receipts to show
- You have REGA's answer on Nafath sequencing and on hosting
- E-1…E-4 are written down

Points 2–6 are demonstrable today once deployed. Points 1, 7 and 8 depend on
other authorities, and the honest position in the reply is to say what has been
filed and when — with the hosting question raised by you rather than found by
them.
