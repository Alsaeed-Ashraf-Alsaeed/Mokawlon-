// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PUSH ON iOS NEEDS A firebase_messaging THAT SETS ITSELF UP WHEN IT REGISTERS LATE (the owner, 15 Nov 2026, first-hand:
// «ios notifcations does not work»). The app runs the UIScene lifecycle (Info.plist's UIApplicationSceneManifest, with
// FlutterSceneDelegate) and registers its plugins in didInitializeImplicitFlutterEngine (AppDelegate.swift), which runs
// after UIApplicationDidFinishLaunchingNotification is posted. firebase_messaging 14.7.10 set itself up on that
// notification, so on iOS it never did: it never became the notification delegate, getInitialMessage never answered
// («Push initialisation timed out» at every launch), and on a simulator getToken failed, so no device was ever filed.
// Nothing failed loudly: everything waited. Its CHANGELOG puts the fix in 16.7.0 («register for APNs when UIScene plugins
// miss launch callbacks»); 16.7.1 was proven on a simulator, from the filed token to the tap that opens the chat.
//
// So, while the app runs that lifecycle, the lock must not resolve firebase_messaging below 16.7.0.
import 'dart:io' show File;

import 'package:flutter_test/flutter_test.dart';

const List<int> _firstThatSetsUpLate = <int>[16, 7, 0];

String _withoutComments(String xml) => xml.replaceAll(RegExp(r'<!--.*?-->', dotAll: true), '');

/// The version pubspec.lock resolves [package] at, read from that package's own block, or null when it has none.
String? _locked(String lock, String package) {
  final Match? head = RegExp('^  ${RegExp.escape(package)}:\$', multiLine: true).firstMatch(lock);
  if (head == null) return null;
  // The block is every line under the name that is indented deeper than it; the next package ends it.
  final Match? end = RegExp(r'^ {0,2}\S', multiLine: true).firstMatch(lock.substring(head.end + 1));
  final String block = end == null ? lock.substring(head.end) : lock.substring(head.end, head.end + 1 + end.start);
  return RegExp(r'^    version: "([^"]+)"$', multiLine: true).firstMatch(block)?.group(1);
}

/// [version]'s numbers, without a pre-release or build suffix: "16.7.1" is [16, 7, 1].
List<int>? _numbers(String version) {
  final List<String> parts = version.split(RegExp(r'[-+]')).first.split('.');
  final List<int?> numbers = parts.map(int.tryParse).toList();
  if (numbers.length != 3 || numbers.contains(null)) return null;
  return numbers.cast<int>();
}

/// Whether [a] is at least [b], number by number (so 16.10.0 is later than 16.7.0, though not as text).
bool _atLeast(List<int> a, List<int> b) {
  for (int i = 0; i < 3; i++) {
    if (a[i] != b[i]) return a[i] > b[i];
  }
  return true;
}

void main() {
  test('the control: the app runs the UIScene lifecycle and registers its plugins after launch', () {
    final String info = _withoutComments(File('ios/Runner/Info.plist').readAsStringSync());
    expect(info.contains('<key>UIApplicationSceneManifest</key>'), isTrue,
        reason: 'Info.plist declares no scene manifest; if the app left the UIScene lifecycle, rethink this test');
    expect(RegExp(r'<key>UISceneDelegateClassName</key>\s*<string>FlutterSceneDelegate</string>').hasMatch(info), isTrue,
        reason: 'the scene delegate is not FlutterSceneDelegate');
    final String delegate = File('ios/Runner/AppDelegate.swift').readAsStringSync();
    expect(
        RegExp(r'func didInitializeImplicitFlutterEngine\([^)]*\)\s*\{\s*GeneratedPluginRegistrant\.register\(')
            .hasMatch(delegate),
        isTrue,
        reason: 'AppDelegate.swift no longer registers the plugins in didInitializeImplicitFlutterEngine');
  });

  test('the lock resolves firebase_messaging at 16.7.0 or later, the first that sets itself up when it registers late', () {
    final String? version = _locked(File('pubspec.lock').readAsStringSync(), 'firebase_messaging');
    expect(version, isNotNull, reason: 'pubspec.lock resolves no firebase_messaging');
    final List<int>? numbers = _numbers(version!);
    expect(numbers, isNotNull, reason: "firebase_messaging's locked version «$version» is not three numbers");
    expect(_atLeast(numbers!, _firstThatSetsUpLate), isTrue,
        reason: 'firebase_messaging $version is older than 16.7.0: under the UIScene lifecycle it never becomes the '
            'notification delegate on iOS, so no banner with the app open, no tap, and no token on a simulator');
  });
}
