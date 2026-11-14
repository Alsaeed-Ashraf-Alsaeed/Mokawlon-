// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation ,
// fo example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so
// on». A notice about a conversation — a deal proposed, confirmed or declined, a proposal withdrawn or voided, a chat closed
// or opened again with its advert, a reply to a rating — names it: targetType `chat`, the conversation's id. Its row, tapped,
// opens the room, read first (J3) for the other party and their name, as a chat push that names no sender opens it. A guest,
// an id that is not the API's, a conversation that reads as nothing and a read that fails open nothing, and the row says
// «لم يعد هذا العنصر متاحا»; a row naming a conversation with no id opens nothing and says nothing, as a row with no target
// (G9 keeps a conversation out of the gone kinds, as the site does). Rows are tapped as a finger taps them.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a1';

/// The row's own words, written out here so a reworded constant fails this file instead of agreeing with itself.
const String _gone = 'لم يعد هذا العنصر متاحا';

NotificationModel _row(String? targetId, {required String id, required String title}) => NotificationModel.fromJson(
      <String, dynamic>{
        'type': 'dealDeclined', 'title': title, 'body': 'قال الطرف الآخر إنه لم يأخذ العقار', 'read': false,
        'createdAt': '2026-11-14T09:00:00.000Z', 'targetType': 'chat', 'targetId': targetId,
      },
      id: id,
    );

/// The inbox holding the rows a test hands it; each row marked read recorded; nothing goes to a server.
class _Inbox extends NotificationsCubit {
  _Inbox(this.rows);
  final List<NotificationModel> rows;
  final List<String> marked = <String>[];

  @override
  Future<void> loadFirstPage({bool force = false}) async {
    notifications = rows;
    emit(NotificationsLoadedState(notifications: rows, completed: true));
  }

  @override
  Future<void> refresh() async {}

  @override
  Future<void> markAsRead(NotificationModel notification) async => marked.add(notification.id);
}

