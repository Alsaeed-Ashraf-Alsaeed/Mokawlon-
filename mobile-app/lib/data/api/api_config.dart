// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Where the API is, decided at BUILD time.
///
/// `--dart-define=API_URL=https://mokawlon.com/api/v1`. The app is API-only
/// (owner, 2 Nov 2026): there is no other backend to fall back to, so a build
/// without it FAILS CLOSED — every request is refused before it is sent
/// (`ApiClient` throws `no_api_url`), never sent somewhere else, and the app
/// opens on «هذه النسخة غير مهيأة للاتصال بالخادم» and goes no further
/// (`AppVersionGate.startLaunchCheck`). A developer points a debug build at a local API
/// (`http://10.0.2.2:3001/api/v1` from the Android emulator) without touching
/// the tree. The `/api/v1` suffix belongs here — the server has no prefix
/// mechanism, every route spells it.
class ApiConfig {
  ApiConfig._();

  /// Empty in a build that was not given one: see the header.
  static const String baseUrl = String.fromEnvironment('API_URL');

  /// Sent as `X-Mokawlon-Build`; the server reads the header's PRESENCE to
  /// know it is talking to the app (bearer token, no cross-site check) and,
  /// once the build gate lands, its value. Passed by the release build:
  /// `--dart-define=APP_BUILD=34`.
  static const String build = String.fromEnvironment('APP_BUILD', defaultValue: '0');
}
