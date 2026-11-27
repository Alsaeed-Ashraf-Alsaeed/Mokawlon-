// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ADVERTS INSIDE THE BOARDS (adsfeed; the owner, 27 Nov 2026, first-hand: «add should not be on the top of the home
// page, ads should be with every listing page (projects, properties, goods) with every 5 listings you have to show an
// ad … displaying one ad of them after another»). The four boards (the «عقارات» tab, سوق المواد والمعدات, the contractors'
// «المشاريع» tab, and المشاريع المعروضة) draw one advert after every fifth listing; «مشاريعي» and the home feed draw none.
// The order is read from what is DRAWN: each board is scrolled from top to end, and every listing and advert is noted at
// its place in the list, so a lazily built list cannot hide a row from the count.
import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/properties_page.dart' as ui;
import 'package:real_state/ui/widgets/home/home_feed.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/sponsored/board_ads.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _gone = 'تعذر فتح الإعلان الآن، برجاء المحاولة لاحقا';

// ------------------------------------------------------------------------------------------------ the adverts

SponsoredAd _ad(String id) => SponsoredAd(
      id: id,
      title: 'إعلان $id',
      details: 'تفاصيل',
      publisherPhone: '',
      publisherName: 'معلن $id',
      date: '2026-11-01 10:00:00.000',
      status: SponsoredAdStatus.approved,
      expiresAt: '2999-01-01 00:00:00.000000',
    );

/// I1 and I2 as the cubit's seam: the group served [strips] times; an advert [whole] answers its page, any other is gone.
class _Ads implements SponsoredAdsReads {
  _Ads(List<String> ids) : group = <SponsoredAd>[for (final String id in ids) _ad(id)];
  List<SponsoredAd> group;
  int strips = 0;
  bool down = false;

  /// The read of one advert (I2) fails (no network, a timeout, a 5xx) instead of answering «gone» (a 404, null).
  bool openFails = false;
  final List<String> asked = <String>[];

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    strips++;
    if (down) throw StateError('the network went away');
    return SponsoredAdsPage(ads: <SponsoredAd>[...group], cursor: null, exhausted: true);
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async {
    asked.add(id);
    if (openFails) throw StateError('the network went away');
    return null;
  }
}

/// A Random that starts the session where a test says.
class _Start implements Random {
  @override
  int nextInt(int max) => 0;
  @override
  double nextDouble() => 0;
  @override
  bool nextBool() => false;
}

SponsoredCubit _sponsored(WidgetTester tester, _Ads ads) {
  final SponsoredCubit cubit = SponsoredCubit()
    ..adsReads = ads
    ..random = _Start();
  addTearDown(cubit.close);
  return cubit;
}

// ------------------------------------------------------------------------------------------------ the boards' fakes

Property _property(int i) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'عقار $i', 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[], 'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: 'p$i');

class _Properties implements PropertiesReads {
  _Properties(this.count, {this.pageSize});
  final int count;

  /// Rows a page holds; null: everything in the one page. A page after the first waits for [holdMore] when it is set.
  final int? pageSize;
  Completer<void>? holdMore;

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async => PropertiesPage.end;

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
    final int from = startAfter == null ? 0 : int.parse('${startAfter.token}'.substring(1)) + 1;
    if (startAfter != null && holdMore != null) await holdMore!.future;
    final int end = pageSize == null || from + pageSize! > count ? count : from + pageSize!;
    return PropertiesPage(
      properties: <Property>[for (int i = from; i < end; i++) _property(i)],
      cursor: end < count ? PageCursor('p${end - 1}') : null,
      exhausted: end >= count,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Listing _listing(int i) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': 'سلعة $i', 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 1200, 'quantity': 5,
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: 'l$i');

class _Market implements ListingsReads {
  _Market(this.count);
  final int count;

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async => const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);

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
  }) async =>
      ListingsPage(listings: <Listing>[for (int i = 0; i < count; i++) _listing(i)], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Map<String, dynamic> _request(int i, {String customer = ''}) => <String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-${(0xd000 + i).toRadixString(16).padLeft(12, '0')}',
      'customerName': '', 'customerImageUrl': '', 'customerPhone': customer, 'serviceDetails': 'مشروع $i',
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': const <String>['سباكة'], 'photoCount': 0,
    };

