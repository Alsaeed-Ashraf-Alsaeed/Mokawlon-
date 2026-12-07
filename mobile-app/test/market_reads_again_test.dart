// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MARKET BOARD READS AGAIN (the owner, 12 Nov 2026, first-hand: «update any page you navigate to it», «every push
// FCM notification should refresh its relevant page»; AGENTS.md: «A new page that shows data uses it»). «سوق المواد
// والمعدات» read its board when it was opened and served it from memory for five minutes after, so a listing reserved,
// sold or taken down while a page above the board was open stayed on it as it was. Now a page above it closing, a push
// heard while it is shown, and an opening over a board the cubit still holds read the rows walked so far again, from
// the top, and swap them in when they land, as the property board does (boards_read_again_test.dart). And a write of
// the seller's own (a listing marked sold, an edit sent back to review) is no longer taken for «never read»: the return
// after it reads the board again. Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';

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
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'no_adverts.dart';

Listing _listing(String id, String title) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': title, 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 1200, 'quantity': 5,
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// The server's market board as it stands: [rows] newest first, a page from a keyset cursor (the id of the last row
/// served, as the API's is) and a limit; each request recorded as `<group> from=<top|index> limit=<n>`. The rent board
/// serves the same rows titled «للإيجار». The seller's own writes answer as the store does: an edit goes back to review.
class _Market implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  List<Listing> rows = <Listing>[];
  final List<String> asked = <String>[];

  /// Every filter each request carried, as `group|city|district|categories|since|sort|condition|ranges`.
  final List<String> filters = <String>[];
  Completer<void>? hold;
  bool fail = false;

  void serve(int count, String title, {List<Listing> top = const <Listing>[]}) =>
      rows = <Listing>[...top, for (int i = 0; i < count; i++) _listing('l$i', title)];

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
    final int from = startAfter == null ? 0 : rows.indexWhere((Listing l) => l.id == startAfter.token) + 1;
    final int size = limit ?? 15;
    asked.add('${offerGroup.name} from=${startAfter == null ? 'top' : from} limit=$size');
    filters.add('${offerGroup.name}|$place|$district|${categories.join(',')}|$postedAfter|${sort.name}|${condition?.name}|${ranges.query}');
    if (hold != null) await hold!.future;
    if (fail) throw StateError('the network went away');
    final int end = from + size < rows.length ? from + size : rows.length;
    return ListingsPage(
      listings: <Listing>[
        for (final Listing l in rows.sublist(from, end))
          offerGroup == ListingOfferGroup.rent ? _listing(l.id, 'للإيجار') : l,
      ],
      cursor: end < rows.length ? PageCursor(rows[end - 1].id) : null,
      exhausted: end >= rows.length,
    );
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async => ListingStatus.pending;

  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ListingsCubit _cubit(_Market server) =>
    ListingsCubit(listingsReads: server, listingsWrites: server, listingsOwner: server)..bind('');

