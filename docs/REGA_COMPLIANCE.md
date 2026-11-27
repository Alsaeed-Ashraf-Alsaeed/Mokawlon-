# REGA / FAL licence — the eight refusal points

> **Start with [REGA_MASTER_PLAN.md](REGA_MASTER_PLAN.md)** — the ordered
> task list — and [REGA_LAUNCH_CHECKLIST.md](REGA_LAUNCH_CHECKLIST.md) for why each item exists. This
> file covers the eight points REGA actually listed. The checklist covers the
> whole of المادة الثامنة — fifteen obligations, of which REGA flagged three —
> plus the SAIP filing requirements and the one blocker the refusal notice does
> not mention: the platform's servers must be hosted inside the Kingdom, and
> today they are in Iowa.

The Real Estate General Authority (الهيئة العامة للعقار) refused the platform
licence application for منصة مقاولون on eight points, with seven working days
to complete them. This file tracks each point: what the regulation asks for,
what was built, where it lives, and how to verify it.

**Five of the eight are one obligation** — a complaints register — and it is
built, on the website and in the app. Three are certificates that have to be
obtained from other authorities and cannot be written in code.

| # | Refusal point | Status |
|---|---|---|
| 1 | لا يوجد تسجيل للمعلنين عن طريق النفاذ الوطني | 🟨 Built end to end, switched off — needs a Nafath agreement to go live |
| 2 | عدم وجود صفحة لاستقبال الشكاوى في المنصة | ✅ Built |
| 3 | عدم وجود نموذج لتقديم الشكاوى | ✅ Built |
| 4 | عدم وجود رقم لقيد الشكوى | ✅ Built |
| 5 | عدم وجود تاريخ لقيد الشكوى | ✅ Built |
| 6 | عدم وجود إجراءات لمعالجة الشكاوى | ✅ Built and published |
| 7 | عدم وجود شهادة توثيق التجارة الإلكترونية | ⬜ External — Saudi Business Center / معروف |
| 8 | عدم وجود شهادة تسجيل اسم المنصة | ⬜ External — SAIP (الهيئة السعودية للملكية الفكرية) |

---

## The clause, and how it was read

Points 2–6 are not a wish list. They are one sentence of a binding regulation —
**اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة، البند ٨**:

> "صفحة في المنصة لاستقبال الشكاوى، على أن تتضمن نموذج تقديم الشكوى
> ورقم قيد الشكوى وتاريخها، **والإجراءات التي تمت بشأنها ومدة معالجتها**"

That is six deliverables, and the build traces to each:

| # | The clause asks for | Where it is |
|---|---|---|
| 1 | صفحة لاستقبال الشكاوى | `mokawlon.com/complaints` · in the app: حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر |
| 2 | نموذج تقديم الشكوى | Same page. **No account required** — a signed-out visitor can file |
| 3 | رقم قيد الشكوى | Issued on submit: `MK-2026-000123-K4QM`, sequential, never reused; the four trailing characters are random, because the number is half the credential that guards the case |
| 4 | وتاريخها | Issued on submit, server-stamped in Riyadh time |
| 5 | **الإجراءات التي تمت بشأنها** | A dated stage per action, from a fixed 14-value vocabulary |
| 6 | **ومدة معالجتها** | A duration in Arabic, in business days, excluding time spent waiting on the complainant |

The last two are what most implementations miss, and they are the ones that
turn a contact form into a register. "الإجراءات" is not a status label —
"resolved" does not say whether the advertisement was corrected, removed, or
found compliant — so a moderator must pick a real action, from a closed list,
and it is stamped onto the timeline. "مدة معالجتها" is not two dates for the
reader to subtract — it is computed, rendered ("٣ أيام وساعتان") and frozen
onto the row at closure.

For reference: ديل, a registered platform, sends "الاقتراحات والشكاوى" to a
Google Form; عقار has no complaints page in its footer at all. The bar used
here is the regulation, not the field.

---

## What the register does

**Filing.** Anyone, signed in or not. Name and a reachable phone are required
because a complaint we cannot answer is one we cannot resolve; national ID,
email, the advertiser's number and the advertisement licence are optional. The
case number and date are issued inside the transaction that writes the row and
shown immediately — and sent to the complainant's phone over WhatsApp, because
an on-screen receipt is lost the moment the tab closes.

