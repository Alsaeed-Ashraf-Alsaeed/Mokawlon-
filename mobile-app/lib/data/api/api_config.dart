// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Where the API is, decided at BUILD time.
///
/// `--dart-define=API_URL=https://mokawlon.com/api/v1` turns the API reads on;
/// a build without it reads Firestore exactly as before, so the same source
/// ships both ways until the write flip, and a developer points a debug build
/// at a local API (`http://10.0.2.2:3001/api/v1` from the Android emulator)
/// without touching the tree. The `MAPBOX_TOKEN` in `maps_config.dart` is the
/// precedent; the hard-coded Cloud Functions host in `otp_api.dart` is the
/// shape this replaces. The `/api/v1` suffix belongs here — the server has no
/// prefix mechanism, every route spells it.
class ApiConfig {
  ApiConfig._();

  /// No build in the tree, in CI or in any script passes `--dart-define=API_URL`
  /// yet (c8, 54b): the API path is a build somebody makes deliberately, and
  /// every "inert on API rows" sentence in this package describes that build.
  static const String baseUrl = String.fromEnvironment('API_URL');

  /// Sent as `X-Mokawlon-Build`; the server reads the header's PRESENCE to
  /// know it is talking to the app (bearer token, no cross-site check) and,
  /// once the build gate lands, its value. Passed by the release build:
  /// `--dart-define=APP_BUILD=34`.
  static const String build = String.fromEnvironment('APP_BUILD', defaultValue: '0');

  /// True when this build reads the API.
  static bool get enabled => baseUrl.isNotEmpty;
}
