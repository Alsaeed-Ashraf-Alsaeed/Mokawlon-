// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE QUESTION THAT STOPS ASKING (the owner, 22 Nov 2026 walk, F59; answered 25 Nov: «6-fix it»): «هل أخذت هذه السلعة؟» (and
// «… العقار؟») stayed unread in the buyer's inbox with «أكّد ذلك أو ارفضه» under it after it was answered in the chat, one more for
// every «تم الاتفاق», and the bell counted them. Since 0520 the SERVER reads that one notice in the same transaction as the
// deal's end; what is left for the app is to be told, so the inbox and its bell do not show what they held before the answer: the
// list held is read again and the bell counted again, as when a push is heard, and the inbox page on screen draws it read.
//
// Over a server that holds what the real one holds: an answer reads the question's notice when it answers. Every arm runs for both
// families (a property ad's question and a goods listing's), through each way the app answers: the chat's own cubit, and the
// banner's list.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/notices_moved.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _q1 = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _q2 = '01a0c1d2-0000-7000-8000-0000000000e2';

NotificationModel _question(String id, DealThing thing) => NotificationModel(
      id: id,
      type: NotificationType.dealProposed,
      title: thing == DealThing.good ? 'هل أخذت هذه السلعة؟' : 'هل أخذت هذا العقار؟',
      body: 'أكّد ذلك أو ارفضه من المحادثة',
      read: false,
      createdAt: DateTime.utc(2026, 11, 25, 9),
    );

/// The server for one person: their inbox (a notice is unread until a door reads it) and the deal doors, where an answer reads the
/// question's notice in the same call, as 0520's trigger does, and the proposals still open are the ones whose notice is unread.
class _World implements NotificationsInbox, DealStore {
  _World(this.rows) : unread = <String>{for (final NotificationModel r in rows) r.id};
  final List<NotificationModel> rows;
  final Set<String> unread;
  final List<String> asked = <String>[];
  Object? answerFails;

  /// The deal each question belongs to, as the server holds it.
  final Map<String, String> noticeOf = <String, String>{'d-1': _q1, 'd-2': _q2};

  StreamController<UnreadSnapshot>? _badge;

  @override
  Set<NotificationType> muted = const <NotificationType>{};

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    asked.add('page');
    return NotificationsPageResult(
      notifications: <NotificationModel>[for (final NotificationModel r in rows) r.copyWith(read: !unread.contains(r.id))],
      cursor: null,
      completed: true,
    );
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    final StreamController<UnreadSnapshot> badge = StreamController<UnreadSnapshot>();
    _badge = badge;
    badge.onListen = recount;
    return badge.stream;
  }

  @override
  void recount() {
    asked.add('recount');
    _badge?.add(UnreadSnapshot.counted(count: unread.length, capped: false));
  }

  @override
  Future<void> markAsRead({required String phone, required String id}) async => throw UnimplementedError('nobody taps here');
  @override
  Future<int> markAllAsRead(String phone) async => throw UnimplementedError('not asked here');
  @override
  Future<void> delete({required String phone, required String id}) async => throw UnimplementedError('not asked here');

  // ---- the deal's doors ----
  @override
  Future<Deal> answer(String dealId, {required bool accept}) async {
    asked.add('answer $dealId');
    final Object? down = answerFails;
    if (down != null) {
      // A refusal because the proposal had ended meanwhile: the server's own trigger already read its question.
      unread.remove(noticeOf[dealId]);
      throw down;
    }
    unread.remove(noticeOf[dealId]);
    return Deal(
      id: dealId, advertId: 'a-1', advertTitle: 'سلعة', phase: accept ? DealPhase.confirmed : DealPhase.declined, mine: DealSide.taker,
      proposedAt: DateTime.utc(2026, 11, 25, 9),
    );
  }

  ThreadDeal thread = const ThreadDeal();
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;
  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity}) async => throw UnimplementedError();
  @override
  Future<Deal> withdraw(String dealId) async => throw UnimplementedError();
  @override
  Future<Deal> review(String dealId, {required double rate, String body = ''}) async => throw UnimplementedError();
}

