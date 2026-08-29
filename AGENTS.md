# Working agreements for agents in this repo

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
adb -s "$dev" install -r build/app/outputs/flutter-apk/app-debug.apk
adb -s "$dev" exec-out screencap -p > shot.png
```

`flutter run` with no `-d`, and any bare `adb` command, will pick the first
attached device — which is not this one.

## Screen size is load-bearing here

The UI is built with `flutter_screenutil` against a 400x800 design, and the image
system sizes its downloads from the device pixel ratio (see
`lib/data/images/image_variants.dart`). A 720x1280 @ density 320 phone is 2x,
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
adb -s "$dev" install -r build/app/outputs/flutter-apk/app-debug.apk
adb -s "$dev" shell monkey -p com.mokawlon78.real_state \
    -c android.intent.category.LAUNCHER 1
```

Roughly 15s incremental, so batch several screens of edits per cycle rather
than rebuilding after every widget. Navigate with `adb shell input tap X Y`
against the previous screenshot's coordinates — the screenshot is 720x1280 and
so is the tap space, one to one, no scaling.
