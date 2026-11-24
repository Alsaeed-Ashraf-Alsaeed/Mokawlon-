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
/// idle, with the roads, the buildings and the POI names drawn and the street names missing. They come 14 s to over a minute later,
/// and only on a frame the SDK draws for some other reason (it re-requests one terrain tile at 2, 4, 8 and 16 s of
/// back-off, and a name shows on one of those). A map asked to repaint a few times once it has settled shows them in
/// 1 to 3 s. So each time the map goes idle this asks for a short burst of repaints, a limited number of times.
/// It reads and writes nothing: a repaint is all it is.
class MapLabelsWake {
  /// How many bursts one map gets, how many repaints each has, and how far apart they are: 6 x 6 x 250 ms is about 9 s
  /// of drawing in the map's first minute, once.
  static const int maxBursts = 6;
  static const int repaintsPerBurst = 6;
  static const Duration spacing = Duration(milliseconds: 250);

  int _bursts = 0;
  Timer? _timer;

  /// The map reports idle. Starts a burst of [repaint] calls unless one is running or this map has had its share.
  void idle(Future<void> Function() repaint) {
    if (_timer != null || _bursts >= maxBursts) return;
    _bursts++;
    int sent = 0;
    _timer = Timer.periodic(spacing, (Timer t) {
      if (++sent > repaintsPerBurst) {
        t.cancel();
        _timer = null;
        return;
      }
      // A repaint that fails (the map is gone) is not worth anyone's attention.
      unawaited(repaint().catchError((Object _) {}));
    });
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }
}

/// A screen that draws a Mapbox map and wants its street names on it: mix this into the map's `State`, give it
/// [repaintMap], and call [labelsIdle] from the map's `onMapIdleListener`. Every `MapWidget` in the app does
/// (`map_labels_wiring_test.dart` reads the sources and refuses one that does not), and leaving the screen stops the burst.
mixin MapLabelsWokenWhenIdle<T extends StatefulWidget> on State<T> {
  final MapLabelsWake _labelsWake = MapLabelsWake();

  /// The map's repaint, or null while the map is still being made (`_map?.triggerRepaint`).
  @protected
  Future<void> Function()? get repaintMap;

  /// The map reported idle.
  void labelsIdle() {
    final Future<void> Function()? repaint = repaintMap;
    if (repaint != null) _labelsWake.idle(repaint);
  }

  @override
  void dispose() {
    _labelsWake.dispose();
    super.dispose();
  }
}
