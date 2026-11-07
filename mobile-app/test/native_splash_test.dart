// منصة مقاولون — the native launch screen (tool/native_splash, res/drawable/splash_animated.xml).
//
// None of this is Dart, and none of it runs when the app does: it is files that the Android and iOS build read, held
// together by numbers that have to agree — the ground colour, the animation's length, the size it ends at, the size of
// the wordmark's canvas. Each of those has already been wrong once or is one command away from being wrong
// (`dart run flutter_native_splash:create` rewrites the Android 12+ icon line back to a still), and a still launch
// image looks fine, so nothing else would notice.
import 'dart:io';
import 'dart:ui' show Color;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_page.dart';

String _read(String path) => File(path).readAsStringSync();

const String _avd = 'android/app/src/main/res/drawable/splash_animated.xml';
const List<String> _v31 = <String>[
  'android/app/src/main/res/values-v31/styles.xml',
  'android/app/src/main/res/values-night-v31/styles.xml',
];

/// The `#RRGGBB` of [c], upper-case, the way the Android resources and pubspec spell it.
String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}';

/// Every `<objectAnimator>` in the drawable: its target, property and timing. The ring's alpha is a keyframed
/// animator with no `propertyName` of its own; its property is read from the holder inside it.
class _Anim {
  _Anim(this.target, this.property, this.from, this.start, this.duration, this.body);
  final String target;
  final String property;
  final String? from;
  final int start;
  final int duration;
  final String body;
  int get end => start + duration;
}

List<_Anim> _animators(String xml) {
  final List<_Anim> out = <_Anim>[];
  for (final RegExpMatch t in RegExp(r'<target android:name="([^"]+)">(.*?)</target>', dotAll: true).allMatches(xml)) {
    for (final RegExpMatch a in RegExp(r'<objectAnimator\b(.*?)(?:/>|</objectAnimator>)', dotAll: true).allMatches(t.group(2)!)) {
      final String body = a.group(0)!;
      String? attr(String n) => RegExp('android:$n="([^"]*)"').firstMatch(body)?.group(1);
      final String? prop = attr('propertyName') ?? RegExp(r'<propertyValuesHolder android:propertyName="([^"]+)"').firstMatch(body)?.group(1);
      out.add(_Anim(t.group(1)!, prop!, attr('valueFrom'), int.parse(attr('startOffset') ?? '0'), int.parse(attr('duration')!), body));
    }
  }
  return out;
}

