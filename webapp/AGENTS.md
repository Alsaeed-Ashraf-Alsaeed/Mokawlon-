<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working agreements for agents in this repo

**Read this file before you touch anything, and treat these three as the
constraints the feature has to fit inside — not as a review checklist to run at
the end:**

1. **Cost.** Firestore bills per document. The cheapest correct design wins, and
   you pick it before writing the query, not after.
2. **Security.** `firestore.rules` is the only thing guarding the Firestore data
   from the open internet. The Postgres backend being built beside it is guarded
   by its roles, grants and row security instead. Every collection a feature touches gets its narrow rule and a
   denial test, in the same change.
3. **Performance.** Mid-range Android phones on Saudi mobile networks. Nothing
   heavy on the critical path.

A feature that works but reads a thousand documents, or leaves a collection
world-readable, or blocks first paint, is not finished — it is a defect that
happens to render. Each of the three has its own section below; they are the
important ones.

## How to answer

Answer in points. The maintainer reads these on a phone, between other things,
and needs to know what to do — not how you got there.

1. **Lead with the answer.** First line says what happened, or what to do next.
   Never open with what you searched or what you are about to try.
2. **Numbered points for anything actionable.** One action per point, with the
   exact command to paste. If there are three things to do, say 1, 2, 3.
3. **Verify before you claim.** "Done", "working" and "all good" are claims.
   Run the test, curl the URL, check the deployment — then say it. If you did
   not check, say you did not check.
4. **Separate written from shipped.** Code committed is not code deployed, and
   a Flutter fix is not live until a build ships. Say which state a thing is in.
5. **Put caveats at the end, in their own point.** What is still broken, still
   outstanding, or still someone's decision goes last — never buried mid-
   paragraph where it reads as done.
6. **Prose only for the why,** and only when the why changes what the
   maintainer would do. Two sentences, not two screens.
7. **No narration.** Do not restate the request, do not list what you
   considered and rejected, do not describe the tools you used.
8. **End every reply with three short parts, in plain words:**
   1. **What I did.**
   2. **What you should decide.** Each decision is one line, with its options.
      If there is nothing to decide, write "Nothing."
   3. **What is next.**

   Every reply, every time, kept simple. This is the maintainer's rule: "what
   I did" and "what is next" since 30 October 2026, and "what you should
   decide" since 6 November 2026.

Long-form is for one case only: a review or audit that was *asked* for, where
the finding list is the deliverable. Even then, the points come first and the
reasoning after.

## Where things live

The repo holds two front ends over one backend:

* `mobile-app/` — the Flutter project. Every `flutter` command in this file is
  run from inside it, and every `lib/...` path in this file is relative to it.
* `webapp/` — the site: a Next.js App Router project in TypeScript, deployed on
  Vercel today, and built as a container from the repository root
  (`webapp/Dockerfile`) for the server in the Kingdom. It is a separate implementation of the same product, not a build
  output of `mobile-app` (its README still says otherwise and is wrong).
* the root — the shared Firebase backend (`backend/functions/`, `firestore.rules`,
  `storage.rules`, `firestore.indexes.json`, `backend/rules-tests/`) plus `site/` and
  `backend/tools/`. Both front ends talk to it, so it belongs to neither.

## A feature is not done until it is in both

Whatever ships in the app ships on the site. The two are one product to the
people using them, and they should be identical: same screens, same fields, same
validation, same Arabic copy, same permissions. A contractor who signs up on the
phone and then opens the browser must find the same Mokawlon, not an older one.

This is hand work in two stacks, not a build step. `webapp/README.md` still
describes the browser build as a second output of `mobile-app`'s Dart; it is
not. `webapp/src/app` is a hand-written Next.js App Router project in
TypeScript, and `mobile-app/lib` is Flutter in Dart. Nothing propagates on its
own, so a change to one is only half the change.

So when you add or alter a feature:

* land it in `mobile-app/lib` **and** `webapp/src` in the same session, and say
  in the commit message that both were done;
* if the backend moved with it — `firestore.rules`, `backend/functions/`,
  `firestore.indexes.json` — remember both front ends read those, and check the
  other one still works against the new rules rather than assuming it does;
* if the two genuinely cannot match yet (a platform can't do it, or the port is
  a large job of its own), do not leave that silent. Ship the half you can,
  write down in the commit message what the other side is still missing, and
  treat it as outstanding work rather than a finished feature.

## Every read is money: design the feature around that first

