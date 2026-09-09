// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/push/deep_link_service.dart';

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
}
