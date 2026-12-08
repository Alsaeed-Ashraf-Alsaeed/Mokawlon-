# The master plan — every task, in order

Everything needed to re-apply to REGA with the whole of the regulation
satisfied, not only the eight points they listed. Work through it top to
bottom; items inside a phase can run in parallel unless a dependency says
otherwise.

**Sources:** REGA's eight-point refusal · اللائحة التنظيمية للتسويق
والإعلانات العقارية (المادة الخامسة، المادة الثامنة) · SAIP's
الدليل الاسترشادي لحقوق المؤلف, النسخة الخامسة 2025 (in `requirements/`) ·
an audit of this codebase.

**Related:** [REGA_LAUNCH_CHECKLIST.md](REGA_LAUNCH_CHECKLIST.md) explains
*why* each item exists. This file is what to *do*.

---

## The three things that decide the timeline

1. **Dammam access is not automatic.** `me-central2` is Google Cloud's only
   Saudi region, and it is **invitation-only** — access runs through **CNTXT**
   for KSA-based customers. You cannot create anything there until that is
   granted. Everything in Phase 3 waits on it, so **P0-1 is the first task in
   this document.** (`me-central1` is Doha, Qatar — it does **not** satisfy
   "في المملكة".)
2. **The database cannot be moved, but it can be replaced in place.** A
   Firestore location is immutable — but a project on Blaze can hold **several
   databases, each with its own location**. So this is a new database in the
   same project, not a new project: **Auth, users, uids, FCM tokens and app IDs
   all survive untouched.** That is the difference between a migration and a
   relaunch.
3. **Five of the eight refusal points are already built.** They only need
   deploying. Phase 1 is the reply to REGA.

---

## PHASE 0 — Start today, in parallel. These have queues.

| # | Task | Why | Done means |
|---|---|---|---|
| **P0-1** | **Request `me-central2` (Dammam) access** via CNTXT or your Google Cloud account team | Blocks all of Phase 3; المادة ٨/١١ | You can create a Firestore database and a Cloud Run service in `me-central2` |
| **P0-2** | Confirm the project is on the **Blaze** plan | Multiple databases need it | Blaze active |
| **P0-3** | **Reply to REGA** — see §Reply below | Their 7-day clock | Sent, with the three questions asked |
| **P0-4** | Start **معروف** registration for the establishment and the platform | REGA point 7; المادة ٨/١ | Application submitted |
| **P0-5** | Enquire with the **Digital Government Authority** about Nafath onboarding for the platform | REGA point 1; المادة ٨/٢ | You know the process and whether the FAL licence is a precondition |
| **P0-6** | Decide **who owns the IP**: you personally, or the establishment | Drives every SAIP document | Decided and written down |
| **P0-7** | Collect **عقد تنازل عن حقوق الملكية الفكرية** from anyone outside the establishment who wrote any part of this code | SAIP's most common rejection | Signed, or confirmed that nobody external contributed |

---

## PHASE 1 — Ship the complaints register. This is the reply. ✅ LIVE

**Deployed to production on 2026-09-07.** The register is live at
`https://mokawlon.com/complaints` and verified end to end.

- [x] **P1-1** Eight complaint functions deployed to `us-central1`
- [x] **P1-2** `firestore:rules`, `firestore:indexes`, `storage` released
      *(the 4 pre-existing indexes not in the repo were left alone — no `--force`)*
- [x] **P1-3** `NEXT_PUBLIC_FUNCTIONS_BASE_URL` set in Vercel; site deployed
- [x] **P1-4** Firebase Hosting support page already links the register
- [x] **P1-5** `WEB_ORIGINS` already carried `mokawlon.com` — no CORS trap
- [x] **P1-6** `SITE_URL` set to `https://mokawlon.com` (verified live; `www.`
      does not resolve)
- [x] **P1-7** Both Appsenders secrets granted to the new service account by
      the deploy