/// The projects board: [count] rows in one page.
class _Requests implements RequestsReads {
  _Requests(this.count);
  final int count;

  @override
  Future<QueryPage> fetchBoard({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.open,
    String? postedAfter,
    List<String> trades = const <String>[],
  }) async =>
      QueryPage(<PageRow>[
        for (int i = 0; i < count; i++) PageRow(id: '${_request(i)['apiId']}', data: _request(i)),
      ], exhausted: true);

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;

  @override
  Future<bool> recordView(AskedService project) async => false;
}

/// «مشاريعي»: the reader's own [count] projects.
class _Mine extends UsersCubit {
  _Mine(this.count);
  final int count;

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    emit(MyAskedServices(
      <AskedService>[for (int i = 0; i < count; i++) AskedService.fromJson(_request(i, customer: '+966500000001'))],
      true,
      filter: filter ?? AskedServiceFilter.all,
    ));
  }
}

// ------------------------------------------------------------------------------------------------ the harness

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Widget _app(List<BlocProvider<dynamic>> providers, Widget body) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: providers,
        child: MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: body)),
        ),
      ),
    );

void _phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

/// One of the four boards, drawn over [listings] rows and [sponsored]: [title] names row i, so a row is found by its words.
class _Board {
  const _Board(this.name, this.pump, this.title);
  final String name;
  final Future<void> Function(WidgetTester tester, SponsoredCubit sponsored, int listings) pump;
  final String Function(int) title;
}

final List<_Board> _boards = <_Board>[
  _Board('«عقارات»', (WidgetTester tester, SponsoredCubit sponsored, int n) async {
    _phone(tester);
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: _Properties(n))..bind('');
    final UsersCubit users = UsersCubit();
    addTearDown(cubit.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: cubit),
      BlocProvider<SponsoredCubit>.value(value: sponsored),
      BlocProvider<UsersCubit>.value(value: users),
    ], const ui.PropertiesPage()));
    await _settle(tester);
  }, (int i) => 'عقار $i'),
  _Board('سوق المواد والمعدات', (WidgetTester tester, SponsoredCubit sponsored, int n) async {
    _phone(tester);
    final ListingsCubit cubit = ListingsCubit(listingsReads: _Market(n))..bind('');
    final UsersCubit users = UsersCubit();
    addTearDown(cubit.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
      BlocProvider<ListingsCubit>.value(value: cubit),
      BlocProvider<SponsoredCubit>.value(value: sponsored),
      BlocProvider<UsersCubit>.value(value: users),
    ], const MarketplacePage()));
    await _settle(tester);
  }, (int i) => 'سلعة $i'),
  // The two projects boards are drawn on the test's own screen, as boards_read_again_test.dart draws them: the test
  // font draws each letter a full square, and their chip rows overflow a phone's width in it (not on a phone).
  _Board('«المشاريع» (المقاول)', (WidgetTester tester, SponsoredCubit sponsored, int n) async {
    isGuestUser = true;
    final UsersCubit users = UsersCubit()..requestsReads = _Requests(n);
    addTearDown(users.close);
    await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>.value(value: users),
      BlocProvider<SponsoredCubit>.value(value: sponsored),
    ], const MyRequestsPage(onlyMine: false)));
    await _settle(tester);
  }, (int i) => 'مشروع $i'),
  _Board('المشاريع المعروضة', (WidgetTester tester, SponsoredCubit sponsored, int n) async {
    isGuestUser = true;
    final UsersCubit users = UsersCubit()..requestsReads = _Requests(n);
    addTearDown(users.close);
    await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>.value(value: users),
      BlocProvider<SponsoredCubit>.value(value: sponsored),
    ], const AskedServicesPage()));
    await _settle(tester);
  }, (int i) => 'مشروع $i'),
];

