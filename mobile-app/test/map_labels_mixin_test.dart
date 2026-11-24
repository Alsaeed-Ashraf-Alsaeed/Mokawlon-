// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The mixin on the production path, not the class alone (adopted from the second Opus review of the street-name fix, 24 Nov 2026): a
// mounted State with MapLabelsWokenWhenIdle, and a map that behaves as the real one was measured to behave: a repaint raises an idle
// (platform idle event -> the screen's onMapIdleListener -> labelsIdle()), the camera read answers [read] later with the camera as it
// stood when the call reached the platform, and while a user animation runs a frame raises no idle. The numbers hold across idle
// latencies of 0, 250 and 400 ms and camera reads of 0 and 300 ms.
//
//  S1 a camera that stays still for a minute, however often the SDK reports idle: one burst.      S2 and a move after it: its own.
//  S3 eight settles at eight cameras: eight bursts.                  S4 a pan that starts inside a burst and settles inside it: A and B.
//  S5 a fly-to whose interim idle starts a burst before it lands: the landing camera still gets its own burst, soon.
//  S6 two idles while the first camera read is in flight: the same camera is one burst, a moved one is two.
//  S7 a camera that drifts by itself on every read: a chain of at most 40 bursts, then silence.
//  S8 a reader who keeps exploring, 60 settles 4 s apart: every one gets its burst.        S9 one settle: how many camera reads it costs.
//  Z  below zoom 10 nothing is asked for.
import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' show CameraState, MapboxMap, MbxEdgeInsets, Point, Position;
import 'package:real_state/ui/widgets/properties/map_labels.dart';

class _Map extends Fake implements MapboxMap {
  _Map(this.lat, this.read, this.now) : t0 = now();

  final Duration lat;
  final Duration read;
  final DateTime Function() now;
  final DateTime t0;

  double cLat = 24.7136, cLng = 46.6753, zoom = 15, pitch = 0, bearing = 0;

  /// A user animation is running: a frame raises no idle.
  bool animating = false;

  /// The worst case: a camera that moves by 2 m between any two reads.
  bool driftOnRead = false;

  int repaints = 0, reads = 0;
  final List<(int, String)> repaintLog = <(int, String)>[];
  void Function()? listener;

  int get nowMs => now().difference(t0).inMilliseconds;
  String get cam => '$cLat,$cLng,$zoom';

  @override
  Future<CameraState> getCameraState() {
    reads++;
    if (driftOnRead) cLat += 0.00002;
    final CameraState s = CameraState(
      center: Point(coordinates: Position(cLng, cLat)),
      padding: MbxEdgeInsets(top: 0, left: 0, bottom: 0, right: 0),
      zoom: zoom,
      bearing: bearing,
      pitch: pitch,
    );
    final Completer<CameraState> c = Completer<CameraState>();
    Timer(read, () => c.complete(s));
    return c.future;
  }

  @override
  Future<void> triggerRepaint() async {
    repaints++;
    repaintLog.add((nowMs, cam));
    if (!animating) Timer(lat, idle);
  }

  void idle() => listener?.call();

  int repaintsAt(String camera, {int after = 0}) => repaintLog.where(((int, String) r) => r.$2 == camera && r.$1 >= after).length;
}

class _Screen extends StatefulWidget {
  const _Screen(GlobalKey<_ScreenState> key) : super(key: key);

  @override
  State<_Screen> createState() => _ScreenState();
}

class _ScreenState extends State<_Screen> with MapLabelsWokenWhenIdle<_Screen> {
  MapboxMap? map;

  @override
  MapboxMap? get labelsMap => map;

  @override
  Widget build(BuildContext context) => const SizedBox();
}

Future<_Map> _harness(WidgetTester t, int lat, int read) async {
  final GlobalKey<_ScreenState> key = GlobalKey<_ScreenState>();
  await t.pumpWidget(_Screen(key));
  final _Map m = _Map(Duration(milliseconds: lat), Duration(milliseconds: read), () => t.binding.clock.now());
  key.currentState!.map = m;
  final _ScreenState s = key.currentState!;
  m.listener = () => unawaited(s.labelsIdle()); // the board's listener: unawaited(labelsIdle())
  return m;
}

Future<void> _run(WidgetTester t, int ms) async {
  // FakeAsync fires every timer at its own due time inside one pump, so the step only bounds how far a single pump goes.
  for (int left = ms; left > 0; left -= 1000) {
    await t.pump(Duration(milliseconds: left < 1000 ? left : 1000));
  }
}

Future<void> _end(WidgetTester t) async {
  await t.pumpWidget(const SizedBox());
  await _run(t, 3000);
}

