# TODO — everything, one list

Work top to bottom. **🤖 = I can do it · 👤 = only you can · 👥 = together**

Sources: REGA's 8-point refusal · اللائحة التنظيمية للتسويق والإعلانات
العقارية (المادة ٥، المادة ٨ — 15 obligations) · SAIP's guide in
`requirements/` · an audit of this codebase.

---

## 🎉 REGA ACCEPTED THE COMPLAINTS REGISTER — 2026-09-08

The second response drops points 2, 3, 4, 5 and 6. **Five of the eight are
closed.** Three remain:

1. لا يوجد تسجيل للمعلنين عن طريق النفاذ الوطني
2. عدم وجود شهادة توثيق التجارة الإلكترونية  *(معروف)*
3. عدم وجود شهادة تسجيل اسم المنصة في الهيئة السعودية للملكية الفكرية  *(SAIP)*

### And the application form now asks for two documents

Both are new, both are مطلوب, both max 5 MB (jpg/png/pdf):

- [ ] **نسخة من شركة استضافة الموقع** — proof from the hosting company
- [ ] **نسخة من مسجل النطاقات** — proof from the domain registrar

What they will show, **re-checked 2026-09-08 after the migration**:

| | |
|---|---|
| Registrar | **Name.com, Inc.** (IANA 625), sold through Vercel — registered 2026-09-06, expires 2027-09-06 |
| مالك النطاق | **FAISAL AWADH ALAMRI** — المدينة المنورة، السعودية |
| Nameservers | `NS1/NS2.VERCEL-DNS.COM` |
| Hosting | **LightNode Limited** |
| Serving from | `130.94.59.228` — **Riyadh, Saudi Arabia** |

**This is المادة ٨/١١ arriving by another route.** The Authority did not list
hosting among the three remaining points, but it is asking for the hosting
document. Before 8 September that document would have said Frankfurt and
Washington. It now says Riyadh — so the hosting document is an answer rather
than an admission, and the LightNode invoice is the thing to upload.

The registrar is a US company, but **the registrant is Saudi** — the WHOIS
record gives a Madinah address and a Saudi phone. So both documents now read
the right way: the platform runs in Riyadh, and the name is held in the
Kingdom. Generate the registrar document with `node tools/domain_evidence.mjs`;
it is `rega-evidence/domain-registrar.pdf`.

---

## ✅ DONE — the complaints register (REGA points 2,3,4,5,6 — ACCEPTED)

- [x] **1.** 🤖 Build the register: case numbers, dates, actions, duration
- [x] **2.** 🤖 Build the tracking page, appeals, withdrawal, evidence, replies
- [x] **3.** 🤖 Build the published procedure + policy pages
- [x] **4.** 🤖 Build the app screens (Flutter)
- [x] **5.** 🤖 Build the moderator queue
- [x] **6.** 🤖 Write 76 tests (rules + end-to-end), all passing
- [x] **7.** 🤖 Fix the terms that pointed at a page which never existed
- [x] **8.** 🤖 Deploy 8 functions to production
- [x] **9.** 🤖 Deploy rules, indexes, storage rules
- [x] **10.** 🤖 Deploy the website (live at mokawlon.com/complaints)
- [x] **11.** 🤖 Test on production: case `MK-2026-000001` issued and verified

---

## 🔴 NOW — today

- [ ] **11a.** 👤 🚨 **Upload build 33 to Google Play.** `1.4.0+33` is built,
      signed and verified at
      `mobile-app/build/app/outputs/bundle/release/app-release.aab`
      (sha256 `29e8f8fb…b767`, built from a clean worktree at `218265d`).
      **This is not a routine release.** It is the only thing standing between
      production and closing an OPEN security hole: the deployed rules let a
      contractor mark their own work approved and paid, and the fix cannot
      deploy until the binary that writes `stages` from the client has drained
      from both stores. Build 32 is useless for this — it was cut 14 commits
      before the callables existed. Full sequence and reasoning in
      **[SECURITY.md](SECURITY.md) section 1** — read it before deploying rules
