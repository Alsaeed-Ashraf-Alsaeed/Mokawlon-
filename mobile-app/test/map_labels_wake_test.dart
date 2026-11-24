// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A property's map at street zoom drew its roads and POI names at once and its street names 14 s to over a minute later (pathwalk,
// 24 Nov 2026): once the map is idle it draws no more frames, and the names wait for a frame it draws for some other reason. The fix
// is a burst of repaints (6, 250 ms apart) once the map has settled at a camera it has not been woken for. A repaint makes the map
// report idle, so the rule is "one burst per settled camera": the map's own idles buy nothing. A platform view cannot be driven in a
// widget test, so what is held is the rule itself, on a fake map that answers every repaint with an idle:
//
//  * the numbers that define a burst and its guards (6 repaints, 250 ms apart, a chain of at most 40, a 2 s gap, zoom 10), pinned once;
//  * the burst: its repaints, its spacing, where it ends, what it ignores, what it swallows, what stops it;
//  * the scenarios the review of the first rule (a burst on every idle, 6 bursts a map) failed: it spent its budget in about 11 s at the
//    Kingdom zoom and left the district fly-to and every later pan with nothing;
//  * the guard against a runaway chain (a camera that moves by itself on every settle), and that a reader who keeps exploring is never
//    starved by it;
//  * the mixin every map screen uses: no map, no camera, a camera that cannot be read, a screen that goes, a map that is replaced, no
//    burst below zoom 10, one camera however it is spelled. The mixin on the production path (a mounted State, an asynchronous camera
//    read, a map whose repaints raise the idles) is in map_labels_mixin_test.dart.
import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' show CameraState, MapboxMap, MbxEdgeInsets, Point, Position;
import 'package:real_state/ui/widgets/properties/map_labels.dart';

/// A map that answers every repaint with an idle [latency] later, at the camera it stands on then (measured: one idle per
/// repaint, v-repaint-1.logcat, 24 Nov 2026), and reports idle by itself whenever it is told to (the SDK's own terrain
/// retries came at 5.6, 13.8 and 29.7 s, v-base1.logcat).
class _FakeMap {
  _FakeMap(this.wake, this.latency);

  final MapLabelsWake wake;
  final Duration latency;
  Object camera = 'A';
  int repaints = 0;

  /// A camera that moves by itself between any two idles (terrain drift at its worst): every idle is at a new camera.
  bool drift = false;
  int _drifted = 0;

  Future<void> repaint() async {
    repaints++;
    Timer(latency, settle);
  }

  void settle() {
    if (drift) camera = 'drift ${_drifted++}';
    wake.idle(repaint, camera);
  }
}

