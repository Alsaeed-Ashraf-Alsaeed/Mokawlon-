// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// main2's parity sweep, rule 4, on the market board: the price window, the quantity floor and
// «التوصيل متوفر فقط» go to H1 under every order, as the site's board sends them
// (webapp/src/app/marketplace/(board)/page.tsx, `posInt`). Before it the app sent the price only
// under a price order, with a floor that hid «السعر عند الطلب», and narrowed each fetched page
// itself for the rest. Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';

const String _title = 'خلاطة خرسانة بسعر عند الطلب';

/// A listing a phone-side window would have hidden under every set below: no price, five in
/// stock, no delivery.
Listing _onRequest(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': _title, 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 0, 'quantity': 5,
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

class _Reads implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  final List<(ListingSort, MarketRanges)> asked = <(ListingSort, MarketRanges)>[];
  final List<String?> postedAfters = <String?>[];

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
    asked.add((sort, ranges));
    postedAfters.add(postedAfter);
    return ListingsPage(listings: <Listing>[_onRequest('l-${asked.length}')], cursor: null, exhausted: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('the site\'s rule and bounds: a whole number above zero within the bound, or no filter', () {
    final MarketRanges r = MarketRanges.typed(
      priceMin: '0', priceMax: '100000000000', qtyMin: '100000001', deliveryOnly: true,
    );
    expect(r, const MarketRanges(priceMax: 100000000000, deliveryOnly: true));
    expect(MarketRanges.typed(qtyMin: '100000000').qtyMin, 100000000);
    expect(MarketRanges.typed(priceMax: '100000000001').priceMax, isNull);
    expect(MarketRanges.typed().any, isFalse);
    expect(const MarketRanges(deliveryOnly: true).any, isTrue);
    expect(const MarketRanges(deliveryOnly: true).query, <String, String>{'deliveryOnly': 'true'});
    expect(MarketRanges.none.query, isEmpty, reason: 'delivery off is no filter, never deliveryOnly=false');
    for (final MarketRanges one in const <MarketRanges>[
      MarketRanges(priceMin: 1), MarketRanges(priceMax: 1), MarketRanges(qtyMin: 1), MarketRanges(deliveryOnly: true),
    ]) {
      expect(one, isNot(MarketRanges.none), reason: 'a change of $one alone must be a new walk');
    }
  });

  Future<_Reads> pumpBoard(WidgetTester tester) async {
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _Reads reads = _Reads();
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
        ],
        child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: MarketplacePage())),
      ),
    ));
    await tester.pumpAndSettle();
    return reads;
  }

  testWidgets('the sheet sends what was typed to the server and draws what it answered, unnarrowed',
      (WidgetTester tester) async {
    final _Reads reads = await pumpBoard(tester);
    expect(reads.asked.single.$2, MarketRanges.none);
    expect(find.text(_title, skipOffstage: false), findsOneWidget);

    await tester.tap(find.text('الفلاتر'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'من'), '0');
    await tester.enterText(find.widgetWithText(TextField, 'إلى'), '900');
    await tester.enterText(find.widgetWithText(TextField, 'مثال: 50'), '5');
    await tester.tap(find.text('التوصيل متوفر فقط'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('تطبيق'));
    await tester.pumpAndSettle();

    expect(reads.asked.last, (ListingSort.newest, const MarketRanges(priceMax: 900, qtyMin: 5, deliveryOnly: true)),
        reason: 'all of it under the date order; a zero is no filter, as on the site');
    expect(find.text(_title, skipOffstage: false), findsOneWidget,
        reason: 'the server answered it; the phone does not second-guess it');
    expect(find.text('المزيد ✓'), findsOneWidget);

    await tester.tap(find.text('المزيد ✓'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, '900'), findsOneWidget, reason: 'the sheet opens on what is applied');
    expect(tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value, isTrue);
    await tester.tap(find.text('مسح الكل'));
    await tester.pumpAndSettle();
    expect(reads.asked.last.$2, MarketRanges.none);
    expect(find.text('المزيد'), findsOneWidget);
  });

  testWidgets('the date window can be chosen under a price order, and goes to the server with it',
      (WidgetTester tester) async {
    // The walk on 9 Nov found the chips greyed out under «الأقل سعراً» — the Firestore-era stand-down
    // — while the site's SinceSelect is live under every order.
    final _Reads reads = await pumpBoard(tester);
    await tester.tap(find.text('الفلاتر'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('الأقل سعراً'));
    await tester.pumpAndSettle();
    expect(reads.asked.last.$1, ListingSort.cheapest);
    expect(reads.postedAfters.last, isNull);
    await tester.ensureVisible(find.text('آخر ٣٠ يوماً', skipOffstage: false));
    await tester.pumpAndSettle();
    await tester.tap(find.text('آخر ٣٠ يوماً'));
    await tester.pumpAndSettle();
    expect(reads.asked.last.$1, ListingSort.cheapest, reason: 'the order stays');
    final DateTime cutoff = DateTime.parse(reads.postedAfters.last!);
    expect(DateTime.now().difference(cutoff).inDays, inInclusiveRange(29, 31),
        reason: 'the window the chip names, sent under the price order');
  });
}
