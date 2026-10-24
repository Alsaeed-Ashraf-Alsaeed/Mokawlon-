import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:real_state/data/web_services/users_firestore/app_version_gate.dart';

AppVersionStatus decide(int build, Map<String, dynamic>? config,
        {bool isIos = false}) =>
    AppVersionGate.decide(build: build, config: config, isIos: isIos);

/// A source that accepted the request and never answers.
class _Silent implements AppVersionSource {
  @override
  Future<Map<String, dynamic>?> read() =>
      Completer<Map<String, dynamic>?>().future;
}

void main() {
  group('AppVersionGate blocks only on a clear instruction', () {
    test('an older build than the minimum is blocked', () {
      final AppVersionStatus s = decide(19, <String, dynamic>{
        'minBuildAndroid': 25,
        'updateUrl': 'https://play.google.com/store/apps/details?id=x',
      });
      expect(s.mustUpdate, isTrue);
      expect(s.currentBuild, 19);
      expect(s.minimumBuild, 25);
      expect(s.updateUrl, contains('play.google.com'));
    });

    test('the minimum build itself is allowed through', () {
      expect(decide(25, <String, dynamic>{'minBuildAndroid': 25}).mustUpdate,
          isFalse);
      expect(decide(26, <String, dynamic>{'minBuildAndroid': 25}).mustUpdate,
          isFalse);
    });
  });

  group('every ambiguous configuration fails open', () {
    // Locking a user out is the one outcome that cannot be fixed remotely: a
    // phone that refuses to open cannot be shipped a correction. So anything
    // short of an unambiguous instruction has to let the app run.
    test('no configuration document at all', () {
      expect(decide(19, null).mustUpdate, isFalse);
    });

    test('an empty document', () {
      expect(decide(19, <String, dynamic>{}).mustUpdate, isFalse);
    });

    test('a minimum that is missing, zero, negative or nonsense', () {
      for (final Object? bad in <Object?>[null, 0, -5, 'soon', '', <int>[1]]) {
        expect(decide(19, <String, dynamic>{'minBuildAndroid': bad}).mustUpdate,
            isFalse,
            reason: 'minBuildAndroid=$bad must not lock anyone out');
      }
    });

    test('a minimum written for the other platform only', () {
      // An iOS release still in review must not block Android, and vice versa.
      expect(decide(19, <String, dynamic>{'minBuildIos': 25}).mustUpdate,
          isFalse);
      expect(
          decide(19, <String, dynamic>{'minBuildAndroid': 25}, isIos: true)
              .mustUpdate,
          isFalse);
    });
  });

  group('platforms are gated independently', () {
    final Map<String, dynamic> config = <String, dynamic>{
      'minBuildAndroid': 25,
      'minBuildIos': 30,
    };

    test('each platform reads its own minimum', () {
      expect(decide(27, config).mustUpdate, isFalse); // android: 27 >= 25
      expect(decide(27, config, isIos: true).mustUpdate, isTrue); // ios: 27 < 30
    });
  });

  group('the minimum may be stored as a string', () {
    test('a value typed into the console still gates', () {
      // The Firebase console writes numbers typed into a text field as strings;
      // ignoring them would silently disable the gate.
      final AppVersionStatus s =
          decide(19, <String, dynamic>{'minBuildAndroid': '25'});
      expect(s.mustUpdate, isTrue);
      expect(s.minimumBuild, 25);
    });
  });

  group('the update link is optional', () {
    test('a blocked build with no link still blocks, without a dead button',
        () {
      final AppVersionStatus s =
          decide(19, <String, dynamic>{'minBuildAndroid': 25});
      expect(s.mustUpdate, isTrue);
      expect(s.updateUrl, isNull);
    });

    test('an empty or non-string link is treated as absent', () {
      expect(
          decide(19, <String, dynamic>{'minBuildAndroid': 25, 'updateUrl': ''})
              .updateUrl,
          isNull);
      expect(
          decide(19, <String, dynamic>{'minBuildAndroid': 25, 'updateUrl': 7})
              .updateUrl,
          isNull);
    });
  });

  group('the store link is chosen per platform', () {
    // The bug this pins: one shared `updateUrl` holding a Google Play address,
    // so a blocked iPhone was sent to a store it cannot install from. It went
    // unnoticed because the gate had never fired in production.
    const Map<String, dynamic> both = <String, dynamic>{
      'minBuildAndroid': 25,
      'minBuildIos': 25,
      'updateUrlAndroid': 'https://play.google.com/store/apps/details?id=x',
      'updateUrlIos': 'https://apps.apple.com/app/id123',
    };

    test('android is sent to Play', () {
      expect(decide(19, both).updateUrl, contains('play.google.com'));
    });

    test('ios is sent to the App Store, not Play', () {
      final AppVersionStatus s = decide(19, both, isIos: true);
      expect(s.updateUrl, contains('apps.apple.com'));
      expect(s.updateUrl, isNot(contains('play.google.com')));
    });

    test('a config written before this existed still works', () {
      // `updateUrl` is the fallback, so nothing has to be migrated before the
      // gate can be armed.
      const Map<String, dynamic> legacy = <String, dynamic>{
        'minBuildAndroid': 25,
        'minBuildIos': 25,
        'updateUrl': 'https://play.google.com/store/apps/details?id=x',
      };
      expect(decide(19, legacy).updateUrl, contains('play.google.com'));
      expect(decide(19, legacy, isIos: true).updateUrl,
          contains('play.google.com'));
    });

    test('a per-platform link wins over the shared one', () {
      const Map<String, dynamic> mixed = <String, dynamic>{
        'minBuildIos': 25,
        'updateUrl': 'https://play.google.com/store/apps/details?id=x',
        'updateUrlIos': 'https://apps.apple.com/app/id123',
      };
      expect(decide(19, mixed, isIos: true).updateUrl,
          contains('apps.apple.com'));
    });
  });

  group('the launch verdict is readable outside the widget tree', () {
    test('defaults to ok so a reader before the check fails open', () {
      // `PushService` consults this to refuse a notification tap that would
      // otherwise push a screen over the update wall. Anything it reads before
      // `main` has run must let the user through, never block them.
      expect(AppVersionGate.current.mustUpdate, isFalse);
    });
  });

  group('the launch check is bounded', () {
    // The API build's client waits twenty seconds for an answer; the launch
    // waits five, then lets the build through like any other failure.
    testWidgets('a source that never answers lets the build through after five seconds',
        (WidgetTester tester) async {
      AppVersionStatus? status;
      unawaited(AppVersionGate.check(
        source: _Silent(),
        packageInfo: PackageInfo(
            appName: 'مقاولون',
            packageName: 'com.mokawlon78.real_state',
            version: '1.0.0',
            buildNumber: '5'),
      ).then((AppVersionStatus s) => status = s));
      await tester.pump(const Duration(seconds: 4));
      expect(status, isNull, reason: 'still inside the bound');
      await tester.pump(const Duration(seconds: 2));
      expect(status?.mustUpdate, isFalse);
    });
  });
}
