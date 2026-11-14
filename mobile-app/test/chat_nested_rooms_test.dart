// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Rooms stack (P-43). A chat push tapped while a conversation is open opens the pushed one OVER it
// (PushService._openChat pushes on whatever is on top), and the one ChatCubit holds one live window:
// the room on top takes it from the room beneath. Left, the room on top used to clear it, and the
// room beneath — uncovered, still on screen — drew the other conversation's messages under its own
// name, heard nothing of its own, and marked itself read on the other's arrivals. Now each room
// draws only its own conversation's states, marks only while it holds the window, and an uncovered
// room watches its conversation again — one fresh window, as the real stores open one (a Firestore
// listener, J7). Every arm goes through PushService's navigator and its tap, as the app does.
// The arms are rev22's probe's (NESTED, CONTROL), plus the new backend's push, a push for the same
// conversation, a dialog over a room, and an older page landing after another room took the window.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _a = '+966552160050', _b = '+966552160054';
const String _chatA = '966552160050_966552160053', _chatB = '966552160053_966552160054';

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

/// A store whose every window is a controller the test feeds, newest message first as the stores
/// hand them; [live] holds each conversation's newest window, and [seed] what a window opens with
/// (J7's snapshot, a Firestore query's first result). What the room asks is recorded in [said]. [threads] answers a push that names no sender
/// (the new backend's: J3); [cursors] and [pages] hold an older page's anchor, and the page, until the test lets
/// them go.
class _Rooms implements ChatStore {
  final Map<String, StreamController<List<ChatMessageModel>>> live = <String, StreamController<List<ChatMessageModel>>>{};
  final List<String> said = <String>[];
  final Map<String, ChatThreadModel> threads = <String, ChatThreadModel>{};
  final Map<String, Completer<PageCursor?>> cursors = <String, Completer<PageCursor?>>{};
  final Map<String, Completer<List<ChatMessageModel>>> pages = <String, Completer<List<ChatMessageModel>>>{};
  final Map<String, List<ChatMessageModel>> seed = <String, List<ChatMessageModel>>{};

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    said.add('watch $chatId');
    final StreamController<List<ChatMessageModel>> c =
        StreamController<List<ChatMessageModel>>(onCancel: () => said.add('cancel $chatId'));
    live[chatId] = c;
    final List<ChatMessageModel>? first = seed[chatId];
    if (first != null) c.add(first);
    return c.stream;
  }

  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) {
    said.add('cursor $chatId $messageId');
    return (cursors[chatId] = Completer<PageCursor?>()).future;
  }

  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages(
      {required String chatId, required PageCursor before, required String myPhone}) async {
    said.add('older $chatId');
    final List<ChatMessageModel> items = await (pages[chatId] = Completer<List<ChatMessageModel>>()).future;
    return ChatPage<ChatMessageModel>(items: items, cursor: null, hasMore: true);
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async => said.add('markRead $chatId');
  @override
  Future<void> sendMessage(
          {required String chatId,
          required String senderPhone,
          required String recipientPhone,
          required String text,
          String uploadId = ''}) async =>
      said.add('send $chatId to $recipientPhone: $text');
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    said.add('thread $chatId');
    return threads[chatId];
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);

  int count(String line) => said.where((String s) => s == line).length;
}

ChatMessageModel _m(String id, String from, String text, int minute) =>
    ChatMessageModel(id: id, senderPhone: from, text: text, sentAt: DateTime.utc(2026, 10, 29, 10, minute));

/// A chat push that names its sender (the Firebase backend's shape): the conversation, its sender's phone and name, and the
/// type a message's push says, `newMessage` (a notice about a conversation names it too, and is not a message).
RemoteMessage _push(String chatId, String sender, String name) => RemoteMessage(data: <String, dynamic>{
      'type': 'newMessage', 'targetType': 'chat', 'targetId': chatId, 'senderPhone': sender, 'senderName': name,
    });

