// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «الأفضل تقييماً» HAS THE DIRECTORY'S FILTERS (the owner, 14 Nov 2026, first-hand: «in the all contractors best rated ones the
// page does not have any filtering add all the filters available»): the place, a rating floor, the verified accounts only and the
// trade, in the site's own words (webapp/src/components/ContractorFilters.tsx), each asked of C1 with the rating order. A list
// of its own: the home carousel's list is never narrowed by what the page chose. «مسح الفلاتر» goes back to the whole list.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/rated_filter.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/workers_by_rating_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart' show SkeletonList;
import 'package:shared_preferences/shared_preferences.dart';

/// C1 as the API answers: the whole list «الكل i» (30 rows), or under any filter «مطابق i» ([matching] rows), 15 a page.
/// Every request recorded with every filter it carried.
class _Directory implements ContractorsReads {
  final List<String> asked = <String>[];
  final Map<String, int> _at = <String, int>{};
  int matching = 20;

  /// When set, every answer waits for it: a page still out while the test acts.
  Completer<void>? gate;

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async {
    final bool filtered = service != null || location != null || verifiedOnly == true || minRating != null;
    asked.add('${byRating == true ? 'rating' : 'date'} trade=${service ?? '-'} place=${location ?? '-'} '
        'verified=${verifiedOnly ?? '-'} min=${minRating ?? '-'} ${reset == true ? 'top' : 'next'}');
    final Completer<void>? held = gate;
    if (held != null) await held.future;
    final String key = '$service|$location|$verifiedOnly|$minRating';
    final int total = filtered ? matching : 30;
    final int from = reset == true ? 0 : (_at[key] ?? 0);
    final int n = limit ?? ContractorsReads.pageSize;
    final int end = from + n < total ? from + n : total;
    _at[key] = end;
    final String word = filtered ? 'مطابق' : 'الكل';
    return QueryPage(<PageRow>[
      for (int i = from; i < end; i++)
        PageRow(id: '$word$i', data: <String, dynamic>{'name': '$word $i', 'phone': '', 'apiId': '$word$i'}),
    ], exhausted: end >= total);
  }

  @override
  Future<UserModel?> fetchProfile(String address) async => null;

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The home, then «الأفضل تقييماً» pushed over it, the way the carousel's «الكل» opens it.
Future<(_Directory, UsersCubit, GlobalKey<NavigatorState>)> _open(WidgetTester tester, {int matching = 20}) async {
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Directory server = _Directory()..matching = matching;
  final UsersCubit users = UsersCubit()..contractorsReads = server;
  addTearDown(users.close);
  // The carousel's own read, as the home made it.
  await users.paginateAllWorkersByRatings(true);
  server.asked.clear();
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
  unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const WorkersByRatingPage())));
  await _settle(tester);
  return (server, users, navigator);
}

Finder _key(String key) => find.byKey(ValueKey<String>(key));

/// Taps what [finder] finds once it is scrolled into view (the filter row and the trade rail scroll sideways).
Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await _settle(tester);
  await tester.tap(finder);
  await _settle(tester);
}
/// What the filter [key] says, scrolled into view or not (a tap's [WidgetTester.ensureVisible] scrolls its row).
String _label(WidgetTester tester, String key) => tester
    .widgetList<Text>(find.descendant(
        of: find.byKey(ValueKey<String>(key), skipOffstage: false), matching: find.byType(Text), skipOffstage: false))
    .map((Text t) => t.data)
    .join();
