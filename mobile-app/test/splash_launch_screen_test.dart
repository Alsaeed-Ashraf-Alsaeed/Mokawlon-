// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// MainActivity's side of the hand-over from the Android 12+ launch screen to SplashPage. The owner saw the system's
// own exit as a second splash (12 Nov 2026: «there are two splash screens one after the other»), and a frame of bare
// green at the hand-over as a flicker (13 Nov: «splash bg is flickering this is bad»). The launch icon is now the
// splash's opening frame, still, and SplashPage's first frame is the same picture (test/native_splash_test.dart);
// this holds the Kotlin that takes the one away over the other.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_page.dart';

void main() {
  test('ANDROID 12+: the launch screen is removed in one frame over the route\'s identical first frame as soon as it is '
      'handed over (its icon is still: nothing to wait for), never by the system fade, its green cleared before it is '
      'drawn, and the route told', () {
    // Kotlin is not run by this suite; the measured proof is in the commits (Small_Phone, before and after: the
    // removal in one frame on 12 Nov 17:34, the order and the green on 12 Nov 23:00; 5556, the still icon and the
    // hand-over, 13 Nov). This holds the shape that proof was taken on.
    final String kt = File('android/app/src/main/kotlin/com/example/real_state/MainActivity.kt').readAsStringSync();
    String body(String signature) {
      final int at = kt.indexOf(signature);
      expect(at, greaterThan(-1), reason: signature);
      return kt.substring(at, kt.indexOf('\n    }\n', at));
    }

    final int create = kt.indexOf('super.onCreate(savedInstanceState)');
    expect(create, greaterThan(-1));
    // onCreate's own body, up to its closing brace: the call has to be a statement there, not merely a name further down
    final String onCreate = kt.substring(create, kt.indexOf('\n    }\n', create));
    expect(onCreate, contains('\n        removeLaunchScreenWithoutItsFade()\n'), reason: 'registered in onCreate');
    // Below 12 the launch screen goes with Flutter's first frame, and a re-created activity is handed none: nothing
    // would answer, so the route is not kept waiting for its bound. Set before Dart can ask.
    expect(kt, contains('launchScreenGone = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || savedInstanceState != null\n'
        '        super.onCreate(savedInstanceState)'));

    final String fn = body('private fun removeLaunchScreenWithoutItsFade()');
    expect(fn, contains('Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return'));
    expect(fn, contains('splashScreen.setOnExitAnimationListener'));
    expect(
        RegExp(r'if \(child !is SplashScreenView\) return\s*\(parent as\? ViewGroup\)\?\.setOnHierarchyChangeListener\(null\)\s*'
                r'clearsTheGround\(child\)')
            .hasMatch(fn),
        isTrue,
        reason: 'the green is cleared as the launch screen is added to the window, before its first frame');
    expect(
        RegExp(r'setOnExitAnimationListener \{ view ->\s*launchScreen = view\s*(//[^\n]*\s*)*removeLaunchScreen\(\)\s*\}')
            .hasMatch(fn),
        isTrue,
        reason: 'the icon is still (values-v31/styles.xml), so nothing is waited for: it goes as soon as it is handed over');
    expect(fn, isNot(contains('animate(')), reason: 'no exit animation of our own either');

    expect(body('private fun clearsTheGround(view: View)'), contains('if (flutterOnItsLockup) view.background = null'),
        reason: 'over a moving splash, the green is what hides it until the launch screen goes');

    final String remove = body('private fun removeLaunchScreen()');
    expect(
        RegExp(r'if \(flutterOnItsLockup && view\.background != null\) \{\s*clearsTheGround\(view\)\s*'
                r'view\.postDelayed\(\{ removeLaunchScreen\(\) \}, SETTLE_MS\)\s*return\s*\}')
            .hasMatch(remove),
        isTrue,
        reason: 'a launch screen still green over the first frame loses its green first, its icon later');
    expect(
        RegExp(r'view\.remove\(\)\s*updateSystemUiOverlays\(\)\s*launchScreenGone = true\s*'
                r'waitingForLaunchScreen\.forEach \{ it\.success\(true\) \}')
            .hasMatch(remove),
        isTrue,
        reason: 'removed at once (no animator), Flutter\'s system bars re-applied, and only then the route told');

    // The route's side of it: the same channel, an answer at once when it is already gone, and a route that starts
    // to move takes a launch screen still held with it.
    expect(kt, contains('const val LAUNCH_CHANNEL = "mokawlon/launch"'));
    expect(launchScreenChannel.name, 'mokawlon/launch');
    expect(
        RegExp(r'"awaitGone" ->\s*if \(launchScreenGone\) result\.success\(true\) else waitingForLaunchScreen\.add\(result\)')
            .hasMatch(kt),
        isTrue);
    expect(
        RegExp(r'"leaving" -> \{\s*(//[^\n]*\n\s*)*flutterOnItsLockup = false\s*'
                r'waitingForLaunchScreen\.forEach \{ it\.success\(false\) \}\s*waitingForLaunchScreen\.clear\(\)\s*'
                r'removeLaunchScreen\(\)\s*result\.success\(null\)')
            .hasMatch(kt),
        isTrue);
  });

}