Future<void> _pump(WidgetTester tester, ChatCubit chat) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>(create: (_) => _Inbox()),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: const Scaffold(body: SizedBox())),
    ),
  ));
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Room A opened as a profile's «مراسلة» opens it, and its first message drawn.
Future<void> _openA(WidgetTester tester, ChatCubit chat, _Rooms rooms) async {
  unawaited(PushService.instance.navigatorKey.currentState!.push(MaterialPageRoute<void>(
    builder: (_) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: const ChatRoomPage(chatId: _chatA, myPhone: _me, otherPhone: _a, otherName: 'الطرف أ'),
    ),
  )));
  await _settle(tester);
  rooms.live[_chatA]!.add(<ChatMessageModel>[_m('a1', _a, 'رسالة أولى من أ', 1)]);
  await _settle(tester);
  expect(find.text('رسالة أولى من أ'), findsOneWidget, reason: "A's first message drawn, or this proves nothing");
}

/// What the room for [chatId] draws of [text] — on screen or under another room.
int _drawnIn(String chatId, String text) => find
    .descendant(
      of: find.byWidgetPredicate((Widget w) => w is ChatRoomPage && w.chatId == chatId, skipOffstage: false),
      matching: find.text(text, skipOffstage: false),
    )
    .evaluate()
    .length;

