// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart' show protected;
import 'package:flutter/widgets.dart' show State, StatefulWidget;
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' hide Settings, Size;

import '../../../data/properties/maps_config.dart';

/// Place names in Arabic on one map.
///
/// `MapboxMapsOptions.setLanguage` (in `main`) is what the Standard style reads; this is the second hand, for the
/// styles and SDK versions where the label expressions are only rewritten by `localizeLabels`. It is called when a
/// map's style has loaded, and it can only help: a platform that refuses it (no labels to rewrite yet, a style import
/// that does not take it) leaves the map as the first switch made it, never in an error.
Future<void> localizeMapLabels(MapboxMap map) async {
  try {
    await map.style.localizeLabels(MapsConfig.language, null);
  } catch (_) {
    // Left as `setLanguage` made it.
  }
}

/// Keeps a map drawing until its street names are on it.
///
/// Measured on 24 Nov 2026 (Mapbox Maps 11.30, the Standard style, an emptied cache, a property's map at street zoom, on
/// Android; the same wait was seen on an iPhone): every tile, glyph range and sprite is in by about 4 s and the map reports
/// idle, with the roads, the buildings and the POI names drawn and the street names missing. They come 14 s to over a minute
/// later, and only on a frame the SDK draws for some other reason (it re-requests one terrain tile at 2, 4, 8 and 16 s of
/// back-off, and a name shows on one of those). A map asked to repaint 6 times, 250 ms apart, once it has settled showed them
/// 1.0 to 1.7 s after it first drew in four runs and 4.5 s after in a fifth (measured with the earlier rule, which started such a
/// burst on every idle; the burst itself is the same).
///
/// THE RULE: one burst per settled camera. A repaint makes the map draw a frame and report idle, so the map's own idles must
/// buy nothing (an earlier rule that started a burst on every idle spent its whole budget in about 11 s at the Kingdom zoom
/// and left the district fly-to, the zoom-15 fly-to-pin and every later pan with none). [idle] therefore ignores an idle while
/// a burst runs, and an idle at the camera the last burst was started for; a camera that has moved gets its own burst.
/// A burst ends WITH its last repaint, so the idle that repaint raises is heard and is judged like any other.
/// [maxBursts] is only a safety net against a camera that never stops changing, not the mechanism.
/// It reads and writes nothing: a repaint is all it is.
class MapLabelsWake {
  /// A burst is [repaintsPerBurst] repaints [spacing] apart (1.5 s of drawing); [maxBursts] bursts at most per map.
  static const int maxBursts = 40;
  static const int repaintsPerBurst = 6;
  static const Duration spacing = Duration(milliseconds: 250);

  int _bursts = 0;
  Timer? _timer;
  Object? _wokenFor;

  /// A burst is in progress.
  bool get running => _timer != null;

  /// The map reports idle at [camera]. Starts a burst of [repaint] calls unless one is running, the map is still at the
  /// camera the last burst was for, or the map has had [maxBursts].
  void idle(Future<void> Function() repaint, Object camera) {
    if (_timer != null || camera == _wokenFor || _bursts >= maxBursts) return;
    _wokenFor = camera;
    _bursts++;
    int sent = 0;
    _timer = Timer.periodic(spacing, (Timer t) {
      // A repaint that fails (the map is gone) is not worth anyone's attention.
      unawaited(repaint().catchError((Object _) {}));
      if (++sent >= repaintsPerBurst) {
        t.cancel();
        _timer = null;
      }
    });
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }
}

/// A screen that draws a Mapbox map and wants its street names on it: mix this into the map's `State`, give it [labelsMap],
/// and call [labelsIdle] from the map's `onMapIdleListener`. Every `MapWidget` in the app does
/// (`map_labels_wiring_test.dart` reads the sources and refuses one that does not), and leaving the screen stops the burst.
mixin MapLabelsWokenWhenIdle<T extends StatefulWidget> on State<T> {
  final MapLabelsWake _labelsWake = MapLabelsWake();

  /// The map, or null while it is still being made (`_map`).
  @protected
  MapboxMap? get labelsMap;

  /// The map reported idle. Never throws: a map that cannot say where its camera is gets no burst.
  ///
  /// While a burst runs this makes no platform call at all: the idles a burst's own repaints raise are the map's own.
  Future<void> labelsIdle() async {
    final MapboxMap? map = labelsMap;
    if (!mounted || map == null || _labelsWake.running) return;
    final CameraState camera;
    try {
      camera = await map.getCameraState();
    } catch (_) {
      return;
    }
    // The screen may have gone, or the map been replaced, while the camera was being read.
    if (!mounted || !identical(labelsMap, map)) return;
    _labelsWake.idle(map.triggerRepaint, _cameraKey(camera));
  }

  /// Where the camera stands, to a precision that a settled map holds and a pan does not: the centre to 5 decimals (about
  /// a metre), the zoom to 2, the pitch and the bearing to 1.
  static String _cameraKey(CameraState c) {
    final Position at = c.center.coordinates;
    return '${at.lat.toStringAsFixed(5)},${at.lng.toStringAsFixed(5)},${c.zoom.toStringAsFixed(2)},'
        '${c.pitch.toStringAsFixed(1)},${c.bearing.toStringAsFixed(1)}';
  }

  @override
  void dispose() {
    _labelsWake.dispose();
    super.dispose();
  }
}
