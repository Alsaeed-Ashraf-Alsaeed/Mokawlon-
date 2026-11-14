// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The two contractor lists read again when they are shown again (the owner, 12 Nov 2026, first-hand: «update any
// page you navigate to it», «every push FCM notification should refresh its relevant page»): the directory
// (WorkersPage) and «الأفضل تقييماً» (WorkersByRatingPage), each as far as it was walked, quietly.
//
// `_Directory` walks the way the API does: one place per list, moved only once a request is answered
// (`ContractorsApi`, pinned in contractors_api_test.dart). The cubit's read again leans on that: what landed is what
// the place follows.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/workers_by_rating_page.dart';
import 'package:real_state/ui/pages/workers_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// C1 as the API walks it: [rows] contractors named «[name] i» in either order; each request recorded as
/// 'sort service city from=… limit=…'; a request can be held open ([hold]) or fail (its number, from 1, in [failing]).
class _Directory implements ContractorsReads {
  final List<String> asked = <String>[];
  final Map<String, int> _at = <String, int>{};
  final Set<String> _ended = <String>{};
  int rows = 40;
  String name = 'قبل';
  Completer<void>? hold;
  final Set<int> failing = <int>{};

  /// The next request that continues a walk starts this many rows back, once: a row that moved between two requests.
  int overlapOnce = 0;

  void serve(int count, String title) {
    rows = count;
    name = title;
  }

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async {
    final String sort = byRating == true ? 'rating' : 'date';
    final String key = '$sort|$service|$location';
    if (reset != true && _ended.contains(key)) return QueryPage.end;
    int from = reset == true ? 0 : (_at[key] ?? 0);
    if (reset != true && overlapOnce > 0) {
      from -= overlapOnce;
      overlapOnce = 0;
    }
    final int n = limit ?? ContractorsReads.pageSize;
    asked.add('$sort ${service ?? '-'} ${location ?? '-'} from=${reset == true ? 'top' : from} limit=$n');
    final int number = asked.length;
    if (hold != null) await hold!.future;
    if (failing.contains(number)) throw const ApiException(0, 'network');
    final int end = from + n < rows ? from + n : rows;
    // Moved only now, the request answered.
    _at[key] = end;
    if (end >= rows) {
      _ended.add(key);
    } else {
      _ended.remove(key);
    }
    return QueryPage(<PageRow>[
      for (int i = from; i < end; i++)
        PageRow(id: 'c$i', data: <String, dynamic>{'name': '$name $i', 'phone': '', 'apiId': 'c$i'}),
    ], exhausted: end >= rows);
  }

  @override
  Future<UserModel?> fetchProfile(String address) async => null;

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;
}

UsersCubit _cubit(_Directory server) => UsersCubit()..contractorsReads = server;

/// The top-rated list walked [pages] pages, the way the page's scroll walks it.
Future<UsersCubit> _ratingsWalked(_Directory server, int pages) async {
  final UsersCubit cubit = _cubit(server);
  await cubit.paginateAllWorkersByRatings(true);
  for (int i = 1; i < pages; i++) {
    await cubit.paginateAllWorkersByRatings(null);
  }
  return cubit;
}

