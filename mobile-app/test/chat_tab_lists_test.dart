// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE LIST PER TAB (PLAN §10.1; the owner, 13 Nov 2026: «top two tabs closed and opened», the people tab ~18:38; 14 Nov: three top
// tabs, «نشطة» «مكتملة» «مغلقة», each a chat's own closedAs). The cubit keeps a
// list per tab (a top tab and a chip): its rows, its cursor (moved only by its own answers), whether it ended, what is out and
// what failed, its five minutes, and a stale flag of its own. These hold that: no tab's rows or cursor reach another; an answer
// overtaken by a later read is dropped; a failed read from the top keeps the place the list was at; a room's patch reaches every
// tab that holds the conversation; a conversation read on its own (J3) is drawn only in the tabs its state and chip match; a
// listing that closed while its room was open marks both states stale, and a deal made while it was open moves the chat to
// «مكتملة», not «مغلقة»; the server's block list moving makes every tab stale.
// The bucket: ChatTabKind.of, the server's complement rule (PLAN §19.2).
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _me = 'me', _other = 'acct-a';

/// J1 by tab and cursor: [pages] answers `state/kind@cursor` (the rows captured when it is asked) with the next cursor; [said]
/// is each ask; [hold] keeps the next ask out; [fail] fails every ask; J3 answers [one].
class _Store implements ChatStore {
  final Map<String, (List<ChatThreadModel>, String?)> pages = <String, (List<ChatThreadModel>, String?)>{};
  final List<String> said = <String>[];
  final Map<String, ChatThreadModel?> one = <String, ChatThreadModel?>{};
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];
  Completer<void>? hold;
  bool fail = false;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads(
      {required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    final String k = '${state?.wire ?? '-'}/${kind?.wire ?? 'all'}@${cursor?.token ?? 'top'}';
    said.add(k);
    final bool failing = fail;
    final (List<ChatThreadModel>, String?) page = pages[k] ?? (const <ChatThreadModel>[], null);
    final List<ChatThreadModel> rows = List<ChatThreadModel>.of(page.$1);
    final Completer<void>? held = hold;
    hold = null;
    if (held != null) await held.future;
    if (failing) throw StateError('offline');
    return ChatPage<ChatThreadModel>(items: rows, cursor: page.$2 == null ? null : PageCursor(page.$2!), hasMore: page.$2 != null);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    said.add('J3 $chatId');
    return one[chatId];
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    windows.add(c);
    return c.stream;
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Blocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

ChatThreadModel _t(String id, {String kind = '', String closedAs = '', int minute = 0, String text = 'رسالة', int unread = 0}) =>
    ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: const <String, String>{_other: 'الطرف'},
      lastMessageText: '$text $id',
      lastMessageAt: DateTime.utc(2026, 11, 13, 10, minute),
      lastMessageSender: _other,
      unread: <String, int>{_me: unread},
      advertKind: kind,
      advertId: kind.isEmpty ? '' : 'ad-$id',
      closedAs: closedAs,
      closedAt: closedAs.isEmpty ? null : DateTime.utc(2026, 11, 13, 9),
    );

const ChatTab _openAll = ChatTab.openAll;
const ChatTab _openProperty = ChatTab(ChatTabState.open, ChatTabKind.property);
const ChatTab _openPeople = ChatTab(ChatTabState.open, ChatTabKind.people);
const ChatTab _closedAll = ChatTab(ChatTabState.closed, ChatTabKind.all);
const ChatTab _closedProperty = ChatTab(ChatTabState.closed, ChatTabKind.property);
const ChatTab _agreedAll = ChatTab(ChatTabState.agreed, ChatTabKind.all);
const ChatTab _agreedListing = ChatTab(ChatTabState.agreed, ChatTabKind.listing);

List<String> _ids(ChatCubit chat, ChatTab tab) =>
    (chat.listShown?.viewOf(tab).threads ?? const <ChatThreadModel>[]).map((ChatThreadModel t) => t.id).toList();

void main() {
  late _Store store;
  late ChatCubit chat;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.remoteForTesting = _Blocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    // The counts: read, never asked of a server here.
    ChatUnread.shared = ChatUnread(() async => 0);
    store = _Store();
    chat = ChatCubit(store: store);
  });
  tearDown(() async {
    await chat.close();
    for (final StreamController<List<ChatMessageModel>> c in store.windows) {
      await c.close();
    }
    ChatUnread.shared = null;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
  });

  group('THE BUCKET', () {
    test('a property, a good and a project under their own chips; ANYTHING else under «الأشخاص», as the server\'s complement '
        'rule puts it: the general chat (\'\'), a sponsored ad\'s, a kind this build does not know, a near miss', () {
      expect(<String, ChatTabKind>{
        for (final String wire in <String>['property', 'listing', 'request', '', 'sponsoredAd', 'something_new', 'Property', ' property'])
          wire: ChatTabKind.of(wire),
      }, <String, ChatTabKind>{
        'property': ChatTabKind.property,
        'listing': ChatTabKind.listing,
        'request': ChatTabKind.request,
        '': ChatTabKind.people,
        'sponsoredAd': ChatTabKind.people,
        'something_new': ChatTabKind.people,
        'Property': ChatTabKind.people,
        ' property': ChatTabKind.people,
      });
      expect(ChatTabKind.values.where((ChatTabKind k) => k != ChatTabKind.all).map((ChatTabKind k) => ChatTabKind.of(k.wire)).toList(),
          <ChatTabKind>[ChatTabKind.property, ChatTabKind.request, ChatTabKind.listing, ChatTabKind.people],
          reason: 'no wire value is «الكل»');
    });

    test('a thread is listed under its own top tab: «الكل» and its own chip, nothing else', () {
      final ChatThreadModel closed = _t('k', kind: 'property', closedAs: ChatThreadModel.readOnly);
      final ChatThreadModel agreed = _t('d', kind: 'listing', closedAs: ChatThreadModel.agreed);
      final ChatThreadModel people = _t('g', kind: 'sponsoredAd');
      expect(<ChatTab>[for (final ChatTabState s in ChatTabState.values) for (final ChatTabKind k in s.kinds) if (closed.listedUnder(ChatTab(s, k))) ChatTab(s, k)],
          <ChatTab>[_closedAll, _closedProperty]);
      // The two who agreed: «مكتملة», never «مغلقة» (the owner, 14 Nov 2026).
      expect(<ChatTab>[for (final ChatTabState s in ChatTabState.values) for (final ChatTabKind k in s.kinds) if (agreed.listedUnder(ChatTab(s, k))) ChatTab(s, k)],
          <ChatTab>[_agreedAll, _agreedListing]);
      expect(<ChatTab>[for (final ChatTabState s in ChatTabState.values) for (final ChatTabKind k in s.kinds) if (people.listedUnder(ChatTab(s, k))) ChatTab(s, k)],
          <ChatTab>[_openAll, _openPeople]);
    });
  });

  group('PER TAB', () {
    test('each tab its own rows and its own cursor: a next page asks with the tab\'s cursor, for that tab, and lands there alone',
        () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('a1', minute: 9), _t('a2', minute: 8)], 'A2')
        ..['open/all@A2'] = (<ChatThreadModel>[_t('a3', minute: 7)], null)
        ..['open/property@top'] = (<ChatThreadModel>[_t('p1', kind: 'property', minute: 9)], 'P1')
        ..['open/property@P1'] = (<ChatThreadModel>[_t('p2', kind: 'property', minute: 6)], null);
      await chat.openTab(_me, _openAll);
      await chat.openTab(_me, _openProperty);
      // «العقارات» goes on while «الكل» still holds a cursor of its own: a cursor shared between tabs would be taken here (the
      // first round's survivor read «الكل» first, which spent its cursor, and the shared one fell back to the right one).
      await chat.loadThreads(_me, tab: _openProperty);
      await chat.loadThreads(_me, tab: _openAll);
      expect(store.said, <String>['open/all@top', 'open/property@top', 'open/property@P1', 'open/all@A2']);
      expect(<List<String>>[_ids(chat, _openAll), _ids(chat, _openProperty)], <List<String>>[
        <String>['a1', 'a2', 'a3'],
        <String>['p1', 'p2'],
      ]);
      expect(<bool>[chat.listShown!.viewOf(_openAll).completed, chat.listShown!.viewOf(_openProperty).completed], <bool>[true, true]);
    });

    test('AN ANSWER OVERTAKEN is dropped: a quiet read held out while a pull reads the newer list, then let go, leaves the newer list',
        () async {
      store.pages['open/all@top'] = (<ChatThreadModel>[_t('old')], null);
      await chat.openTab(_me, _openAll);
      store.hold = Completer<void>();
      final Completer<void> quiet = store.hold!;
      final Future<void> push = chat.readTabAgain(_me, _openAll);
      await pumpEventQueue();
      store.pages['open/all@top'] = (<ChatThreadModel>[_t('new')], null);
      await chat.refreshTab(_me, _openAll);
      expect(_ids(chat, _openAll), <String>['new'], reason: 'CONTROL: the pull landed');
      expect(store.said, <String>['open/all@top', 'open/all@top', 'open/all@top'], reason: 'CONTROL: two reads were out at once');
      quiet.complete();
      await push;
      await pumpEventQueue();
      expect(_ids(chat, _openAll), <String>['new'], reason: 'the older answer is dropped');
    });

    test('A FAILED READ FROM THE TOP keeps the place: after two pages, a refresh that fails, the next page asks with the second '
        'page\'s cursor, and the rows stay', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('a1', minute: 9)], 'C1')
        ..['open/all@C1'] = (<ChatThreadModel>[_t('a2', minute: 8)], 'C2')
        ..['open/all@C2'] = (<ChatThreadModel>[_t('a3', minute: 7)], null);
      await chat.openTab(_me, _openAll);
      await chat.loadThreads(_me, tab: _openAll);
      store.fail = true;
      await chat.refreshTab(_me, _openAll);
      expect(<Object?>[_ids(chat, _openAll), chat.listShown!.viewOf(_openAll).error != null], <Object?>[<String>['a1', 'a2'], true],
          reason: 'the rows stay, and the failure is said');
      store.fail = false;
      await chat.retryTab(_me, _openAll);
      expect(store.said.last, 'open/all@top', reason: 'the failed read was the first page: its retry reads the first page');
      store.fail = true;
      await chat.readTabAgain(_me, _openAll);
      store.fail = false;
      await chat.loadThreads(_me, tab: _openAll);
      expect(store.said.last, 'open/all@C1', reason: 'the place moved only on the answer that landed: the first page\'s');
    });

    test('a quiet read that fails keeps the rows, the cursor and says nothing; the next page goes on from the place it was', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('a1', minute: 9)], 'C1')
        ..['open/all@C1'] = (<ChatThreadModel>[_t('a2', minute: 8)], 'C2')
        ..['open/all@C2'] = (<ChatThreadModel>[_t('a3', minute: 7)], null);
      await chat.openTab(_me, _openAll);
      await chat.loadThreads(_me, tab: _openAll);
      store.fail = true;
      await chat.readTabAgain(_me, _openAll);
      expect(<Object?>[_ids(chat, _openAll), chat.listShown!.viewOf(_openAll).error], <Object?>[<String>['a1', 'a2'], null]);
      store.fail = false;
      await chat.loadThreads(_me, tab: _openAll);
      expect(<Object>[store.said.last, _ids(chat, _openAll)], <Object>['open/all@C2', <String>['a1', 'a2', 'a3']]);
    });

    test('five minutes per tab: a tab read a moment ago is served from memory, a stale one is read', () async {
      store.pages['open/all@top'] = (<ChatThreadModel>[_t('a1')], null);
      store.pages['open/property@top'] = (<ChatThreadModel>[_t('p1', kind: 'property')], null);
      await chat.openTab(_me, _openAll);
      await chat.openTab(_me, _openProperty);
      await chat.openTab(_me, _openAll);
      expect(store.said, <String>['open/all@top', 'open/property@top'], reason: 'fresh: from memory');
      await chat.readTabAgain(_me, _openAll);
      expect(<bool>[chat.tabStale(_openProperty), chat.tabStale(_openAll)], <bool>[true, false]);
      await chat.openTab(_me, _openProperty);
      expect(store.said.last, 'open/property@top', reason: 'stale: read, inside its five minutes');
      expect(chat.tabStale(_openProperty), isFalse);
    });
  });

  group('PATCHES', () {
    test('a room left patches its conversation in EVERY tab that holds it, and reads nothing', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('c1', kind: 'property', unread: 2)], null)
        ..['open/property@top'] = (<ChatThreadModel>[_t('c1', kind: 'property', unread: 2)], null);
      await chat.openTab(_me, _openAll);
      await chat.openTab(_me, _openProperty);
      final int attachment = chat.watchRoom('c1', myPhone: _me);
      store.windows.last.add(<ChatMessageModel>[ChatMessageModel(id: 'm1', senderPhone: _other, text: 'جديدة', sentAt: DateTime.utc(2026, 11, 13, 11))]);
      await pumpEventQueue();
      chat.leaveRoom(attachment, chatId: 'c1', otherParty: _other);
      await pumpEventQueue();
      for (final ChatTab tab in <ChatTab>[_openAll, _openProperty]) {
        final ChatThreadModel row = chat.listShown!.viewOf(tab).threads.single;
        expect(<Object>[row.lastMessageText, row.unreadFor(_me), row.advertKind], <Object>['جديدة', 0, 'property'], reason: '$tab');
      }
      expect(store.said.where((String s) => s.startsWith('J3')), isEmpty);
    });

    test('a conversation read on its own (J3) as a room is left is drawn only in the tabs its state and chip match', () async {
      for (final String k in <String>['open/all', 'open/property', 'open/people', 'readOnly/all', 'readOnly/property']) {
        store.pages['$k@top'] = (const <ChatThreadModel>[], null);
      }
      for (final ChatTab tab in <ChatTab>[_openAll, _openProperty, _openPeople, _closedAll, _closedProperty]) {
        await chat.openTab(_me, tab);
      }
      store.one['k1'] = _t('k1', kind: 'property', closedAs: ChatThreadModel.readOnly);
      final int a = chat.watchRoom('k1', myPhone: _me);
      chat.leaveRoom(a, chatId: 'k1', otherParty: _other);
      await pumpEventQueue();
      expect(<ChatTab, List<String>>{for (final ChatTab tab in <ChatTab>[_openAll, _openProperty, _openPeople, _closedAll, _closedProperty]) tab: _ids(chat, tab)},
          <ChatTab, List<String>>{
            _openAll: <String>[],
            _openProperty: <String>[],
            _openPeople: <String>[],
            _closedAll: <String>['k1'],
            _closedProperty: <String>['k1'],
          });
      store.one['g1'] = _t('g1', kind: 'sponsoredAd', minute: 5);
      final int b = chat.watchRoom('g1', myPhone: _me);
      chat.leaveRoom(b, chatId: 'g1', otherParty: _other);
      await pumpEventQueue();
      expect(<List<String>>[_ids(chat, _openAll), _ids(chat, _openPeople), _ids(chat, _openProperty), _ids(chat, _closedAll)],
          <List<String>>[<String>['g1'], <String>['g1'], <String>[], <String>['k1']]);
    });

    test('A LISTING THAT CLOSED while its room was open (the room\'s own read of the thread, J3): both states\' tabs are stale, '
        'and the tab shown reads again', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('c1', kind: 'property')], null)
        ..['readOnly/all@top'] = (const <ChatThreadModel>[], null);
      await chat.openTab(_me, _closedAll);
      await chat.openTab(_me, _openAll);
      store.one['c1'] = _t('c1', kind: 'property');
      await chat.thread('c1', myPhone: _me);
      await pumpEventQueue();
      expect(<Object>[store.said.length, chat.tabStale(_closedAll)], <Object>[3, false], reason: 'CONTROL: the same state moves nothing');
      store.pages['open/all@top'] = (const <ChatThreadModel>[], null);
      store.pages['readOnly/all@top'] = (<ChatThreadModel>[_t('c1', kind: 'property', closedAs: ChatThreadModel.readOnly)], null);
      store.one['c1'] = _t('c1', kind: 'property', closedAs: ChatThreadModel.readOnly);
      await chat.thread('c1', myPhone: _me);
      await pumpEventQueue();
      expect(<Object>[store.said.last, chat.tabStale(_closedAll), _ids(chat, _openAll)], <Object>['open/all@top', true, <String>[]]);
      await chat.openTab(_me, _closedAll);
      expect(<Object>[store.said.last, _ids(chat, _closedAll)], <Object>['readOnly/all@top', <String>['c1']]);
    });

    test('A DEAL MADE while its room was open (J3 says agreed): the chat leaves «نشطة» for «مكتملة», not «مغلقة»; later read-only, '
        'it leaves «مكتملة» for «مغلقة»', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('d1', kind: 'listing')], null)
        ..['agreed/all@top'] = (const <ChatThreadModel>[], null)
        ..['readOnly/all@top'] = (const <ChatThreadModel>[], null);
      await chat.openTab(_me, _agreedAll);
      await chat.openTab(_me, _closedAll);
      await chat.openTab(_me, _openAll);
      expect(_ids(chat, _openAll), <String>['d1'], reason: 'CONTROL: listed under «نشطة»');
      // The deal: J3 reads it agreed; the server lists it under «مكتملة» now.
      store.pages['open/all@top'] = (const <ChatThreadModel>[], null);
      store.pages['agreed/all@top'] = (<ChatThreadModel>[_t('d1', kind: 'listing', closedAs: ChatThreadModel.agreed)], null);
      store.one['d1'] = _t('d1', kind: 'listing', closedAs: ChatThreadModel.agreed);
      await chat.thread('d1', myPhone: _me);
      await pumpEventQueue();
      expect(<Object>[_ids(chat, _openAll), chat.tabStale(_agreedAll)], <Object>[<String>[], true]);
      await chat.openTab(_me, _agreedAll);
      expect(<Object>[store.said.last, _ids(chat, _agreedAll)], <Object>['agreed/all@top', <String>['d1']]);
      await chat.openTab(_me, _closedAll);
      expect(_ids(chat, _closedAll), <String>[], reason: 'the two who agreed are never under «مغلقة»');
      // Then read-only (the deal undone while the good stays closed): from «مكتملة» to «مغلقة».
      store.pages['agreed/all@top'] = (const <ChatThreadModel>[], null);
      store.pages['readOnly/all@top'] = (<ChatThreadModel>[_t('d1', kind: 'listing', closedAs: ChatThreadModel.readOnly)], null);
      store.one['d1'] = _t('d1', kind: 'listing', closedAs: ChatThreadModel.readOnly);
      await chat.openTab(_me, _agreedAll);
      await chat.thread('d1', myPhone: _me);
      await pumpEventQueue();
      expect(<Object>[_ids(chat, _agreedAll), chat.tabStale(_closedAll)], <Object>[<String>[], true]);
      await chat.openTab(_me, _closedAll);
      expect(_ids(chat, _closedAll), <String>['d1']);
    });

    test('THE SERVER\'S BLOCK LIST MOVED: every tab is stale, and the tab shown is read again now', () async {
      store.pages
        ..['open/all@top'] = (<ChatThreadModel>[_t('a1')], null)
        ..['open/property@top'] = (<ChatThreadModel>[_t('p1', kind: 'property')], null);
      await chat.openTab(_me, _openProperty);
      await chat.openTab(_me, _openAll);
      // An account the API names (a uuid): the block list holds nothing else.
      await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000f1', ownerPhone: _me, name: 'x');
      await pumpEventQueue();
      expect(<Object>[store.said, chat.tabStale(_openProperty)],
          <Object>[<String>['open/property@top', 'open/all@top', 'open/all@top'], true]);
    });
  });

  group('THE STATE', () {
    test('ChatThreadsState draws the tab shown, and each tab asked for', () async {
      store.pages['open/all@top'] = (<ChatThreadModel>[_t('a1')], null);
      await chat.openTab(_me, _openAll);
      final ChatThreadsState s = chat.state as ChatThreadsState;
      expect(<Object>[s.tab, s.threads.map((ChatThreadModel t) => t.id).toList(), s.viewOf(_closedAll).asked], <Object>[_openAll, <String>['a1'], false]);
    });
  });
}
