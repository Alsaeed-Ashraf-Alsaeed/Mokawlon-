// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// HOME-POLL (the owner, 6 Nov 2026: "add polling to the home page every 30 seconds to refresh the
// page"): the feed re-reads itself only in the foreground and on screen, and a re-read never
// blanks what the feed shows while it is out.
import 'dart:async';
import 'dart:io' show File;
import 'dart:ui' show AppLifecycleState;

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/home/home_feed.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';

/// A read that can be held open ([hold]) or fail ([down]); [n] numbers each answer's row.
class _Gate {
  Completer<void>? hold;
  bool down = false;
  int n = 0;
  Future<int> pass() async {
    n++;
    final int mine = n;
    if (hold != null) await hold!.future;
    if (down) throw const ApiException(0, 'network');
    return mine;
  }
}

class _Contractors implements ContractorsReads {
  final _Gate gate = _Gate();
  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async {
    final int n = await gate.pass();
    return QueryPage(<PageRow>[PageRow(id: 'w$n', data: <String, dynamic>{'name': 'مقاول $n', 'phone': '', 'apiId': _a})],
        exhausted: true);
  }

  @override
  Future<UserModel?> fetchProfile(String address) async => null;
  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;
}

class _Ideas implements IdeasReads {
  final _Gate gate = _Gate();
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    final int n = await gate.pass();
    return IdeasPage(<IdeaPhoto>[
      IdeaPhoto(
          imageUrl: 'https://files.example.invalid/ideas/p$n.webp', title: 'مطبخ $n', note: '', contractorPhone: '',
          contractorName: 'مقاول', contractorImageUrl: '', contractorLocation: 'الخرج', portfolioId: 'p$n'),
    ], exhausted: true);
  }
}

class _Board implements RequestsReads {
  final _Gate gate = _Gate();
  @override
  Future<QueryPage> fetchBoard(
      {bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter, List<String> trades = const <String>[]}) async {
    final int n = await gate.pass();
    return QueryPage(<PageRow>[
      PageRow(id: 'r$n', data: <String, dynamic>{
        'apiId': _b, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'serviceDetails': 'ترميم $n',
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open', 'services': <String>[],
      }),
    ], exhausted: true);
  }

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;
  @override
  Future<bool> recordView(AskedService project) async => true;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('THE INTERVAL is one minute (the owner, 12 Nov 2026: «no keep the polling but maje it 1 min»), and the shell runs it as is',
      () {
    final HomeFeedView feed =
        HomeFeedView(onOpenProfile: () {}, onRequestService: () {}, onBrowseServices: () {}, onBrowseRequests: () {});
    expect(feed.pollEvery, const Duration(minutes: 1));
    // The shell builds the feed without an interval of its own, so the default above is the one that runs.
    expect(File('lib/ui/pages/home_page.dart').readAsStringSync(), contains('builder: (context) => HomeFeedView('));
    expect(File('lib/ui/pages/home_page.dart').readAsStringSync(), isNot(contains('pollEvery')));
  });

  test('THE TICK runs in the foreground, on screen, one at a time — and in no other case', () {
    expect(homePollMayRun(life: AppLifecycleState.resumed, shown: true, busy: false), isTrue);
    expect(homePollMayRun(life: null, shown: true, busy: false), isTrue, reason: 'before the first lifecycle event');
    for (final AppLifecycleState away in <AppLifecycleState>[
      AppLifecycleState.paused, AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.detached,
    ]) {
      expect(homePollMayRun(life: away, shown: true, busy: false), isFalse, reason: away.name);
    }
    expect(homePollMayRun(life: AppLifecycleState.resumed, shown: false, busy: false), isFalse, reason: 'another tab, or a page over it');
    expect(homePollMayRun(life: AppLifecycleState.resumed, shown: true, busy: true), isFalse, reason: 'the last one is still out');
  });

  test('A RE-READ keeps the top-rated row, the board and the gallery on screen while it is out, then swaps the new page in; '
      'a re-read that fails keeps them too', () async {
    final _Contractors c = _Contractors();
    final _Ideas i = _Ideas();
    final _Board b = _Board();
    final UsersCubit cubit = UsersCubit()
      ..contractorsReads = c
      ..ideasReads = i
      ..requestsReads = b;
    await cubit.paginateAllWorkersByRatings(true);
    await cubit.paginateAllAskedServices(reset: true);
    await cubit.paginateIdeas(reset: true, minPhotos: 1);
    List<String> shown() => <String>[
          for (final UserModel u in cubit.workersByRating) u.name,
          for (final AskedService s in cubit.askedServices) s.serviceDetails,
          for (final IdeaPhoto p in cubit.ideas) p.title,
        ];
    expect(shown(), <String>['مقاول 1', 'ترميم 1', 'مطبخ 1']);

    for (final _Gate g in <_Gate>[c.gate, i.gate, b.gate]) {
      g.hold = Completer<void>();
    }
    final Future<void> again = Future.wait(<Future<void>>[
      cubit.paginateAllWorkersByRatings(true),
      cubit.paginateAllAskedServices(reset: true),
      cubit.paginateIdeas(reset: true, minPhotos: 1),
    ]);
    await pumpEventQueue();
    expect(shown(), <String>['مقاول 1', 'ترميم 1', 'مطبخ 1'], reason: 'nothing blank while the re-read is out');
    for (final _Gate g in <_Gate>[c.gate, i.gate, b.gate]) {
      g.hold!.complete();
      g.hold = null;
    }
    await again;
    expect(shown(), <String>['مقاول 2', 'ترميم 2', 'مطبخ 2']);

    for (final _Gate g in <_Gate>[c.gate, i.gate, b.gate]) {
      g.down = true;
    }
    await cubit.paginateAllWorkersByRatings(true);
    await cubit.paginateAllAskedServices(reset: true);
    await cubit.paginateIdeas(reset: true, minPhotos: 1);
    expect(shown(), <String>['مقاول 2', 'ترميم 2', 'مطبخ 2'], reason: 'a failed re-read is not an empty feed');
    await cubit.close();
  });

  test('ANOTHER FILTER still drops the board at once: what it shows is the old slice', () async {
    final _Board b = _Board();
    final UsersCubit cubit = UsersCubit()..requestsReads = b;
    await cubit.paginateAllAskedServices(reset: true);
    b.gate.hold = Completer<void>();
    final Future<void> other = cubit.paginateAllAskedServices(filter: AskedServiceFilter.all, reset: true);
    await pumpEventQueue();
    expect(cubit.askedServices, isEmpty);
    b.gate.hold!.complete();
    await other;
    expect(cubit.askedServices.single.serviceDetails, 'ترميم 2');
    await cubit.close();
  });
}
