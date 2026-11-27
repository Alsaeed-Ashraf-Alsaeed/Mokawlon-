// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/properties/type_filters.dart';

/// The filters of one type (owner, 19 Nov 2026: «the filters should show the filters that are linked to that type
/// only»). The expected lists are written by hand from the plan's §4, never read back from the table or the catalogue.
List<String> _keys(String type, PropertyOfferGroup group) =>
    <String>[for (final TypeFilter f in typeFiltersFor(type, group)) f.key];

void main() {
  group('which filters a type shows, per tab', () {
    test('an apartment for rent: the counts, the floor, the lift, the furniture, «الفئة», the condition', () {
      expect(_keys('apartment', PropertyOfferGroup.rent),
          <String>['rooms', 'bathrooms', 'floorNumber', 'elevator', 'furnished', 'allowedOccupants', 'condition']);
    });

    test('the same apartment for sale has no «الفئة»: it is the rent block\'s', () {
      expect(_keys('apartment', PropertyOfferGroup.sale),
          <String>['rooms', 'bathrooms', 'floorNumber', 'elevator', 'furnished', 'condition']);
    });

    test('a bed space for rent: who, how many in the room, which residents, and three yes/no', () {
      expect(_keys('bedSpace', PropertyOfferGroup.rent), <String>[
        'allowedOccupants', 'bedsInRoom', 'residentKind', 'privateBathroom', 'mealsIncluded', 'internet',
      ]);
      expect(typeFilterOf('bedSpace', PropertyOfferGroup.rent, 'allowedOccupants')!.options,
          <String>['عزّاب', 'عازبات'],
          reason: 'the bed space declares its own «السكن مخصص لـ», without عوائل');
    });

    test('a bed space is never for sale: no filter under للبيع', () {
      expect(_keys('bedSpace', PropertyOfferGroup.sale), isEmpty);
      expect(typeFilterOfferedUnder('bedSpace', PropertyOfferGroup.sale), isFalse);
      expect(typeFilterOfferedUnder('bedSpace', PropertyOfferGroup.rent), isTrue);
    });

    test('a hotel\'s rooms are its roomsCount, sent as G1\'s rooms', () {
      final TypeFilter rooms = typeFilterOf('hotel', PropertyOfferGroup.sale, 'roomsCount')!;
      expect(rooms.countParam, 'rooms');
      expect(_keys('hotel', PropertyOfferGroup.sale), containsAll(<String>['roomsCount', 'starRating']));
    });

    test('a group, every type, an unknown key and a type with no list show nothing', () {
      expect(_keys('residential', PropertyOfferGroup.sale), isEmpty);
      expect(_keys('', PropertyOfferGroup.sale), isEmpty);
      expect(_keys('castle', PropertyOfferGroup.sale), isEmpty);
      expect(_keys('showroom', PropertyOfferGroup.rent), isEmpty);
    });

    test('a group is offered under a tab when one of its types is', () {
      expect(typeFilterOfferedUnder('offPlanProject', PropertyOfferGroup.rent), isFalse,
          reason: 'an off-plan project is sold, never let');
      expect(typeFilterOfferedUnder('underConstruction', PropertyOfferGroup.rent), isTrue,
          reason: 'a shell structure can be let by the year');
      expect(typeFilterOfferedUnder('residential', PropertyOfferGroup.rent), isTrue);
      expect(typeFilterOfferedUnder('', PropertyOfferGroup.wanted), isTrue);
    });
  });

  group('the table against the catalogue (what the server would refuse is never offered)', () {
    test('every entry is a question its type is asked, of a kind its mode can read', () {
      final List<String> problems = <String>[];
      kTypeFilters.forEach((String type, List<TypeFilterSpec> specs) {
        final PropertyTypeSpec? t = kPropertyTypes[type];
        if (t == null) {
          problems.add('$type: not a type');
          return;
        }
        final Set<String> seen = <String>{};
        for (final TypeFilterSpec s in specs) {
          if (!seen.add(s.key)) problems.add('$type.${s.key}: listed twice');
          bool anywhere = false;
          for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
            final TypeFilter? f = typeFilterOf(type, g, s.key);
            if (f == null) continue;
            anywhere = true;
            final SpecField q = f.field;
            switch (s.mode) {
              case TypeFilterMode.has:
                if (q.kind != SpecKind.boolean) problems.add('$type.${s.key} [${g.name}]: has on ${q.kind.name}');
                if (s.steps.isNotEmpty) problems.add('$type.${s.key}: steps on a yes/no');
              case TypeFilterMode.anyOf:
                if (q.kind != SpecKind.choice && q.kind != SpecKind.multiChoice) {
                  problems.add('$type.${s.key} [${g.name}]: anyOf on ${q.kind.name}');
                }
                if (f.options.isEmpty) problems.add('$type.${s.key} [${g.name}]: no option to offer');
                if (s.steps.isNotEmpty) problems.add('$type.${s.key}: steps on a choice');
              case TypeFilterMode.atLeast:
              case TypeFilterMode.atMost:
                if (q.kind != SpecKind.integer && q.kind != SpecKind.decimal) {
                  problems.add('$type.${s.key} [${g.name}]: a number filter on ${q.kind.name}');
                }
                final num? min = q.min, max = q.max;
                if (min == null || max == null) {
                  problems.add('$type.${s.key} [${g.name}]: an open range (the server refuses it)');
                  break;
                }
                if (s.steps.isEmpty) problems.add('$type.${s.key}: no steps');
                for (int i = 0; i < s.steps.length; i++) {
                  final int n = s.steps[i];
                  if (n < min || n > max) problems.add('$type.${s.key} [${g.name}]: step $n outside [$min, $max]');
                  if (i > 0 && n <= s.steps[i - 1]) problems.add('$type.${s.key}: steps not ascending');
                  // G1's own bounds on rooms, baths and floors: 1..50.
                  if (f.countParam != null && (n < 1 || n > 50)) problems.add('$type.${s.key}: count step $n past 1..50');
                }
            }
          }
          if (!anywhere) problems.add('$type.${s.key}: asked under no tab of the type');
        }
      });
      expect(problems, isEmpty);
    });

    test('each filter reads ONE question under a tab, so the app and the server cannot pick different ones', () {
      // The server reads one declaration per type and offer group (own first); the drawer reads the first across the
      // tab's offers. They agree only while no filtered key is declared twice under one tab with two definitions —
      // true today (b5mut M37 is equivalent for it), and held here so a second definition is a decision, not a drift.
      final List<String> twice = <String>[];
      kTypeFilters.forEach((String type, List<TypeFilterSpec> specs) {
        final PropertyTypeSpec t = kPropertyTypes[type]!;
        for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
          for (final TypeFilterSpec s in specs) {
            final Set<SpecField> defs = <SpecField>{
              for (final PropertyOfferType o in t.offerTypes)
                if (o.group == g)
                  for (final SpecField f in fieldsFor(t, o))
                    if (f.key == s.key) f,
            };
            if (defs.length > 1) twice.add('$type [${g.name}] ${s.key}: ${defs.length} definitions');
          }
        }
      });
      expect(twice, isEmpty);
    });

    test("only the counts G1 takes as parameters bypass `spec`: a chalet's and a rest house's bedrooms are sent as `rooms`", () {
      // The server refuses all four counts inside `spec` and reads `rooms` as greatest(rooms, bedrooms), so a bedrooms filter
      // that was sent as its own key would be a 400, and one that was left out leaves the chalet's adverts to the group's chips.
      expect(kCountFilterParams, <String, String>{
        'rooms': 'rooms',
        'roomsCount': 'rooms',
        'bedrooms': 'rooms',
        'bathrooms': 'baths',
        'floors': 'floors',
      });
    });

    test('every count a type is asked is a filter whatever the hand list says, within what the server takes', () {
      // Derived from the catalogue (the questions the server matches), so each carries steps inside the question's declared
      // range and inside G1's own 1..50. A hand entry only chooses the steps.
      final List<String> problems = <String>[];
      int counts = 0;
      for (final PropertyTypeSpec t in kPropertyTypes.values) {
        for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
          for (final TypeFilter f in typeFiltersFor(t.key, g)) {
            final String? p = f.countParam;
            if (p == null || p == 'floors') continue;
            counts++;
            if (f.mode != TypeFilterMode.atLeast) problems.add('${t.key} [${g.name}] ${f.key}: ${f.mode.name}');
            if (f.field.kind != SpecKind.integer) problems.add('${t.key} [${g.name}] ${f.key}: ${f.field.kind.name}');
            final num? min = f.field.min, max = f.field.max;
            for (final int n in f.spec.steps) {
              if (min == null || max == null || n < min || n > max) problems.add('${t.key} [${g.name}] ${f.key}: step $n');
              if (n < 1 || n > 50) problems.add('${t.key} [${g.name}] ${f.key}: step $n past 1..50');
            }
            if (f.spec.steps.isEmpty) problems.add('${t.key} [${g.name}] ${f.key}: no steps');
          }
        }
      }
      expect(problems, isEmpty);
      expect(counts, greaterThan(60), reason: 'the loop ran over real counts');
    });

    test('a bedrooms count handed in as one of the filters goes: it has its own parameter, as rooms has', () {
      final TypeSpecFilters f = TypeSpecFilters.none
          .withValue('bedrooms', <String, int>{'min': 3})
          .withValue('bathrooms', <String, int>{'min': 2})
          .withValue('pool', true);
      expect(f.keptFor('chalet', PropertyOfferGroup.rent), TypeSpecFilters.none.withValue('pool', true),
          reason: 'G1 refuses a count inside spec (400 bad_spec_filter)');
    });
  });

  group('the applied values', () {
    test('the query: floors on its own, the rest as one spec with its keys sorted', () {
      final TypeSpecFilters f = TypeSpecFilters.none
          .withValue('streetWidth', <String, int>{'min': 15})
          .withValue('pool', true)
          .withValue('floors', <String, int>{'min': 2})
          .withValue('furnished', <String>['مفروشة بالكامل']);
      expect(f.query, <String, String>{
        'floors': '2',
        'spec': '{"furnished":["مفروشة بالكامل"],"pool":true,"streetWidth":{"min":15}}',
      });
      expect(TypeSpecFilters.none.query, isEmpty);
    });

    test('the same set in another order is the same filters', () {
      final TypeSpecFilters a = TypeSpecFilters.none.withValue('pool', true).withValue('elevator', true);
      final TypeSpecFilters b = TypeSpecFilters.none.withValue('elevator', true).withValue('pool', true);
      expect(a, b);
      expect(a.hashCode, b.hashCode);
      expect(a.withValue('pool', null), TypeSpecFilters.none.withValue('elevator', true));
      expect(a.withValue('pool', <String>[]), TypeSpecFilters.none.withValue('elevator', true));
    });

    test('a tab that does not ask a question drops its filter, and keeps the rest', () {
      final TypeSpecFilters f = TypeSpecFilters.none
          .withValue('allowedOccupants', <String>['عوائل'])
          .withValue('elevator', true);
      expect(f.keptFor('apartment', PropertyOfferGroup.rent), f);
      expect(f.keptFor('apartment', PropertyOfferGroup.sale), TypeSpecFilters.none.withValue('elevator', true));
      expect(f.keptFor('bedSpace', PropertyOfferGroup.sale), TypeSpecFilters.none);
      expect(f.keptFor('residential', PropertyOfferGroup.rent), TypeSpecFilters.none, reason: 'a group has no filters');
    });

    test('an option the type does not offer, and a number outside the range, are dropped', () {
      final TypeSpecFilters f = TypeSpecFilters.none
          .withValue('allowedOccupants', <String>['عوائل', 'عزّاب'])
          .withValue('bedsInRoom', <String, int>{'max': 51});
      expect(f.keptFor('bedSpace', PropertyOfferGroup.rent),
          TypeSpecFilters.none.withValue('allowedOccupants', <String>['عزّاب']));
    });

    test('the pills read as the board shows them', () {
      String label(String type, PropertyOfferGroup g, String key, Object v) =>
          typeFilterTagLabel(typeFilterOf(type, g, key)!, v);
      expect(label('villa', PropertyOfferGroup.sale, 'pool', true), 'مسبح');
      expect(label('villa', PropertyOfferGroup.sale, 'furnished', <String>['مفروشة بالكامل']), 'مفروشة بالكامل');
      expect(label('villa', PropertyOfferGroup.sale, 'streetWidth', <String, int>{'min': 15}), 'عرض الشارع: 15 م فأكثر');
      expect(label('apartment', PropertyOfferGroup.sale, 'floorNumber', <String, int>{'max': 0}), 'الدور: الأرضي');
      expect(label('apartment', PropertyOfferGroup.sale, 'floorNumber', <String, int>{'max': 3}), 'الدور: حتى 3');
      expect(label('bedSpace', PropertyOfferGroup.rent, 'bedsInRoom', <String, int>{'max': 3}),
          'عدد الأشخاص في الغرفة: حتى 3');
    });
  });
}
