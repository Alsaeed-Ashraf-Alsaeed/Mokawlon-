// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// SMS SIGN-IN ON iOS NEEDS FIREBASE'S RETURN SCHEME (the owner, 15 Nov 2026, first-hand: «sms is not working on ios»).
// FirebaseAuth's verifyPhoneNumber starts by looking in Info.plist for a URL scheme it derives from the Firebase config, and
// sends nothing when it is not there: FirebaseAuth 10 raises, and firebase_auth's iOS plugin turns that into a failure with no
// code, which the app showed as its general «failed». Firebase takes the reversed CLIENT_ID when GoogleService-Info.plist has
// one and that one is registered, and otherwise «app-» + GOOGLE_APP_ID with each ':' made '-' (FIRPhoneAuthProvider.m,
// initWithAuth:). The second is enough either way, so that is the one held here, read from the file Firebase reads.
//
// The values are read and never printed: each failure says what is wrong, not the id.
import 'dart:io' show File;

import 'package:flutter_test/flutter_test.dart';

String _withoutComments(String xml) => xml.replaceAll(RegExp(r'<!--.*?-->', dotAll: true), '');

String? _stringUnder(String plist, String key) =>
    RegExp('<key>${RegExp.escape(key)}</key>\\s*<string>([^<]*)</string>').firstMatch(plist)?.group(1)?.trim();

/// The text inside the `<array>` that follows [key], nested arrays and all, or null when [key] has none.
String? _arrayUnder(String plist, String key) {
  final Match? head = RegExp('<key>${RegExp.escape(key)}</key>\\s*<array>').firstMatch(plist);
  if (head == null) return null;
  int depth = 1;
  for (final Match tag in RegExp(r'<(/?)array>').allMatches(plist, head.end)) {
    depth += tag.group(1)!.isEmpty ? 1 : -1;
    if (depth == 0) return plist.substring(head.end, tag.start);
  }
  return null;
}

void main() {
  final String firebase = _withoutComments(File('ios/Runner/GoogleService-Info.plist').readAsStringSync());
  final String info = _withoutComments(File('ios/Runner/Info.plist').readAsStringSync());
  final String? appId = _stringUnder(firebase, 'GOOGLE_APP_ID');

  /// Every scheme in a CFBundleURLSchemes list under CFBundleURLTypes, and nowhere else.
  List<String> registeredSchemes() {
    final String? types = _arrayUnder(info, 'CFBundleURLTypes');
    if (types == null) return <String>[];
    return <String>[
      for (final Match list in RegExp(r'<key>CFBundleURLSchemes</key>\s*<array>(.*?)</array>', dotAll: true).allMatches(types))
        for (final Match s in RegExp(r'<string>([^<]*)</string>').allMatches(list.group(1)!)) s.group(1)!.trim(),
    ];
  }

  test('the control: the Firebase config names an iOS app', () {
    expect(appId != null && RegExp(r'^\d+:\d+:ios:[0-9a-f]+$').hasMatch(appId), isTrue,
        reason: 'GoogleService-Info.plist has no GOOGLE_APP_ID of an iOS app');
  });

  test("Info.plist registers the scheme Firebase derives from that app, under CFBundleURLTypes", () {
    final String expected = 'app-${(appId ?? '').replaceAll(':', '-')}';
    expect(registeredSchemes().contains(expected), isTrue,
        reason: 'CFBundleURLTypes does not register «app-» + GOOGLE_APP_ID (each «:» made «-»): '
            'FirebaseAuth sends no SMS code on iOS without it');
  });

  test('the control: these are the files the build ships', () {
    final String project = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
    // \b: not the RunnerTests target's GENERATE_INFOPLIST_FILE = YES.
    final List<String> plists = RegExp(r'\bINFOPLIST_FILE = ([^;]+);')
        .allMatches(project)
        .map((Match m) => m.group(1)!.replaceAll('"', '').trim())
        .toList();
    expect(plists, isNotEmpty, reason: 'the setting is found');
    expect(plists.toSet(), <String>{'Runner/Info.plist'}, reason: 'a configuration builds from another Info.plist');
    // In the Resources build phase itself: the same words also sit on the file's PBXBuildFile entry.
    final Match? resources =
        RegExp(r'/\* Begin PBXResourcesBuildPhase section \*/(.*?)/\* End PBXResourcesBuildPhase section \*/', dotAll: true)
            .firstMatch(project);
    expect(resources, isNotNull, reason: 'the Resources build phase is found');
    expect(resources!.group(1)!.contains('/* GoogleService-Info.plist in Resources */'), isTrue,
        reason: 'GoogleService-Info.plist is not bundled, so Firebase would not read this file');
  });
}