List<String> _names(List<UserModel> rows) => rows.map((UserModel w) => w.name).toList();

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('«الأفضل تقييماً», read again', () {
    test('walked two pages, it is read again as far, in one request, the rows the server holds now swapped in; the next page follows them', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 2);
      expect(cubit.workersByRating, hasLength(30), reason: 'two pages walked, or this proves nothing');
      server
        ..serve(60, 'بعد')
        ..asked.clear();

      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=30']);
      expect(_names(cubit.workersByRating).take(2), <String>['بعد 0', 'بعد 1']);
      expect(cubit.workersByRating, hasLength(30));

      await cubit.paginateAllWorkersByRatings(null);
      expect(server.asked.last, 'rating - - from=30 limit=15');
      expect(cubit.workersByRating.map((UserModel w) => w.apiId).toSet(), hasLength(45), reason: 'no row twice');
      await cubit.close();
    });

    test('walked past one request\'s worth (75 rows), it is read in requests of the most the API answers: 50, then 25', () async {
      final _Directory server = _Directory()..serve(200, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 5);
      server.asked.clear();
      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=50', 'rating - - from=50 limit=25']);
      expect(cubit.workersByRating, hasLength(75));
      await cubit.close();
    });

    test('its rows stay drawn while the read is out, a second ask joins it, and one state is told, with the rows read', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 2);
      final List<WorkersByRatingStates> told = <WorkersByRatingStates>[];
      final StreamSubscription<UserStates> sub =
          cubit.stream.listen((UserStates s) => s is WorkersByRatingStates ? told.add(s) : null);
      server
        ..serve(60, 'بعد')
        ..asked.clear()
        ..hold = Completer<void>();

      final Future<void> first = cubit.readWorkersByRatingAgain();
      final Future<void> second = cubit.readWorkersByRatingAgain();
      await pumpEventQueue();
      expect(server.asked, <String>['rating - - from=top limit=30'], reason: 'one read, not two');
      expect(_names(cubit.workersByRating).first, 'قبل 0', reason: 'the rows shown stay while it is out');
      expect(told, isEmpty, reason: 'no loading state: nothing for the page to blank');

      server.hold!.complete();
      await Future.wait(<Future<void>>[first, second]);
      await pumpEventQueue();
      expect(told.map((WorkersByRatingStates s) => '${s.workersByRating.length} ${s.workersByRating.first.name} ${s.error}'),
          <String>['30 بعد 0 null']);
      await sub.cancel();
      await cubit.close();
    });

    test('asked while a page of it is out, it waits for that page and reads as far as the list then holds', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 2);
      final Completer<void> out = Completer<void>();
      server
        ..asked.clear()
        ..hold = out;
      final Future<void> page = cubit.paginateAllWorkersByRatings(null);
      await pumpEventQueue();
      final Future<void> again = cubit.readWorkersByRatingAgain();
      await pumpEventQueue();
      expect(server.asked, <String>['rating - - from=30 limit=15'], reason: 'the read again waits for the page out');
      server.hold = null;
      out.complete();
      await page;
      await again;
      expect(server.asked, <String>['rating - - from=30 limit=15', 'rating - - from=top limit=45']);
      await cubit.close();
    });

    test('a read that fails keeps the rows and says nothing; the next page follows the rows kept', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 2);
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      server
        ..serve(60, 'بعد')
        ..asked.clear()
        ..failing.add(1);

      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=30'], reason: 'the read was asked, and failed');
      expect(_names(cubit.workersByRating).first, 'قبل 0');
      expect(cubit.workersByRating, hasLength(30));
      await pumpEventQueue();
      expect(told, isEmpty, reason: 'no error to show: nobody asked for this read');

      await cubit.paginateAllWorkersByRatings(null);
      expect(server.asked.last, 'rating - - from=30 limit=15', reason: 'the place is the rows kept, not the top');
      expect(cubit.workersByRating.map((UserModel w) => w.apiId).toSet(), hasLength(45), reason: 'no row twice');
      await sub.cancel();
      await cubit.close();
    });

    test('a read that fails part way keeps what landed, unfinished, and the next page follows it', () async {
      final _Directory server = _Directory()..serve(200, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 5);
      final List<WorkersByRatingStates> told = <WorkersByRatingStates>[];
      final StreamSubscription<UserStates> sub =
          cubit.stream.listen((UserStates s) => s is WorkersByRatingStates ? told.add(s) : null);
      server
        ..serve(200, 'بعد')
        ..asked.clear()
        ..failing.add(2);

      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=50', 'rating - - from=50 limit=25']);
      expect(cubit.workersByRating, hasLength(50), reason: 'the request that landed is the place the API now holds');
      expect(_names(cubit.workersByRating).first, 'بعد 0');
      await pumpEventQueue();
      expect(told.map((WorkersByRatingStates s) => '${s.workersByRating.length} completed=${s.completed} ${s.error}'),
          <String>['50 completed=false null'], reason: 'unfinished, and quiet: the page keeps asking for more as it scrolls');
      await sub.cancel();
      await cubit.paginateAllWorkersByRatings(null);
      expect(server.asked.last, 'rating - - from=50 limit=15');
      expect(cubit.workersByRating.map((UserModel w) => w.apiId).toSet(), hasLength(65), reason: 'no row twice');
      await cubit.close();
    });

    test('a row met twice (a rating that moved between two requests) is drawn once, and the walk asks for the row it lacks', () async {
      final _Directory server = _Directory()..serve(200, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 5);
      server
        ..asked.clear()
        ..overlapOnce = 1;
      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=50', 'rating - - from=49 limit=25', 'rating - - from=74 limit=1']);
      expect(cubit.workersByRating.map((UserModel w) => w.apiId).toSet(), hasLength(75));
      expect(cubit.workersByRating, hasLength(75));
      await cubit.close();
    });

    test('a request that brings nothing new ends the walk: no answer keeps it asking', () async {
      final _Directory server = _Directory()..serve(200, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 5);
      server
        ..asked.clear()
        ..overlapOnce = 25;
      await cubit.readWorkersByRatingAgain();
      expect(server.asked, <String>['rating - - from=top limit=50', 'rating - - from=25 limit=25'],
          reason: 'the second request held only rows already read');
      expect(cubit.workersByRating, hasLength(50));
      await cubit.paginateAllWorkersByRatings(null);
      expect(server.asked.last, 'rating - - from=50 limit=15', reason: 'the next page follows the place the API holds');
      await cubit.close();
    });

    test('nothing is read for a walk past 150 rows', () async {
      final _Directory server = _Directory()..serve(400, 'قبل');
      final UsersCubit cubit = await _ratingsWalked(server, 11);
      expect(cubit.workersByRating.length, greaterThan(UsersCubit.readAgainMaxRows));
      server.asked.clear();
      await cubit.readWorkersByRatingAgain();
      expect(server.asked, isEmpty);
      await cubit.close();
    });
  });

  group('the directory, read again', () {
    test('walked two pages of a trade in a city, it is read again as far, with the same trade and city', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة', location: 'الخرج', reset: true);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة', location: 'الخرج');
      server
        ..serve(60, 'بعد')
        ..asked.clear();

      await cubit.readWorkersAgain(service: 'سباكة', location: 'الخرج');
      expect(server.asked, <String>['date سباكة الخرج from=top limit=30']);
      expect(cubit.workers, hasLength(30));
      expect(cubit.workers.first.name, 'بعد 0');
      await cubit.close();
    });

    test('a list held for another trade (another directory page closed over this one) is read the page\'s own way, from its first page', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة', reset: true);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة');
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'كهرباء', reset: true);
      server.asked.clear();

      await cubit.readWorkersAgain(service: 'سباكة');
      expect(server.asked, <String>['date سباكة - from=top limit=15']);
      expect(cubit.workers, hasLength(15));
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة');
      expect(server.asked.last, 'date سباكة - from=15 limit=15', reason: 'the list held is the page\'s own trade now');
      await cubit.close();
    });

    test('a read that fails keeps the rows and says nothing', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة', reset: true);
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      server
        ..serve(60, 'بعد')
        ..asked.clear()
        ..failing.add(1);
      await cubit.readWorkersAgain(service: 'سباكة');
      expect(server.asked, <String>['date سباكة - from=top limit=15'], reason: 'asked, and failed');
      expect(cubit.workers.first.name, 'قبل 0');
      await pumpEventQueue();
      expect(told, isEmpty);
      await sub.cancel();
      await cubit.close();
    });

    test('a directory left while its read is out is not drawn into', () async {
      final _Directory server = _Directory()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.paginateAllWorkersByServiceAndLocation(service: 'سباكة', reset: true);
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      server.hold = Completer<void>();

      final Future<void> again = cubit.readWorkersAgain(service: 'سباكة');
      await pumpEventQueue();
      expect(server.asked.last, 'date سباكة - from=top limit=15', reason: 'the read is out, or this proves nothing');
      cubit.resetWorkersWhenDisposeWorkersPage();
      server.hold!.complete();
      await again;
      await pumpEventQueue();
      expect(cubit.workers, isEmpty);
      expect(told.whereType<WorkersStates>(), isEmpty);
      await sub.cancel();
      await cubit.close();
    });
  });

  group('the pages', () {
    Future<(_Directory, UsersCubit, GlobalKey<NavigatorState>)> pumpHome(WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final _Directory server = _Directory()..serve(40, 'قبل');
      final UsersCubit users = _cubit(server);
      addTearDown(users.close);
      final GlobalKey<NavigatorState> navigator = GlobalKey<NavigatorState>();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
          value: users,
          child: MaterialApp(
            navigatorKey: navigator,
            builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
            home: const Scaffold(body: Center(child: Text('الرئيسية'))),
          ),
        ),
      ));
      return (server, users, navigator);
    }

    void open(GlobalKey<NavigatorState> navigator, Widget page) =>
        unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => page)));

    testWidgets('«الأفضل تقييماً»: a page above it closing reads the rows again and draws them; a push heard reads only while it is shown',
        (WidgetTester tester) async {
      final (_Directory server, UsersCubit _, GlobalKey<NavigatorState> navigator) = await pumpHome(tester);
      open(navigator, const WorkersByRatingPage());
      await _settle(tester);
      expect(server.asked, <String>['rating - - from=top limit=15'], reason: 'the opening read');
      expect(find.text('قبل 0'), findsOneWidget);

      open(navigator, const Scaffold(body: Center(child: Text('صفحة المقاول'))));
      await _settle(tester);
      server.serve(40, 'بعد');
      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(1), reason: 'covered: a push heard waits for the page to be shown again');

      navigator.currentState!.pop();
      await _settle(tester);
      expect(server.asked, <String>['rating - - from=top limit=15', 'rating - - from=top limit=15']);
      expect(find.text('بعد 0'), findsOneWidget, reason: 'the rows read again are drawn');
      expect(find.text('قبل 0'), findsNothing);

      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(3), reason: 'a push heard while the list is shown reads it again');
    });

    testWidgets('«الأفضل تقييماً» opened over the rows the cubit holds: they are drawn at once, read again behind them, and swapped',
        (WidgetTester tester) async {
      final (_Directory server, UsersCubit users, GlobalKey<NavigatorState> navigator) = await pumpHome(tester);
      // The home carousel's read.
      await users.paginateAllWorkersByRatings(true);
      server
        ..serve(40, 'بعد')
        ..hold = Completer<void>();
      open(navigator, const WorkersByRatingPage());
      await _settle(tester);
      expect(server.asked, <String>['rating - - from=top limit=15', 'rating - - from=top limit=15'],
          reason: 'the rows held are read again behind what is drawn');
      expect(find.text('قبل 0'), findsOneWidget, reason: 'the rows held are drawn while the read is out');

      server.hold!.complete();
      await _settle(tester);
      expect(find.text('بعد 0'), findsOneWidget);
      expect(find.text('قبل 0'), findsNothing);
    });

    testWidgets('the directory: a page above it closing reads its trade again and draws it', (WidgetTester tester) async {
      final (_Directory server, UsersCubit _, GlobalKey<NavigatorState> navigator) = await pumpHome(tester);
      open(navigator, const WorkersPage(job: 'سباكة'));
      await _settle(tester);
      expect(server.asked, <String>['date سباكة - from=top limit=15'], reason: 'the opening read');
      expect(find.text('قبل 0'), findsOneWidget);

      open(navigator, const Scaffold(body: Center(child: Text('صفحة المقاول'))));
      await _settle(tester);
      server.serve(40, 'بعد');
      navigator.currentState!.pop();
      await _settle(tester);
      expect(server.asked, <String>['date سباكة - from=top limit=15', 'date سباكة - from=top limit=15']);
      expect(find.text('بعد 0'), findsOneWidget);
      expect(find.text('قبل 0'), findsNothing);
    });
  });
}