Future<void> _run(WidgetTester tester, int ms) async {
  for (int i = 0; i < ms ~/ 50; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  test('a burst is 6 repaints, 250 ms apart; a chain is at most 40 bursts, each within 2 s of the last; nothing below zoom 10', () {
    expect(MapLabelsWake.repaintsPerBurst, 6);
    expect(MapLabelsWake.spacing, const Duration(milliseconds: 250));
    expect(MapLabelsWake.maxBursts, 40);
    expect(MapLabelsWake.chainGap, const Duration(seconds: 2));
    expect(MapLabelsWake.minZoom, 10);
  });

  group('the burst', () {
    testWidgets('6 repaints, one spacing apart, the first never inside the idle event, and then the map is left alone', (WidgetTester tester) async {
      int repaints = 0;
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async => repaints++, 'A');
      expect(repaints, 0, reason: 'the first repaint is one spacing after the idle, never inside the idle event');
      expect(wake.running, isTrue);
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst - 1));
      expect(repaints, MapLabelsWake.repaintsPerBurst - 1);
      expect(wake.running, isTrue);
      await tester.pump(MapLabelsWake.spacing);
      expect(repaints, MapLabelsWake.repaintsPerBurst);
      expect(wake.running, isFalse, reason: 'the burst ends WITH its last repaint, so the idle that repaint raises is heard');
      await tester.pump(MapLabelsWake.spacing * 20);
      expect(repaints, MapLabelsWake.repaintsPerBurst, reason: 'nothing repaints until the map settles somewhere new');
    });

    testWidgets('an idle that arrives while a burst runs starts no second burst, whatever camera it is at', (WidgetTester tester) async {
      int repaints = 0;
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async => repaints++, 'A');
      await tester.pump(MapLabelsWake.spacing * 2);
      wake.idle(() async => repaints++, 'A');
      wake.idle(() async => repaints++, 'B');
      await tester.pump(MapLabelsWake.spacing * 30);
      expect(repaints, MapLabelsWake.repaintsPerBurst);
      wake.dispose();
    });

    testWidgets('an idle at the camera the last burst was for buys nothing; a camera that moved gets its own burst', (WidgetTester tester) async {
      int repaints = 0;
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async => repaints++, 'A');
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(repaints, 6);
      wake.idle(() async => repaints++, 'A');
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(repaints, 6, reason: 'the same camera again');
      wake.idle(() async => repaints++, 'B');
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(repaints, 12, reason: 'a new camera');
      wake.idle(() async => repaints++, 'A');
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(repaints, 18, reason: 'back at A after B is a camera that moved');
      wake.dispose();
    });

    testWidgets('leaving the screen stops a burst that is running', (WidgetTester tester) async {
      int repaints = 0;
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async => repaints++, 'A');
      await tester.pump(MapLabelsWake.spacing * 2);
      final int before = repaints;
      wake.dispose();
      await tester.pump(MapLabelsWake.spacing * 20);
      expect(repaints, before);
      expect(wake.running, isFalse);
    });

    testWidgets('a repaint that throws is swallowed and the burst carries on', (WidgetTester tester) async {
      int tried = 0;
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async {
        tried++;
        throw StateError('the map is gone');
      }, 'A');
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 1));
      expect(tried, MapLabelsWake.repaintsPerBurst);
      wake.dispose();
    });
  });

  group('the scenarios the first rule failed', () {
    testWidgets('1. the camera stays still for 60 s: exactly one burst, however often the SDK reports idle', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      map.settle();
      for (final int at in <int>[5600, 13800, 29700]) {
        Timer(Duration(milliseconds: at), map.settle);
      }
      await _run(tester, 60000);
      expect(map.repaints, MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('2. the reader flies somewhere at 60 s: it gets its own burst after a minute of nothing', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      map.settle();
      for (final int at in <int>[5600, 13800, 29700]) {
        Timer(Duration(milliseconds: at), map.settle);
      }
      await _run(tester, 60000);
      final int before = map.repaints;
      map.camera = 'B';
      map.settle();
      await _run(tester, 5000);
      expect(map.repaints - before, MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('3. eight settles at eight cameras (zooming into a city): eight bursts, 48 repaints', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      for (int i = 0; i < 8; i++) {
        map.camera = 'C$i';
        map.settle();
        await _run(tester, 5000);
      }
      expect(map.repaints, 8 * MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('4. a pan to B starts 0.6 s into a burst and settles at 0.9 s (idle 150 ms after each repaint): two bursts, A and B', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 150));
      map.settle();
      await _run(tester, 600);
      map.camera = 'B';
      await _run(tester, 300);
      map.settle();
      await _run(tester, 10000);
      expect(map.repaints, 2 * MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });
  });

  group('the guard against a runaway chain', () {
    testWidgets('S7. a camera that moves by itself on every settle gets a chain of maxBursts bursts and then silence', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      map.drift = true;
      map.settle();
      await _run(tester, 90000);
      expect(map.repaints, MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst);
      final int quietFrom = map.repaints;
      await _run(tester, 60000);
      expect(map.repaints, quietFrom, reason: 'nothing more asks for a repaint once the chain is spent');
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('after the chain a quiet gap starts the count again: the next camera the reader reaches gets its burst', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      map.drift = true;
      map.settle();
      await _run(tester, 90000);
      final int spent = map.repaints;
      map.drift = false;
      map.camera = 'the reader\'s own';
      map.settle();
      await _run(tester, 4000);
      expect(map.repaints - spent, MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('two runaway chains with a quiet gap between them get exactly maxBursts bursts each', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      map.drift = true;
      map.settle();
      await _run(tester, 90000);
      expect(map.repaints, MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst, reason: 'the first chain');
      await _run(tester, 30000);
      expect(map.repaints, MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst, reason: 'a long quiet between the chains');
      map.settle();
      await _run(tester, 90000);
      expect(map.repaints, 2 * MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst, reason: 'the second chain starts from zero, not from what the first left');
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('S8. a reader who keeps exploring (60 settles at 60 cameras, 4 s apart) gets all 60 bursts', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      final _FakeMap map = _FakeMap(wake, const Duration(milliseconds: 400));
      for (int i = 0; i < 60; i++) {
        map.camera = 'explored $i';
        map.settle();
        await _run(tester, 4000);
      }
      expect(map.repaints, 60 * MapLabelsWake.repaintsPerBurst);
      wake.dispose();
      await _run(tester, 1000);
    });

    testWidgets('a burst that starts 1.9 s after the last one ended is in the chain; one that starts 2.1 s after is not', (WidgetTester tester) async {
      Future<int> repaintsFor(int gapMs) async {
        int repaints = 0;
        final MapLabelsWake wake = MapLabelsWake();
        for (int i = 0; i < MapLabelsWake.maxBursts + 1; i++) {
          wake.idle(() async => repaints++, 'camera $i');
          await _run(tester, MapLabelsWake.spacing.inMilliseconds * MapLabelsWake.repaintsPerBurst + gapMs);
        }
        wake.dispose();
        await _run(tester, 1000);
        return repaints;
      }

      expect(await repaintsFor(1900), MapLabelsWake.maxBursts * MapLabelsWake.repaintsPerBurst, reason: '1.9 s is not a quiet gap: the 41st is refused');
      expect(await repaintsFor(2100), (MapLabelsWake.maxBursts + 1) * MapLabelsWake.repaintsPerBurst, reason: '2.1 s is: the chain began again');
    });

    testWidgets('leaving the screen cancels the quiet gap too', (WidgetTester tester) async {
      final MapLabelsWake wake = MapLabelsWake();
      wake.idle(() async {}, 'A');
      await _run(tester, 1500);
      expect(wake.running, isFalse);
      wake.dispose();
      // The test binding refuses to finish with a timer pending: a quiet gap left running would fail here.
    });
  });

  group('the mixin every map screen uses', () {
    testWidgets('before the map exists an idle does nothing and throws nothing', (WidgetTester tester) async {
      final GlobalKey<_ScreenState> screen = GlobalKey<_ScreenState>();
      await tester.pumpWidget(_Screen(screen));
      await screen.currentState!.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(screen.currentState!.map, isNull);
    });

    testWidgets('once the map exists an idle reads the camera once and asks for one burst', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      await h.state.labelsIdle();
      expect(h.map.cameraReads, 1);
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(h.map.repaints, MapLabelsWake.repaintsPerBurst);
    });

    testWidgets('while a burst runs an idle makes no platform call at all', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 2);
      await h.state.labelsIdle();
      await h.state.labelsIdle();
      expect(h.map.cameraReads, 1, reason: 'a burst is running: the idles its repaints raise are the map\'s own');
      await tester.pump(MapLabelsWake.spacing * 10);
      expect(h.map.repaints, MapLabelsWake.repaintsPerBurst);
    });

    testWidgets('the same camera gets one burst; one that moved gets another', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 8);
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(h.map.repaints, 6, reason: 'idle again at the camera it was woken for');
      h.map.zoom = 16.5;
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(h.map.repaints, 12);
    });

    testWidgets('a camera that wobbles below the key\'s precision is the same camera; one that moves past it is not', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      Future<void> settle() async {
        await h.state.labelsIdle();
        await tester.pump(MapLabelsWake.spacing * 8);
      }

      await settle();
      expect(h.map.repaints, 6);
      h.map.lat += 0.000004; // 0.4 m: under the key's 5 decimals (about 1.1 m)
      h.map.lng -= 0.000004;
      h.map.zoom += 0.004;
      h.map.pitch += 0.04;
      h.map.bearing += 0.04;
      await settle();
      expect(h.map.repaints, 6, reason: 'rounding noise is not a move');
      h.map.lat += 0.00002;
      await settle();
      expect(h.map.repaints, 12, reason: 'about 2.2 m of latitude is');
      h.map.lng += 0.00002;
      await settle();
      expect(h.map.repaints, 18, reason: 'about 2 m of longitude is');
      h.map.zoom += 0.02;
      await settle();
      expect(h.map.repaints, 24, reason: 'a hundredth of a zoom level is');
      h.map.pitch += 0.2;
      await settle();
      expect(h.map.repaints, 30, reason: 'two tenths of a degree of pitch is');
      h.map.bearing += 0.2;
      await settle();
      expect(h.map.repaints, 36, reason: 'two tenths of a degree of bearing is');
    });

    testWidgets('below zoom 10 an idle reads the camera and asks for no burst; at 10 it does', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      Future<void> settle() async {
        await h.state.labelsIdle();
        await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      }

      h.map.zoom = 4.6;
      await settle();
      expect(h.map.repaints, 0, reason: 'the Kingdom at its opening zoom');
      h.map.zoom = 9.99;
      await settle();
      expect(h.map.cameraReads, 2);
      expect(h.map.repaints, 0, reason: 'just under the style\'s road-label minzoom');
      h.map.zoom = 10;
      await settle();
      expect(h.map.repaints, MapLabelsWake.repaintsPerBurst, reason: 'at it');
      h.map.zoom = 12;
      await settle();
      expect(h.map.repaints, 2 * MapLabelsWake.repaintsPerBurst, reason: 'and above it, a new camera gets its own burst');
    });

    testWidgets('a settle below zoom 10 does not spend the camera: the same place at zoom 10 still gets its burst', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      h.map.zoom = 9.5;
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(h.map.repaints, 0);
      h.map.zoom = 10.2;
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 8);
      expect(h.map.repaints, MapLabelsWake.repaintsPerBurst);
    });

    testWidgets('one camera has one key: -0.0 is 0.0, and a bearing that rounds to 360.0 is north', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      h.map.lat = 0.0;
      h.map.lng = 0.0;
      Future<void> settle() async {
        await h.state.labelsIdle();
        await tester.pump(MapLabelsWake.spacing * 8);
      }

      await settle();
      expect(h.map.repaints, 6);
      h.map.pitch = -0.0;
      await settle();
      expect(h.map.repaints, 6, reason: 'a pitch of -0.0 is a pitch of 0.0');
      h.map.lat = -0.000004;
      h.map.lng = -0.000004;
      await settle();
      expect(h.map.repaints, 6, reason: 'a hair south and west of 0,0 rounds to -0.00000, which is 0.00000');
      h.map.bearing = 359.96;
      await settle();
      expect(h.map.repaints, 6, reason: '359.96 rounds to 360.0, which is north');
      h.map.bearing = 359.9;
      await settle();
      expect(h.map.repaints, 12, reason: '359.9 is a tenth of a degree west of north: a move');
      h.map.bearing = 0.04;
      await settle();
      expect(h.map.repaints, 18, reason: 'and back to north is a camera that moved');
    });

    testWidgets('a camera that cannot be read gets no burst and throws nothing', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      h.map.failRead = true;
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(h.map.cameraReads, 1);
      expect(h.map.repaints, 0);
    });

    testWidgets('an idle heard after the screen is gone reads nothing and asks for nothing', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      final _ScreenState state = h.state;
      await tester.pumpWidget(const SizedBox());
      expect(state.mounted, isFalse);
      await state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(h.map.cameraReads, 0);
      expect(h.map.repaints, 0);
    });

    testWidgets('a screen that goes while its camera is being read gets no burst', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      final Completer<void> gate = Completer<void>();
      h.map.gate = gate.future;
      final Future<void> idle = h.state.labelsIdle();
      await tester.pump();
      expect(h.map.cameraReads, 1);
      await tester.pumpWidget(const SizedBox());
      gate.complete();
      await idle;
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(h.map.repaints, 0);
    });

    testWidgets('a map that is replaced while its camera is being read gets no burst', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      final Completer<void> gate = Completer<void>();
      h.map.gate = gate.future;
      final Future<void> idle = h.state.labelsIdle();
      await tester.pump();
      h.state.map = _FakeMapboxMap();
      gate.complete();
      await idle;
      await tester.pump(MapLabelsWake.spacing * (MapLabelsWake.repaintsPerBurst + 2));
      expect(h.map.repaints, 0);
    });

    testWidgets('leaving the screen stops the burst that is running', (WidgetTester tester) async {
      final _Harness h = await _Harness.pump(tester);
      await h.state.labelsIdle();
      await tester.pump(MapLabelsWake.spacing * 2);
      final int before = h.map.repaints;
      expect(before, greaterThan(0));
      await tester.pumpWidget(const SizedBox());
      await tester.pump(MapLabelsWake.spacing * 20);
      expect(h.map.repaints, before);
    });
  });
}