- [x] **P1-8a** **Production walkthrough, complainant side.** Verified against
      the live endpoints:

      | Check | Result |
      |---|---|
      | Registration issues a case number and date | `MK-2026-000001`, 2026-09-07 18:51 |
      | Deadline computed in business days | 2026-09-14 — skips Fri/Sat, lands Monday |
      | Duration rendered in Arabic | "دقيقة واحدة" |
      | Lookup, local format `0559020008` | found |
      | Lookup, international `+966559020008` | found — dial-code composition works |
      | Right case number, **wrong phone** | `not_found` |
      | **Guessed** case number `MK-2026-000002` | `not_found` — identical answer |
      | Evidence upload to closed Storage prefix | 1 file stored |
      | Complainant reply recorded under their name | stage 3, actor `complainant` |
      | Published procedure renders | all committed timings + 19911 |
      | Policy renders | legal basis + all seven clauses |
      | `/admin/complaints` | 307 → login, correctly protected |
      | Footer links | `/complaints`, `/track`, `/policy` on the homepage |

- [ ] **P1-8b** **Moderator side — needs a moderator login, so it is yours.**
      Open `/admin/complaints`, take `MK-2026-000001`, request a clarification,
      then close it. Confirm the action and the frozen processing duration
      appear on `/complaints/track`. Screenshot each step for the REGA file.
- [ ] **P1-8c** Confirm the **WhatsApp acknowledgement** for `MK-2026-000001`
      arrived on `+966559020008`. If it did not, the Appsenders credentials are
      the place to look — the register deliberately fails open, so a silent
      non-delivery does not surface as an error anywhere.
- [ ] **P1-8d** Close `MK-2026-000001` with a note saying it is a commissioning
      test. It cannot be deleted — the register forbids it by design — so the
      honest thing is to close it and let it stand as the first row.
- [ ] **P1-9** Build and submit the app to both stores so the register is in
      the app too, not only on the site

---

## PHASE 2 — Code and documents that need nobody's permission

Everything here can be done now, in parallel with Phase 0's queues.

### Advertisement data — المادة الخامسة

- [ ] **P2-1** Decide with REGA whether **رقم رخصة ممارسة النشاط (فال)** is
      per-advertisement or one platform-wide number *(question 3 in the reply)*
- [ ] **P2-2** Enforce `falLicenseNumber` in `firestore.rules` beside
      `adLicenseNumber` / `adLicenseExpiry`, if P2-1 says per-ad
- [ ] **P2-3** **Display** the licence number, its expiry and the FAL number on
      the public listing page and in the app. المادة ٥ says "إبراز" — shown,
      not merely stored. Verify on a live listing.

### Article 8 items achievable now

- [ ] **P2-4** (٨/٤, ٨/١٤) Write the internal procedure for removing a
      misleading or non-compliant advertisement **فور اكتشاف ذلك**, and confirm
      both moderators can act on it
- [ ] **P2-5** (٨/٦) Add a scheduled function that retires listings whose
      licence expired, rather than relying on `isLive()` filtering them at read
      time — an expired ad should leave the database's live set, not just the
      query
- [ ] **P2-6** (٨/٩) Audit every path that can edit a published listing and
      confirm each forces re-review. Full compliance waits on P5 (the
      REGA-sourced fields become read-only), but the audit is due now

### SAIP preparation — modify before uploading

- [ ] **P2-7** Add **copyright and author headers** to the source files, in the
      form SAIP shows: `// Copyright 2026 <owner>` and `// Author: <name>`.
      SAIP requires *"أن يتطابق اسم المبرمج في المصنَّف مع اسم المؤلف في الطلب"*
- [ ] **P2-8** Produce **Work 1 — the Flutter app**: `mobile-app/lib` only, as
      a PDF. Exclude `build/`, `.dart_tool/`, generated files and packages
- [ ] **P2-9** Produce **Work 2 — the website and backend**: `webapp/src` and
      `backend/functions/` (excluding `node_modules`, `.next`, generated files), as a
      PDF. **Two separate applications** — SAIP does not accept app code and
      web code in one request unless a single language joins them
