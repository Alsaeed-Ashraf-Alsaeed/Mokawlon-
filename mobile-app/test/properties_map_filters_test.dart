// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY MAP, THE WHOLE SCREEN, WITH THE BOARD'S OWN FILTERS (owner, 17 Nov 2026, first-hand: «pressing on the filter in
// the properties is good but in the properties map it redirect me to the home; 1- remove the properties title on top, the map
// should cover the whole page, 2- the search bar and the 3d are good keep them, below them there should be a small filter
// button that does the exact same as the listings properties»).
//
// What is checked: the map has no title row and no switch; «القائمة» and the phone's back go to the LIST, never home; the
// map's «الفلاتر» is the board's drawer, and one apply is one board read and one pins read asking the same filters; pills on
// the map lift one filter each, «مسح الكل» all; filters set on the list reach the map, and nothing changed reads no pins
// again; the sheet follows the drawer's order; an empty map under filters has its way out. The map itself is a platform view
// a test never creates: what is checked is the page around it (as map_reads_again_test). The test's own 800×600, as there:
// the test font draws every glyph square and the sheet's header overflows a phone's width in it; the phone's fit comes from
// the render.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/properties_map_page.dart';
import 'package:real_state/ui/pages/properties_page.dart' as board;
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'no_adverts.dart';

Property _pin(String id, {num price = 1800000}) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $id', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': price, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'lat': 24.7, 'lng': 46.7,
    }, id: id);

/// One read's question: what narrows it. The board's and the pins' are compared field for field.
typedef _Ask = ({PropertyOfferGroup? offer, String place, String district, List<String> types, String? after, BoardRanges ranges});

class _Reads implements PropertiesReads {
  final List<_Ask> boards = <_Ask>[];
  final List<_Ask> pinsAsked = <_Ask>[];
  final List<PropertySort> sorts = <PropertySort>[];
  List<Property> pins = <Property>[_pin('a')];

  /// The pins a filtered read answers; null = the same as [pins].
  List<Property>? filteredPins;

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
    boards.add((offer: offerGroup, place: place, district: district, types: propertyTypes, after: postedAfter, ranges: ranges));
    sorts.add(sort);
    return PropertiesPage(properties: <Property>[_pin('row-${boards.length}')], cursor: null, exhausted: true);
  }

  @override
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  }) async {
    final _Ask ask = (offer: offerGroup, place: place, district: district, types: propertyTypes, after: postedAfter, ranges: ranges);
    pinsAsked.add(ask);
    final bool filtered = place.isNotEmpty || propertyTypes.isNotEmpty || postedAfter != null || ranges.any;
    return PinsResult(pins: filtered ? (filteredPins ?? pins) : pins, truncated: false);
  }

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

/// [pushed]: the board opened over home (its «الكل»), as the owner met it; otherwise the «عقارات» tab.
Future<(_Reads, PropertiesCubit)> _pump(WidgetTester tester, {bool pushed = true, _Reads? reads}) async {
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  final _Reads server = reads ?? _Reads();
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: server)..bind('');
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
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: pushed
              ? Builder(
                  builder: (BuildContext ctx) => Scaffold(
                    body: Center(
                      child: TextButton(
                        onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(
                          builder: (_) => const Directionality(
                              textDirection: TextDirection.rtl, child: board.PropertiesPage(pushed: true)),
                        )),
                        child: const Text('home'),
                      ),
                    ),
                  ),
                )
              : const board.PropertiesPage(),
        ),
      ),
    ),
  ));
  await _settle(tester);
  if (pushed) {
    await tester.tap(find.text('home'));
    await _settle(tester);
  }
  return (server, properties);
}

/// Frames for a route, a sheet or a read to land (no pumpAndSettle on the map: its spinner never settles).
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _toMap(WidgetTester tester) async {
  await tester.tap(find.text('خريطة'));
  await _settle(tester);
  expect(_key('properties-map-view'), findsOneWidget);
}

Future<void> _openDrawer(WidgetTester tester, String button) async {
  await tester.tap(_key(button));
  await _settle(tester);
  expect(find.text('الفلاتر والترتيب'), findsOneWidget);
}