Future<ListingsCubit> _walked(_Market server, int pages) async {
  final ListingsCubit cubit = _cubit(server);
  await cubit.loadBoard();
  for (int i = 1; i < pages; i++) {
    await cubit.loadBoard(more: true);
  }
  return cubit;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('the market board, read again', () {
    test('walked two pages, it is read again as far, in one request, and the rows the server holds now are swapped in', () async {
      final _Market server = _Market()..serve(60, 'قبل');
      final ListingsCubit cubit = await _walked(server, 2);
      addTearDown(cubit.close);
      expect(cubit.board, hasLength(30), reason: 'two pages walked, or this proves nothing');

      server
        ..serve(60, 'بعد', top: <Listing>[_listing('new', 'خلاطة جديدة')])
        ..asked.clear();
      await cubit.readBoardAgain();
      expect(server.asked, <String>['sale from=top limit=30']);
      expect(cubit.board, hasLength(30), reason: 'the place a person scrolled to keeps its rows under it');
      expect(cubit.board.first.title, 'خلاطة جديدة');
      expect(cubit.board[1].title, 'بعد');

      server.asked.clear();
      await cubit.loadBoard(more: true);
      expect(server.asked, <String>['sale from=30 limit=15'], reason: 'the next page goes on from the new last row');
      expect(cubit.board.map((Listing l) => l.id), <String>['new', for (int i = 0; i < 44; i++) 'l$i'],
          reason: 'no row twice and none skipped: the old cursor (l29) would skip l29');
    });

    test('seventy-five rows walked are read in two requests, fifty and twenty-five', () async {
      final _Market server = _Market()..serve(100, 'قبل');
      final ListingsCubit cubit = await _walked(server, 5);
      addTearDown(cubit.close);
      server.asked.clear();
      await cubit.readBoardAgain();
      expect(server.asked, <String>['sale from=top limit=50', 'sale from=50 limit=25']);
      expect(cubit.board, hasLength(75));
    });

    test('while the read is out the rows stay drawn, a second return asks nothing, and one state comes when the rows land',
        () async {
      final _Market server = _Market()..serve(40, 'قبل');
      final ListingsCubit cubit = await _walked(server, 1);
      addTearDown(cubit.close);
      final List<ListingsStates> seen = <ListingsStates>[];
      final StreamSubscription<ListingsStates> sub = cubit.stream.listen(seen.add);
      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>()
        ..asked.clear();
      final Future<void> read = cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.asked, <String>['sale from=top limit=15'], reason: 'the read is out, or this proves nothing');
      await cubit.readBoardAgain();
      expect(server.asked, hasLength(1), reason: 'never two reads at once');
      expect(cubit.board.first.title, 'قبل');
      server.hold!.complete();
      await read;
      await Future<void>.delayed(Duration.zero);
      await sub.cancel();
      expect(
          seen.whereType<ListingsBoardState>().map((ListingsBoardState s) =>
              'loading=${s.loading} more=${s.loadingMore} rows=${s.listings.length}'),
          <String>['loading=false more=false rows=15'],
          reason: 'one state, when the rows land: none empties the list or shows it loading');
      expect(cubit.board.first.title, 'بعد');
    });

    test('a failed read keeps the rows and says nothing', () async {
      final _Market server = _Market()..serve(40, 'قبل');
      final ListingsCubit cubit = await _walked(server, 2);
      addTearDown(cubit.close);
      final List<ListingsStates> seen = <ListingsStates>[];
      final StreamSubscription<ListingsStates> sub = cubit.stream.listen(seen.add);
      server.fail = true;
      await cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      await sub.cancel();
      expect(server.asked, hasLength(3), reason: 'the read went out, or this proves nothing');
      expect(cubit.board, hasLength(30));
      expect(seen.whereType<ListingsBoardState>().where((ListingsBoardState s) => s.error != null), isEmpty);
    });

    test('a group chosen while the read is out: the old group\'s rows are not swapped in, the new group is read', () async {
      final _Market server = _Market()..serve(40, 'قبل');
      final ListingsCubit cubit = await _walked(server, 1);
      addTearDown(cubit.close);
      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>();
      final List<ListingsStates> seen = <ListingsStates>[];
      final StreamSubscription<ListingsStates> sub = cubit.stream.listen(seen.add);
      final Future<void> read = cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      await cubit.loadBoard(offerGroup: ListingOfferGroup.rent);
      server
        ..hold!.complete()
        ..hold = null;
      await read;
      for (int i = 0; i < 5; i++) {
        await Future<void>.delayed(Duration.zero);
      }
      await sub.cancel();
      expect(server.asked.last, 'rent from=top limit=15');
      expect(cubit.board.map((Listing l) => l.title).toSet(), <String>{'للإيجار'});
      expect(
          seen.whereType<ListingsBoardState>().where((ListingsBoardState st) => st.listings.any((Listing l) => l.title == 'بعد')),
          isEmpty,
          reason: 'the sale rows the held read brought back never reach the screen under «للإيجار»');
    });

    test('the read again asks with every filter the board stands on', () async {
      final _Market server = _Market()..serve(40, 'قبل');
      final ListingsCubit cubit = _cubit(server);
      addTearDown(cubit.close);
      // The wanted tab's own (goods B9): a quantity floor, not delivery, which a wish has none of and the tab drops.
      const MarketRanges ranges = MarketRanges(priceMax: 5000, qtyMin: 3);
      await cubit.loadBoard(
        offerGroup: ListingOfferGroup.wanted,
        city: 'الرياض',
        district: 'النرجس',
        category: kListingTypes.keys.first,
        condition: ListingCondition.used,
        since: kPostedSinceOptions[2],
        sort: ListingSort.cheapest,
        ranges: ranges,
      );
      expect(server.filters, <String>[
        'wanted|الرياض|النرجس|${kListingTypes.keys.first}|${kPostedSinceOptions[2].cutoff}|cheapest|used|${ranges.query}',
      ], reason: 'no filter left at its default, or a dropped one would not show');
      await cubit.readBoardAgain();
      expect(server.filters, hasLength(2));
      expect(server.filters.last, server.filters.first, reason: 'the same board, read again');
    });

    test('nothing is read before the board was first asked for, nor for a walk past 150 rows', () async {
      final _Market server = _Market()..serve(200, 'قبل');
      final ListingsCubit fresh = _cubit(server);
      addTearDown(fresh.close);
      await fresh.readBoardAgain();
      expect(server.asked, isEmpty);

      final ListingsCubit deep = await _walked(server, 11);
      addTearDown(deep.close);
      expect(deep.board, hasLength(165), reason: 'past the cap, or this proves nothing');
      server.asked.clear();
      await deep.readBoardAgain();
      expect(server.asked, isEmpty);
    });

    // A write of the seller's own clears the board's read mark to say «read me again»; taken for «never read», it made
    // the one return that most needs the read read nothing.
    for (final (String name, Future<bool> Function(ListingsCubit, Listing) write) in <(String, Future<bool> Function(ListingsCubit, Listing))>[
      ('marked sold', (ListingsCubit c, Listing l) => c.setAvailability(l, dealStatus: ListingDealStatus.sold)),
      ('edited, and so back in review', (ListingsCubit c, Listing l) => c.resubmit(l)),
    ]) {
      test('the seller\'s own listing $name: the return reads the board again', () async {
        final _Market server = _Market()..serve(40, 'قبل');
        final ListingsCubit cubit = await _walked(server, 1);
        addTearDown(cubit.close);
        expect(await write(cubit, cubit.board.first), isTrue, reason: 'the write went through, or this proves nothing');
        server
          ..serve(40, 'بعد')
          ..asked.clear();
        await cubit.readBoardAgain();
        expect(server.asked, <String>['sale from=top limit=15']);
        expect(cubit.board.first.title, 'بعد');
      });
    }
  });

  group('the market page', () {
    Future<(_Market, GlobalKey<NavigatorState>)> pumpHome(WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final _Market server = _Market()..serve(40, 'قبل');
      final ListingsCubit listings = _cubit(server);
      final UsersCubit users = UsersCubit();
      addTearDown(listings.close);
      addTearDown(users.close);
      final GlobalKey<NavigatorState> navigator = GlobalKey<NavigatorState>();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: users),
            noAdvertsProvider(),
          ],
          child: MaterialApp(
            navigatorKey: navigator,
            builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
            home: const Scaffold(body: Center(child: Text('الرئيسية'))),
          ),
        ),
      ));
      return (server, navigator);
    }

    void open(GlobalKey<NavigatorState> navigator, Widget page) =>
        unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => page)));

    testWidgets('a page above it closing reads the rows again and draws them; a push heard reads only while it is shown',
        (WidgetTester tester) async {
      final (_Market server, GlobalKey<NavigatorState> navigator) = await pumpHome(tester);
      open(navigator, const MarketplacePage());
      await _settle(tester);
      expect(server.asked, <String>['sale from=top limit=15'], reason: 'the opening read');
      expect(find.text('قبل'), findsWidgets);

      open(navigator, const Scaffold(body: Center(child: Text('صفحة العرض'))));
      await _settle(tester);
      server.serve(40, 'بعد');
      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(1), reason: 'covered: a push heard waits for the page to be shown again');

      navigator.currentState!.pop();
      await _settle(tester);
      expect(server.asked, <String>['sale from=top limit=15', 'sale from=top limit=15']);
      expect(find.text('بعد'), findsWidgets, reason: 'the rows read again are drawn');
      expect(find.text('قبل'), findsNothing);

      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(3), reason: 'a push heard while the board is shown reads it again');
    });

    testWidgets('opened again while its rows are held: they are drawn at once, read again behind them, and swapped',
        (WidgetTester tester) async {
      final (_Market server, GlobalKey<NavigatorState> navigator) = await pumpHome(tester);
      open(navigator, const MarketplacePage());
      await _settle(tester);
      navigator.currentState!.pop();
      await _settle(tester);
      expect(server.asked, <String>['sale from=top limit=15'], reason: 'one read so far, or this proves nothing');

      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>();
      open(navigator, const MarketplacePage());
      await _settle(tester);
      expect(server.asked, <String>['sale from=top limit=15', 'sale from=top limit=15'],
          reason: 'the held board, five minutes not out, is read again behind what it draws');
      expect(find.text('قبل'), findsWidgets, reason: 'the rows held are drawn while the read is out: no skeleton');

      server.hold!.complete();
      await _settle(tester);
      expect(find.text('بعد'), findsWidgets);
      expect(find.text('قبل'), findsNothing);
    });
  });
}
