import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/ui/widgets/city_picker.dart';

/// The city list is a controlled vocabulary, and its whole value is that a
/// stored value and a filter value are the same string. Every case here is a
/// way that guarantee has actually broken in this codebase: the sentinel
/// stored as a place, the sentinel passed to a query as a place, and a city
/// nobody can type.
void main() {
  group('AllCities', () {
    test('places is the list without the sentinel', () {
      expect(AllCities.cities, contains(AllCities.allSentinel));
      expect(AllCities.places, isNot(contains(AllCities.allSentinel)));
      expect(AllCities.places.length, AllCities.cities.length - 1);
    });

    test('isPlace refuses the sentinel that cities.contains accepts', () {
      // The registration validators used `cities.contains`, which is true for
      // 'الكل' — so "all cities" passed as a place of residence and stored an
      // account no city filter can ever return.
      expect(AllCities.cities.contains(AllCities.allSentinel), isTrue);
      expect(AllCities.isPlace(AllCities.allSentinel), isFalse);
      expect(AllCities.isPlace('الرياض'), isTrue);
      expect(AllCities.isPlace(' جدة '), isTrue);
      expect(AllCities.isPlace('مدينة غير موجودة'), isFalse);
      expect(AllCities.isPlace(''), isFalse);
      expect(AllCities.isPlace(null), isFalse);
    });

    test('placeOrNull clears the filter for the sentinel and for blanks', () {
      // Passing either through to `isEqualTo` searches for a city literally
      // named 'الكل' and returns nothing.
      expect(AllCities.placeOrNull(AllCities.allSentinel), isNull);
      expect(AllCities.placeOrNull(''), isNull);
      expect(AllCities.placeOrNull('   '), isNull);
      expect(AllCities.placeOrNull(null), isNull);
      expect(AllCities.placeOrNull(' الرياض '), 'الرياض');
    });

    test('keeps the tatweel spellings the picker writes', () {
      // Both carry U+0640. They look like typos and are not: 'correcting'
      // either would orphan every account already stored under it.
      expect(AllCities.places, contains('مكة المكرمة'));
      expect(AllCities.places, contains('الجوف'));
    });
  });

  group('AllCities.regions', () {
    test('every key is one of the 13 region entries of cities', () {
      // The regions are the entries between the sentinel and the first city.
      final List<String> head = AllCities.cities.skip(1).take(13).toList();
      expect(AllCities.regions.keys.toSet(), head.toSet());
      expect(AllCities.regions, hasLength(13));
    });

    test('every city belongs to exactly one region', () {
      // This is the test that fires when someone appends a city to `cities` and
      // forgets `regions`: the new city is in no region, so filtering its
      // region will not find it — the original bug, reintroduced.
      final List<String> grouped =
          AllCities.regions.values.expand((List<String> c) => c).toList();
      expect(grouped.toSet(), hasLength(grouped.length),
          reason: 'a city is listed under two regions');

      final Set<String> regionNames = AllCities.regions.keys.toSet();
      final Iterable<String> cities =
          AllCities.places.where((String c) => !regionNames.contains(c));
      expect(grouped.toSet(), cities.toSet());
    });

    test('every listed city is a real entry of cities', () {
      for (final String city
          in AllCities.regions.values.expand((List<String> c) => c)) {
        expect(AllCities.cities, contains(city));
      }
    });

    test('a region filter matches the region and its cities', () {
      final List<String> riyadh = AllCities.filterValuesFor('الرياض');
      expect(riyadh.first, 'الرياض');
      // The case the whole map exists for: Diriyah is in the Riyadh region, and
      // a customer filtering الرياض could not see contractors there.
      expect(riyadh, contains('الدرعية'));
      expect(riyadh, contains('الخرج'));
      expect(riyadh, hasLength(21));
    });

    test('a city filter matches only that city', () {
      // The asymmetry is deliberate: expanding a city up to its region would
      // make every city filter return the whole region.
      expect(AllCities.filterValuesFor('الدرعية'), <String>['الدرعية']);
      expect(AllCities.filterValuesFor('جدة'), <String>['جدة']);
    });

    test('no filter for the sentinel or a blank', () {
      // Empty means "add no clause" — never "match nothing".
      expect(AllCities.filterValuesFor(AllCities.allSentinel), isEmpty);
      expect(AllCities.filterValuesFor(''), isEmpty);
      expect(AllCities.filterValuesFor(null), isEmpty);
    });

    test('no region exceeds Firestore\'s 30-value whereIn ceiling', () {
      // Silent limit: Firestore rejects a `whereIn` of more than 30, and the
      // list is append-only, so this is the guard that fires when a region
      // grows past what one query can express.
      for (final String region in AllCities.regions.keys) {
        expect(AllCities.filterValuesFor(region).length, lessThanOrEqualTo(30),
            reason: '$region has outgrown a single whereIn');
      }
    });
  });

  group('showCityPicker', () {
    Widget host({required bool includeAll}) => ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (_, __) => MaterialApp(
            home: Builder(
              builder: (BuildContext context) => ElevatedButton(
                onPressed: () =>
                    showCityPicker(context, includeAll: includeAll),
                child: const Text('open'),
              ),
            ),
          ),
        );

    testWidgets('offers the reset row only when asked', (WidgetTester t) async {
      await t.pumpWidget(host(includeAll: true));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();
      expect(find.text('كل المناطق'), findsOneWidget);
    });

    testWidgets('never offers the sentinel as a place of residence',
        (WidgetTester t) async {
      // A registration form reaches the sheet through [CityField], which cannot
      // set `includeAll` at all — the invariant is structural, and this pins it.
      await t.pumpWidget(host(includeAll: false));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();
      expect(find.text('كل المناطق'), findsNothing);
      expect(find.text(AllCities.allSentinel), findsNothing);
    });

    testWidgets('finds the once-stretched cities from what a person actually types',
        (WidgetTester t) async {
      // The search was a raw `contains`, so 'مكة' returned "لا توجد نتائج" while
      // the list spelled it with a tatweel (until F-sweep F03). The rows are
      // looked for in the list, not anywhere: the box itself now holds the same
      // text as the row it finds.
      Finder row(String name) => find.descendant(of: find.byType(ListView), matching: find.text(name));
      await t.pumpWidget(host(includeAll: false));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();

      await t.enterText(find.byType(TextField), 'مكة');
      await t.pumpAndSettle();
      expect(row('مكة المكرمة'), findsOneWidget);

      await t.enterText(find.byType(TextField), 'مكه');
      await t.pumpAndSettle();
      expect(row('مكة المكرمة'), findsOneWidget);

      await t.enterText(find.byType(TextField), 'الجوف');
      await t.pumpAndSettle();
      expect(row('الجوف'), findsOneWidget);
    });

    testWidgets('still reports nothing for a city that is not listed',
        (WidgetTester t) async {
      await t.pumpWidget(host(includeAll: false));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextField), 'مدينة غير موجودة');
      await t.pumpAndSettle();
      expect(find.text('لا توجد نتائج'), findsOneWidget);
    });
  });
}