final Finder _list = find.byWidgetPredicate((Widget w) => w is Scrollable && w.axis == Axis.vertical).first;

/// The board scrolled from the top to its end, every row noted at its place: «L3» is the listing of index 3, «A0» the
/// advert of slot 0. The order the list draws them in, whatever was built when.
///
/// [ads], when given, takes the advert each slot drew: slot -> its advert's id.
Future<List<String>> _walk(WidgetTester tester, _Board board, int listings, {Map<int, String>? ads}) async {
  final Map<String, double> seen = <String, double>{};
  final ScrollableState scrollable = tester.state<ScrollableState>(_list);
  for (int step = 0; step < 80; step++) {
    final double offset = scrollable.position.pixels;
    for (int i = 0; i < listings; i++) {
      final Finder f = find.text(board.title(i));
      if (f.evaluate().isNotEmpty) seen['L$i'] = offset + tester.getTopLeft(f.first).dy;
    }
    for (int s = 0; s < 10; s++) {
      final Finder f = find.byKey(ValueKey<String>('board-ad-$s'));
      if (f.evaluate().isNotEmpty) {
        seen['A$s'] = offset + tester.getTopLeft(f.first).dy;
        if (ads != null) ads[s] = tester.widget<BoardAdTile>(f.first).ad.id;
      }
    }
    if (offset >= scrollable.position.maxScrollExtent) break;
    await tester.drag(_list, const Offset(0, -250));
    await tester.pump(const Duration(milliseconds: 100));
  }
  expect(scrollable.position.pixels, scrollable.position.maxScrollExtent, reason: 'the walk reached the end of the list');
  final List<String> order = seen.keys.toList()..sort((String a, String b) => seen[a]!.compareTo(seen[b]!));
  return order;
}

