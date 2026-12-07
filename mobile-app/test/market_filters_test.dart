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
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/listings/market_filters.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart' show typeIsRented;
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

// ---------------------------------------------------------------------------------------------------------------------------------------
// IN-5 (goods, 5 Dec 2026): the two price boxes of the drawer read riyals with K1 (offrw MONEY, `readAmountBox` + `RiyalAmountFormatter`).

/// The sentences a held price box says, as TEXT. The owner approved K1's first two word for word (4 Dec 2026) and the third is K1's range template with
/// this board's own ceiling (5 Dec). They are written out here and never read from the code under test, so a reworded constant fails by name.
const String _whole = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _digitsOnly = 'اكتب المبلغ بالأرقام فقط';
const String _range = 'اكتب مبلغًا من 0 إلى 100,000,000,000 ريال';
const String _backwards = 'الحد الأدنى للسعر أكبر من الحد الأعلى';

/// One row of what a price box is given: the text, what the box shows when it is typed key by key, what it shows when it is pasted whole, the sentence it
/// is named with (null when it is readable), and the number «عرض النتائج» then applies (null when none: held, or zero).
typedef _PriceRow = (String text, String typed, String pasted, String? sentence, int? applies);

const List<_PriceRow> _priceRows = <_PriceRow>[
  ('4,5', '4,5', '4,5', _whole, null),
  ('4٫5', '4.5', '4.5', _whole, null),
  ('10.5', '10.5', '10.5', _whole, null),
  ('10,000', '10,000', '10,000', null, 10000),
  ('10.000', '10.000', '10.000', _whole, null),
  ('1.2.3', '1.2.3', '1.2.3', _whole, null),
  ('٤٥٠٠', '4,500', '4,500', null, 4500),
  ('4500 ريال', '4,500 ريال', '4500 ريال', null, 4500),
  ('.', '.', '.', _whole, null),
  ('4500.', '4,500.', '4500.', null, 4500),
  ('000123', '000123', '000123', null, 123),
  ('0050', '0050', '0050', null, 50),
  ('100000001', '100,000,001', '100,000,001', null, 100000001),
  ('100,000,001', '100,000,001', '100,000,001', null, 100000001),
  ('1,000,000,000', '1,000,000,000', '1,000,000,000', null, 1000000000),
  ('100,000,000.50', '100,000,000.50', '100,000,000.50', _whole, null),
  ('1234567890', '1,234,567,890', '1,234,567,890', null, 1234567890),
  ('99999999999', '99,999,999,999', '99,999,999,999', null, 99999999999),
  ('100000000000', '100,000,000,000', '100,000,000,000', null, 100000000000),
  ('100000000001', '100,000,000,001', '100,000,000,001', _range, null),
  ('abc', 'abc', 'abc', _digitsOnly, null),
  ('ريال', 'ريال', 'ريال', _digitsOnly, null),
  ('0', '0', '0', null, null),
  ('38000', '38,000', '38,000', null, 38000),
  ('12,500,000', '12,500,000', '12,500,000', null, 12500000),
];

/// The box's text as the box holds it.
String _boxText(WidgetTester tester, String k) => tester.widget<TextField>(_key(k)).controller!.text;

/// The text of a labelled line under the price row, null when none is drawn at [k].
String? _lineAt(WidgetTester tester, String k) => _key(k).evaluate().isEmpty ? null : tester.widget<Text>(_key(k)).data;

/// Whether the box is outlined red (a held box, or the pair of a backwards range).
bool _red(WidgetTester tester, String k) {
  final InputBorder? b = tester.widget<TextField>(_key(k)).decoration!.enabledBorder;
  return b is OutlineInputBorder && b.borderSide.color == Colors.red.shade400;
}

bool _canApply(WidgetTester tester) => tester.widget<ElevatedButton>(_key('marketFiltersApply')).onPressed != null;
bool _canClear(WidgetTester tester) => tester.widget<TextButton>(_key('marketFiltersClear')).onPressed != null;

/// The number in the header's count, null when the count is not drawn.
String? _headerCount(WidgetTester tester) => _key('marketFiltersHeaderCount').evaluate().isEmpty
    ? null
    : tester.widget<Text>(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.byType(Text))).data;

