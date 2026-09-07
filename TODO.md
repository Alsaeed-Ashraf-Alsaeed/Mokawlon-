# TODO — everything, one list

Work top to bottom. **🤖 = I can do it · 👤 = only you can · 👥 = together**

Sources: REGA's 8-point refusal · اللائحة التنظيمية للتسويق والإعلانات
العقارية (المادة ٥، المادة ٨ — 15 obligations) · SAIP's guide in
`requirements/` · an audit of this codebase.

---

## ✅ DONE — the complaints register (REGA points 2,3,4,5,6)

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

- [ ] **27.** 🤖 Add copyright + author headers to every source file
- [ ] **28.** 🤖 Build **Work 1** PDF — the Flutter app (`mobile-app/lib`)
- [ ] **29.** 🤖 Build **Work 2** PDF — web + backend (`webapp/src`, `functions/`)
- [ ] **30.** 🤖 Strip what SAIP rejects: HTML/CSS, database code, node_modules,
      packages, generated files
- [ ] **31.** 🤖 Write the **خطاب سرية** if submitting partial code
- [ ] **32.** 👥 Build the **دليل الاستخدام** — screenshots of every screen + how
      it works (I generate, you review)
- [ ] **33.** 🤖 Write the **وصف المصنف** — languages, OS, environment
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
- [ ] **44.** 🤖 Build the app release with the complaints screen
- [ ] **45.** 👤 Submit to Google Play and the App Store

---

## 🔵 PHASE 3 — move everything into the Kingdom (المادة ٨/١١)

**UNBLOCKED — task 14 proved Dammam is open to this project.** Do these in
order; wrong order breaks the live app.

### Provision

- [x] **46.** 🤖 ~~Create the Firestore database in `me-central2`~~ ✅ done —
      `mokawlon-ksa`, empty, live alongside `(default)`. Costs nothing until
      it holds data
- [ ] **47.** 🤖 Create the Storage bucket in `me-central2`
- [ ] **48.** 🤖 Add the new database to `firebase.json` as a deploy target

### Move the data

- [ ] **49.** 🤖 Export the current database
- [ ] **50.** 🤖 Import into the Dammam database
- [ ] **51.** 🤖 Verify all 24 collections arrived, by document count
- [ ] **52.** 🤖 Copy Storage files: `images/`, `verificationDocs/`,
      `complaintEvidence/`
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

### Move the website off Vercel

- [ ] **62.** 🤖 Deploy the site to **Cloud Run** in `me-central2`
      *(Firebase App Hosting does not support Dammam)*
- [ ] **63.** 👤 Point the domain at Cloud Run, keep Vercel until DNS settles
- [ ] **64.** 🤖 Re-run the audit sweeps against the new origin

### Verify and close out

- [ ] **65.** 🤖 Re-run all test suites against the new database
- [ ] **66.** 👥 Full walkthrough: sign in, publish a listing, chat, complain
- [ ] **67.** 👤 Ship an app build with the new database, then raise the
      minimum build so old versions retire
- [ ] **68.** 🤖 Delete the old functions in `us-central1`
- [ ] **69.** 👤 Retire the old database after a safe period — keep an export
- [ ] **70.** 👤 🚨 **Ask REGA about Auth and FCM.** They are global Google
      services with no region setting. Everything else can be in Dammam; these
      cannot, short of leaving Firebase. Get the answer **in writing**

---

## 🟣 PHASE 4 — Nafath (REGA point 1 · المادة ٨/٢)

- [ ] **71.** 👤 Complete DGA onboarding, get credentials
- [ ] **72.** 🤖 Add Nafath beside the phone OTP login
- [ ] **73.** 🤖 Record verification server-side only, like the badge
- [ ] **74.** 🤖 Require Nafath to **publish an ad** — not to browse, not to
      complain
- [ ] **75.** 🤖 Arabic copy + what happens to advertisers who already posted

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

## Count

| | Tasks |
|---|---|
| ✅ Done | 20 |
| 🔴 Now | 5 |
| 🟡 Phase 2 | 26 |
| 🔵 Phase 3 | 25 |
| 🟣 Phase 4 | 5 |
| 🟤 Phase 5 | 8 |
| ⚫ Phase 6 | 6 |
| **Total** | **89** |

**🤖 I can do 44 of them. 👤 40 are yours. 👥 5 together.**