Firestore bills per document read, write and delete. A feature that fetches a
collection to count it, or listens to a query to keep a badge current, is not
merely slow — it charges the maintainer on every app open, forever, for a number
that could have been one field. Reading a lot of documents is not thoroughness;
it is a bill for work nobody asked for. Treat the read count as part of the
design, decided before you write the query, not as something to tune later.

The cheap shape is almost always the same one, and this repo already uses it:

* **Store the answer, don't compute it.** `applicationsCount` and `ratingCount`
  are fields on the parent document, maintained by `FieldValue.increment` in a
  `backend/functions/index.js` trigger. One read gets you the number. Never
  `getDocs()`/`.get()` a collection so you can take its `.length`, and reach for
  `count()`/`getCountFromServer()` only when a stored counter genuinely cannot
  work — it is cheaper than reading the docs, but a stored field is cheaper
  still.
* **Bound every query.** All 17 `.limit(` calls in `mobile-app/lib` and 25 in
  `webapp/src` are there on purpose. An unbounded query is a cost bug even when
  the collection is small today, because collections grow and the query does not
  get re-reviewed.
* **Fetch once, not continuously.** There are two `.snapshots()` listeners in
  the whole Flutter app and one `onSnapshot` in the site. A live listener
  re-reads on every change and bills for it; use a one-shot read unless the
  screen genuinely has to update while the user watches it.
* **Don't fan a list out into per-item reads.** Denormalise the two or three
  fields a card needs onto the list document instead of reading the referenced
  document per row. N+1 in Firestore is N+1 invoices.
* **Ask for the narrow thing.** Prefer a `where` the index can serve over
  reading a wider set and filtering in Dart or TypeScript, and add the composite
  index (`firestore.indexes.json`, 17 of them so far) rather than working around
  its absence client-side.

When there is more than one way to build the feature, the one that costs fewer
documents wins, and it is worth saying in the commit message what the read cost
of a new screen is. If the cheap shape needs a schema change or a new trigger,
that is the right amount of work — do it, rather than shipping the expensive
query and leaving the bill running.

Cloud Functions are billed too, and `backend/functions/index.js` already carries 6
`onDocumentWritten` and 5 `onDocumentCreated` triggers. A trigger that writes a
document which fires another trigger is how a small feature turns into a runaway
loop, so check what your write wakes up before you add one.

## Security rules are part of the feature, not paperwork

**This section describes the Firebase backend, which is still live and still
the write master — it is not the security model of the Postgres backend being
built beside it.** There, the layers are RLS policies, roles and grants, and
`security_invoker` views, and a fresh agent that reads the next sentence as *the*
security model will reason about the wrong system. Say which backend you mean.

`firestore.rules` is the only thing standing between the Firestore data and the open
internet: both front ends ship to untrusted clients, so a rule gap is a real
breach, not a lint warning. Every collection a feature touches needs its rule
written in the same change, and it must be the narrow rule — the specific
fields, for the specific owner, in the specific state — never a broad `allow`
that happens to make the screen work.

`backend/rules-tests/` exists for exactly this, and has 25 suites in it. Add cases for
what your feature allows *and* for what it must refuse, then run them. A rule
change nobody wrote a denial test for is an untested rule.

Rules cost money as well as safety: each `get()` or `exists()` inside a rule is
a billed document read on every request it guards. There are 9 in
`firestore.rules` today, which is a deliberate number — prefer a field on the
document being written, or a custom auth claim, over a lookup on the hot path.

## The privacy policy's deletion wording stays as it is. Do not raise it

The privacy policy's section «خامسًا: حذف بياناتك» says deleting an account
removes the profile, goods, requests, notifications, notification tokens and
block list. The Postgres backend's deletion is a SOFT delete: the account is
marked deleted and every record is kept (owner, 17 September 2026). The two
disagree, and the owner knows it.

The policy text is the owner's, and the owner handles it manually. So:

* **do not** edit the policy text in `mobile-app/lib/data/privacy_policy.dart`,
  `webapp/src/lib/generated/legal.ts` or anywhere else to match the soft delete;
* **do not** file the mismatch as a finding, list it as an open question, or
  bring it up in a report or a question to the owner;
* **do not** change deletion to erase data to match the policy.

If a review or a checklist flags it, say it is a known and accepted decision
and move on.

## Performance is the user's phone, not your laptop

The people using this are on Saudi mobile networks and mid-range Android
hardware. Keep the work off the critical path: page long lists rather than
loading them whole, size images through
`mobile-app/lib/data/images/image_variants.dart` instead of downloading
full-resolution originals, and do not block first paint on data the first screen
does not show. The cheap-read rules above are most of the performance story too
— the fastest screen and the cheapest screen are usually the same screen.

