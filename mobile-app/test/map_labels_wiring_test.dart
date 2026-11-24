// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every live Mapbox map in the app asks to be repainted when it goes idle (MapLabelsWokenWhenIdle: without it a map's street names
// wait 14 s to over a minute for a frame the SDK draws for another reason, pathwalk 24 Nov 2026). A platform view cannot be built in a
// widget test, so what is held is the source: the set of files that build a MapWidget is exactly the set listed here, so a third map
// fails this test until it is wired and listed; and in each, the State mixes the helper in and the MapWidget's own
// `onMapIdleListener` calls it.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Every file under `lib` that builds a `MapWidget`. Add a file here only with its mixin and its idle listener.
const Set<String> _maps = <String>{
  'lib/ui/pages/properties_map_page.dart',
  'lib/ui/widgets/properties/pin_map.dart',
};

/// A call that builds the widget, wherever on its line (`return MapWidget(`, `child: MapWidget(`), and not a comment line.
final RegExp _builds = RegExp(r'^(?!\s*//).*(?<!\w)MapWidget\(', multiLine: true);

Iterable<String> _filesBuildingAMap() sync* {
  for (final FileSystemEntity e in Directory('lib').listSync(recursive: true)) {
    if (e is File && e.path.endsWith('.dart') && _builds.hasMatch(e.readAsStringSync())) yield e.path;
  }
}

void main() {
  test('the files that build a MapWidget are exactly the ones wired for their street names', () {
    expect(_filesBuildingAMap().toSet(), _maps);
  });

  for (final String path in _maps) {
    group(path, () {
      final String code = File(path).readAsStringSync();

      test('its State mixes in MapLabelsWokenWhenIdle and says where the map repaints', () {
        expect(RegExp(r'with\s+[^{]*MapLabelsWokenWhenIdle<').hasMatch(code), isTrue);
        expect(code, contains('Future<void> Function()? get repaintMap => _map?.triggerRepaint;'));
      });

      test("its MapWidget's onMapIdleListener calls labelsIdle()", () {
        final int widget = _builds.firstMatch(code)!.start;
        final int listener = code.indexOf('onMapIdleListener:', widget);
        expect(listener, greaterThan(widget), reason: 'the MapWidget has an idle listener');
        // The listener's own text: up to the next named argument of the MapWidget.
        final String text = code.substring(listener, code.indexOf('viewport:', listener));
        expect(text, contains('labelsIdle()'));
      });
    });
  }
}