- [ ] **11b.** 🤖 Cut an iOS build of `1.4.0+33` and submit it. Same purpose as
      11a; the last upload was rejected with ITMS-90683, fixed in `4b58fb5`
- [ ] **11c.** 👤 **After both stores are serving 33**, set `config/appVersion`
      → `minBuildAndroid: 33`, and `updateUrlIos` to the App Store link
      **before** `minBuildIos: 33`. Today that document carries only a Play
      URL, so raising the iOS minimum first walls every iPhone user out of the
      app with a button to a store they cannot install from. This is the lever
      that turns the exposure window from weeks into days
- [ ] **11d.** 🤖 **Only once 32-and-below are negligible in Play Console:**
      `npx firebase deploy --only firestore:rules`. This is what actually
      closes the hole. Deploying it before 11a–11c breaks «بدء التنفيذ» and
      every payment confirmation in the installed app

- [x] **12.** 👤 ~~Check WhatsApp on **0559020008**~~ ✅ **CONFIRMED WORKING**
      — the acknowledgement arrived. The WhatsApp channel carrying the case
      number, the date and the tracking link is proven end to end
- [ ] **13.** 👤 Open **mokawlon.com/admin/complaints**, log in, and work case
      `MK-2026-000001`: request a clarification, then close it with the reason
      "اختبار تشغيل". Screenshot every step for the REGA file
- [x] **14.** 🤖 ~~Test whether Dammam works~~ ✅ **IT WORKS.** No access
      request needed, no CNTXT, no waiting. Phase 3 is **not blocked** —
      the database `mokawlon-ksa` now exists in `me-central2`
- [ ] **15.** 👤 Start the **معروف (Maroof)** registration — REGA point 7
- [ ] **15b.** 👤 🚨 **Sign up with CNTXT** at https://cloud.cntxt.com — billing
      address confirmed as Saudi Arabia, so this is the only route: Dammam is
      sold to KSA-billed customers exclusively through them. Ask them to move
      billing for the **existing** project `mokawlon-2c4da`, never to create a
      new one. Message ready in `requests/dammam-region-access.md`.
      *(was: send the access request)* — the letter is written
      and ready at `requests/dammam-region-access.md` (English and Arabic, with
      the project id, billing account and the exact errors). You only have to
      send it, to your Google Cloud account team or to CNTXT.

      Every technical path was tried and all but one is refused:

      | Service in `me-central2` | Result |
      |---|---|
      | Firestore | ✅ open — `mokawlon-ksa` created |
      | Cloud Storage | ❌ 403 (tried `gcloud storage` **and** `gsutil`) |
      | Cloud Run | ❌ LOCATION_POLICY_VIOLATED |
      | Cloud Functions | ❌ 403 (deploy attempted with a probe function) |

      It is **not** an organisation policy — `gcp.resourceLocations` resolves to
      `allValues: ALLOW` and the project has no organisation parent — so it is
      Google's region allowlist and cannot be lifted from this side.
      **This blocks 20 tasks; nothing else does.**
- [ ] **16.** 👤 Ask the **Digital Government Authority** about Nafath
      onboarding — REGA point 1
- [ ] **17.** 👤 Decide: is the IP owned by **you personally or the
      establishment**? Everything in SAIP depends on this
- [ ] **18.** 👤 Get an **عقد تنازل** from anyone outside the establishment who
      wrote any part of this code — or confirm nobody did
- [ ] **19.** 👤 **Reply to REGA.** Say the complaints page is live, and ask:
      (a) is Nafath needed *before* the licence?
      (b) must servers be in Saudi Arabia now, or later?
      (c) does the FAL number go on every ad, or once site-wide?

---

## 🟡 PHASE 2 — needs nobody's permission

### Advertisement data (المادة ٥)

