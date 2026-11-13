# Native launch screen

What the phone shows between the tap and the first Flutter frame.

| Platform | What it shows | Where it comes from |
|---|---|---|
| Android 12+ | **Animated**: the mark assembles, the wordmark is written in from the right, the lockup eases down to its resting size (1000 ms) | `android/app/src/main/res/drawable/splash_animated.xml`, named in `values-v31/styles.xml` and `values-night-v31/styles.xml` |
| Android 8–11 | The still | `drawable-*/splash.png` (`flutter_native_splash`) |
| iOS | The still. **iOS cannot animate its launch screen** — it is a storyboard, drawn before any code runs — so the animation continues in `SplashPage` | `Assets.xcassets/LaunchImage.imageset` (`flutter_native_splash`) |

Everything is drawn from one set of vectors, `lockup.json`, so the still and the animation cannot drift apart.

## Change the artwork or the timing

```bash
# from mobile-app/ — needs Pillow only
python3 tool/native_splash/build.py            # writes splash.png, splash_wordmark.png, splash_animated.xml
python3 tool/native_splash/build.py --check    # writes nothing; exit 1 if a file differs from what it would write
dart run flutter_native_splash:create          # cuts the still launch images from splash.png — then do the next section
flutter test test/native_splash_test.dart
```

`splash_animated.xml` is generated. Edit `build.py` (the timeline `T`, the choreography) or `lockup.json`
(the vectors), never the XML.

## After `dart run flutter_native_splash:create` — always

It does three things you do not want:

1. **It writes `@drawable/android12splash` back into both `values*-v31/styles.xml`**, so Android 12+ silently goes
   back to a still. `test/native_splash_test.dart` fails when it happens. Fix:
   ```bash
   sed -i '' 's#@drawable/android12splash</item>#@drawable/splash_animated</item>#' \
       android/app/src/main/res/values-v31/styles.xml android/app/src/main/res/values-night-v31/styles.xml
   ```
   and check `windowSplashScreenAnimationDuration` is still `1000`.
2. It re-encodes three 1×1 ground images and re-indents one line of `ios/Runner/Info.plist`, with no change in
   what they show: `git checkout -- ios/Runner/Info.plist android/app/src/main/res/drawable/background.png android/app/src/main/res/drawable-v21/background.png ios/Runner/Assets.xcassets/LaunchBackground.imageset/background.png`.
3. It rewrites `android12splash.png` (now only a fallback nothing references).

## Why it is built the way it is

* **The animation ends at the size `SplashPage` starts at.** The system draws the icon at 288 dp;
  `SplashPage._lockupBox` is 160 dp. So the last 650 ms of the animation eases the whole lockup down by 160/288, and
  its final frame is the splash route's first frame — measured on a 1080×2400 device, 197×192 px against 196.9×191.6
  expected, in the same place to 0.3 px. If Flutter is ready before the animation ends the OS cuts it where it stands
  (as it always cut the old still).
* **The exit listener removes, it does not animate.** On 7 Nov a `setOnExitAnimationListener` that faded the lockup
  into `SplashPage` was measured and left out: the callback runs on the Android main thread, and on a busy debug build
  it arrived 1.6 s after `SplashPage` first built, under most of the Dart animation of that time. On 12 Nov the owner
  saw the system's DEFAULT exit as a second splash («there are two splash screens one after the other»). That exit
  fades the icon out first and reveals the app after it, so the lockup dipped to ~30% for about 300 ms and to nothing
  for one frame (Small_Phone, 30 fps). `MainActivity.removeLaunchScreenWithoutItsFade` now removes the launch screen
  in one frame, once the icon animation has landed (the wait is clamped to the animation's length). It then re-applies
  Flutter's system bars. Underneath has to be `SplashPage`'s first frame, the same lockup to the pixel: since 12 Nov
  its two images are decoded before `runApp` (`SplashPage.precacheLockup`). Measured: no frame under 80% of the
  lockup.
* **`SplashPage` leaves only once the launch screen is gone, and the launch screen's green is cleared before it is
  drawn over it.** One blink was left after that: a frame or two of bare green before the first page. Logged on one
  clock (12 Nov, Small_Phone, three cold starts, the recorder's clock on every frame, `taker/splash3`), it had three
  causes. `SplashPage` had gone on to the first page 1.2–1.9 s before the system handed the launch screen over, so it
  was NOT underneath. The icon wait read a wall-clock start against uptime, so it always waited its whole second. And
  the removal showed 38–88 ms of green, because the icon is on a surface of its own and went before the green. Now
  `SplashPage` (Android) waits on its lockup for `MainActivity`'s «gone» (channel `mokawlon/launch`, at most 4 s), the
  launch screen's green is cleared as it is added to the window, and the icon wait reads the start on its own clock.
  Measured after on Small_Phone, signed out (five cold starts, debug build): no green frame, the launch screen removed
  before the route moves, and the first page about 2 s sooner. On a second emulator of the same profile and system
  image, signed in (the phone lane's, six cold starts, 12 Nov), the blink before the first page is gone too, and the
  launch screen goes before the route moves, but the other two did not hold:
  * **The first page came no sooner** (held 9.3–9.4 s against 9.1 s). The second the icon wait no longer costs goes to
    the first page's own first frame instead, which is now drawn after the launch screen goes rather than under it.
    There the first page is the home page, 1.2 s to its first frame on that debug build; Small_Phone's signed-out
    welcome page takes about 0.6 s. Not measured on a release build.
  * **One frame of plain green, 18 ms, still showed in 2 of the 6 runs**, mid-hold, about 0.1 s after Android logged
    the app as displayed: at the system's hand-over of the launch screen, not at its removal. None in 5 on
    Small_Phone, and none in the 3 of the 6 that carried the log marks, so the marks may move it. Its cause is not
    established. If it is the system's own launch window drawn once without its icon while the icon's surface moves
    over to the app, a still launch icon (no surface to move) would remove it, and the animation with it.
* **Every element starts hidden, through its animator's own start value.** An `<objectAnimator>`'s `valueFrom` is on
  screen from the first frame whatever its `startOffset` — the ring was a visible faint circle for as long as the
  process took to start, because its alpha began at 0.45 and only animated after 380 ms. The ring now uses a keyframe
  that starts at 0. If animations are switched off in the phone's settings the drawable jumps to its end state
  (checked: the finished lockup, not a blank screen).
* **Nothing may leave the 192 dp circle.** Android 12 masks the icon to a circle two-thirds of its 288 dp box. The
  lockup, and the ring at its largest, are inside it.
* **The wordmark is the letters alone.** The first artwork had a grey, blurred drop shadow offset to the left that
  read as a smudge on a flat green ground; it is not in `lockup.json`.

## Where `lockup.json` came from

Traced once with potrace (`pip install potracer`): the six pieces of the mark from `assets/images/icon_logo.png`
(it is crisp; the mark in the old `splash.png` is 194 px wide), the wordmark from the old `splash.png` thresholded
to its white letters at 4× — both placed into the 640×640 space of the old `splash.png`, measured against it
(IoU 0.93–0.94 on the mark and the letters; the difference is the old artwork's soft edges). The old image is in git
history at the commit before this folder appeared.

## Looking at it on a device

Record a cold start on an Android 12+ emulator — `adb shell screenrecord`, `am force-stop`, then `am start` — and read
the frames back with ffmpeg. A **debug** build is slow to its first frame (seconds), so the animation completes and the
last frame holds; a release build may cut it. Never point a build at a real API to do this.
