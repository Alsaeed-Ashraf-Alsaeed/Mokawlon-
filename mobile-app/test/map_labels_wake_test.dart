// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A property's map at street zoom drew its roads and POI names at once and its street names 14 to 40 s later (pathwalk, 24 Nov
// 2026): once the map is idle it draws no more frames, and the names wait for a frame it draws for some other reason. The fix is
// a short burst of repaints each time the map goes idle, a limited number of times. A platform view cannot be driven in a widget
// test, so what is held is the burst itself: how many repaints, how far apart, how many bursts, and that leaving stops it.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/properties/map_labels.dart';

void main() {
  testWidgets('an idle map is asked to repaint repaintsPerBurst times, spacing apart, and then left alone', (WidgetTester tester) async {
    int repaints = 0;
    final MapLabelsWake wake = MapLabelsWake();
    wake.idle(() async => repaints++);
    expect(repaints, 0, reason: 'the first repaint is one spacing after the idle, never inside the idle event');
    await tester.pump(MapLabelsWake.spacing * MapLabelsWake.repaintsPerBurst);
    expect(repaints, MapLabelsWake.repaintsPerBurst);
    await tester.pump(MapLabelsWake.spacing * 20);
    expect(repaints, MapLabelsWake.repaintsPerBurst, reason: 'a burst ends; nothing repaints until the map is idle again');
    wake.dispose();
  });

  testWidgets('an idle that arrives while a burst runs starts no second burst', (WidgetTester tester) async {
    int repaints = 0;
    final MapLabelsWake wake = MapLabelsWake();
    wake.idle(() async => repaints++);
    await tester.pump(MapLabelsWake.spacing * 2);
    wake.idle(() async => repaints++);
    wake.idle(() async => repaints++);
    await tester.pump(MapLabelsWake.spacing * 30);
    expect(repaints, MapLabelsWake.repaintsPerBurst);
    wake.dispose();
  });

  testWidgets('a map gets maxBursts bursts and no more, however often it goes idle', (WidgetTester tester) async {
    int repaints = 0;
    final MapLabelsWake wake = MapLabelsWake();
    for (int i = 0; i < MapLabelsWake.maxBursts + 4; i++) {
      wake.idle(() async => repaints++);
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
    }
    expect(repaints, MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst);
    wake.dispose();
  });

  testWidgets('leaving the screen stops a burst that is running', (WidgetTester tester) async {
    int repaints = 0;
    final MapLabelsWake wake = MapLabelsWake();
    wake.idle(() async => repaints++);
    await tester.pump(MapLabelsWake.spacing * 2);
    final int before = repaints;
    wake.dispose();
    await tester.pump(MapLabelsWake.spacing * 20);
    expect(repaints, before);
  });

  testWidgets('a repaint that throws is swallowed and the burst carries on', (WidgetTester tester) async {
    int tried = 0;
    final MapLabelsWake wake = MapLabelsWake();
    wake.idle(() async {
      tried++;
      throw StateError('the map is gone');
    });
    await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 1));
    expect(tried, MapLabelsWake.repaintsPerBurst);
    wake.dispose();
  });
}