- [ ] **20.** 👤 Get REGA's answer on where the FAL number goes *(task 19c)*
- [ ] **21.** 🤖 Require `falLicenseNumber` in the rules, if per-ad
- [x] **22.** 🤖 ~~Display licence number, expiry and FAL number~~ ✅ already
      done — the listing page carries a bordered «بيانات المعلن والترخيص» block
      with the advertiser, their role, the licence number *with its expiry*,
      the FAL number and the activity licence. The app shows the same
- [ ] **23.** 👥 Check on a real live listing that all of it is visible

### Article 8 items I can do now

- [ ] **24.** 👤 Write the procedure for removing a misleading ad *فوراً* (٨/٤)
- [x] **25.** 🤖 ~~Scheduled function to retire listings with expired
      licences~~ ✅ **live** — `retireExpiredListings`, hourly (Asia/Riyadh).
      Clears `isActive`, stamps `licenceRetiredAt`, and tells the advertiser in
      their inbox why the ad stopped showing and that renewing brings it back
- [x] **26.** 🤖 ~~Audit every path that can edit a published listing~~ ✅
      done. The rules are sound — three disjoint writers, and an author's
      content edit forces `status` back to `pending`, so no edit keeps an
      approval it was not reviewed under. **One gap found and closed:** the
      author could flip `isActive` back on after the sweeper retired an expired
      ad, because that branch validates only that the value is a boolean and
      the rules cannot compare a string date against now. `onPropertyReactivated`
      now re-retires within seconds

### SAIP — modify before uploading

- [x] **27.** 🤖 ~~Add copyright + author headers to every source file~~ ✅
      462 of 463 source files carry it (`.dart`, `.ts`, `.tsx`, `.js` across
      `mobile-app/lib`, `webapp/src` and `functions`, excluding generated
      mirrors). The one exception is `mobile-app/lib/firebase_options.dart`,
      which the FlutterFire CLI regenerates and would overwrite — deliberately
      left alone
- [x] **28.** 🤖 ~~Work 1 PDF — the Flutter app~~ ✅ `saip/work1-flutter-app.pdf`
      — 201 files, 72,372 lines, 1,003 pages
- [x] **29.** 🤖 ~~Work 2 PDF — web + backend~~ ✅
      `saip/work2-web-and-backend.pdf` — 234 files, 37,526 lines, 593 pages
- [x] **30.** 🤖 ~~Strip what SAIP rejects~~ ✅ verified: Work 1 contains only
      `.dart`, Work 2 only `.js/.ts/.tsx`. No packages, no generated files, no
      `firestore.rules`, no HTML/CSS, no build output
- [x] **31.** 🤖 ~~خطاب سرية~~ ✅ **not needed** — the guidance requires it only
      «في حالة عدم تقديم الأكواد كاملة», and these PDFs are complete. Template
      is in `saip/README.md` should you file an extract instead
- [x] **32.** 🤖 ~~دليل الاستخدام والواجهات~~ ✅ `saip/manual.pdf` — 61 pages,
      21 screens: 19 captured from the live site plus the app's own complaints
      screens rendered from its widgets by a golden test, so no simulator or
      handset is needed and the images regenerate deterministically
- [x] **33.** 🤖 ~~وصف المصنف~~ ✅ on each PDF's cover: نوع المصنف، المؤلف،
      صاحب الحق، لغة البرمجة، نظام التشغيل، بيئة التشغيل، عدد الملفات والأسطر
- [ ] **34.** 👤 🚨 Fill the **إقرار استخدام الذكاء الاصطناعي**. Much of this code
      was written by AI. SAIP asks directly. Declare it — do not tick "no"
- [ ] **35.** 👤 Gather: CR, national ID, نموذج ١ authorisation letter, نموذج ٣
- [ ] **36.** 👤 Pay and submit SAIP Work 1 *(300 or 600 ريال)*
- [ ] **37.** 👤 Pay and submit SAIP Work 2 *(300 or 600 ريال)*
- [ ] **38.** 👤 File the **علامة تجارية** for the name "مقاولون" + logo

