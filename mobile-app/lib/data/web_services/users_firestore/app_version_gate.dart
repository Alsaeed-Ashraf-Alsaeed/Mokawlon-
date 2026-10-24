// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io' show Platform;

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:package_info_plus/package_info_plus.dart';

import '../../api/api_client.dart';
import '../../api/api_config.dart';

/// Whether this build is still one the backend serves.
///
/// ## Why this exists
///
/// Firestore rules reach every client the instant they are deployed; an app
/// update reaches people over days. So the release that starts requiring a
/// signed-in session cannot be assumed to be on anyone's phone, and the users
/// still on an older build would find every write denied — with no error and no
/// explanation, because reads stay open. The app would look fine and quietly
/// refuse to save anything.
///
/// This is how such a build is told to update instead of silently breaking.
///
/// ## Failing open is the point
///
/// Every failure path here returns [AppVersionStatus.ok]. A gate that blocked
/// on a Firestore hiccup, an offline start, a malformed document or a missing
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

  /// Where the minimum is read. On a build that names an API, S1: that build
  /// has no Firebase session, and S1 serves the four keys [decide] reads
  /// (`backend/core/src/app-version.ts`). Firestore's document otherwise. A
  /// test hands [client] to answer S1 through the source the launch builds.
  static AppVersionSource chooseSource({http.Client? client}) => ApiConfig.enabled
      ? ApiAppVersionSource(ApiClient.fromEnvironment(client: client))
      : const FirestoreAppVersionSource();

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
    // Accepts a string too: a minimum typed into the Firebase console lands as
    // one, and refusing it would silently disable the gate.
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
    this.currentBuild,
    this.minimumBuild,
    this.updateUrl,
  });

  static const AppVersionStatus ok =
      AppVersionStatus._(mustUpdate: false);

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

/// Firestore's `config/appVersion`, the Firestore build's.
class FirestoreAppVersionSource implements AppVersionSource {
  const FirestoreAppVersionSource([this._firestore]);

  final FirebaseFirestore? _firestore;

  @override
  Future<Map<String, dynamic>?> read() async {
    final DocumentSnapshot<Map<String, dynamic>> snap =
        await (_firestore ?? FirebaseFirestore.instance).collection('config').doc('appVersion').get();
    return snap.exists ? snap.data() : null;
  }
}

/// S1, `GET /config/app-version`, the API build's. Unsigned, even when a
/// session is stored: it names nobody, it is the one route an out-of-date build
/// must still reach, and a signed read would refresh a stale token first, inside
/// the launch's five seconds.
class ApiAppVersionSource implements AppVersionSource {
  const ApiAppVersionSource(this._client);

  final ApiClient _client;

  @override
  Future<Map<String, dynamic>?> read() => _client.getJson('/config/app-version');
}