**Evidence.** Up to five documents per case (images, plus PDF from the web),
uploaded after registration under the case number, stored in a Storage prefix
closed to every client.

**Correspondence.** A moderator can request a clarification. The case moves to
`awaitingComplainant`, the complainant is messaged, and **the processing clock
stops** — a case waiting on the person who filed it is not one we are late on.
Their reply is filed as a stage under their own name and restarts the clock.

**Appeal (تظلم).** Within fifteen days of closure, on the *same* case number
rather than as a new complaint that refers to the old one. One grievance, one
number, one history. The case reopens with a fresh deadline.

**Withdrawal.** The complainant can close their own case. It is recorded as a
stage, never deleted — deleting a row is not an option in a register.

**Notifications.** Registration, clarification requests, and closure (with the
action taken and the total processing duration) all go to the complainant's
phone. This is stage 4 of the published procedure, kept rather than promised.

**The published documents.** `/complaints` carries the six-stage procedure with
its committed times; `/complaints/policy` is the policy as an instrument —
scope, who may complain, what the platform can and cannot do, the complainant's
rights, confidentiality and retention, and the regulation it answers. Both are
mirrored word for word in the app.

### The committed timings, as published

| Stage | Time |
|---|---|
| Registration and case number | Immediately |
| Triage and classification | 1 business day |
| Study and action | 5 business days from registration |
| Notification of outcome and closure | 5 business days from registration |
| Appeal | 15 days from closure |
| Escalation to REGA | Any time — stated not to require exhausting our process |

Deadlines are computed in **business days** (the Saudi weekend is Friday and
Saturday). A platform that says "٥ أيام عمل" and then measures calendar days
has quietly given itself two extra days over every weekend.

---

## How it is built

**Intake is server-side** (`backend/functions/complaints.js`), for three reasons that
each independently rule out a client write:

1. **Anyone may complain.** Someone harmed by a listing here may have no
   account. `firestore.rules` cannot express "anonymous may create but never
   read" — a client that can create can be made to create a million.
2. **The case number must be trustworthy.** A number the client picks is not a
   register, it is a suggestion. It is allocated inside the same transaction
   that writes the row.
3. **Throttling.** An open endpoint needs a ceiling and the rules language has
   no counters.

**The case number is the document id.** Sequential within the year, speakable
over a telephone, and structurally impossible to duplicate.

**Looking a case up needs the number *and* the phone.** Case numbers are
sequential and therefore enumerable — the price of a number a human can read
aloud. The server answers `not_found` identically for a case that does not
exist and one filed under a different phone. The reply omits the triage IP, the
reported party's number, and the moderator who signed each stage.

**The record is server-owned.** `firestore.rules` lets a moderator write five
keys — `status`, `lastAction`, `resolvedBy`, `resolvedAt`, `resolutionNote` —
and nothing else. The timeline, the deadline, the closure date, the SLA clock,
the processing duration, whether the commitment was met, the evidence list and
the appeal count are all written by the server. A moderator decides; the server
records what the decision meant and when. An audit trail the audited party
maintains is not evidence. Complaints can never be deleted.

### Files

| Layer | Path |
|---|---|
| The register: endpoints, triggers, SLA clock, vocabulary | `backend/functions/complaints.js` |
| Wiring and the plain-text WhatsApp sender | `backend/functions/index.js` — the Complaints section |
| Access rules | `firestore.rules` — `match /complaints/{caseNumber}` |
| Evidence storage | `storage.rules` — `match /complaintEvidence/...` |
| Index | `firestore.indexes.json` — `complaints (status, createdAt)` |
| Web page + procedure | `webapp/src/app/complaints/page.tsx` |
| Web policy document | `webapp/src/app/complaints/policy/page.tsx` |
| Web tracking + case actions | `webapp/src/app/complaints/track/page.tsx` |
| Web form, tracker, uploader | `webapp/src/components/complaints/` |
| Web model + published text | `webapp/src/lib/models/complaint.ts` |
| Moderator queue | `webapp/src/app/admin/complaints/page.tsx` |
| App screen | `mobile-app/lib/ui/pages/complaints_page.dart` |
| App policy screen | `mobile-app/lib/ui/pages/complaints_policy_page.dart` |
| App model + published text | `mobile-app/lib/data/models/complaint.dart` |
| App API client | `mobile-app/lib/data/web_services/users_firestore/complaints_api.dart` |