### Written procedures REGA will ask for

- [ ] **39.** 👤 Procedure: answer REGA within **2 working days** (٨/١٠)
- [ ] **40.** 👤 Procedure: notify REGA **10 days before** stopping (٨/١٢)
- [ ] **41.** 👤 Procedure: delete all data if the platform closes (٨/١٣)
- [ ] **42.** 👤 Name the compliance officer who works the complaints queue
- [ ] **43.** 👤 Confirm both moderator numbers are right and have
      notifications **on** — `+966559020008`, `+966539783865`

### Ship the app

- [x] **new.** 🤖 ~~Complaints admin screen in the app~~ ✅ built — the app's
      admin hub had العقارات، البلاغات، طلبات التوثيق but no الشكاوى, so a
      moderator could only work the register from a browser. Now first in the
      hub, with open/closed halves, the action picker, and closed cases shown
      as records
- [x] **44.** 🤖 ~~Build the app release~~ ✅ **superseded by build 31.**
      Build 30 (1.2.6+30) was built and signed but never uploaded, and it
      predates the marketplace rebuild — uploading it now would ship the old
      goods sheet
- [x] **44b.** 🤖 ~~Build 31~~ ✅ **build 31** (1.3.0+31) —
      `mobile-app/build/app/outputs/bundle/release/app-release.aab`, 101.0 MB,
      `sha256 c24ff184f8289f29aceb713fd406ca157a2f5b6c4a7d7641fa151898856ed669`.
      Signed with the UPLOAD key; `versionCode=31` / `versionName=1.3.0` and
      the package id read back out of the bundle's own manifest with `aapt2`.

      **Built from a clean `git worktree` at commit `6be0146`, not from the
      working tree.** The first attempt was built while another agent's
      uncommitted work sat in `mobile-app/lib`, so the artefact matched no
      commit at all; it was discarded and rebuilt. Any future release build
      should do the same — the working tree is shared.

      Carries everything build 30 had, plus the whole marketplace rebuild (the
      89-type catalogue, the five-step publish stepper, the board and its
      filters, the detail page, «عروضي», the review queue) and the six-step
      request form that replaced the ask-a-service sheet. `flutter analyze
      lib test` clean and `flutter test` 853 green at that commit. Minor
      version, not patch — these are new sections, not fixes
- [ ] **45.** 👤 Submit **build 31** to Google Play and the App Store

---

## 🔵 PHASE 3 — move everything into the Kingdom (المادة ٨/١١)

**UNBLOCKED — task 14 proved Dammam is open to this project.** Do these in
order; wrong order breaks the live app.

### Provision

- [x] **46.** 🤖 ~~Create the Firestore database in `me-central2`~~ ✅ done —
      `mokawlon-ksa`, empty, live alongside `(default)`. Costs nothing until
      it holds data
- [ ] **47.** 🤖 🚫 **BLOCKED** — Create the Storage bucket in `me-central2`.
      Attempted: `403 Permission denied on 'locations/me-central2'`. Cloud
      Storage in Dammam **is** gated even though Firestore was not. Needs
      task 15b below
