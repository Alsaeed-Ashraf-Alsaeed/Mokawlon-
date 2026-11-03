import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';

/// Tests for الإعلانات الممولة.
///
/// Two things are being pinned here, and they are not the same kind of thing.
///
/// The first is the usual one for this data layer: deserialization is the app's
/// blast radius, because these models are built inside `.map()` over a Firestore
/// page and one field of the wrong type takes down the whole strip rather than
/// one card.
///
/// The second is specific to this feature and matters more. An announcement is
/// the only content in the app shown to a user who did not go looking for it,
/// so `status` decides whether arbitrary text reaches the top of every home
/// screen. Every degradation path around it is asserted to fail *closed*.
void main() {
  Map<String, dynamic> raw({Map<String, dynamic> overrides = const {}}) {
    return <String, dynamic>{
      'title': 'مقاول تشطيبات',
      'details': 'تنفيذ تشطيبات فلل وشقق بالرياض',
      'kind': 'offering',
      'publisherPhone': '+966500000001',
      'publisherName': 'السعيد',
      'publisherImageUrl': '',
      'contactPhone': '',
      'location': 'الرياض',
      'services': <String>['تشطيب'],
      'price': '5000',
      'images': <String>[],
      'date': '2026-08-31 10:00:00.000000',
      'expiresAt': '2999-01-01 00:00:00.000000',
      'status': 'approved',
      'isActive': true,
      ...overrides,
    };
  }

  group('SponsoredAd deserialization', () {
    test('reads a fully populated document', () {
      final SponsoredAd ad = SponsoredAd.fromJson(raw(), id: 'abc');

      expect(ad.id, 'abc');
      expect(ad.title, 'مقاول تشطيبات');
      expect(ad.kind, SponsoredAdKind.offering);
      expect(ad.status, SponsoredAdStatus.approved);
      expect(ad.services, <String>['تشطيب']);
      expect(ad.isActive, isTrue);
    });

    test('the id comes from the snapshot, never from the data', () {
      // It is the document's name and is not stored inside it. A model that
      // read it from the map would carry an empty id and every action keyed by
      // it — approve, delete, count a view — would target nothing.
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'id': 'wrong'}), id: 'real');
      expect(ad.id, 'real');
    });

    test('tolerates a numeric price, which production documents hold', () {
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'price': 5000}), id: 'a');
      expect(ad.price, '5000');
      expect(ad.numericPrice, 5000);
    });

    test('tolerates missing fields', () {
      final SponsoredAd ad =
          SponsoredAd.fromJson(<String, dynamic>{}, id: 'a');
      expect(ad.title, '');
      expect(ad.services, isEmpty);
      expect(ad.images, isEmpty);
      expect(ad.views, 0);
    });

    test('drops empty entries out of services and images', () {
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {
          'services': <dynamic>['تشطيب', '', null, 7],
          'images': <dynamic>['https://a', '', null],
        }),
        id: 'a',
      );
      // `7` stringifies to '7' by `asString`, which is the documented
      // behaviour; what must not survive is a blank rendering as an empty chip.
      expect(ad.services, isNot(contains('')));
      expect(ad.images, <String>['https://a']);
    });

    test('caps images at the ceiling the UI lays out', () {
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {
          'images': <String>['1', '2', '3', '4', '5', '6'],
        }),
        id: 'a',
      );
      expect(ad.images.length, kMaxAdImages);
    });

    test('an absent isActive reads as running', () {
      final Map<String, dynamic> data = raw()..remove('isActive');
      expect(SponsoredAd.fromJson(data, id: 'a').isActive, isTrue);
    });
  });

  group('status degrades closed', () {
    test('an unknown status reads as pending, not approved', () {
      // The direction matters. Guessing wrong the other way puts unreviewed
      // content on the home screen of every install running an older build.
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'status': 'featured'}), id: 'a');
      expect(ad.status, SponsoredAdStatus.pending);
      expect(ad.isLive, isFalse);
    });

    test('a missing status reads as pending', () {
      final Map<String, dynamic> data = raw()..remove('status');
      expect(SponsoredAd.fromJson(data, id: 'a').status,
          SponsoredAdStatus.pending);
    });

    test('an unknown kind degrades to offering rather than throwing', () {
      // Opposite direction to `status`, deliberately: a mislabelled direction
      // is a cosmetic error, an unreviewed ad is not.
      expect(
        SponsoredAd.fromJson(raw(overrides: {'kind': 'barter'}), id: 'a').kind,
        SponsoredAdKind.offering,
      );
    });
  });

  group('isLive', () {
    test('needs the admin, the author and the clock to all agree', () {
      expect(SponsoredAd.fromJson(raw(), id: 'a').isLive, isTrue);

      expect(
        SponsoredAd.fromJson(raw(overrides: {'status': 'pending'}), id: 'a')
            .isLive,
        isFalse,
        reason: 'not reviewed yet',
      );
      expect(
        SponsoredAd.fromJson(raw(overrides: {'status': 'rejected'}), id: 'a')
            .isLive,
        isFalse,
        reason: 'refused',
      );
      expect(
        SponsoredAd.fromJson(raw(overrides: {'isActive': false}), id: 'a')
            .isLive,
        isFalse,
        reason: 'paused by its author',
      );
      expect(
        SponsoredAd.fromJson(
          raw(overrides: {'expiresAt': '2000-01-01 00:00:00.000000'}),
          id: 'a',
        ).isLive,
        isFalse,
        reason: 'out of time',
      );
    });

    test('an ad with no expiry never expires', () {
      // Every document written before the field existed reads this way, and
      // erring towards not-expiring is what stops the strip silently emptying.
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'expiresAt': ''}), id: 'a');
      expect(ad.isExpired, isFalse);
      expect(ad.isLive, isTrue);
      expect(ad.daysRemaining, isNull);
    });

    test('a malformed expiry cannot throw', () {
      // `isExpired` compares strings rather than parsing, precisely so a
      // corrupt value degrades instead of taking down the strip it is in.
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'expiresAt': 'yesterday'}),
              id: 'a');
      expect(() => ad.isExpired, returnsNormally);
      expect(() => ad.daysRemaining, returnsNormally);
      expect(ad.daysRemaining, isNull);
    });

    test('daysRemaining rounds up, so a live ad never reads as zero days', () {
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {
          'expiresAt':
              DateTime.now().add(const Duration(hours: 6)).toString(),
        }),
        id: 'a',
      );
      expect(ad.daysRemaining, 1);
    });
  });

  group('toJson', () {
    test('never writes the fields somebody else owns', () {
      // A non-merging write of this map is what would erase an admin's decision
      // or reset a view count, and `firestore.rules` refuses exactly that —
      // so the failure would arrive as a publish that stopped working.
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {
          'views': 42,
          'reviewNote': 'مرفوض',
          'reviewedAt': 'x',
          'reviewedBy': '+966559020008',
        }),
        id: 'a',
      );
      final Map<String, dynamic> json = ad.toJson();

      expect(json.containsKey('views'), isFalse);
      expect(json.containsKey('reviewNote'), isFalse);
      expect(json.containsKey('reviewedAt'), isFalse);
      expect(json.containsKey('reviewedBy'), isFalse);
      expect(json.containsKey('id'), isFalse);
    });

    test('round-trips the fields the author does own', () {
      final SponsoredAd ad = SponsoredAd.fromJson(raw(), id: 'a');
      final SponsoredAd back = SponsoredAd.fromJson(ad.toJson(), id: 'a');

      expect(back.title, ad.title);
      expect(back.details, ad.details);
      expect(back.kind, ad.kind);
      expect(back.services, ad.services);
      expect(back.location, ad.location);
      expect(back.expiresAt, ad.expiresAt);
    });
  });

  group('contact and search', () {
    test('the typed contact only: with none given there is nothing to call — never the publisher\'s phone (owner, BC)', () {
      final SponsoredAd ad = SponsoredAd.fromJson(raw(), id: 'a');
      expect(ad.callablePhone, '');
    });

    test('prefers an explicitly stated business number', () {
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {'contactPhone': '+966511111111'}),
        id: 'a',
      );
      expect(ad.callablePhone, '+966511111111');
    });

    test('search folds Arabic, so a misspelling still finds the ad', () {
      final SponsoredAd ad = SponsoredAd.fromJson(
        raw(overrides: {'details': 'مقاول كهربائي معتمد'}),
        id: 'a',
      );
      expect(ad.matchesQuery('كهربايي'), isTrue);
      expect(ad.matchesQuery(''), isTrue, reason: 'a cleared box shows all');
      expect(ad.matchesQuery('سباكة'), isFalse);
    });

    test('a price that is words sorts as unknown rather than as free', () {
      final SponsoredAd ad =
          SponsoredAd.fromJson(raw(overrides: {'price': 'حسب الاتفاق'}),
              id: 'a');
      expect(ad.hasPrice, isTrue);
      expect(ad.numericPrice, isNull);
    });
  });

  group('SponsoredAdFilter', () {
    test('each filter admits exactly its own status', () {
      expect(SponsoredAdFilter.all.matches(SponsoredAdStatus.rejected), isTrue);
      expect(
          SponsoredAdFilter.pending.matches(SponsoredAdStatus.pending), isTrue);
      expect(SponsoredAdFilter.pending.matches(SponsoredAdStatus.approved),
          isFalse);
      expect(SponsoredAdFilter.approved.matches(SponsoredAdStatus.approved),
          isTrue);
      expect(SponsoredAdFilter.rejected.matches(SponsoredAdStatus.rejected),
          isTrue);
    });
  });
}
