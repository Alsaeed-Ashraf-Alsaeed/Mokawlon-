// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «معرض الأفكار» reads its photographs again when it is shown again, when a push is heard while it is on screen, and
// when it opens over the photographs the cubit holds (the owner, 12 Nov 2026, first-hand: «update any page you
// navigate to it», «every push FCM notification should refresh its relevant page»): as far as it was walked, quietly.
//
// `_Gallery` walks the way the API does: one place per filter, moved only once a request is answered (`IdeasApi`,
// pinned in ideas_api_test.dart). The walk is the directory's (`UsersCubit._readFromTop`, workers_reads_again_test.dart).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// C7 as the API walks it: [rows] photographs titled «[name] i»; each request recorded as 'trade city from=… limit=…';
/// a request can be held open ([hold]) or fail (its number, from 1, in [failing]).
class _Gallery implements IdeasReads {
  final List<String> asked = <String>[];
  final Map<String, int> _at = <String, int>{};
  final Set<String> _ended = <String>{};
  int rows = 60;
  String name = 'قبل';
  Completer<void>? hold;
  final Set<int> failing = <int>{};

  void serve(int count, String title) {
    rows = count;
    name = title;
  }

  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    final String key = '$trade|$city';
    if (reset != true && _ended.contains(key)) return IdeasPage.end;
    final int from = reset == true ? 0 : (_at[key] ?? 0);
    final int n = limit ?? IdeasReads.pageSize;
    asked.add('${trade ?? '-'} ${city ?? '-'} from=${reset == true ? 'top' : from} limit=$n');
    final int number = asked.length;
    if (hold != null) await hold!.future;
    if (failing.contains(number)) throw Exception('network');
    final int to = from + n < rows ? from + n : rows;
    final List<IdeaPhoto> photos = <IdeaPhoto>[for (int i = from; i < to; i++) _photo(i, name)];
    // The place moves only on an answer.
    _at[key] = to;
    if (to >= rows) {
      _ended.add(key);
    } else {
      _ended.remove(key);
    }
    return IdeasPage(photos, exhausted: to >= rows);
  }
}

IdeaPhoto _photo(int i, String name) => IdeaPhoto(
      imageUrl: 'https://files.example.invalid/ideas/p$i.webp',
      title: '$name $i',
      note: '',
      contractorPhone: '',
      contractorName: 'مقاول',
      contractorImageUrl: '',
      contractorLocation: 'الخرج',
      portfolioId: 'p$i',
    );

UsersCubit _cubit(_Gallery server) => UsersCubit()..ideasReads = server;