Deal _open(String id, DealThing thing) => Deal(
      id: id, thing: thing, advertId: 'a-1', advertTitle: 'سلعة', phase: DealPhase.proposed, mine: DealSide.taker,
      proposedAt: DateTime.utc(2026, 11, 25, 9),
    );

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  for (final DealThing thing in DealThing.values) {
    final String kind = thing == DealThing.good ? 'goods' : 'property';

    group('a $kind question', () {
      late _World world;
      late NotificationsCubit inbox;
      late DealCubit chat;

      setUp(() async {
        world = _World(<NotificationModel>[_question(_q1, thing), _question(_q2, thing)]);
        inbox = NotificationsCubit(inbox: world)..start(_me);
        world.thread = ThreadDeal(deal: _open('d-1', thing));
        chat = DealCubit(world, _chat);
        await chat.load();
        await Future<void>.delayed(Duration.zero);
      });
      tearDown(() async {
        await chat.close();
        await inbox.close();
      });

      test('CONTROL: two questions, both unread, and the bell counts both before anything is answered', () {
        expect(inbox.unreadCount, 2);
      });

      test('«لا» in the chat: the bell counts one less at once, and ONLY the answered deal\'s question is read', () async {
        expect(await chat.answer(false), isTrue);
        await Future<void>.delayed(Duration.zero);
        expect(world.unread, <String>{_q2}, reason: 'the fake server must read the question of the deal answered, and no other');
        expect(inbox.unreadCount, 1, reason: 'the bell went on counting a question that was answered');
      });

      test('«نعم» in the chat does the same', () async {
        expect(await chat.answer(true), isTrue);
        await Future<void>.delayed(Duration.zero);
        expect(inbox.unreadCount, 1);
      });

      test('the list the inbox HOLDS is read again, and draws the answered question read and the other unread', () async {
        await inbox.loadFirstPage();
        expect(inbox.notifications.map((NotificationModel n) => n.read), <bool>[false, false], reason: 'CONTROL: both asking');
        final int pagesBefore = world.asked.where((String a) => a == 'page').length;
        expect(await chat.answer(false), isTrue);
        await Future<void>.delayed(Duration.zero);
        await Future<void>.delayed(Duration.zero);
        expect(world.asked.where((String a) => a == 'page').length, pagesBefore + 1, reason: 'the held list was served as it was before the answer');
        expect(<Object>[for (final NotificationModel n in inbox.notifications) (n.id, n.read)], <Object>[(_q1, true), (_q2, false)]);
      });

      test('a refusal because the proposal ended meanwhile tells the inbox too: the server already read the question', () async {
        world.answerFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'});
        expect(await chat.answer(false), isFalse);
        await Future<void>.delayed(Duration.zero);
        expect(inbox.unreadCount, 1);
      });

      test('the banner\'s answer tells it too', () async {
        final DealTasks banner = DealTasks(
          () async => DealTasksData(toAnswer: <DealTask>[
            DealTask(dealId: 'd-2', thing: thing, title: 'سلعة', threadId: _chat, at: DateTime.utc(2026, 11, 25, 9)),
          ]),
          world,
        );
        addTearDown(banner.dispose);
        await banner.refresh();
        expect(await banner.answer('d-2', accept: false), isNull);
        await Future<void>.delayed(Duration.zero);
        expect(world.unread, <String>{_q1});
        expect(inbox.unreadCount, 1);
      });

      test('what the publisher does tells nobody here: a proposal, a withdrawal and a rating read nothing of THIS person\'s', () async {
        int told = 0;
        final StreamSubscription<void> sub = NoticesMoved.stream.listen((void _) => told++);
        addTearDown(sub.cancel);
        await chat.withdraw().catchError((Object _) => false);
        await chat.propose(const DealCandidate(advertId: 'a-9', title: 'x')).catchError((Object _) => false);
        await chat.rate('d-1', 4, 'x').catchError((Object _) => false);
        await Future<void>.delayed(Duration.zero);
        expect(told, 0, reason: 'the inbox was read again for an action that cannot have read this person\'s notice');
      });
    });
  }

  testWidgets('THE INBOX PAGE ON SCREEN draws the answered question read without being left and opened again, and the other still asking',
      (WidgetTester tester) async {
    final _World world = _World(<NotificationModel>[_question(_q1, DealThing.good), _question(_q2, DealThing.good)]);
    final NotificationsCubit inbox = NotificationsCubit(inbox: world)..start(_me);
    addTearDown(inbox.close);
    final DealCubit chat = DealCubit(world, _chat);
    addTearDown(chat.close);
    world.thread = ThreadDeal(deal: _open('d-1', DealThing.good));
    await chat.load();
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<NotificationsCubit>.value(
          value: inbox,
          child: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()),
        ),
      ),
    ));
    await _settle(tester);
    bool drawnRead(String id) => tester
        .widgetList<NotificationTile>(find.byType(NotificationTile))
        .singleWhere((NotificationTile t) => t.notification.id == id)
        .notification
        .read;
    expect(<bool>[drawnRead(_q1), drawnRead(_q2)], <bool>[false, false], reason: 'CONTROL: both questions are drawn asking');

    // The answer is given in the chat, with the inbox page covered or beside it (here, simply elsewhere): the inbox is told.
    expect(await chat.answer(false), isTrue);
    await _settle(tester);
    expect(<bool>[drawnRead(_q1), drawnRead(_q2)], <bool>[true, false], reason: 'the page on screen drew what it held before the answer');
  });

  test('a stopped inbox listens to nothing: it is not told, and holds no listener of the app\'s', () async {
    final int before = NoticesMoved.listening;
    final _World world = _World(<NotificationModel>[_question(_q1, DealThing.property)]);
    final NotificationsCubit inbox = NotificationsCubit(inbox: world)..start(_me);
    expect(NoticesMoved.listening, before + 1, reason: 'the inbox listens while it runs, or this proves nothing');
    inbox.stop();
    expect(NoticesMoved.listening, before, reason: 'a signed-out inbox went on listening');
    final int asked = world.asked.length;
    NoticesMoved.tell();
    await Future<void>.delayed(Duration.zero);
    expect(world.asked.length, asked, reason: 'a stopped inbox read for a move');
    await inbox.close();
  });
}
