// منصة مقاولون — the splash's launch screens and its picture (tool/native_splash, lib/ui/pages/splash_art.dart).
//
// The owner, 13 Nov 2026: the two people appear far apart and at once come towards each other («they should not be
// there without animating and stand still»), «both parts should look identical», «the gold bars should be attached
// from the beginning», they end in the app icon's handshake, and «the logo should be 40% bigger» and must not move
// «down like a bug»; then «the bg keeps changing colors fix it» and «remove also the circles no need for them». The
// launch screens are files the Android and iOS builds read, and none of them runs in this suite; one command
// (`dart run flutter_native_splash:create`) would put an image back on them. The picture is held by drawing it here.
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/splash_art.dart';
import 'package:real_state/ui/pages/splash_page.dart';

String _read(String path) => File(path).readAsStringSync();

const List<String> _v31 = <String>[
  'android/app/src/main/res/values-v31/styles.xml',
  'android/app/src/main/res/values-night-v31/styles.xml',
];

/// The `#RRGGBB` of [c], upper-case, the way the Android resources and pubspec spell it.
String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}';

/// Every number in [s], in order.
List<double> _numbers(String s) =>
    RegExp(r'-?\d+\.?\d*').allMatches(s).map((RegExpMatch m) => double.parse(m.group(0)!)).toList();

/// The contours of an SVG path, each as written.
List<String> _contours(String d) => RegExp(r'M[^M]*').allMatches(d).map((RegExpMatch m) => m.group(0)!.trim()).toList();

/// A drawn frame: its pixels, its size, and how many pixels one 640-space unit (before the lockup's scale) is.
class _Frame {
  _Frame(this.rgba, this.width, this.height, this.unit);
  final ByteData rgba;
  final int width;
  final int height;
  final double unit;

  List<int> at(int x, int y) {
    final int i = (y * width + x) * 4;
    return <int>[rgba.getUint8(i), rgba.getUint8(i + 1), rgba.getUint8(i + 2)];
  }

  /// White: the people and the name. Red is 13 on the ground and 255 on white.
  bool white(int x, int y) => at(x, y)[0] > 200 && at(x, y)[2] > 200;

  /// Gold: red and green high, blue low.
  bool gold(int x, int y) {
    final List<int> c = at(x, y);
    return c[0] > 200 && c[1] > 140 && c[2] < 140;
  }

  /// Anything that is not the ground.
  bool ink(int x, int y) => (at(x, y)[0] - 13).abs() > 60;

  /// Exactly the ground, #0D854D, opaque: nothing drawn here at all, not even faintly.
  bool ground(int x, int y) => rgba.getUint32((y * width + x) * 4) == 0x0D854DFF;
}

/// The splash at [ms] on a phone screen [screen] logical pixels, drawn at [k] pixels per logical pixel.
Future<_Frame> _draw(double ms, {Size screen = const Size(412, 915), double k = 2}) async {
  final ui.PictureRecorder recorder = ui.PictureRecorder();
  final Canvas canvas = Canvas(recorder);
  canvas.drawColor(SplashPage.ground, BlendMode.src);
  canvas.scale(k);
  SplashFramePainter(ValueNotifier<double>(ms)).paint(canvas, screen);
  final int w = (screen.width * k).round(), h = (screen.height * k).round();
  final ui.Image image = await recorder.endRecording().toImage(w, h);
  return _Frame((await image.toByteData(format: ui.ImageByteFormat.rawRgba))!, w, h,
      k * SplashArt.boxDp / 640 * SplashArt.scale);
}

/// Where a point of the lockup's space (the 640 space at the lockup's scale, mark and name moved down together to
/// sit at the middle of the screen) lands in a frame.
Offset _place(_Frame f, double x, double y) =>
    Offset(f.width / 2 + (x - 320) * f.unit, f.height / 2 + (y - 320 + SplashFramePainter.down) * f.unit);