/// The gallery walked [pages] pages from the top, as the scroll does.
Future<void> _walk(UsersCubit cubit, int pages) async {
  await cubit.paginateIdeas(reset: true);
  for (int i = 1; i < pages; i++) {
    await cubit.paginateIdeas();
  }
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('the gallery, read again', () {
    test('as far as it was walked, from the top, in requests of up to 50; swapped in, and the next page follows it',
        () async {
      final _Gallery server = _Gallery()..serve(100, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 3);
      expect(cubit.ideas, hasLength(72));
      server
        ..asked.clear()
        ..serve(100, 'بعد');
      await cubit.readIdeasAgain();
      expect(server.asked, <String>['- - from=top limit=50', '- - from=50 limit=22']);
      expect(cubit.ideas, hasLength(72));
      expect(cubit.ideas.first.title, 'بعد 0');
      expect(cubit.ideas.last.title, 'بعد 71');
      await cubit.paginateIdeas();
      expect(server.asked.last, '- - from=72 limit=24', reason: 'the next page follows the photographs read again');
      expect(cubit.ideas, hasLength(96));
      await cubit.close();
    });

    test('a gallery shorter than a page reads a page; one that ended reads to its end and stays ended', () async {
      final _Gallery server = _Gallery()..serve(10, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 1);
      expect(cubit.ideas, hasLength(10));
      server
        ..asked.clear()
        ..serve(12, 'بعد');
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      await cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.asked, <String>['- - from=top limit=24']);
      expect(cubit.ideas, hasLength(12), reason: 'two added since are drawn');
      expect(told.whereType<IdeasStates>().single.completed, isTrue);
      cubit.emitIdeasStates();
      await Future<void>.delayed(Duration.zero);
      expect(told.whereType<IdeasStates>().last.completed, isTrue, reason: 'ended stays ended for the next screen that opens on it');
      await sub.cancel();
      await cubit.close();
    });

    test('the filters standing are the ones read again', () async {
      final _Gallery server = _Gallery()..serve(30, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.paginateIdeas(trade: 'سباكة', city: 'الخرج', keepFilters: false);
      server.asked.clear();
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      await cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.asked, <String>['سباكة الخرج from=top limit=24']);
      final IdeasStates state = told.whereType<IdeasStates>().single;
      expect(<String?>[state.trade, state.city], <String?>['سباكة', 'الخرج'], reason: 'the chips drawn are the filters read');
      await sub.cancel();
      await cubit.close();
    });

    test('drawn while the read is out, one state when it lands; a second ask joins it', () async {
      final _Gallery server = _Gallery()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 1);
      server
        ..asked.clear()
        ..serve(60, 'بعد')
        ..hold = Completer<void>();
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      final Future<void> first = cubit.readIdeasAgain();
      final Future<void> second = cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(cubit.ideas.first.title, 'قبل 0', reason: 'the photographs stay drawn while the read is out');
      expect(told, isEmpty, reason: 'no loading state');
      server.hold!.complete();
      await Future.wait(<Future<void>>[first, second]);
      await Future<void>.delayed(Duration.zero);
      expect(server.asked, <String>['- - from=top limit=24'], reason: 'the second ask joined the first');
      expect(told.whereType<IdeasStates>(), hasLength(1));
      expect(cubit.ideas.first.title, 'بعد 0');
      await sub.cancel();
      await cubit.close();
    });

    test('a page of the gallery out is waited for, and read as far as it then reaches', () async {
      final _Gallery server = _Gallery()..serve(100, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 1);
      server.hold = Completer<void>();
      final Future<void> more = cubit.paginateIdeas();
      await Future<void>.delayed(Duration.zero);
      final Future<void> again = cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(server.asked, hasLength(2), reason: 'only the page: the read again waits for it');
      server.hold!.complete();
      server.hold = null;
      await Future.wait(<Future<void>>[more, again]);
      expect(server.asked.last, '- - from=top limit=48', reason: 'as far as the list reached once the page landed');
      await cubit.close();
    });

    test('a read that fails keeps the photographs and the place, and says nothing', () async {
      final _Gallery server = _Gallery()..serve(100, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 2);
      server
        ..asked.clear()
        ..serve(100, 'بعد')
        ..failing.add(1);
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      await cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(cubit.ideas, hasLength(48));
      expect(cubit.ideas.first.title, 'قبل 0');
      expect(told, isEmpty, reason: 'nobody asked for it: no error is drawn');
      await cubit.paginateIdeas();
      expect(server.asked.last, '- - from=48 limit=24', reason: 'the place stayed under the photographs kept');
      await sub.cancel();
      await cubit.close();
    });

    test('a failure part way keeps what landed, unfinished', () async {
      final _Gallery server = _Gallery()..serve(100, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 3);
      server
        ..asked.clear()
        ..serve(100, 'بعد')
        ..failing.add(2);
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      await cubit.readIdeasAgain();
      await Future<void>.delayed(Duration.zero);
      expect(cubit.ideas, hasLength(50), reason: 'the request that landed replaces the gallery');
      expect(cubit.ideas.first.title, 'بعد 0');
      expect(told.whereType<IdeasStates>().single.completed, isFalse, reason: 'unfinished, never ended: the scroll asks on');
      await sub.cancel();
      await cubit.paginateIdeas();
      expect(server.asked.last, '- - from=50 limit=24', reason: 'unfinished: the next page continues from what landed');
      await cubit.close();
    });

    test('nothing is read past 150 photographs', () async {
      final _Gallery server = _Gallery()..serve(400, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await _walk(cubit, 7);
      expect(cubit.ideas.length, greaterThan(UsersCubit.readAgainMaxRows));
      server.asked.clear();
      await cubit.readIdeasAgain();
      expect(server.asked, isEmpty);
      await cubit.close();
    });
  });

  group('the gallery, opened', () {
    test('over photographs held for its filters: drawn at once and read again from the top, no page added under them',
        () async {
      final _Gallery server = _Gallery()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      // The home carousel's read.
      await cubit.paginateIdeas(reset: true, minPhotos: UsersCubit.homeIdeasMinPhotos);
      server
        ..asked.clear()
        ..serve(60, 'بعد')
        ..hold = Completer<void>();
      final List<UserStates> told = <UserStates>[];
      final StreamSubscription<UserStates> sub = cubit.stream.listen(told.add);
      final Future<void> opened = cubit.openIdeas(trade: null, city: 'الكل');
      await Future<void>.delayed(Duration.zero);
      expect((told.single as IdeasStates).ideas.first.title, 'قبل 0', reason: 'the photographs held, drawn at once');
      server.hold!.complete();
      await opened;
      expect(server.asked, <String>['- - from=top limit=24'], reason: 'read again from the top, not the next page');
      expect(cubit.ideas, hasLength(24));
      expect(cubit.ideas.first.title, 'بعد 0');
      await sub.cancel();
      await cubit.close();
    });

    test('on another filter, or with nothing held: its first page', () async {
      final _Gallery server = _Gallery()..serve(60, 'قبل');
      final UsersCubit cubit = _cubit(server);
      await cubit.openIdeas(trade: null, city: 'الكل');
      expect(server.asked, <String>['- - from=top limit=24'], reason: 'nothing held');
      await cubit.openIdeas(trade: 'سباكة', city: 'الكل');
      expect(server.asked.last, 'سباكة - from=top limit=24', reason: 'another filter');
      expect(cubit.ideasTrade, 'سباكة');
      await cubit.close();
    });
  });

  group('the page', () {
    testWidgets('a photo\'s page closing reads the gallery again and draws it; a push heard reads only while it is shown',
        (WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final _Gallery server = _Gallery()..serve(60, 'قبل');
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
      unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const IdeaGalleryPage())));
      await _settle(tester);
      expect(server.asked, <String>['- - from=top limit=24'], reason: 'the opening read');
      expect(find.text('قبل 0'), findsOneWidget);

      unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صورة')))));
      await _settle(tester);
      server.serve(60, 'بعد');
      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(1), reason: 'covered: a push heard waits for the gallery to be shown again');

      navigator.currentState!.pop();
      await _settle(tester);
      expect(server.asked, <String>['- - from=top limit=24', '- - from=top limit=24']);
      expect(find.text('بعد 0'), findsOneWidget, reason: 'the photographs read again are drawn');
      expect(find.text('قبل 0'), findsNothing);

      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(server.asked, hasLength(3), reason: 'a push heard while the gallery is shown reads it again');
    });

    testWidgets('opened over the home carousel\'s photographs: drawn, and read again from the top behind them, no page added',
        (WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final _Gallery server = _Gallery()..serve(60, 'قبل');
      final UsersCubit users = _cubit(server);
      addTearDown(users.close);
      await users.paginateIdeas(reset: true, minPhotos: UsersCubit.homeIdeasMinPhotos);
      server.serve(60, 'بعد');
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
          value: users,
          child: MaterialApp(
            builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
            home: const IdeaGalleryPage(),
          ),
        ),
      ));
      await _settle(tester);
      expect(server.asked, <String>['- - from=top limit=24', '- - from=top limit=24'],
          reason: 'the carousel\'s read, then the gallery\'s from the top: not the next page under them');
      expect(find.text('بعد 0'), findsOneWidget);
    });
  });
}
