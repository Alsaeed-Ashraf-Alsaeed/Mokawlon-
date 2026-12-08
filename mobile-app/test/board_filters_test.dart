// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's one drawer behind «الفلاتر» (owner, 17 Nov 2026): «الفلترة» — the offer, the place,
// the type, the time — then «الترتيب» — by time, by price, and the price from–to — applied whole on
// «عرض النتائج», a pill on the board for each filter applied, each lifted alone by its «×».
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/properties/board_filters.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'package:real_state/ui/widgets/properties/board_filters_sheet.dart';
import 'no_adverts.dart';

/// One G1 call, every argument the board sends.
typedef _Ask = ({
  PropertyOfferGroup offer,
  String place,
  String district,
  List<String> types,
  String? after,
  PropertySort sort,
  BoardRanges ranges,
  TypeSpecFilters specs,
});

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'النرجس', 'area': 120, 'price': 500000, 'images': <String>[],
      'date': '2026-11-10 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3},
    }, id: id);

class _Reads implements PropertiesReads {
  final List<_Ask> asked = <_Ask>[];
  bool empty = false;

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add((
      offer: offerGroup, place: place, district: district, types: propertyTypes,
      after: postedAfter, sort: sort, ranges: ranges, specs: specs,
    ));
    return PropertiesPage(
      properties: empty ? const <Property>[] : <Property>[_row('p-${asked.length}')],
      cursor: null,
      exhausted: true,
    );
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Future<(_Reads, PropertiesCubit)> _pump(WidgetTester tester, {bool empty = false}) async {
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  tester.view.physicalSize = const Size(400, 800);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final _Reads reads = _Reads()..empty = empty;
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: reads)..bind('');
  final UsersCubit users = UsersCubit();
  addTearDown(properties.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
        noAdvertsProvider(),
      ],
      child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: board.PropertiesPage())),
    ),
  ));
  await tester.pumpAndSettle();
  return (reads, properties);
}

Future<void> _openDrawer(WidgetTester tester) async {
  await tester.tap(_key('boardFiltersButton'));
  await tester.pumpAndSettle();
  expect(find.text('الفلاتر والترتيب'), findsOneWidget);
}

/// Scrolls the drawer until [k] is on screen, not merely built: a lazy list builds past its edge,
/// and a tap there lands on the footer.
Future<void> _reveal(WidgetTester tester, String k, {bool up = false}) async {
  final Finder body =
      find.descendant(of: _key('boardFiltersBody'), matching: find.byType(Scrollable)).first;
  await tester.scrollUntilVisible(_key(k), up ? -150 : 150, scrollable: body);
  await tester.ensureVisible(_key(k));
  await tester.pumpAndSettle();
}

/// Scrolls the drawer to its very end, so its last rows are built. An ABSENCE read anywhere else may be a row the lazy list
/// never built (M29 of pwR5-C1a: «المزيد» drawn under a group with nothing to hold, and the test still green).
Future<void> _toEnd(WidgetTester tester) async {
  await tester.drag(_key('boardFiltersBody'), const Offset(0, -6000));
  await tester.pumpAndSettle();
}

Future<void> _tapIn(WidgetTester tester, String k, {bool up = false}) async {
  await _reveal(tester, k, up: up);
  await tester.tap(_key(k));
  await tester.pumpAndSettle();
}

Future<void> _apply(WidgetTester tester) async {
  await tester.tap(_key('boardFiltersApply'));
  await tester.pumpAndSettle();
}

double _top(WidgetTester tester, String text) => tester.getTopLeft(find.text(text).first).dy;

/// Where [k] sits in the drawer's CONTENT, scrolled or not: its screen top plus how far the body is scrolled. Two keys read
/// at different scroll offsets compare by this, so «above» and «below» mean the order in the list.
double _contentTop(WidgetTester tester, String k) {
  final Finder scrollable = find.descendant(of: _key('boardFiltersBody'), matching: find.byType(Scrollable)).first;
  return tester.getTopLeft(_key(k)).dy + tester.state<ScrollableState>(scrollable).position.pixels;
}

/// The words the apply button draws: «عرض النتائج» and nothing else.
List<String?> _applyWords(WidgetTester tester) => tester
    .widgetList<Text>(find.descendant(of: _key('boardFiltersApply'), matching: find.byType(Text)))
    .map((Text t) => t.data)
    .toList();

