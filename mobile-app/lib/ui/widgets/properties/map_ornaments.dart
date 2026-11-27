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
/// ## Where the two marks stand, on each platform (measured from the SDKs, not assumed; review of 27 Nov 2026, H-1)
///
/// We set only the margins ([logoLeft], [attributionLeft], the bottom one), never a position, so each platform's default stands:
///
///  * **Android** (maps-logo and maps-attribution 11.30.0): both at the bottom START, which is the LEFT while the app declares no
///    `android:supportsRtl`. The wordmark is 85 x 21 at [logoLeft]; the «i» is a 21 x 21 icon ([androidAttributionBox] as a touch
///    box) at [attributionLeft], to the right of the wordmark. The bottom margin is from the map's own bottom edge.
///  * **iOS** (MapboxMaps 11.30.0, mapbox_maps_flutter 2.30.0): the wordmark is `.bottomLeading`, 85 x 21 (`LogoView.swift`); the «i» is
///    `.bottomTrailing`, a 44 x 44 box (`InfoButtonOrnament.swift`, `OrnamentOptions.swift`), `.attributionButton` default margins
///    (8, 8). The plugin keeps the four margins of each ornament and hands the SDK the pair its position uses (`OrnamentMargins.swift`):
///    `.bottomLeading` takes (left, bottom), `.bottomTrailing` takes (RIGHT, bottom), so [attributionLeft] is ignored there and the «i»
///    stands 8 from the TRAILING edge. Leading and trailing follow UIKit's layout direction, not Flutter's: on an iPhone in English the
///    wordmark is at the left and the «i» at the right; on an iPhone in Arabic the wordmark is at the RIGHT and the «i» at the LEFT.
///    The bottom margin is from the safe area's bottom (`OrnamentsManager.swift` constrains to `safeAreaLayoutGuide`), so a map that
///    reaches the screen's foot stands its marks that much higher.
///
/// So nothing of ours may stand in the band above the sheet on EITHER side: [clearOfMarks] is where a widget of ours stands above both
/// marks on both platforms, with no platform branch.
class MapOrnaments {
  MapOrnaments._();

  /// Where each stands from the map's left edge on Android: the board's arrangement, the «i» to the right of the wordmark. (On iOS the
  /// wordmark takes [logoLeft] from its leading edge and the «i» ignores [attributionLeft]: see the class's note.)
  static const double logoLeft = 8, attributionLeft = 92;

  /// Their margin from the bottom edge when nothing is laid over the map's foot.
  static const double resting = 8;

  /// The air between an overlay's top edge and the ornaments above it.
  static const double breathing = 6;

  /// The wordmark's size on both platforms (85 x 21: iOS `LogoView.defaultRegularSize`, Android's `mapbox_logo_icon`).
  static const double logoWidth = 85, logoHeight = 21;

  /// The «i» on iOS: a 44 x 44 box, which takes the touch over all of it (`InfoButtonOrnament`). The tallest mark on either platform.
  static const double iosAttributionBox = 44;

  /// The «i» on Android: a 21 x 21 icon, taken as a 24 x 24 touch box.
  static const double androidAttributionBox = 24;

  /// The air between the top of the tallest mark and a widget of ours standing above it.
  static const double gapAboveMarks = 8;

  /// The bottom margin that puts the ornaments clear above an overlay whose top edge is [overlayTopFromBottom] logical
  /// pixels up from the map's bottom edge (0 when there is none).
  static double above(double overlayTopFromBottom) =>
      overlayTopFromBottom <= 0 ? resting : overlayTopFromBottom + breathing;

  /// How far up from the map's bottom edge a widget of ours must stand to clear BOTH marks, on both platforms and on whichever side it
  /// stands: the ornaments' own margin ([above]), the safe area's bottom inset ([safeBottom]: iOS measures the marks' margin from it, a
  /// map that reaches the screen's foot has one, a map above a bottom bar has none), the tallest mark (iOS' 44 x 44 «i») and the gap.
  /// On Android this stands about 20 logical pixels higher than the 24-high «i» needs; that is the price of having no platform branch.
  static double clearOfMarks(double overlayTopFromBottom, {double safeBottom = 0}) =>
      above(overlayTopFromBottom) + safeBottom + iosAttributionBox + gapAboveMarks;

  static Future<void> place(MapboxMap map, {required double marginBottom}) async {
    await map.logo.updateSettings(LogoSettings(marginBottom: marginBottom, marginLeft: logoLeft));
    await map.attribution.updateSettings(
      AttributionSettings(marginBottom: marginBottom, marginLeft: attributionLeft),
    );
  }
}