- [ ] **48.** 🤖 Add the new database to `firebase.json` as a deploy target
- [ ] **90.** 👥 **Choose the object store for the store box** — the file
      server that will hold every uploaded photo, the private documents
      (verification papers, complaint evidence) and the database backups, on
      the Riyadh store box. Decide before that box is built; nothing is
      blocked until then (your decision AN in `YOUR-STEPS.md`: images stay on
      Firebase for now).
      **Why it is open:** the plan chose MinIO's free edition; MinIO has since
      discontinued it — the project is archived, its downloads answer
      `410 Gone`, and it gets no security fixes (known high-severity bugs are
      fixed only in its paid line). Our code does not care which program runs:
      it speaks the standard S3 language, and our own suite
      (`backend/api`: `npm run test:store`) is what each candidate was
      measured against, 24 Sep 2026.
      1. **RustFS 1.0 — my recommendation.** Free, Apache-2.0, actively
         patched. Passes all 10 tests behind our proxy (9/10 direct; the one
         miss is a header our proxy already adds). Same admin tools as MinIO,
         so our setup script changes one word. Risk: its first stable release
         is from this month, and its contributor terms let the company
         relicense future versions (released code stays open). Fenced by our
         proxy in front and by re-running the suite on every upgrade.
      2. **SeaweedFS 4.47.** Mature (since 2014), Apache-2.0, weekly releases.
         9/10 behind the proxy — the miss is harmless (the API's key sees an
         EMPTY bucket list) but one test would be loosened. More moving parts:
         nine listening ports in single-box mode and an admin service that is
         unauthenticated unless configured.
      3. **MinIO AIStor Free.** MinIO's own free single-machine edition —
         same software, so our scripts change nothing, and it receives fixes —
         but under a proprietary licence: "redistribution prohibited";
         business use, licence key and patch policy are not stated on its
         pages. Someone reads the licence first. Not run through our tests.
      4. **AWS S3 — only if AWS opens its Saudi region.** Checked 24 Sep:
         Saudi Arabia is announced, not open; Bahrain and the UAE are outside
         the Kingdom, which is the whole point of المادة ٨/١١. If it is open on
         build day it becomes my recommendation: nothing to patch, and
         backups to S3 are pgBackRest's native setup. Trade: a pay-per-use bill
         (storage is pennies; data OUT ≈ $0.10/GB, i.e. every photo view) and
         a second provider, so two hosting documents for REGA.
      5. **Managed in-Kingdom stores that exist today** — SCCC (Alibaba,
         Riyadh; the account you applied for) and Oracle (Jeddah) — speak S3
         too. Not measured; if the SCCC account clears I can run the suite
         against it.
      Excluded: Garage (cannot enforce write-once, which our uploads rely
      on); staying on free MinIO (no fixes, ever).
      **What your answer changes:** only
      `backend/infra/scripts/provision-store.sh` (today it downloads MinIO
      from the dead URL) and the dev/test image; the API, the proxy and the
      tests stay as they are. Answer "1" … "5" — or "you pick", and it is
      RustFS.
- [ ] **91.** 👤 **Animated GIF banners in sponsored announcements** — the announcement
      form says «ويمكن إضافة صور GIF متحركة», and today's app stores a GIF as picked.
      The new server signs WebP, JPEG and PNG only, so on the API a GIF is refused
      before it is sent («نوع الصورة غير مدعوم»). Two choices, and it is yours
      because it is a feature of a paid product: **(a) keep them** — one type added
      to the server's allowlist for public images, stored as picked with no smaller
      sizes (a GIF carries no camera metadata, so the rule that refuses the untouched
      original does not apply to it), ~a day; **(b) drop them** — the form's sentence
      changes and existing animated banners keep working as migrated addresses. My
      recommendation is (a): the form has been promising it. Until you answer, the
      API refuses GIFs with that message and nothing else changes.

### Move the data

- [ ] **49.** 🤖 Export the current database
- [ ] **50.** 🤖 Import into the Dammam database
- [ ] **51.** 🤖 Verify all 24 collections arrived, by document count
- [ ] **52.** 🤖 Copy Storage files: `images/`, `verificationDocs/`,
      `complaintEvidence/`
- [ ] **52a.** 🤖 **Copy only the photographs something still shows.** Since H4i
      an edit can keep a migrated photograph by its address, and one the seller
      drops simply stops being referenced: it has no upload record, so the sweep
      that deletes let-go uploads never sees it. So when `images/` is copied into
      the Kingdom (task 52) and at the day-90 archive, copy only the addresses a
      row still points at — every photo column, the same list `uploads_hold`
      walks (0296) — or mint upload records for exactly those and let the sweep
      retire the rest. A bulk copy of the folder carries every dropped
      photograph with it, owned by nobody, for ever.