int _rooms() => find.byType(ChatRoomPage, skipOffstage: false).evaluate().length;

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    PushService.instance.phoneForTesting = _me;
  });
  tearDown(() => PushService.instance.phoneForTesting = '');

  testWidgets(
      "NESTED, A PUSH THAT NAMES ITS SENDER: room B opened over room A, then left — A draws A, never B, is live again, "
      "and is marked read on A's messages only", (WidgetTester tester) async {
    final _Rooms rooms = _Rooms();
    final ChatCubit chat = ChatCubit(store: rooms);
    addTearDown(chat.close);
    await _pump(tester, chat);
    await _openA(tester, chat, rooms);

    PushService.instance.tapForTesting(_push(_chatB, _b, 'الطرف ب'));
    await _settle(tester);
    expect(_rooms(), 2, reason: 'B opened over A, or this proves nothing');
    final int marksOfA = rooms.count('markRead $_chatA');
    rooms.live[_chatB]!.add(<ChatMessageModel>[_m('b1', _b, 'رسالة من ب', 2)]);
    await _settle(tester);
    expect(<Object?>[_drawnIn(_chatB, 'رسالة من ب'), _drawnIn(_chatA, 'رسالة من ب')], <Object?>[1, 0],
        reason: "B's message is drawn in B and not in A, under it");
    expect(rooms.count('markRead $_chatA'), marksOfA, reason: "B's message marks B read, never A");

    rooms.seed[_chatA] = <ChatMessageModel>[_m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1)];
    PushService.instance.navigatorKey.currentState!.pop();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump(const Duration(milliseconds: 50));
    expect(<Object?>[_rooms(), _drawnIn(_chatA, 'رسالة ثانية من أ'), _drawnIn(_chatB, 'رسالة ثانية من أ')],
        <Object?>[2, 1, 0],
        reason: "while B is on its way out, A has watched again and draws its window — and B draws none of it");
    await _settle(tester);
    expect(_rooms(), 1, reason: 'back on A, or this proves nothing');
    expect(rooms.count('watch $_chatA'), 2, reason: 'A watches its conversation again: one fresh window');
    expect(rooms.live[_chatB]!.hasListener, isFalse, reason: "B's window is let go");

    rooms.live[_chatA]!.add(<ChatMessageModel>[
      _m('a3', _a, 'رسالة ثالثة من أ', 4), _m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1),
    ]);
    await _settle(tester);
    await tester.enterText(find.byType(TextField), 'ردي');
    await tester.pump();
    await tester.tap(find.byIcon(Icons.send));
    await _settle(tester);

    expect(<Object?>[
      find.text('رسالة من ب').evaluate().length,
      find.text('رسالة أولى من أ').evaluate().length,
      find.text('رسالة ثانية من أ').evaluate().length,
      find.text('رسالة ثالثة من أ').evaluate().length,
      rooms.live[_chatA]!.hasListener,
    ], <Object?>[0, 1, 1, 1, isTrue], reason: "A draws A's conversation, live — none of B's");
    expect(rooms.said, contains('send $_chatA to $_a: ردي'));
    expect(rooms.count('markRead $_chatA'), marksOfA + 2,
        reason: "A's own arrivals mark A read, one write each: the one under B, seen on return, and the live one");
  });

  testWidgets(
      "NESTED, THE NEW BACKEND'S PUSH (no sender: J3, then the room): room B over room A, left — A draws A and is live",
      (WidgetTester tester) async {
    final _Rooms rooms = _Rooms()
      ..threads[_chatB] = ChatThreadModel(
        id: _chatB,
        participants: const <String>[_me, _b],
        participantNames: const <String, String>{_b: 'الطرف ب'},
        lastMessageText: 'رسالة من ب',
        lastMessageAt: DateTime.utc(2026, 10, 29, 10, 2),
        lastMessageSender: _b,
        unread: const <String, int>{_me: 1},
      );
    final ChatCubit chat = ChatCubit(store: rooms);
    addTearDown(chat.close);
    await _pump(tester, chat);
    await _openA(tester, chat, rooms);

    PushService.instance.tapForTesting(const RemoteMessage(
        data: <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': _chatB}));
    await _settle(tester);
    expect(<Object?>[rooms.said.contains('thread $_chatB'), _rooms()], <Object?>[true, 2],
        reason: 'B read by its id and opened over A, or this proves nothing');
    rooms.live[_chatB]!.add(<ChatMessageModel>[_m('b1', _b, 'رسالة من ب', 2)]);
    await _settle(tester);
    expect(_drawnIn(_chatA, 'رسالة من ب'), 0);

    PushService.instance.navigatorKey.currentState!.pop();
    await _settle(tester);
    rooms.live[_chatA]!.add(<ChatMessageModel>[_m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1)]);
    await _settle(tester);
    expect(<Object?>[
      find.text('رسالة من ب').evaluate().length,
      find.text('رسالة ثانية من أ').evaluate().length,
    ], <Object?>[0, 1]);
  });

  testWidgets(
      'THE SAME CONVERSATION pushed over itself: only the room on top marks it read; left, the room beneath is live '
      '— the one over it, disposed after, does not let its window go', (WidgetTester tester) async {
    final _Rooms rooms = _Rooms();
    final ChatCubit chat = ChatCubit(store: rooms);
    addTearDown(chat.close);
    await _pump(tester, chat);
    await _openA(tester, chat, rooms);

    PushService.instance.tapForTesting(_push(_chatA, _a, 'الطرف أ'));
    await _settle(tester);
    expect(_rooms(), 2, reason: 'A opened over A, or this proves nothing');
    final int marks = rooms.count('markRead $_chatA');
    rooms.live[_chatA]!.add(<ChatMessageModel>[_m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1)]);
    await _settle(tester);
    expect(rooms.count('markRead $_chatA'), marks + 1, reason: 'one arrival, one write: the room on top marks it');

    PushService.instance.navigatorKey.currentState!.pop();
    await _settle(tester);
    expect(_rooms(), 1, reason: 'back on the first A, or this proves nothing');
    expect(rooms.live[_chatA]!.hasListener, isTrue,
        reason: "the room beneath watched again before the one over it was disposed, and keeps its window");
    rooms.live[_chatA]!.add(<ChatMessageModel>[
      _m('a3', _a, 'رسالة ثالثة من أ', 4), _m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1),
    ]);
    await _settle(tester);
    expect(find.text('رسالة ثالثة من أ'), findsOneWidget);
  });

  testWidgets('CONTROL: room A alone is live; a dialog closed over it reads nothing again; left, its window is let go',
      (WidgetTester tester) async {
    final _Rooms rooms = _Rooms();
    final ChatCubit chat = ChatCubit(store: rooms);
    addTearDown(chat.close);
    await _pump(tester, chat);
    await _openA(tester, chat, rooms);

    unawaited(showDialog<void>(
        context: PushService.instance.navigatorKey.currentContext!,
        builder: (_) => const AlertDialog(content: Text('حوار'))));
    await _settle(tester);
    expect(find.text('حوار'), findsOneWidget, reason: 'a dialog over A, or this proves nothing');
    PushService.instance.navigatorKey.currentState!.pop();
    await _settle(tester);
    expect(rooms.count('watch $_chatA'), 1, reason: 'A held its window under the dialog: nothing is read again');

    rooms.live[_chatA]!.add(<ChatMessageModel>[_m('a2', _a, 'رسالة ثانية من أ', 3), _m('a1', _a, 'رسالة أولى من أ', 1)]);
    await _settle(tester);
    expect(find.text('رسالة ثانية من أ'), findsOneWidget);

    PushService.instance.navigatorKey.currentState!.pop();
    await _settle(tester);
    expect(<Object?>[_rooms(), rooms.live[_chatA]!.hasListener], <Object?>[0, isFalse],
        reason: 'A left: its window is let go (a Firestore listener bills, J7 holds a connection)');
  });

  group("AN OLDER PAGE OF A, ON ITS WAY WHEN B TOOK THE WINDOW, is not B's", () {
    late _Rooms rooms;
    late ChatCubit chat;
    late Future<void> olderOfA;

    /// Room A attached with one message and its older page asked for, then room B attached with one message.
    /// [cursorFirst]: A's anchor answers before B attaches, so the page itself is what lands after.
    Future<void> aThenB({bool cursorFirst = false}) async {
      rooms = _Rooms();
      chat = ChatCubit(store: rooms);
      addTearDown(chat.close);
      chat.watchRoom(_chatA, myPhone: _me);
      await pumpEventQueue();
      rooms.live[_chatA]!.add(<ChatMessageModel>[_m('a1', _a, 'رسالة أولى من أ', 1)]);
      await pumpEventQueue();
      olderOfA = chat.loadOlder();
      await pumpEventQueue();
      expect(rooms.said.last, 'cursor $_chatA a1', reason: "A's older page on its way, or this proves nothing");
      if (cursorFirst) {
        rooms.cursors[_chatA]!.complete(const PageCursor('a1'));
        await pumpEventQueue();
        expect(rooms.said.last, 'older $_chatA', reason: "A's page itself on its way, or this proves nothing");
      }
      chat.watchRoom(_chatB, myPhone: _me);
      await pumpEventQueue();
      rooms.live[_chatB]!.add(<ChatMessageModel>[_m('b1', _b, 'رسالة من ب', 2)]);
      await pumpEventQueue();
    }

    List<Object?> b() {
      final ChatRoomState room = chat.state as ChatRoomState;
      return <Object?>[room.messages.map((ChatMessageModel m) => m.id).toList(), room.reachedStart, room.error];
    }

    test("B's own older page is asked for while A's is on its way", () async {
      await aThenB();
      unawaited(chat.loadOlder());
      await pumpEventQueue();
      expect(rooms.said.last, 'cursor $_chatB b1');
    });

    test("A's scroll-back reaching its start does not end B's", () async {
      await aThenB();
      rooms.cursors[_chatA]!.complete(null);
      await olderOfA;
      await pumpEventQueue();
      expect(b(), <Object?>[<String>['b1'], false, null]);
    });

    test("A's page joins nothing of B's", () async {
      await aThenB(cursorFirst: true);
      rooms.pages[_chatA]!.complete(<ChatMessageModel>[_m('a0', _a, 'أقدم من أ', 0)]);
      await olderOfA;
      await pumpEventQueue();
      expect(b(), <Object?>[<String>['b1'], false, null]);
    });

    test("A's page failing says nothing in B", () async {
      await aThenB();
      rooms.cursors[_chatA]!.completeError(StateError('offline'));
      await olderOfA;
      await pumpEventQueue();
      expect(b(), <Object?>[<String>['b1'], false, null]);
    });
  });
}
