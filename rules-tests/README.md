# Security-rules tests

Runs `firestore.rules` against the Firestore emulator. No network, no project
credentials, no deploy.

```sh
npm --prefix rules-tests install     # once
npm --prefix rules-tests run test:emulator
```

## Why these exist

Firestore rules fail in the worst possible way. A wrong rule does not throw at
deploy time — it silently returns `permission-denied` at runtime and a whole
screen renders empty for every user. `firestore.rules` records that a missing
collection-group rule has already done exactly that to this app's chat tab once.

No Dart test can catch it: the app's own test suite never talks to Firestore.
These do, and they run offline in about a second.

The suite deliberately uses `unauthenticatedContext()` everywhere. This app has
no Firebase Auth, so every request really is unauthenticated — that is
production, not a simplification.

## Suites

`fanout.test.js` is different from the other two: it runs the **Functions**
emulator as well and exercises `onAskedServiceCreated` end to end — publish a
project, assert the right contractors get an inbox row and the wrong ones do
not.

```sh
npm --prefix rules-tests run test:fanout
```

It exists because the only other way to try that function is to publish a real
project, which notifies up to 25 real contractors. It uses the Admin SDK
(rules bypassed) because the function itself runs as admin: this tests the
trigger's logic, not the rules, which have their own suites.


`npm test` (what `test:emulator` wraps) runs every suite that loads the
deployed `firestore.rules`: `auth-rules`, `chat-privacy`, `reviews`,
`properties`, `sponsored-ads`, `sponsored-ads-live` and `city-vocabulary`.
`npm run test:all` chains that with the storage, admin-triage, functions and
pure-logic scripts — one command for the whole set.

They run **serially** (`--test-concurrency=1`). They talk to one emulator
project and each clears it between tests, so running them in parallel lets one
wipe the other's fixtures mid-assertion — which showed up as a different test
"failing" on every run.

The three suites that tested the retired permissive ruleset
(`firestore.rules.previous`) were deleted with it: a tracked copy of a ruleset
with no session checks was one deploy typo from being live, and nothing that
could run under it is still installed.

## What is covered

- `users` — shape checks, the phone-immutability rule, and `isAvailable` typing
  on **both** create and update.
- `saved` / `savedGoods` — the two shortlists, including the composite
  `ownerPhone|date` id that deliberately cannot use `looksLikePhone`.
- `askedServices` — trade-list cap, budget bounds, and the collection-group read
  the home feed depends on.
- `applications` — quote bounds (price, duration, validity), the materials and
  status enums, and **the collection-group read `عروضي` depends on**, which is
  the single rule most likely to empty a screen if it is ever dropped.
- `goods` — `isAvailable` typing and the seller's own-listings read.
- `plan` — the rating/completion flags and the 30-stage cap.
- `chats` — the project label bound and the two-participant invariant.
- `reports` — that they can be written and can **never** be read back.
- `notifications` — inbox writes, mark-as-read, and the title/body bounds.
- `fcmTokens` — that device tokens can be registered and retired but **never
  read back** by any client.
- `blocked` — the Guideline 1.2 list.
- `chats/messages` — that a sent message is immutable.
- The catch-all — that an undeclared collection fails closed.
- **`counterMovesForward` against a real `FieldValue.increment(1)`** — see
  below.

## The counter rule

`views` and `applicationsCount` are bumped with `FieldValue.increment(1)`, a
server-side transform, while the rule compares `request.resource.data[field]`
to `resource.data[field]`. Whether rules see the *computed* result of a
transform is not obvious from reading either side, and if they did not, both
counters would have been silently denied for every user in production while the
app reported nothing.

They do. The suite asserts the increment is allowed **and** that the stored
value actually moved 3 → 4 — a rule that passed but wrote nothing would look
identical from the client. It also pins that a jump of 50, a rewind, a huge
literal and a non-integer are all refused.

## What it caught

**`isAvailable` was validated on neither create nor update.** A patch that added
it aborted before writing the file, and nothing surfaced that. Anyone could have
stored `isAvailable: "sold"` on any account. The client's tolerant parsing hid
it, so it would never have shown up in testing — only as a field that quietly
did not mean what the rules claimed. Fixed on both paths and pinned by a test.