/// J3 for the conversations a test names: the thread, or nothing; every read recorded; [down] fails them.
class _Chats implements ChatStore {
  final List<String> read = <String>[];
  final Map<String, ChatThreadModel> threads = <String, ChatThreadModel>{};
  bool down = false;

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    read.add(chatId);
    if (down) throw Exception('offline');
    return threads[chatId];
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ChatThreadModel _thread(String name) => ChatThreadModel(
      id: _chat,
      participants: const <String>[_me, _other],
      participantNames: <String, String>{_other: name},
      lastMessageText: 'مرحبا',
      lastMessageAt: DateTime.utc(2026, 11, 14, 9),
      lastMessageSender: _other,
      unread: const <String, int>{},
    );

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The toast's own four seconds, run out, so a test leaves nothing pending.
Future<void> _toastGone(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

/// The list, pushed as the app pushes it, over the cubits the app holds above its navigator.
Future<void> _pump(WidgetTester tester, _Inbox inbox, ChatCubit chat) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>.value(value: inbox),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: NotificationsPage())),
    ),
  ));
  await _settle(tester);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // A tap that lands on nothing fails the test: one that missed would let a test pass that never pressed the row it names.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  test('A ROW NAMING A CONVERSATION parses with its target and opens; with no id it opens nothing; it is never «gone»', () {
    final NotificationModel row = _row(_chat, id: 'n1', title: 't');
    expect(<Object?>[row.type, row.targetType, row.targetId, row.hasTarget, row.isGone],
        <Object?>[NotificationType.dealDeclined, 'chat', _chat, true, false]);
    for (final String? none in <String?>[null, '']) {
      final NotificationModel bare = _row(none, id: 'n2', title: 't');
      expect(<Object?>[bare.targetType, bare.targetId, bare.hasTarget, bare.isGone], <Object?>['chat', null, false, false],
          reason: '$none');
    }
  });

  testWidgets('ITS TAP marks it read and opens that conversation\'s room over the list, on the account and the name its '
      'read gives; Back goes to the list', (WidgetTester tester) async {
    final _Chats chats = _Chats()..threads[_chat] = _thread('مقاول التجربة');
    final ChatCubit chat = ChatCubit(store: chats);
    addTearDown(chat.close);
    final _Inbox inbox = _Inbox(<NotificationModel>[_row(_chat, id: 'n1', title: 'لم يتم تأكيد أخذ العقار')])..phone = _me;
    await _pump(tester, inbox, chat);
    expect(find.text('اضغط للعرض'), findsOneWidget, reason: 'the row says it opens something');

    await tester.tap(find.text('لم يتم تأكيد أخذ العقار'));
    await _settle(tester);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.myPhone, room.otherPhone, room.otherName], <String>[_chat, _me, _other, 'مقاول التجربة']);
    expect(<Object>[inbox.marked, chats.read.first], <Object>[<String>['n1'], _chat]);
    expect(find.text(_gone), findsNothing);

    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await _settle(tester);
    expect(<int>[find.byType(ChatRoomPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
  });

  testWidgets('A GUEST, AN ID NOT THE API\'S, A CONVERSATION THAT READS AS NOTHING AND A READ THAT FAILS open nothing, and '
      'the row says «لم يعد هذا العنصر متاحا»', (WidgetTester tester) async {
    final _Chats chats = _Chats();
    final ChatCubit chat = ChatCubit(store: chats);
    addTearDown(chat.close);
    final _Inbox inbox = _Inbox(<NotificationModel>[
      _row(_chat, id: 'n1', title: 'لم يتم تأكيد أخذ العقار'),
      _row('c1', id: 'n2', title: 'رد على تقييمك'),
    ])
      ..phone = 'guest';
    await _pump(tester, inbox, chat);
    for (final ({String why, String row, void Function() arrange}) arm in <({String why, String row, void Function() arrange})>[
      (why: 'a guest', row: 'لم يتم تأكيد أخذ العقار', arrange: () {}),
      (why: 'an id not the API\'s', row: 'رد على تقييمك', arrange: () => inbox.phone = _me),
      (why: 'a conversation that reads as nothing', row: 'لم يتم تأكيد أخذ العقار', arrange: () {}),
      (why: 'a read that fails', row: 'لم يتم تأكيد أخذ العقار', arrange: () => chats.down = true),
    ]) {
      arm.arrange();
      await tester.tap(find.text(arm.row));
      await _settle(tester);
      expect(find.byType(ChatRoomPage), findsNothing, reason: arm.why);
      expect(find.text(_gone), findsOneWidget, reason: arm.why);
      await _toastGone(tester);
    }
    expect(chats.read, <String>[_chat, _chat], reason: 'read only for an API id, and only for someone signed in');
    expect(inbox.marked, <String>['n1', 'n2', 'n1', 'n1'], reason: 'each tap marks its row read first, as every row\'s does');
  });

  testWidgets('A ROW NAMING A CONVERSATION WITH NO ID opens nothing, says nothing and reads nothing, as a row with no target; '
      'the resolver itself opens nothing for no id, and nothing for a guest', (WidgetTester tester) async {
    final _Chats chats = _Chats()..threads[_chat] = _thread('مقاول التجربة');
    final ChatCubit chat = ChatCubit(store: chats);
    addTearDown(chat.close);
    final _Inbox inbox = _Inbox(<NotificationModel>[_row(null, id: 'n3', title: 'أُلغي طلب التأكيد')])..phone = _me;
    await _pump(tester, inbox, chat);
    expect(find.text('اضغط للعرض'), findsNothing);
    await tester.tap(find.text('أُلغي طلب التأكيد'));
    await _settle(tester);
    expect(<Object>[find.byType(ChatRoomPage).evaluate().length, find.text(_gone).evaluate().length, chats.read, inbox.marked],
        <Object>[0, 0, isEmpty, <String>['n3']]);

    final BuildContext ctx = tester.element(find.byType(NotificationsPage));
    expect(await resolveNotificationTarget(ctx, 'chat', null), isNull);
    expect(await resolveNotificationTarget(ctx, 'chat', ''), isNull);
    inbox.phone = 'guest';
    expect(await resolveNotificationTarget(ctx, 'chat', _chat), isNull);
    inbox.phone = '';
    expect(await resolveNotificationTarget(ctx, 'chat', _chat), isNull);
    expect(chats.read, isEmpty, reason: 'nothing is read without an id, or without someone signed in');
    // The control: the same resolver, signed in, with the id, opens the room.
    inbox.phone = _me;
    expect(await resolveNotificationTarget(ctx, 'chat', _chat), isA<BlocProvider<ChatCubit>>());
    expect(chats.read, <String>[_chat]);
  });
}
