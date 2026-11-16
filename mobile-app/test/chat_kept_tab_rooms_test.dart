// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The kept chats tab and the rooms opened outside it (P-44). The tab is built once and kept; a room
// opened from a profile, a quote, an advert or a push is pushed over it with the app's one cubit and
// walks back through nothing, so the tab never learnt of it: a conversation begun there stayed off an
// empty tab, and one written in stayed stale on a listed one, until a pull — and the empty tab took no
// pull (dev33). Now every room left brings the tab up to date with its own conversation: its row
// patched from the room where the tab holds it, reading nothing — a room left over another too, its
// newest message carried into its row as the window went back to the room beneath (rev22's F1, on
// P-44's first draft); one row read (J3) where it does not,
// drawn where it sorts among the rows loaded; the first page again where the store reads nothing for
// one row (Firestore's); nothing for a blocked party, a list never asked for, or a closed cubit.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _a = '+966552160050', _b = '+966552160054', _c = '+966552160051';
const String _chatA = '966552160050_966552160053', _chatB = '966552160053_966552160054';
const String _chatC = '966552160051_966552160053';
const String _nameA = 'الطرف أ', _nameB = 'الطرف ب', _nameC = 'الطرف ج';

/// A store whose list answers [pages] in turn — the next one held while [holdPage] is set — and whose
/// one-conversation read answers [one], held while [holdOne] is set, or is refused ([refuseOne]); where it
/// [readsOne] not, as Firestore's, it reads nothing for one and answers null. Each room's window is a controller the test
/// feeds, newest first as the stores hand them. What is asked is recorded in [said].
class _Store implements ChatStore {
  _Store({this.readsOne = true});

  final bool readsOne;
  final List<String> said = <String>[];
  final List<ChatPage<ChatThreadModel>> pages = <ChatPage<ChatThreadModel>>[];
  final Map<String, ChatThreadModel> one = <String, ChatThreadModel>{};
  final Map<String, StreamController<List<ChatMessageModel>>> live = <String, StreamController<List<ChatMessageModel>>>{};
  Completer<void>? holdPage;
  Completer<void>? holdOne;
  bool refuseOne = false;

  /// The list's reads (J1) and one conversation's (J3), in order.
  List<String> get reads => said.where((String s) => s.startsWith('J')).toList();

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    said.add('J1 ${cursor == null ? 'first' : 'next'}');
    final Completer<void>? hold = holdPage;
    holdPage = null;
    if (hold != null) await hold.future;
    return pages.removeAt(0);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    if (!readsOne) return null;
    said.add('J3 $chatId');
    final Completer<void>? hold = holdOne;
    holdOne = null;
    if (hold != null) await hold.future;
    if (refuseOne) throw const ApiException(404, 'not_found');
    return one[chatId];
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    said.add('watch $chatId');
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    live[chatId] = c;
    return c.stream;
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async => said.add('markRead $chatId');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Firestore's mirror of the block list: the app filters by its own copy, and reads nothing for a move.
class _PhoneBlocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

ChatThreadModel _row(String id, String other, String name, {required int minute, String text = 'رسالة قديمة', int unread = 0}) =>
    ChatThreadModel(
      id: id, participants: <String>[_me, other], participantNames: <String, String>{other: name}, lastMessageText: text,
      lastMessageAt: DateTime.utc(2026, 10, 29, 10, minute), lastMessageSender: other, unread: <String, int>{_me: unread},
    );

ChatPage<ChatThreadModel> _page(List<ChatThreadModel> rows, {bool more = false}) =>
    ChatPage<ChatThreadModel>(items: rows, cursor: more ? const PageCursor('next') : null, hasMore: more);

ChatMessageModel _m(String id, String from, String text, int minute) =>
    ChatMessageModel(id: id, senderPhone: from, text: text, sentAt: DateTime.utc(2026, 10, 29, 10, minute));

/// The shell as main.dart builds it: the cubit above the navigator, the tab kept at home — or, with no
/// [tab], a home that never opened it.
Future<NavigatorState> _app(WidgetTester tester, ChatCubit chat, {bool tab = true}) async {
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(
        navigatorKey: nav,
        home: Scaffold(body: tab ? const ChatsPage(myPhone: _me, asTab: true) : const SizedBox()),
      ),
    ),
  ));
  await _settle(tester);
  return nav.currentState!;
}

