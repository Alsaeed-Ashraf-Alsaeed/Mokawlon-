// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NEWEST FIRST, ON THE PHONE (the owner, 18 Nov 2026, first-hand: «everything as it but sort the latest first», which replaced
// the unread-first order of 14 Nov). J1 sends one list, the newest first (core's myThreads); the cubit keeps that order where it
// moves a row itself: a room left patches its row in place, an unread row is never lifted above a newer read one, and a
// conversation read in from outside the list is drawn only where it belongs inside what is loaded. The unread highlight is
// chat_card_test.dart's.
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
  test('one list, the newest first: an unread row is not lifted, and a room left moves nothing', () async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row('r1', minute: 9), _row('u', minute: 5, unread: 3), _row('r2', minute: 3)]));
    final ChatCubit chat = await _loaded(store);
    expect(_listed(chat), <String>['r1', 'u', 'r2'], reason: 'CONTROL: J1\'s order, newest first');

    chat.patchThreadAfterRoom(chatId: 'r1', myPhone: _me);
    expect(_listed(chat), <String>['r1', 'u', 'r2'], reason: 'a read row patched: the older unread one is not lifted over it');

    chat.patchThreadAfterRoom(chatId: 'u', myPhone: _me);
    expect(_listed(chat), <String>['r1', 'u', 'r2'], reason: 'read now: it keeps its place by its time');
    expect(store.said, <String>['J1'], reason: 'the patches read nothing');
  });

  test('a conversation read in from outside the list is drawn at its place by time, unread or not, and not past a page not loaded',
      () async {
    for (final bool more in <bool>[true, false]) {
      for (final int unread in <int>[0, 2]) {
        final _Store store = _Store()
          ..pages.add(_page(<ChatThreadModel>[_row('a', minute: 20, unread: 1), _row('b', minute: 5)], more: more));
        store.one['new'] = _row('new', minute: 30, unread: unread);
        store.one['old'] = _row('old', minute: 1, unread: unread);
        final ChatCubit chat = await _loaded(store);
        expect(_listed(chat), <String>['a', 'b'], reason: 'CONTROL: the page as J1 sent it');

        chat.leaveRoom(0, chatId: 'new', otherParty: 'o-new');
        await pumpEventQueue();
        chat.leaveRoom(0, chatId: 'old', otherParty: 'o-old');
        await pumpEventQueue();
        expect(store.said, containsAll(<String>['J3 new', 'J3 old']), reason: 'CONTROL: both were read in');
        expect(_listed(chat), more ? <String>['new', 'a', 'b'] : <String>['new', 'a', 'b', 'old'],
            reason: 'more=$more unread=$unread: the newest on top; an older one only once the list is whole');
      }
    }
  });
}
