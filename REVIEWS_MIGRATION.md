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
| ✅ | `firestore.rules` (permissive) — emulator-tested, **deployed** |
| ✅ | `firestore.rules.next` — reviews, hires, server-owned aggregates, moderators, and every cross-user write it used to break |
| ✅ | `rules-tests/reviews.test.js` — 27 cases |
| ✅ | Client (build 20) — reviews subcollection, served aggregates, identity from the session, report affordance |
| ✅ | `functions/index.js` — `onReviewWritten`, `onApplicationApproved`, `deleteReview`, `deleteAccount` |
| ✅ | `tools/migrate_reviews.js` — phases audit / hires / reviews / aggregates / freeze |
| ✅ | `firestore.indexes.json` — `ratingScore` composite, and the two collection-group overrides `deleteAccount` needs |
| ⬜ | **Nothing deployed.** Run the ordered steps below. |

Verified green: 99 existing rules tests, 11 auth tests, 27 new rules tests, 574
Dart tests, `flutter analyze` clean, `node --check` on both new JS artifacts.

Every artifact was written, then adversarially reviewed by an independent pass,
then fixed, then re-verified. What that caught is worth recording, because none
of it would have failed in the emulator:

- **`deleteAccount` destroyed data and then reported failure.** Its two
  collection-group sweeps had no `COLLECTION_GROUP` index declared — automatic
  single-field indexes are collection-scoped only — so both threw
  `FAILED_PRECONDITION` *after* the account's whole subtree was already purged.
  Guideline 5.1.1(v), broken on the first real call. The indexes are now
  declared, and the sweeps moved into their own `try`/`catch` that returns a
  resumable partial result, so the destructive half can never be the half that
  half-fails.
- **Every review would have fired two pushes.** The client still called
  `notifyRated` alongside the trigger, and the trigger's deterministic id
  cannot collide with a client auto-id.
- **The unrated-contractor shape disagreed.** The trigger deleted `ratingScore`;
  the backfill wrote `0`. The directory query has no `isNull` filter *because*
  it relies on the field being absent — so after the backfill every one of the
  ~1,675 accounts would have appeared in the top-rated feed at 0.0 stars.
- **`--prune` deleted live entitlements.** Its orphan test read the hire's
  pre-existing dates only, ignoring the approvals the same pass was about to
  add — so a hire the client had failed to record fully was pruned along with
  the customer's right to review work that was really done.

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

## Decisions taken

Made rather than deferred, because none of them blocks correctness and all of
them block progress. Each is cheap to reverse; where it is, that is said.

1. **`ratingScore` ships as the plain average.** The Bayesian prior is present
   as `RATING_PRIOR_MEAN = 4.0` / `RATING_PRIOR_WEIGHT = 0`, written so weight 0
   reduces exactly to the mean. Turning it on is changing one number and
   re-running `--phase aggregates`. It is off for the migration because it
   visibly reorders the top-rated feed, and shipping a visible reordering inside
   a data migration means that if the feed looks wrong you cannot tell which of
   the two did it. (It *is* a real fix — today one 5-star review outranks fifty
   4.8s — so turn it on in a later release, on its own.)
2. **95% adoption before step 8**, measured as Firebase Auth users against
   active users, cross-checked against build 20's share in both consoles. If iOS
   review lags, set `minBuildAndroid` alone and let iOS follow; the design does
   not care that the two platforms move apart.
3. **The App Store review account gets a real session**, not a rules carve-out.
   A hardcoded exemption for one phone number is a permanent hole in the one
   file whose job is to have none, and it would outlive the reviewer who needed
   it. `otp_page.dart` short-circuits the *code check* for that account; it must
   still mint a token.
4. **`deleteReview` is built now** — Admin SDK, moderators only. Reviews being
   undeletable is what makes them worth reading, but "no route out of the app at
   all" is a different thing from "hard to remove", and it is a legal exposure as
   well as a Guideline 1.2 one. `ReportedContentKind.review` and the report
   control on every review tile ship in build 20 alongside it.
5. **Legacy `comments` are kept.** `each_worker_page.dart` says, in code:
   *"deleting somebody's account of a job because the schema changed under them
   is not a migration, it is data loss."* That reasoning is right, so phase 5
   freezes `assessments` only and the migration script REFUSES to touch
   `comments`.
6. **Reviews are reportable** — see 4.

## Client gaps — closed in build 20

Found by the review pass. All are now fixed; listed so the reasoning survives.

- **Criteria averages were computed over the page in hand.** Once reviews
  paginate that silently reports the newest fifteen as if they were all of them.
  `onReviewWritten` now serves `criteriaAvg`; the client prefers it and falls
  back to the page only before the backfill.
- **The heading counted the page too.** Now `UserModel.reviewCount`, which
  prefers the served count and falls back to the legacy array.
- **The "already reviewed" check scanned the page.** A customer's own earlier
  review can be off-page, so the button offered a review the database then
  refused, and the "قيّمت هذا المقاول" state never appeared. Now one document
  read by known path, alongside the hire lookup.
- **`RateModel` derived its document id.** Wrong for exactly the rows the
  migration creates — legacy rows are `{rater}|legacy-{date}`, collisions get
  `|2` — so a reply would have landed on a document that does not exist, with
  `not-found`, which is not even the error the UI watches for. The id is now
  carried from the snapshot, as `NotificationModel` already did.
- **A failed session was treated as a successful login.** `auth_cubit.dart`'s
  own comment said this had to become fatal; it now is. Being told the sign-in
  failed beats being told it worked and finding out one empty screen at a time.
- **`UsersCubit.phone` read `SharedPreferences`, not the session.** Every new
  write is checked against `request.auth.uid`; a stale session meant a silent
  `permission-denied` on the one action the feature exists for. It now reads
  `Session.phone` and falls back only for guests.
- **The hire index overwrote itself on a re-hire.** `serviceDates` accumulates,
  in the client and in the trigger, so the right to review an earlier job
  survives being hired again. This was a defect in the original design.
- **`storeUserData` was a non-merging `set`.** Reused for anything but creation
  it would erase the server-owned fields. Now merges.
- **`UserModel.toJson` sent `commulativeRating: null`.** The create rule denies
  an explicit null on a server-owned field, so signup itself would have failed.
  It no longer emits the aggregates or the frozen arrays.

## Still open

- **Account deletion** must move to the `deleteAccount` callable. Reviews refuse
  every client delete, and `_deleteCollection` would throw mid-flight —
  *after* `PushService.unbind()` has run. Firestore never cascaded
  subcollections anyway, so `hires`, `notifications` and `goods` are orphaned
  today; the callable fixes that too. The function is written; the client still
  calls the old walk.
- **Blocked users are not filtered out of the review list.** Not caused by this
  work, but reviews are the one new surface where "blocking is enforced
  everywhere" becomes visibly untrue.
- **`PushService._handleTap`** can push a real screen over `UpdateRequiredPage`.
  Neither hole lets anyone rate anything, but step 8 leans on that gate.
