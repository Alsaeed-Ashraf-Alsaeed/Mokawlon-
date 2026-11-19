// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/board_filters.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/properties/type_filters.dart';
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart' show boardAreaLabel;

/// The board's filters with one type's own filters in them (owner, 19 Nov 2026, first-hand: «the filters should show
/// the filters that are linked to that type only»): a set is always one the board can ask, its pills, and the counts
/// and the area each type offers. Every expected value is written out by hand from the catalogue's own words
/// (lib/data/properties/property_schema.dart) and the plan's §4, never read back from the code under test.
const BoardFilters _rent = BoardFilters(offerGroup: PropertyOfferGroup.rent);
const BoardFilters _sale = BoardFilters(offerGroup: PropertyOfferGroup.sale);

void main() {
  group('a set is always one the board can ask', () {
    test("a new type starts with none of the old type's filters; the same type, or a new place, keeps them", () {
      final BoardFilters apt =
          _rent.copyWith(typeFilter: 'apartment').copyWith(specs: TypeSpecFilters.none.withValue('elevator', true));
      expect(apt.specs, TypeSpecFilters.none.withValue('elevator', true));
      expect(apt.copyWith(city: 'الرياض').specs, apt.specs);
      expect(apt.copyWith(typeFilter: 'apartment').specs, apt.specs);
      expect(apt.copyWith(typeFilter: 'villa').specs, TypeSpecFilters.none);
      expect(apt.copyWith(typeFilter: 'residential').specs, TypeSpecFilters.none, reason: 'a group has no filters');
      expect(apt.copyWith(typeFilter: '').specs, TypeSpecFilters.none);
      expect(apt.cleared().specs, TypeSpecFilters.none);
    });

    test('a tab that does not ask «الفئة» drops it and keeps the rest: «الفئة» is a rent question', () {
      final BoardFilters apt = _rent.copyWith(
        typeFilter: 'apartment',
        specs: TypeSpecFilters.none.withValue('elevator', true).withValue('allowedOccupants', <String>['عوائل']),
      );
      expect(apt.specs.values.keys.toSet(), <String>{'elevator', 'allowedOccupants'});
      final BoardFilters sale = apt.copyWith(offerGroup: PropertyOfferGroup.sale);
      expect(sale.typeFilter, 'apartment');
      expect(sale.specs, TypeSpecFilters.none.withValue('elevator', true));
    });

    test('a type the tab cannot hold goes, with its filters: a bed space is never for sale', () {
      final BoardFilters bed =
          _rent.copyWith(typeFilter: 'bedSpace', specs: TypeSpecFilters.none.withValue('internet', true));
      expect(bed.specs, TypeSpecFilters.none.withValue('internet', true));
      final BoardFilters sale = bed.copyWith(offerGroup: PropertyOfferGroup.sale);
      expect(sale.typeFilter, '');
      expect(sale.specs, TypeSpecFilters.none);
      expect(_sale.copyWith(typeFilter: 'bedSpace').typeFilter, '');
      expect(_rent.copyWith(typeFilter: 'offPlanProject').typeFilter, '', reason: 'an off-plan project is never let');
      expect(_sale.copyWith(typeFilter: 'offPlanProject').typeFilter, 'offPlanProject');
    });

    test('a filter the type is not asked never gets in, even handed in whole', () {
      final BoardFilters apt = _rent.copyWith(
        typeFilter: 'apartment',
        specs: TypeSpecFilters.none.withValue('pool', true).withValue('elevator', true),
      );
      expect(apt.specs, TypeSpecFilters.none.withValue('elevator', true), reason: 'an apartment is asked no pool');
    });

    test('a room or bathroom count handed in as one of the filters goes: those have their own parameters', () {
      final BoardFilters apt = _rent.copyWith(
        typeFilter: 'apartment',
        specs: TypeSpecFilters.none
            .withValue('rooms', <String, int>{'min': 3})
            .withValue('bathrooms', <String, int>{'min': 2})
            .withValue('elevator', true),
      );
      expect(apt.specs, TypeSpecFilters.none.withValue('elevator', true),
          reason: 'G1 refuses a count inside spec (400 bad_spec_filter)');
      final BoardFilters hotel =
          _sale.copyWith(typeFilter: 'hotel', specs: TypeSpecFilters.none.withValue('roomsCount', <String, int>{'min': 10}));
      expect(hotel.specs, TypeSpecFilters.none);
    });

    test('rooms, bathrooms and the area go where the type has none', () {
      const BoardRanges r = BoardRanges(priceMax: 900000, areaMin: 100, rooms: 3, baths: 2);
      expect(_rent.copyWith(ranges: r).ranges, r, reason: 'every type keeps them');
      expect(_rent.copyWith(ranges: r, typeFilter: 'apartment').ranges, r);
      expect(_rent.copyWith(ranges: r, typeFilter: 'bedSpace').ranges, const BoardRanges(priceMax: 900000),
          reason: 'a bed is asked no area, no rooms and no bathrooms');
      expect(_sale.copyWith(ranges: r, typeFilter: 'residentialLand').ranges,
          const BoardRanges(priceMax: 900000, areaMin: 100), reason: 'a plot has an area, and no rooms');
      expect(_sale.copyWith(ranges: r, typeFilter: 'land').ranges, const BoardRanges(priceMax: 900000, areaMin: 100),
          reason: 'the land group: today\'s rule, no rooms');
      // Back to every type: what was dropped stays dropped.
      expect(_rent.copyWith(ranges: r, typeFilter: 'bedSpace').copyWith(typeFilter: '').ranges,
          const BoardRanges(priceMax: 900000));
    });
  });

  group('what each type offers beside its own list', () {
    test('the count chips: the type\'s own steps, none where it has no such count, 1+ … 5+ for a group', () {
      expect(boardCountSteps('apartment', PropertyOfferGroup.rent, 'rooms'), <int>[1, 2, 3, 4, 5]);
      expect(boardCountSteps('apartment', PropertyOfferGroup.rent, 'baths'), <int>[1, 2, 3, 4, 5]);
      expect(boardCountSteps('workerHousing', PropertyOfferGroup.rent, 'rooms'), <int>[5, 10, 20, 50]);
      expect(boardCountSteps('hotel', PropertyOfferGroup.sale, 'rooms'), <int>[10, 20, 30, 50],
          reason: "a hotel's rooms are its roomsCount, sent as G1's rooms");
      expect(boardCountSteps('hotel', PropertyOfferGroup.sale, 'baths'), isEmpty);
      expect(boardCountSteps('room', PropertyOfferGroup.rent, 'rooms'), isEmpty, reason: 'a room has no rooms');
      expect(boardCountSteps('bedSpace', PropertyOfferGroup.rent, 'baths'), isEmpty);
      expect(boardCountSteps('showroom', PropertyOfferGroup.rent, 'rooms'), isEmpty,
          reason: 'a type with no list has price and area alone');
      expect(boardCountSteps('residential', PropertyOfferGroup.rent, 'rooms'), <int>[1, 2, 3, 4, 5]);
      expect(boardCountSteps('land', PropertyOfferGroup.sale, 'rooms'), isEmpty);
      expect(boardCountSteps('', PropertyOfferGroup.sale, 'baths'), <int>[1, 2, 3, 4, 5]);
    });

    test("the area in the type's own words, and none for a bed", () {
      expect(boardAreaLabel('apartment', PropertyOfferGroup.rent), 'مساحة الشقة');
      expect(boardAreaLabel('residentialLand', PropertyOfferGroup.sale), 'مساحة الأرض');
      expect(boardAreaLabel('apartment', PropertyOfferGroup.wanted), 'المساحة',
          reason: "a «مطلوب» ad's area is what the seeker needs");
      expect(boardAreaLabel('bedSpace', PropertyOfferGroup.rent), isNull);
      expect(boardAreaLabel('residential', PropertyOfferGroup.rent), 'المساحة');
      expect(boardAreaLabel('', PropertyOfferGroup.rent), 'المساحة');
    });

    test('which types the board asks an area of: a group and every type always, one type only when its form does', () {
      expect(boardTypeHasArea('apartment'), isTrue);
      expect(boardTypeHasArea('residentialLand'), isTrue);
      expect(boardTypeHasArea('bedSpace'), isFalse, reason: 'a bed has no area');
      expect(boardTypeHasArea('parking'), isFalse, reason: 'a bay is counted in cars');
      expect(boardTypeHasArea('adSpace'), isFalse, reason: 'a board is its width × height');
      expect(boardTypeHasArea('residential'), isTrue);
      expect(boardTypeHasArea(''), isTrue);
    });
  });

  group('the pills and the badge', () {
    test('one pill per filter of the type, in the drawer\'s order, each with the filters without it', () {
      final BoardFilters apt = _rent.copyWith(
        typeFilter: 'apartment',
        specs: TypeSpecFilters.none
            .withValue('elevator', true)
            .withValue('allowedOccupants', <String>['عوائل', 'عزّاب'])
            .withValue('floorNumber', <String, int>{'max': 3}),
      );
      final List<BoardFilterTag> own = <BoardFilterTag>[
        for (final BoardFilterTag t in apt.tags)
          if (t.id.startsWith('spec-')) t,
      ];
      expect(<String>[for (final BoardFilterTag t in own) t.label], <String>['الدور: حتى 3', 'مصعد', 'الفئة: عوائل، عزّاب']);
      expect(own[1].without.specs,
          TypeSpecFilters.none.withValue('allowedOccupants', <String>['عوائل', 'عزّاب']).withValue('floorNumber', <String, int>{'max': 3}));
      expect(own[1].without.typeFilter, 'apartment');
      expect(apt.activeCount, 4, reason: 'the type and its three filters');
      expect(apt.narrows, isTrue);
      expect(_rent.copyWith(typeFilter: 'apartment').activeCount, 1);
    });

    test("the floors pill reads as the card does, and the type's pill takes its filters with it", () {
      final BoardFilters villa = _sale.copyWith(
          typeFilter: 'villa', specs: TypeSpecFilters.none.withValue('floors', <String, int>{'min': 2}));
      expect(<String>[for (final BoardFilterTag t in villa.tags) t.label], <String>['فيلا', 'عدد الأدوار: 2 فأكثر']);
      final BoardFilterTag type = villa.tags.firstWhere((BoardFilterTag t) => t.id == 'type');
      expect(type.without.specs, TypeSpecFilters.none);
      expect(type.without.activeCount, 0);
    });
  });

  group('every list fits what the server takes (backend/core/src/property-spec-filter.ts, migration 0490)', () {
    test('no type, under any tab, can apply more keys or a longer spec than the server takes', () {
      final List<String> problems = <String>[];
      int most = 0;
      for (final String type in kTypeFilters.keys) {
        for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
          // Everything on at once: every yes, every option, the largest step.
          TypeSpecFilters all = TypeSpecFilters.none;
          for (final TypeFilter f in typeFiltersFor(type, g)) {
            if (f.countParam != null && f.key != 'floors') continue;
            all = all.withValue(f.key, switch (f.mode) {
              TypeFilterMode.has => true,
              TypeFilterMode.anyOf => f.options,
              TypeFilterMode.atLeast => <String, int>{'min': f.spec.steps.last},
              TypeFilterMode.atMost => <String, int>{'max': f.spec.steps.last},
            });
          }
          final String spec = all.query['spec'] ?? '';
          final int keys = all.values.keys.where((String k) => k != 'floors').length;
          if (keys > most) most = keys;
          if (keys > kSpecFilterMaxKeys) problems.add('$type [${g.name}]: $keys keys');
          if (spec.length > kSpecFilterMaxLength) problems.add('$type [${g.name}]: spec of ${spec.length}');
        }
      }
      expect(problems, isEmpty);
      expect(most, 10, reason: 'a villa, a duplex or a palace for rent: the comment beside SPEC_FILTER_MAX says ten');
    });

    test("the app's bound is the server's, read from the server's own files", () {
      final String core = File('../backend/core/src/property-spec-filter.ts').readAsStringSync();
      expect(RegExp(r'export const SPEC_FILTER_MAX = (\d+);').firstMatch(core)?.group(1), '$kSpecFilterMaxKeys');
      final String sql = File('../backend/db/migrations/0490_the_board_filters_by_one_types_own_questions.sql')
          .readAsStringSync();
      expect(RegExp(r'jsonb_array_length\(p_spec\) NOT BETWEEN 1 AND (\d+)').firstMatch(sql)?.group(1),
          '$kSpecFilterMaxKeys');
      final String server = File('../backend/api/src/server.ts').readAsStringSync();
      expect(RegExp(r"spec: \{ type: 'string', maxLength: (\d+) \}").allMatches(server).map((RegExpMatch m) => m.group(1)),
          <String>['$kSpecFilterMaxLength', '$kSpecFilterMaxLength'], reason: 'G1 and G3 alike');
    });
  });
}
