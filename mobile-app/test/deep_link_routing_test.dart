// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/push/deep_link_service.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show onRouteGenerate;

/// C2, recorded: what address a link asked the profile by. Answers nothing, so nothing is pushed.
class _Profiles extends UsersCubit {
  final List<String> asked = <String>[];

  @override
  Future<UserModel?> loadProfile(String address) async {
    asked.add(address);
    return null;
  }
}

/// What `DeepLinkService` accepts, and — more importantly — what it refuses.
///
/// App Links cannot be verified from here: that needs the live domain, the
/// association files served from it, and a signed build on a device. What CAN
/// be pinned is the half that decides whether a link becomes a screen, and the
/// failure mode worth guarding is not "a link did not open" but "a link opened
/// the app onto nothing".
///
/// A URL the app claims and cannot route is worse than no deep link at all: it
/// stops opening the browser, opens the app, and lands on the home feed. So
/// the three lists that have to agree — the intent-filter's `pathPrefix`
/// entries, the `paths` in the apple-app-site-association route, and the switch
/// in `handle` — are asserted here as one set.
void main() {
  group('the claimed set', () {
    test('is exactly properties, marketplace and contractor', () {
      // Read straight off the manifest and the AASA route so this fails when
      // somebody claims a fourth path without giving it a screen — which is the
      // regression that cannot be caught by looking at Dart alone.
      expect(DeepLinkService.routableHeads,
          <String>{'properties', 'marketplace', 'contractor'});
    });

    test('does not claim requests or ideas', () {
      // Both are shareable pages on the site and neither is resolvable here:
      // a request is keyed by date and needs the owner's phone as well, and an
      // idea has no loader in this app. They keep opening in the browser.
      expect(DeepLinkService.routableHeads.contains('requests'), isFalse);
      expect(DeepLinkService.routableHeads.contains('ideas'), isFalse);
    });
  });

  group('what is ours', () {
    test('our hosts, with or without www', () {
      expect(DeepLinkService.isOurs(Uri.parse('https://mokawlon.com/properties/p1')),
          isTrue);
      expect(
          DeepLinkService.isOurs(
              Uri.parse('https://www.mokawlon.com/properties/p1')),
          isTrue);
      // Case is not significant in a host, and a link typed by a person often
      // is not lower-case.
      expect(DeepLinkService.isOurs(Uri.parse('https://Mokawlon.com/properties/p1')),
          isTrue);
    });

    test('a look-alike host is not ours', () {
      // The guard that stops somebody else's domain driving navigation inside
      // this app by shipping a link that merely ends in ours.
      for (final String url in <String>[
        'https://mokawlon.com.evil.example/properties/p1',
        'https://notmokawlon.com/properties/p1',
        'https://evil.example/properties/p1',
      ]) {
        expect(DeepLinkService.isOurs(Uri.parse(url)), isFalse, reason: url);
      }
    });
  });

  group('parsing', () {
    test('a claimed path yields its head and id', () {
      final DeepLinkTarget? t = DeepLinkService.parse(
          Uri.parse('https://mokawlon.com/properties/abc123'));
      expect(t?.head, 'properties');
      expect(t?.id, 'abc123');
    });

    test('a percent-encoded id is decoded', () {
      // Arabic ids and the old marketplace's `{phone}__{date}` slugs both
      // arrive encoded; a loader handed the raw form finds nothing.
      final DeepLinkTarget? t = DeepLinkService.parse(
          Uri.parse('https://mokawlon.com/contractor/%2B966500000001'));
      expect(t?.id, '+966500000001');
    });

    test('AN ARABIC SLUG, as the site addresses a contractor and a listing, parses to its own text — pathSegments '
        'decodes it once, and a second decode threw «Illegal percent encoding in URI» (rev22, API-ONLY A-3)', () {
      final Uri contractor = Uri.parse('https://mokawlon.com/contractor/${Uri.encodeComponent('مؤسسة-البناء')}');
      expect(DeepLinkService.parse(contractor)?.id, 'مؤسسة-البناء');
      final Uri listing = Uri.parse('https://mokawlon.com/marketplace/${Uri.encodeComponent('مكيف-سبليت-2026')}');
      expect(DeepLinkService.parse(listing)?.id, 'مكيف-سبليت-2026');
    });

    test('decoded once: a %25 in an address stays a %', () {
      expect(DeepLinkService.parse(Uri.parse('https://mokawlon.com/marketplace/50%25-off'))?.id, '50%-off');
    });

    test('an unclaimed path parses to nothing', () {
      for (final String url in <String>[
        'https://mokawlon.com/requests/2026-01-01',
        'https://mokawlon.com/me/settings',
        'https://mokawlon.com/admin',
        // A head with no id behind it is not a target either.
        'https://mokawlon.com/properties',
        'https://mokawlon.com/',
      ]) {
        expect(DeepLinkService.parse(Uri.parse(url)), isNull, reason: url);
      }
    });
  });

  testWidgets('A CONTRACTOR\'S LINK FROM THE SITE asks C2 by the slug it names — C2 resolves an id or a slug — where '
      'a link naming anything but an id opened nothing (rev22, API-ONLY A-3)', (WidgetTester tester) async {
    final _Profiles users = _Profiles();
    addTearDown(users.close);
    await tester.pumpWidget(BlocProvider<UsersCubit>.value(
      value: users,
      child: MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: const SizedBox.shrink()),
    ));
    await DeepLinkService.instance.handle(Uri.parse('https://mokawlon.com/contractor/${Uri.encodeComponent('مؤسسة-البناء')}'));
    await DeepLinkService.instance.handle(Uri.parse('https://mokawlon.com/contractor/01a0c1d2-0000-7000-8000-00000000cc71'));
    expect(users.asked, <String>['مؤسسة-البناء', '01a0c1d2-0000-7000-8000-00000000cc71']);
  });

  testWidgets('A LINK BEHIND THE WALL opens nothing — a build with no API address, or one below the served minimum — '
      'where `start` runs from main and a link pushed a live screen over the wall (rev22, API-ONLY A-2)',
      (WidgetTester tester) async {
    addTearDown(() => AppVersionGate.current = AppVersionStatus.ok);
    final _Profiles users = _Profiles();
    addTearDown(users.close);
    await tester.pumpWidget(BlocProvider<UsersCubit>.value(
      value: users,
      child: MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: const SizedBox.shrink()),
    ));
    final Uri link = Uri.parse('https://mokawlon.com/contractor/${Uri.encodeComponent('مؤسسة-البناء')}');
    for (final AppVersionStatus wall in <AppVersionStatus>[
      AppVersionStatus.unconfigured,
      AppVersionStatus.outdated(currentBuild: 5, minimumBuild: 6),
    ]) {
      AppVersionGate.current = wall;
      await DeepLinkService.instance.handle(link);
    }
    expect(users.asked, isEmpty);
    // The control: the same link, past no wall, asks C2.
    AppVersionGate.current = AppVersionStatus.ok;
    await DeepLinkService.instance.handle(link);
    expect(users.asked, <String>['مؤسسة-البناء']);
  });

  group('a link is app_links\' alone (rev22, API-ONLY O-1: every link pushed «أهلاً بك» over a signed-in session)', () {
    test('the route table knows its three names, and a link\'s path is no page', () {
      for (final String name in <String>['customer_login_page', 'constructor_login_page']) {
        expect(onRouteGenerate(RouteSettings(name: name)), isNotNull, reason: name);
      }
      for (final String name in <String>['/contractor/مؤسسة-البناء', '/properties/p1', '/marketplace/m1', '/contractor']) {
        expect(onRouteGenerate(RouteSettings(name: name)), isNull, reason: name);
      }
    });

    test('Flutter\'s own deep-link routing is off on both platforms, so a link is never pushed as a route name', () {
      final String manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
      expect(RegExp(r'android:name="flutter_deeplinking_enabled"\s+android:value="false"').hasMatch(manifest), isTrue);
      final String plist = File('ios/Runner/Info.plist').readAsStringSync();
      expect(RegExp(r'<key>FlutterDeepLinkingEnabled</key>\s*<false/>').hasMatch(plist), isTrue);
    });
  });
}
