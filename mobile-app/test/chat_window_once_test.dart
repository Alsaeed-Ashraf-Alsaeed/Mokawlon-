// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OPEN ROOM DRAWS EACH MESSAGE ONCE (13 Nov 2026, found by phone while testing the room's return from the background).
// The store hands the cubit a window over the newest messages, newest first, and the cubit moves what falls out of it into
// the scroll-back buffer above it. A message older than the whole window can start a new window: two people write a chat's
// first messages at once, and the other's comes after mine was answered. That was read as the window having slid past all
// it held, so the messages still in it went to the buffer too, and the transcript was drawn twice.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _a = '+966552160050';
const String _chat = '966552160050_966552160053';

/// Message [n]'s id: time-ordered, as the server's uuidv7 ids are, so a larger [n] is a later message.
String _id(int n) => '01a0c1d2-0000-7000-8000-${n.toString().padLeft(12, '0')}';

ChatMessageModel _msg(int n) =>
    ChatMessageModel(id: _id(n), senderPhone: n.isEven ? _me : _a, text: 'رسالة $n', sentAt: DateTime.utc(2026, 11, 13, 10, n));

/// One live window the test feeds, newest first as the store hands it; an older page answers [older], and is the last one.
class _Window implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>();
  List<ChatMessageModel> older = const <ChatMessageModel>[];

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) async => PageCursor(messageId);

  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages(
          {required String chatId, required PageCursor before, required String myPhone}) async =>
      ChatPage<ChatMessageModel>(items: older, cursor: null, hasMore: false);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _Window store;
  late ChatCubit chat;

  setUp(() {
    store = _Window();
    chat = ChatCubit(store: store);
    chat.watchRoom(_chat, myPhone: _me);
  });
  tearDown(() async {
    await chat.close();
    await store.live.close();
  });

  /// The store hands on its window: messages [ns], oldest first, handed newest first.
  Future<void> window(List<int> ns) async {
    store.live.add(<ChatMessageModel>[for (final int n in ns.reversed) _msg(n)]);
    await pumpEventQueue();
  }

  /// What the room draws, top to bottom, by message number.
  List<int> drawn() => <int>[
        for (final ChatMessageModel m in (chat.state as ChatRoomState).messages) int.parse(m.id.substring(m.id.length - 12)),
      ];

  test('TWO FIRST MESSAGES AT ONCE: the other\'s, older than mine, comes after mine was answered; each is drawn once, in order',
      () async {
    await window(<int>[2]);
    expect(drawn(), <int>[2], reason: 'CONTROL: mine, answered first');
    await window(<int>[1, 2]);
    expect(drawn(), <int>[1, 2]);
  });

  test('CONTROL: a full window slides on by one; the message it lets go is kept above it, once', () async {
    await window(<int>[for (int n = 1; n <= 25; n++) n]);
    await window(<int>[for (int n = 2; n <= 26; n++) n]);
    expect(drawn(), <int>[for (int n = 1; n <= 26; n++) n]);
  });

  test('CONTROL: a window that slid past all it held (the app away a while) keeps all of it above, once', () async {
    await window(<int>[1, 2]);
    await window(<int>[5, 6]);
    expect(drawn(), <int>[1, 2, 5, 6]);
  });

  test('CONTROL: after an older page, the message the window lets go is drawn between the page and the window', () async {
    await window(<int>[for (int n = 2; n <= 26; n++) n]);
    store.older = <ChatMessageModel>[_msg(1)];
    await chat.loadOlder();
    await window(<int>[for (int n = 3; n <= 27; n++) n]);
    expect(drawn(), <int>[for (int n = 1; n <= 27; n++) n]);
  });

  test('a message the window holds is drawn from the window alone, though an older page already brought it', () async {
    await window(<int>[2, 3]);
    store.older = <ChatMessageModel>[_msg(1)];
    await chat.loadOlder();
    expect(drawn(), <int>[1, 2, 3], reason: 'CONTROL: the older page is drawn above the window');
    await window(<int>[1, 2, 3, 4]);
    expect(drawn(), <int>[1, 2, 3, 4]);
  });
}
