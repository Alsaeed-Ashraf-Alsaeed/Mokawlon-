# Working agreements for agents in this repo

## Where things live

The repo holds two front ends over one backend:

* `mobile-app/` — the Flutter project. Every `flutter` command in this file is
  run from inside it, and every `lib/...` path in this file is relative to it.
* `webapp/` — the browser build and its Vercel deployment. See its README; it
  is a second output of `mobile-app`'s Dart, not a rewrite.
* the root — the shared Firebase backend (`functions/`, `firestore.rules`,
  `storage.rules`, `firestore.indexes.json`, `rules-tests/`) plus `site/` and
  `tools/`. Both front ends talk to it, so it belongs to neither.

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
