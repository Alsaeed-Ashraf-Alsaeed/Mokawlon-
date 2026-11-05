// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:package_info_plus/package_info_plus.dart';

import 'api_client.dart';
import 'api_config.dart';

/// Whether this build is still one the backend serves.
///
/// ## Why this exists
///
/// A backend change reaches every client the instant it is deployed; an app
/// update reaches people over days. So a release the backend stops serving
/// cannot be assumed to be off anyone's phone, and the users still on it would
/// find their requests refused with no explanation. The app would look fine
/// and quietly refuse to save anything.
///
/// This is how such a build is told to update instead of silently breaking.
///
/// ## Failing open is the point
///
/// Every failure path here returns [AppVersionStatus.ok]. A gate that blocked
/// on a backend hiccup, an offline start, a malformed document or a missing
/// one would be a self-inflicted outage far worse than the problem it exists to
/// prevent — and unlike an outdated app, nobody could ship a fix to a phone
/// that refuses to open. It blocks only on a clear, well-formed instruction to
/// block.
class AppVersionGate {
  const AppVersionGate._();

  /// The verdict from the launch check, for code that runs outside the widget
  /// tree and cannot be handed it.
  ///
  /// [PushService] is the reason this exists. A notification tap pushes a route
  /// onto the navigator from a stream callback, with no build context of its
  /// own to read — and doing that while [UpdateRequiredPage] is on screen put a
  /// live screen *over* the wall, letting an unsupported build straight into
  /// the app. The gate is only a gate if every entrance checks it.
  ///
  /// Defaults to [AppVersionStatus.ok] so anything reading it before the check
  /// completes fails open, which is this class's rule throughout.
  static AppVersionStatus current = AppVersionStatus.ok;

  /// The launch check in flight, for the one place that has to wait for it.
  ///
  /// `main` starts [check] without awaiting it — the 5-second timeout used to
  /// hold the native launch image — and assigns the verdict to [current] when
  /// it lands. `SplashPage._leave` awaits this before routing, so an
  /// unsupported build still meets the wall before any live screen. Null in
  /// tests and on any path that never ran the check; readers fall back to
  /// [current].
  static Future<AppVersionStatus>? pending;

  /// What `main` starts, before the first frame.
  ///
  /// A build given no `API_URL` (`ApiConfig`) can reach nothing: every request
  /// is refused before it is sent. Without this it opened like any other build
  /// and said each refusal as a network failure, on every screen, for ever
  /// (rev22, API-ONLY A-2). It is decided here, synchronously, so the route
  /// table's first '/' already reads it, and as a verdict [current] carries,
  /// so every entrance that keeps an unsupported build out (the splash, the
  /// route table, a notification tap) keeps this one out with no check of its
  /// own. It is the one verdict here that does not fail open: there is nothing
  /// to open onto.
  ///
  /// [baseUrl] and [check] are the test's: the plain test run has no
  /// `API_URL`, so its default would always be the empty one.
  static void startLaunchCheck({
    String baseUrl = ApiConfig.baseUrl,
    Future<AppVersionStatus> Function()? check,
  }) {
    if (baseUrl.isEmpty) {
      current = AppVersionStatus.unconfigured;
      pending = Future<AppVersionStatus>.value(current);
      return;
    }
    pending = (check ?? AppVersionGate.check)().then((AppVersionStatus s) {
      current = s;
      return s;
    });
  }

  /// Minimums are per-platform because the stores approve releases separately:
  /// an iOS build can sit in review for days after Android is live, and one
  /// number would either lock out iOS early or let Android linger.
  static const String _androidField = 'minBuildAndroid';
  static const String _iosField = 'minBuildIos';

  /// Store links, per platform for the same reason the minimums are.
  ///
  /// A single `updateUrl` shipped first, and it holds a Google Play address —
  /// so an iPhone told to update was sent to a store it cannot install from.
  /// It went unnoticed because the gate has never fired. These are read first
  /// and `updateUrl` remains the fallback, so a config document written before
  /// this existed keeps working exactly as it did.
  static const String _androidUrlField = 'updateUrlAndroid';
  static const String _iosUrlField = 'updateUrlIos';
  static const String _legacyUrlField = 'updateUrl';