The category keys, status keys, action vocabulary, procedure and policy exist
in **three** copies — server, web, app. The clients draw the pickers, the server
validates them, and a value they disagree on is a form that fails on submit
with nothing the user can fix. Keep them in sync.

### Tests

```
npm --prefix rules-tests run test:admin        # 34 tests, 18 on the register's rules
npm --prefix rules-tests run test:complaints   # 42 end-to-end tests
```

The end-to-end suite covers what would be expensive to get wrong: eight
concurrent filings receive eight distinct case numbers; a refused complaint
burns no number; the deadline lands in business days and never on a weekend;
every way a Saudi number is written (`0500000001`, `500000001`,
`+966500000001`, `00966…`, spaced) lands on the same stored number and finds
the same case; a foreign number is not rewritten into a Saudi one; a case
number alone will not open a case, and neither will it for any case action; the
processing clock pauses on `awaitingComplainant` and resumes on reply; a reply
is filed once and not duplicated by the trigger; an appeal reopens the same
case number with a fresh deadline; a withdrawn case keeps its row and cannot be
appealed; an action outside the vocabulary never enters the register; and
evidence is listed to the complainant without any link to the file.

### To deploy

```bash
firebase deploy --only functions:submitComplaint,functions:trackComplaint,\
functions:respondToComplaint,functions:appealComplaint,functions:withdrawComplaint,\
functions:attachComplaintEvidence,functions:onComplaintCreated,functions:onComplaintDecided
firebase deploy --only firestore:rules,firestore:indexes,storage
firebase deploy --only hosting            # the linked support page
cd webapp && vercel --prod                # or the usual deploy path
```

Then set these in the Vercel project (values in `webapp/.env.example`):

- `NEXT_PUBLIC_FUNCTIONS_BASE_URL` — the Cloud Functions origin, which the six
  complaint handlers derive from.
- `NEXT_PUBLIC_SUBMIT_COMPLAINT_URL` and `NEXT_PUBLIC_TRACK_COMPLAINT_URL` are
  still honoured if already set.

Also confirm:

- `WEB_ORIGINS` on the functions includes the production domain. A refused CORS
  preflight reads as "no internet" inside the form.
- `SITE_URL` on the functions points at the live site — it is the tracking link
  in every message the register sends.
- `APPSENDER_APP_KEY` / `APPSENDER_AUTH_KEY` are available to the complaint
  handlers. Without them the register still works and notifications simply fail
  — deliberately fail-open, since a gateway outage must never fail a
  registration — but the complainant then has only the on-screen receipt.

Finally, ship an app build so the screen reaches the stores. **Until it ships,
the app satisfies these points only via the website.**

---

## Point 1 — Nafath registration for advertisers

**Built and waiting on credentials, not on code.** As of 9 September 2026 the
whole flow exists in both front ends and on the server, running against a mock
identity provider that cannot be reached in production. What is outstanding is
the onboarding agreement, and one function — `mapClaims` — whose claim names are
a guess until دليل الربط التقني arrives. See `webapp/spec/nafath.md`.

The same المادة الثامنة requires "توثيق حسابات المعلنين عن طريق النفاذ
الوطني" — and, separately, "تسجيل المنصة وربطها تقنياً مع الهيئة بعد توثيقها
لدى المركز السعودي للأعمال", which is where points 7 and 8 come from.

Sign-in today is a phone OTP over WhatsApp or SMS (`requestOtp` / `verifyOtp`,
with the uid being the phone number), and it stays that way. النفاذ **attaches**
an identity assertion to an account that is already signed in rather than
replacing the sign-in: every uid in this database is a phone number — user
documents, chat ids, reviews, complaints — and Nafath returns a national ID.
المادة الثامنة/٢ asks that a publisher be *identified* through النفاذ, not that
they log in with it, so the attach model satisfies it without moving every
identifier in the product.