void main() {
  for (final int lat in <int>[0, 250, 400]) {
    for (final int read in <int>[0, 300]) {
      final String at = 'idle ${lat}ms, camera read ${read}ms';

      testWidgets('S1, S2. still for a minute with the SDK\'s own idles: one burst; then a move: its own ($at)', (WidgetTester t) async {
        final _Map m = await _harness(t, lat, read);
        m.idle();
        for (final int when in <int>[5600, 13800, 29700]) {
          Timer(Duration(milliseconds: when), m.idle);
        }
        await _run(t, 60000);
        expect(m.repaints, MapLabelsWake.repaintsPerBurst, reason: 'S1');
        final int before = m.repaints;
        m.cLat += 0.01;
        m.idle();
        await _run(t, 5000);
        expect(m.repaints - before, MapLabelsWake.repaintsPerBurst, reason: 'S2');
        await _end(t);
      });

      testWidgets('S3. eight settles at eight cameras, 5 s apart: eight bursts ($at)', (WidgetTester t) async {
        final _Map m = await _harness(t, lat, read);
        for (int i = 0; i < 8; i++) {
          m.cLat += 0.01;
          m.idle();
          await _run(t, 5000);
        }
        expect(m.repaints, 8 * MapLabelsWake.repaintsPerBurst);
        await _end(t);
      });

      testWidgets('S4. a pan starts 0.6 s into a burst and settles at B at 0.9 s: A and B each get a burst ($at)', (WidgetTester t) async {
        final _Map m = await _harness(t, lat, read);
        m.idle();
        await _run(t, 600);
        m.animating = true;
        m.cLat += 0.01;
        await _run(t, 300);
        m.animating = false;
        final String b = m.cam;
        final int settledB = m.nowMs;
        m.idle();
        await _run(t, 10000);
        expect(m.repaints, 2 * MapLabelsWake.repaintsPerBurst);
        expect(m.repaintsAt(b, after: settledB), greaterThanOrEqualTo(MapLabelsWake.repaintsPerBurst), reason: 'B got a whole burst');
        await _end(t);
      });

      for (final int land in <int>[600, 1200, 1500, 1600, 2500]) {
        testWidgets('S5. a fly-to whose interim idle starts a burst lands at $land ms: the landing camera gets its own, soon ($at)', (WidgetTester t) async {
          final _Map m = await _harness(t, lat, read);
          m.animating = true;
          await _run(t, 300);
          m.cLat += 0.005; // an interim camera, X
          m.animating = false;
          m.idle();
          m.animating = true;
          await _run(t, land - 300);
          m.cLat += 0.005; // the landing camera, F
          final String f = m.cam;
          m.animating = false;
          final int landed = m.nowMs;
          m.idle();
          await _run(t, 6000);
          final Iterable<(int, String)> atF = m.repaintLog.where(((int, String) r) => r.$2 == f && r.$1 >= landed);
          expect(atF.length, greaterThanOrEqualTo(MapLabelsWake.repaintsPerBurst));
          expect(atF.first.$1 - landed, lessThanOrEqualTo(600), reason: 'and it starts within a camera read and a spacing of the landing');
          await _end(t);
        });
      }

      testWidgets('S6. two idles 5 ms apart while the first camera read is in flight: the same camera is one burst, a moved one two ($at)', (WidgetTester t) async {
        _Map m = await _harness(t, lat, read);
        m.idle();
        await _run(t, 10);
        m.idle();
        await _run(t, 8000);
        expect(m.repaints, MapLabelsWake.repaintsPerBurst, reason: 'the same camera');
        await _end(t);
        m = await _harness(t, lat, read);
        m.idle();
        await _run(t, 10);
        m.cLat += 0.01;
        m.idle();
        await _run(t, 8000);
        expect(m.repaints, 2 * MapLabelsWake.repaintsPerBurst, reason: 'the second idle found the camera moved');
        await _end(t);
      });

      testWidgets('S9. one settle costs one burst and at most three camera reads ($at)', (WidgetTester t) async {
        final _Map m = await _harness(t, lat, read);
        m.idle();
        await _run(t, 4000);
        expect(m.repaints, MapLabelsWake.repaintsPerBurst);
        expect(m.reads, lessThanOrEqualTo(3));
        await _end(t);
      });

      testWidgets('Z. below zoom 10 a settle asks for nothing, at 10 it asks for a burst ($at)', (WidgetTester t) async {
        final _Map m = await _harness(t, lat, read);
        m.zoom = 9.99;
        m.idle();
        await _run(t, 4000);
        expect(m.repaints, 0);
        m.zoom = 10;
        m.idle();
        await _run(t, 4000);
        expect(m.repaints, MapLabelsWake.repaintsPerBurst);
        await _end(t);
      });
    }
  }

  // The two that run long (minutes of fake time): at the extremes of the matrix only, and where the idle plus the camera read is
  // nearest the chain gap (800 + 300 ms and 1000 + 0 ms: with a 1 s gap those two repainted 1,788 and 2,364 times in 10 minutes).
  for (final (int, int) extreme in <(int, int)>[(0, 0), (400, 300), (800, 300), (1000, 0)]) {
    final int lat = extreme.$1, read = extreme.$2;
    final String at = 'idle ${lat}ms, camera read ${read}ms';

    testWidgets('S7. a camera that drifts by itself on every read: a chain of ${MapLabelsWake.maxBursts} bursts, then silence ($at)', (WidgetTester t) async {
      final _Map m = await _harness(t, lat, read);
      m.driftOnRead = true;
      m.idle();
      await _run(t, 90000);
      expect(m.repaints, MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst);
      final int spent = m.repaints;
      await _run(t, 60000);
      expect(m.repaints, spent, reason: 'silence');
      await _end(t);
    });

    testWidgets('S8. a reader who keeps exploring, 60 settles 4 s apart, gets every burst ($at)', (WidgetTester t) async {
      final _Map m = await _harness(t, lat, read);
      for (int i = 0; i < 60; i++) {
        m.cLat += 0.01;
        final int before = m.repaints;
        m.idle();
        await _run(t, 4000);
        expect(m.repaints - before, MapLabelsWake.repaintsPerBurst, reason: 'settle ${i + 1}');
      }
      expect(m.repaints, 60 * MapLabelsWake.repaintsPerBurst);
      await _end(t);
    });
  }
}