void main() {
  group('BoardFilters', () {
    const BoardFilters base = BoardFilters(offerGroup: PropertyOfferGroup.rent);

    test('counts each thing that narrows or reorders, never the offer tab', () {
      expect(base.activeCount, 0);
      expect(base.narrows, isFalse);
      final BoardFilters all = base.copyWith(
        city: 'الرياض',
        district: 'النرجس',
        typeFilter: 'apartment',
        since: postedSinceFor(7),
        sort: PropertySort.priceAsc,
        ranges: const BoardRanges(priceMin: 1, areaMax: 2, rooms: 3, baths: 1),
      );
      expect(all.activeCount, 8);
      expect(base.copyWith(sort: PropertySort.priceDesc).narrows, isFalse, reason: 'an order narrows nothing');
      expect(base.copyWith(sort: PropertySort.priceDesc).activeCount, 1);
      expect(all.cleared(), base, reason: '«مسح الكل» keeps the offer tab');
    });

    test('a new city drops the حي of the old one; the same city keeps it', () {
      final BoardFilters there = base.copyWith(city: 'الرياض', district: 'النرجس');
      expect(there.copyWith(city: 'جدة').district, '');
      expect(there.copyWith(city: 'الرياض').district, 'النرجس');
      expect(there.copyWith(sort: PropertySort.priceAsc).district, 'النرجس');
      expect(there.placeLabel, 'النرجس — الرياض');
      expect(base.placeLabel, 'كل المناطق');
    });

    test('a pill per filter, in the drawer\'s order, each lifting itself alone', () {
      final BoardFilters all = base.copyWith(
        city: 'الرياض',
        typeFilter: PropertyGroup.residential.name,
        since: postedSinceFor(30),
        sort: PropertySort.priceDesc,
        ranges: const BoardRanges(priceMin: 500000, priceMax: 1250000, areaMin: 200, rooms: 3, baths: 2),
      );
      final List<BoardFilterTag> tags = all.tags;
      expect(tags.map((BoardFilterTag t) => t.id).toList(),
          <String>['place', 'type', 'since', 'sort', 'price', 'area', 'rooms', 'baths']);
      expect(tags.map((BoardFilterTag t) => t.label).toList(), <String>[
        'الرياض',
        'سكني',
        'آخر 30 يومًا',
        'السعر: من الأعلى',
        'السعر من 500,000 إلى 1,250,000 ريال',
        'المساحة من 200 م²',
        'الغرف: 3 فأكثر',
        'دورات المياه: 2 فأكثر',
      ]);
      for (final BoardFilterTag tag in tags) {
        expect(tag.without.activeCount, all.activeCount - 1, reason: tag.id);
        expect(tag.without.tags.map((BoardFilterTag t) => t.id), isNot(contains(tag.id)));
      }
      final BoardRanges noPrice = tags[4].without.ranges;
      expect(noPrice, const BoardRanges(areaMin: 200, rooms: 3, baths: 2), reason: 'only the price goes');
      expect(base.copyWith(ranges: const BoardRanges(priceMax: 900)).tags.single.label, 'السعر حتى 900 ريال');
    });

    test('type labels and groups', () {
      expect(boardTypeLabel(''), 'كل الأنواع');
      expect(boardTypeLabel('apartment'), kPropertyTypes['apartment']!.label);
      expect(boardTypeLabel(PropertyGroup.land.name), PropertyGroup.land.label);
      expect(boardTypeGroup('apartment'), PropertyGroup.residential);
      expect(boardTypeGroup(PropertyGroup.commercial.name), PropertyGroup.commercial);
      expect(boardTypeGroup('no-such'), isNull);
    });

    // Item 53 (pathwalk round 5, owner 27 Nov: «add them»; reviews C-53-2 and H1): the rooms chips and the bathroom chips are
    // each offered by the questions the SERVER matches, one param at a time. A type's form asks `rooms`, `roomsCount` or
    // `bedrooms` (G1 reads all three as rooms: `greatest(rooms, bedrooms)`) and `bathrooms`, and once a count is chosen the
    // server leaves out every advert whose type states none. So a group offers a count when one of its types is asked it:
    //   rooms:     apartment, floor, villa, duplex, townhouse, traditionalHouse, palace, annex, hotelApartment, workerHousing
    //              (rooms); restHouse and chalet (bedrooms); office and clinic (rooms); hotel (roomsCount);
    //   bathrooms: those residential types and studio, restHouse, chalet, camp, office, clinic and gym.
    //   none:      every type of صناعي, أراضٍ, مواقف ومساحات and قيد الإنشاء.
    // The table is written by hand from the catalogue's questions (the built database's spec_fields agrees, row for row), never
    // read back from the rule. The old rule («not land, not space») offered both counts under صناعي and قيد الإنشاء, which can
    // only answer an empty board; its first rewrite read the hand list of FILTERS instead and withheld rooms and bathrooms from
    // ترفيهي and bathrooms from تجاري, whose adverts the server does match.
    test('a group offers a count where one of its types is asked it, whichever question that is: rooms and bathrooms each', () {
      const List<int> chips = <int>[1, 2, 3, 4, 5];
      const Map<String, (bool, bool)> expected = <String, (bool, bool)>{
        '': (true, true),
        'residential': (true, true),
        'leisure': (true, true),
        'commercial': (true, true),
        'industrial': (false, false),
        'land': (false, false),
        'space': (false, false),
        'underConstruction': (false, false),
      };
      for (final PropertyOfferGroup offer in PropertyOfferGroup.values) {
        expected.forEach((String filter, (bool, bool) has) {
          final String why = '$filter under ${offer.name}';
          expect(boardCountSteps(filter, offer, 'rooms'), has.$1 ? chips : isEmpty, reason: 'rooms, $why');
          expect(boardCountSteps(filter, offer, 'baths'), has.$2 ? chips : isEmpty, reason: 'bathrooms, $why');
        });
      }
      expect(PropertyOfferGroup.values, hasLength(4), reason: 'sale, rent, wanted and other: the table above ran under each');
      expect(expected.keys.where((String k) => k.isNotEmpty).toSet(), PropertyGroup.values.map((PropertyGroup g) => g.name).toSet(),
          reason: 'every group is in the table');
      for (final PropertyTypeSpec t in typesInGroup(PropertyGroup.land)) {
        expect(boardCountSteps(t.key, PropertyOfferGroup.sale, 'rooms'), isEmpty, reason: t.key);
      }
    });

    test('a count held is dropped only where nothing the board covers could match it, each on its own', () {
      const BoardFilters held = BoardFilters(
          offerGroup: PropertyOfferGroup.sale, ranges: BoardRanges(rooms: 3, baths: 2, areaMin: 100));
      expect(held.copyWith(typeFilter: 'commercial').ranges, held.ranges, reason: 'a hotel has rooms; a clinic, a gym and an office bathrooms');
      expect(held.copyWith(typeFilter: 'leisure').ranges, held.ranges, reason: 'a chalet has bedrooms (rooms) and bathrooms');
      expect(held.copyWith(typeFilter: 'residential').ranges, held.ranges);
      expect(held.copyWith(typeFilter: 'industrial').ranges, const BoardRanges(areaMin: 100));
      expect(held.copyWith(typeFilter: 'underConstruction').ranges, const BoardRanges(areaMin: 100));
      expect(held.copyWith(typeFilter: 'gym').ranges, const BoardRanges(baths: 2, areaMin: 100),
          reason: 'one type: a gym is asked its bathrooms, not rooms');
      expect(held.copyWith(typeFilter: 'hotel').ranges, const BoardRanges(rooms: 3, areaMin: 100),
          reason: 'a hotel is asked its rooms, not bathrooms');
      expect(held.copyWith(typeFilter: 'warehouse').ranges, const BoardRanges(areaMin: 100));
    });

    test('digits: grouped, and Arabic-Indic and Eastern Arabic read as 0–9', () {
      expect(groupDigits(7), '7');
      expect(groupDigits(1000), '1,000');
      expect(groupDigits(100000), '100,000');
      expect(groupDigits(1250000), '1,250,000');
      expect(asciiDigits('٥٠٠٬٠٠٠'), '500000');
      expect(asciiDigits('۱۲۳'), '123');
      expect(asciiDigits('1,250 ريال'), '1250');
    });
  });

  test('every order the app offers is one G1 takes: the server\'s SORTS names each PropertySort, and nothing else', () {
    // ONE PUSH WITH THE SERVER: a Dart order the server does not know is a 400 on the board, and the board an error.
    final String core = File('../backend/core/src/properties.ts').readAsStringSync();
    final RegExpMatch? m = RegExp(r"export const SORTS = \[([^\]]*)\] as const;").firstMatch(core);
    expect(m, isNotNull, reason: 'properties.ts no longer declares SORTS where this reads it');
    final Set<String> server = RegExp(r"'([A-Za-z]+)'").allMatches(m!.group(1)!).map((RegExpMatch x) => x.group(1)!).toSet();
    expect(PropertySort.values.map((PropertySort s) => s.name).toSet(), server);
    expect(kPropertySortLabel.keys.toSet(), PropertySort.values.toSet(), reason: 'every order has a pill label');
  });

  group('GroupedDigitsFormatter', () {
    TextEditingValue type(String text, {int? caret, int max = 11}) => GroupedDigitsFormatter(max).formatEditUpdate(
          TextEditingValue.empty,
          TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length)),
        );

    test('groups, reads Arabic digits, drops leading zeros and anything not a digit', () {
      expect(type('1250000').text, '1,250,000');
      expect(type('١٢٥٠٠٠٠').text, '1,250,000');
      expect(type('0050').text, '50');
      expect(type('12a3').text, '123');
      expect(type('').text, '');
      expect(type('ريال').text, '');
    });

    test('refuses a digit past the cap rather than clamping', () {
      const TextEditingValue old = TextEditingValue(text: '9,999,999');
      final TextEditingValue next = GroupedDigitsFormatter(7).formatEditUpdate(
          old, const TextEditingValue(text: '9,999,9990', selection: TextSelection.collapsed(offset: 10)));
      expect(next, old);
    });

    test('the caret stays after the digit it followed', () {
      // «1,00|0» with a 5 typed at the caret: «1,005|0» → «10,05|0».
      final TextEditingValue v = type('1,0050', caret: 5);
      expect(v.text, '10,050');
      expect(v.selection.baseOffset, 5);
      expect(type('1000').selection.baseOffset, 5, reason: 'at the end, after the separator');
    });
  });

  group('the drawer', () {
    testWidgets('«الفلاتر» opens one drawer in the owner\'s order: offer, place, type, time, then the orders',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      // The area and the rooms follow the type, before the time (owner, 27 Nov 2026, «add them»): the list is long enough
      // now that each title is scrolled to before its place in the CONTENT is read.
      final List<String> order = <String>['الفلترة', 'نوع العرض', 'الموقع', 'نوع العقار', 'المساحة', 'عدد الغرف', 'تاريخ النشر'];
      double? above;
      for (final String title in order) {
        final Finder body =
            find.descendant(of: _key('boardFiltersBody'), matching: find.byType(Scrollable)).first;
        await tester.scrollUntilVisible(find.text(title), 150, scrollable: body);
        await tester.pumpAndSettle();
        final double at = tester.getTopLeft(find.text(title).first).dy + tester.state<ScrollableState>(body).position.pixels;
        if (above != null) expect(at, greaterThan(above), reason: title);
        above = at;
      }
      await _reveal(tester, 'sort-priceDesc');
      final List<String> sorts = <String>['الترتيب', 'حسب الوقت', 'الأحدث أولًا', 'الأقدم أولًا', 'حسب السعر',
        'من الأقل سعرًا إلى الأعلى', 'من الأعلى سعرًا إلى الأقل'];
      for (int i = 1; i < sorts.length; i++) {
        expect(_top(tester, sorts[i]), greaterThan(_top(tester, sorts[i - 1])), reason: sorts[i]);
      }
      await _reveal(tester, 'price-max');
      expect(find.text('نطاق السعر'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a whole set is sent in ONE read on «عرض النتائج», and a pill drawn for each',
        (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester);
      expect(reads.asked, hasLength(1));
      await _openDrawer(tester);

      await _tapIn(tester, 'offer-rent');
      await _tapIn(tester, 'type-residential');
      expect(find.text('أنواع سكني'), findsOneWidget, reason: 'the group opens its types');
      await _tapIn(tester, 'type-apartment');
      await _tapIn(tester, 'since-7');
      await _tapIn(tester, 'sort-priceAsc');
      expect(find.text('الإعلانات التي بلا سعر تظهر في آخر القائمة'), findsOneWidget);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '٥٠٠٠٠٠');
      await tester.enterText(_key('price-max'), '900000');
      await tester.pumpAndSettle();
      expect(find.widgetWithText(TextField, '500,000'), findsOneWidget, reason: 'Arabic digits, grouped');
      expect(reads.asked, hasLength(1), reason: 'nothing is read while the drawer is a draft');
      expect(find.descendant(of: _key('boardFiltersCount'), matching: find.text('4')), findsOneWidget,
          reason: 'the count sits in the header, apart from the button');

      await _apply(tester);
      expect(reads.asked, hasLength(2), reason: 'one read for the whole set');
      final _Ask ask = reads.asked.last;
      expect(ask.offer, PropertyOfferGroup.rent);
      expect(ask.types, <String>['apartment']);
      expect(ask.after, postedSinceFor(7).cutoff);
      expect(ask.sort, PropertySort.priceAsc);
      expect(ask.ranges, const BoardRanges(priceMin: 500000, priceMax: 900000));
      expect(cubit.boardOfferGroup, PropertyOfferGroup.rent);

      for (final String id in <String>['type', 'since', 'sort', 'price']) {
        expect(_key('applied-$id'), findsOneWidget, reason: id);
      }
      expect(find.text('السعر من 500,000 إلى 900,000 ريال'), findsOneWidget);
      expect(find.descendant(of: _key('boardFiltersButton'), matching: find.text('4')), findsOneWidget);

      // One pill's «×»: that filter alone is lifted.
      await tester.ensureVisible(_key('remove-since'));
      await tester.tap(_key('remove-since'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.after, isNull);
      expect(reads.asked.last.types, <String>['apartment']);
      expect(reads.asked.last.sort, PropertySort.priceAsc);
      expect(reads.asked.last.ranges, const BoardRanges(priceMin: 500000, priceMax: 900000));
      expect(_key('applied-since'), findsNothing);

      // The row's «مسح الكل»: every filter, the offer tab kept.
      await tester.ensureVisible(find.text('مسح الكل'));
      await tester.tap(find.text('مسح الكل'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.offer, PropertyOfferGroup.rent);
      expect(reads.asked.last.types, isEmpty);
      expect(reads.asked.last.sort, PropertySort.newest);
      expect(reads.asked.last.ranges, BoardRanges.none);
      expect(_key('boardAppliedTags'), findsNothing);
    });

    testWidgets('«الأقدم أولًا» (owner, 17 Nov 2026) is sent as oldest, says nothing about prices, and is a pill',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-oldest');
      expect(tester.widget<Semantics>(_key('sort-oldest')).properties.selected, isTrue);
      expect(tester.widget<Semantics>(_key('sort-newest')).properties.selected, isFalse, reason: 'one order at a time');
      expect(find.text('الإعلانات التي بلا سعر تظهر في آخر القائمة'), findsNothing,
          reason: 'a date order has no unpriced tail');
      await _apply(tester);
      expect(reads.asked.last.sort, PropertySort.oldest);
      expect(find.descendant(of: _key('applied-sort'), matching: find.text('الأقدم')), findsOneWidget);
      await tester.tap(_key('remove-sort'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.sort, PropertySort.newest, reason: 'its «×» goes back to the default order');
    });

    testWidgets('closed without «عرض النتائج», nothing changes and nothing is read', (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'offer-wanted');
      await _tapIn(tester, 'since-1');
      await tester.tap(find.byTooltip('إغلاق'));
      await tester.pumpAndSettle();
      expect(reads.asked, hasLength(1));
      expect(cubit.boardOfferGroup, PropertyOfferGroup.sale);
      expect(cubit.boardSince, kAnyTime);

      await _openDrawer(tester);
      final Semantics sale = tester.widget<Semantics>(_key('offer-sale'));
      expect(sale.properties.selected, isTrue, reason: 'a dismissed draft is forgotten');
    });

    testWidgets('a «من» above the «إلى» says so and cannot be applied', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '900000');
      await tester.enterText(_key('price-max'), '500000');
      await tester.pumpAndSettle();
      expect(find.text('الحد الأدنى للسعر أكبر من الحد الأعلى'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_key('boardFiltersApply')).onPressed, isNull);
      await tester.enterText(_key('price-max'), '950000');
      await tester.pumpAndSettle();
      expect(find.text('الحد الأدنى للسعر أكبر من الحد الأعلى'), findsNothing);
      await _apply(tester);
      expect(reads.asked.last.ranges, const BoardRanges(priceMin: 900000, priceMax: 950000));
    });

    testWidgets('land hides rooms and bathrooms and drops a count chosen before', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'rooms-3');
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'baths-2');
      await _tapIn(tester, 'type-land', up: true);
      await _reveal(tester, 'area-max');
      expect(_key('rooms-3'), findsNothing);
      expect(_key('baths-2'), findsNothing);
      await _apply(tester);
      expect(reads.asked.last.ranges, BoardRanges.none);
      expect(reads.asked.last.types, typesInGroup(PropertyGroup.land).map((PropertyTypeSpec t) => t.key).toList());
    });

    testWidgets('the drawer\'s «مسح الكل» resets the draft, keeps the offer, and applies only on «عرض النتائج»',
        (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester);
      await cubit.loadBoard(
        offerGroup: PropertyOfferGroup.rent,
        typeFilter: 'villa',
        sort: PropertySort.priceDesc,
        ranges: const BoardRanges(areaMin: 300, baths: 2),
      );
      await tester.pumpAndSettle();
      final int before = reads.asked.length;
      await _openDrawer(tester);
      await _reveal(tester, 'baths-2');
      expect(tester.widget<Semantics>(_key('baths-2')).properties.selected, isTrue,
          reason: '«المزيد من الفلاتر» opens itself on what is applied in it');
      await tester.tap(find.text('مسح الكل').last);
      await tester.pumpAndSettle();
      expect(reads.asked.length, before);
      expect(find.text('عرض النتائج'), findsOneWidget);
      await _apply(tester);
      expect(reads.asked.last.offer, PropertyOfferGroup.rent);
      expect(reads.asked.last.types, isEmpty);
      expect(reads.asked.last.sort, PropertySort.newest);
      expect(reads.asked.last.ranges, BoardRanges.none);
    });

    testWidgets('an empty board under filters offers the way out', (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester, empty: true);
      expect(find.text('لا توجد عقارات في هذا القسم بعد — كن أول من يضيف'), findsOneWidget);
      expect(_key('boardEmptyClear'), findsNothing);
      await cubit.loadBoard(city: 'الرياض', since: postedSinceFor(1));
      await tester.pumpAndSettle();
      expect(find.text('لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'), findsOneWidget);
      await tester.tap(_key('boardEmptyClear'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.place, '');
      expect(reads.asked.last.after, isNull);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the offer tabs on the board and the drawer\'s offer are one choice', (WidgetTester tester) async {
      final (_, PropertiesCubit cubit) = await _pump(tester);
      await tester.tap(find.widgetWithText(ChoiceChip, 'للإيجار'));
      await tester.pumpAndSettle();
      expect(cubit.boardOfferGroup, PropertyOfferGroup.rent);
      await _openDrawer(tester);
      expect(tester.widget<Semantics>(_key('offer-rent')).properties.selected, isTrue);
      await _tapIn(tester, 'offer-other');
      await _apply(tester);
      final ChoiceChip other = tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'أخرى'));
      expect(other.selected, isTrue);
    });
  });

  // pfields batch 5 (owner, 19 Nov 2026, first-hand: «the filters should show the filters that are linked to that type
  // only»). Expected values from the catalogue's own words, written out by hand.
  group("one type's own filters in the drawer", () {
    bool selected(WidgetTester tester, String k) => tester.widget<Semantics>(_key(k)).properties.selected ?? false;

    testWidgets('an apartment for rent: «مواصفات شقة» follows the type, its filters reach the read, a pill for each',
        (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester);
      await _openDrawer(tester);
      expect(_key('boardTypeSpecs'), findsNothing, reason: 'every type: no type of its own');
      await _tapIn(tester, 'offer-rent');
      await _tapIn(tester, 'type-residential');
      expect(_key('boardTypeSpecs'), findsNothing, reason: 'a group: no type of its own');
      await _tapIn(tester, 'type-apartment');
      await _reveal(tester, 'boardTypeSpecs');
      expect(find.text('مواصفات شقة'), findsOneWidget);
      for (final String title in <String>['المزايا', 'الدور', 'التأثيث', 'الفئة', 'حالة العقار']) {
        expect(find.descendant(of: _key('boardTypeSpecs'), matching: find.text(title)), findsOneWidget, reason: title);
      }
      // The counts are never in this block: the rooms follow it in the open section, the bathrooms and floors sit under
      // «المزيد من الفلاتر». Checked by key, not by words: an apartment's rooms are «عدد غرف النوم», and a check on
      // «عدد الغرف» passed with them drawn here (b5mut M25). The floor's «الكل», found, shows the keys are this block's.
      expect(_key('spec-floorNumber-any'), findsOneWidget);
      expect(_key('spec-rooms-any'), findsNothing);
      expect(_key('spec-bathrooms-any'), findsNothing);
      expect(find.descendant(of: _key('spec-floorNumber-0'), matching: find.text('الأرضي')), findsOneWidget,
          reason: 'at most the ground floor');
      await _tapIn(tester, 'spec-elevator');
      await _tapIn(tester, 'spec-floorNumber-3');
      await _tapIn(tester, 'spec-allowedOccupants-عوائل');
      // An option tapped twice is off again; a third tap takes it.
      await _tapIn(tester, 'spec-furnished-مفروشة بالكامل');
      expect(selected(tester, 'spec-furnished-مفروشة بالكامل'), isTrue);
      await _tapIn(tester, 'spec-furnished-مفروشة بالكامل');
      expect(selected(tester, 'spec-furnished-مفروشة بالكامل'), isFalse);
      await _tapIn(tester, 'spec-furnished-مفروشة بالكامل');
      expect(selected(tester, 'spec-elevator'), isTrue);
      expect(find.descendant(of: _key('boardFiltersCount'), matching: find.text('5')), findsOneWidget,
          reason: 'the type and its four filters');
      expect(reads.asked, hasLength(1), reason: 'nothing is read while the drawer is a draft');

      await _apply(tester);
      expect(reads.asked, hasLength(2));
      expect(reads.asked.last.types, <String>['apartment']);
      expect(reads.asked.last.specs.query, <String, String>{
        'spec': '{"allowedOccupants":["عوائل"],"elevator":true,"floorNumber":{"max":3},"furnished":["مفروشة بالكامل"]}',
      });
      for (final String id in <String>['spec-floorNumber', 'spec-elevator', 'spec-furnished', 'spec-allowedOccupants']) {
        expect(_key('applied-$id'), findsOneWidget, reason: id);
      }
      expect(find.text('الدور: حتى 3'), findsOneWidget);
      expect(find.text('مصعد'), findsOneWidget);
      expect(find.descendant(of: _key('boardFiltersButton'), matching: find.text('5')), findsOneWidget);

      // Read again (a return to the tab, a push heard): the same question, the type's own filters in it.
      final TypeSpecFilters applied = reads.asked.last.specs;
      await cubit.readBoardAgain();
      await tester.pumpAndSettle();
      expect(reads.asked, hasLength(3));
      expect(reads.asked.last.specs, applied);

      await tester.ensureVisible(_key('remove-spec-elevator'));
      await tester.tap(_key('remove-spec-elevator'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.specs.values.keys.toSet(), <String>{'allowedOccupants', 'floorNumber', 'furnished'});
      expect(reads.asked.last.types, <String>['apartment']);
    });

    testWidgets('the tab turned to للبيع drops «الفئة» and keeps the rest; a bed space is not offered there',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'offer-rent');
      await _tapIn(tester, 'type-residential');
      expect(_key('type-bedSpace'), findsOneWidget);
      await _tapIn(tester, 'type-apartment');
      await _tapIn(tester, 'spec-elevator');
      await _tapIn(tester, 'spec-allowedOccupants-عوائل');
      await _tapIn(tester, 'offer-sale', up: true);
      expect(_key('type-bedSpace'), findsNothing, reason: 'a bed space is never for sale');
      expect(_key('type-apartment'), findsOneWidget);
      await _reveal(tester, 'boardTypeSpecs');
      expect(_key('spec-allowedOccupants-عوائل'), findsNothing, reason: '«الفئة» is a rent question');
      expect(selected(tester, 'spec-elevator'), isTrue);
      await _apply(tester);
      expect(reads.asked.last.offer, PropertyOfferGroup.sale);
      expect(reads.asked.last.specs.query, <String, String>{'spec': '{"elevator":true}'});
    });

    testWidgets('a bed space shows no area, no rooms and no bathrooms; its own filters do', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      // An area «من» above its «إلى»: the error holds «عرض النتائج» shut while the area is shown.
      await tester.enterText(_key('area-min'), '500');
      await tester.enterText(_key('area-max'), '100');
      await tester.pumpAndSettle();
      expect(tester.widget<ElevatedButton>(_key('boardFiltersApply')).onPressed, isNull);
      await _tapIn(tester, 'rooms-3');
      await _tapIn(tester, 'offer-rent', up: true);
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-bedSpace');
      expect(find.text('مواصفات سرير في سكن مشترك'), findsOneWidget);
      expect(_key('area-min'), findsNothing);
      expect(_key('rooms-any'), findsNothing);
      expect(_key('baths-any'), findsNothing);
      expect(tester.widget<ElevatedButton>(_key('boardFiltersApply')).onPressed, isNotNull,
          reason: 'an error in a hidden block holds nothing shut');
      await _tapIn(tester, 'spec-bedsInRoom-3');
      await _tapIn(tester, 'spec-internet');
      await _apply(tester);
      expect(reads.asked.last.types, <String>['bedSpace']);
      expect(reads.asked.last.ranges, BoardRanges.none, reason: 'an area and rooms typed before go: a bed has neither');
      expect(reads.asked.last.specs.query, <String, String>{'spec': '{"bedsInRoom":{"max":3},"internet":true}'});
      expect(find.text('عدد الأشخاص في الغرفة: حتى 3'), findsOneWidget);
    });

    testWidgets("a hotel counts its rooms in tens, sent as G1's rooms; a villa's floors are chips beside its rooms",
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-commercial');
      await _tapIn(tester, 'type-hotel');
      await _reveal(tester, 'rooms-any');
      expect(_key('rooms-3'), findsNothing);
      await _toEnd(tester);
      expect(_key('baths-any'), findsNothing, reason: 'a hotel lists no bathroom count');
      expect(_key('boardFiltersMore'), findsNothing, reason: 'a hotel has neither bathrooms nor floors to hold there');
      await _tapIn(tester, 'rooms-20', up: true);
      await _apply(tester);
      expect(reads.asked.last.types, <String>['hotel']);
      expect(reads.asked.last.ranges, const BoardRanges(rooms: 20));
      expect(reads.asked.last.specs, TypeSpecFilters.none);

      await _openDrawer(tester);
      await _tapIn(tester, 'type-residential', up: true);
      await _tapIn(tester, 'type-villa');
      await _reveal(tester, 'area-min');
      expect(find.text('مساحة الأرض'), findsOneWidget, reason: "the area in the villa's own words");
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'floors-2');
      await _apply(tester);
      expect(reads.asked.last.types, <String>['villa']);
      expect(reads.asked.last.specs.query, <String, String>{'floors': '2'});
      expect(find.text('عدد الأدوار: 2 فأكثر'), findsOneWidget);
    });

    testWidgets('floors applied reopen «المزيد من الفلاتر» by themselves: a closed section never hides a filter',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-villa');
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'floors-3');
      await _apply(tester);
      expect(reads.asked.last.specs.query, <String, String>{'floors': '3'});
      expect(reads.asked.last.ranges, BoardRanges.none, reason: 'only the floors');
      await _openDrawer(tester);
      await _reveal(tester, 'floors-3');
      expect(selected(tester, 'floors-3'), isTrue);
    });

    testWidgets("a tab tapped on the board with a bed space picked drops the type and its filters: never a 400",
        (WidgetTester tester) async {
      final (_Reads reads, PropertiesCubit cubit) = await _pump(tester);
      await tester.tap(find.widgetWithText(ChoiceChip, 'للإيجار'));
      await tester.pumpAndSettle();
      await _openDrawer(tester);
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-bedSpace');
      await _tapIn(tester, 'spec-internet');
      await _apply(tester);
      expect(reads.asked.last.types, <String>['bedSpace']);
      expect(reads.asked.last.specs.query, <String, String>{'spec': '{"internet":true}'});

      await tester.tap(find.widgetWithText(ChoiceChip, 'للبيع'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.offer, PropertyOfferGroup.sale);
      expect(reads.asked.last.types, isEmpty);
      expect(reads.asked.last.specs, TypeSpecFilters.none);
      expect(cubit.boardTypeFilter, '');
      expect(_key('applied-spec-internet'), findsNothing);
    });
  });
  // Pathwalk round 5, item 53 (owner, 27 Nov: «add them»). The area and the rooms were built all along, hidden under the
  // collapsed «المزيد من الفلاتر», and the walk read that as «no rooms or area filter». They are in the open section now,
  // after the type's own filters; the bathrooms and the floors stay behind «المزيد من الفلاتر».
  group('the drawer: the area and the rooms are in the open section, the bathrooms and floors behind «المزيد من الفلاتر»', () {
    bool selected(WidgetTester tester, String k) => tester.widget<Semantics>(_key(k)).properties.selected ?? false;

    const String roomsHint = 'عند اختيار عدد الغرف لا تظهر العقارات التي ليس لها غرف، كالأراضي والمحلات.';
    const String bathsHint = 'عند اختيار عدد دورات المياه لا تظهر العقارات التي ليس لها دورات مياه.';

    testWidgets('with nothing tapped, the area and the rooms are in the list: after the type, before the time, above «المزيد»',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      final Map<String, double> tops = <String, double>{};
      for (final String k in <String>['type-all', 'area-min', 'area-max', 'rooms-any', 'rooms-3', 'since-7', 'boardFiltersMore']) {
        await _reveal(tester, k);
        tops[k] = _contentTop(tester, k);
        if (k == 'area-min') expect(find.text('المساحة'), findsOneWidget);
        if (k == 'rooms-any') expect(find.text('عدد الغرف'), findsOneWidget);
      }
      final List<String> order = <String>['type-all', 'area-min', 'rooms-any', 'since-7', 'boardFiltersMore'];
      for (int i = 1; i < order.length; i++) {
        expect(tops[order[i]]!, greaterThan(tops[order[i - 1]]!), reason: '${order[i]} comes after ${order[i - 1]}');
      }
      expect(tops['area-max'], tops['area-min'], reason: 'the two ends of the area sit on one row');
      expect(_key('baths-any'), findsNothing, reason: 'the bathrooms are still behind the closed row');
    });

    testWidgets('under a type with its own filters the area and the rooms follow «مواصفات …», not precede them',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-villa');
      final Map<String, double> tops = <String, double>{};
      for (final String k in <String>['boardTypeSpecs', 'area-min', 'rooms-any', 'since-7']) {
        await _reveal(tester, k);
        tops[k] = _contentTop(tester, k);
      }
      expect(tops['area-min']!, greaterThan(tops['boardTypeSpecs']!));
      expect(tops['rooms-any']!, greaterThan(tops['area-min']!));
      expect(tops['since-7']!, greaterThan(tops['rooms-any']!));
    });

    testWidgets('the bathrooms and the floors stay behind «المزيد من الفلاتر», shut until tapped, and tapping opens them',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-residential');
      await _tapIn(tester, 'type-villa');
      await _reveal(tester, 'boardFiltersMore');
      final double more = _contentTop(tester, 'boardFiltersMore');
      expect(_key('baths-any'), findsNothing);
      expect(_key('floors-any'), findsNothing);
      await _reveal(tester, 'rooms-any', up: true);
      expect(_contentTop(tester, 'rooms-any'), lessThan(more), reason: 'the rooms are above the row now');
      await _tapIn(tester, 'boardFiltersMore');
      expect(_key('baths-any'), findsOneWidget);
      expect(_key('floors-any'), findsOneWidget);
      await _reveal(tester, 'baths-any');
      expect(_contentTop(tester, 'baths-any'), greaterThan(more));
      await _reveal(tester, 'area-min', up: true);
      expect(_key('area-min'), findsOneWidget, reason: 'the area is not repeated down there');
      await _reveal(tester, 'rooms-any');
      expect(_key('rooms-any'), findsOneWidget, reason: 'nor the rooms');
    });

    testWidgets('an area and rooms applied leave «المزيد» shut and uncounted; a bathroom count applied opens it, counted once',
        (WidgetTester tester) async {
      final (_, PropertiesCubit cubit) = await _pump(tester);
      await cubit.loadBoard(ranges: const BoardRanges(areaMin: 100, rooms: 3));
      await tester.pumpAndSettle();
      await _openDrawer(tester);
      await _reveal(tester, 'area-min');
      expect(find.widgetWithText(TextField, '100'), findsOneWidget, reason: 'the area applied, in sight with nothing opened');
      await _reveal(tester, 'rooms-3');
      expect(selected(tester, 'rooms-3'), isTrue, reason: 'applied, and in sight with nothing opened');
      await _reveal(tester, 'boardFiltersMore');
      expect(_key('baths-any'), findsNothing, reason: 'nothing behind the row is applied, so it stays shut');
      expect(find.descendant(of: _key('boardFiltersMore'), matching: find.byType(Text)), findsOneWidget,
          reason: 'the row carries no count for the area and the rooms');
      await tester.tap(find.byTooltip('إغلاق'));
      await tester.pumpAndSettle();

      await cubit.loadBoard(ranges: const BoardRanges(areaMin: 100, rooms: 3, baths: 2));
      await tester.pumpAndSettle();
      await _openDrawer(tester);
      await _reveal(tester, 'baths-2');
      expect(selected(tester, 'baths-2'), isTrue, reason: 'a bathroom count applied opens the row by itself');
      expect(find.descendant(of: _key('boardFiltersMore'), matching: find.text('1')), findsOneWidget,
          reason: 'one thing is applied behind the row: the bathrooms');
    });

    testWidgets('one type with no rooms (a shop) shows no rooms block, keeps its area, and drops a count chosen before',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'rooms-3');
      await _tapIn(tester, 'type-commercial', up: true);
      expect(_key('rooms-3'), findsOneWidget, reason: 'a hotel is commercial: the group still counts rooms');
      await _tapIn(tester, 'type-shop');
      final String shopArea = boardAreaLabel('shop', PropertyOfferGroup.sale)!;
      expect(shopArea, isNot('المساحة'), reason: "the area in the shop's own words");
      await _reveal(tester, 'area-min');
      expect(find.text(shopArea), findsOneWidget);
      expect(_key('rooms-any'), findsNothing);
      expect(find.text('عدد الغرف'), findsNothing);
      expect(_key('boardRoomsHint'), findsNothing);
      await tester.enterText(_key('area-min'), '100');
      await tester.pumpAndSettle();
      await _apply(tester);
      expect(reads.asked.last.types, <String>['shop']);
      expect(reads.asked.last.ranges, const BoardRanges(areaMin: 100), reason: 'the stale rooms went, the area stayed');
    });

    testWidgets('industrial, land, space and off-plan show no rooms chips, no bathrooms and no «المزيد»: nothing there states a count',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      for (final String group in <String>['industrial', 'land', 'space', 'underConstruction']) {
        await _tapIn(tester, 'type-$group', up: true);
        await _reveal(tester, 'area-min');
        expect(_key('rooms-any'), findsNothing, reason: '$group: rooms');
        expect(_key('rooms-3'), findsNothing, reason: '$group: rooms');
        expect(find.text('عدد الغرف'), findsNothing, reason: '$group: rooms title');
        expect(_key('boardRoomsHint'), findsNothing, reason: '$group: the hint has nothing to say');
        await _toEnd(tester);
        expect(_key('baths-any'), findsNothing, reason: '$group: bathrooms');
        expect(_key('boardFiltersMore'), findsNothing, reason: '$group: nothing left to hold behind the row');
      }
      // The control: at the same end of the same list, a group that HAS bathrooms shows the row, so the absences above are real.
      await _tapIn(tester, 'type-residential', up: true);
      await _toEnd(tester);
      expect(_key('boardFiltersMore'), findsOneWidget, reason: 'control: the row is there when there is something to hold');
      expect(reads.asked, hasLength(1));
    });

    testWidgets('ترفيهي and تجاري keep rooms and bathrooms: a chalet\'s bedrooms and a clinic\'s or a gym\'s counts answer them (review H1)',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'boardFiltersMore');
      for (final String group in <String>['leisure', 'commercial']) {
        await _tapIn(tester, 'type-$group', up: true);
        await _reveal(tester, 'rooms-any');
        expect(_key('rooms-3'), findsOneWidget, reason: '$group: rooms');
        expect(find.text('عدد الغرف'), findsOneWidget, reason: '$group: the group has one title for them');
        await _toEnd(tester);
        expect(_key('boardFiltersMore'), findsOneWidget, reason: '$group: the row that holds the bathrooms');
        expect(_key('baths-any'), findsOneWidget, reason: '$group: bathrooms');
      }
      await _tapIn(tester, 'baths-2');
      await _reveal(tester, 'rooms-2', up: true);
      await tester.tap(_key('rooms-2'));
      await tester.pumpAndSettle();
      await _apply(tester);
      expect(reads.asked.last.types, typesInGroup(PropertyGroup.commercial).map((PropertyTypeSpec t) => t.key).toList());
      expect(reads.asked.last.ranges, const BoardRanges(rooms: 2, baths: 2), reason: 'both are sent: neither is dropped');
    });

    testWidgets('a chalet alone offers its bedrooms in the form\'s own words and sends them as rooms, and its bathrooms',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-leisure');
      await _tapIn(tester, 'type-chalet');
      await _reveal(tester, 'rooms-any');
      expect(find.text('عدد غرف النوم'), findsOneWidget, reason: 'the chalet asks `bedrooms`, labelled so');
      expect(find.text('عدد الغرف'), findsNothing);
      expect(_key('boardRoomsHint'), findsNothing, reason: 'one type: its own count, nothing left out silently');
      await _tapIn(tester, 'rooms-3');
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'baths-2');
      await _apply(tester);
      expect(reads.asked.last.types, <String>['chalet']);
      expect(reads.asked.last.ranges, const BoardRanges(rooms: 3, baths: 2), reason: 'sent as `rooms`, the one G1 takes');
      expect(reads.asked.last.specs, TypeSpecFilters.none, reason: 'never as `bedrooms` inside `spec`: G1 refuses a count there');
      // The pill names the row's own word (pathwalk N5-1): the drawer said «عدد غرف النوم», so the board says «غرف النوم».
      expect(find.text('غرف النوم: 3 فأكثر'), findsOneWidget);
      expect(find.text('الغرف: 3 فأكثر'), findsNothing);
      expect(find.text('دورات المياه: 2 فأكثر'), findsOneWidget);
    });

    testWidgets('a gym alone offers its bathrooms and no rooms', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'type-commercial');
      await _tapIn(tester, 'type-gym');
      await _reveal(tester, 'area-min');
      expect(_key('rooms-any'), findsNothing, reason: 'a gym states no rooms');
      expect(find.text('عدد الغرف'), findsNothing);
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'baths-2');
      expect(find.text('عدد دورات المياه'), findsOneWidget);
      await _apply(tester);
      expect(reads.asked.last.types, <String>['gym']);
      expect(reads.asked.last.ranges, const BoardRanges(baths: 2));
    });

    testWidgets('the line under the rooms chips shows under «الكل» and under a group, never under one type',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'rooms-any');
      expect(_key('boardRoomsHint'), findsOneWidget);
      expect(find.text(roomsHint), findsOneWidget, reason: 'under «الكل»');
      await _tapIn(tester, 'type-residential', up: true);
      await _reveal(tester, 'rooms-any');
      expect(find.text(roomsHint), findsOneWidget, reason: 'under a group');
      await _tapIn(tester, 'type-apartment', up: true);
      await _reveal(tester, 'rooms-any');
      expect(find.text(roomsHint), findsNothing, reason: 'one type: its rooms are asked, nothing is left out silently');
      expect(_key('boardRoomsHint'), findsNothing);
      await _tapIn(tester, 'type-group-all', up: true);
      await _reveal(tester, 'rooms-any');
      expect(find.text(roomsHint), findsOneWidget, reason: 'back to the group');
    });

    testWidgets('the bathrooms have their own line, only while their chips can hide a type, and only where they sit',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'boardFiltersMore');
      await _reveal(tester, 'baths-any');
      expect(find.text(bathsHint), findsOneWidget, reason: 'under «الكل»');
      expect(_key('boardBathsHint'), findsOneWidget);
      await _tapIn(tester, 'type-residential', up: true);
      await _reveal(tester, 'baths-any');
      expect(find.text(bathsHint), findsOneWidget, reason: 'under a group');
      await _tapIn(tester, 'type-apartment', up: true);
      await _reveal(tester, 'baths-any');
      expect(find.text(bathsHint), findsNothing, reason: 'one type asks its own bathrooms');
      expect(find.text(roomsHint), findsNothing);
    });
  });

  // Pathwalk round 5, item 52 (owner, 27 Nov, «a»): the apply button said «عرض النتائج 1» with the number of filters in a
  // pill, and read as a result count (a sort alone made it «1» over a board of fifteen). The button says «عرض النتائج»
  // and the filter count sits apart, in the header, with its words by `arabicCount`.
  group('the drawer: «عرض النتائج» is the button, the filter count sits apart in the header', () {
    testWidgets('the button reads only «عرض النتائج» at 0, 1, 2, 3, 4 and 5 filters; the header carries the count',
        (WidgetTester tester) async {
      final SemanticsHandle semantics = tester.ensureSemantics();
      await _pump(tester);
      await _openDrawer(tester);
      expect(_applyWords(tester), <String?>['عرض النتائج']);
      expect(_key('boardFiltersCount'), findsNothing, reason: 'no filter, no count');

      void count(String text, String words) {
        expect(_applyWords(tester), <String?>['عرض النتائج'], reason: 'the button, at $text');
        expect(find.descendant(of: _key('boardFiltersApply'), matching: _key('boardFiltersCount')), findsNothing,
            reason: 'the count is not inside the button');
        expect(find.descendant(of: _key('boardFiltersCount'), matching: find.text(text)), findsOneWidget, reason: text);
        expect(find.bySemanticsLabel(words), findsOneWidget, reason: words);
        expect(tester.getRect(_key('boardFiltersCount')).bottom, lessThan(tester.getTopLeft(_key('boardFiltersBody')).dy),
            reason: 'the count is in the header, above the list');
      }

      // 1: the ORDER alone, which narrows nothing and counts: the board lists the page, not one.
      await _tapIn(tester, 'sort-priceAsc');
      count('1', 'فلتر واحد مفعّل');
      await _tapIn(tester, 'since-7');
      count('2', 'فلتران مفعّلان');
      await _tapIn(tester, 'type-residential', up: true);
      count('3', '3 فلاتر مفعّلة');
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '500000');
      await tester.pumpAndSettle();
      count('4', '4 فلاتر مفعّلة');
      await _reveal(tester, 'area-min', up: true);
      await tester.enterText(_key('area-min'), '100');
      await tester.pumpAndSettle();
      count('5', '5 فلاتر مفعّلة');
      await _tapIn(tester, 'rooms-3');
      count('6', '6 فلاتر مفعّلة');
      semantics.dispose();
    });

    testWidgets('the count follows «مسح الكل» to nothing, and a wrong pick (the old pill) is not in the button',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-oldest');
      expect(find.descendant(of: _key('boardFiltersCount'), matching: find.text('1')), findsOneWidget);
      await tester.tap(find.text('مسح الكل').last);
      await tester.pumpAndSettle();
      expect(_key('boardFiltersCount'), findsNothing);
      expect(_applyWords(tester), <String?>['عرض النتائج']);
    });
  });

  // pathwalk N5-1 (device walk, 9 Dec 2026): a chalet's row reads «عدد غرف النوم» and its pill read «الغرف: 1 فأكثر». The pill now
  // names the row's own word. Every expectation below is written out, not read back from the catalogue.
  group("N5-1: the count pill names the drawer row's own word", () {
    String pill(String type, PropertyOfferGroup offer, String id) => BoardFilters(offerGroup: offer, typeFilter: type)
        .copyWith(ranges: const BoardRanges(rooms: 2, baths: 1))
        .tags
        .firstWhere((BoardFilterTag t) => t.id == id)
        .label;

    test('a home and a chalet count bedrooms: «غرف النوم», as their row «عدد غرف النوم»', () {
      expect(pill('apartment', PropertyOfferGroup.sale, 'rooms'), 'غرف النوم: 2 فأكثر');
      expect(pill('villa', PropertyOfferGroup.sale, 'rooms'), 'غرف النوم: 2 فأكثر');
      expect(pill('chalet', PropertyOfferGroup.rent, 'rooms'), 'غرف النوم: 2 فأكثر');
      expect(boardCountLabel('chalet', PropertyOfferGroup.rent, 'rooms'), 'عدد غرف النوم');
    });

    test("an office counts rooms, and a group or every type keeps the board's «الغرف»", () {
      expect(pill('office', PropertyOfferGroup.rent, 'rooms'), 'الغرف: 2 فأكثر');
      expect(pill(PropertyGroup.residential.name, PropertyOfferGroup.sale, 'rooms'), 'الغرف: 2 فأكثر');
      expect(pill(PropertyGroup.leisure.name, PropertyOfferGroup.rent, 'rooms'), 'الغرف: 2 فأكثر');
      expect(pill('', PropertyOfferGroup.sale, 'rooms'), 'الغرف: 2 فأكثر');
      expect(boardCountLabel('', PropertyOfferGroup.sale, 'rooms'), 'عدد الغرف');
    });

    test('bathrooms keep «دورات المياه» under one type and under a group', () {
      expect(pill('apartment', PropertyOfferGroup.sale, 'baths'), 'دورات المياه: 1 فأكثر');
      expect(pill('chalet', PropertyOfferGroup.rent, 'baths'), 'دورات المياه: 1 فأكثر');
      expect(pill(PropertyGroup.residential.name, PropertyOfferGroup.sale, 'baths'), 'دورات المياه: 1 فأكثر');
      expect(boardCountLabel('apartment', PropertyOfferGroup.sale, 'baths'), 'عدد دورات المياه');
    });

    test('no pill, under any type and offer, starts with «عدد» or names a row the drawer does not', () {
      for (final PropertyOfferGroup offer in PropertyOfferGroup.values) {
        for (final String type in kPropertyTypes.keys) {
          for (final String id in <String>['rooms', 'baths']) {
            final String word = boardCountPillWord(type, offer, id);
            expect(word.startsWith('عدد'), isFalse, reason: '$type $offer $id');
            expect('عدد $word' == boardCountLabel(type, offer, id) || word == boardCountLabel(type, offer, id), isTrue,
                reason: "$type $offer $id: the pill is the row's title without «عدد»");
          }
        }
      }
    });
  });
}