- [ ] **53.** 🤖 Deploy rules + indexes to the new database, wait for indexes

### Move the compute

- [ ] **54.** 🤖 Change the functions region to `me-central2`
- [ ] **55.** 🤖 Add `database:` to all 11 Firestore triggers
- [ ] **56.** 🤖 Point the Admin SDK at the new database and bucket
- [ ] **57.** 🤖 Redeploy all 22 functions to Dammam
- [ ] **58.** 🤖 Update every function URL — web env + both Dart API clients

### Move the clients

- [ ] **59.** 🤖 Web: target the named database
- [ ] **60.** 🤖 Flutter: target the named database
- [ ] **61.** 🤖 Update `firebase_options.dart` + web config for the new bucket

### ✅ Move the website off Vercel — DONE

Cloud Run was abandoned, not solved: `me-central2` returned
`LOCATION_POLICY_VIOLATED`, gated the same way Storage is. The site runs on a
LightNode VPS in Riyadh instead. See `INFRASTRUCTURE.md`.

- [x] **62.** 🤖 ~~Deploy to Cloud Run in `me-central2`~~ — replaced: Docker +
      Caddy on `130.94.59.228`, Riyadh, via `tools/deploy-ksa.sh`
- [x] **63.** 🤖 Point the domain at it. `www` first as a canary, then the
      apex, Vercel left serving throughout. Verified on five public resolvers
- [x] **64.** 🤖 Re-run the sweeps against the new origin — 19 routes 200,
      `www` 301s to the apex, `http` 308s to `https`, certificate valid to
      2026-12-07
- [ ] **64a.** 👤 Detach `mokawlon.com` from the Vercel **project** (dashboard:
      Settings → Domains → Remove). Not `vercel domains remove` — that removes
      ownership and would take the DNS zone with it

### Verify and close out

- [ ] **65.** 🤖 Re-run all test suites against the new database
- [ ] **66.** 👥 Full walkthrough: sign in, publish a listing, chat, complain
- [ ] **67.** 👤 Ship an app build with the new database, then raise the
      minimum build so old versions retire
- [ ] **68.** 🤖 Delete the old functions in `us-central1`
- [ ] **69.** 👤 Retire the old database after a safe period — keep an export
- [x] **70.** ~~🚨 **Ask REGA about Auth and FCM.**~~ **Decided 10 Sep 2026: do
      not ask.** The migration takes Firebase Auth out of the picture — OTP
      moves to WhatsApp (Appsender) plus a Saudi SMS provider — so the only
      Google service left is FCM for Android push, which has no alternative.
      One narrow exception is not worth opening a correspondence a licence
      application does not require. `requests/rega-reply.md` already sets the
      rule: answer directly if asked, volunteer nothing unprompted

---

## 🟣 PHASE 4 — Nafath (REGA point 1 · المادة ٨/٢)

The requirement is settled — REGA confirmed anyone publishing a property
advertisement must sign in through النفاذ الوطني الموحد. The *mechanism* is
not: it needs credentials the platform does not have, and REGA has not yet
answered `requests/nafath-onboarding.md`. So the parts that do not depend on
their answer are done, and the parts that do are waiting rather than guessed.

**Everything downstream of the credentials is now written and tested against a
mock provider** (9 September 2026), so the day the credentials arrive the change
is a config document and one claim-mapping function — not a build under time
pressure with the Authority waiting. See `webapp/spec/nafath.md`.

- [ ] **71.** 👤 🚨 Send `requests/nafath-onboarding.md` to REGA. Everything
      below it is blocked on the reply — the integration cannot be written
      against a protocol nobody has published to us
- [x] **73.** 🤖 ~~Record verification server-side only~~ ✅ `nafathVerified`,
      `nafathVerifiedAt` and `nationalId` are server-owned on `users/{phone}`,
      writable only through the Admin SDK. A client that could set them could
      publish, so the two are one feature — pinned in `auth-rules.test.js`
