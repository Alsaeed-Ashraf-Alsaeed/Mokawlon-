// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// UNREAD FIRST, ON THE PHONE (the owner, 14 Nov 2026, first-hand: «chats that has unread messages should be on top and should be
// highlighted»). J1 sends the conversations with a message the reader has not read first (core's myThreads); the cubit keeps that
// order where it moves a row itself: a room left patches its row, read now, into its place among the read; another row patched
// leaves the unread on top; and a conversation read in from outside the list is drawn only where it belongs inside what is loaded,
// in this order.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';

const String _me = 'me';

/// J1 answers [pages] in turn; J3 answers [one]. What is asked is recorded in [said].
class _Store implements ChatStore {
  final List<ChatPage<ChatThreadModel>> pages = <ChatPage<ChatThreadModel>>[];
  final Map<String, ChatThreadModel> one = <String, ChatThreadModel>{};
  final List<String> said = <String>[];

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    said.add('J1');
    return pages.removeAt(0);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    said.add('J3 $chatId');
    return one[chatId];
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      const Stream<List<ChatMessageModel>>.empty();

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A general conversation with its other party, its last message at 10:[minute], and [unread] messages the reader has not read.
ChatThreadModel _row(String id, {required int minute, int unread = 0}) => ChatThreadModel(
      id: id,
      participants: <String>[_me, 'o-$id'],
      participantNames: <String, String>{'o-$id': 'طرف $id'},
      lastMessageText: 'رسالة',
      lastMessageAt: DateTime.utc(2026, 11, 14, 10, minute),
      lastMessageSender: 'o-$id',
      unread: <String, int>{_me: unread},
    );

ChatPage<ChatThreadModel> _page(List<ChatThreadModel> rows, {bool more = false}) =>
    ChatPage<ChatThreadModel>(items: rows, cursor: more ? const PageCursor('next') : null, hasMore: more);

List<String> _listed(ChatCubit chat) => (chat.state as ChatThreadsState).threads.map((ChatThreadModel t) => t.id).toList();

Future<ChatCubit> _loaded(_Store store) async {
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  await chat.loadThreads(_me, reset: true, force: true);
  return chat;
}

void main() {
  test('a room left: its row, read now, goes among the read by its time; a read row patched leaves the unread on top', () async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row('u', minute: 1, unread: 3), _row('r1', minute: 9), _row('r2', minute: 3)]));
    final ChatCubit chat = await _loaded(store);
    expect(_listed(chat), <String>['u', 'r1', 'r2'], reason: 'CONTROL: J1\'s order, the unread first however old');

    chat.patchThreadAfterRoom(chatId: 'r1', myPhone: _me);
    expect(_listed(chat), <String>['u', 'r1', 'r2'], reason: 'a read row patched: the unread stays on top');

    chat.patchThreadAfterRoom(chatId: 'u', myPhone: _me);
    expect(_listed(chat), <String>['r1', 'r2', 'u'], reason: 'read now, among the read by its time: the oldest, so last');
    expect(store.said, <String>['J1'], reason: 'the patches read nothing');
  });

  test('a conversation read in from outside the list: a read one is drawn after every unread one, so not into a page that ended '
      'among the unread, and into the whole list at its place', () async {
    for (final bool more in <bool>[true, false]) {
      final _Store store = _Store()
        ..pages.add(_page(<ChatThreadModel>[_row('u1', minute: 20, unread: 1), _row('u2', minute: 5, unread: 2)], more: more));
      // Read (its room was just left), and newer than every row listed.
      store.one['x'] = _row('x', minute: 30);
      final ChatCubit chat = await _loaded(store);
      expect(_listed(chat), <String>['u1', 'u2'], reason: 'CONTROL: the page as J1 sent it');

      chat.leaveRoom(0, chatId: 'x', otherParty: 'o-x');
      await pumpEventQueue();
      expect(store.said, contains('J3 x'), reason: 'CONTROL: it was read in');
      expect(_listed(chat), more ? <String>['u1', 'u2'] : <String>['u1', 'u2', 'x'],
          reason: more ? 'the page ended among the unread: a read one is on a page not loaded yet' : 'the whole list: after the unread');
    }
  });
}
