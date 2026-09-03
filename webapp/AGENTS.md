<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working agreements for agents in this repo

## Where things live

The repo holds two front ends over one backend:

* `mobile-app/` — the Flutter project. Every `flutter` command in this file is
  run from inside it, and every `lib/...` path in this file is relative to it.
* `webapp/` — the site: a Next.js App Router project in TypeScript, deployed on
  Vercel. It is a separate implementation of the same product, not a build
  output of `mobile-app` (its README still says otherwise and is wrong).
* the root — the shared Firebase backend (`functions/`, `firestore.rules`,
  `storage.rules`, `firestore.indexes.json`, `rules-tests/`) plus `site/` and
  `tools/`. Both front ends talk to it, so it belongs to neither.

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
* if the backend moved with it — `firestore.rules`, `functions/`,
  `firestore.indexes.json` — remember both front ends read those, and check the
  other one still works against the new rules rather than assuming it does;
* if the two genuinely cannot match yet (a platform can't do it, or the port is
  a large job of its own), do not leave that silent. Ship the half you can,
  write down in the commit message what the other side is still missing, and
  treat it as outstanding work rather than a finished feature.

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
* keep the tree green. `flutter analyze lib test` and `flutter test` must pass
  before you push — both run from `mobile-app/`, not the repo root — because
  there is no branch and no review standing between your commit and everybody
  else's next `git pull`;
* if you find changes in the working tree that are not yours, they belong to
  another agent working right now. Do not revert them, do not "clean up" the
  tree, and do not stash them. Commit alongside them and say so in the message.

## Never launch the app on an arbitrary emulator

Run it **only** on the AVD named `Small_Phone` (720x1280, density 320 —
`emulator-5558` when it is the only one of its kind attached).

Other emulators on this machine belong to other projects and are in use.
`Pixel_9_Pro_XL` and `Grably_Merchant` were both running the Grably food-ordering
app when this rule was written, so installing to them interrupts unrelated work.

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
`mobile-app/lib/data/images/image_variants.dart`). A 720x1280 @ density 320 phone is 2x,
so it exercises a different rung of the resolution ladder than a 3x device.
Check both before claiming an image change works everywhere.

## `flutter run` does not survive a backgrounded tool call

Launching with `flutter run` from an agent shell — backgrounded, `nohup`ed, or
with `--pid-file` — dies as soon as the tool call that started it returns, and
it takes the pid file with it. There is then no process left to send `r`/`R` or
`SIGUSR1`/`SIGUSR2` to, so **do not plan on hot reload**.

Build and install instead, and drive the app with `adb`. The APK is a normal
debug build and runs standalone:

```bash
flutter build apk --debug --target-platform=android-arm64
adb -s "$dev" install -r mobile-app/build/app/outputs/flutter-apk/app-debug.apk
adb -s "$dev" shell monkey -p com.mokawlon78.real_state \
    -c android.intent.category.LAUNCHER 1
```

Roughly 15s incremental, so batch several screens of edits per cycle rather
than rebuilding after every widget. Navigate with `adb shell input tap X Y`
against the previous screenshot's coordinates — the screenshot is 720x1280 and
so is the tap space, one to one, no scaling.