/// The two numbers in a PNG's IHDR — enough to hold an asset to a size without decoding it.
(int, int) _pngSize(String path) {
  final List<int> b = File(path).readAsBytesSync();
  int be(int i) => (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
  expect(b.sublist(1, 4), 'PNG'.codeUnits, reason: path);
  return (be(16), be(20));
}

void main() {
  final String avd = _read(_avd);
  final List<_Anim> anims = _animators(avd);
  final int end = anims.map((_Anim a) => a.end).reduce((int a, int b) => a > b ? a : b);

  test('Android 12+ launches on the animated icon, not on the still the generator keeps writing back', () {
    for (final String f in _v31) {
      // the value of the item, not a search of the file: the comment beside it names the still on purpose
      final String? icon = RegExp(r'<item name="android:windowSplashScreenAnimatedIcon">([^<]*)</item>').firstMatch(_read(f))?.group(1);
      expect(icon, '@drawable/splash_animated',
          reason: '$f — `dart run flutter_native_splash:create` puts @drawable/android12splash back; see tool/native_splash/README.md');
    }
  });

  test('the style\'s duration is the drawable\'s length, and within the 1000 ms the platform allows', () {
    for (final String f in _v31) {
      final RegExpMatch? m = RegExp(r'windowSplashScreenAnimationDuration">(\d+)<').firstMatch(_read(f));
      expect(m, isNotNull, reason: '$f has no windowSplashScreenAnimationDuration');
      expect(int.parse(m!.group(1)!), end, reason: f);
    }
    expect(end, lessThanOrEqualTo(1000));
  });

  test('every ground the launch is drawn on is the splash route\'s own', () {
    final String ground = _hex(SplashPage.ground);
    expect(ground, '#0D854D');
    for (final String f in _v31) {
      expect(_read(f), contains('<item name="android:windowSplashScreenBackground">$ground</item>'), reason: f);
    }
    expect(_read('pubspec.yaml'), contains('color: "$ground"'));
  });

  test('it ends at the size SplashPage draws the lockup at, so its last frame is that route\'s first', () {
    // The system draws the icon at 288dp; SplashPage draws the same 640-unit artwork in a box of _lockupBox dp.
    final RegExpMatch box = RegExp(r'const double _lockupBox = (\d+);').firstMatch(_read('lib/ui/pages/splash_page.dart'))!;
    final double want = int.parse(box.group(1)!) / 288;
    final Iterable<_Anim> settle = anims.where((_Anim a) => a.target == 'lockup_g');
    expect(settle.map((_Anim a) => a.property).toSet(), <String>{'scaleX', 'scaleY'});
    for (final _Anim a in settle) {
      final double to = double.parse(RegExp(r'android:valueTo="([^"]*)"').firstMatch(a.body)!.group(1)!);
      expect(to, closeTo(want, 0.0005), reason: '${a.property} ends at $to; _lockupBox says $want');
      expect(a.end, end, reason: 'the pull-back is the last thing to finish');
    }
    expect(avd, contains('android:viewportWidth="640"'));
    expect(avd, contains('android:width="288dp"'));
  });

  test('nothing is on screen at t=0: an animator\'s start value shows from the first frame, whatever its offset', () {
    // The ring was visible, as a faint circle, for as long as the process took to start — its alpha began at 0.45 and
    // only animated after 380 ms. Every element therefore has to START hidden, and a path nobody wrote a rule for
    // fails here rather than flashing on a phone.
    final Set<String> paths = RegExp(r'<path android:name="([^"]+)"').allMatches(avd).map((RegExpMatch m) => m.group(1)!).toSet();
    expect(paths, <String>{'ring', 'head_left', 'head_right', 'body_left', 'body_right', 'stroke_left', 'stroke_right', 'wordmark'});

    _Anim of(String target, String prop) => anims.singleWhere((_Anim a) => a.target == target && a.property == prop);
    for (final String t in <String>['head_left_g', 'head_right_g', 'stroke_left_g', 'stroke_right_g']) {
      expect(of(t, 'scaleX').from, '0', reason: t);
      expect(of(t, 'scaleY').from, '0', reason: t);
    }
    for (final String t in <String>['body_left', 'body_right', 'wordmark']) {
      expect(of(t, 'fillAlpha').from, '0', reason: t);
    }
    // keyframed, so no valueFrom: the first keyframe is the start value
    final String ring = of('ring', 'strokeAlpha').body;
    expect(RegExp(r'keyframe android:fraction="0" android:value="([^"]*)"').firstMatch(ring)!.group(1), '0');
    expect(RegExp(r'<path android:name="ring"[^>]*android:strokeAlpha="([^"]*)"').firstMatch(avd)!.group(1), '0');
    // the wordmark's wipe starts as a window of no width
    final List<double> clip = RegExp(r'-?\d+\.?\d*').allMatches(of('word_clip', 'pathData').from!).map((RegExpMatch m) => double.parse(m.group(0)!)).toList();
    final Set<double> xs = <double>{for (int i = 0; i < clip.length; i += 2) clip[i]};
    expect(xs.length, 1, reason: 'the wipe window starts with more than one x: $xs');
  });

  test('the wordmark canvas is the one SplashPage places, and the still is the 640-unit space both are drawn in', () {
    final String src = _read('lib/ui/pages/splash_page.dart');
    final RegExpMatch r = RegExp(r'_wordmarkRect = Rect\.fromLTWH\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)').firstMatch(src)!;
    final (int w, int h) = _pngSize('assets/images/splash_wordmark.png');
    expect(w, closeTo(double.parse(r.group(3)!) * 640, 0.6));
    expect(h, closeTo(double.parse(r.group(4)!) * 640, 0.6));
    expect(_pngSize('assets/images/splash.png'), (640, 640));
    for (final String f in <String>[
      'android/app/src/main/res/drawable-xxxhdpi/splash.png',
      'ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png',
    ]) {
      final (int a, int b) = _pngSize(f);
      expect(a, b, reason: f);
    }
  });
}
