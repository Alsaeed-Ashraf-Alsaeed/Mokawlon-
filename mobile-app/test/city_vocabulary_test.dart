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
      expect(AllCities.places, contains('مكـة المكرمة'));
      expect(AllCities.places, contains('الجـوف'));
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

    testWidgets('finds the tatweel cities from what a person actually types',
        (WidgetTester t) async {
      // The search was a raw `contains`, so 'مكة' — with no tatweel, which no
      // keyboard produces — returned "لا توجد نتائج" for a city in the list.
      await t.pumpWidget(host(includeAll: false));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();

      await t.enterText(find.byType(TextField), 'مكة');
      await t.pumpAndSettle();
      expect(find.text('مكـة المكرمة'), findsOneWidget);

      await t.enterText(find.byType(TextField), 'مكه');
      await t.pumpAndSettle();
      expect(find.text('مكـة المكرمة'), findsOneWidget);

      await t.enterText(find.byType(TextField), 'الجوف');
      await t.pumpAndSettle();
      expect(find.text('الجـوف'), findsOneWidget);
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