List<String> _carousel(UsersCubit users) => users.workersByRating.map((UserModel w) => w.name).toList();

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  testWidgets('OPENED: the whole list, and the four filters in the site\'s words, none set', (WidgetTester tester) async {
    final (_Directory server, UsersCubit _, GlobalKey<NavigatorState> _) = await _open(tester);
    expect(find.text('الكل 0'), findsOneWidget, reason: 'CONTROL: the whole list is drawn');
    expect(<String>[_label(tester, 'ratedFilterPlace'), _label(tester, 'ratedFilterRating'), _label(tester, 'ratedFilterVerified')],
        <String>['كل المناطق', 'أي تقييم', 'الحسابات الموثّقة فقط']);
    expect(find.descendant(of: _key('ratedTradeRail'), matching: find.text('كل التخصصات')), findsOneWidget);
    expect(find.descendant(of: _key('ratedTradeRail'), matching: find.text(jobs.first.trim())), findsOneWidget);
    expect(_key('ratedFilterClear'), findsNothing, reason: 'nothing to clear');
    expect(server.asked.every((String a) => a.startsWith('rating trade=- place=- verified=- min=-')), isTrue, reason: '${server.asked}');
  });

  testWidgets('EACH FILTER is asked of C1 with the rating order, the others kept; the carousel\'s list is never narrowed; '
      '«مسح الفلاتر» draws the whole list again', (WidgetTester tester) async {
    final (_Directory server, UsersCubit users, GlobalKey<NavigatorState> _) = await _open(tester);
    final List<String> before = _carousel(users);
    expect(before.first, 'الكل 0', reason: 'CONTROL: the carousel holds the whole list');

    await _tap(tester, _key('ratedFilterVerified'));
    expect(server.asked.last, 'rating trade=- place=- verified=true min=- top');
    expect(find.text('مطابق 0'), findsOneWidget);
    expect(find.text('الكل 0'), findsNothing);

    await _tap(tester, _key('ratedFilterRating'));
    await _tap(tester, _key('ratedRating-4.0'));
    expect(server.asked.last, 'rating trade=- place=- verified=true min=4.0 top');
    expect(_label(tester, 'ratedFilterRating'), '٤ نجوم فأعلى');

    final String trade = jobs.first.trim();
    await _tap(tester, _key('ratedTrade-$trade'));
    expect(server.asked.last, 'rating trade=$trade place=- verified=true min=4.0 top');

    expect(_carousel(users), before, reason: 'the home carousel\'s list is the whole directory\'s, whatever the page chose');
    expect(users.heldRated!.workersByRating.map((UserModel w) => w.name).toList(), before, reason: 'and what it draws from');

    final int asked = server.asked.length;
    await _tap(tester, _key('ratedFilterClear'));
    expect(find.text('الكل 0'), findsOneWidget);
    // The taps above scrolled the filter row to reach «الحسابات الموثّقة فقط»; back to its start, as a person would.
    tester.state<ScrollableState>(find.descendant(of: _key('ratedFilterRow'), matching: find.byType(Scrollable)).first).position.jumpTo(0);
    await _settle(tester);
    expect(<String>[_label(tester, 'ratedFilterRating'), _label(tester, 'ratedFilterPlace')], <String>['أي تقييم', 'كل المناطق']);
    expect(_key('ratedFilterClear'), findsNothing);
    expect(server.asked.skip(asked).where((String a) => a.contains('verified=true') || a.contains('min=4')), isEmpty,
        reason: 'cleared, nothing filtered is asked again');
  });

  testWidgets('THE PLACE: a region picked in the place sheet is asked as C1\'s place; «كل المناطق» widens back out',
      (WidgetTester tester) async {
    final (_Directory server, UsersCubit _, GlobalKey<NavigatorState> _) = await _open(tester);
    await _tap(tester, _key('ratedFilterPlace'));
    await _tap(tester, find.text('الرياض').last);
    await _tap(tester, find.text('كل مدن الرياض'));
    expect(server.asked.last, 'rating trade=- place=الرياض verified=- min=- top');
    expect(_label(tester, 'ratedFilterPlace'), 'الرياض');

    await _tap(tester, _key('ratedFilterPlace'));
    // Reopened on «الرياض», the sheet stands on its cities (a bare province opens on the city rung): up one, then out.
    await _tap(tester, find.byTooltip('رجوع'));
    await _tap(tester, find.text('كل المناطق').last);
    expect(_label(tester, 'ratedFilterPlace'), 'كل المناطق');
    expect(find.text('الكل 0'), findsOneWidget, reason: 'the whole list again');
  });

  testWidgets('NOBODY MATCHES: the site\'s words, and «مسح الفلاتر» there too', (WidgetTester tester) async {
    final (_Directory _, UsersCubit _, GlobalKey<NavigatorState> _) = await _open(tester, matching: 0);
    await _tap(tester, _key('ratedFilterVerified'));
    expect(find.text('لا يوجد مقاولون مطابقون'), findsOneWidget);
    expect(find.text('جرّب مدينة أو تخصصاً آخر، أو انشر طلبك ويصلك من يناسبه.'), findsOneWidget);
    expect(find.text('لا يوجد مقاولون مقيّمون بعد'), findsNothing, reason: 'a filter with nobody in it is not an empty platform');
    await _tap(tester, find.text(RatedFilter.clearLabel).last);
    expect(find.text('الكل 0'), findsOneWidget);
  });

  testWidgets('THE NEXT PAGE under a filter continues that filter, and its end says the site\'s words', (WidgetTester tester) async {
    final (_Directory server, UsersCubit _, GlobalKey<NavigatorState> _) = await _open(tester, matching: 20);
    await _tap(tester, _key('ratedFilterVerified'));
    await tester.drag(find.byType(ListView).last, const Offset(0, -6000));
    await _settle(tester);
    expect(server.asked.last, 'rating trade=- place=- verified=true min=- next');
    await tester.drag(find.byType(ListView).last, const Offset(0, -6000));
    await _settle(tester);
    expect(find.text('مطابق 19'), findsOneWidget);
    expect(find.text('وصلت إلى آخر المقاولين المطابقين'), findsOneWidget);
  });

  testWidgets('CLOSED, nothing filtered is held; opened again it starts on the whole list', (WidgetTester tester) async {
    final (_Directory _, UsersCubit users, GlobalKey<NavigatorState> navigator) = await _open(tester);
    await _tap(tester, _key('ratedFilterVerified'));
    expect(users.ratedFilter.verifiedOnly, isTrue, reason: 'CONTROL: the filter took');
    navigator.currentState!.pop();
    await _settle(tester);
    expect(<Object>[users.ratedFilter.isNone, users.ratedFiltered.length], <Object>[true, 0]);
    unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const WorkersByRatingPage())));
    await _settle(tester);
    expect(_label(tester, 'ratedFilterVerified'), 'الحسابات الموثّقة فقط');
    expect(_key('ratedFilterClear'), findsNothing);
    expect(find.text('الكل 0'), findsOneWidget);
  });

  testWidgets('READ AGAIN under a filter (shown again, or a push heard while shown) reads the filtered list from the top, as far as '
      'it was walked; never the whole list', (WidgetTester tester) async {
    final (_Directory server, UsersCubit users, GlobalKey<NavigatorState> _) = await _open(tester);
    await _tap(tester, _key('ratedFilterVerified'));
    expect(find.text('مطابق 0'), findsOneWidget, reason: 'CONTROL: the filter took');
    final int asked = server.asked.length;
    await tester.state<WorkersByRatingPageState>(find.byType(WorkersByRatingPage)).readAgain();
    await _settle(tester);
    expect(server.asked.skip(asked).toList(), <String>['rating trade=- place=- verified=true min=- top']);
    expect(<Object>[users.ratedFiltered.length, find.text('مطابق 0').evaluate().length], <Object>[15, 1]);
  });

  testWidgets('ANOTHER FILTER: nothing of the last filter\'s list is drawn while the new one\'s first page is out', (WidgetTester tester) async {
    final (_Directory server, UsersCubit users, GlobalKey<NavigatorState> _) = await _open(tester);
    await _tap(tester, _key('ratedFilterVerified'));
    expect(find.text('مطابق 0'), findsOneWidget, reason: 'CONTROL: the first filter\'s list');
    final Completer<void> gate = server.gate = Completer<void>();
    await _tap(tester, _key('ratedFilterRating'));
    await _tap(tester, _key('ratedRating-4.0'));
    expect(server.asked.last, 'rating trade=- place=- verified=true min=4.0 top', reason: 'CONTROL: its page is out');
    expect(<Object>[users.ratedFiltered.length, find.text('مطابق 0').evaluate().length], <Object>[0, 0]);
    expect(<int>[find.byType(SkeletonList).evaluate().length, find.text('لا يوجد مقاولون مطابقون').evaluate().length], <int>[1, 0],
        reason: 'loading, the page says so: never «nobody matches» before the answer');
    expect(tester.takeException(), isNull);
    gate.complete();
    await _settle(tester);
    expect(find.text('مطابق 0'), findsOneWidget, reason: 'and drawn once it lands');
  });

  testWidgets('A PAGE LANDING AFTER THE PAGE CLOSED draws nothing: closed, nothing filtered is held', (WidgetTester tester) async {
    final (_Directory server, UsersCubit users, GlobalKey<NavigatorState> navigator) = await _open(tester);
    final Completer<void> gate = server.gate = Completer<void>();
    await _tap(tester, _key('ratedFilterVerified'));
    expect(server.asked.last, 'rating trade=- place=- verified=true min=- top', reason: 'CONTROL: its page is out');
    navigator.currentState!.pop();
    await _settle(tester);
    gate.complete();
    await _settle(tester);
    expect(<Object?>[users.ratedFilter.isNone, users.ratedFiltered.length, users.heldRatedFiltered], <Object?>[true, 0, null]);
  });
}
