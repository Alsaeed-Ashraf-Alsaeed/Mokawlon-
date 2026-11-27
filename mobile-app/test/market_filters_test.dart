// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The goods board's one drawer behind «الفلاتر» (owner, 17 Nov 2026: «do the same for the goods … cover
// everything», as the property board's): «الفلترة» — the offer, the place, the category (family → group
// → type), the condition, the time — then «الترتيب» — by time, by price, the price from–to — and «المزيد
// من الفلاتر» — the quantity, the brand, delivery; applied whole on «عرض النتائج», a pill on the board for
// each filter applied, each lifted alone by its «×». Fixtures: backend/etl/fixtures/known-numbers.txt
// (none phone-shaped here).
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/listings/market_filters.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'no_adverts.dart';

/// One H1 call, every argument the board sends.
typedef _Ask = ({
  ListingOfferGroup offer,
  String place,
  String district,
  List<String> categories,
  String? after,
  ListingSort sort,
  ListingCondition? condition,
  MarketRanges ranges,
});

Listing _row(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': 'عرض $id', 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 900, 'quantity': 5,
      'brand': 'كاتربيلر', 'date': '2026-11-10 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

class _Reads implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  final List<_Ask> asked = <_Ask>[];
  bool empty = false;

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    ListingCondition? condition,
    MarketRanges ranges = MarketRanges.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add((
      offer: offerGroup, place: place, district: district, categories: categories,
      after: postedAfter, sort: sort, condition: condition, ranges: ranges,
    ));
    return ListingsPage(
      listings: empty ? const <Listing>[] : <Listing>[_row('l-${asked.length}')],
      cursor: null,
      exhausted: true,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Future<(_Reads, ListingsCubit)> _pump(WidgetTester tester, {bool empty = false}) async {
  WidgetController.hitTestWarningShouldBeFatal = true;
  addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  tester.view.physicalSize = const Size(400, 800);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final _Reads reads = _Reads()..empty = empty;
  final ListingsCubit listings = ListingsCubit(listingsReads: reads, listingsWrites: reads, listingsOwner: reads);
  final UsersCubit users = UsersCubit();
  addTearDown(listings.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<ListingsCubit>.value(value: listings),
        BlocProvider<UsersCubit>.value(value: users),
        noAdvertsProvider(),
      ],
      child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: MarketplacePage())),
    ),
  ));
  await tester.pumpAndSettle();
  return (reads, listings);
}

Future<void> _openDrawer(WidgetTester tester) async {
  await tester.tap(_key('marketFiltersButton'));
  await tester.pumpAndSettle();
  expect(find.text('الفلاتر والترتيب'), findsOneWidget);
}

Finder get _body => find.descendant(of: _key('marketFiltersBody'), matching: find.byType(Scrollable)).first;

/// Scrolls the drawer until [k] is on screen, not merely built: a lazy list builds past its edge,
/// and a tap there lands on the footer.
Future<void> _reveal(WidgetTester tester, String k, {bool up = false}) async {
  await tester.scrollUntilVisible(_key(k), up ? -150 : 150, scrollable: _body);
  await tester.ensureVisible(_key(k));
  await tester.pumpAndSettle();
}

Future<void> _tapIn(WidgetTester tester, String k, {bool up = false}) async {
  await _reveal(tester, k, up: up);
  await tester.tap(_key(k));
  await tester.pumpAndSettle();
}

Future<void> _apply(WidgetTester tester) async {
  await tester.tap(_key('marketFiltersApply'));
  await tester.pumpAndSettle();
}

bool _selected(WidgetTester tester, String k) => tester.widget<Semantics>(_key(k)).properties.selected ?? false;

double _top(WidgetTester tester, String text) => tester.getTopLeft(find.text(text).first).dy;

/// A type of [group], chosen from the catalogue: the fixture, not the expectation.
String _typeOf(ListingGroup group) => typesInGroup(group).first.key;

/// The words the apply button draws: «عرض النتائج» and nothing else.
List<String?> _applyWords(WidgetTester tester) => tester
    .widgetList<Text>(find.descendant(of: _key('marketFiltersApply'), matching: find.byType(Text)))
    .map((Text t) => t.data)
    .toList();

