// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter/foundation.dart' show visibleForTesting;
import 'package:flutter/services.dart';

/// Mapbox configuration for قسم العقارات.
///
/// ## Why the native SDK now
///
/// This used to draw Mapbox **raster tiles** through `flutter_map`, and the
/// comment here argued that avoiding a native SDK was worth the trade. It was,
/// until the map had to be tilted: raster tiles are flat by definition, so
/// there is no pitch, no extruded buildings and no 3D at any camera angle.
/// The website's map is vector and tilted, and the two were showing the same
/// listings in two different worlds.
///
/// `mapbox_maps_flutter` is the native sibling of the GL JS the site runs, so
/// both now draw the same Standard style, cluster with the same algorithm and
/// tilt to the same pitch. What the old comment feared has not materialised:
///
///  * **No separately restricted key per platform.** One public `pk.…` token,
///    set once at startup — the same one the website uses.
///  * **No launch-time abort.** With no token the map simply is not built;
///    [configured] gates every call site exactly as it did before, and the
///    city picker, district field and paste-a-link flow still carry the step.
///  * **No download credentials.** The Android artifacts resolve anonymously
///    from api.mapbox.com/downloads/v2 — verified before this was adopted —
///    so there is no MAPBOX_DOWNLOADS_TOKEN to provision on a build machine.
///
/// ## What each rung gives you
///
///  * **No token:** city picker, district field, paste-a-link.
///  * **[token] set:** address search in the publish form, a tilted map to
///    place the pin on, and the clustered board map.
///
/// ## Supplying the token
///
/// A Mapbox *public* token (`pk.…`) is designed to ship inside clients, so it
/// lives here rather than in Secret Manager. It is still worth restricting to
/// this app's bundle ids and to the APIs it needs in the Mapbox dashboard —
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

  // ------------------------------------------------------- device capability

  /// Must match `MainActivity.DEVICE_CHANNEL`.
  static const MethodChannel _device = MethodChannel('mokawlon/device');

  /// Whether this device's GPU can run the Maps SDK's renderer.
  ///
  /// Starts optimistic and is corrected by [detectGraphics] before the first
  /// frame. Optimistic is the right default: the check can only fail if our
  /// own channel is broken, and the overwhelming majority of devices do
  /// support ES 3.
  static bool _gpuOk = true;

  /// Whether a map may be built at all.
  ///
  /// Two independent reasons it might not be: no token, or a GPU too old for
  /// the renderer. Every widget that constructs a `MapWidget` checks this.
  ///
  /// Deliberately *not* what gates the address search — see [placesConfigured].
  /// Search is an HTTPS call and works on any device; conflating the two would
  /// take the search box away from people who can still use it.
  static bool get canRenderMaps => debugCanRenderMaps ?? (configured && _gpuOk);

  /// A test's answer to [canRenderMaps]; null, the device's. The token is a compile-time constant and the GPU is
  /// asked only on an Android phone, so without this no test reaches what a phone with no map renderer is shown
  /// (the property board's back arrow with no switch beside it, 20 Nov).
  @visibleForTesting
  static bool? debugCanRenderMaps;

  /// Asks the platform what it can render. Call once, before `runApp`.
  ///
  /// The Maps SDK requires OpenGL ES 3.0 and says so with a required
  /// `uses-feature`, which Play turns into a device filter. `AndroidManifest`
  /// overrides that to `required="false"` so the store keeps listing the app
  /// for older hardware; this is the other half of that bargain — the thing
  /// that stops such a device building a map and crashing on it.
  ///
  /// iOS needs no equivalent: the SDK renders with Metal, and every device
  /// that can run this app's deployment target has it.
  static Future<void> detectGraphics() async {
    if (!Platform.isAndroid) return;
    try {
      final int? version = await _device.invokeMethod<int>('glEsVersion');
      // 0x00030000 is ES 3.0 in Android's packed encoding.
      if (version != null && version > 0) _gpuOk = version >= 0x00030000;
    } catch (_) {
      // Fail open, for the reason given on [_gpuOk].
    }
  }

  /// The language every map draws its place names in (pathwalk F06, 23 Nov 2026: «Riyadh», «King Saud University» were
  /// in English on the pin map; the owner: «the whole map thing has to work perfectly»). The Standard style reads
  /// `name_en` first and the local name after it, so unless told otherwise a Saudi street shows in Latin letters.
  /// Set for the whole process in `main` (`MapboxMapsOptions.setLanguage`) and again on each map when its style loads
  /// (`localizeLabels`, in `map_labels.dart`).
  static const String language = 'ar';

  /// The vector style both apps draw. Mapbox Standard: the same style id the
  /// website sets, which is what makes the two maps recognisably one product.
  static const String styleUri = 'mapbox://styles/mapbox/standard';

  /// The tilt, in degrees, for the browse map.
  ///
  /// Matches the website's `PITCH_3D`. Enough to read building height and the
  /// lie of a district; past about 60 the far edge of the screen becomes
  /// horizon rather than map, and a listing pin up there is unreadable.
  static const double pitch3d = 55;

  /// Zoom bounds. The Kingdom fits at [minZoom]; past [maxZoom] the Standard
  /// style has no more detail to give and the camera is just magnifying.
  static const double minZoom = 3.5, maxZoom = 18;

  /// "Is there an address search on this screen".
  ///
  /// Token only, and deliberately not [canRenderMaps]: the Search Box API is
  /// an HTTPS call that any device can make. A phone whose GPU cannot draw the
  /// map can still type an address and have the pin filled in from it, which
  /// is the whole location step for that user.
  static bool get placesConfigured => configured;

  /// The Kingdom's bounding box — mirrored in the API (property-routes.ts),
  /// which refuses pins outside it. KEEP IN SYNC.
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
  /// SATELLITE, not the street style, on purpose (23 Nov 2026): the Static Images API has no language option (measured:
  /// `language=ar` and `language=de` return the same English labels), so a street map's names were Latin on a page whose
  /// every other word is Arabic. The imagery carries no text at all, and for a plot or a building the roofs and the
  /// neighbours say more than a road name would. The interactive map a tap opens is the native one, in Arabic.
  ///
  /// `@2x` because every device this ships to is at least 2x, and a 1x tile
  /// stretched across a phone reads as a blurry screenshot of a map. The default size is the box it fills (a phone's
  /// width by about 170 dp): 640x320@2x was a 324 KB satellite JPEG in the first viewport, for a picture shown
  /// at about 360x170 dp (review of e8029e847, 23 Nov 2026).
  static String staticMapUrl({
    required double lat,
    required double lng,
    int width = 400,
    int height = 170,
    int zoom = 15,
  }) {
    if (!configured) return '';
    // Longitude first: Mapbox orders coordinates the GeoJSON way, and swapping
    // them lands the pin in the Arabian Sea rather than in الرياض.
    final String pin = 'pin-l+2E7D32($lng,$lat)';
    return 'https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/'
        '$pin/$lng,$lat,$zoom,0/${width}x$height@2x'
        '?access_token=$token';
  }
}
