// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE APP DOES NOT TURN WITH THE PHONE (the owner, 15 Nov 2026, first-hand: «the app should be working vertical only as now if
// the phone roated the app is rotattwd too and not good make it better the app should not rotate at all»). Three layers, each
// held here: Android's manifest (every activity portrait, before any Dart runs), iOS's Info.plist (Portrait alone, on an
// iPhone-only target), and the Dart call main() makes for every screen after that.
import 'dart:io' show File;

import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/portrait_only.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Dart: the app asks for upright alone', () {
    test('holdAppUpright() sends portraitUp, and nothing else', () async {
      final List<MethodCall> calls = <MethodCall>[];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform,
          (MethodCall call) async {
        calls.add(call);
        return null;
      });
      addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null));
      await holdAppUpright();
      final List<MethodCall> sent =
          calls.where((MethodCall c) => c.method == 'SystemChrome.setPreferredOrientations').toList();
      expect(sent, hasLength(1), reason: 'the orientation was not asked for');
      expect(sent.single.arguments, <String>['DeviceOrientation.portraitUp']);
    });

    test('main() holds the app upright before it runs the app', () {
      final String src = File('lib/main.dart').readAsStringSync();
      final int start = src.indexOf('void main() async {');
      expect(start, isNot(-1), reason: 'main() moved: find it again');
      final int hold = src.indexOf('holdAppUpright()', start);
      final int run = src.indexOf('runApp(', start);
      expect(hold, isNot(-1), reason: 'main() no longer holds the app upright');
      expect(run, isNot(-1), reason: 'the control: runApp is found');
      expect(hold, lessThan(run), reason: 'the app runs before it is held upright');
    });
  });

  group('Android: every activity is portrait before any Dart runs', () {
    final String manifest = File('android/app/src/main/AndroidManifest.xml')
        .readAsStringSync()
        .replaceAll(RegExp(r'<!--.*?-->', dotAll: true), '');
    final List<String> activities = RegExp(r'<activity(?:-alias)?\b[^>]*>', dotAll: true)
        .allMatches(manifest)
        .map((Match m) => m.group(0)!)
        .toList();

    test('the manifest has its activity (the control)', () {
      expect(activities.any((String a) => a.contains('android:name=".MainActivity"')), isTrue);
    });

    test('each one says android:screenOrientation="portrait"', () {
      for (final String a in activities) {
        expect(a, contains('android:screenOrientation="portrait"'), reason: 'this activity turns with the phone: $a');
      }
    });
  });

  group('iOS: Portrait alone, on an iPhone-only target', () {
    final String plist = File('ios/Runner/Info.plist').readAsStringSync();

    List<String>? orientationsUnder(String key) {
      final Match? m =
          RegExp('<key>${RegExp.escape(key)}</key>\\s*<array>(.*?)</array>', dotAll: true).firstMatch(plist);
      if (m == null) return null;
      return RegExp(r'<string>(.*?)</string>').allMatches(m.group(1)!).map((Match s) => s.group(1)!.trim()).toList();
    }

    test('UISupportedInterfaceOrientations is Portrait and nothing else', () {
      expect(orientationsUnder('UISupportedInterfaceOrientations'), <String>['UIInterfaceOrientationPortrait']);
    });

    test('no iPad list, or one that is Portrait alone', () {
      final List<String>? ipad = orientationsUnder('UISupportedInterfaceOrientations~ipad');
      expect(ipad == null || listEquals(ipad, <String>['UIInterfaceOrientationPortrait']), isTrue,
          reason: 'the iPad list lets the app turn: $ipad');
    });

    test('the app is built for the iPhone alone (an iPad build must turn, for multitasking)', () {
      final String project = File('ios/Runner.xcodeproj/project.pbxproj').readAsStringSync();
      final List<String> families = RegExp(r'TARGETED_DEVICE_FAMILY = ([^;]+);')
          .allMatches(project)
          .map((Match m) => m.group(1)!.replaceAll('"', '').trim())
          .toList();
      expect(families, isNotEmpty, reason: 'the control: the setting is found');
      expect(families.toSet(), <String>{'1'});
    });
  });
}
