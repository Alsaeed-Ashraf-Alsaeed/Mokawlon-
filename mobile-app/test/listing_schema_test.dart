// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

/// The marketplace catalogue's invariants — the ones that cannot be seen by
/// reading the file, because they are properties of the whole of it.
///
/// The catalogue's keys are permanent: a listing stores `category: 'cementOPC'`
/// and a rename orphans every document that used it. Nothing here can prevent
/// that, but everything here breaks loudly if the shape those keys are used in
/// stops holding.
void main() {
  test('every type belongs to its declared group and asks questions', () {
    kListingTypes.forEach((String key, ListingTypeSpec spec) {
      expect(spec.key, key, reason: 'the map key must be the spec key');
      expect(spec.label.trim(), isNotEmpty, reason: '$key has no Arabic label');
      expect(typesInGroup(spec.group), contains(spec),
          reason: '$key is not listed under ${spec.group.name}');
      expect(spec.offerTypes, isNotEmpty, reason: '$key can never be posted');
      expect(spec.units, isNotEmpty, reason: '$key is sold in no unit');
    });
  });

  test('no type asks more questions than the specs map may hold', () {
    // `firestore.rules` caps `specs` at kMaxSpecEntries. A form that can ask
    // more than the rules will store is a form whose last answers are refused
    // at submit, after the seller has typed them.
    for (final ListingTypeSpec spec in kListingTypes.values) {
      for (final ListingOfferType offer in spec.offerTypes) {
        final int asked = fieldsFor(spec, offer).length;
        expect(asked, lessThanOrEqualTo(kMaxSpecEntries),
            reason: '${spec.key} under ${offer.name} asks $asked questions');
      }
    }
  });

  test('spec keys are unique within every rendered form', () {
    // Two fields sharing a key would write over one another silently, and the
    // second would render with the first's answer.
    for (final ListingTypeSpec spec in kListingTypes.values) {
      for (final ListingOfferType offer in spec.offerTypes) {
        final List<String> keys =
            fieldsFor(spec, offer).map((SpecField f) => f.key).toList();
        expect(keys.toSet().length, keys.length,
            reason: '${spec.key} under ${offer.name} repeats a question');
      }
    }
  });

  test('nothing in the catalogue duplicates a top-level document field', () {
    // These are columns on the listing, asked by their own inputs and indexed
    // for filtering. Asked a second time as a spec, the seller answers twice
    // and the indexed copy is whichever input happened to be shown — which is
    // how a brand filter comes to match nothing.
    const List<String> topLevel = <String>[
      'quantity', 'unit', 'minOrder', 'price', 'title', 'description',
      'city', 'district', 'brand', 'model', 'images',
    ];
    for (final ListingTypeSpec spec in kListingTypes.values) {
      for (final ListingOfferType offer in spec.offerTypes) {
        for (final SpecField f in fieldsFor(spec, offer)) {
          expect(topLevel, isNot(contains(f.key)),
              reason: '${spec.key} asks "${f.key}" that the form already asks');
        }
      }
    }
  });

  test('choice fields offer choices; numeric bounds are ordered', () {
    for (final ListingTypeSpec spec in kListingTypes.values) {
      for (final SpecField f in fieldsFor(spec, spec.offerTypes.first)) {
        if (f.kind == SpecKind.choice || f.kind == SpecKind.multiChoice) {
          expect(f.options, isNotEmpty, reason: '${f.key} offers no options');
        }
        if (f.min != null && f.max != null) {
          expect(f.min!, lessThan(f.max!), reason: '${f.key} has empty bounds');
        }
      }
    }
  });

  test('every offer type files under exactly one group, and covers all three',
      () {
    final Set<ListingOfferGroup> seen = <ListingOfferGroup>{
      for (final ListingOfferType t in ListingOfferType.values) t.group,
    };
    expect(seen, ListingOfferGroup.values.toSet());
  });

  test('every group belongs to a family, and every family has groups', () {
    for (final ListingFamily family in ListingFamily.values) {
      expect(groupsInFamily(family), isNotEmpty,
          reason: '${family.name} has no groups');
    }
  });

  test('equipment is asked machine questions and materials are not', () {
    // The one structural decision the property catalogue does not have to
    // make: a bag of cement and an excavator share no questions at all.
    final ListingTypeSpec machine = kListingTypes.values.firstWhere(
        (ListingTypeSpec s) => s.group.family == ListingFamily.equipment);
    final ListingTypeSpec material = kListingTypes.values.firstWhere(
        (ListingTypeSpec s) => s.group.family == ListingFamily.materials);

    final Set<String> machineKeys = fieldsFor(machine, machine.offerTypes.first)
        .map((SpecField f) => f.key)
        .toSet();
    final Set<String> materialKeys =
        fieldsFor(material, material.offerTypes.first)
            .map((SpecField f) => f.key)
            .toSet();

    for (final SpecField f in kMachineFields) {
      expect(machineKeys, contains(f.key));
      expect(materialKeys, isNot(contains(f.key)));
    }
    for (final SpecField f in kUnitFields) {
      expect(materialKeys, contains(f.key));
    }
  });

  test('a rental is asked rental questions and a sale is not', () {
    final ListingTypeSpec rentable = kListingTypes.values.firstWhere(
        (ListingTypeSpec s) =>
            s.offerTypes.any((ListingOfferType o) =>
                o.group == ListingOfferGroup.rent) &&
            s.offerTypes.any((ListingOfferType o) =>
                o.group == ListingOfferGroup.sale));

    final ListingOfferType rent = rentable.offerTypes
        .firstWhere((ListingOfferType o) => o.group == ListingOfferGroup.rent);
    final ListingOfferType sale = rentable.offerTypes
        .firstWhere((ListingOfferType o) => o.group == ListingOfferGroup.sale);

    final Set<String> renting =
        fieldsFor(rentable, rent).map((SpecField f) => f.key).toSet();
    final Set<String> selling =
        fieldsFor(rentable, sale).map((SpecField f) => f.key).toSet();

    for (final SpecField f in kRentFields) {
      expect(renting, contains(f.key));
      expect(selling, isNot(contains(f.key)));
    }
  });

  test('a مطلوب post is asked what it wants, not what it is supplying', () {
    final ListingTypeSpec wantable = kListingTypes.values.firstWhere(
        (ListingTypeSpec s) => s.offerTypes.any((ListingOfferType o) =>
            o.group == ListingOfferGroup.wanted));
    final ListingOfferType wanted = wantable.offerTypes.firstWhere(
        (ListingOfferType o) => o.group == ListingOfferGroup.wanted);

    final Set<String> asked =
        fieldsFor(wantable, wanted).map((SpecField f) => f.key).toSet();
    for (final SpecField f in kSupplyFields) {
      expect(asked, isNot(contains(f.key)),
          reason: 'a wanted post was asked "${f.key}" about stock it has not '
              'got');
    }
    for (final SpecField f in kWantedFields) {
      expect(asked, contains(f.key));
    }
  });

  group('validateListingSpecs', () {
    late ListingTypeSpec spec;
    late ListingOfferType offer;

    setUp(() {
      spec = kListingTypes.values.first;
      offer = spec.offerTypes.first;
    });

    Map<String, dynamic> complete() {
      final Map<String, dynamic> answers = <String, dynamic>{};
      for (final SpecField f in fieldsFor(spec, offer)) {
        if (!f.required) continue;
        switch (f.kind) {
          case SpecKind.choice:
            answers[f.key] = f.options.first;
            break;
          case SpecKind.multiChoice:
            answers[f.key] = <String>[f.options.first];
            break;
          case SpecKind.integer:
          case SpecKind.decimal:
            answers[f.key] = f.min ?? 1;
            break;
          case SpecKind.boolean:
            answers[f.key] = true;
            break;
          case SpecKind.text:
            answers[f.key] = 'قيمة';
            break;
        }
      }
      return answers;
    }

    test('a complete answer set passes', () {
      expect(validateListingSpecs(spec, offer, complete()), isNull);
    });

    test('a missing required answer names the question in Arabic', () {
      final Map<String, dynamic> answers = complete();
      final SpecField first = fieldsFor(spec, offer)
          .firstWhere((SpecField f) => f.required);
      answers.remove(first.key);
      final String? problem = validateListingSpecs(spec, offer, answers);
      expect(problem, isNotNull);
      expect(problem, contains(first.label));
    });

    test('an oversized map is refused before any field is looked at', () {
      final Map<String, dynamic> answers = <String, dynamic>{
        for (int i = 0; i <= kMaxSpecEntries; i++) 'k$i': i,
      };
      expect(validateListingSpecs(spec, offer, answers),
          'عدد المواصفات أكبر من المسموح');
    });

    test('an order minimum above the stock is refused', () {
      // No single field can see this one: both numbers are individually fine.
      final Map<String, dynamic> answers = complete()
        ..['quantity'] = 10
        ..['minOrderQty'] = 50;
      expect(validateListingSpecs(spec, offer, answers),
          'أقل كمية للطلب أكبر من الكمية المتوفرة');
    });
  });

  test('unknown enum strings degrade to safe defaults rather than throwing',
      () {
    // A document written by a newer build, or edited in the console, must not
    // take the board down.
    final Listing listing = Listing.fromJson(<String, dynamic>{
      'status': 'nonsense',
      'offerType': 'nonsense',
      'condition': 'nonsense',
      'dealStatus': 'nonsense',
    }, id: 'x');
    expect(listing.status, ListingStatus.pending);
    // A WORD this build does not know is a newer state, and the safe default
    // for the field that says "still for sale" is the narrower one (53b, c8):
    // shown, marked reserved, never presented as available. Absent stays
    // available — see the next expectation.
    expect(listing.dealStatus, ListingDealStatus.reserved);
    expect(Listing.fromJson(<String, dynamic>{'title': 'x'}, id: 'x').dealStatus, ListingDealStatus.available);
  });

  group('the delivery fold', () {
    // `deliveryAvailable` is indexed and queried by the board's filter;
    // `deliveryScope` is what the detail page prints. Derived from one answer,
    // they cannot contradict each other — which they could when the site's
    // form asked for both, and the indexed half won every disagreement.
    test('every catalogue option folds onto a scope', () {
      final SpecField scopeField = kSupplyFields
          .firstWhere((SpecField f) => f.key == 'deliveryScope');
      expect(scopeField.required, isTrue,
          reason: 'the boolean is derived from it, so it must always be asked');
      for (final String option in scopeField.options) {
        expect(deliveryScopeFromOption(option), isNot(ListingDeliveryScope.unstated),
            reason: '"$option" folds onto nothing');
      }
    });

    test('«بدون توصيل» and an unanswered scope both mean no delivery', () {
      expect(deliveryAvailableFor(ListingDeliveryScope.none), isFalse);
      expect(deliveryAvailableFor(ListingDeliveryScope.unstated), isFalse);
      expect(deliveryAvailableFor(deliveryScopeFromOption('بدون توصيل')), isFalse);
      expect(deliveryAvailableFor(deliveryScopeFromOption(null)), isFalse);
    });

    test('every other scope means it delivers', () {
      for (final ListingDeliveryScope s in <ListingDeliveryScope>[
        ListingDeliveryScope.city,
        ListingDeliveryScope.region,
        ListingDeliveryScope.kingdom,
      ]) {
        expect(deliveryAvailableFor(s), isTrue, reason: s.name);
      }
    });
  });

  group('the condition fold', () {
    test('every catalogue option folds onto a stored condition', () {
      // The board filters on five enum values; the form offers seven Arabic
      // answers. An option that folds onto `unstated` is one the condition
      // filter can never return.
      final SpecField field =
          kCommonFields.firstWhere((SpecField f) => f.key == 'condition');
      for (final String option in field.options) {
        // «أي حالة» is the one answer that says nothing about the condition: a wanted post that accepts any is stored with none (goods plan §5.2), and
        // only a wanted post is shown it (`askedFor`).
        if (option == 'أي حالة') {
          expect(conditionFromOption(option), ListingCondition.unstated);
          continue;
        }
        expect(conditionFromOption(option), isNot(ListingCondition.unstated),
            reason: '"$option" would be invisible to the condition filter');
      }
    });

    test('an answer this build does not know degrades to unstated', () {
      expect(conditionFromOption('لون أخضر'), ListingCondition.unstated);
      expect(conditionFromOption(null), ListingCondition.unstated);
    });
  });

  test('the reject reasons exist and read as sentences a seller can act on',
      () {
    expect(kListingRejectReasons, isNotEmpty);
    for (final String reason in kListingRejectReasons) {
      expect(reason.trim(), reason);
      expect(reason.length, greaterThan(10));
    }
  });

  test('typesInGroup partitions the catalogue completely', () {
    final int counted = ListingGroup.values
        .map((ListingGroup g) => typesInGroup(g).length)
        .fold<int>(0, (int a, int b) => a + b);
    expect(counted, kListingTypes.length);
  });

  // ------------------------------------------------------------- «أخرى»
  //
  // The catalogue is a closed list, and a closed list needs a door at every
  // level or the seller whose goods it has never heard of picks a wrong answer
  // — which files their listing where nobody looks — or abandons the form.

  test('every group offers an «أخرى» type, and it is the last one', () {
    for (final ListingGroup group in ListingGroup.values) {
      final List<ListingTypeSpec> types = typesInGroup(group);
      expect(types, isNotEmpty,
          reason: '${group.name} has no types and cannot be picked');
      final Iterable<ListingTypeSpec> others =
          types.where((ListingTypeSpec t) => t.label == 'أخرى');
      expect(others.length, 1,
          reason: '${group.name} must offer exactly one «أخرى»');
      expect(types.last, others.first,
          reason: '«أخرى» belongs at the end of ${group.name}, after the '
              'types a seller should try first');
      expect(others.first.fields.map((SpecField f) => f.key),
          contains('otherKind'),
          reason: '${others.first.key} must still make the seller name the '
              'thing, or it reaches the queue unreadable');
    }
  });

  test('every family can be reached, and every family has a way out', () {
    for (final ListingFamily family in ListingFamily.values) {
      final List<ListingGroup> groups = groupsInFamily(family);
      expect(groups, isNotEmpty, reason: '${family.name} has no groups');
      expect(family.label.trim(), isNotEmpty);
    }
  });

  test('every list of choices offers «أخرى»', () {
    // The two exceptions are the answers the board INDEXES rather than
    // prints: `conditionFromOption` and `deliveryScopeFromOption` fold them
    // onto stored enums, and an option with no fold is written as '' — a
    // listing invisible to the very filter it answered. Both are exhaustive
    // as they stand, so neither needs a door.
    const Set<String> folded = <String>{'condition', 'deliveryScope'};
    final Set<String> checked = <String>{};
    for (final ListingTypeSpec spec in kListingTypes.values) {
      for (final ListingOfferType offer in spec.offerTypes) {
        for (final SpecField f in fieldsFor(spec, offer)) {
          if (f.kind != SpecKind.choice && f.kind != SpecKind.multiChoice) {
            continue;
          }
          checked.add(f.key);
          if (folded.contains(f.key)) {
            expect(f.options, isNot(contains('أخرى')),
                reason: '${f.key} is folded onto a board enum; «أخرى» there '
                    'stores an empty string');
            continue;
          }
          expect(f.options, contains('أخرى'),
              reason: '${f.key} (${spec.key}) offers no «أخرى»');
        }
      }
    }
    expect(checked, containsAll(folded));
  });

  test('every type is sold in a unit, and «وحدة» only where nothing better exists', () {
    // The per-type unit lists are narrowed on purpose — cement in أكياس, rebar in أطنان. The generic «وحدة» that every type once kept as an escape is
    // gone (goods plan §5.1, owner 25 Nov 2026): it stays for the machines, the lifts and the generators, which are counted one by one, and for the
    // «أخرى» types, whose seller knows best what the thing is counted in.
    expect(kListingUnits, contains('وحدة'));
    int onlyUnit = 0;
    for (final ListingTypeSpec spec in kListingTypes.values) {
      expect(spec.units, isNotEmpty, reason: '${spec.key} is sold in nothing');
      if (spec.key.startsWith('other')) {
        expect(spec.units, contains('وحدة'), reason: '${spec.key} is an «أخرى» type');
      } else if (spec.units.contains('وحدة')) {
        expect(spec.units, <String>['وحدة'], reason: '${spec.key} is counted by the unit alone, or not at all');
        onlyUnit++;
      }
    }
    expect(onlyUnit, 38, reason: 'the 36 machines, the generator and the lift');
  });

  test('no group has more leaves than a board filter can query', () {
    // A group filter is not stored; it expands to an `in` over the group's
    // leaf keys, sliced at ten in `listings_firestore.dart` and in the site's
    // `categoryKeys` (and `maxItems: 10` on the API's `categories`, which the
    // app's `ListingsApi` sends whole) because an `in` beside an `array-contains` runs one query
    // per value. An eleventh type is not an error anywhere — it is simply
    // never returned by its own group's filter.
    for (final ListingGroup group in ListingGroup.values) {
      expect(typesInGroup(group).length, lessThanOrEqualTo(10),
          reason: '${group.name} has more types than the board queries; '
              'raise the slice in both clients AND the API\'s maxItems, or split the group');
    }
  });
}