- [ ] **P2-10** **Exclude what SAIP will not register**: HTML/CSS interface
      files, `firestore.rules` and `firestore.indexes.json` (database code),
      and anything third-party. Submitting open-source code is a listed
      rejection reason
- [ ] **P2-11** Write the **خطاب سرية** (template on p.19 of the guide) if you
      submit partial code. This is what makes "first and last 20–30 pages"
      acceptable; without it, partial code is a rejection
- [ ] **P2-12** Produce the **دليل الاستخدام والواجهات** — a PDF of screenshots
      of every screen in the app and the site, with an explanation of how it
      works
- [ ] **P2-13** Write the **وصف المصنف** for each work: programming languages
      (Dart / TypeScript / JavaScript), operating systems (Android, iOS, Web),
      runtime environment (جوال / ويب / سحابي SaaS)
- [ ] **P2-14** 🚨 **Fill in نموذج إقرار استخدام الذكاء الاصطناعي.** A large
      part of this codebase was written with an AI assistant, including most of
      the complaints register. SAIP will not register generative-AI output
      unless the author made a clear creative contribution **and declares the
      use**. Name the tool, describe your modifications and additions, and
      attach both the generated and the modified work as the form requires.
      **Do not file a declaration saying no AI was used** — a false declaration
      to an authority is far worse than a slow application, and the repository
      history is discoverable
- [ ] **P2-15** Prepare the ownership file: commercial registration, national
      ID or Iqama, the authorisation letter on letterhead (نموذج ١) and the
      letter confirming the work was created for the establishment (نموذج ٣),
      if filing in the establishment's name

### Operational commitments — write them down

- [x] **P2-16** (٨/١٠) A named contact and a procedure to answer REGA requests
      **within two working days** (written 8 Dec 2026:
      [REGA_INFORMATION_REQUESTS.md](REGA_INFORMATION_REQUESTS.md), with the contact for the REGA file; the contact is
      the owner)
- [ ] **P2-17** (٨/١٢) A procedure to notify REGA **10 working days before**
      suspending the platform
- [ ] **P2-18** (٨/١٣) A data-deletion procedure for ceasing activity
- [ ] **P2-19** Name the **compliance officer** who works the complaints queue
      and owns the published SLA. The queue notifies two hardcoded numbers
      (`+966559020008`, `+966539783865`) — confirm both are right and that both
      have notifications on

---

## PHASE 3 — Move everything into the Kingdom (المادة ٨/١١)

**Depends on P0-1.** Do not start before Dammam access is granted.

Read this before scheduling it: it is the largest and riskiest phase, and the
correct order matters more than the speed. Run the whole thing against a
staging database first.

### 3a — Provision

- [ ] **P3-1** Create a **new Firestore database** in the same project,
      location `me-central2`, id e.g. `mokawlon-ksa`
- [ ] **P3-2** Create a **new Cloud Storage bucket** in `me-central2`
      (the default bucket's location is immutable, like the database's)
- [ ] **P3-3** Add the new database to `firebase.json` as a deploy target, so
      rules and indexes can be deployed to it explicitly

### 3b — Move the data

- [ ] **P3-4** Export the `(default)` database to a GCS bucket
- [ ] **P3-5** Import it into `mokawlon-ksa`
- [ ] **P3-6** Verify **every collection** arrived, by document count:
      `users`, `properties`, `sponsoredAds`, `askedServices`, `goods`,
      `applications`, `chats` (+ `messages`), `reviews`, `notifications`,
      `fcmTokens`, `hires`, `ideabooks`, `blocked`, `saved`, `savedGoods`,
      `savedProperties`, `savedRequests`, `reports`, `verificationRequests`,
      `complaints`, `complaintCounters`, `plan`, `config`, `serverConfig`
- [ ] **P3-7** Copy Storage objects to the new bucket: `images/`,
      `verificationDocs/`, `complaintEvidence/`
