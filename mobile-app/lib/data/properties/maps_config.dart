/// Google Maps configuration for قسم العقارات.
///
/// The map features ship OFF. Turning them on is deliberately a maintainer
/// action, because each platform needs its own **separately restricted** API
/// key first, and shipping the widgets against missing keys is worse than
/// shipping without them — on iOS `GMSServices.provideAPIKey("")` aborts at
/// launch, and on Android an unkeyed map renders as an empty beige grid that
/// reads as a bug.
///
/// What works at each rung:
///
///  * **No key (as shipped):** city picker, district field, and the
///    paste-a-maps-link flow every other screen uses
///    (`AskedService.locationUrl`). The detail page's "افتح في خرائط قوقل"
///    opens the pasted link, or a link built from the pin when one exists.
///  * **[placesKey] set:** the location step gains Places search — the
///    publisher types the address, picks a suggestion, and the pin
///    (lat/lng) plus the district are filled from it. One Autocomplete
///    session + one Details call per publish. Restrict the key to Places
///    API + Geocoding API and nothing else — it ships inside the binary, so
///    the API restriction is the only fence it has.
///  * **Native map SDKs (follow-up, not yet a dependency):** a draggable-pin
///    map in the form and a lite-mode map on the detail page need
///    `google_maps_flutter` plus per-platform restricted keys (Android:
///    package + SHA-1 meta-data in `AndroidManifest.xml`; iOS:
///    `GMSServices.provideAPIKey` in `AppDelegate.swift` — which ABORTS AT
///    LAUNCH if called with an empty key, which is why the plugin is not
///    compiled in ahead of its keys).
class MapsConfig {
  MapsConfig._();

  /// REST key for Places Autocomplete and reverse Geocoding, or '' when the
  /// search box and the district prefill should stay hidden.
  static const String placesKey = '';

  static bool get placesConfigured => placesKey.isNotEmpty;

  /// The Kingdom's bounding box — mirrored in `firestore.rules`, which
  /// refuses pins outside it. KEEP IN SYNC.
  static const double minLat = 15, maxLat = 33, minLng = 34, maxLng = 56;

  /// Riyadh, where the camera opens before a pin exists.
  static const double defaultLat = 24.7136, defaultLng = 46.6753;
}