void main() {
  test('Android 12+ launches on an icon that draws nothing, not on the image the generator keeps writing back', () {
    for (final String f in _v31) {
      // the value of the item, not a search of the file: the comment beside it names the other on purpose
      final String? icon = RegExp(r'<item name="android:windowSplashScreenAnimatedIcon">([^<]*)</item>').firstMatch(_read(f))?.group(1);
      expect(icon, '@drawable/splash_blank',
          reason: '$f — without an icon of its own Android shows the app icon, and `dart run flutter_native_splash:create` '
              'writes @drawable/android12splash; see tool/native_splash/README.md');
      expect(_read(f), isNot(contains('windowSplashScreenAnimationDuration')), reason: f);
    }
    final String blank = _read('android/app/src/main/res/drawable/splash_blank.xml');
    expect(blank, contains('<shape '));
    expect(blank, contains('<solid android:color="@android:color/transparent" />'));
    expect(blank, isNot(contains('<path')), reason: 'nothing drawn: nothing to stand still, nothing to move at the hand-over');
    for (final String gone in <String>['splash_animated.xml', 'splash_start.xml']) {
      expect(File('android/app/src/main/res/drawable/$gone').existsSync(), isFalse, reason: gone);
    }
  });

  test('every launch screen is the splash route\'s bare ground, on every platform', () {
    final String ground = _hex(SplashPage.ground);
    expect(ground, '#0D854D');
    for (final String f in _v31) {
      expect(_read(f), contains('<item name="android:windowSplashScreenBackground">$ground</item>'), reason: f);
    }
    for (final String v in <String>['drawable', 'drawable-v21', 'drawable-night', 'drawable-night-v21']) {
      final String f = 'android/app/src/main/res/$v/launch_background.xml';
      final List<String> items = RegExp(r'<item>').allMatches(_read(f)).map((RegExpMatch m) => m.group(0)!).toList();
      expect(items, hasLength(1), reason: '$f: the ground alone');
      expect(_read(f), contains('android:src="@drawable/background"'), reason: f);
    }
    final String storyboard = _read('ios/Runner/Base.lproj/LaunchScreen.storyboard');
    expect(RegExp(r'<imageView ').allMatches(storyboard), hasLength(1), reason: 'iOS: the ground alone');
    expect(storyboard, contains('image="LaunchBackground"'));
    expect(storyboard, isNot(contains('LaunchImage')));
    expect(_read('pubspec.yaml'), contains('color: "$ground"'));
    expect(RegExp(r'^\s+image:', multiLine: true).hasMatch(_read('pubspec.yaml')), isFalse,
        reason: 'no image for flutter_native_splash to draw on a launch screen');
  });

  testWidgets('the launch grounds are that green, to the pixel', (WidgetTester tester) async {
    await tester.runAsync(() async {
      for (final String f in <String>[
        'android/app/src/main/res/drawable/background.png',
        'ios/Runner/Assets.xcassets/LaunchBackground.imageset/background.png',
      ]) {
        final ui.Codec codec = await ui.instantiateImageCodec(File(f).readAsBytesSync());
        final ui.Image image = (await codec.getNextFrame()).image;
        final ByteData px = (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
        expect(<int>[px.getUint8(0), px.getUint8(1), px.getUint8(2)], <int>[0x0D, 0x85, 0x4D], reason: f);
      }
    });
  });

  testWidgets('SplashPage\'s first frame is that bare ground; the people appear with the motion and are moving at once',
      (WidgetTester tester) async {
    await tester.runAsync(() async {
      final _Frame first = await _draw(0);
      int ink = 0;
      for (int y = 0; y < first.height; y += 2) {
        for (int x = 0; x < first.width; x += 2) {
          if (first.ink(x, y)) ink++;
        }
      }
      expect(ink, 0, reason: 'the launch screen is the ground alone, and so is this frame');

      // where the left person is: the middle of everything drawn on the left half of the screen, above the name
      Future<Offset> leftPerson(double ms) async {
        final _Frame f = await _draw(ms);
        final int bottom = _place(f, 0, SplashArt.markBox.bottom + 3).dy.floor();
        double sx = 0, sy = 0;
        int n = 0;
        for (int y = 0; y < bottom; y += 2) {
          for (int x = 0; x < f.width ~/ 2; x += 2) {
            if (f.ink(x, y)) { // still fading in, so not yet full white
              sx += x;
              sy += y;
              n++;
            }
          }
        }
        expect(n, greaterThan(20), reason: 'the left person is drawn at $ms ms');
        return Offset(sx / n, sy / n);
      }

      final Offset a = await leftPerson(150), b = await leftPerson(450);
      expect(b.dx - a.dx, greaterThan(12), reason: 'already moving towards the middle: no standing still');
      expect(a.dy - b.dy, greaterThan(4), reason: 'and up: they jump (owner\'s pick, 13 Nov 2026: «5 Jump»)');
    });
  });

  testWidgets('both halves look identical, each with its gold hand from the start (owner, 13 Nov 2026)',
      (WidgetTester tester) async {
    await tester.runAsync(() async {
      for (final double ms in <double>[150, 600, 1200]) {
        final _Frame f = await _draw(ms);
        // everything above the name, which is not symmetric (they jump up, so from the top of the screen)
        const int top = 0;
        final int bottom = _place(f, 0, SplashArt.markBox.bottom + 3).dy.floor();
        int either = 0, one = 0, goldLeft = 0, goldRight = 0;
        for (int y = top; y < bottom; y++) {
          for (int x = 0; x < f.width; x++) {
            final bool here = f.ink(x, y), there = f.ink(f.width - 1 - x, y);
            if (here || there) either++;
            if (here != there) one++;
            if (f.gold(x, y)) x < f.width / 2 ? goldLeft++ : goldRight++;
          }
        }
        expect(either, greaterThan(200), reason: 'CONTROL at $ms ms: the people are drawn');
        expect(one / either, lessThan(0.02), reason: 'at $ms ms the right half is the left one mirrored');
        expect(goldLeft, greaterThan(40), reason: 'the left hand\'s gold at $ms ms');
        expect(goldRight, greaterThan(40), reason: 'the right hand\'s gold at $ms ms');
      }
    });
  });

  testWidgets('it ends in the app icon\'s mark: the handshake, gold V and fingers, the left arm over the right hand',
      (WidgetTester tester) async {
    await tester.runAsync(() async {
      // assets/images/splash_mark.png is the finished mark drawn by tool/native_splash/build.py from the app icon's
      // own geometry (tool/app_icon/build.py), at 1.5 px per 640-space unit from the corner of SplashArt.markBox.
      final ui.Codec codec = await ui.instantiateImageCodec(File('assets/images/splash_mark.png').readAsBytesSync());
      final ui.Image mark = (await codec.getNextFrame()).image;
      final ByteData m = (await mark.toByteData(format: ui.ImageByteFormat.rawRgba))!;

      Future<double> against(double ms) async {
        final _Frame f = await _draw(ms, k: 4);
        int either = 0, one = 0;
        for (int j = 0; j < mark.height; j++) {
          for (int i = 0; i < mark.width; i++) {
            final bool icon = m.getUint8((j * mark.width + i) * 4 + 3) > 128;
            final Offset p = _place(f, SplashArt.markBox.left + (i + 0.5) / 1.5, SplashArt.markBox.top + (j + 0.5) / 1.5);
            final bool drawn = f.ink(p.dx.floor(), p.dy.floor());
            if (icon || drawn) either++;
            if (icon != drawn) one++;
          }
        }
        return one / either;
      }

      expect(await against(SplashTimeline.built), lessThan(0.05), reason: 'the finished picture is the icon\'s mark');
      expect(await against(800), greaterThan(0.3), reason: 'CONTROL: the comparison sees the halves apart');
    });
  });

  testWidgets('once they have landed the logo never grows, shrinks or moves up or down (owner: «at the end I can see the '
      'logo going down like a bug»), and it is 40% bigger than the splash before rested at', (WidgetTester tester) async {
    expect(SplashArt.boxDp * SplashArt.scale, closeTo(1.4 * 160, 0.5), reason: 'the old route drew the 640 space at 160dp');
    await tester.runAsync(() async {
      Future<(int, int)> rows(double ms) async {
        final _Frame f = await _draw(ms);
        final int from = _place(f, 0, SplashArt.markBox.top - 30).dy.floor();
        final int to = _place(f, 0, SplashArt.markBox.bottom + 3).dy.ceil();
        int top = -1, bottom = -1;
        for (int y = from; y < to; y++) {
          for (int x = 0; x < f.width; x++) {
            if (f.white(x, y)) {
              if (top < 0) top = y;
              bottom = y;
              break;
            }
          }
        }
        return (top, bottom);
      }

      final (int, int) landed = await rows(SplashTimeline.approachEnd);
      for (final double ms in <double>[
        SplashTimeline.built,
        SplashTimeline.built + SplashTimeline.shakeLength / 4, // the hands at their lowest
        SplashTimeline.opensAt,
      ]) {
        final (int, int) later = await rows(ms);
        // the heads are the top, the legs the bottom; the shake moves the hands, which are gold, not those
        expect(later.$1, closeTo(landed.$1, 1), reason: 'the top at $ms ms');
        expect(later.$2, closeTo(landed.$2, 1), reason: 'the bottom at $ms ms');
      }
      final (int, int) inTheAir = await rows(SplashTimeline.approachEnd / 2);
      expect(inTheAir.$1, lessThan(landed.$1 - 20), reason: 'CONTROL: mid-jump the heads are higher');
    });
  });

  testWidgets('nothing is ever drawn on the ground but the people and the name: no circles, no glow, at any moment '
      '(owner, 13 Nov 2026: «the bg keeps changing colors fix it», «remove also the circles no need for them»)',
      (WidgetTester tester) async {
    await tester.runAsync(() async {
      // In the lockup's space: above the highest the heads go in the jump, and below the lowest the name's letters
      // rise from, nothing is ever drawn; once the logo is whole, nothing either side of it either. Up to 2 s past
      // the opening, which a slow version check holds the route for.
      final Rect name = SplashFramePainter.nameBox;
      final double west = math.min(SplashArt.markBox.left, name.left) - 30;
      final double east = math.max(SplashArt.markBox.right, name.right) + 30;
      int looked = 0;
      for (double ms = 0; ms <= SplashTimeline.opensAt + 2000; ms += 100) {
        final _Frame f = await _draw(ms, k: 1);
        final int top = _place(f, 0, -40).dy.floor(), bottom = _place(f, 0, name.bottom + 40).dy.ceil();
        final int left = _place(f, west, 0).dx.floor(), right = _place(f, east, 0).dx.ceil();
        final bool whole = ms >= SplashTimeline.built;
        int off = 0;
        for (int y = 0; y < f.height; y++) {
          final bool band = y >= top && y <= bottom;
          for (int x = 0; x < f.width; x++) {
            if (band && (!whole || (x >= left && x <= right))) continue;
            looked++;
            if (!f.ground(x, y)) off++;
          }
        }
        expect(off, 0, reason: 'at $ms ms, $off pixels are drawn on the ground');
      }
      expect(looked, greaterThan(50 * 250000), reason: 'CONTROL: most of every frame is looked at');

      final _Frame logo = await _draw(SplashTimeline.built, k: 1);
      int drawn = 0;
      for (int y = 0; y < logo.height; y++) {
        for (int x = 0; x < logo.width; x++) {
          if (!logo.ground(x, y)) drawn++;
        }
      }
      expect(drawn, greaterThan(800), reason: 'CONTROL: the logo is drawn, and told apart from the ground');
    });
  });

  test('the mark is the app icon\'s: the clasp\'s gold is the icon\'s two colours', () {
    // tool/native_splash/build.py reads the mark from tool/app_icon/build.py (owner, 13 Nov 2026: «with the new logo
    // which is the app icon logo»); icon.svg is the same script's output, so the two are compared here.
    final RegExpMatch gold = RegExp(r'<linearGradient id="clasp"[^>]*><stop offset="0" stop-color="([^"]+)"/><stop offset="1" stop-color="([^"]+)"/>')
        .firstMatch(_read('tool/app_icon/icon.svg'))!;
    expect(_hex(SplashArt.goldTop), gold.group(1));
    expect(_hex(SplashArt.goldBottom), gold.group(2));
  });

  test('the name is written as it is read, right to left, and its pieces are the whole name', () {
    final String word = (jsonDecode(_read('tool/native_splash/lockup.json')) as Map<String, dynamic>)['wordmark'] as String;
    final List<String> pieces = <String>[...SplashArt.nameLetters, ...SplashArt.nameDots].where((String d) => d.isNotEmpty).toList();
    final List<String> placed = pieces.expand(_contours).toList()..sort();
    expect(placed, _contours(word)..sort(), reason: 'every contour of the name in exactly one piece');
    expect(SplashArt.nameDots, hasLength(SplashArt.nameLetters.length));
    double right(String d) {
      final List<double> n = _numbers(d);
      return <double>[for (int i = 0; i < n.length; i += 2) n[i]].reduce((double a, double b) => a > b ? a : b);
    }

    final List<double> edges = SplashArt.nameLetters.map(right).toList();
    for (int i = 1; i < edges.length; i++) {
      expect(edges[i], lessThan(edges[i - 1]), reason: 'letter group $i is left of the one before it');
    }
    expect(SplashArt.nameLetters.length, greaterThanOrEqualTo(4), reason: '«مقا» «و» «لو» «ن»');
  });
}
