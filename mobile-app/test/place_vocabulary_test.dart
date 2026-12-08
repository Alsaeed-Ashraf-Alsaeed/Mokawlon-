import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/places.dart';
import 'package:real_state/ui/widgets/place_picker.dart';

/// The third rung of the place vocabulary.
///
/// `city_vocabulary_test.dart` pins the guarantee one level up: a stored value
/// and a filter value are the same string. Everything here is the same
/// guarantee applied to the حي, plus the two things that are only true of a
/// district — that its name is not unique in the Kingdom, and that a city is
/// allowed to have none listed.
void main() {
  group('Districts', () {
    test('every district list is keyed on a real city', () {
      // A key that is not an `AllCities.cities` entry is unreachable: no
      // cascade can ever select the city that would open it.
      for (final String city in Districts.byCity.keys) {
        expect(AllCities.places, contains(city), reason: city);
      }
    });

    test('no district list is empty, and none repeats an entry', () {
      // An empty list means "no third rung", which [of] already answers for a
      // city with no key at all — a present-but-empty key is a half-added city.
      for (final MapEntry<String, List<String>> e in Districts.byCity.entries) {
        expect(e.value, isNotEmpty, reason: e.key);
        expect(e.value.toSet().length, e.value.length, reason: e.key);
      }
    });

    test('a city with no districts is a finished answer, not an error', () {
      // Partial coverage is the design: the cascade stops at the city, which is
      // what every city did before this existed.
      expect(Districts.of('رماح'), isEmpty);
      expect(Districts.has('رماح'), isFalse);
      expect(Districts.of(null), isEmpty);
      expect(Districts.of(''), isEmpty);
      expect(Districts.has('الرياض'), isTrue);
    });

    test('isDistrictOf refuses a district of some other city', () {
      expect(Districts.isDistrictOf('الرياض', 'النرجس'), isTrue);
      // النرجس is a Riyadh district. Filed under جدة it is a value no filter
      // can produce and no picker can offer.
      expect(Districts.isDistrictOf('جدة', 'النرجس'), isFalse);
      expect(Districts.isDistrictOf('الرياض', ''), isFalse);
      expect(Districts.isDistrictOf(null, 'النرجس'), isFalse);
    });

    test('the tag is qualified by its city, and cannot pass for a place', () {
      // The reason the tag exists at all: حي الرياض is in الجبيل, and an
      // unqualified 'الرياض' stored as a district would be returned by every
      // search for the capital.
      expect(Districts.tag('الجبيل', 'الرياض'), 'd:الجبيل:الرياض');
      expect(Districts.tag('الرياض', 'النرجس'),
          isNot(Districts.tag('جدة', 'النرجس')));
      // And no tag can collide with a place name, which is what makes it safe
      // to share one `array-contains` field with the city and the region.
      for (final String city in Districts.byCity.keys) {
        for (final String district in Districts.of(city)) {
          final String tag = Districts.tag(city, district);
          expect(tag.startsWith('d:'), isTrue);
          expect(AllCities.cities, isNot(contains(tag)));
        }
      }
    });

    test('a blank half produces no tag at all', () {
      expect(Districts.tag('الرياض', ''), '');
      expect(Districts.tag('', 'النرجس'), '');
      expect(Districts.tag(null, null), '');
    });
  });

  group('AllCities.citiesOf', () {
    test('offers the region seat first, then its governorates', () {
      // الرياض names the province and the city, and the vocabulary has one
      // entry for the pair. Without the seat, somebody in Riyadh proper picks
      // the region and is offered twenty governorates, none of which is home.
      final List<String> cities = AllCities.citiesOf('الرياض');
      expect(cities.first, 'الرياض');
      expect(cities, contains('الدرعية'));
      expect(cities.length, AllCities.regions['الرياض']!.length + 1);
    });

    test('is empty for anything that is not a region', () {
      expect(AllCities.citiesOf('الدرعية'), isEmpty);
      expect(AllCities.citiesOf(''), isEmpty);
      expect(AllCities.citiesOf(null), isEmpty);
    });
  });

  group('PlaceCentres', () {
    test('every centre is keyed on a real place and sits in the Kingdom', () {
      for (final MapEntry<String, PlaceCentre> e in
          PlaceCentres.byPlace.entries) {
        expect(AllCities.places, contains(e.key), reason: e.key);
        // The same box `firestore.rules` refuses a pin outside of. A centre
        // outside it would fly the composer's camera somewhere no listing can
        // be filed.
        expect(e.value.lat, inInclusiveRange(15, 33), reason: e.key);
        expect(e.value.lng, inInclusiveRange(34, 56), reason: e.key);
      }
    });

    test('a city with no centre falls back to its region frame', () {
      // A wide frame is a good answer; an invented coordinate is not.
      expect(PlaceCentres.byPlace.containsKey('رماح'), isFalse);
      expect(PlaceCentres.of('رماح')!.lat,
          PlaceCentres.byPlace['الرياض']!.lat);
    });

    test('says nothing rather than Riyadh when it knows nothing', () {
      // The difference between leaving the camera alone and flying it across
      // the Kingdom for no reason.
      expect(PlaceCentres.of(''), isNull);
      expect(PlaceCentres.of(null), isNull);
      expect(PlaceCentres.of(AllCities.allSentinel), isNull);
    });

    test('closes in when a district is named', () {
      final PlaceCentre city = PlaceCentres.forCityDistrict('الرياض', '')!;
      final PlaceCentre hood =
          PlaceCentres.forCityDistrict('الرياض', 'النرجس')!;
      expect(hood.lat, city.lat);
      expect(hood.zoom, greaterThan(city.zoom));
    });
  });

  group('showPlacePicker', () {
    Future<void> pump(WidgetTester tester, Widget child) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) =>
            MaterialApp(home: child),
      ));
      await tester.pumpAndSettle();
    }

    testWidgets('opens on the regions, and drills down to a city',
        (WidgetTester tester) async {
      PlaceSelection? picked;
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () async {
              picked = await showPlacePicker(context);
            },
            child: const Text('open'),
          );
        }),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('اختر المنطقة'), findsOneWidget);
      // A region, not a city: the flat list this replaces offered both as peers.
      expect(find.text('الدرعية'), findsNothing);

      await tester.tap(find.text('القصيم'));
      await tester.pumpAndSettle();
      expect(find.text('اختر المدينة'), findsOneWidget);
      // The seat is labelled, because two identical strings a row apart is the
      // one place this control can be read as broken when it is not.
      expect(find.text('القصيم (المدينة)'), findsOneWidget);

      // الرس has no district list, so picking it IS the answer.
      await tester.tap(find.text('الرس'));
      await tester.pumpAndSettle();
      expect(picked, const PlaceSelection(city: 'الرس'));
    });

    testWidgets('goes one rung further when the city has districts',
        (WidgetTester tester) async {
      PlaceSelection? picked;
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () async {
              picked = await showPlacePicker(context);
            },
            child: const Text('open'),
          );
        }),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('الرياض'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('الدرعية'));
      await tester.pumpAndSettle();
      expect(find.text('اختر الحي'), findsOneWidget);
      // Always offered: most listings outside the biggest cities have no حي
      // worth naming, and a stage you cannot leave gets answered wrong.
      expect(find.text('كل أحياء الدرعية'), findsOneWidget);

      await tester.tap(find.text('الطريف'));
      await tester.pumpAndSettle();
      expect(picked,
          const PlaceSelection(city: 'الدرعية', district: 'الطريف'));
    });

    testWidgets('reopens on the حي rung when the selection names one',
        (WidgetTester tester) async {
      // الرياض is both a province and a city, so a bare 'الرياض' opens as the
      // province — but one carrying a حي can only have been chosen at the city
      // rung, and reopening should land back there rather than making the
      // reader walk down again with the district forgotten.
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () => showPlacePicker(
              context,
              selected:
                  const PlaceSelection(city: 'الرياض', district: 'النرجس'),
            ),
            child: const Text('open'),
          );
        }),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('اختر الحي'), findsOneWidget);
      expect(find.text('كل أحياء الرياض'), findsOneWidget);
    });

    testWidgets('a bare province still opens on the city rung',
        (WidgetTester tester) async {
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () => showPlacePicker(
              context,
              selected: const PlaceSelection(city: 'الرياض'),
              includeAll: true,
            ),
            child: const Text('open'),
          );
        }),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('اختر المدينة'), findsOneWidget);
    });

    testWidgets('the reset row appears only for a filter',
        (WidgetTester tester) async {
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return Column(children: <Widget>[
            TextButton(
              onPressed: () => showPlacePicker(context, includeAll: true),
              child: const Text('filter'),
            ),
          ]);
        }),
      );

      await tester.tap(find.text('filter'));
      await tester.pumpAndSettle();
      // Without it somebody who picked a city is stuck with one forever.
      expect(find.text('كل المناطق'), findsOneWidget);
    });

    // Found by «الأفضل تقييمًا»'s place filter (14 Nov 2026): the stages shared one list, so a region picked after
    // scrolling opened its cities scrolled as far down, with «كل مدن …» (the whole region, the one row a filter
    // needs) and the first cities above the view.
    testWidgets('a region picked after a scroll opens its cities at the top, «كل مدن …» first',
        (WidgetTester tester) async {
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () => showPlacePicker(context, includeAll: true),
            child: const Text('filter'),
          );
        }),
      );

      await tester.tap(find.text('filter'));
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView).last, const Offset(0, -200));
      await tester.pumpAndSettle();
      expect(tester.state<ScrollableState>(find.byType(Scrollable).last).position.pixels, greaterThan(0),
          reason: 'CONTROL: the regions were scrolled');
      await tester.tap(find.text('المنطقة الشرقية'));
      await tester.pumpAndSettle();
      expect(find.text('اختر المدينة'), findsOneWidget);
      expect(tester.state<ScrollableState>(find.byType(Scrollable).last).position.pixels, 0,
          reason: 'the cities open at their top');
      expect(find.text('كل مدن المنطقة الشرقية'), findsOneWidget, reason: 'the whole region, first and in view');
    });

    testWidgets('search folds the tatweel cities the region list hides',
        (WidgetTester tester) async {
      await pump(
        tester,
        Builder(builder: (BuildContext context) {
          return TextButton(
            onPressed: () => showPlacePicker(context),
            child: const Text('open'),
          );
        }),
      );

      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      // Typed as a keyboard types it, and found (it was spelled with a tatweel until F-sweep F03).
      await tester.enterText(find.byType(TextField), 'مكة');
      await tester.pumpAndSettle();
      expect(find.text('مكة المكرمة'), findsOneWidget);
    });
  });
}
