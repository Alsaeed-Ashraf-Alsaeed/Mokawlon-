# The splash

What the phone shows between the tap and the first page.

| When | What it shows | Where it comes from |
|---|---|---|
| While the app starts | The ground colour alone, `#0D854D`, on every platform | Android 12+: `res/drawable/splash_blank.xml` (draws nothing) named in `values-v31/styles.xml` and `values-night-v31/styles.xml`. Android 11 and older: `res/drawable*/launch_background.xml`. iOS: `ios/Runner/Base.lproj/LaunchScreen.storyboard`. All hand-written |
| Then | The motion, then the first page | `lib/ui/pages/splash_page.dart`, drawn from `lib/ui/pages/splash_art.dart` |

The motion (owner, 13 Nov 2026, picked from twelve examples: «5 Jump — They jump towards each other in an arc and
land holding hands», the logo compact): two identical people, each with its gold hand, appear near the two edges of
the screen and at once jump towards each other, up and over in an arc, and land in their places; the name «مقاولون»
is written below them right to left while they jump (each letter group rises into place, then its dots drop in). As
they land, the left arm reaches over to the right hand, the gold V closes, the hands shake twice while the gold
shines: the app icon's mark, which is a handshake. The finished logo rests a moment, and the app opens at once, with no
fade (owner, of that build: «the bg keeps changing colors fix it», «remove also the circles no need for them»). The
logo is 40% bigger than the old splash rested at and compact (the name a little smaller, just under the mark), and
once it is whole it never grows, shrinks or moves.

The examples page the owner picked from: `phone/shared/splash-redesign/template.html` in the lanes' shared folder
(`.git/mokawlon-2a`), not in the repository.

## Change the artwork

```bash
# from mobile-app/ — needs Pillow only
python3 tool/native_splash/build.py            # writes lib/ui/pages/splash_art.dart and assets/images/splash_mark.png
python3 tool/native_splash/build.py --check    # writes nothing; exit 1 if a file differs from what it would write
flutter test test/native_splash_test.dart test/splash_android_test.dart test/splash_launch_screen_test.dart
```

`splash_art.dart` is generated: the mark's geometry and colours come from `tool/app_icon/build.py` (the app icon),
the name from `lockup.json`. The timing is `SplashTimeline` in `splash_page.dart`.

**Do not run `dart run flutter_native_splash:create`.** The launch screens are hand-written now; that command would
draw an image on them again, and write `@drawable/android12splash` over the Android 12+ icon line.
`test/native_splash_test.dart` fails when that line or the launch backgrounds change.

## Why it is built the way it is

* **Nothing on the launch screen.** It is shown while the app process starts — seconds on a debug build — and
  whatever is drawn on it stands still for that long. The owner did not want the people standing still («they should
  appear and at once animate to each other»), so the launch screen is the bare ground, `SplashPage`'s first frame is
  the same bare ground, and the people appear only when the motion starts.
* **No animated launch icon.** An Android 12+ animated icon is drawn on a surface of its own, which the system moves
  into the app when it hands the launch screen over, and one 18 ms frame of bare green showed while it moved: 2 of 6
  cold starts on the phone lane's emulator (5556, API 36, signed in, debug build, 13 Nov), seen by the owner as
  «splash bg is flickering». A still icon showed none in 6. A blank one has nothing to move.
* **The exit listener removes, it does not animate.** The system's default exit fades the icon out first and reveals
  the app after it; the owner saw that as a second splash (12 Nov: «there are two splash screens one after the
  other»). `MainActivity.removeLaunchScreenWithoutItsFade` removes the launch screen in one frame as soon as it is
  handed over, its green cleared before it is first drawn, over `SplashPage`'s identical bare ground.
* **`SplashPage` starts only once the launch screen is gone.** Measured on Small_Phone (debug build, 12 Nov), the
  system handed the launch screen over 1.2 to 1.9 s after the route's first frame; a motion started at that frame
  played unseen under it. On Android the route asks `MainActivity` (channel `mokawlon/launch`, `awaitGone`, at most
  4 s) and says when it starts (`leaving`). iOS draws its launch screen away itself.
* **Vectors, not images.** The mark and the name are drawn from `splash_art.dart` on a canvas, so the logo is sharp
  at any size and nothing has to be decoded before the first frame. (An earlier splash drew two PNGs and its first
  frame had the ground without the artwork, which the owner saw as a dip.)
* **The halves are one drawing, mirrored.** The icon's two halves mirror exactly except for the weave: its left arm
  reaches over to the right hand, its right arm stops short. So each half is drawn with the short arm, and the left
  one runs on along its own line to `SplashArt.reach` as the hands meet.
* **Nothing on the ground but the logo, and no fade out.** The ground must never change colour. A filled translucent
  circle lightened the green under it («bg shows two colors»). Two rings sweeping across it, and a cross-fade that
  washed the green through mint and pale to the page's white with the logo showing through, were seen as «the bg
  keeps changing colors» (both read frame by frame from recordings on the phone lane's emulator, 13 Nov). So only the
  people and the name are drawn, and the app opens in one frame. `test/native_splash_test.dart` fails if anything else
  is drawn on the ground at any moment, `test/splash_android_test.dart` if the page fades in.

## Where `lockup.json` came from

Traced once with potrace (`pip install potracer`): the wordmark from the original `splash.png` thresholded to its
white letters at 4×, placed into its 640×640 space (IoU 0.93–0.94; the difference is the old artwork's soft edges).
The old images are in git history.

## Looking at it on a device

Record a cold start on an Android 12+ emulator — `adb shell screenrecord`, `am force-stop`, then `am start` — and read
the frames back with ffmpeg. Never point a build at a real API to do this.
