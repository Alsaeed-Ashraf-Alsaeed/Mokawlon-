// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' hide Settings, Size;

/// Mapbox's wordmark and its «i» attribution button, kept visible and tappable on every map (Mapbox's terms require
/// both; the owner's pathwalk, 23 Nov 2026: the pin map's foot hint sat over the wordmark and covered the «i» entirely).
///
/// Nothing of ours is laid over them: where a map has an overlay along its bottom edge (the pin map's hint, the board's
/// draggable sheet), the ornaments are LIFTED above it — [place] with the margin that clears it — rather than the
/// overlay being moved, because the ornaments' corner is the platform's and the overlay is ours.
///
/// Margins are in LOGICAL pixels (the plugin converts them for each platform).
///
/// The wordmark and the «i» sit at the START of the map (the SDK's default corner): the LEFT while the app declares no
/// `android:supportsRtl`. If that is ever turned on, START becomes the right side on an Arabic phone and these margins,
/// `logoLeft` and `attributionLeft`, are measured from there: set the positions explicitly and look again.
class MapOrnaments {
  MapOrnaments._();

  /// Where each stands from the map's left edge: the board's arrangement, the «i» to the right of the wordmark.
  static const double logoLeft = 8, attributionLeft = 92;

  /// Their margin from the bottom edge when nothing is laid over the map's foot.
  static const double resting = 8;

  /// The air between an overlay's top edge and the ornaments above it.
  static const double breathing = 6;

  /// The bottom margin that puts the ornaments clear above an overlay whose top edge is [overlayTopFromBottom] logical
  /// pixels up from the map's bottom edge (0 when there is none).
  static double above(double overlayTopFromBottom) =>
      overlayTopFromBottom <= 0 ? resting : overlayTopFromBottom + breathing;

  static Future<void> place(MapboxMap map, {required double marginBottom}) async {
    await map.logo.updateSettings(LogoSettings(marginBottom: marginBottom, marginLeft: logoLeft));
    await map.attribution.updateSettings(
      AttributionSettings(marginBottom: marginBottom, marginLeft: attributionLeft),
    );
  }
}