- [x] **74.** 🤖 ~~Require Nafath to publish an ad~~ ✅ the gate is in
      `firestore.rules` on `properties` create, and **ships switched off**.
      `/config/nafath` `{ requiredForPublishers: true }` turns it on — one
      field in the console, not a rules deploy on the day the Authority is
      waiting. Nobody carries `nafathVerified` yet, so a gate switched on today
      would refuse every publisher on the platform. Six tests in
      `properties.test.js` pin both directions
- [x] **72.** 🤖 ~~Add Nafath beside the phone OTP login~~ ✅ built end to end
      against a **mock provider**, both front ends, 9 September 2026. Not a
      login door: Nafath **attaches** an identity assertion to the account that
      is already signed in and the server writes a badge. Every uid in this
      database is a phone number, and المادة الثامنة/٢ asks that a publisher be
      *identified* through النفاذ, not that they log in with it.
      `functions/nafath.js` + `nafathStart`/`nafathCallback`; four surfaces in
      each client — post-sign-in prompt (skippable, «لا تظهر مرة أخرى»),
      profile banner, red dot, publish interception. **The mock cannot run in
      production**: it needs `provider: 'mock'` in `serverConfig/nafath` AND
      `NAFATH_ALLOW_MOCK` in the environment, which is unset there, and that
      is pinned in `rules-tests/nafath-provider.test.js`. What is still
      blocked on 71 is one function — `mapClaims` — plus the issuer, client id
      and endpoints, all of which are console fields rather than a deploy
- [ ] **75.** 🤖 🚫 What happens to advertisers who already posted —
      **blocked on 71**. The answer depends on whether REGA wants existing
      listings retired or grandfathered. The gate is create-only today, so the
      default is grandfathered and no decision has been made by accident.
      (The Arabic copy half of this task is done — `NafathCopy` in Dart and
      `nafathCopy` in TypeScript, two states, and it never claims publishing
      is blocked while the gate is off)

---

## 🟤 PHASE 5 — REGA technical integration (٨/١، ٨/٣، ٨/٧، ٨/٩)

- [ ] **76.** 👤 Get **دليل الربط التقني** from REGA
- [ ] **77.** 👤 Register the platform with REGA, get credentials (٨/١)
- [ ] **78.** 🤖 Build the REGA API client
- [ ] **79.** 🤖 Populate ads from REGA's data, not typed input (٨/٣)
- [ ] **80.** 🤖 Make REGA-sourced fields read-only to everyone (٨/٩)
- [ ] **81.** 🤖 Validate the licence with REGA at publish time (٨/٥)
- [ ] **82.** 🤖 Retire ads when REGA says the licence ended (٨/٦)
- [ ] **83.** 👤 Procedure for keeping the integration current (٨/٧)

---

## 🟠 SEO — being found

Done 8 September 2026, after the move to Riyadh.

- [x] **S1.** 🤖 Give each offer board its own identity. `/properties` served
      four tabs — للبيع / للإيجار / مطلوب / أخرى — under one title and one
      canonical pointing at the sale board, so Google folded the other three
      into it. Each now has its own title, description and canonical
- [x] **S2.** 🤖 Collapse the filter combinations. City, type, price, area,
      rooms, sort and the paging cursor all canonicalise to their offer board,
      so unbounded facets stop competing with the pages that should rank
- [x] **S3.** 🤖 Move `BreadcrumbList` into `Breadcrumbs`, beside the trail it
      describes. Four pages hand-wrote their own and all four had drifted;
      fifteen more never had any, including the listing and contractor pages
- [x] **S4.** 🤖 `ItemList` on the homepage and the property boards — each
      listing declared a `RealEstateListing`, but nothing said the board was a
      list of them
- [x] **S5.** 🤖 Add the three non-default offer boards and `/properties/map`
      to the sitemap (3,546 URLs, all on `mokawlon.com`)
