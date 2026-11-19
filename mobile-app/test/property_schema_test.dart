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

  // OWNER DECISION Q, «Buildings and units only». «حالة العقار» offers
  // جديد / مستعمل / تحت الإنشاء / عظم, and none of those is true of a plot of
  // land, a parking bay or an advertising hoarding — an honest seller had to
  // pick something false. So the built groups are asked and the rest are not.
  //
  // Keyed on the GROUP rather than on the three types the owner named: the
  // label they chose says what DOES state a condition, and `space` holds one
  // further type they did not name — rooftop, سطح للإيجار — which is no more a
  // building than a parking bay is.
  // The set below is hardcoded ON PURPOSE: it is the decision record, not a
  // copy of the rule. If a group is deliberately moved, this reds SECOND —
  // after the mirror cross-check in the webapp — and the two mean different
  // things: that one says "the generated mirror is stale, regenerate", this one
  // says "nobody approved this group changing sides". Update it as a decision,
  // not as a build fix (`mokawlon-2f`).
  test('only built types are asked the condition question', () {
    const Set<PropertyGroup> unbuilt = <PropertyGroup>{
      PropertyGroup.land,
      PropertyGroup.space,
    };
    kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
      for (final PropertyOfferType offer in spec.offerTypes) {
        final bool asks =
            fieldsFor(spec, offer).any((SpecField f) => f.key == 'condition');
        expect(asks, !unbuilt.contains(spec.group),
            reason: unbuilt.contains(spec.group)
                ? '$key (${spec.group.name}) is not built, so the form must not '
                    'ask it حالة العقار'
                : '$key (${spec.group.name}) is built and must still be asked');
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
