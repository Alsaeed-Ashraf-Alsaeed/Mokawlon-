// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE TWO BOARDS READ AGAIN AS FAR AS THEY WERE WALKED (the owner, 12 Nov 2026, first-hand: «update any page you navigate
// to it», «every push FCM notification should refresh its relevant page»). The «عقارات» tab read its board once and served
// it from memory after; the projects board read its first page only, so a contractor three pages down fell back to the
// first rows on every walk back from a project. Now each reads the rows it shows again, from the top, as many as it holds,
// and swaps them in when they land: the list stays drawn meanwhile, the place keeps its rows under it, and the next page
// goes on from the new last row. A failure keeps what was shown; a walk past the cap is left for pull to refresh.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/properties_page.dart' as ui;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'no_adverts.dart';

Property _property(String id, String title) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': title, 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>[],
      // A licence in force: a row whose licence lapsed is not drawn (Property.isLive), and a test below counts drawn rows.
      'adLicenseExpiry': '2099-12-31',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// The server's property board as it stands: [rows] newest first, a page from a keyset cursor (the id of the last row
/// served, as the API's is) and a limit; each request recorded as `from=<top|index> limit=<n>`. The rent board serves the
/// same rows titled «للإيجار».
class _Properties implements PropertiesReads {
  List<Property> rows = <Property>[];
  final List<String> asked = <String>[];
  Completer<void>? hold;
  bool fail = false;

  void serve(int count, String title, {List<Property> top = const <Property>[]}) =>
      rows = <Property>[...top, for (int i = 0; i < count; i++) _property('p$i', title)];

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
    final int from = startAfter == null ? 0 : rows.indexWhere((Property p) => p.id == startAfter.token) + 1;
    final int size = limit ?? PropertiesReads.pageSize;
    asked.add('${offerGroup.name} from=${startAfter == null ? 'top' : from} limit=$size');
    if (hold != null) await hold!.future;
    if (fail) throw StateError('the network went away');
    final int end = from + size < rows.length ? from + size : rows.length;
    final List<Property> page = <Property>[
      for (final Property p in rows.sublist(from, end))
        offerGroup == PropertyOfferGroup.rent ? _property(p.id, 'للإيجار') : p,
    ];
    return PropertiesPage(
      properties: page,
      cursor: end < rows.length ? PageCursor(rows[end - 1].id) : null,
      exhausted: end >= rows.length,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The owner's own writes, as the store answers them: an edit that changed something goes back to review.
class _Writes implements PropertiesWrites {
  @override
  Future<PropertyStatus> updateContent(Property property) async => PropertyStatus.pending;

  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<PropertiesCubit> _walked(_Properties server, int pages) async {
  final PropertiesCubit cubit = PropertiesCubit(propertiesReads: server)..bind('');
  await cubit.loadBoard();
  for (int i = 1; i < pages; i++) {
    await cubit.loadBoard(more: true);
  }
  return cubit;
}

Map<String, dynamic> _request(String id, String details) => <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': details,
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': const <String>['سباكة'], 'photoCount': 0,
    };

String _rid(int i) => '01a0c1d2-0000-7000-8000-${(0xd000 + i).toRadixString(16).padLeft(12, '0')}';

/// The projects board as RequestsApi serves it: fifteen a page, the cursor kept by the reader (reset starts at the top).
class _Requests implements RequestsReads {
  List<Map<String, dynamic>> rows = <Map<String, dynamic>>[];
  final List<String> asked = <String>[];
  int _at = 0;

  void serve(int count, String details) => rows = <Map<String, dynamic>>[for (int i = 0; i < count; i++) _request(_rid(i), details)];

  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter, List<String> trades = const <String>[]}) async {
    if (reset) _at = 0;
    asked.add(reset ? 'top' : 'from=$_at');
    final int end = _at + 15 < rows.length ? _at + 15 : rows.length;
    final List<PageRow> page = <PageRow>[for (final Map<String, dynamic> r in rows.sublist(_at, end)) PageRow(id: '${r['apiId']}', data: r)];
    _at = end;
    return QueryPage(page, exhausted: end >= rows.length);
  }

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;