void main() {
  group('MarketFilters', () {
    const MarketFilters base = MarketFilters(offerGroup: ListingOfferGroup.rent);

    test('counts each thing that narrows or reorders, never the offer tab', () {
      expect(base.activeCount, 0);
      expect(base.narrows, isFalse);
      final MarketFilters all = base.copyWith(
        city: 'الرياض',
        category: ListingGroup.heavyEquipment.name,
        condition: ListingCondition.used,
        since: postedSinceFor(7),
        sort: ListingSort.oldest,
        ranges: const MarketRanges(priceMin: 1, qtyMin: 2, brand: 'كاتر', deliveryOnly: true),
      );
      expect(all.activeCount, 9, reason: 'place, category, condition, since, sort, price, qty, brand, delivery');
      expect(base.copyWith(sort: ListingSort.dearest).narrows, isFalse, reason: 'an order alone narrows nothing');
      for (final MarketFilters one in <MarketFilters>[
        base.copyWith(city: 'جدة'),
        base.copyWith(category: 'x'),
        base.copyWith(condition: ListingCondition.scrap),
        base.copyWith(since: postedSinceFor(1)),
        base.copyWith(ranges: const MarketRanges(brand: 'ب')),
        base.copyWith(ranges: const MarketRanges(deliveryOnly: true)),
      ]) {
        expect(one.narrows, isTrue, reason: '$one');
        expect(one.activeCount, 1, reason: '$one');
      }
      expect(all.cleared(), base, reason: '«مسح الكل» keeps the offer tab and nothing else');
    });

    test('a new city drops the حي of the old one; the same city keeps it; a null condition keeps, clearCondition lifts', () {
      final MarketFilters riyadh = base.copyWith(city: 'الرياض', district: 'النرجس', condition: ListingCondition.isNew);
      expect(riyadh.copyWith(city: 'جدة').district, '');
      expect(riyadh.copyWith(city: 'الرياض').district, 'النرجس');
      expect(riyadh.copyWith(sort: ListingSort.oldest).condition, ListingCondition.isNew);
      expect(riyadh.copyWith(clearCondition: true).condition, isNull);
    });

    test('a pill per filter, in the drawer\'s order, each lifting itself alone', () {
      final String type = _typeOf(ListingGroup.heavyEquipment);
      final MarketFilters all = base.copyWith(
        city: 'الرياض',
        district: 'النرجس',
        category: type,
        condition: ListingCondition.likeNew,
        since: postedSinceFor(30),
        sort: ListingSort.cheapest,
        ranges: const MarketRanges(priceMin: 500000, priceMax: 900000, qtyMin: 1500, brand: 'كاتر', deliveryOnly: true),
      );
      final List<MarketFilterTag> tags = all.tags;
      expect(tags.map((MarketFilterTag t) => t.id).toList(),
          <String>['place', 'category', 'condition', 'since', 'sort', 'price', 'qty', 'brand', 'delivery']);
      expect(tags.map((MarketFilterTag t) => t.label).toList(), <String>[
        'النرجس — الرياض',
        kListingTypes[type]!.label,
        ListingCondition.likeNew.label,
        postedSinceFor(30).label,
        'الأقل سعراً',
        'السعر من 500,000 إلى 900,000 ريال',
        'الكمية: 1,500 فأكثر',
        'الماركة: كاتر',
        'التوصيل متوفر',
      ]);
      for (final MarketFilterTag tag in tags) {
        expect(tag.without.activeCount, all.activeCount - 1, reason: '${tag.id} lifts only itself');
        expect(tag.without.tags.any((MarketFilterTag t) => t.id == tag.id), isFalse, reason: tag.id);
        expect(tag.without.offerGroup, ListingOfferGroup.rent);
      }
      final MarketFilters noBrand = tags.firstWhere((MarketFilterTag t) => t.id == 'brand').without;
      expect(noBrand.ranges, const MarketRanges(priceMin: 500000, priceMax: 900000, qtyMin: 1500, deliveryOnly: true),
          reason: 'the brand goes, the rest of «المزيد» stays');
      expect(base.copyWith(ranges: const MarketRanges(priceMax: 900)).tags.single.label, 'السعر حتى 900 ريال');
      expect(base.copyWith(ranges: const MarketRanges(priceMin: 50)).tags.single.label, 'السعر من 50 ريال');
    });

    test('category labels, groups and families: a type, a group, nothing', () {
      final String type = _typeOf(ListingGroup.binders);
      expect(marketCategoryLabel(''), 'كل الأصناف');
      expect(marketCategoryLabel(ListingGroup.binders.name), ListingGroup.binders.label);
      expect(marketCategoryLabel(type), kListingTypes[type]!.label);
      expect(marketCategoryLabel('not-a-key'), 'كل الأصناف');
      expect(marketCategoryGroup(type), ListingGroup.binders);
      expect(marketCategoryGroup(ListingGroup.binders.name), ListingGroup.binders);
      expect(marketCategoryGroup(''), isNull);
      expect(marketCategoryFamily(type), ListingFamily.materials);
      expect(marketCategoryFamily(ListingGroup.heavyEquipment.name), ListingFamily.equipment);
    });

    test('no group is wider than the ten keys H1 takes at once, so a group filter is never cut short', () {
      // listings_cubit's _boardCategoryKeys takes ten, and H1's `categories` is maxItems 10: a group of eleven would
      // drop its eleventh type silently. A FAMILY is wider (مواد بناء holds 74), which is why it only navigates.
      for (final ListingGroup g in ListingGroup.values) {
        expect(typesInGroup(g).length, lessThanOrEqualTo(10), reason: g.name);
      }
      expect(ListingFamily.values.where((ListingFamily f) =>
          groupsInFamily(f).expand(typesInGroup).length > 10), isNotEmpty,
          reason: 'CONTROL: some family is wider than ten, so a family filter would be refused');
    });
  });

  group('the drawer', () {
    testWidgets('«الفلاتر» opens one drawer in the order: offer, place, category, condition, time, then the orders, then more',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      final List<String> order = <String>['الفلترة', 'نوع العرض', 'الموقع', 'الصنف', 'الحالة', 'تاريخ النشر'];
      for (int i = 1; i < order.length; i++) {
        expect(_top(tester, order[i]), greaterThan(_top(tester, order[i - 1])), reason: order[i]);
      }
      await _reveal(tester, 'condition-scrap');
      expect(_key('condition-unstated'), findsNothing, reason: 'nobody shops for «not said»');
      expect(find.byWidgetPredicate((Widget w) => w.key is ValueKey<String> &&
          (w.key! as ValueKey<String>).value.startsWith('condition-')), findsNWidgets(6), reason: '«الكل» and the five');
      await _reveal(tester, 'sort-dearest');
      final List<String> sorts = <String>['الترتيب', 'حسب الوقت', 'الأحدث أولًا', 'الأقدم أولًا', 'حسب السعر',
        'من الأقل سعرًا إلى الأعلى', 'من الأعلى سعرًا إلى الأقل'];
      for (int i = 1; i < sorts.length; i++) {
        expect(_top(tester, sorts[i]), greaterThan(_top(tester, sorts[i - 1])), reason: sorts[i]);
      }
      await _reveal(tester, 'marketFiltersMore');
      expect(find.text('نطاق السعر'), findsOneWidget);
      expect(_key('brand-field'), findsNothing, reason: '«المزيد» starts closed when nothing in it is applied');
      await tester.tap(_key('marketFiltersMore'));
      await tester.pumpAndSettle();
      await _reveal(tester, 'delivery-switch');
      final List<String> more = <String>['الكمية المتوفرة على الأقل', 'الماركة', 'التوصيل متوفر فقط'];
      for (int i = 1; i < more.length; i++) {
        expect(_top(tester, more[i]), greaterThan(_top(tester, more[i - 1])), reason: more[i]);
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('a whole set is sent in ONE read on «عرض النتائج», and a pill drawn for each',
        (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester);
      expect(reads.asked, hasLength(1));
      final String type = _typeOf(ListingGroup.heavyEquipment);
      await _openDrawer(tester);

      await _tapIn(tester, 'offer-rent');
      await _tapIn(tester, 'family-equipment');
      expect(find.text('فئات ${ListingFamily.equipment.label}'), findsOneWidget, reason: 'the family opens its groups');
      await _tapIn(tester, 'group-heavyEquipment');
      expect(find.text('أنواع ${ListingGroup.heavyEquipment.label}'), findsOneWidget, reason: 'the group opens its types');
      await _tapIn(tester, 'type-$type');
      await _tapIn(tester, 'condition-used');
      await _tapIn(tester, 'since-7');
      await _tapIn(tester, 'sort-cheapest');
      expect(find.text('العروض التي بلا سعر تظهر في آخر القائمة'), findsOneWidget);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '٥٠٠٠');
      await tester.enterText(_key('price-max'), '90000');
      await tester.pumpAndSettle();
      expect(find.widgetWithText(TextField, '5,000'), findsOneWidget, reason: 'Arabic digits, grouped');
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'qty-min');
      await tester.enterText(_key('qty-min'), '۲۵');
      await _reveal(tester, 'brand-field');
      await tester.enterText(_key('brand-field'), '  كاتر  ');
      await _reveal(tester, 'delivery-switch');
      await tester.tap(find.text('التوصيل متوفر فقط'));
      await tester.pumpAndSettle();
      expect(reads.asked, hasLength(1), reason: 'nothing is read while the drawer is a draft');
      expect(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.text('8')), findsOneWidget,
          reason: 'the count sits in the header, apart from the button');

      await _apply(tester);
      expect(reads.asked, hasLength(2), reason: 'one read for the whole set');
      final _Ask ask = reads.asked.last;
      expect(ask.offer, ListingOfferGroup.rent);
      expect(ask.categories, <String>[type]);
      expect(ask.condition, ListingCondition.used);
      expect(ask.after, postedSinceFor(7).cutoff);
      expect(ask.sort, ListingSort.cheapest);
      expect(ask.ranges, const MarketRanges(priceMin: 5000, priceMax: 90000, qtyMin: 25, brand: 'كاتر', deliveryOnly: true),
          reason: 'Eastern Arabic digits read; the brand tidied; delivery on');
      expect(cubit.boardOfferGroup, ListingOfferGroup.rent);

      for (final String id in <String>['category', 'condition', 'since', 'sort', 'price', 'qty', 'brand', 'delivery']) {
        expect(_key('applied-$id'), findsOneWidget, reason: id);
      }
      expect(find.descendant(of: _key('marketFiltersButton'), matching: find.text('8')), findsOneWidget);

      // One pill's «×»: that filter alone is lifted.
      await tester.ensureVisible(_key('remove-brand'));
      await tester.tap(_key('remove-brand'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.ranges, const MarketRanges(priceMin: 5000, priceMax: 90000, qtyMin: 25, deliveryOnly: true));
      expect(reads.asked.last.categories, <String>[type]);
      expect(reads.asked.last.condition, ListingCondition.used);
      expect(_key('applied-brand'), findsNothing);
      await tester.ensureVisible(_key('remove-condition'));
      await tester.tap(_key('remove-condition'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.condition, isNull, reason: 'the condition pill lifts the condition');
      expect(reads.asked.last.sort, ListingSort.cheapest);

      // The row's «مسح الكل»: every filter, the offer tab kept.
      await tester.ensureVisible(_key('marketTagsClear'));
      await tester.tap(_key('marketTagsClear'));
      await tester.pumpAndSettle();
      final _Ask cleared = reads.asked.last;
      expect(cleared.offer, ListingOfferGroup.rent);
      expect(cleared.categories, isEmpty);
      expect(cleared.condition, isNull);
      expect(cleared.after, isNull);
      expect(cleared.sort, ListingSort.newest);
      expect(cleared.ranges, MarketRanges.none);
      expect(_key('marketAppliedTags'), findsNothing);
    });

    testWidgets('a family alone filters nothing and says so; a group filters by its types; a new family drops the old group',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'family-materials');
      expect(_key('family-hint'), findsOneWidget);
      expect(find.text('اختر فئة لتضييق النتائج'), findsOneWidget);
      expect(_key('marketFiltersHeaderCount'), findsNothing, reason: 'a family is not a filter');
      await _apply(tester);
      expect(reads.asked.last.categories, isEmpty, reason: 'a family sends nothing: its 74 types are over H1\'s ten');

      await _openDrawer(tester);
      expect(_selected(tester, 'family-all'), isTrue, reason: 'nothing applied, so the drawer opens on «الكل»');
      await _tapIn(tester, 'family-materials');
      await _tapIn(tester, 'group-binders');
      expect(_key('family-hint'), findsNothing, reason: 'a group is picked, so the line goes');
      expect(_selected(tester, 'type-group-all'), isTrue, reason: 'the group itself is «الكل» of its types');
      await _tapIn(tester, 'family-equipment', up: true);
      expect(_key('group-binders'), findsNothing);
      expect(_key('family-hint'), findsOneWidget, reason: 'a group of another family is no narrowing of this one');
      await _tapIn(tester, 'group-heavyEquipment');
      await _apply(tester);
      expect(reads.asked.last.categories,
          typesInGroup(ListingGroup.heavyEquipment).map((ListingTypeSpec t) => t.key).toList());
      expect(find.descendant(of: _key('applied-category'), matching: find.text(ListingGroup.heavyEquipment.label)),
          findsOneWidget);

      // Opened again on a group, it opens on its family and the group, the types beneath.
      await _openDrawer(tester);
      expect(_selected(tester, 'family-equipment'), isTrue);
      expect(_selected(tester, 'group-heavyEquipment'), isTrue);
      expect(find.text('أنواع ${ListingGroup.heavyEquipment.label}'), findsOneWidget);
      await _tapIn(tester, 'family-all');
      await _apply(tester);
      expect(reads.asked.last.categories, isEmpty, reason: '«الكل» lifts the category');
    });

    testWidgets('«الأقدم أولًا» is sent as oldest, says nothing about prices, and is a pill', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-oldest');
      expect(_selected(tester, 'sort-oldest'), isTrue);
      expect(_selected(tester, 'sort-newest'), isFalse, reason: 'one order at a time');
      expect(find.text('العروض التي بلا سعر تظهر في آخر القائمة'), findsNothing, reason: 'a date order has no unpriced tail');
      await _apply(tester);
      expect(reads.asked.last.sort, ListingSort.oldest);
      expect(find.descendant(of: _key('applied-sort'), matching: find.text('الأقدم')), findsOneWidget);
      await tester.tap(_key('remove-sort'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.sort, ListingSort.newest, reason: 'its «×» goes back to the default order');
    });

    testWidgets('closed without «عرض النتائج», nothing changes and nothing is read', (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'offer-wanted');
      await _tapIn(tester, 'condition-scrap');
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'brand-field');
      await tester.enterText(_key('brand-field'), 'سامس');
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('إغلاق'));
      await tester.pumpAndSettle();
      expect(reads.asked, hasLength(1));
      expect(cubit.boardOfferGroup, ListingOfferGroup.sale);
      expect(cubit.boardCondition, isNull);
      expect(cubit.boardRanges, MarketRanges.none);

      await _openDrawer(tester);
      expect(_selected(tester, 'offer-sale'), isTrue, reason: 'a dismissed draft is forgotten');
      expect(_selected(tester, 'condition-any'), isTrue);
    });

    testWidgets('a «من» above the «إلى» says so and cannot be applied', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '9000');
      await tester.enterText(_key('price-max'), '500');
      await tester.pumpAndSettle();
      expect(find.text('الحد الأدنى للسعر أكبر من الحد الأعلى'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(_key('marketFiltersApply')).onPressed, isNull);
      await tester.enterText(_key('price-max'), '9500');
      await tester.pumpAndSettle();
      expect(find.text('الحد الأدنى للسعر أكبر من الحد الأعلى'), findsNothing);
      await _apply(tester);
      expect(reads.asked.last.ranges, const MarketRanges(priceMin: 9000, priceMax: 9500));
    });

    testWidgets('the drawer opens on what is applied, «المزيد» open by itself; its «مسح الكل» resets the draft and keeps the offer',
        (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester);
      final String type = _typeOf(ListingGroup.binders);
      await cubit.loadBoard(
        offerGroup: ListingOfferGroup.wanted,
        category: type,
        condition: ListingCondition.refurbished,
        sort: ListingSort.dearest,
        ranges: const MarketRanges(brand: 'سامس'),
      );
      await tester.pumpAndSettle();
      final int before = reads.asked.length;
      await _openDrawer(tester);
      expect(_selected(tester, 'family-materials'), isTrue, reason: 'the family of the applied type');
      await _reveal(tester, 'group-binders');
      expect(_selected(tester, 'group-binders'), isTrue);
      await _reveal(tester, 'type-$type');
      expect(_selected(tester, 'type-$type'), isTrue);
      await _reveal(tester, 'condition-refurbished');
      expect(_selected(tester, 'condition-refurbished'), isTrue);
      await _reveal(tester, 'brand-field');
      expect(find.widgetWithText(TextField, 'سامس'), findsOneWidget,
          reason: '«المزيد من الفلاتر» opens itself on what is applied in it');
      await tester.tap(_key('marketFiltersClear'));
      await tester.pumpAndSettle();
      expect(reads.asked.length, before, reason: 'the drawer\'s «مسح الكل» is a draft too');
      await _apply(tester);
      final _Ask ask = reads.asked.last;
      expect(ask.offer, ListingOfferGroup.wanted);
      expect(ask.categories, isEmpty);
      expect(ask.condition, isNull);
      expect(ask.sort, ListingSort.newest);
      expect(ask.ranges, MarketRanges.none);
    });

    testWidgets('the brand goes to the server, not to the page: the board draws what H1 answered', (WidgetTester tester) async {
      // Before 17 Nov the brand was a `contains` over the rows in hand: a row whose brand did not contain the text was
      // hidden here even when the server had matched it. The fixture's row says «كاتربيلر»; ask for «سامس».
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'brand-field');
      await tester.enterText(_key('brand-field'), 'سامس');
      await _apply(tester);
      expect(reads.asked.last.ranges.brand, 'سامس');
      expect(find.text('عرض l-${reads.asked.length}', skipOffstage: false), findsOneWidget,
          reason: 'the phone does not second-guess the server\'s brand match');
    });

    testWidgets('an empty board under filters offers the way out, and keeps the order', (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester, empty: true);
      expect(find.text('لا توجد عروض في هذا القسم بعد — كن أول من يضيف'), findsOneWidget);
      expect(_key('marketEmptyClear'), findsNothing);
      await cubit.loadBoard(
        city: 'الرياض',
        condition: ListingCondition.isNew,
        sort: ListingSort.oldest,
        ranges: const MarketRanges(brand: 'سامس', deliveryOnly: true),
      );
      await tester.pumpAndSettle();
      expect(find.text('لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'), findsOneWidget);
      await tester.tap(_key('marketEmptyClear'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.place, '');
      expect(reads.asked.last.condition, isNull);
      expect(reads.asked.last.ranges, MarketRanges.none);
      expect(reads.asked.last.sort, ListingSort.oldest, reason: 'the order narrows nothing and is kept');
      expect(tester.takeException(), isNull);
    });

    testWidgets('the offer tabs on the board and the drawer\'s offer are one choice', (WidgetTester tester) async {
      final (_, ListingsCubit cubit) = await _pump(tester);
      await tester.tap(find.widgetWithText(ChoiceChip, 'للإيجار'));
      await tester.pumpAndSettle();
      expect(cubit.boardOfferGroup, ListingOfferGroup.rent);
      await _openDrawer(tester);
      expect(_selected(tester, 'offer-rent'), isTrue);
      await _tapIn(tester, 'offer-wanted');
      await _apply(tester);
      expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'مطلوب')).selected, isTrue);
    });
  });

  // Pathwalk round 5, item 52 (owner, 27 Nov 2026, «a»): the goods drawer's button read «عرض النتائج 1» too, the number being
  // the filters held, not the results. The button says «عرض النتائج»; the count sits apart in the header, in counted words.
  group('the drawer: «عرض النتائج» is the button, the filter count sits apart in the header', () {
    testWidgets('the button reads only «عرض النتائج» at 0, 1, 2, 3 and 4 filters; the header carries the count',
        (WidgetTester tester) async {
      final SemanticsHandle semantics = tester.ensureSemantics();
      await _pump(tester);
      await _openDrawer(tester);
      expect(_applyWords(tester), <String?>['عرض النتائج']);
      expect(_key('marketFiltersHeaderCount'), findsNothing, reason: 'no filter, no count');

      void count(String text, String words) {
        expect(_applyWords(tester), <String?>['عرض النتائج'], reason: 'the button, at $text');
        expect(find.descendant(of: _key('marketFiltersApply'), matching: _key('marketFiltersHeaderCount')), findsNothing,
            reason: 'the count is not inside the button');
        expect(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.text(text)), findsOneWidget, reason: text);
        expect(find.bySemanticsLabel(words), findsOneWidget, reason: words);
        expect(tester.getRect(_key('marketFiltersHeaderCount')).bottom, lessThan(tester.getTopLeft(_key('marketFiltersBody')).dy),
            reason: 'the count is in the header, above the list');
      }

      // 1: the ORDER alone, which narrows nothing and counts.
      await _tapIn(tester, 'sort-cheapest');
      count('1', 'فلتر واحد مفعّل');
      await _tapIn(tester, 'since-7', up: true);
      count('2', 'فلتران مفعّلان');
      await _tapIn(tester, 'condition-used', up: true);
      count('3', '3 فلاتر مفعّلة');
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '500');
      await tester.pumpAndSettle();
      count('4', '4 فلاتر مفعّلة');
      semantics.dispose();
    });

    testWidgets('the «الفلاتر» button on the goods board is said ONCE: «الفلاتر» alone, then «الفلاتر، » and the counted words',
        (WidgetTester tester) async {
      final SemanticsHandle semantics = tester.ensureSemantics();
      await _pump(tester);
      // Exact matches: a button that merged its children read «الفلاتر، فلتر واحد مفعّل، الفلاتر، 1» (review L1).
      expect(find.bySemanticsLabel('الفلاتر'), findsOneWidget, reason: 'nothing applied: the word alone');
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-cheapest');
      await _apply(tester);
      expect(find.bySemanticsLabel('الفلاتر، فلتر واحد مفعّل'), findsOneWidget);
      expect(find.bySemanticsLabel('الفلاتر'), findsNothing);
      await _openDrawer(tester);
      await _tapIn(tester, 'since-7', up: true);
      await _apply(tester);
      expect(find.bySemanticsLabel('الفلاتر، فلتران مفعّلان'), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('مفعّلة')), findsNothing, reason: 'the old «n مفعّلة» is gone');
      // Said once: the node's label is complete and no node under it (the InkWell's, with the word and the pill) says it again.
      int under(SemanticsNode n) {
        int c = 0;
        n.visitChildren((SemanticsNode k) {
          c += 1 + under(k);
          return true;
        });
        return c;
      }
      expect(under(tester.getSemantics(find.bySemanticsLabel('الفلاتر، فلتران مفعّلان'))), 0, reason: 'no second stop under the button');
      // The tap stays on the node although its children's semantics are excluded: a screen reader's double tap opens the drawer.
      final SemanticsNode node = tester.getSemantics(_key('marketFiltersButton'));
      tester.binding.renderViews.first.owner!.semanticsOwner!.performAction(node.id, SemanticsAction.tap);
      await tester.pumpAndSettle();
      expect(find.text('الفلاتر والترتيب'), findsOneWidget, reason: 'the drawer opened by the node\'s own tap action');
      semantics.dispose();
    });

    testWidgets('over applied filters the header\'s count and the page\'s pill are two widgets with two keys (review L2)',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-cheapest');
      await _apply(tester);
      expect(find.descendant(of: _key('marketFiltersCount'), matching: find.text('1')), findsOneWidget,
          reason: 'the page\'s pill: one filter applied');
      await _openDrawer(tester);
      await _tapIn(tester, 'since-7', up: true);
      expect(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.text('2')), findsOneWidget,
          reason: 'the header: the draft\'s two');
      expect(_key('marketFiltersHeaderCount'), findsOneWidget);
      expect(_key('marketFiltersCount'), findsOneWidget, reason: 'the page\'s pill is still its own, and still one');
    });

    testWidgets('«مسح الكل» takes the count to nothing, and the old pill inside the button is gone', (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-oldest');
      expect(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.text('1')), findsOneWidget);
      await tester.tap(_key('marketFiltersClear'));
      await tester.pumpAndSettle();
      expect(_key('marketFiltersHeaderCount'), findsNothing);
      expect(_applyWords(tester), <String?>['عرض النتائج']);
    });
  });
}
