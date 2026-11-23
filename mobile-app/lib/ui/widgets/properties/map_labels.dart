// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