  @override
  Future<bool> recordView(AskedService project) async => false;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('the property board', () {
    test('walked two pages, it is read again as far, in one request, and the rows the server holds now are swapped in', () async {
      final _Properties server = _Properties()..serve(60, 'قبل');
      final PropertiesCubit cubit = await _walked(server, 2);
      expect(cubit.board, hasLength(30), reason: 'two pages walked, or this proves nothing');

      server.serve(60, 'بعد', top: <Property>[_property('new', 'فيلا جديدة')]);
      server.asked.clear();
      await cubit.readBoardAgain();
      expect(server.asked, <String>['sale from=top limit=30']);
      expect(cubit.board, hasLength(30), reason: 'the place a person scrolled to keeps its rows under it');
      expect(cubit.board.first.title, 'فيلا جديدة');
      expect(cubit.board[1].title, 'بعد');

      server.asked.clear();
      await cubit.loadBoard(more: true);
      expect(server.asked, <String>['sale from=30 limit=15'], reason: 'the next page goes on from the new last row');
      expect(cubit.board.map((Property p) => p.id), <String>['new', for (int i = 0; i < 44; i++) 'p$i'],
          reason: 'no row twice and none skipped: the old cursor (p29) would skip p29');
    });

    test('seventy-five rows walked are read in two requests, fifty and twenty-five', () async {
      final _Properties server = _Properties()..serve(100, 'قبل');
      final PropertiesCubit cubit = await _walked(server, 5);
      server.asked.clear();
      await cubit.readBoardAgain();
      expect(server.asked, <String>['sale from=top limit=50', 'sale from=50 limit=25']);
      expect(cubit.board, hasLength(75));
    });

    test('while the read is out the rows stay drawn: no state empties the list or shows it loading', () async {
      final _Properties server = _Properties()..serve(40, 'قبل');
      final PropertiesCubit cubit = await _walked(server, 1);
      final List<PropertiesStates> seen = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(seen.add);
      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>();
      final Future<void> read = cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.asked.last, 'sale from=top limit=15', reason: 'the read is out, or this proves nothing');
      expect(cubit.board.first.title, 'قبل');
      server.hold!.complete();
      await read;
      await Future<void>.delayed(Duration.zero);
      await sub.cancel();
      expect(seen.whereType<PropertiesBoardState>().map((PropertiesBoardState s) => 'loading=${s.loading} more=${s.loadingMore} rows=${s.properties.length}'),
          <String>['loading=false more=false rows=15'], reason: 'one state, when the rows land: none empties the list or shows it loading');
      expect(cubit.board.first.title, 'بعد');
    });

    test('a failed read keeps the rows and says nothing', () async {
      final _Properties server = _Properties()..serve(40, 'قبل');
      final PropertiesCubit cubit = await _walked(server, 2);
      final List<PropertiesStates> seen = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(seen.add);
      server.fail = true;
      await cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      await sub.cancel();
      expect(cubit.board, hasLength(30));
      expect(seen.whereType<PropertiesBoardState>().where((PropertiesBoardState s) => s.error != null), isEmpty);
    });

    test('a filter chosen while the read is out: the old filter\'s rows are not swapped in, the new filter is read', () async {
      final _Properties server = _Properties()..serve(40, 'قبل');
      final PropertiesCubit cubit = await _walked(server, 1);
      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>();
      final List<PropertiesStates> seen = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(seen.add);
      final Future<void> read = cubit.readBoardAgain();
      await Future<void>.delayed(Duration.zero);
      await cubit.loadBoard(offerGroup: PropertyOfferGroup.rent);
      server
        ..hold!.complete()
        ..hold = null;
      await read;
      for (int i = 0; i < 5; i++) {
        await Future<void>.delayed(Duration.zero);
      }
      await sub.cancel();
      expect(server.asked.last, 'rent from=top limit=15');
      expect(cubit.board.map((Property p) => p.title).toSet(), <String>{'للإيجار'});
      expect(
          seen.whereType<PropertiesBoardState>().where((PropertiesBoardState st) => st.properties.any((Property p) => p.title == 'بعد')),
          isEmpty,
          reason: 'the sale rows the held read brought back never reach the screen under «للإيجار»');
    });

    test('nothing is read before the board\'s first read, nor for a walk past 150 rows', () async {
      final _Properties server = _Properties()..serve(200, 'قبل');
      final PropertiesCubit fresh = PropertiesCubit(propertiesReads: server)..bind('');
      await fresh.readBoardAgain();
      expect(server.asked, isEmpty);

      final PropertiesCubit deep = await _walked(server, 11);
      expect(deep.board, hasLength(165), reason: 'past the cap, or this proves nothing');
      server.asked.clear();
      await deep.readBoardAgain();
      expect(server.asked, isEmpty);
    });

    // A write of the viewer's own clears the board's read mark to say «read me again», and the read again took a
    // cleared mark for «never read»: the one return that most needs the read read nothing, and the advert just
    // reserved, or just sent back to review, stayed on the board as it was until the five minutes ran out.
    for (final (String name, Future<bool> Function(PropertiesCubit, Property) write) in <(String, Future<bool> Function(PropertiesCubit, Property))>[
      ('marked reserved', (PropertiesCubit c, Property p) => c.setOwnerFlags(property: p, dealStatus: PropertyDealStatus.reserved)),
      ('edited, and so back in review', (PropertiesCubit c, Property p) => c.resubmit(p)),
    ]) {
      test('the viewer\'s own advert $name: the return reads the board again', () async {
        final _Properties server = _Properties()..serve(40, 'قبل');
        final PropertiesCubit cubit = PropertiesCubit(propertiesReads: server, propertiesWrites: _Writes())..bind('');
        addTearDown(cubit.close);
        await cubit.loadBoard();
        expect(await write(cubit, cubit.board.first), isTrue, reason: 'the write went through, or this proves nothing');
        server
          ..serve(40, 'بعد')
          ..asked.clear();
        await cubit.readBoardAgain();
        expect(server.asked, <String>['sale from=top limit=15']);
        expect(cubit.board.first.title, 'بعد');
      });
    }

    testWidgets('the «عقارات» tab chosen again reads its board again, and a push heard while it is shown does too',
        (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final _Properties server = _Properties()..serve(40, 'قبل');
      final PropertiesCubit cubit = PropertiesCubit(propertiesReads: server)..bind('');
      addTearDown(cubit.close);
      final ValueNotifier<int> current = ValueNotifier<int>(0);
      addTearDown(current.dispose);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[BlocProvider<PropertiesCubit>.value(value: cubit), noAdvertsProvider()],
          child: MaterialApp(
            home: Scaffold(
              body: ValueListenableBuilder<int>(
                valueListenable: current,
                builder: (BuildContext context, int index, Widget? _) => IndexedStack(
                  index: index,
                  children: <Widget>[
                    TickerMode(enabled: index == 0, child: const ui.PropertiesPage()),
                    TickerMode(enabled: index == 1, child: const Center(child: Text('تبويب آخر'))),
                  ],
                ),
              ),
            ),
          ),
        ),
      ));
      for (int i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(server.asked, <String>['sale from=top limit=15'], reason: 'the opening read');

      current.value = 1;
      await tester.pump();
      await tester.pump();
      current.value = 0;
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(server.asked, hasLength(2));
      expect(server.asked.last, 'sale from=top limit=15');

      ShownPageNudge.pushHeard();
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(server.asked, hasLength(3), reason: 'a push heard while the board is shown reads it again');

      current.value = 1;
      await tester.pump();
      ShownPageNudge.pushHeard();
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(server.asked, hasLength(3), reason: 'a hidden tab reads when it is chosen again, not on a push');
    });
  });

  group('the projects board', () {
    test('walked three pages, it is read again as far, and the next page goes on after it', () async {
      final _Requests server = _Requests()..serve(80, 'قبل');
      final UsersCubit cubit = UsersCubit()..requestsReads = server;
      await cubit.paginateAllAskedServices(reset: true);
      await cubit.paginateAllAskedServices();
      await cubit.paginateAllAskedServices();
      expect(cubit.askedServices, hasLength(45), reason: 'three pages walked, or this proves nothing');

      server
        ..serve(80, 'بعد')
        ..asked.clear();
      await cubit.readAskedServicesAgain();
      expect(server.asked, <String>['top', 'from=15', 'from=30']);
      expect(cubit.askedServices, hasLength(45), reason: 'the place a contractor scrolled to keeps its rows under it');
      expect(cubit.askedServices.map((AskedService r) => r.serviceDetails).toSet(), <String>{'بعد'});

      server.asked.clear();
      await cubit.paginateAllAskedServices();
      expect(server.asked, <String>['from=45']);
      expect(cubit.askedServices.map((AskedService r) => r.apiId).toSet(), hasLength(60), reason: 'no row twice');
    });

    for (final (String name, Widget page) in <(String, Widget)>[
      ('the contractor\'s «المشاريع» tab', const MyRequestsPage(onlyMine: false)),
      ('the home feed\'s «see more» board', const AskedServicesPage()),
    ]) {
      testWidgets('$name: a project above it closing, or a push heard, reads the board again as far as it was walked',
          (WidgetTester tester) async {
        final bool wasGuest = isGuestUser;
        isGuestUser = true;
        addTearDown(() => isGuestUser = wasGuest);
        // The test's default screen and the app's direction, as board_chips_test.dart draws these two pages: the test
        // font draws each letter a full square, and the chip row overflows a phone's width in it (not on a phone).
        final _Requests server = _Requests()..serve(80, 'قبل');
        final UsersCubit cubit = UsersCubit()..requestsReads = server;
        addTearDown(cubit.close);
        final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: cubit), noAdvertsProvider()],
            child: MaterialApp(
              navigatorKey: nav,
              home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: page)),
            ),
          ),
        ));
        for (int i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 50));
        }
        // Walked three pages down, as a contractor scrolling would.
        if (cubit.askedServices.isEmpty) await cubit.paginateAllAskedServices(reset: true);
        await cubit.paginateAllAskedServices();
        await cubit.paginateAllAskedServices();
        await tester.pump();
        expect(cubit.askedServices, hasLength(45), reason: 'three pages walked, or this proves nothing');

        server.asked.clear();
        unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('مشروع')))));
        for (int i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(server.asked, isEmpty, reason: 'a covered board reads nothing');
        nav.currentState!.pop();
        for (int i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(server.asked, <String>['top', 'from=15', 'from=30']);
        expect(cubit.askedServices, hasLength(45), reason: 'the place keeps its rows under it');

        server.asked.clear();
        ShownPageNudge.pushHeard();
        for (int i = 0; i < 10; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(server.asked, <String>['top', 'from=15', 'from=30'], reason: 'a push heard while the board is shown');
      });
    }

    test('walked five pages, it reads five again: more rounds than a first read takes', () async {
      final _Requests server = _Requests()..serve(100, 'قبل');
      final UsersCubit cubit = UsersCubit()..requestsReads = server;
      await cubit.paginateAllAskedServices(reset: true);
      for (int i = 0; i < 4; i++) {
        await cubit.paginateAllAskedServices();
      }
      expect(cubit.askedServices, hasLength(75), reason: 'five pages walked, or this proves nothing');
      server.asked.clear();
      await cubit.readAskedServicesAgain();
      expect(server.asked, <String>['top', 'from=15', 'from=30', 'from=45', 'from=60']);
      expect(cubit.askedServices, hasLength(75));
    });

    test('a walk past ninety rows is left as it is', () async {
      final _Requests server = _Requests()..serve(120, 'قبل');
      final UsersCubit cubit = UsersCubit()..requestsReads = server;
      await cubit.paginateAllAskedServices(reset: true);
      for (int i = 0; i < 6; i++) {
        await cubit.paginateAllAskedServices();
      }
      expect(cubit.askedServices, hasLength(105), reason: 'past the cap, or this proves nothing');
      server.asked.clear();
      await cubit.readAskedServicesAgain();
      expect(server.asked, isEmpty);
    });
  });
}
