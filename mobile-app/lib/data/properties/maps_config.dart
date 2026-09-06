/// Mapbox configuration for قسم العقارات.
///
/// ## Why Mapbox, and why no map SDK
///
/// The section needs two things: an address search that fills the pin, and a
/// map of that pin on the listing. Both are reachable over plain HTTPS with the
/// `http` package this app already ships, which is what makes this design worth
/// preferring to a native SDK:
///
///  * **No new dependency, no native configuration.** `google_maps_flutter`
///    wants a separately restricted key per platform, an `AppDelegate.swift`
///    call that ABORTS AT LAUNCH if the key is empty, and a manifest entry on
///    Android. That is a poor trade days before a store submission.
///  * **It degrades to nothing.** With no token the search box hides and the
///    map is simply not drawn — no beige grid, no crash, no error state. The
///    city picker, the district field and the paste-a-maps-link flow carry the
///    step on their own, exactly as they do today.
///  * **One token for every platform**, including the website, so the app and
///    `webapp/` render the same map of the same pin.
///
/// ## What each rung gives you
///
///  * **No token (as shipped):** city picker, district field, paste-a-link.
///  * **[token] set:** address search in the publish form — the author types,
///    picks a suggestion, and the pin plus the district are filled from it —
///    and a map of the pin on the listing page.
///
/// ## Supplying the token
///
/// A Mapbox *public* token (`pk.…`) is designed to ship inside clients, so it
/// lives here rather than in Secret Manager. It is still worth restricting to
/// this app's bundle ids and to the two APIs below in the Mapbox dashboard —
/// the restriction is the only fence a shipped token has.
///
///     flutter build ipa --dart-define=MAPBOX_TOKEN=pk.your_token
///
/// or paste it into [_fallbackToken] if you would rather not thread a define
/// through every build command.
class MapsConfig {
  MapsConfig._();

  /// Read from the build so the token need not be committed. Falls back to
  /// [_fallbackToken] for the common case of building from an IDE.
  static const String token = String.fromEnvironment(
    'MAPBOX_TOKEN',
    defaultValue: _fallbackToken,
  );

  /// Paste a `pk.…` token here to turn the map features on everywhere.
  ///
  /// Public by design — Mapbox issues these to be embedded in clients, and it
  /// carries no write scope. Its only fence is the URL/bundle restriction set
  /// on it in the Mapbox dashboard, so restrict it there rather than trusting
  /// that a shipped binary keeps it secret.
  static const String _fallbackToken =
      'pk.eyJ1IjoiZWxzYWlkMTIiLCJhIjoiY21vaGQ3Zm0zMDJkZzJwc2k4dTZybWphdyJ9'
      '._LXeuiu8TgYpjY4PNtmEfg';

  static bool get configured => token.isNotEmpty;

  /// Mapbox Static Tiles, as a `flutter_map` url template. 512px tiles at
  /// `@2x` — the size Mapbox serves by default, and with `zoomOffset: -1` on
  /// the layer exactly the zoom numbering a 256px slippy map expects, so pins
  /// land where the coordinates say. Same style, same token as the website's
  /// maps, so both draw the same streets.
  static String get tileUrlTemplate =>
      'https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/'
      '{z}/{x}/{y}@2x?access_token=$token';

  /// Retained under its old name so the call sites that gate the search box do
  /// not have to change meaning: "is there an address search on this screen".
  static bool get placesConfigured => configured;

  /// The Kingdom's bounding box — mirrored in `firestore.rules`, which
  /// refuses pins outside it. KEEP IN SYNC.
  static const double minLat = 15, maxLat = 33, minLng = 34, maxLng = 56;

  /// Riyadh, where the camera opens before a pin exists.
  static const double defaultLat = 24.7136, defaultLng = 46.6753;

  /// Whether [lat]/[lng] is a pin the rules would accept.
  static bool insideKingdom(num? lat, num? lng) =>
      lat != null &&
      lng != null &&
      lat >= minLat &&
      lat <= maxLat &&
      lng >= minLng &&
      lng <= maxLng;

  /// A rendered map of one pin, as an image URL.
  ///
  /// The Static Images API draws the marker for us, so nothing has to be
  /// composited on top and the result caches like any other photograph — it
  /// goes through the same `RemoteImage` as every image in the app.
  ///
  /// `@2x` because every device this ships to is at least 2x, and a 1x tile
  /// stretched across a phone reads as a blurry screenshot of a map.
  static String staticMapUrl({
    required double lat,
    required double lng,
    int width = 640,
    int height = 320,
    int zoom = 15,
  }) {
    if (!configured) return '';
    // Longitude first: Mapbox orders coordinates the GeoJSON way, and swapping
    // them lands the pin in the Arabian Sea rather than in الرياض.
    final String pin = 'pin-l+2E7D32($lng,$lat)';
    return 'https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/'
        '$pin/$lng,$lat,$zoom,0/${width}x$height@2x'
        '?access_token=$token&language=ar';
  }
}