- [ ] **P3-8** Deploy `firestore.rules` and `firestore.indexes.json` **to the
      new database** and confirm the indexes finish building

### 3c — Move the compute

- [ ] **P3-9** Change `FUNCTIONS_REGION` and `TRIGGER_REGION` in
      `backend/functions/index.js` to `me-central2`. Every function here is already
      2nd-gen, which is what that region requires
- [ ] **P3-10** Add `database: 'mokawlon-ksa'` to every Firestore trigger —
      `onNotificationCreated`, `onVerificationRequestCreated`,
      `onVerificationRequestDecided`, `onPropertyDecided`,
      `onAskedServiceCreated`, `onChatMessageCreated`,
      `onContentReportCreated`, `onReviewWritten`, `onApplicationApproved`,
      `onComplaintCreated`, `onComplaintDecided`
      *(supported by `firebase-functions` ^6.3.0 — verified)*
- [ ] **P3-11** Point the Admin SDK at the named database and the new bucket
      in `backend/functions/index.js` and `webapp/src/lib/firebase/admin.ts`
- [ ] **P3-12** Redeploy all 22 functions to `me-central2`; delete the old
      `us-central1` deployments **only after** the new ones are verified
- [ ] **P3-13** Update every function URL: `webapp/.env*`
      (`NEXT_PUBLIC_FUNCTIONS_BASE_URL`, the two complaint URLs, the two OTP
      URLs) and `_baseUrl` in `otp_api.dart` and `complaints_api.dart`

### 3d — Move the clients

- [ ] **P3-14** Web: `getFirestore(app, 'mokawlon-ksa')` in
      `webapp/src/lib/firebase/client.ts`, and the new bucket in the config
      *(supported by the installed `@firebase/firestore` — verified)*
- [ ] **P3-15** Flutter: `FirebaseFirestore.instanceFor(app: ..., databaseId: 'mokawlon-ksa')`
      wherever `FirebaseFirestore.instance` is used
      *(supported by the pinned `cloud_firestore` 4.17.5 — verified, no SDK
      upgrade needed)*
- [ ] **P3-16** Update `firebase_options.dart` and the web config for the new
      storage bucket

### 3e — Move the website

- [ ] **P3-17** Deploy the Next.js app to **Cloud Run in `me-central2`**.
      Firebase App Hosting does **not** support that region, so Cloud Run is
      the route
- [ ] **P3-18** Point the domain at Cloud Run; keep Vercel alive until DNS has
      propagated and the new deployment is verified
- [ ] **P3-19** Re-run the audit sweeps (`webapp/scripts/audit-live.mjs`)
      against the new origin

### 3f — Verify and close out

- [ ] **P3-20** Re-run every suite against the new database: the rules tests,
      the complaints end-to-end suite, the webapp tests, the Flutter tests
- [ ] **P3-21** Full production walkthrough again — sign-in, publish a listing,
      chat, file a complaint end-to-end
- [ ] **P3-22** Ship an app build carrying the new database id and endpoints,
      and **raise the minimum build in `config`** so older builds still
      pointing at `nam5` are retired
- [ ] **P3-23** Retire the `(default)` database only after a safe period, and
      keep an export
- [ ] **P3-24** ⚠️ **Ask REGA about Firebase Auth and FCM.** Both are global
      Google services with no region setting. Firestore, Storage, Functions and
      the website will all be in Dammam; identity and push are not, and cannot
      be without leaving Firebase entirely. Get their position **in writing**
      before you commit to any further migration

---

## PHASE 4 — Nafath (REGA point 1 · المادة ٨/٢)

**Depends on P0-5** and on REGA's answer about sequencing.

- [ ] **P4-1** Complete DGA onboarding and obtain integration credentials
- [ ] **P4-2** Add Nafath as a second identity provider alongside the phone OTP
      flow, keeping the uid model (`uid = phone`) intact so nothing else in the
      database has to change
- [ ] **P4-3** Record the verification on the user document —
      a `nafathVerified` flag written **server-side only**, like
      `verificationStatus`. A trust signal a client can set is not a trust
      signal