ChatCubit _cubit(_Store store) {
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  return chat;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A room opened as a profile's «مراسلة», a quote's or a push opens it: over whatever is on top.
Future<void> _openFromOutside(WidgetTester tester, NavigatorState nav, String chatId, String other, String name) async {
  unawaited(nav.push(MaterialPageRoute<void>(
      builder: (_) => ChatRoomPage(chatId: chatId, myPhone: _me, otherPhone: other, otherName: name))));
  await _settle(tester);
}

/// What the tab draws. Under a room it is not on screen, and this finds nothing there.
Finder _onTab(String text) => find.descendant(of: find.byType(ChatsPage), matching: find.text(text));

int _drawn(String text) => _onTab(text).evaluate().length;

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // The contract dialog is chats_contract_test's: here it was shown this run already, so none opens over the page.
    ChatsContractPrefs.shownForTesting(_me);
    BlockedUsers.instance.remoteForTesting = _PhoneBlocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
  });
  tearDown(() {
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
  });

  testWidgets('A LISTED CONVERSATION written in a room opened outside the tab: its row patched from the room as it is '
      'left — the newest message, nothing unread — and nothing read', (WidgetTester tester) async {
    final _Store store = _Store()..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 1, unread: 2)]));
    final NavigatorState nav = await _app(tester, _cubit(store));
    expect(<int>[_drawn('رسالة قديمة'), _drawn('2')], <int>[1, 1], reason: 'the tab draws the row, or this proves nothing');
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    store.live[_chatA]!.add(<ChatMessageModel>[_m('a1', _a, 'جديدة من أ', 5)]);
    await _settle(tester);
    // My reply, as the store hands the window back once it is written.
    store.live[_chatA]!.add(<ChatMessageModel>[_m('s1', _me, 'ردي', 6), _m('a1', _a, 'جديدة من أ', 5)]);
    await _settle(tester);
    nav.pop();
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing);
    expect(<int>[_drawn('ردي'), _drawn('رسالة قديمة'), _drawn('2')], <int>[1, 0, 0]);
    expect(store.reads, <String>['J1 first']);
  });

  testWidgets('A ROOM OPENED FROM THE TAB walks back through its own patch as it goes — the row is new while the room '
      'is still on its way out — and nothing is read', (WidgetTester tester) async {
    final _Store store = _Store()..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 1, unread: 2)]));
    final NavigatorState nav = await _app(tester, _cubit(store));
    await tester.tap(_onTab(_nameA));
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'the room is open, or this proves nothing');
    store.live[_chatA]!.add(<ChatMessageModel>[_m('a1', _a, 'جديدة من أ', 5)]);
    await _settle(tester);
    nav.pop();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'the room is on its way out, or this proves nothing');
    expect(<int>[_drawn('جديدة من أ'), _drawn('2')], <int>[1, 0]);
    await _settle(tester);
    expect(<int>[_drawn('جديدة من أ'), _drawn('2')], <int>[1, 0]);
    expect(store.reads, <String>['J1 first']);
  });

  testWidgets('AN EMPTY TAB draws a conversation begun in a room opened outside it, when the room is left: one read for '
      'one row (J3)', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5, text: 'جديدة من أ');
    final NavigatorState nav = await _app(tester, _cubit(store));
    expect(_drawn('لا توجد محادثات نشطة'), 1, reason: 'the tab is empty, or this proves nothing');
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn(_nameA), _drawn('جديدة من أ'), _drawn('لا توجد محادثات نشطة')], <int>[1, 1, 0]);
    expect(store.reads, <String>['J1 first', 'J3 $_chatA']);
  });

  testWidgets("ON A STORE THAT READS NOTHING FOR ONE CONVERSATION (J3 naming no thread), the list's first page is read again",
      (WidgetTester tester) async {
    final _Store store = _Store(readsOne: false)
      ..pages.add(_page(<ChatThreadModel>[]))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5, text: 'جديدة من أ')]));
    final NavigatorState nav = await _app(tester, _cubit(store));
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn(_nameA), _drawn('لا توجد محادثات نشطة')], <int>[1, 0]);
    expect(store.reads, <String>['J1 first', 'J1 first']);
  });

  testWidgets('A ROW THAT SORTS BELOW THE LAST LOADED is not drawn — the next page brings it, once',
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row(_chatB, _b, _nameB, minute: 30)], more: true))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5)]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA)], <int>[1, 0]);
    expect(store.reads, <String>['J1 first', 'J3 $_chatA']);
    await chat.loadThreads(_me);
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA)], <int>[1, 1]);
  });

  testWidgets('A ROW LEVEL WITH THE LAST LOADED is drawn, and the next page carrying it again draws it once',
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row(_chatB, _b, _nameB, minute: 5)], more: true))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5), _row(_chatC, _c, _nameC, minute: 1)]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA)], <int>[1, 1]);
    await chat.loadThreads(_me);
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA), _drawn(_nameC)], <int>[1, 1, 1]);
  });

  testWidgets('A PAGE ON ITS WAY when the room is left is waited for: it brings the conversation, and nothing more is read',
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row(_chatB, _b, _nameB, minute: 30)], more: true))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5)]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    final Completer<void> page = store.holdPage = Completer<void>();
    unawaited(chat.loadThreads(_me));
    nav.pop();
    await _settle(tester);
    expect(store.reads, <String>['J1 first', 'J1 next'], reason: 'the page is on its way when the room goes');
    page.complete();
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA)], <int>[1, 1]);
    expect(store.reads, <String>['J1 first', 'J1 next']);
  });

  testWidgets('A PAGE THAT LANDS WHILE J3 IS ON ITS WAY brings the conversation, and J3 draws it no second time',
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row(_chatB, _b, _nameB, minute: 5)], more: true))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5), _row(_chatC, _c, _nameC, minute: 1)]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    final Completer<void> j3 = store.holdOne = Completer<void>();
    nav.pop();
    await _settle(tester);
    expect(store.reads, <String>['J1 first', 'J3 $_chatA'], reason: 'J3 is on its way, or this proves nothing');
    await chat.loadThreads(_me);
    await _settle(tester);
    expect(_drawn(_nameA), 1, reason: 'the page brought it');
    j3.complete();
    await _settle(tester);
    expect(<int>[_drawn(_nameB), _drawn(_nameA), _drawn(_nameC)], <int>[1, 1, 1]);
  });

  testWidgets("A PATCH WHILE THE NEXT PAGE IS ON ITS WAY leaves the list saying so — the footer's spinner stays",
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 10, unread: 2), _row(_chatB, _b, _nameB, minute: 9)],
          more: true))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatC, _c, _nameC, minute: 1)]));
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    final Completer<void> page = store.holdPage = Completer<void>();
    unawaited(chat.loadThreads(_me));
    await _settle(tester);
    final Finder spinner = find.descendant(of: find.byType(ChatsPage), matching: find.byType(CircularProgressIndicator));
    expect(spinner, findsOneWidget, reason: 'the next page is on its way, or this proves nothing');
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(_drawn('2'), 0, reason: 'the row was patched, or this proves nothing');
    expect(spinner, findsOneWidget);
    page.complete();
    await _settle(tester);
    expect(<int>[_drawn(_nameC), spinner.evaluate().length], <int>[1, 0]);
  });

  testWidgets('A CONVERSATION THE SERVER WILL NOT OPEN — closed by a block from the other side, or gone — is not drawn, '
      'and the tab says nothing of it', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[]))
      ..refuseOne = true;
    final NavigatorState nav = await _app(tester, _cubit(store));
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(store.reads, <String>['J1 first', 'J3 $_chatA']);
    expect(<int>[_drawn('لا توجد محادثات نشطة'), _drawn(_nameA)], <int>[1, 0]);
  });

  testWidgets("A BLOCKED PARTY's conversation is not read when its room is left — the list leaves it out",
      (WidgetTester tester) async {
    // The other party by account, as J1 and J3 name them: the block list keeps nothing else.
    const String account = '01a0c1d2-0000-7000-8000-0000000000f1';
    // Two list reads, both without it: the first before the room, the second for the block, which
    // the server answers leaving the blocked party out (D1).
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[]))
      ..pages.add(_page(<ChatThreadModel>[]))
      ..one[_chatA] = _row(_chatA, account, _nameA, minute: 5);
    final NavigatorState nav = await _app(tester, _cubit(store));
    await _openFromOutside(tester, nav, _chatA, account, _nameA);
    await BlockedUsers.instance.block(account, ownerPhone: _me, name: _nameA);
    nav.pop();
    await _settle(tester);
    expect(store.reads, <String>['J1 first', 'J1 first'],
        reason: 'the list is read again for the block itself; the room left is not read (no J3)');
    expect(_drawn('لا توجد محادثات نشطة'), 1);
  });

  testWidgets('ROOMS STACKED: a room left over another patches its own conversation, by its own id — not the one the '
      'window went back to', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[
        _row(_chatA, _a, _nameA, minute: 10, unread: 3),
        _row(_chatB, _b, _nameB, minute: 9, unread: 2),
      ]));
    final ChatCubit chat = _cubit(store);
    final NavigatorState nav = await _app(tester, chat);
    expect(<int>[_drawn('3'), _drawn('2')], <int>[1, 1], reason: 'the tab draws both rows, or this proves nothing');
    // Under a room the tab is not on screen: the list it will draw is the one the cubit drew last.
    ChatThreadsState? drawn;
    final StreamSubscription<ChatStates> watch = chat.stream.listen((ChatStates s) {
      if (s is ChatThreadsState) drawn = s;
    });
    addTearDown(watch.cancel);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    await _openFromOutside(tester, nav, _chatB, _b, _nameB);
    nav.pop();
    await _settle(tester);
    expect(store.said.where((String s) => s == 'watch $_chatA').length, 2, reason: 'A watched again, or this proves nothing');
    expect(<String, int>{for (final ChatThreadModel t in drawn!.threads) t.id: t.unreadFor(_me)},
        <String, int>{_chatA: 3, _chatB: 0});
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn('3'), _drawn('2')], <int>[0, 0]);
    expect(store.reads, <String>['J1 first']);
  });

  testWidgets('ROOMS STACKED, WRITTEN IN: each room draws its own newest message and its place — carried into its row '
      'as another room took the window, the room beneath when one was pushed over it, the room on top as the one '
      'beneath took it back before the room on top was gone — and nothing is read', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[
        _row(_chatA, _a, _nameA, minute: 10, text: 'قديمة أ'),
        _row(_chatB, _b, _nameB, minute: 9, text: 'قديمة ب'),
      ]));
    final NavigatorState nav = await _app(tester, _cubit(store));
    expect(<int>[_drawn('قديمة أ'), _drawn('قديمة ب')], <int>[1, 1], reason: 'the tab draws both rows, or this proves nothing');
    expect(tester.getTopLeft(_onTab(_nameA)).dy < tester.getTopLeft(_onTab(_nameB)).dy, isTrue,
        reason: 'A sits above B before, or "B above A" proves nothing');
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    store.live[_chatA]!.add(<ChatMessageModel>[_m('s1', _me, 'ردي لـ أ', 20)]);
    await _settle(tester);
    await _openFromOutside(tester, nav, _chatB, _b, _nameB);
    // B's message and my reply, newest first as the stores hand the window.
    store.live[_chatB]!.add(<ChatMessageModel>[_m('s2', _me, 'ردي لـ ب', 30), _m('b1', _b, 'جديدة من ب', 29)]);
    await _settle(tester);
    nav.pop();
    await _settle(tester);
    expect(store.said.where((String s) => s == 'watch $_chatA').length, 2, reason: 'A watched again, or this proves nothing');
    // A's window again, as yet empty: what A's row says, it holds from the window B took.
    nav.pop();
    await _settle(tester);
    expect(<int>[_drawn('ردي لـ أ'), _drawn('قديمة أ'), _drawn('ردي لـ ب'), _drawn('قديمة ب')], <int>[1, 0, 1, 0]);
    expect(tester.getTopLeft(_onTab(_nameB)).dy < tester.getTopLeft(_onTab(_nameA)).dy, isTrue,
        reason: "B's row, written in last, moved above A's");
    expect(store.reads, <String>['J1 first']);
  });

  testWidgets('A ROW CARRIED takes its place at once: a conversation read (J3) as the room over it is left is held '
      'against the oldest row loaded, not against the row the window carried forward', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[
        _row(_chatA, _a, _nameA, minute: 10),
        _row(_chatB, _b, _nameB, minute: 9),
      ], more: true))
      ..one[_chatC] = _row(_chatC, _c, _nameC, minute: 20);
    final NavigatorState nav = await _app(tester, _cubit(store));
    await _openFromOutside(tester, nav, _chatB, _b, _nameB);
    store.live[_chatB]!.add(<ChatMessageModel>[_m('s1', _me, 'ردي لـ ب', 30)]);
    await _settle(tester);
    // C over B: B's row carried to 10:30 — the oldest loaded is A's, 10:10, and C's 10:20 sorts above it.
    await _openFromOutside(tester, nav, _chatC, _c, _nameC);
    nav.pop();
    await _settle(tester);
    nav.pop();
    await _settle(tester);
    expect(store.reads, <String>['J1 first', 'J3 $_chatC']);
    expect(<int>[_drawn('ردي لـ ب'), _drawn(_nameC), _drawn(_nameA)], <int>[1, 1, 1]);
  });

  testWidgets('A LIST NEVER ASKED FOR is not read when a room is left — the tab reads its own first page when it opens',
      (WidgetTester tester) async {
    final _Store store = _Store()..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final NavigatorState nav = await _app(tester, _cubit(store), tab: false);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    nav.pop();
    await _settle(tester);
    expect(store.said, <String>['watch $_chatA', 'markRead $_chatA']);
  });

  testWidgets('A CLOSED CUBIT reads nothing for a room disposed after it — the app restarted under it',
      (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[]))
      ..one[_chatA] = _row(_chatA, _a, _nameA, minute: 5);
    final ChatCubit chat = ChatCubit(store: store);
    final NavigatorState nav = await _app(tester, chat);
    await _openFromOutside(tester, nav, _chatA, _a, _nameA);
    await chat.close();
    await tester.pumpWidget(const SizedBox());
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing, reason: 'the room was disposed, or this proves nothing');
    expect(store.reads, <String>['J1 first']);
  });

  testWidgets('AN EMPTY TAB takes a pull: the first page is read again, once', (WidgetTester tester) async {
    final _Store store = _Store()
      ..pages.add(_page(<ChatThreadModel>[]))
      ..pages.add(_page(<ChatThreadModel>[_row(_chatA, _a, _nameA, minute: 5)]));
    await _app(tester, _cubit(store));
    expect(_drawn('لا توجد محادثات نشطة'), 1, reason: 'the tab is empty, or this proves nothing');
    await tester.fling(find.text('لا توجد محادثات نشطة'), const Offset(0, 400), 1000);
    await tester.pumpAndSettle();
    expect(store.reads, <String>['J1 first', 'J1 first']);
    expect(<int>[_drawn(_nameA), _drawn('لا توجد محادثات نشطة')], <int>[1, 0]);
  });
}
