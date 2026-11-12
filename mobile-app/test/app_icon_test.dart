// منصة مقاولون — the app icon (tool/app_icon/build.py).
//
// None of this is Dart: it is files the Android and iOS builds read, and a wrong one still builds. A layer the
// adaptive icon names but no density holds fails only on the device that asks for it; an iOS icon with an alpha
// channel builds and runs and is refused at App Store upload; and `dart run flutter_launcher_icons` would cut
// every one of these again from a single bitmap. So the wiring is held here.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

const String _res = 'android/app/src/main/res';
const Map<String, double> _densities = <String, double>{
  'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4,
};
const String _ios = 'ios/Runner/Assets.xcassets/AppIcon.appiconset';

/// Width, height and IHDR colour type (2 = RGB, 6 = RGBA, 4 = grey + alpha), read without decoding the image.
(int, int, int) _png(String path) {
  final List<int> b = File(path).readAsBytesSync();
  int be(int i) => (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
  expect(b.sublist(1, 4), 'PNG'.codeUnits, reason: path);
  return (be(16), be(20), b[25]);
}

void main() {
  test('the manifest names the launcher icon the adaptive XML defines', () {
    final String manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    expect(manifest, contains('android:icon="@mipmap/launcher_icon"'));
    final String xml = File('$_res/mipmap-anydpi-v26/launcher_icon.xml').readAsStringSync();
    for (final String layer in <String>['background', 'foreground', 'monochrome']) {
      expect(xml, contains('<$layer android:drawable="@mipmap/launcher_icon_$layer" />'), reason: layer);
    }
  });

  test('every density holds every layer at its size', () {
    for (final MapEntry<String, double> d in _densities.entries) {
      final int layer = (108 * d.value).round(), flat = (48 * d.value).round(), note = (24 * d.value).round();
      for (final String name in <String>['background', 'foreground', 'monochrome']) {
        final (int w, int h, _) = _png('$_res/mipmap-${d.key}/launcher_icon_$name.png');
        expect((w, h), (layer, layer), reason: '${d.key} $name');
      }
      final (int fw, int fh, _) = _png('$_res/mipmap-${d.key}/launcher_icon.png');
      expect((fw, fh), (flat, flat), reason: '${d.key} flat icon');
      final (int nw, int nh, int nt) = _png('$_res/drawable-${d.key}/ic_notification.png');
      expect((nw, nh), (note, note), reason: '${d.key} notification');
      // The status bar draws the alpha channel only: with none, the icon is a white square.
      expect(nt, anyOf(4, 6), reason: '${d.key} notification needs alpha');
    }
  });

  test('every iOS icon Contents.json names exists at its size, with no alpha', () {
    final List<dynamic> images =
        (jsonDecode(File('$_ios/Contents.json').readAsStringSync()) as Map<String, dynamic>)['images'] as List<dynamic>;
    expect(images, isNotEmpty);
    for (final dynamic i in images) {
      final Map<String, dynamic> image = i as Map<String, dynamic>;
      final double pt = double.parse((image['size'] as String).split('x').first);
      final int scale = int.parse((image['scale'] as String).replaceAll('x', ''));
      final (int w, int h, int type) = _png('$_ios/${image['filename']}');
      expect((w, h), ((pt * scale).round(), (pt * scale).round()), reason: image['filename'] as String);
      expect(type, 2, reason: '${image['filename']}: App Store Connect refuses an app icon with alpha');
    }
  });
}