- [x] **S6.** 🤖 Turn on compression. Nothing in the chain was doing it once
      Vercel's edge was gone: 206 KB of HTML that gzips to 28 KB. Load time
      0.98 s → 0.64 s
- [x] **S7.** 🤖 Give the build its database, so prerendered pages stop
      shipping empty. See `INFRASTRUCTURE.md`

### Still to do, and it needs your Google account

- [ ] **S8.** 👤 Search Console. The domain property is already verified — the
      `google-site-verification` TXT record is live — so open
      [search.google.com/search-console](https://search.google.com/search-console),
      pick the `mokawlon.com` property, and:
      - **Sitemaps** → submit `sitemap.xml`
      - **URL Inspection** → paste `https://mokawlon.com` → *Request indexing*.
        Do the same for `/properties`, `/properties?offer=rent` and
        `/contractors`. That is the fastest way to get the new pages looked at;
        the sitemap covers the other 3,542
- [ ] **S9.** 👤 A week later, check **Pages** for anything reported as
      *Crawled – currently not indexed*, and **Enhancements** for breadcrumb or
      merchant-listing errors. The markup validates locally, but Google is the
      one that decides
- [ ] **S10.** 👤 Nothing needs redirecting. The hosting moved; the URLs did
      not. Google sees the same domain and the same paths, so there is no
      migration to declare and no ranking reset to expect

### Worth knowing

Rankings will not move for weeks. The site is new — the domain was registered
2 September 2026 — and «عقارات للبيع في الرياض» is among the most competitive
Arabic queries there is. What was fixed here is the part that was actively
working against the site: pages telling Google they were duplicates of each
other, landing pages shipping empty, and every page seven times heavier than it
needed to be. Volume of real listings is what moves it from here.

## ⚫ PHASE 6 — final check, then apply

- [ ] **84.** 👥 Walk all **15** obligations of المادة ٨, record the evidence
- [ ] **85.** 👥 Walk المادة ٥ against a live listing
- [ ] **86.** 👤 Confirm every certificate is in hand: معروف, SAIP ×2, علامة
      تجارية, Nafath
- [ ] **87.** 👤 Confirm hosting is in the Kingdom + REGA's written answer on
      Auth/FCM
- [ ] **88.** 👤 Assemble the file: certificates, screenshots, procedures
- [ ] **89.** 👤 **Re-apply to REGA**

---

## 📍 App — later, your call

- [ ] **D1.** 👤 **District outlines: pick more sources.** You, 25 November
      2026: «skip it for now will check afterwards but add it in the docs in a
      to do list».

      **Today:** the app knows 476 of our 612 districts. 421 have an outline
      on the map; 55 have a centre point only. All of it is openly licensed
      (OpenStreetMap, Kontur, Who's On First, GeoNames, Wikidata) and credited
      on «مصادر بيانات الأحياء». The other 136 open the map on the city, with
      no outline.

      **Choose one:**
      - **(a) — recommended:** add official public government maps. These are
        the Makkah and Qassim municipal maps (outlines) and GEOSA's national
        basemap (points). They are public, but no licence is stated.
      - **(b):** (a), plus unofficial copies of the national address data
        (Tabaqat, saudi-national-address). They cover more districts, but
        their licence is doubtful.
      - **(c):** keep the 476 licensed districts only.

      **Or ask for the data:** a Balady data request (about 5 working days),
      Riyadh's open-data portal, or GEOSA's «Geospatial Data Request».

---

## Count

| | Tasks |
|---|---|
| ✅ Done | 28 |
| 🔴 Now | 5 |
| 🟡 Phase 2 | 26 |
| 🔵 Phase 3 | 25 |
| 🟣 Phase 4 | 5 |
| 🟤 Phase 5 | 8 |
| ⚫ Phase 6 | 6 |
| **Total** | **89** |

**🤖 I can do 44 of them. 👤 40 are yours. 👥 5 together.**
