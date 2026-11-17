// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

/// One G1 call, every argument the board sends.
typedef _Ask = ({
  PropertyOfferGroup offer,
  String place,
  String district,
  List<String> types,
  String? after,
  PropertySort sort,
  BoardRanges ranges,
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
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add((
      offer: offerGroup, place: place, district: district, types: propertyTypes,
      after: postedAfter, sort: sort, ranges: ranges,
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
        'آخر ٣٠ يوماً',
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

    test('type labels and groups; rooms mean nothing for land or a space', () {
      expect(boardTypeLabel(''), 'كل الأنواع');
      expect(boardTypeLabel('apartment'), kPropertyTypes['apartment']!.label);
      expect(boardTypeLabel(PropertyGroup.land.name), PropertyGroup.land.label);
      expect(boardTypeGroup('apartment'), PropertyGroup.residential);
      expect(boardTypeGroup(PropertyGroup.commercial.name), PropertyGroup.commercial);
      expect(boardTypeGroup('no-such'), isNull);
      expect(boardTypeHasRooms(''), isTrue);
      expect(boardTypeHasRooms('apartment'), isTrue);
      expect(boardTypeHasRooms(PropertyGroup.land.name), isFalse);
      expect(boardTypeHasRooms(PropertyGroup.space.name), isFalse);
      for (final PropertyTypeSpec t in typesInGroup(PropertyGroup.land)) {
        expect(boardTypeHasRooms(t.key), isFalse, reason: t.key);
      }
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
      final List<String> order = <String>['الفلترة', 'نوع العرض', 'الموقع', 'نوع العقار', 'تاريخ النشر'];
      for (int i = 1; i < order.length; i++) {
        expect(_top(tester, order[i]), greaterThan(_top(tester, order[i - 1])), reason: order[i]);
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
      expect(find.descendant(of: _key('boardFiltersApplyCount'), matching: find.text('4')), findsOneWidget);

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
      await _tapIn(tester, 'boardFiltersMore');
      await _tapIn(tester, 'rooms-3');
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
}