## Work on `main`, and only on `main`

Commit and push straight to `main`. Do not create feature branches, do not open
pull requests, and do not leave work parked on a branch for somebody to merge
later.

This is a single-maintainer repository with more than one agent working in it at
once, and branches are what turn that from busy into broken. Two agents on two
branches touching `notification_tile.dart` or `home_page.dart` — both of which
have already been edited concurrently during a single session — produce a merge
neither of them can resolve, because neither was present for the other's
reasoning. On `main` the collision surfaces immediately, in the working tree,
while the context to fix it is still in the room.

Practical consequences, all of which follow from that:

* pull before you start and before you push, so you are not committing on top of
  a tree that has moved under you;
* keep the tree green. `flutter analyze lib test`, `flutter test`, and the API
  build's own run — `flutter test --dart-define=API_URL=http://api.invalid
  test/api_build/store_choices.dart`, which the plain run does not load because
  it is only true of that build — must pass before you push, all three from
  `mobile-app/`, not the repo root, because there is no branch and no review
  standing between your commit and everybody else's next `git pull`;
* if you find changes in the working tree that are not yours, they belong to
  another agent working right now. Do not revert them, do not "clean up" the
  tree, and do not stash them. Commit alongside them and say so in the message.

## Never launch the app on an arbitrary emulator

Run it **only** on the AVD named `Small_Phone`. Despite the name it is a
Pixel 6 profile — 1080x2400 at density 420 — verified against
`~/.android/avd/Small_Phone.avd/config.ini`. Do not hard-code a serial: it was
`emulator-5554` on the last boot and it shifts.

Other emulators on this machine belong to other projects and are in use.
`Customer_Phone` and `Merchant_Phone` are the Grably food-ordering app's, so
installing to them interrupts unrelated work.

Pick the device explicitly, every time — never let a tool choose for you:

```bash
# resolve by AVD name rather than hard-coding a serial, which shifts per boot
dev=$(for e in $(adb devices | awk '/emulator/{print $1}'); do
        [ "$(adb -s "$e" emu avd name | head -1 | tr -d '\r')" = Small_Phone ] && echo "$e"
      done)

flutter run -d "$dev"
adb -s "$dev" install -r mobile-app/build/app/outputs/flutter-apk/app-debug.apk
adb -s "$dev" exec-out screencap -p > shot.png
```

`flutter run` with no `-d`, and any bare `adb` command, will pick the first
attached device — which is not this one.

## Screen size is load-bearing here

The UI is built with `flutter_screenutil` against a 400x800 design, and the image
system sizes its downloads from the device pixel ratio (see
`mobile-app/lib/data/images/image_variants.dart`). `Small_Phone` at density 420
is a 2.625x device, so it lands on the ladder's top rung and never exercises the
1x/2x variants at all. Check a 2x device too before claiming an image change
works everywhere — and note that the more pixels you ask for, the more bandwidth
every user pays for, so this is a cost question as much as a layout one.

## `flutter run` does not survive a backgrounded tool call

Launching with `flutter run` from an agent shell — backgrounded, `nohup`ed, or
with `--pid-file` — dies as soon as the tool call that started it returns, and
it takes the pid file with it. There is then no process left to send `r`/`R` or
`SIGUSR1`/`SIGUSR2` to, so **do not plan on hot reload**.

Build and install instead, and drive the app with `adb`. The APK is a normal
debug build and runs standalone. It needs the API's address: a build given no
`API_URL` opens on «هذه النسخة غير مهيأة للاتصال بالخادم» and goes no further.
`MOKAWLON_API_URL` is the address of an API you run yourself — never a guessed
one, and never production's:

```bash
flutter build apk --debug --target-platform=android-arm64 \
    --dart-define=API_URL="$MOKAWLON_API_URL"
adb -s "$dev" install -r mobile-app/build/app/outputs/flutter-apk/app-debug.apk
adb -s "$dev" shell monkey -p com.mokawlon78.real_state \
    -c android.intent.category.LAUNCHER 1
```

Roughly 15s incremental, so batch several screens of edits per cycle rather
than rebuilding after every widget. Navigate with `adb shell input tap X Y`
against the previous screenshot's coordinates — the screenshot is 1080x2400 and
so is the tap space, one to one, no scaling. If you are reading the screenshot
through a tool that downscales it, scale the coordinates back up before tapping.
