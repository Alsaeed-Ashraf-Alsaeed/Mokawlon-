# Reviews migration — runbook

## Why this exists

`firestore.rules.next` says a write must come from the account it belongs to:

```
function isOwner(phone) { return signedIn() && request.auth.uid == phone; }
match /users/{phone} { allow update: if isOwner(phone) && ... }
```

Reviews and ratings do not work that way. They are elements of an `assessments`
array **on the reviewed person's own user document**, written by the *rater's*
client. So does the average, `commulativeRating`, which the client computes
itself and which the whole directory is sorted by.

Deploying `.next` against the app as it stands denies all of it. Not with an
error — with a rating button that silently does nothing, for all ~1,675 users.
Comments (`addCommentToWorker`), completed jobs (`recordCompletedJob`), offer
filing (the `applicationsCount` batch), view counters and moderator deletes go
the same way, and each one fails invisibly.

This document is the ordered way out. **Nothing in it is deployed yet except
step 1.**

---

## Status

| | |
|---|---|
| ✅ **Done** | `firestore.rules` (permissive) reviewed, emulator-tested (26 cases), **deployed** |
| ✅ **Done** | `firestore.rules.next` rewritten — reviews, hires, aggregates, and every cross-user write it used to break |
| ✅ **Done** | `rules-tests/reviews.test.js` — 27 cases, `npm --prefix rules-tests run test:reviews` |
| ✅ **Verified** | 99 existing rules tests + 11 auth tests still pass |
| ⬜ **To do** | Cloud Functions: `onReviewWritten`, `onApplicationApproved`, `deleteAccount` |
| ⬜ **To do** | `tools/migrate_reviews.js` — the backfill |
| ⬜ **To do** | Client changes (build 20) |
| ⬜ **Blocked on you** | The decisions in the last section |

---

## The data model

### Reviews become documents

```
users/{subjectPhone}/reviews/{raterPhone}|{projectDate}
```

The composite id does three jobs at once:

- **Authorship** without `split()` — the rule *builds* the id it expects from
  `request.auth.uid` and compares. (No rule in this repo uses `split()`.)
- **One review per job** — `allow create` is only evaluated when the document
  does not exist, so a second review of the same project is an *update*, which
  the update rule refuses. This is `canReviewContractor` in
  `lib/data/models/rate__model.dart`, finally enforced by the database instead
  of by a button.
- **Idempotent backfill** — re-running the migration is free.

### The aggregates are server-owned

On `users/{phone}`: `commulativeRating` (the displayed average, keeping its
existing misspelled name so no display code changes), `ratingCount`,
`criteriaAvg`, and `ratingScore` — a **new** field that becomes the directory's
sort key. New on purpose: no shipped build knows how to write it, so the
ordering is structurally immune to the compatibility window.

Written only by `onReviewWritten` through the Admin SDK, which bypasses rules.
No account can rank itself.

### The hire index carries a *list*

```
users/{customerPhone}/hires/{contractorPhone}
  serviceDates: [ ... every project they were hired for ... ]
  serviceDate:  the most recent, for display
```

**This is a correction to the original design and it matters.** The index is one
document per (customer, contractor) so the profile can answer "have I hired
them?" in a single read. But a customer who hires the same contractor twice
would overwrite the first project — and the rule matches the review's
`projectDate` against the hire — so the review for the earlier job would be
denied forever. A list keeps both the single-read lookup and one review per job.

**No client may write it** (`allow write: if false`). Under `isOwner(phone)` the
customer owns that subtree, so a client-written hire is a customer forging
unlimited entitlements to review anyone by inventing project dates. It would
defeat the entire gate while appearing to work. `onApplicationApproved` writes
it from the approval — a fact the customer cannot author.

---

## What `.next` used to break, and now doesn't

Each of these was a live feature that a naive owner-only rule denied silently.
All are covered by `rules-tests/reviews.test.js`.

| Break | Fix |
|---|---|
| **Filing an offer** — `applyToAskedService` puts the application and the `applicationsCount` increment in one atomic `WriteBatch`. Owner-only on the parent fails the *whole batch*, so no contractor can bid at all. | `askedServices` update takes a second branch: anyone signed in may move `applicationsCount`/`views` and nothing else. |
| **View counters** — same cause. | Same branch. |
| **Completed jobs** — `recordCompletedJob` writes the contractor's document from the customer's session. | A `jobsDone`-only branch: one key, a list that may only grow by one. Includes an absent-field branch, without which every contractor's *first* job is denied. |
| **Moderator deletes** — `asked_services_page.dart` and `goodes_page.dart` let the two moderators delete others' content. `.next` had no moderator concept at all, and `APP_STORE_REVIEW_NOTES.md` commits to removing reported content within 24 hours. | `isModerator()`, hardcoded to mirror `Moderators.phones` in `lib/data.dart`. **Keep the two lists in sync.** |
| **Contractor self-approval** — `.next` let either party set any status, including `approved`, which manufactures a hire and therefore a forged review. | `create` and `update` split; only the project owner may approve. |
| **Site visits / response counters / `serverConfig`** — absent from `.next` entirely. | Restored. |

