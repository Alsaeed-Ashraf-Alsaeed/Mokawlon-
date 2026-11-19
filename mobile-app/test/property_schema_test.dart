import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/property_schema.dart';

/// Tests for the property catalogue itself.
///
/// The catalogue is data pretending to be code: forty-odd types, each with a
/// dozen declarative questions, mirrored by hand into the site's
/// `propertySchema.ts`. Nothing type-checks the *content* — that a choice
/// field actually offers choices, that two questions in one form don't share
/// a storage key — so these assertions are the schema's schema.
void main() {
  test('every type belongs to its declared group and has questions', () {
    expect(kPropertyTypes, isNotEmpty);
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      expect(spec.key, key, reason: 'map key and spec key must agree');
      expect(spec.label.trim(), isNotEmpty);
      expect(spec.fields, isNotEmpty,
          reason: '$key asks nothing — a type with no questions is a broken form');
      expect(spec.offerTypes, isNotEmpty);
    });
  });

  test('no type asks more questions than the specs map may hold', () {
    // The rules bound `specs` to kMaxSpecEntries keys. A type whose full form
    // (own fields + common + rent extras) exceeds that publishes a document
    // the rules then refuse — a form that cannot be submitted.
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      for (final PropertyOfferType offer in spec.offerTypes) {
        expect(fieldsFor(spec, offer).length, lessThanOrEqualTo(kMaxSpecEntries),
            reason: '$key under ${offer.name} overflows the specs ceiling');
      }
    });
  });

  test('spec keys are unique within every rendered form', () {
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      for (final PropertyOfferType offer in spec.offerTypes) {
        final List<String> keys =
            fieldsFor(spec, offer).map((SpecField f) => f.key).toList();
        expect(keys.toSet().length, keys.length,
            reason: '$key/${offer.name} asks the same storage key twice');
      }
    });
  });

  test('choice fields offer choices; numeric bounds are ordered', () {
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      for (final SpecField f in fieldsFor(spec, PropertyOfferType.sale)) {
        if (f.kind == SpecKind.choice || f.kind == SpecKind.multiChoice) {
          expect(f.options, isNotEmpty, reason: '$key/${f.key} has no options');
        }
        if (f.min != null && f.max != null) {
          expect(f.min! <= f.max!, isTrue, reason: '$key/${f.key} bounds inverted');
        }
      }
    });
  });

  test('every offer type files under exactly one group, and the pairing is total', () {
    for (final PropertyOfferType offer in PropertyOfferType.values) {
      expect(PropertyOfferGroup.values.contains(offer.group), isTrue);
      expect(offer.label.trim(), isNotEmpty);
    }
    // The two wanted offers, and only they, land in the wanted group — that
    // group is what exempts a listing from photos and the REGA licence.
    final Iterable<PropertyOfferType> wanted = PropertyOfferType.values
        .where((PropertyOfferType o) => o.group == PropertyOfferGroup.wanted);
    expect(wanted.toSet(),
        {PropertyOfferType.wantedBuy, PropertyOfferType.wantedRent});
  });

  test('per-offer extra licences sit exactly where the regulations put them', () {
    expect(PropertyOfferType.dailyRent.extraLicenceLabel, isNotNull);
    expect(PropertyOfferType.offPlanSale.extraLicenceLabel, isNotNull);
    expect(PropertyOfferType.sale.extraLicenceLabel, isNull);
    expect(PropertyOfferType.yearlyRent.extraLicenceLabel, isNull);
  });

  test('unknown enum strings degrade to safe defaults', () {
    expect(propertyOfferTypeFrom('nonsense'), PropertyOfferType.sale);
    expect(propertyOfferGroupFrom('nonsense'), PropertyOfferGroup.sale);
    expect(propertyGroupFrom('nonsense'), PropertyGroup.residential);
    expect(propertyOfferTypeFrom(null), PropertyOfferType.sale);
  });

  group('validateSpecs', () {
    final PropertyTypeSpec apartment = kPropertyTypes['apartment']!;

    Map<String, dynamic> filled() => <String, dynamic>{
          'rooms': 3,
          'bathrooms': 2,
          'floorNumber': 1,
          'condition': 'جديد',
        };

    test('a complete apartment passes', () {
      expect(validateSpecs(apartment, PropertyOfferType.sale, filled()), isNull);
    });

    test('a missing required answer names the question in Arabic', () {
      final Map<String, dynamic> specs = filled()..remove('rooms');
      // «عدد غرف النوم» since 19 Nov 2026: a home's `rooms` are its bedrooms, as Saudi listings count them.
      expect(validateSpecs(apartment, PropertyOfferType.sale, specs),
          contains('عدد غرف النوم'));
    });

    test('out-of-range numbers are refused', () {
      final Map<String, dynamic> specs = filled()..['rooms'] = 100000;
      expect(validateSpecs(apartment, PropertyOfferType.sale, specs), isNotNull);
    });

    test('an answer outside a choice list is refused', () {
      final Map<String, dynamic> specs = filled()..['condition'] = 'ممتاز جدًا';
      expect(validateSpecs(apartment, PropertyOfferType.sale, specs), isNotNull);
    });

    test('an oversized map is refused before field checks', () {
      final Map<String, dynamic> specs = filled();
      for (int i = 0; i < kMaxSpecEntries + 1; i++) {
        specs['extra$i'] = i;
      }
      expect(validateSpecs(apartment, PropertyOfferType.sale, specs), isNotNull);
    });
  });

  test('the reject reasons exist and read as sentences', () {
    expect(kPropertyRejectReasons.length, greaterThanOrEqualTo(5));
    for (final String reason in kPropertyRejectReasons) {
      expect(reason.trim().length, greaterThan(10));
    }
  });

  // OWNER DECISION Q, «Buildings and units only», and the owner's 19 Nov 2026 «the details we ask should be precisely
  // details that are only related to this type». Q kept «حالة العقار» off land, a parking bay and a hoarding, by group.
  // Since 19 Nov it is no shared block at all: each type that has a condition worth stating lists it (plan §4), and a
  // camp, a farm, a warehouse, a bed in a shared room, a plan still on paper do not.
  // The two sets below are hardcoded ON PURPOSE: they are the decision record, not a copy of the rule. A type moved in
  // or out reds here, and that is a decision to take with the owner, not a build fix (`mokawlon-2f`).
  test('the condition question is asked of exactly the types the owner\'s 19 Nov decision names', () {
    // Homes and whole buildings, where the condition decides the price: answered, except on a «مطلوب» ad.
    const Set<String> required = <String>{
      'apartment', 'floor', 'villa', 'duplex', 'townhouse', 'traditionalHouse', 'palace', 'residentialBuilding',
      'annex', 'studio', 'hotelApartment', 'compound', 'workerHousing', 'restHouse', 'chalet', 'commercialBuilding',
      'tower',
    };
    // Commercial premises: asked, never required.
    const Set<String> optional = <String>{
      'shop', 'showroom', 'office', 'mall', 'hotel', 'restaurant', 'weddingHall', 'gym', 'clinic', 'school',
    };
    // Everything else: a room or a bed (the home's condition is not the tenant's), a camp, a farm, a fuel station,
    // the industrial stock, the land, the spaces, and what is still being built.
    const Set<String> never = <String>{
      'room', 'bedSpace', 'camp', 'farm', 'gasStation', 'warehouse', 'workshop', 'factory', 'storageUnit', 'shed',
      'residentialLand', 'commercialLand', 'mixedUseLand', 'industrialLand', 'agriculturalLand', 'landBlock',
      'parking', 'rooftop', 'adSpace', 'offPlanProject', 'shellStructure',
    };
    expect(<String>{...required, ...optional, ...never}, kPropertyTypes.keys.toSet(), reason: 'every type is decided');
    expect(required.length + optional.length + never.length, kPropertyTypes.length, reason: 'no type is in two sets');
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      for (final PropertyOfferType offer in spec.offerTypes) {
        final List<SpecField> asked = fieldsFor(spec, offer).where((SpecField f) => f.key == 'condition').toList();
        expect(asked.length, never.contains(key) ? 0 : 1, reason: '$key under ${offer.name}');
        if (asked.isNotEmpty) {
          expect(asked.single.required, required.contains(key), reason: '$key: required or not, as decided');
        }
      }
    });
  });

  test('typesInGroup partitions the catalogue completely', () {
    final int total = PropertyGroup.values
        .map((PropertyGroup g) => typesInGroup(g).length)
        .reduce((int a, int b) => a + b);
    expect(total, kPropertyTypes.length);
  });
}