/// [text] given to the box [k] either key by key (each key is the box's own text plus one character, the caret at the end) or whole, as a paste is. The
/// box is emptied first: `enterText` fires only when the text CHANGES, so a box left on the last row's text would swallow a row that ends the same.
Future<void> _givePrice(WidgetTester tester, String k, String text, {required bool typed}) async {
  await tester.enterText(_key(k), '');
  await tester.pump();
  if (!typed) {
    await tester.enterText(_key(k), text);
    await tester.pump();
    return;
  }
  await tester.showKeyboard(_key(k));
  for (final int rune in text.runes) {
    final String next = _boxText(tester, k) + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// The ranges the board was last asked for.
MarketRanges _lastRanges(_Reads reads) => reads.asked.last.ranges;

void main() {
  group('MarketFilters', () {
    // The sale tab: it has every filter but «مدة الإيجار» (goods B9: the rent tab has no quantity floor and no price order without a
    // period, the wanted tab no delivery; the B9 group below holds each tab to its own).
    const MarketFilters base = MarketFilters(offerGroup: ListingOfferGroup.sale);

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
        expect(tag.without.offerGroup, ListingOfferGroup.sale);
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
      // From the rent tab, so the drawer's own offer is what moves the board to the sale tab: the sale tab has every filter set here
      // (goods B9: the rent tab has no quantity floor and no price order without a period).
      await tester.tap(find.widgetWithText(ChoiceChip, 'للإيجار'));
      await tester.pumpAndSettle();
      expect(reads.asked, hasLength(2));
      final String type = _typeOf(ListingGroup.heavyEquipment);
      await _openDrawer(tester);

      await _tapIn(tester, 'offer-sale');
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
      expect(reads.asked, hasLength(2), reason: 'nothing is read while the drawer is a draft');
      expect(find.descendant(of: _key('marketFiltersHeaderCount'), matching: find.text('8')), findsOneWidget,
          reason: 'the count sits in the header, apart from the button');

      await _apply(tester);
      expect(reads.asked, hasLength(3), reason: 'one read for the whole set');
      final _Ask ask = reads.asked.last;
      expect(ask.offer, ListingOfferGroup.sale);
      expect(ask.categories, <String>[type]);
      expect(ask.condition, ListingCondition.used);
      expect(ask.after, postedSinceFor(7).cutoff);
      expect(ask.sort, ListingSort.cheapest);
      expect(ask.ranges, const MarketRanges(priceMin: 5000, priceMax: 90000, qtyMin: 25, brand: 'كاتر', deliveryOnly: true),
          reason: 'Eastern Arabic digits read; the brand tidied; delivery on');
      expect(cubit.boardOfferGroup, ListingOfferGroup.sale);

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
      expect(cleared.offer, ListingOfferGroup.sale);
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

  // ===================================================================================================================================
  // IN-5 (goods, 5 Dec 2026): through the REAL sheet, on the page's own drawer. `GroupedDigitsFormatter` dropped every mark at the key («4,5» was 45,
  // «10.5» was 105, «10.000» was 10,000, a 12th digit applied a tenth, a whole 12-digit paste was refused and «100,000,000.50» applied ×100), all in
  // silence. Both price boxes now keep what they cannot read, name it under the row with a line labelled by the box, and «عرض النتائج» waits.
  group('IN-5: the two price boxes keep what they cannot read and name it, and never apply it', () {
    const List<(String, String, String, String)> boxes = <(String, String, String, String)>[
      // box key, line key, the label the line starts with, the ranges argument it fills
      ('price-min', 'market-price-sentence-min', 'أقل سعر', 'priceMin'),
      ('price-max', 'market-price-sentence-max', 'أعلى سعر', 'priceMax'),
    ];

    MarketRanges ranges(String arg, int n) => arg == 'priceMin' ? MarketRanges(priceMin: n) : MarketRanges(priceMax: n);

    for (final (String box, String lineKey, String label, String arg) in boxes) {
      final String other = box == 'price-min' ? 'price-max' : 'price-min';
      final String otherLine = lineKey.endsWith('min') ? 'market-price-sentence-max' : 'market-price-sentence-min';

      for (final bool typed in <bool>[true, false]) {
        final String how = typed ? 'typed key by key' : 'pasted whole';

        testWidgets('H1 $box, $how: every row. The box keeps its text, a held box says its own labelled line and nothing else is red, the button waits and a tap on it changes nothing',
            (WidgetTester tester) async {
          final (_Reads reads, _) = await _pump(tester);
          await _openDrawer(tester);
          await _reveal(tester, box);
          expect(_canClear(tester), isFalse, reason: 'CONTROL: an empty drawer has nothing to clear');
          for (final _PriceRow row in _priceRows) {
            final String text = row.$1;
            final String why = '$box $how «$text»';
            await _givePrice(tester, box, text, typed: typed);
            expect(_boxText(tester, box), typed ? row.$2 : row.$3, reason: '$why: the box');
            final String? sentence = row.$4;
            if (sentence != null) {
              expect(_lineAt(tester, lineKey), '$label: $sentence', reason: '$why: its own labelled line');
              expect(_lineAt(tester, otherLine), isNull, reason: '$why: no line for the other box');
              expect(find.text(_backwards), findsNothing, reason: '$why: a held box is not a backwards range');
              expect(_red(tester, box), isTrue, reason: '$why: the held box is red');
              expect(_red(tester, other), isFalse, reason: '$why: the other box is not');
              expect(_canApply(tester), isFalse, reason: '$why: «عرض النتائج» waits');
              expect(_headerCount(tester), isNull, reason: '$why: a held box is no applied filter');
              expect(_canClear(tester), isTrue, reason: '$why: a held text is something to clear');
              final int asked = reads.asked.length;
              await tester.tap(_key('marketFiltersApply'));
              await tester.pumpAndSettle();
              expect(reads.asked.length, asked, reason: '$why: a tap on the waiting button asks the board for nothing (a COUNT)');
              expect(find.text('الفلاتر والترتيب'), findsOneWidget, reason: '$why: the drawer stays open');
            } else {
              expect(_lineAt(tester, lineKey), isNull, reason: '$why: a readable box says nothing');
              expect(_lineAt(tester, otherLine), isNull, reason: '$why: nor the other');
              expect(_red(tester, box), isFalse, reason: '$why: not red');
              expect(_canApply(tester), isTrue, reason: '$why: «عرض النتائج» is ready');
              expect(_headerCount(tester), row.$5 == null ? isNull : '1', reason: '$why: the count');
            }
          }
          expect(tester.takeException(), isNull);
        });

        testWidgets('H1 $box, $how: every readable row applies the number the box reads, and the board is asked for exactly it',
            (WidgetTester tester) async {
          for (final _PriceRow row in _priceRows) {
            if (row.$4 != null) continue;
            final String why = '$box $how «${row.$1}»';
            await tester.pumpWidget(const SizedBox.shrink());
            final (_Reads reads, _) = await _pump(tester);
            await _openDrawer(tester);
            await _reveal(tester, box);
            await _givePrice(tester, box, row.$1, typed: typed);
            final int asked = reads.asked.length;
            await _apply(tester);
            // A zero is readable and is no filter: the set is the one the board already shows, so the board is not asked again.
            expect(reads.asked.length, row.$5 == null ? asked : asked + 1, reason: '$why: one read for the whole set, none for no filter');
            expect(_lastRanges(reads), row.$5 == null ? MarketRanges.none : ranges(arg, row.$5!), reason: '$why: what the board is asked for');
          }
        });
      }
    }

    testWidgets('H2 PASTED alone: a unit word pasted by itself, and the unit beside a number («4500 ريال»), in both boxes', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), 'ريال');
      await tester.enterText(_key('price-max'), 'ريال');
      await tester.pumpAndSettle();
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_digitsOnly');
      expect(_lineAt(tester, 'market-price-sentence-max'), 'أعلى سعر: $_digitsOnly', reason: 'the same sentence twice is TWO lines, one for each box');
      await tester.enterText(_key('price-min'), '4500 ريال');
      await tester.enterText(_key('price-max'), '9000 ريال');
      await tester.pumpAndSettle();
      expect(_boxText(tester, 'price-min'), '4500 ريال', reason: 'a pasted unit stays as pasted');
      await _apply(tester);
      expect(_lastRanges(reads), const MarketRanges(priceMin: 4500, priceMax: 9000));
    });

    /// The clipboard answers [text] for the rest of the test (Flutter's toolbar paste reads it).
    void clipboard(WidgetTester tester, String text) {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
        if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
        return null;
      });
    }

    EditableTextState editable(WidgetTester tester, String k) => tester.state<EditableTextState>(find.descendant(of: _key(k), matching: find.byType(EditableText)));

    for (final (String box, String lineKey, String label, _) in boxes) {
      testWidgets('H2 PASTE OVER $box: select all, then paste over a price through Flutter\'s own toolbar. «4,5», «4,50» and «٤,٥» over «4,500» and «1,0000» over «1,000» are kept and named, never 45, 450 or 10,000',
          (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        const List<(String, String, String, String)> rows = <(String, String, String, String)>[
          // the digits typed first, what the box then shows, what is pasted over all of it, what the box then holds
          ('4500', '4,500', '4,5', '4,5'),
          ('4500', '4,500', '4,50', '4,50'),
          ('4500', '4,500', '٤,٥', '4,5'),
          ('1000', '1,000', '1,0000', '1,0000'),
        ];
        for (final (String first, String shown, String pasted, String kept) in rows) {
          await tester.pumpWidget(const SizedBox.shrink());
          clipboard(tester, pasted);
          final (_Reads reads, _) = await _pump(tester);
          await _openDrawer(tester);
          await _reveal(tester, box);
          await tester.enterText(_key(box), first);
          await tester.pump();
          expect(_boxText(tester, box), shown, reason: 'CONTROL: the price the box holds');
          await tester.tap(_key(box));
          await tester.pump();
          final EditableTextState state = editable(tester, box);
          state.selectAll(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(tester.widget<TextField>(_key(box)).controller!.selection, TextSelection(baseOffset: 0, extentOffset: shown.length),
              reason: 'CONTROL: the whole price is REALLY selected, as the toolbar leaves it');
          await state.pasteText(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(_boxText(tester, box), kept, reason: '«$pasted» pasted over the selected «$shown»');
          expect(_lineAt(tester, lineKey), '$label: $_whole', reason: '«$pasted» over «$shown» is named under the row');
          expect(_canApply(tester), isFalse);
          final int asked = reads.asked.length;
          await tester.tap(_key('marketFiltersApply'));
          await tester.pumpAndSettle();
          expect(reads.asked.length, asked, reason: '«$pasted» over «$shown»: the board is asked for nothing (a COUNT)');
        }
      });

      testWidgets('H2 CONTROLS in $box: «500» of «4,500» selected and «5» typed is «45» and applies 45; «38000» pasted over the whole price is «38,000»; «50» selected and «7» typed is «4,700»',
          (WidgetTester tester) async {
        Future<void> handOver(int from, int to, String text) async {
          await tester.tap(_key(box));
          await tester.pump();
          tester.widget<TextField>(_key(box)).controller!.selection = TextSelection(baseOffset: from, extentOffset: to);
          await tester.pump();
          tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));
          await tester.pump();
        }

        for (final (int from, int to, String text, String kept) in <(int, int, String, String)>[
          (2, 5, '4,5', '45'),
          (0, 5, '38000', '38,000'),
          (2, 4, '4,700', '4,700'),
        ]) {
          await tester.pumpWidget(const SizedBox.shrink());
          await _pump(tester);
          await _openDrawer(tester);
          await _reveal(tester, box);
          await tester.enterText(_key(box), '4500');
          await tester.pump();
          expect(_boxText(tester, box), '4,500', reason: 'CONTROL');
          await handOver(from, to, text);
          expect(_boxText(tester, box), kept, reason: 'a digits-only edit at one place, read as such');
          expect(_lineAt(tester, lineKey), isNull);
          expect(_canApply(tester), isTrue);
        }
      });

      testWidgets('H2 COMPOSING in $box: an IME that RE-WRITES a composing «4,500» as «4,5» is kept and named; digits typed while the keyboard composes them are written as before',
          (WidgetTester tester) async {
        final (_Reads reads, _) = await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, box);
        await tester.tap(_key(box));
        await tester.pump();
        tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 5)));
        await tester.pump();
        expect(_boxText(tester, box), '4,500');
        expect(tester.widget<TextField>(_key(box)).controller!.value.composing, const TextRange(start: 0, end: 5),
            reason: 'CONTROL: the field really holds the composing range the keyboard sent');
        tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
        await tester.pump();
        expect(_boxText(tester, box), '4,5', reason: 'kept as the keyboard handed it, never turned into 45');
        expect(_lineAt(tester, lineKey), '$label: $_whole');
        final int asked = reads.asked.length;
        await tester.tap(_key('marketFiltersApply'));
        await tester.pumpAndSettle();
        expect(reads.asked.length, asked, reason: 'the board is asked for nothing (a COUNT)');
        await tester.enterText(_key(box), '');
        await tester.pump();
        await tester.tap(_key(box));
        await tester.pump();
        for (final String text in <String>['4', '45', '450', '4500']) {
          tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length), composing: TextRange(start: 0, end: text.length)));
          await tester.pump();
        }
        expect(_boxText(tester, box), '4,500', reason: 'typing digits while they are composed is written as before');
        expect(_lineAt(tester, lineKey), isNull);
      });
    }

    testWidgets('H3 THE ROW: each held box says ITS OWN line, min first, under the boxes; two held boxes with the SAME sentence are TWO lines; a held box never feeds «من above إلى»',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      Future<void> both(String min, String max) async {
        await tester.enterText(_key('price-min'), '');
        await tester.enterText(_key('price-max'), '');
        await tester.pump();
        await tester.enterText(_key('price-min'), min);
        await tester.enterText(_key('price-max'), max);
        await tester.pump();
      }

      // two different sentences
      await both('4,5', 'abc');
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_whole');
      expect(_lineAt(tester, 'market-price-sentence-max'), 'أعلى سعر: $_digitsOnly');
      expect(tester.getTopLeft(_key('market-price-sentence-min')).dy, greaterThan(tester.getBottomLeft(_key('price-min')).dy), reason: 'under the boxes');
      expect(tester.getTopLeft(_key('market-price-sentence-max')).dy, greaterThan(tester.getTopLeft(_key('market-price-sentence-min')).dy), reason: 'min first');
      expect(_red(tester, 'price-min'), isTrue);
      expect(_red(tester, 'price-max'), isTrue);
      // the SAME sentence twice: two lines, a label each
      await both('4,5', '10.5');
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_whole');
      expect(_lineAt(tester, 'market-price-sentence-max'), 'أعلى سعر: $_whole');
      expect(find.textContaining(_whole), findsNWidgets(2), reason: 'never one unlabelled line mapped to a box by order');
      // both over the ceiling
      await both('100000000001', '200000000000');
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_range');
      expect(_lineAt(tester, 'market-price-sentence-max'), 'أعلى سعر: $_range');
      // min held, max readable: the min line only
      await both('4,5', '9000');
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_whole');
      expect(_lineAt(tester, 'market-price-sentence-max'), isNull, reason: 'no line for a readable max');
      expect(_red(tester, 'price-min'), isTrue);
      expect(_red(tester, 'price-max'), isFalse);
      expect(find.text(_backwards), findsNothing);
      expect(_headerCount(tester), '1', reason: 'a held min is no applied filter: the readable max alone is counted');
      // max held, min readable: the max line only, labelled for the max (a line never takes the other box's label or key)
      await both('9000', '4,5');
      expect(_lineAt(tester, 'market-price-sentence-max'), 'أعلى سعر: $_whole');
      expect(_lineAt(tester, 'market-price-sentence-min'), isNull);
      expect(_red(tester, 'price-max'), isTrue);
      expect(_red(tester, 'price-min'), isFalse);
      expect(find.text(_backwards), findsNothing, reason: 'a held max (4,5 would be 45) is not smaller than a min of 9,000');
      // a held «10.000» (it would be 10,000) over a readable «5,000»: only its own line, never «من above إلى»
      await both('10.000', '5,000');
      expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_whole');
      expect(_lineAt(tester, 'market-price-sentence-max'), isNull);
      expect(find.text(_backwards), findsNothing, reason: 'a held box feeds no comparison');
      expect(_headerCount(tester), '1', reason: 'the held min does not count, the readable max does (the button waits, the count does not)');
      expect(_canApply(tester), isFalse);
      // both readable and backwards: the old line only, the old way
      await both('9,000', '500');
      expect(find.text(_backwards), findsOneWidget);
      expect(_lineAt(tester, 'market-price-sentence-min'), isNull);
      expect(_lineAt(tester, 'market-price-sentence-max'), isNull);
      expect(_red(tester, 'price-min'), isTrue, reason: 'the pair is red when it is backwards');
      expect(_red(tester, 'price-max'), isTrue);
      expect(_canApply(tester), isFalse);
      // mended: nothing
      await both('9,000', '9,500');
      expect(find.text(_backwards), findsNothing);
      expect(_lineAt(tester, 'market-price-sentence-min'), isNull);
      expect(_canApply(tester), isTrue);
      expect(tester.takeException(), isNull);
    });

    testWidgets('H3b SAME FRAME: a key that makes a box held, or the pair backwards, and a tap on «عرض النتائج» before the next frame apply nothing and leave the drawer open',
        (WidgetTester tester) async {
      for (final (String min, String max, String key, bool held, String why) in <(String, String, String, bool, String)>[
        ('4,500.', '9,000', '5', true, '«4,500.» is read (a bare trailing point); one more key makes «4,500.5», a fraction, held'),
        ('950', '9,000', '0', false, '«950» is under «9,000»; one more key makes «9500», over it, backwards'),
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        final (_Reads reads, _) = await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, 'price-min');
        await _givePrice(tester, 'price-min', min, typed: false);
        await _givePrice(tester, 'price-max', max, typed: false);
        expect(_canApply(tester), isTrue, reason: '$why: CONTROL, the button is drawn ready for the text before the key');
        final int asked = reads.asked.length;
        await tester.showKeyboard(_key('price-min'));
        await tester.pump();
        final String next = _boxText(tester, 'price-min') + key;
        tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
        // NO pump: no frame has run since the key, so the button on screen is still the ready one of the text before it
        expect(_canApply(tester), isTrue, reason: '$why: CONTROL, still drawn ready (the hole this row closes)');
        await tester.tap(_key('marketFiltersApply'));
        await tester.pumpAndSettle();
        expect(find.text('الفلاتر والترتيب'), findsOneWidget, reason: '$why: the tap applied nothing, the drawer is still open');
        expect(reads.asked.length, asked, reason: '$why: the board was not asked');
        expect(_canApply(tester), isFalse, reason: '$why: and after the frame the button waits');
        if (held) {
          expect(_lineAt(tester, 'market-price-sentence-min'), 'أقل سعر: $_whole', reason: '$why: the box says why');
        } else {
          expect(find.text(_backwards), findsOneWidget, reason: '$why: the pair says why');
        }
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('H4 «مسح الكل» is enabled by a text the box holds even when nothing is applied: a held text, a typed «0», and the other box; pressed, the boxes and the lines are gone and the button is ready',
        (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      expect(_canClear(tester), isFalse, reason: 'CONTROL: empty');
      for (final (String box, String text) in <(String, String)>[('price-min', 'abc'), ('price-max', '4,5'), ('price-min', '0'), ('price-max', '0')]) {
        await tester.enterText(_key(box), text);
        await tester.pump();
        expect(_canClear(tester), isTrue, reason: '$box «$text»');
        await tester.tap(_key('marketFiltersClear'));
        await tester.pumpAndSettle();
        expect(_boxText(tester, box), '', reason: '$box «$text» cleared');
        expect(_lineAt(tester, 'market-price-sentence-min'), isNull);
        expect(_lineAt(tester, 'market-price-sentence-max'), isNull);
        expect(_canApply(tester), isTrue);
        expect(_canClear(tester), isFalse, reason: 'nothing left to clear');
      }
    });

    testWidgets('H5 THE BOUND: «100,000,000,000» is the largest price a box reads (the board\'s), the 13th digit is named with this board\'s own range, and a text of any length ends named without a throw',
        (WidgetTester tester) async {
      // the two pins on the constant itself: moving either by itself fails by name
      expect(kMarketPriceRangeSentence, 'اكتب مبلغًا من 0 إلى 100,000,000,000 ريال');
      expect(MarketRanges.maxPrice, 100000000000);
      for (final (String box, String lineKey, String label, String arg) in boxes) {
        await tester.pumpWidget(const SizedBox.shrink());
        final (_Reads reads, _) = await _pump(tester);
        await _openDrawer(tester);
        await _reveal(tester, box);
        await _givePrice(tester, box, '100000000000', typed: true);
        expect(_boxText(tester, box), '100,000,000,000', reason: '$box: 12 digits typed are all kept (the old box cut them to 11 and applied a tenth)');
        expect(_lineAt(tester, lineKey), isNull);
        await _givePrice(tester, box, '1000000000000', typed: true);
        expect(_boxText(tester, box), '1,000,000,000,000', reason: '$box: the 13th key is kept too');
        expect(_lineAt(tester, lineKey), '$label: $_range');
        expect(_canApply(tester), isFalse);
        await _givePrice(tester, box, '100000000001', typed: false);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: one over the ceiling, pasted');
        await _givePrice(tester, box, '1234567890123456789012345', typed: true);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: 25 digits typed');
        await _givePrice(tester, box, '9' * 100000, typed: false);
        expect(_lineAt(tester, lineKey), '$label: $_range', reason: '$box: 100,000 digits pasted');
        expect(_boxText(tester, box).length, greaterThan(100000), reason: '$box: nothing of it was dropped');
        expect(tester.takeException(), isNull);
        await _givePrice(tester, box, '100000000000', typed: false);
        expect(_boxText(tester, box), '100,000,000,000', reason: '$box: a 12-digit PASTE is read (the old box refused it whole)');
        expect(_lineAt(tester, lineKey), isNull);
        final int asked = reads.asked.length;
        await _apply(tester);
        expect(reads.asked.length, asked + 1);
        expect(_lastRanges(reads), ranges(arg, 100000000000), reason: '$box: applied at the ceiling');
      }
    });

    testWidgets('H6 the drawer OPENS on what is applied, grouped, with no line: a price pair that was applied reads back and is applied again unchanged',
        (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester);
      await cubit.loadBoard(offerGroup: ListingOfferGroup.sale, ranges: const MarketRanges(priceMin: 5000, priceMax: 100000000000));
      await tester.pumpAndSettle();
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      expect(_boxText(tester, 'price-min'), '5,000');
      expect(_boxText(tester, 'price-max'), '100,000,000,000');
      expect(_lineAt(tester, 'market-price-sentence-min'), isNull);
      expect(_lineAt(tester, 'market-price-sentence-max'), isNull);
      expect(_canApply(tester), isTrue);
      await _apply(tester);
      expect(_lastRanges(reads), const MarketRanges(priceMin: 5000, priceMax: 100000000000));
    });

    testWidgets('H7 CONTROLS: the digits are LTR and the unit stays; the quantity box is NOT on K1 («1,5» is still 15 and a 9th digit is still refused)',
        (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _reveal(tester, 'price-min');
      for (final String box in <String>['price-min', 'price-max']) {
        final TextField field = tester.widget<TextField>(_key(box));
        expect(field.textDirection, TextDirection.ltr, reason: box);
        expect(field.textAlign, TextAlign.left, reason: box);
        expect(field.decoration!.suffixText, 'ريال', reason: box);
        expect(field.keyboardType, TextInputType.number, reason: box);
      }
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'qty-min');
      await tester.enterText(_key('qty-min'), '1,5');
      await tester.pump();
      expect(_boxText(tester, 'qty-min'), '15', reason: 'the quantity box keeps its own reader: the mark is dropped');
      await tester.enterText(_key('qty-min'), '');
      await tester.pump();
      await tester.showKeyboard(_key('qty-min'));
      for (final int rune in '123456789'.runes) {
        final String next = _boxText(tester, 'qty-min') + String.fromCharCode(rune);
        tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
        await tester.pump();
      }
      expect(_boxText(tester, 'qty-min'), '12,345,678', reason: 'the 9th digit is refused, as before');
      await tester.enterText(_key('qty-min'), '1,5');
      await tester.pump();
      expect(_lineAt(tester, 'market-price-sentence-min'), isNull, reason: 'the quantity box has no sentence');
      await _apply(tester);
      expect(_lastRanges(reads), const MarketRanges(qtyMin: 15));
    });
  });

  // GOODS B9 (goods/PLAN.md §7.5, owner GO 25 Nov 2026): each tab draws its own filters. «للإيجار» has «مدة الإيجار», no quantity
  // floor, and no price order or range until a period is chosen (a price per hour against a price per month is no order); «للبيع» has
  // «وحدة البيع» once ONE type is chosen; «مطلوب» asks «الكمية المطلوبة على الأقل» and has no delivery. Switching tab, in the drawer or
  // on the board's own chips, drops what the new tab has not. The words are written out here, never read from the code under test.
  group('goods B9: each tab draws its own filters', () {
    // Fixtures from the catalogue, held by a CONTROL: rebar is sold (never hired) by the ton, the kilo and the piece; an excavator is
    // hired, and sold in one unit only.
    const String rebar = 'rebar', excavator = 'excavator';
    const MarketFilters sale = MarketFilters(offerGroup: ListingOfferGroup.sale);
    const MarketRanges every = MarketRanges(priceMin: 500, priceMax: 9000, qtyMin: 25, brand: 'كاتر', deliveryOnly: true);
    const MarketRanges everyInTons = MarketRanges(priceMin: 500, priceMax: 9000, qtyMin: 25, brand: 'كاتر', deliveryOnly: true, unit: 'طن');

    test('CONTROL: the fixtures are what the catalogue says', () {
      expect(typeIsRented(kListingTypes[rebar]!), isFalse);
      expect(kListingTypes[rebar]!.units, <String>['طن', 'كيلوجرام', 'قطعة']);
      expect(typeIsRented(kListingTypes[excavator]!), isTrue);
      expect(kListingTypes[excavator]!.units, hasLength(1));
    });

    test('fitted: the rent tab drops the quantity floor, and the price order and range until a period is chosen', () {
      final MarketFilters onSale = sale.copyWith(sort: ListingSort.cheapest, ranges: every);
      expect(onSale.ranges, every, reason: 'CONTROL: the sale tab keeps every one');
      expect(onSale.sort, ListingSort.cheapest);
      final MarketFilters rent = onSale.copyWith(offerGroup: ListingOfferGroup.rent);
      expect(rent.sort, ListingSort.newest, reason: 'no period: no price order');
      expect(rent.ranges, const MarketRanges(brand: 'كاتر', deliveryOnly: true), reason: 'no quantity, no price range; brand and delivery stay');
      final MarketFilters monthly = rent.withPeriod(ListingPriceUnit.perMonth).copyWith(sort: ListingSort.dearest);
      expect(monthly.sort, ListingSort.dearest, reason: 'with a period the price order is offered');
      final MarketFilters ranged = monthly.copyWith(ranges: const MarketRanges(priceMax: 9500, qtyMin: 3, period: ListingPriceUnit.perMonth));
      expect(ranged.ranges, const MarketRanges(priceMax: 9500, period: ListingPriceUnit.perMonth), reason: 'the range within the period; still no quantity');
      expect(ranged.withPeriod(null).sort, ListingSort.newest, reason: 'the period lifted, the price order goes with it');
      expect(ranged.withPeriod(null).ranges, MarketRanges.none);
      expect(ranged.copyWith(sort: ListingSort.oldest).withPeriod(null).sort, ListingSort.oldest, reason: 'a date order needs no period');
    });

    test('fitted: a period only on the rent tab, a unit only on the sale tab with one type sold in more than one unit', () {
      final MarketFilters monthly = const MarketFilters(offerGroup: ListingOfferGroup.rent).withPeriod(ListingPriceUnit.perMonth);
      expect(monthly.ranges.period, ListingPriceUnit.perMonth);
      expect(monthly.copyWith(offerGroup: ListingOfferGroup.sale).ranges.period, isNull);
      expect(monthly.copyWith(offerGroup: ListingOfferGroup.wanted).ranges.period, isNull);
      expect(sale.withPeriod(ListingPriceUnit.perDay).ranges.period, isNull, reason: 'never set off the rent tab');

      final MarketFilters tons = sale.copyWith(category: rebar).withUnit('طن');
      expect(tons.ranges.unit, 'طن');
      expect(tons.unitChoices, <String>['طن', 'كيلوجرام', 'قطعة']);
      expect(tons.copyWith(category: ListingGroup.metals.name).ranges.unit, '', reason: 'a group is no one type');
      expect(tons.copyWith(category: excavator).ranges.unit, '', reason: 'not one of the new type\'s units');
      expect(sale.copyWith(category: excavator).unitChoices, isEmpty, reason: 'one unit is no choice');
      expect(tons.copyWith(offerGroup: ListingOfferGroup.wanted).ranges.unit, '');
      expect(sale.copyWith(category: rebar).withUnit('لتر').ranges.unit, '', reason: 'a unit rebar is not sold in');
    });

    test('fitted: the wanted tab drops delivery and keeps the quantity; the rent tab drops a type that is never hired', () {
      final MarketFilters wanted = sale.copyWith(ranges: every).copyWith(offerGroup: ListingOfferGroup.wanted);
      expect(wanted.ranges, const MarketRanges(priceMin: 500, priceMax: 9000, qtyMin: 25, brand: 'كاتر'));
      expect(sale.copyWith(category: rebar).copyWith(offerGroup: ListingOfferGroup.rent).category, '');
      expect(sale.copyWith(category: excavator).copyWith(offerGroup: ListingOfferGroup.rent).category, excavator);
      expect(sale.copyWith(category: ListingGroup.metals.name).copyWith(offerGroup: ListingOfferGroup.rent).category, ListingGroup.metals.name,
          reason: 'a group with a type for rent stays');
      expect(sale.copyWith(category: rebar).copyWith(offerGroup: ListingOfferGroup.wanted).category, rebar, reason: 'a wish is for any type');
    });

    test('pills, counts and the query: «مدة الإيجار: …» first, «وحدة البيع: …» after the category', () {
      final MarketFilters daily = const MarketFilters(offerGroup: ListingOfferGroup.rent)
          .copyWith(city: 'الرياض', ranges: const MarketRanges(priceMax: 900, period: ListingPriceUnit.perDay), sort: ListingSort.cheapest);
      expect(daily.tags.map((MarketFilterTag t) => t.id).toList(), <String>['period', 'place', 'sort', 'price']);
      expect(daily.tags.first.label, 'مدة الإيجار: باليوم');
      expect(daily.activeCount, 4);
      final MarketFilters lifted = daily.tags.first.without;
      expect(lifted.ranges, MarketRanges.none, reason: 'the period\'s «×» lifts the price range compared within it');
      expect(lifted.sort, ListingSort.newest);
      expect(lifted.city, 'الرياض');
      expect(const MarketFilters(offerGroup: ListingOfferGroup.rent).withPeriod(ListingPriceUnit.perHour).narrows, isTrue);

      final MarketFilters tons = sale.copyWith(category: rebar, condition: ListingCondition.isNew).withUnit('طن');
      expect(tons.tags.map((MarketFilterTag t) => t.id).toList(), <String>['category', 'unit', 'condition']);
      expect(tons.tags[1].label, 'وحدة البيع: طن');
      expect(tons.tags[1].without.category, rebar, reason: 'the unit\'s «×» keeps the type');
      expect(tons.activeCount, 3);
      expect(tons.narrows, isTrue);

      expect(const MarketRanges(period: ListingPriceUnit.perSixMonths, unit: 'طن').query,
          <String, String>{'period': 'perSixMonths', 'unit': 'طن'});
      expect(const MarketRanges(period: ListingPriceUnit.perUnit).query, isEmpty, reason: 'only a time unit is a period');
      expect(const MarketRanges(period: ListingPriceUnit.perDay) == const MarketRanges(period: ListingPriceUnit.perMonth), isFalse);
      expect(const MarketRanges(unit: 'طن') == const MarketRanges(unit: 'قطعة'), isFalse);
      expect(const MarketRanges(unit: 'طن').hashCode, const MarketRanges(unit: 'طن').hashCode);
    });

    testWidgets('«للإيجار»: the six periods, no quantity floor, and no price order or range until a period is chosen', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      expect(_key('period-any'), findsNothing, reason: 'CONTROL: the sale tab has no period');
      await _tapIn(tester, 'offer-rent');
      const Map<String, String> words = <String, String>{
        'perHour': 'بالساعة', 'perDay': 'باليوم', 'perWeek': 'بالأسبوع', 'perMonth': 'بالشهر', 'perSixMonths': 'لستة أشهر', 'perYear': 'بالسنة',
      };
      expect(find.text('مدة الإيجار'), findsOneWidget);
      expect(_selected(tester, 'period-any'), isTrue);
      for (final MapEntry<String, String> w in words.entries) {
        expect(find.descendant(of: _key('period-${w.key}'), matching: find.text(w.value)), findsOneWidget, reason: w.key);
      }
      await _reveal(tester, 'market-price-needs-period');
      expect(find.text('اختر مدة الإيجار لترتيب الأسعار'), findsOneWidget);
      expect(_key('sort-cheapest'), findsNothing);
      expect(_key('sort-dearest'), findsNothing);
      expect(_key('price-min'), findsNothing);
      expect(_key('sort-oldest'), findsOneWidget, reason: 'a date order needs no period');
      await _tapIn(tester, 'marketFiltersMore');
      expect(_key('qty-min'), findsNothing, reason: 'a hire has no quantity');
      expect(_key('brand-field'), findsOneWidget);
      expect(_key('delivery-switch'), findsOneWidget);

      await _tapIn(tester, 'period-perMonth', up: true);
      expect(_selected(tester, 'period-perMonth'), isTrue);
      expect(_key('market-price-needs-period'), findsNothing);
      await _tapIn(tester, 'sort-cheapest');
      await _reveal(tester, 'price-max');
      await tester.enterText(_key('price-max'), '9500');
      await tester.pumpAndSettle();
      await _apply(tester);
      final _Ask ask = reads.asked.last;
      expect(ask.offer, ListingOfferGroup.rent);
      expect(ask.sort, ListingSort.cheapest);
      expect(ask.ranges, const MarketRanges(priceMax: 9500, period: ListingPriceUnit.perMonth));
      expect(find.descendant(of: _key('applied-period'), matching: find.text('مدة الإيجار: بالشهر')), findsOneWidget);

      await tester.ensureVisible(_key('remove-period'));
      await tester.tap(_key('remove-period'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.sort, ListingSort.newest, reason: 'no period, no price order');
      expect(reads.asked.last.ranges, MarketRanges.none);
      expect(tester.takeException(), isNull);
    });

    testWidgets('switching tab in the drawer drops what the new tab has not, and empties its boxes', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'sort-cheapest');
      await _reveal(tester, 'price-min');
      await tester.enterText(_key('price-min'), '500');
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'qty-min');
      await tester.enterText(_key('qty-min'), '25');
      await _reveal(tester, 'delivery-switch');
      await tester.tap(find.text('التوصيل متوفر فقط'));
      await tester.pumpAndSettle();

      await _tapIn(tester, 'offer-rent', up: true);
      expect(_key('sort-cheapest'), findsNothing);
      expect(_key('qty-min'), findsNothing);
      await _apply(tester);
      expect(reads.asked.last.offer, ListingOfferGroup.rent);
      expect(reads.asked.last.sort, ListingSort.newest);
      expect(reads.asked.last.ranges, const MarketRanges(deliveryOnly: true), reason: 'delivery is a hire\'s too');

      await _openDrawer(tester);
      // «المزيد» opens by itself on the delivery applied.
      await _reveal(tester, 'delivery-switch');
      await _tapIn(tester, 'offer-wanted', up: true);
      expect(_key('delivery-switch'), findsNothing);
      await _reveal(tester, 'qty-min');
      expect(_boxText(tester, 'qty-min'), '', reason: 'the floor typed on the sale tab did not ride through the rent tab');
      await _apply(tester);
      expect(reads.asked.last.ranges, MarketRanges.none, reason: 'a wish has no delivery');

      await _openDrawer(tester);
      await _tapIn(tester, 'offer-sale');
      await _reveal(tester, 'price-min');
      expect(_boxText(tester, 'price-min'), '');
      expect(_selected(tester, 'sort-newest'), isTrue);
    });

    // The sheet's own boxes, in ONE drawer: the result is fitted either way, so only the box itself shows a floor kept through a tab without one.
    testWidgets('a quantity typed on «للبيع» does not come back after «للإيجار» in the same drawer', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'marketFiltersMore');
      await _reveal(tester, 'qty-min');
      await tester.enterText(_key('qty-min'), '25');
      await tester.pumpAndSettle();

      await _tapIn(tester, 'offer-rent', up: true);
      expect(_key('qty-min'), findsNothing);
      await _tapIn(tester, 'offer-sale', up: true);
      await _reveal(tester, 'qty-min');
      expect(_boxText(tester, 'qty-min'), '', reason: 'the rent tab has no floor, so the box it hid holds none');
      await _apply(tester);
      expect(reads.asked.last.offer, ListingOfferGroup.sale);
      expect(reads.asked.last.ranges, MarketRanges.none);
      expect(tester.takeException(), isNull);
    });

    testWidgets('«للبيع»: «وحدة البيع» once ONE type is chosen, in the words beside a number; a group has none', (WidgetTester tester) async {
      final (_Reads reads, _) = await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'family-materials');
      await _tapIn(tester, 'group-metals');
      expect(_key('unit-any'), findsNothing, reason: 'a group is no one type');
      await _tapIn(tester, 'type-$rebar');
      expect(find.text('وحدة البيع'), findsOneWidget);
      for (final String u in <String>['طن', 'كيلوجرام', 'قطعة']) {
        expect(find.descendant(of: _key('unit-$u'), matching: find.text(u)), findsOneWidget, reason: u);
      }
      await _tapIn(tester, 'unit-طن');
      await _apply(tester);
      expect(reads.asked.last.categories, <String>[rebar]);
      expect(reads.asked.last.ranges, const MarketRanges(unit: 'طن'));
      expect(find.descendant(of: _key('applied-unit'), matching: find.text('وحدة البيع: طن')), findsOneWidget);

      await _openDrawer(tester);
      await _reveal(tester, 'unit-طن');
      expect(_selected(tester, 'unit-طن'), isTrue, reason: 'the drawer opens on the unit applied');
      await _tapIn(tester, 'type-group-all', up: true);
      expect(_key('unit-any'), findsNothing);
      await _apply(tester);
      expect(reads.asked.last.ranges.unit, '', reason: 'the group drops the unit');
      expect(tester.takeException(), isNull);
    });

    testWidgets('«مطلوب» asks «الكمية المطلوبة على الأقل» and has no delivery; the rent tab offers only types that are hired', (WidgetTester tester) async {
      await _pump(tester);
      await _openDrawer(tester);
      await _tapIn(tester, 'marketFiltersMore');
      expect(find.text('الكمية المتوفرة على الأقل'), findsOneWidget, reason: 'CONTROL: the sale tab');
      await _tapIn(tester, 'offer-wanted', up: true);
      await _reveal(tester, 'qty-min');
      expect(find.text('الكمية المطلوبة على الأقل'), findsOneWidget);
      expect(find.text('الكمية المتوفرة على الأقل'), findsNothing);
      expect(_key('delivery-switch'), findsNothing);

      await _tapIn(tester, 'family-materials', up: true);
      await _tapIn(tester, 'group-metals');
      expect(_key('type-$rebar'), findsOneWidget, reason: 'CONTROL: a wish is for any type');
      await _tapIn(tester, 'offer-rent', up: true);
      await _reveal(tester, 'type-group-all');
      expect(_key('type-$rebar'), findsNothing, reason: 'rebar is never hired');
      final List<ListingTypeSpec> hired = typesInGroup(ListingGroup.metals).where(typeIsRented).toList();
      expect(hired, isNotEmpty);
      for (final ListingTypeSpec t in hired) {
        expect(_key('type-${t.key}'), findsOneWidget, reason: t.key);
      }
    });

    testWidgets('the board\'s own tab chips fit the filters the same way', (WidgetTester tester) async {
      final (_Reads reads, ListingsCubit cubit) = await _pump(tester);
      await cubit.loadBoard(category: rebar, sort: ListingSort.cheapest, ranges: everyInTons);
      await tester.pumpAndSettle();
      expect(reads.asked.last.ranges, everyInTons, reason: 'CONTROL: the sale tab keeps every one');
      await tester.tap(find.widgetWithText(ChoiceChip, 'للإيجار'));
      await tester.pumpAndSettle();
      final _Ask rent = reads.asked.last;
      expect(rent.offer, ListingOfferGroup.rent);
      expect(rent.categories, isEmpty, reason: 'rebar is never hired');
      expect(rent.sort, ListingSort.newest);
      expect(rent.ranges, const MarketRanges(brand: 'كاتر', deliveryOnly: true));
      expect(_key('applied-qty'), findsNothing, reason: 'no pill for what was dropped');

      await cubit.loadBoard(sort: ListingSort.cheapest, ranges: const MarketRanges(priceMax: 900, period: ListingPriceUnit.perDay));
      await tester.pumpAndSettle();
      expect(reads.asked.last.ranges.period, ListingPriceUnit.perDay);
      expect(reads.asked.last.sort, ListingSort.cheapest);
      await tester.tap(find.widgetWithText(ChoiceChip, 'مطلوب'));
      await tester.pumpAndSettle();
      expect(reads.asked.last.ranges, const MarketRanges(priceMax: 900), reason: 'the period is the rent tab\'s');
      expect(reads.asked.last.sort, ListingSort.cheapest, reason: 'a wish\'s prices are ordered without a period');
    });
  });
}