What that looks like to a user: after signing in, an unverified account is shown
a skippable introduction; the profile carries a standing banner and the account
tab a red dot; and the property composer refuses before the form is drawn once
the gate is on. The badge itself (`nafathVerified`) is server-owned and the
national ID is never public — it lives in `users/{phone}/private/identity`,
which no client may read, so what the platform publishes is that the state
confirmed this person, not who they are.

The advertising-licence side is already built and is a separate requirement:
`adLicenseNumber`, `adLicenseExpiry` and `falLicenseNumber` are carried on every
property listing (`webapp/src/lib/models/property.ts`), and a listing whose
licence has lapsed is retired automatically. What is missing is verification of
the **advertiser's identity** through the National Single Sign-On.

Integrating Nafath requires an onboarding agreement with the Digital Government
Authority, which normally expects the FAL licence in hand — so this is
ordinarily sequenced after the other points, not before them. **Confirm the
sequence with REGA when replying:** if they require Nafath before issuing the
licence, DGA onboarding has to start immediately and in parallel.

Once access is granted the work is bounded, and most of it is already done: the
issuer, client id, redirect URI and endpoints are fields in a configuration
document, the secret is a bound Secret Manager value, and the claim mapping is
one isolated pure function with tests. Switching the gate on is a single boolean
in `/config/nafath` — not a rules deploy on the day the Authority is waiting.

**The gate ships switched off, deliberately.** Nobody carries the badge yet, so
a gate switched on before the integration is live would refuse every publisher
on the platform at once. `backend/rules-tests/properties.test.js` pins both directions.

---

## Points 7 and 8 — certificates

Neither is a code change. Nothing in the platform claims to hold either
certificate, so there is nothing to correct — they have to be obtained and
supplied.

**7 — شهادة توثيق التجارة الإلكترونية.** The regulation names
المركز السعودي للتنافسية والأعمال (the Saudi Business Center) as the body the
platform must be authenticated with before it is registered and connected to
the Authority. In practice this is the Maroof (معروف) e-commerce
authentication. Register the platform, complete authentication, and add the
Maroof badge and number to the site footer once issued.

**8 — شهادة تسجيل اسم المنصة لدى الهيئة السعودية للملكية الفكرية (SAIP).**
Confirmed from the guidance in `requirements/`. An application has two halves,
and REGA's wording ("تسجيل اسم المنصة") points at the second:

- **حقوق المؤلف — مصنفات برمجية.** The app and site are registered as a
  software work under copyright. Portal → حقوق المؤلف → تسجيل مصنف جديد → نوع
  المصنف: برمجيات الحاسب الآلي وتطبيقاته. Sign-in is via Nafath.
- **علامة تجارية.** The name "مقاولون" and the logo, registered as a trademark
  — this is the half that produces a certificate for the platform *name*.

Documents to prepare:

| Required | Notes |
|---|---|
| ملف الأكواد البرمجية | Source code as a text file — the first and last 20–30 pages if it is large |
| دليل الاستخدام والواجهات | A PDF of screenshots of every screen, plus how the app works |
| إثبات الملكية | The commercial registration; **plus an IP assignment contract (عقد تنازل عن حقوق الملكية الفكرية) if any part was written by an external developer** |
| الهوية الوطنية أو الإقامة | For the owner or the authorised representative |

Fees are SAR 400 for an individual's software work (different for a company).
Protection runs for the author's life plus 50 years, or 50 years from
publication where the owner is a legal entity.

Two things are worth settling before filing. First, whether the work is
registered in your own name or the establishment's — that decision drives which
ownership documents are needed. Second, the assignment contract: if anyone
outside the establishment wrote any part of this codebase, SAIP will ask for
it, and it is the item most likely to hold the application up.

---

## Replying to REGA

Points 2–6 can be demonstrated live rather than described. Open
`mokawlon.com/complaints`, file a test complaint, and quote the case number and
registration date it returns; open `/complaints/track` and show the same case
with its dated action log and its processing duration; and point to
`/complaints/policy` for the published procedure and the clause it answers.
That covers the page, the form, the number, the date, the actions and the
duration in one pass, and the same six are demonstrable in the app.

For points 1, 7 and 8, state what has been applied for and when. Point 1 is
worth raising directly, since its normal sequencing runs against the seven-day
window.