- [ ] **P4-4** Gate **publishing a property advertisement** on Nafath
      verification, in `firestore.rules` and in both clients. Browsing, the
      contractor side and the complaints register stay open — a complaints
      channel behind identity verification is not a complaints channel
- [ ] **P4-5** Arabic copy explaining why Nafath is required, and what happens
      to advertisers who already have listings

---

## PHASE 5 — REGA technical integration (المادة ٨/١، ٨/٣، ٨/٧، ٨/٩)

**Depends on P0-4 (معروف) and on REGA issuing the integration pack.**

- [ ] **P5-1** Obtain **دليل الربط التقني** from REGA — it is not public, and
      its scope decides how much of this phase is work
- [ ] **P5-2** Register the platform with REGA and obtain integration
      credentials (٨/١)
- [ ] **P5-3** Build the REGA client — a new module beside `backend/functions/wathq.js`
      (which is the **Wathq** commercial-registry integration for contractor
      CRs, a different system)
- [ ] **P5-4** (٨/٣) On entering an ad licence number, fetch the authoritative
      data from REGA and populate the listing from it
- [ ] **P5-5** (٨/٩) Make REGA-sourced fields **read-only to everyone**,
      moderators included, in `firestore.rules`. Only the advertiser's own free
      text stays editable
- [ ] **P5-6** (٨/٥) Validate the licence against REGA at publish time, instead
      of trusting a typed number
- [ ] **P5-7** (٨/٦) Retire the listing when REGA reports the licence expired
      or revoked, not only on the stored expiry date
- [ ] **P5-8** (٨/٧) A written procedure for keeping the integration current
      with REGA's requirements

---

## PHASE 6 — Final audit, then apply

- [ ] **P6-1** Walk **all fifteen** obligations of المادة الثامنة and record
      the evidence for each
- [ ] **P6-2** Walk المادة الخامسة against a live listing — every required
      field visible on screen
- [ ] **P6-3** Confirm every certificate is in hand: معروف, SAIP حق مؤلف (×2),
      SAIP علامة تجارية, Nafath integration
- [ ] **P6-4** Confirm hosting is inside the Kingdom, with REGA's written
      position on Auth and FCM (P3-24)
- [ ] **P6-5** Assemble the application file: certificates, the complaints
      walkthrough screenshots, the written procedures from P2-16…P2-19, and the
      hosting evidence
- [ ] **P6-6** Re-apply

---

## The reply to REGA — send in Phase 0

Three questions, and asking them is itself a good sign to the regulator:

1. **Nafath sequencing.** Does the Authority require National Single Sign-On
   integration to be live *before* the licence is issued, given that DGA
   onboarding ordinarily expects the licence to already be in hand?
2. **Hosting.** Is المادة ٨/١١ (server hosting inside the Kingdom) required at
   the point of licensing, or is it a commitment to be met within a stated
   period? *(Raise it yourself. It is far better that you tell them than that
   they find it.)*
3. **FAL number.** Should رقم رخصة ممارسة النشاط appear on each individual
   advertisement, or once platform-wide?

And state plainly what is already done: the complaints page, the form, the
registration number, the registration date, the recorded actions and the
processing duration — all live, all demonstrable, and offer to walk them
through it.

---

## Count

| Phase | Items |
|---|---|
| 0 — long-lead | 7 |
| 1 — ship the register | 9 |
| 2 — code and documents | 19 |
| 3 — the migration | 24 |
| 4 — Nafath | 5 |
| 5 — REGA integration | 8 |
| 6 — final audit | 6 |
| **Total** | **78** |

Phase 1 is days. Phase 2 is a week or two of steady work. Phase 3 is weeks and
gated on access that is not in your control. Phases 4 and 5 are gated on other
authorities.

**So: send the reply and ship Phase 1 now** — that answers five of the eight
points with something working — and let Phases 3–5 run on the timeline the
answers give you.