Future<void> _tapIn(WidgetTester tester, String k) async {
  final Finder body = find.descendant(of: _key('boardFiltersBody'), matching: find.byType(Scrollable)).first;
  await tester.scrollUntilVisible(_key(k), 150, scrollable: body);
  await tester.ensureVisible(_key(k));
  await _settle(tester);
  await tester.tap(_key(k));
  await _settle(tester);
}

Future<void> _apply(WidgetTester tester) async {
  await tester.tap(_key('boardFiltersApply'));
  await _settle(tester);
}

void _sameQuestion(_Ask board, _Ask pins) {
  expect(pins.offer, board.offer, reason: 'the offer');
  expect(pins.place, board.place, reason: 'the place');
  expect(pins.district, board.district, reason: 'the district');
  expect(pins.types, board.types, reason: 'the types');
  expect(pins.after, board.after, reason: 'the date');
  expect(pins.ranges, board.ranges, reason: 'the ranges');
}

List<String> _sheetIds(WidgetTester tester) => tester
    .widgetList<PropertyListTile>(find.descendant(of: _key('properties-map-view'), matching: find.byType(PropertyListTile)))
    .map((PropertyListTile t) => t.property.id)
    .toList();

void main() {
  testWidgets('pushed from home: the map has no title row and no switch; «القائمة» and back go to the LIST; back again goes home',
      (WidgetTester tester) async {
    await _pump(tester);
    expect(find.byType(AppBar), findsNothing, reason: 'no «عقارات» title row over the list either (owner, 20 Nov)');
    expect(_key('boardBack'), findsOneWidget, reason: 'pushed, the way back sits on the switch\'s row');
    await _toMap(tester);

    expect(find.byType(AppBar), findsNothing, reason: 'the map covers the page: no «عقارات» title row');
    expect(find.text('خريطة العقارات'), findsNothing);
    expect(find.text('قائمة'), findsNothing, reason: 'no «قائمة / خريطة» switch over the map');
    expect(find.text('الفلاتر والقائمة'), findsNothing, reason: 'the pill that popped the board to home is gone');
    expect(find.byType(ChoiceChip), findsNothing, reason: 'no «الكل / للبيع / للإيجار»: the offer is the drawer\'s');
    expect(_key('mapFiltersButton'), findsOneWidget);
    expect(find.byTooltip('العرض ثلاثي الأبعاد'), findsOneWidget, reason: '3D kept');
    expect(find.text('ابحث في المعروض على الخريطة…'), findsOneWidget, reason: 'the search kept');
    // The search row sits ABOVE the filter row, as the owner asked («below them»).
    expect(tester.getTopLeft(_key('mapFiltersButton')).dy,
        greaterThan(tester.getTopLeft(find.text('ابحث في المعروض على الخريطة…')).dy));

    await tester.tap(_key('mapListButton'));
    await _settle(tester);
    expect(find.text('home'), findsNothing, reason: '«القائمة» never leaves the board');
    expect(_key('boardFiltersButton'), findsOneWidget);
    expect(_key('boardBack'), findsOneWidget, reason: 'the list again, with its way back');

    await _toMap(tester);
    // The phone's back (Android) on the map: to the list, the route kept.
    await tester.binding.handlePopRoute();
    await _settle(tester);
    expect(_key('properties-map-view'), findsNothing);
    expect(_key('boardFiltersButton'), findsOneWidget, reason: 'back on the map shows the list');
    expect(find.text('home'), findsNothing, reason: 'back on the map is not back to home');

    await tester.binding.handlePopRoute();
    await _settle(tester);
    expect(find.text('home'), findsOneWidget, reason: 'back on the list leaves the board, as before');
  });

  testWidgets('as the «عقارات» tab: no title row either way, and back on the map is the list', (WidgetTester tester) async {
    await _pump(tester, pushed: false);
    expect(find.byType(AppBar), findsNothing);
    await _toMap(tester);
    await tester.binding.handlePopRoute();
    await _settle(tester);
    expect(_key('properties-map-view'), findsNothing);
    expect(_key('boardFiltersButton'), findsOneWidget);
    await _toMap(tester);
    await tester.tap(_key('mapListButton'));
    await _settle(tester);
    expect(_key('boardFiltersButton'), findsOneWidget);
  });

  testWidgets('the map\'s «الفلاتر» is the board\'s drawer: one apply = one board read + one pins read asking the same; pills lift '
      'one each, «مسح الكل» all; dismissed reads nothing', (WidgetTester tester) async {
    final (_Reads s, PropertiesCubit cubit) = await _pump(tester, pushed: false);
    await _toMap(tester);
    expect(s.boards.length, 1);
    expect(s.pinsAsked.length, 1);
    expect(s.pinsAsked.single.offer, PropertyOfferGroup.sale, reason: 'the map asks for the board\'s offer');
    _sameQuestion(s.boards.single, s.pinsAsked.single);
    expect(_key('mapAppliedTags'), findsOneWidget);
    expect(find.descendant(of: _key('mapAppliedTags'), matching: find.byType(InkWell)), findsNothing, reason: 'nothing applied');

    await _openDrawer(tester, 'mapFiltersButton');
    await _tapIn(tester, 'offer-rent');
    await _tapIn(tester, 'type-residential');
    await _tapIn(tester, 'since-7');
    await tester.enterText(_key('price-max'), '٩٠٠٠٠٠');
    await _settle(tester);
    await _apply(tester);

    expect(s.boards.length, 2, reason: 'one board read for the apply');
    expect(s.pinsAsked.length, 2, reason: 'one pins read for the apply');
    expect(s.boards.last.offer, PropertyOfferGroup.rent);
    expect(s.boards.last.after, isNotNull);
    expect(s.boards.last.ranges.priceMax, 900000);
    expect(s.boards.last.types, isNotEmpty);
    _sameQuestion(s.boards.last, s.pinsAsked.last);
    expect(cubit.boardOfferGroup, PropertyOfferGroup.rent, reason: 'the list\'s offer tab follows the map\'s drawer');
    for (final String id in <String>['type', 'since', 'price']) {
      expect(find.descendant(of: _key('mapAppliedTags'), matching: _key('applied-$id')), findsOneWidget, reason: id);
    }
    expect(find.descendant(of: _key('mapFiltersButton'), matching: find.text('3')), findsOneWidget, reason: 'the count');

    await tester.tap(_key('remove-since'));
    await _settle(tester);
    expect(s.boards.length, 3);
    expect(s.pinsAsked.length, 3);
    expect(s.pinsAsked.last.after, isNull, reason: 'the pill lifted the date from the pins too');
    expect(s.pinsAsked.last.ranges.priceMax, 900000, reason: 'and only the date');
    _sameQuestion(s.boards.last, s.pinsAsked.last);
    expect(_key('applied-since'), findsNothing);

    // Dismissed: nothing read, nothing changed.
    await _openDrawer(tester, 'mapFiltersButton');
    await _tapIn(tester, 'since-30');
    await tester.tapAt(const Offset(400, 5));
    await _settle(tester);
    expect(find.text('الفلاتر والترتيب'), findsNothing);
    expect(s.boards.length, 3);
    expect(s.pinsAsked.length, 3);
    expect(_key('applied-since'), findsNothing);

    await tester.tap(_key('appliedClearAll'));
    await _settle(tester);
    expect(s.boards.length, 4);
    expect(s.pinsAsked.length, 4);
    expect(s.pinsAsked.last.types, isEmpty);
    expect(s.pinsAsked.last.ranges, BoardRanges.none);
    expect(s.pinsAsked.last.offer, PropertyOfferGroup.rent, reason: '«مسح الكل» keeps the offer, as on the list');
    expect(find.descendant(of: _key('mapAppliedTags'), matching: find.byType(InkWell)), findsNothing);

    // Back on the list, the same filters (none) and the offer the map chose.
    await tester.tap(_key('mapListButton'));
    await _settle(tester);
    expect(_key('boardAppliedTags'), findsNothing);
    expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, PropertyOfferGroup.rent.label)).selected, isTrue);
  });

  testWidgets('filters set on the list reach the map; back and forth with nothing changed reads no pins again',
      (WidgetTester tester) async {
    final (_Reads s, _) = await _pump(tester, pushed: false);
    await _openDrawer(tester, 'boardFiltersButton');
    await _tapIn(tester, 'since-30');
    await _apply(tester);
    expect(s.pinsAsked, isEmpty, reason: 'the list reads no pins');

    await _toMap(tester);
    expect(s.pinsAsked.length, 1);
    _sameQuestion(s.boards.last, s.pinsAsked.last);
    expect(s.pinsAsked.last.after, isNotNull);
    expect(_key('applied-since'), findsOneWidget, reason: 'the list\'s pill is on the map');

    await tester.tap(_key('mapListButton'));
    await _settle(tester);
    await _toMap(tester);
    expect(s.pinsAsked.length, 1, reason: 'the same filters inside the cache window: the pins in hand');

    await tester.tap(_key('mapListButton'));
    await _settle(tester);
    await tester.tap(_key('remove-since'));
    await _settle(tester);
    await _toMap(tester);
    expect(s.pinsAsked.length, 2, reason: 'a filter lifted on the list is a new pins read on the map');
    expect(s.pinsAsked.last.after, isNull);
  });

  testWidgets('the sheet follows the drawer\'s order, and an order alone reads no pins', (WidgetTester tester) async {
    final _Reads reads = _Reads()
      ..pins = <Property>[_pin('new', price: 300000), _pin('none', price: 0), _pin('mid', price: 100000), _pin('old', price: 200000)];
    final (_Reads s, _) = await _pump(tester, pushed: false, reads: reads);
    await _toMap(tester);
    expect(_sheetIds(tester).first, 'new', reason: 'newest: the server\'s order');

    await _openDrawer(tester, 'mapFiltersButton');
    await _tapIn(tester, 'sort-oldest');
    await _apply(tester);
    expect(s.pinsAsked.length, 1, reason: 'the order is the phone\'s: no pins read for it');
    expect(s.sorts.last, PropertySort.oldest, reason: 'the list is read in the new order');
    expect(_sheetIds(tester).first, 'old');
    expect(_key('applied-sort'), findsOneWidget);

    await _openDrawer(tester, 'mapFiltersButton');
    await _tapIn(tester, 'sort-priceAsc');
    await _apply(tester);
    expect(_sheetIds(tester).first, 'mid');
  });

  test('the map\'s order: newest as sent, oldest reversed, price both ways with no price last and ties as sent', () {
    final List<Property> rows = <Property>[
      _pin('a', price: 300000), _pin('b', price: 0), _pin('c', price: 100000), _pin('d', price: 300000), _pin('e', price: 0),
    ];
    List<String> ids(PropertySort s) => inBoardOrder(rows, s).map((Property p) => p.id).toList();
    expect(ids(PropertySort.newest), <String>['a', 'b', 'c', 'd', 'e']);
    expect(ids(PropertySort.oldest), <String>['e', 'd', 'c', 'b', 'a']);
    expect(ids(PropertySort.priceAsc), <String>['c', 'a', 'd', 'b', 'e']);
    expect(ids(PropertySort.priceDesc), <String>['a', 'd', 'c', 'b', 'e']);
  });

  testWidgets('nothing on the map under filters: it says so, and «مسح الفلاتر» lifts them with the order kept; none at all '
      'is «nothing published»', (WidgetTester tester) async {
    final _Reads reads = _Reads()..filteredPins = <Property>[];
    final (_Reads s, _) = await _pump(tester, pushed: false, reads: reads..pins = <Property>[]);
    await _toMap(tester);
    expect(find.text('لا توجد إعلانات منشورة بعد'), findsOneWidget);
    expect(_key('mapEmptyClear'), findsNothing, reason: 'no filter to lift');

    s.pins = <Property>[_pin('a')];
    await _openDrawer(tester, 'mapFiltersButton');
    await _tapIn(tester, 'since-7');
    await _tapIn(tester, 'sort-oldest');
    await _apply(tester);
    expect(find.text('لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'), findsOneWidget);
    final int pinsBefore = s.pinsAsked.length;

    await tester.tap(_key('mapEmptyClear'));
    await _settle(tester);
    expect(s.pinsAsked.length, pinsBefore + 1);
    expect(s.pinsAsked.last.after, isNull);
    expect(s.sorts.last, PropertySort.oldest, reason: 'the way out keeps the order, as the list\'s does');
    expect(_sheetIds(tester), <String>['a']);
  });
}