  /// Reads the minimum this backend serves and compares it with this build.
  static Future<AppVersionStatus> check({
    AppVersionSource? source,
    PackageInfo? packageInfo,
  }) async {
    try {
      final PackageInfo info = packageInfo ?? await PackageInfo.fromPlatform();
      final int build = int.tryParse(info.buildNumber) ?? 0;
      if (build <= 0) {
        // A build number that will not parse says nothing about whether this
        // app is current, so it cannot be grounds for locking the user out.
        debugPrint('AppVersionGate: unreadable build "${info.buildNumber}".');
        return AppVersionStatus.ok;
      }

      // Bounded, because this runs before the first frame. A slow network must
      // cost a moment of splash, not an app that appears to hang — and the
      // timeout lands in the catch below, which lets the user through.
      final Map<String, dynamic>? config =
          await (source ?? chooseSource()).read().timeout(const Duration(seconds: 5));
      return decide(
        build: build,
        config: config,
        isIos: !kIsWeb && Platform.isIOS,
      );
    } catch (e) {
      debugPrint('AppVersionGate: check failed, letting the app through: $e');
      return AppVersionStatus.ok;
    }
  }

  /// Where the minimum is read: S1, which serves the four keys [decide] reads
  /// (`backend/core/src/app-version.ts`). A test hands [client] to answer S1
  /// through the source the launch builds.
  static AppVersionSource chooseSource({http.Client? client}) =>
      ApiAppVersionSource(ApiClient.fromEnvironment(client: client));

  /// The decision itself, separated from the IO so it can be tested directly.
  ///
  /// Everything that could plausibly be wrong about the configuration document
  /// — absent, empty, a minimum stored as a string, as nonsense, as zero, or
  /// naming the other platform — resolves to [AppVersionStatus.ok]. Locking a
  /// user out is the one outcome that cannot be undone remotely, so it happens
  /// only on an unambiguous instruction.
  @visibleForTesting
  static AppVersionStatus decide({
    required int build,
    required Map<String, dynamic>? config,
    required bool isIos,
  }) {
    if (config == null) return AppVersionStatus.ok;

    final Object? raw = config[isIos ? _iosField : _androidField];
    // Accepts a string too: a minimum typed in by hand can land as one, and
    // refusing it would silently disable the gate.
    final int? minimum = raw is int ? raw : int.tryParse('$raw');
    if (minimum == null || minimum <= 0) return AppVersionStatus.ok;
    if (build >= minimum) return AppVersionStatus.ok;

    final Object? url = config[isIos ? _iosUrlField : _androidUrlField] ??
        config[_legacyUrlField];
    return AppVersionStatus.outdated(
      currentBuild: build,
      minimumBuild: minimum,
      updateUrl: url is String && url.isNotEmpty ? url : null,
    );
  }
}

/// Result of [AppVersionGate.check].
class AppVersionStatus {
  const AppVersionStatus._({
    required this.mustUpdate,
    this.noApiAddress = false,
    this.currentBuild,
    this.minimumBuild,
    this.updateUrl,
  });

  static const AppVersionStatus ok =
      AppVersionStatus._(mustUpdate: false);

  /// A build with no `API_URL`: see [AppVersionGate.startLaunchCheck]. It
  /// blocks like an outdated build (the person's way out is the same, the
  /// store's build) and says why in its own words.
  static const AppVersionStatus unconfigured =
      AppVersionStatus._(mustUpdate: true, noApiAddress: true);

  factory AppVersionStatus.outdated({
    required int currentBuild,
    required int minimumBuild,
    String? updateUrl,
  }) =>
      AppVersionStatus._(
        mustUpdate: true,
        currentBuild: currentBuild,
        minimumBuild: minimumBuild,
        updateUrl: updateUrl,
      );

  final bool mustUpdate;

  /// True only for [unconfigured]: this build was given no API address.
  final bool noApiAddress;
  final int? currentBuild;
  final int? minimumBuild;

  /// Store listing to send the user to. `null` when the config omits it, in
  /// which case the screen explains without offering a button that goes
  /// nowhere.
  final String? updateUrl;
}

/// Where [AppVersionGate.check] reads the minimum: the configuration
/// [AppVersionGate.decide] reads, or null when there is none.
abstract class AppVersionSource {
  Future<Map<String, dynamic>?> read();
}

/// S1, `GET /config/app-version`. Unsigned, even when a
/// session is stored: it names nobody, it is the one route an out-of-date build
/// must still reach, and a signed read would refresh a stale token first, inside
/// the launch's five seconds.
class ApiAppVersionSource implements AppVersionSource {
  const ApiAppVersionSource(this._client);

  final ApiClient _client;

  @override
  Future<Map<String, dynamic>?> read() => _client.getJson('/config/app-version');
}