---

## Deploy order

**Invariant: at no point may an installed build lose a write path it depends
on.** Old builds write cross-document until the very end, so the permissive
rules stay deployed until the version gate has retired them.

1. ~~Deploy `firestore.rules` (permissive, backward compatible).~~ **Done.**
2. **Release the app.** `Session.migrationRequired` is already `true`, so the
   re-login spreads across the rollout while rules are still permissive.
3. Deploy indexes — the renamed composite on (`wasCustomer` ASC, `ratingScore`
   DESC). Nothing reads it yet.
4. Deploy `onApplicationApproved`. It writes the hire index in parallel with the
   client's `_recordHire`; both are idempotent merges of identical data, so the
   overlap is the point — the server path is proven live before the client path
   is removed.
5. Run migration phases 0 → 1 → 2 → 3. The app is untouched throughout.
   **Hard gate: `--phase aggregates --verify` must be clean before step 7.**
6. Deploy `onReviewWritten`, re-verify.
7. **Ship build 20.** Reads reviews from the subcollection with an array
   fallback; sorts on `ratingScore`; writes nothing to `assessments`. Old builds
   keep working.
8. Set `config/appVersion` (`minBuildAndroid`, `minBuildIos`, `updateUrl`) when
   adoption is high. Wait 48–72h — the gate is checked once per cold start. Then
   re-run phases 2 and 3 to sweep the window.
9. **Deploy `firestore.rules.next`.** `cp firestore.rules firestore.rules.previous`
   first; `git mv firestore.rules.next firestore.rules` in the same commit —
   `firebase.json` names `firestore.rules`, so a file left named `.next` is never
   deployed. Rollback is one minute.
10. Verify against production from build 20 (list in the plan).
11. A week later: phase 5 freezes the legacy arrays; build 21 drops the
    fallbacks.

**Never reorder 3 → 5 → 7.** Between the index deploy and the aggregates
backfill, `ratingScore` exists on zero documents, so the new query returns an
empty feed.

---

## Decisions needed before the remaining work

1. **The ranking prior.** `ratingScore = (avg*count + 4.0*3)/(count + 3)`
   visibly reorders the top-rated feed — it corrects a live bug (today one
   5-star review outranks fifty 4.8s) but it *is* a product change. Ship
   `ratingScore = avg` first and turn the prior on later? The field, index and
   query are identical either way.
2. **Adoption threshold for step 8** — 90%? 95%? And if iOS review is slow, are
   you willing to set `minBuildAndroid` alone?
3. **The App Store review account** (`+201555767011`). `otp_page.dart:285`
   short-circuits verification for it, so it never mints a session and under
   `.next` can write nothing — and the reviewer is the one user guaranteed to
   try everything. Give it a real minted session, or a rules carve-out?
4. **Moderating a review.** `allow delete: if false` is what makes this design
   stronger than the old array guard, but a defamatory review then needs the
   console or an Admin function. Build a `deleteReview` callable now, or accept
   the console until there is a moderator UI?
5. **Legacy `comments`.** `each_worker_page.dart` says, in code: *"deleting
   somebody's account of a job because the schema changed under them is not a
   migration, it is data loss."* The plan's final phase deletes them anyway.
   I've left them alive. Confirm that's what you want.
6. **Reviews have no report affordance.** `ReportedContentKind` has no `review`
   member, and this design makes reviews permanent 400-character free text.
   Guideline 1.2 asks for a mechanism to report *every* kind of objectionable
   content. Should I add it in build 20?

---

## Known gaps still open in the client

Found by the review pass; none is fixed yet, all land in build 20.

- `ReviewCriteriaSummary` averages whatever list it is handed. Once reviews
  paginate, it silently averages page one. Needs `criteriaAvg` from the trigger.
- `'التقييمات ($total)'` counts page one plus legacy comments. Needs
  `ratingCount`.
- `canReviewContractor` is fed a paginated list, so a customer's own earlier
  review can be off-page: the button offers, the write is refused, and the
  "قيّمت هذا المقاول" state never appears. Needs a single `get` of the review id.
- `RateModel` has no document id; the derived `{rater}|{projectDate}` will not
  match migrated legacy rows, so the reply lands on nothing. `fromJson` needs to
  carry `doc.id`, as `NotificationModel` already does.
- `auth_cubit.dart:117` treats a failed session as success. Its own comment says
  this must become fatal when the rules require auth — that is step 9.
- `UsersCubit.phone` reads SharedPreferences, not `Session.phone`. Every new
  write is compared against `request.auth.uid`; a stale session means a silent
  `permission-denied` on the one action the feature exists for.
- Account deletion must move to an Admin-SDK callable — `reviews` refuses every
  client delete, and Firestore has never deleted subcollections anyway (`hires`,
  `notifications` and `goods` are already orphaned today).
- Un-approving an application does not remove the hire, so the entitlement
  outlives it. `onApplicationApproved` must handle the reverse transition.
- Blocked users are not filtered out of the review list.