List<String> _listings(int from, int to) => <String>[for (int i = from; i < to; i++) 'L$i'];

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  for (final _Board board in _boards) {
    group(board.name, () {
      testWidgets('12 listings and 3 adverts: an advert after the 5th and after the 10th, and nowhere else; the adverts are the next two, one after another',
          (WidgetTester tester) async {
        final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
        final SponsoredCubit sponsored = _sponsored(tester, ads);
        await board.pump(tester, sponsored, 12);
        expect(ads.strips, 1, reason: 'the group of adverts is read once, when the board opens');
        expect(await _walk(tester, board, 12), <String>[..._listings(0, 5), 'A0', ..._listings(5, 10), 'A1', ..._listings(10, 12)]);
        expect(find.byKey(const ValueKey<String>('board-ad-2')), findsNothing, reason: 'no third advert: the 15th listing is not there');
        // The adverts of the two slots, in the turn the session began with.
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-1')), _list, const Offset(0, 250));
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-1'))).ad.id, 'a1');
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, 250));
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id, 'a0');
        expect(find.byType(SponsoredAdCard), findsWidgets, reason: 'the advert is the card the owner approved');
      });

      testWidgets('4 listings: no advert (it never stands alone); exactly 5: one, after the 5th; 6: still one', (WidgetTester tester) async {
        for (final (int n, List<String> expected) in <(int, List<String>)>[
          (4, _listings(0, 4)),
          (5, <String>[..._listings(0, 5), 'A0']),
          (6, <String>[..._listings(0, 5), 'A0', 'L5']),
        ]) {
          final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
          await board.pump(tester, _sponsored(tester, ads), n);
          expect(ads.strips, 1, reason: 'the group was read, so a missing advert is the board\'s own doing ($n listings)');
          expect(await _walk(tester, board, n), expected, reason: '$n listings');
          await tester.pumpWidget(const SizedBox());
        }
      });

      for (final (String name, _Ads ads) in <(String, _Ads)>[
        ('no live advert', _Ads(<String>[])),
        ('the read of the adverts failed', _Ads(<String>['a0', 'a1'])..down = true),
      ]) {
        testWidgets('$name: the board is the listings and nothing else, with no gap and no error', (WidgetTester tester) async {
          await board.pump(tester, _sponsored(tester, ads), 12);
          expect(ads.strips, 1);
          expect(await _walk(tester, board, 12), _listings(0, 12));
          expect(find.byType(BoardAdTile, skipOffstage: false), findsNothing);
          expect(find.textContaining('تعذر'), findsNothing, reason: 'an advert that cannot be read is no error on somebody else\'s board');
        });
      }

      testWidgets('a tap on an advert that is gone says so, and the slot takes the next advert at once; the group is smaller by it',
          (WidgetTester tester) async {
        final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
        final SponsoredCubit sponsored = _sponsored(tester, ads);
        await board.pump(tester, sponsored, 12);
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, -250));
        await tester.pump(const Duration(milliseconds: 500));
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id, 'a0');
        await tester.tap(find.byKey(const ValueKey<String>('board-ad-0')));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        expect(ads.asked, <String>['a0'], reason: 'the advert\'s page was asked for, once');
        expect(find.text(_gone), findsOneWidget);
        expect(sponsored.visibleStrip.map((SponsoredAd a) => a.id), <String>['a1', 'a2']);
        final String now = tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id;
        expect(<String>['a1', 'a2'], contains(now), reason: 'the slot draws another advert, not the gone one');
        // The toast\'s own four seconds run out before the test ends.
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('a tap whose read FAILS (no network, a timeout, a 5xx) says the same words and drops nothing: the group is as it was and the slot still draws its advert',
          (WidgetTester tester) async {
        final _Ads ads = _Ads(<String>['a0', 'a1', 'a2'])..openFails = true;
        final SponsoredCubit sponsored = _sponsored(tester, ads);
        await board.pump(tester, sponsored, 12);
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, -250));
        await tester.pump(const Duration(milliseconds: 500));
        await tester.tap(find.byKey(const ValueKey<String>('board-ad-0')));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        expect(ads.asked, <String>['a0'], reason: 'the advert\'s page was asked for, once');
        expect(find.text(_gone), findsOneWidget, reason: 'the reader is told to try again');
        expect(sponsored.visibleStrip.map((SponsoredAd a) => a.id), <String>['a0', 'a1', 'a2'], reason: 'a live advert does not leave the group because a read failed');
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id, 'a0',
            reason: 'an advert never changes under the reader\'s eyes');
        // The toast\'s own four seconds run out before the test ends.
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      });

      testWidgets('read again when it is shown again or a push is heard: the group of adverts is read again beside the rows, and a placed advert stays',
          (WidgetTester tester) async {
        final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
        final SponsoredCubit sponsored = _sponsored(tester, ads);
        await board.pump(tester, sponsored, 12);
        expect(ads.strips, 1);
        expect(await _walk(tester, board, 12), contains('A1'), reason: 'both slots were placed before the read again');
        ShownPageNudge.pushHeard();
        await _settle(tester);
        expect(ads.strips, 2, reason: 'a push heard while the board is shown reads the adverts again');
        // An advertiser\'s own advert approved meanwhile joins the group, and the placed ones stay where they were.
        ads.group = <SponsoredAd>[_ad('new'), ...ads.group];
        ShownPageNudge.pushHeard();
        await _settle(tester);
        expect(ads.strips, 3);
        expect(sponsored.visibleStrip.map((SponsoredAd a) => a.id), <String>['new', 'a0', 'a1', 'a2'], reason: 'the new advert joined the group');
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, 250));
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id, 'a0',
            reason: 'an advert never changes under the reader\'s eyes');
        await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-1')), _list, const Offset(0, -250));
        expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-1'))).ad.id, 'a1');
      });
    });
  }

  testWidgets('the next page of listings appended: the adverts already placed keep their adverts and their places, and the new slots take the next ones',
      (WidgetTester tester) async {
    final _Ads ads = _Ads(<String>['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
    final SponsoredCubit sponsored = _sponsored(tester, ads);
    _phone(tester);
    final _Properties server = _Properties(30, pageSize: 15)..holdMore = Completer<void>();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: server)..bind('');
    final UsersCubit users = UsersCubit();
    addTearDown(cubit.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
      BlocProvider<PropertiesCubit>.value(value: cubit),
      BlocProvider<SponsoredCubit>.value(value: sponsored),
      BlocProvider<UsersCubit>.value(value: users),
    ], const ui.PropertiesPage()));
    await _settle(tester);
    // Page one, walked to its end while the second page is asked for and held: three adverts, after the 5th, 10th and 15th.
    final Map<int, String> first = <int, String>{};
    expect(await _walk(tester, _boards.first, 15, ads: first), <String>[..._listings(0, 5), 'A0', ..._listings(5, 10), 'A1', ..._listings(10, 15), 'A2']);
    expect(first, <int, String>{0: 'a0', 1: 'a1', 2: 'a2'});
    expect(cubit.board, hasLength(15), reason: 'the second page has not landed, or this proves nothing');

    server.holdMore!.complete();
    await _settle(tester);
    expect(cubit.board, hasLength(30), reason: 'page two appended');
    tester.state<ScrollableState>(_list).position.jumpTo(0);
    await tester.pump();
    final Map<int, String> both = <int, String>{};
    expect(await _walk(tester, _boards.first, 30, ads: both), <String>[
      ..._listings(0, 5), 'A0', ..._listings(5, 10), 'A1', ..._listings(10, 15), 'A2',
      ..._listings(15, 20), 'A3', ..._listings(20, 25), 'A4', ..._listings(25, 30), 'A5',
    ]);
    expect(both, <int, String>{0: 'a0', 1: 'a1', 2: 'a2', 3: 'a3', 4: 'a4', 5: 'a5'},
        reason: 'the three placed adverts did not move or change when the page loaded; the new slots took the next three');
  });

  group('the turn carries on from one board to the next', () {
    testWidgets('the properties board takes a0 and a1, then the market takes a2 and a3: no repeat', (WidgetTester tester) async {
      final _Ads ads = _Ads(<String>['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
      final SponsoredCubit sponsored = _sponsored(tester, ads);
      Future<List<String>> idsOn(_Board board) async {
        await board.pump(tester, sponsored, 12);
        await _walk(tester, board, 12);
        final List<String> got = <String>[];
        for (final String key in <String>['board-ad-0', 'board-ad-1']) {
          await tester.dragUntilVisible(find.byKey(ValueKey<String>(key)), _list, Offset(0, key.endsWith('0') ? 250 : -250));
          got.add(tester.widget<BoardAdTile>(find.byKey(ValueKey<String>(key))).ad.id);
        }
        return got;
      }

      expect(await idsOn(_boards[0]), <String>['a0', 'a1']);
      await tester.pumpWidget(const SizedBox());
      expect(await idsOn(_boards[1]), <String>['a2', 'a3'], reason: 'one turn for the whole session');
    });
  });

  group('no adverts where the owner did not name', () {
    // Two arms, one for each of the page's two guards: the cubit is the app's, so a board visited before this page may have
    // left the group in it (the list must still draw none), and when it has not, the page must not read it for nobody.
    for (final bool held in <bool>[true, false]) {
      testWidgets('«مشاريعي» (the reader\'s own projects): no advert, ${held ? 'though the app-wide cubit already holds live ones' : 'and the page reads none'}',
          (WidgetTester tester) async {
        tester.view.devicePixelRatio = 3;
        tester.view.physicalSize = const Size(400 * 3, 2600 * 3);
        addTearDown(tester.view.reset);
        final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
        final SponsoredCubit sponsored = _sponsored(tester, ads);
        if (held) {
          await sponsored.loadStrip();
          expect(sponsored.visibleStrip, hasLength(3), reason: 'the adverts are live and held, or this proves nothing');
        }
        expect(ads.strips, held ? 1 : 0);
        final _Mine users = _Mine(12);
        addTearDown(users.close);
        await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<SponsoredCubit>.value(value: sponsored),
        ], const MyRequestsPage(onlyMine: true)));
        await _settle(tester);
        expect(find.text('مشروع 0'), findsOneWidget, reason: 'the reader\'s own projects are drawn, or this proves nothing');
        // Built but not on screen (the lazy list keeps a screen either side): `skipOffstage: false` finds it, and the tile too.
        expect(find.text('مشروع 6', skipOffstage: false), findsOneWidget,
            reason: 'built past where the 5th project\'s advert would stand, so the absence below is not the lazy list\'s');
        expect(find.byType(BoardAdTile, skipOffstage: false), findsNothing);
        ShownPageNudge.pushHeard();
        await _settle(tester);
        expect(ads.strips, held ? 1 : 0, reason: 'this page reads no adverts, at the opening or on a return');
      });
    }

    testWidgets('the home feed: no advert card at the top or anywhere, and no read of the adverts at launch, on a pull or on the poll',
        (WidgetTester tester) async {
      isGuestUser = true;
      tester.view.physicalSize = const Size(411 * 2.625, 6000 * 2.625);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final _Ads ads = _Ads(<String>['a0', 'a1', 'a2']);
      final SponsoredCubit sponsored = _sponsored(tester, ads);
      final UsersCubit users = UsersCubit();
      final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Properties(0))..bind('');
      final ListingsCubit listings = ListingsCubit(listingsReads: _Market(0))..bind('');
      for (final dynamic c in <dynamic>[users, properties, listings]) {
        addTearDown(() => c.close());
      }
      await tester.pumpWidget(_app(<BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<SponsoredCubit>.value(value: sponsored),
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<ListingsCubit>.value(value: listings),
      ], HomeFeedView(
        onOpenProfile: () {},
        onRequestService: () {},
        onBrowseServices: () {},
        onBrowseRequests: () {},
        pollEvery: const Duration(seconds: 1),
      )));
      await _settle(tester);
      expect(find.text('المشاريع المعروضة'), findsOneWidget, reason: 'the feed is drawn, or this proves nothing');
      expect(find.byType(SponsoredAdCard), findsNothing);
      // A pull to refresh, and the poll's own ticks.
      await tester.drag(find.byType(ListView).first, const Offset(0, 400));
      await tester.pump(const Duration(seconds: 3));
      await _settle(tester);
      expect(ads.strips, 0, reason: 'the home feed reads no adverts: not at launch, not on a pull, not on the poll');
      expect(find.byType(SponsoredAdCard), findsNothing);
    });
  });

  testWidgets('a screen reader says «إعلان ممول» and the advert\'s title, and the card carries «مُموّل»', (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    final _Ads ads = _Ads(<String>['a0', 'a1']);
    await _boards.first.pump(tester, _sponsored(tester, ads), 6);
    await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, -250));
    expect(find.bySemanticsLabel(RegExp('إعلان ممول: إعلان a0')), findsOneWidget);
    expect(find.text('مُموّل'), findsWidgets);
    semantics.dispose();
  });

  testWidgets('a pull to refresh places the adverts again over the new list and reads the group again; the turn goes on',
      (WidgetTester tester) async {
    final _Ads ads = _Ads(<String>['a0', 'a1', 'a2', 'a3']);
    final SponsoredCubit sponsored = _sponsored(tester, ads);
    await _boards.first.pump(tester, sponsored, 12);
    await _walk(tester, _boards.first, 12);
    await tester.fling(_list, const Offset(0, 5000), 4000);
    await _settle(tester);
    expect(tester.state<ScrollableState>(_list).position.pixels, 0, reason: 'back at the top');
    await tester.fling(_list, const Offset(0, 600), 1000);
    await _settle(tester);
    expect(ads.strips, 2, reason: 'the pull read the group again');
    await tester.dragUntilVisible(find.byKey(const ValueKey<String>('board-ad-0')), _list, const Offset(0, -250));
    expect(tester.widget<BoardAdTile>(find.byKey(const ValueKey<String>('board-ad-0'))).ad.id, 'a2',
        reason: 'the slots were forgotten: the first took a0, the second a1, so the next advert is a2');
  });
}