/// A `MapboxMap` that knows two things: where its camera is (and can be told to fail or to wait), and how often it was
/// repainted. Anything else it is asked is a bug in the test.
class _FakeMapboxMap extends Fake implements MapboxMap {
  double lat = 24.7136;
  double lng = 46.6753;
  double zoom = 15;
  double pitch = 0;
  double bearing = 0;
  bool failRead = false;
  Future<void>? gate;
  int cameraReads = 0;
  int repaints = 0;

  @override
  Future<CameraState> getCameraState() async {
    cameraReads++;
    if (gate != null) await gate;
    if (failRead) throw StateError('no camera');
    return CameraState(
      center: Point(coordinates: Position(lng, lat)),
      padding: MbxEdgeInsets(top: 0, left: 0, bottom: 0, right: 0),
      zoom: zoom,
      bearing: bearing,
      pitch: pitch,
    );
  }

  @override
  Future<void> triggerRepaint() async {
    repaints++;
  }
}

/// A stand-in for a map screen: the mixin, and a map that is "made" on demand.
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

class _Harness {
  _Harness(this.state, this.map);

  final _ScreenState state;
  final _FakeMapboxMap map;

  static Future<_Harness> pump(WidgetTester tester) async {
    final GlobalKey<_ScreenState> key = GlobalKey<_ScreenState>();
    await tester.pumpWidget(_Screen(key));
    final _FakeMapboxMap map = _FakeMapboxMap();
    key.currentState!.map = map;
    return _Harness(key.currentState!, map);
  }
}
