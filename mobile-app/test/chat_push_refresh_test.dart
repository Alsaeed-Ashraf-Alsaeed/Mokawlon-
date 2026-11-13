// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PUSH ABOUT A CONVERSATION, HEARD WHILE THE APP IS OPEN, READS THE LIST AGAIN (owner, 12 Nov 2026: «you have to use FCM to
// update everything because now messages are not updated when someone sends a message»). The list was read when it was shown
// and kept for five minutes (ChatCubit.threadsTtl), so a message that came while it was on screen, or a return to the tab soon
// after, showed the list from before it. A chat push now names its conversation (ChatNudge) and the list's first page is read
// again, replacing what is drawn without emptying it first. The open room's half is in test/chat_api_test.dart.
import 'dart:async';
import 'dart:math' show min;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/push/push_service.dart';

/// J1 as a test serves it: one page per read, the last page again after the list runs out; [fail] makes a read fail.
class _Store implements ChatStore {
  _Store(this.pages);

  final List<List<ChatThreadModel>> pages;
  int reads = 0;
  bool fail = false;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    reads++;
    if (fail) throw StateError('offline');
    return ChatPage<ChatThreadModel>(items: pages[min(reads - 1, pages.length - 1)], cursor: null, hasMore: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ChatThreadModel _thread(String id, String last) => ChatThreadModel(
      id: id,
      participants: const <String>['+966500000001', '+966500000002'],
      participantNames: const <String, String>{'+966500000002': 'elsaid contractor'},
      lastMessageText: last,
      lastMessageAt: DateTime.utc(2026, 11, 12, 12, 30),
      lastMessageSender: '+966500000002',
      unread: const <String, int>{'+966500000001': 1},
    );

void main() {
  // The push door reads the navigator's key, which needs the binding even in a test with no widget.
  TestWidgetsFlutterBinding.ensureInitialized();
  const String me = '+966500000001';

  group('THE LIST', () {
    late _Store store;
    late ChatCubit cubit;
    late List<ChatStates> states;
    late StreamSubscription<ChatStates> sub;

    setUp(() {
      store = _Store(<List<ChatThreadModel>>[
        <ChatThreadModel>[_thread('c1', 'before')],
        <ChatThreadModel>[_thread('c1', 'push test'), _thread('c2', 'older')],
      ]);
      cubit = ChatCubit(store: store);
      states = <ChatStates>[];
      sub = cubit.stream.listen(states.add);
    });

    tearDown(() async {
      await sub.cancel();
      await cubit.close();
    });

    test('a push about a conversation reads the first page again, and it replaces the list without emptying it first', () async {
      await cubit.loadThreads(me, reset: true);
      expect(store.reads, 1);
      states.clear();
      ChatNudge.conversation('c1');
      await pumpEventQueue();
      expect(store.reads, 2, reason: 'read again, at once');
      final List<ChatThreadsState> drawn = states.whereType<ChatThreadsState>().toList();
      expect(drawn, isNotEmpty);
      expect(drawn.any((ChatThreadsState s) => s.threads.isEmpty || s.loading), isFalse, reason: 'the list on screen never flashes empty');
      expect(drawn.last.threads.map((ChatThreadModel t) => t.lastMessageText), <String>['push test', 'older']);
    });

    test('and a return to the tab right after is served that read from memory, not the list from before the push', () async {
      await cubit.loadThreads(me, reset: true);
      ChatNudge.conversation('c1');
      await pumpEventQueue();
      states.clear();
      await cubit.loadThreads(me, reset: true);
      expect(store.reads, 2, reason: 'served from memory, which is the read the push made');
      expect(states.whereType<ChatThreadsState>().last.threads.first.lastMessageText, 'push test');
    });

    test('the list listens for pushes while it is open, and a closed list stops listening', () async {
      final int open = ChatNudge.listening;
      final ChatCubit other = ChatCubit(store: _Store(<List<ChatThreadModel>>[<ChatThreadModel>[]]));
      expect(ChatNudge.listening, open + 1);
      await other.close();
      expect(ChatNudge.listening, open, reason: 'nothing is kept for the life of the app');
    });

    test('nothing is read before a list was ever asked for', () async {
      ChatNudge.conversation('c1');
      await pumpEventQueue();
      expect(store.reads, 0);
    });

    test('a read that fails leaves the list as it was, with no error drawn over it', () async {
      await cubit.loadThreads(me, reset: true);
      store.fail = true;
      states.clear();
      ChatNudge.conversation('c1');
      await pumpEventQueue();
      expect(store.reads, 2);
      expect(states.whereType<ChatThreadsState>().any((ChatThreadsState s) => s.error != null || s.threads.isEmpty), isFalse);
    });
  });

  test('THE PUSH: a chat push heard while the app is open names its conversation, once; a push about anything else names none',
      () async {
    final List<String> named = <String>[];
    final StreamSubscription<String> sub = ChatNudge.stream.listen(named.add);
    PushService.instance.foregroundForTesting(
        const RemoteMessage(data: <String, dynamic>{'targetType': 'chat', 'targetId': '01a1cf1f-65aa-73af-96c5-d533f060a4b7'}));
    PushService.instance.foregroundForTesting(const RemoteMessage(data: <String, dynamic>{'targetType': 'property', 'targetId': 'p1'}));
    PushService.instance.foregroundForTesting(const RemoteMessage(data: <String, dynamic>{'targetType': 'chat', 'targetId': '  '}));
    await pumpEventQueue();
    expect(named, <String>['01a1cf1f-65aa-73af-96c5-d533f060a4b7']);
    await sub.cancel();
  });
}
