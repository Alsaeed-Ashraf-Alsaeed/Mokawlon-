// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A chat push tapped opens its conversation (P-40). The new backend's push names the conversation
// and nothing else — no phone, no name (push-sender.ts) — so the conversation is read first (J3,
// through the chat's store) and the room opens on the account and name it gives; one the server
// will not open, or a read that fails, opens the inbox. A push that names its sender (the Firebase
// backend's shape, which the app still reads) opens the room on them with nothing read. With nobody signed in,
// the inbox. A message's push says `newMessage`, as both backends send it: since 14 Nov a notice about a conversation names
// it too, and a push is a message by its type (push_opens_target_test holds the notice's path).
import 'dart:convert';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _sender = '+966552160050';
const String _thread = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a1';

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

/// J3, and J7 answering an empty room; every request recorded; J3 refused when [refuse] is set.
class _Server {
  final List<String> said = <String>[];
  String? refuse;

  /// J3 answering a thread that names nobody: no other party.
  bool bare = false;

  ChatApi api() => ChatApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', tokens: MemoryTokenStore(_live()),
        client: MockClient.streaming((http.BaseRequest req, _) async {
          said.add('${req.method} ${req.url.path}');
          if (req.url.path.endsWith('/stream')) {
            return http.StreamedResponse(
                Stream<List<int>>.value(utf8.encode('event: snapshot\ndata: {"messages":[]}\n\n')), 200,
                headers: <String, String>{'content-type': 'text/event-stream'});
          }
          if (refuse != null) {
            return http.StreamedResponse(
                Stream<List<int>>.value(utf8.encode(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': refuse}}))), 404,
                headers: _json);
          }
          return http.StreamedResponse(
              Stream<List<int>>.value(utf8.encode(jsonEncode(<String, dynamic>{
                'thread': bare ? <String, dynamic>{'id': _thread} : <String, dynamic>{
                  'id': _thread, 'otherId': _other, 'otherName': 'مقاول التجربة', 'otherImageUrl': '', 'projectSummary': '',
                  'requestId': null, 'lastMessageText': 'مرحبا', 'lastMessageAt': '2026-10-27T09:00:00.000Z',
                  'lastMessageMine': false, 'unread': 1, 'createdAt': '2026-10-26T08:00:00.000Z',
                },
                'messages': <Object>[],
              }))),
              200,
              headers: _json);
        }),
      ));
}

/// A chat store that reads nothing for a conversation by id (as J3 naming no thread, and as the
/// Firebase build's ChatFirestore.thread did), an empty room; every read recorded.
class _PhoneChat implements ChatStore {
  final List<String> read = <String>[];
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    read.add(chatId);
    return null;
  }
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A chat push as the new backend sends it: the conversation's id, and nothing of the sender.
RemoteMessage _apiPush() => const RemoteMessage(
      data: <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': _thread},
      notification: RemoteNotification(title: 'مقاول التجربة', body: 'مرحبا'),
    );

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

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    PushService.instance.phoneForTesting = _me;
  });
  tearDown(() => PushService.instance.phoneForTesting = '');

  testWidgets('ON THE NEW BACKEND the conversation is read by its id, and the room opens on the account and name it gives',
      (WidgetTester tester) async {
    final _Server server = _Server();
    final ChatCubit chat = ChatCubit(store: server.api());
    addTearDown(chat.close);
    await _pump(tester, chat);
    PushService.instance.tapForTesting(_apiPush());
    await _settle(tester);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.myPhone, room.otherPhone, room.otherName], <String>[_thread, _me, _other, 'مقاول التجربة']);
    expect(server.said.first, 'GET /api/v1/chats/$_thread');
  });

  testWidgets('ON THE NEW BACKEND a conversation the server will not open — closed by a block, not the caller\'s — opens the inbox',
      (WidgetTester tester) async {
    final _Server server = _Server()..refuse = 'not_found';
    final ChatCubit chat = ChatCubit(store: server.api());
    addTearDown(chat.close);
    await _pump(tester, chat);
    PushService.instance.tapForTesting(_apiPush());
    await _settle(tester);
    expect(<int>[find.byType(ChatRoomPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
  });

  testWidgets('ON THE NEW BACKEND a thread that names nobody opens no room named nobody: the inbox', (WidgetTester tester) async {
    final _Server server = _Server()..bare = true;
    final ChatCubit chat = ChatCubit(store: server.api());
    addTearDown(chat.close);
    await _pump(tester, chat);
    PushService.instance.tapForTesting(_apiPush());
    await _settle(tester);
    expect(<int>[find.byType(ChatRoomPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
  });

  testWidgets("A PUSH THAT NAMES ITS SENDER (the Firebase backend's shape) opens the room, by phone, with nothing read", (WidgetTester tester) async {
    final _PhoneChat store = _PhoneChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    await _pump(tester, chat);
    PushService.instance.tapForTesting(const RemoteMessage(data: <String, dynamic>{
      'type': 'newMessage', 'targetType': 'chat', 'targetId': '966552160050_966552160053', 'senderPhone': _sender, 'senderName': 'مقاول',
    }));
    await _settle(tester);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<Object?>[room.chatId, room.otherPhone, room.otherName, store.read],
        <Object?>['966552160050_966552160053', _sender, 'مقاول', isEmpty]);
  });

  testWidgets('A push with no sender whose conversation reads as nothing, and anybody\'s with nobody signed in, opens the inbox', (WidgetTester tester) async {
    final _PhoneChat store = _PhoneChat();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    await _pump(tester, chat);
    PushService.instance.tapForTesting(_apiPush());
    await _settle(tester);
    expect(<Object?>[find.byType(NotificationsPage).evaluate().length, find.byType(ChatRoomPage).evaluate().length], <Object?>[1, 0],
        reason: 'a store that reads nothing for a conversation by id');

    final _Server server = _Server();
    final ChatCubit api = ChatCubit(store: server.api());
    addTearDown(api.close);
    await _pump(tester, api);
    PushService.instance.phoneForTesting = '';
    PushService.instance.tapForTesting(_apiPush());
    await _settle(tester);
    expect(server.said, isEmpty, reason: 'nobody signed in: nothing is read');
  });
}
