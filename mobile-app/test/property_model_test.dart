import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/places.dart';
import 'package:real_state/data/properties/property_schema.dart';

/// Tests for قسم العقارات — the model half.
///
/// Same two stakes as the sponsored-ads tests, plus a third. Deserialization
/// is the blast radius (one wrong-typed field inside `.map()` takes down a
/// board, not a card). `status` decides whether arbitrary text reaches public
/// surfaces, so every degradation path around it must fail *closed*. And this
/// model additionally carries the REGA compliance surface — the licence
/// expiry retires a listing, and that check erring open would keep a lapsed
/// advertisement public, which is the legal failure mode.
void main() {
  Map<String, dynamic> raw({Map<String, dynamic> overrides = const {}}) {
    return <String, dynamic>{
      'title': 'شقة 3 غرف حي النرجس',
      'description': 'شقة جديدة بدور أول مع مصعد وموقف خاص',
      'ownerPhone': '+966500000001',
      'ownerName': 'السعيد',
      'ownerImageUrl': '',
      'contactPhone': '',
      'advertiserRole': 'owner',
      'propertyType': 'apartment',
      'offerType': 'sale',
      'offerGroup': 'sale',
      'region': 'منطقة الرياض',
      'city': 'الرياض',
      'district': 'النرجس',
      'lat': 24.83,
      'lng': 46.65,
      'locationUrl': '',
      'nationalAddress': '',
      'area': 180,
      'price': 850000,
      'priceNegotiable': true,
      'images': <String>['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'],
      'specs': <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد'},
      'adLicenseNumber': '7200012345',
      'adLicenseExpiry': '2999-01-01 00:00:00.000000',
      'falLicenseNumber': '',
      'extraLicenseNumber': '',
      'hasDisputes': false,
      'rightsNotes': '',
      'date': '2026-08-31 10:00:00.000000',
      'expiresAt': '2999-01-01 00:00:00.000000',
      'status': 'approved',
      'dealStatus': 'available',
      'isActive': true,
      ...overrides,
    };
  }

  group('Property deserialization', () {
    test('reads a fully populated document', () {
      final Property p = Property.fromJson(raw(), id: 'p1');
      expect(p.id, 'p1');
      expect(p.title, 'شقة 3 غرف حي النرجس');
      expect(p.propertyType, 'apartment');
      expect(p.typeLabel, 'شقة');
      expect(p.group, PropertyGroup.residential);
      expect(p.offerType, PropertyOfferType.sale);
      expect(p.offerGroup, PropertyOfferGroup.sale);
      expect(p.status, PropertyStatus.approved);
      expect(p.specs['rooms'], 3);
      expect(p.lat, closeTo(24.83, 0.001));
      expect(p.isLive, isTrue);
    });

    test('an unknown offerType falls back to the stored group, not to sale', () {
      // The seeded listings were written with `offerType: 'rent'`, which is
      // not a member of the catalogue — the rent types are yearlyRent /
      // monthlyRent / dailyRent / investment / keyMoney. Because `offerGroup`
      // is derived from the type, the old `sale` fallback put those listings
      // in the للبيع tab wearing a للبيع chip, while the query that fetched
      // them had filtered on `offerGroup == rent`.
      final Property rent = Property.fromJson(
        raw(overrides: <String, dynamic>{'offerType': 'rent', 'offerGroup': 'rent'}),
        id: 'p',
      );
      expect(rent.offerGroup, PropertyOfferGroup.rent);
      expect(rent.offerType.group, PropertyOfferGroup.rent);

      final Property wanted = Property.fromJson(
        raw(overrides: <String, dynamic>{'offerType': 'wat', 'offerGroup': 'wanted'}),
        id: 'p',
      );
      expect(wanted.offerGroup, PropertyOfferGroup.wanted);

      // A type the catalogue knows still wins over the stored group.
      final Property known = Property.fromJson(
        raw(overrides: <String, dynamic>{'offerType': 'monthlyRent', 'offerGroup': 'sale'}),
        id: 'p',
      );
      expect(known.offerType, PropertyOfferType.monthlyRent);

      // Neither field usable: still a total function.
      final Property junk = Property.fromJson(
        raw(overrides: <String, dynamic>{'offerType': 'x', 'offerGroup': 'y'}),
        id: 'p',
      );
      expect(junk.offerType, PropertyOfferType.sale);
    });

    test('the id comes from the snapshot, never from the data', () {
      final Property p =
          Property.fromJson(raw(overrides: {'id': 'wrong'}), id: 'real');
      expect(p.id, 'real');
    });

    test('tolerates missing fields without throwing', () {
      final Property p = Property.fromJson(<String, dynamic>{}, id: 'p1');
      expect(p.title, '');
      expect(p.status, PropertyStatus.pending);
      expect(p.images, isEmpty);
      expect(p.specs, isEmpty);
      expect(p.lat, isNull);
      expect(p.area, 0);
    });

    test('tolerates a string price and area, which loose writers produce', () {
      final Property p = Property.fromJson(
          raw(overrides: {'price': '850000', 'area': '180'}),
          id: 'p1');
      expect(p.price, 850000);
      expect(p.area, 180);
    });

    test('an unknown status degrades to pending — closed, never approved', () {
      final Property p =
          Property.fromJson(raw(overrides: {'status': 'shiny'}), id: 'p1');
      expect(p.status, PropertyStatus.pending);
      expect(p.isLive, isFalse);
    });

    test('an unknown propertyType keeps its raw key and a generic label', () {
      final Property p = Property.fromJson(
          raw(overrides: {'propertyType': 'spaceStation'}), id: 'p1');
      expect(p.propertyType, 'spaceStation');
      expect(p.typeSpec, isNull);
      expect(p.typeLabel, 'عقار');
    });

    test('a corrupt specs value survives deserialization', () {
      final Property p = Property.fromJson(
          raw(overrides: {'specs': 'not a map'}), id: 'p1');
      expect(p.specs, isEmpty);
    });

    test('images are capped at the ceiling on every construction path', () {
      final Property p = Property.fromJson(
          raw(overrides: {
            'images': List<String>.generate(20, (int i) => 'https://x/$i.webp'),
          }),
          id: 'p1');
      expect(p.images.length, kMaxPropertyImages);
    });

    test('a hostile locationUrl is dropped at the parse boundary', () {
      final Property p = Property.fromJson(
          raw(overrides: {'locationUrl': 'https://evil.example.com/track'}),
          id: 'p1');
      expect(p.locationUrl, '');
    });
  });

  group('liveness — every gate must hold at once', () {
    test('approved + active + licensed + in date is live', () {
      expect(Property.fromJson(raw(), id: 'p').isLive, isTrue);
    });

    test('pending is never live', () {
      expect(
          Property.fromJson(raw(overrides: {'status': 'pending'}), id: 'p')
              .isLive,
          isFalse);
    });

    test('the author pause switch takes it down', () {
      expect(
          Property.fromJson(raw(overrides: {'isActive': false}), id: 'p')
              .isLive,
          isFalse);
    });

    test('a closed deal takes it down', () {
      expect(
          Property.fromJson(raw(overrides: {'dealStatus': 'closed'}), id: 'p')
              .isLive,
          isFalse);
      // Reserved stays visible — a reservation falls through often enough
      // that hiding the listing would punish honesty.
      expect(
          Property.fromJson(raw(overrides: {'dealStatus': 'reserved'}), id: 'p')
              .isLive,
          isTrue);
    });

    test('a lapsed listing run takes it down', () {
      expect(
          Property.fromJson(
                  raw(overrides: {'expiresAt': '2020-01-01 00:00:00.000000'}),
                  id: 'p')
              .isLive,
          isFalse);
    });

    test('a lapsed REGA licence takes it down — the regulation, not taste', () {
      expect(
          Property.fromJson(
                  raw(overrides: {
                    'adLicenseExpiry': '2020-01-01 00:00:00.000000'
                  }),
                  id: 'p')
              .isLive,
          isFalse);
    });

    test('an unreadable licence expiry fails CLOSED, unlike expiresAt', () {
      // expiresAt errs open (legacy documents must not vanish); the licence
      // errs closed (an unproven licence is no licence).
      expect(
          Property.fromJson(raw(overrides: {'adLicenseExpiry': 'garbage'}),
                  id: 'p')
              .isLive,
          isFalse);
      expect(
          Property.fromJson(raw(overrides: {'adLicenseExpiry': ''}), id: 'p')
              .isLive,
          isFalse);
    });

    test('wanted posts carry no licence and stay live without one', () {
      final Property p = Property.fromJson(
          raw(overrides: {
            'offerType': 'wantedBuy',
            'offerGroup': 'wanted',
            'adLicenseNumber': '',
            'adLicenseExpiry': '',
            'images': <String>[],
          }),
          id: 'p');
      expect(p.offerGroup, PropertyOfferGroup.wanted);
      expect(p.isLicenceExpired, isFalse);
      expect(p.isLive, isTrue);
    });
  });

  group('placeTags — the region filter', () {
    test('a city carries itself and the region it sits in', () {
      // `الطريف` is a listed district of الدرعية, so all three rungs ride the
      // one array — which is what lets a single `array-contains` answer a
      // region, a city or a حي at the same cost.
      final Property p = Property.fromJson(
          raw(overrides: {'city': 'الدرعية', 'district': 'الطريف'}), id: 'p');
      expect(p.placeTags,
          <String>['الدرعية', 'الرياض', 'd:الدرعية:الطريف']);
    });

    test('a region carries only itself — the widening is ONE-WAY', () {
      // The opposite direction would make every city filter return its whole
      // region, which is the opposite complaint. The حي tag rides along and
      // widens nothing: it can only ever be matched by a filter that named
      // that exact district of that exact city.
      final Property p = Property.fromJson(
          raw(overrides: {'city': 'الرياض'}), id: 'p');
      expect(p.placeTags, <String>['الرياض', 'd:الرياض:النرجس']);
    });

    test('the district tag is qualified by its city', () {
      // حي الرياض is a real district of الجبيل. Unqualified, it would be
      // returned by every search for the capital — which is why the tag
      // carries the city it belongs to and a `d:` prefix that cannot be
      // mistaken for a place name.
      final Property p = Property.fromJson(
          raw(overrides: {'city': 'الجبيل', 'district': 'الرياض'}), id: 'p');
      expect(p.placeTags, isNot(contains('الرياض')));
      expect(p.placeTags, contains('d:الجبيل:الرياض'));
    });

    test('a district the vocabulary does not list is not tagged', () {
      // Otherwise an edit whose city changed leaves a tag no picker can
      // produce and no filter will ever return — a listing filed under a
      // spelling that exists nowhere.
      final Property p = Property.fromJson(
          raw(overrides: {'city': 'جدة', 'district': 'النرجس'}), id: 'p');
      expect(p.placeTags, <String>['جدة', 'مكـة المكرمة']);
    });

    test('an unlisted or empty city degrades without throwing', () {
      expect(
          Property.fromJson(
                  raw(overrides: {'city': 'مدينة غير مدرجة'}), id: 'p')
              .placeTags,
          <String>['مدينة غير مدرجة']);
      expect(Property.fromJson(raw(overrides: {'city': ''}), id: 'p').placeTags,
          isEmpty);
    });

    test('toJson writes placeTags and a region derived from the city', () {
      // النرجس is not a district of أبها, so the fixture's حي drops out and the
      // array is the two-place shape.
      final Map<String, dynamic> json =
          Property.fromJson(raw(overrides: {'city': 'أبها'}), id: 'p').toJson();
      expect(json['placeTags'], <String>['أبها', 'عسير']);
      expect(json['region'], 'عسير');
    });

    test('a listing cannot file itself under a region it is not in', () {
      // The document is written from `city` alone — a hostile `region` in the
      // source data is discarded, and the rules pin `city in placeTags`.
      final Map<String, dynamic> json = Property.fromJson(
              raw(overrides: {'city': 'أبها', 'region': 'الرياض'}), id: 'p')
          .toJson();
      expect(json['region'], 'عسير');
      expect(json['placeTags'], isNot(contains('الرياض')));
    });

    test('placeTags never exceeds the three the rules allow', () {
      // `firestore.rules` caps the array at three and pins the third to a
      // district tag. A fourth entry would be refused at write time, silently,
      // by a rule this test is the early warning for.
      for (final String city in AllCities.places) {
        for (final String district in <String>['', ...Districts.of(city)]) {
          final Property p = Property.fromJson(
              raw(overrides: {'city': city, 'district': district}), id: 'p');
          expect(p.placeTags.length, lessThanOrEqualTo(3), reason: city);
          expect(p.placeTags.first, city, reason: city);
        }
      }
    });

    test('every region stays inside the array-contains + in ceiling', () {
      // The place clause costs ONE combination (array-contains is a single
      // value, not a disjunction) and the widest type group costs its key
      // count. Firestore caps the product at 30; this is the assertion that
      // speaks up the day a group grows instead of production erroring.
      final int widestGroup = PropertyGroup.values
          .map((PropertyGroup g) => typesInGroup(g).length)
          .reduce((int a, int b) => a > b ? a : b);
      expect(1 * widestGroup, lessThanOrEqualTo(30));
    });
  });

  group('derived values', () {
    test('price zero reads as على السوم', () {
      final Property p =
          Property.fromJson(raw(overrides: {'price': 0}), id: 'p');
      expect(p.priceOnRequest, isTrue);
      expect(p.pricePerMeter, isNull);
    });

    test('price per meter divides through', () {
      final Property p = Property.fromJson(
          raw(overrides: {'price': 1000000, 'area': 500}), id: 'p');
      expect(p.pricePerMeter, 2000);
    });

    test('callablePhone is the typed contact only — never the owner\'s phone (owner, BC)', () {
      expect(Property.fromJson(raw(), id: 'p').callablePhone, '',
          reason: 'none typed: nothing to call, though the owner\'s phone is on the row');
      expect(
          Property.fromJson(raw(overrides: {'contactPhone': '+966511111111'}),
                  id: 'p')
              .callablePhone,
          '+966511111111');
    });
  });

  group('toJson — ownership boundaries', () {
    test('never round-trips the admin or counter fields', () {
      final Property p = Property.fromJson(
          raw(overrides: {
            'reviewNote': 'note',
            'reviewedAt': 'x',
            'reviewedBy': 'y',
            'views': 40,
          }),
          id: 'p');
      final Map<String, dynamic> json = p.toJson();
      expect(json.containsKey('reviewNote'), isFalse);
      expect(json.containsKey('reviewedAt'), isFalse);
      expect(json.containsKey('reviewedBy'), isFalse);
      expect(json.containsKey('views'), isFalse);
      expect(json.containsKey('id'), isFalse);
    });

    test('offerGroup is stored and always agrees with offerType', () {
      for (final PropertyOfferType offer in PropertyOfferType.values) {
        final Property p = Property.fromJson(
            raw(overrides: {'offerType': offer.name}), id: 'p');
        expect(p.toJson()['offerGroup'], offer.group.name,
            reason: 'offer ${offer.name} must file under its own group');
      }
    });

    test('a pin is omitted, not written as null, when absent', () {
      final Map<String, dynamic> json = Property.fromJson(
          raw(overrides: {'lat': null, 'lng': null}), id: 'p').toJson();
      expect(json.containsKey('lat'), isFalse);
      expect(json.containsKey('lng'), isFalse);
    });
  });

  group('search', () {
    test('matches folded Arabic across title, city and type label', () {
      final Property p = Property.fromJson(raw(), id: 'p');
      expect(p.matchesQuery('شقه'), isTrue); // ة folded to ه
      expect(p.matchesQuery('النرجس'), isTrue);
      expect(p.matchesQuery('الرياض'), isTrue);
      expect(p.matchesQuery('مستودع'), isFalse);
      expect(p.matchesQuery(''), isTrue);
    });
  });

  group('PropertyFilter', () {
    test('matches statuses like the admin panel expects', () {
      expect(PropertyFilter.all.matches(PropertyStatus.rejected), isTrue);
      expect(PropertyFilter.pending.matches(PropertyStatus.pending), isTrue);
      expect(PropertyFilter.pending.matches(PropertyStatus.approved), isFalse);
    });
  });
}
