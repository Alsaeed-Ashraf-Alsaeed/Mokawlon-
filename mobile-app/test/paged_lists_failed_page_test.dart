// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The rest of the set behind rev22's F-1 on MINE-CURSOR-APP: every list in the app whose scroll listener asks for
// the next page on each frame near its end. «طلباتي», «عروضي», the boards, the directories and the ideas already
// stopped while a page held an error; the inbox «الإشعارات», the conversations «المحادثات» and a room's older
// messages did not, so after one failure each frame near the end asked again (and a room queued a snackbar per
// failure). Now a failed page waits for «إعادة المحاولة», which a room draws at its oldest end.
//
// Each list is walked as owner_list_failed_page_test walks the owner lists: to the end, where the next page fails
// (the CONTROL that the drags reach the listener); small drags near the end; the button; to the end again.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '966552160050_966552160053';

const String _retry = 'إعادة المحاولة';
const ApiException _down = ApiException(502, 'unavailable');

/// The fakes answer at once; spinners never stop, so no pumpAndSettle.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// On the phone the walks use (1080x2400 at 2.625).
void _phone(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

/// [toEnd] scrolls the list holding [row] to the end where the next page is asked; the small drags go back and
/// forth near it.
Future<void> _walk(WidgetTester tester,
    {required String row, required int Function() nextReads, required Offset toEnd}) async {
  // Resolved once: the row scrolls out of the built range, and a finder through it would find nothing then.
  final Element held = find.ancestor(of: find.text(row), matching: find.byType(Scrollable)).first.evaluate().single;
  final Finder list = find.byElementPredicate((Element e) => e == held);
  expect(nextReads(), 0);

  await tester.drag(list, toEnd);
  await _settle(tester);
  expect(nextReads(), 1, reason: 'CONTROL: the drag reached the scroll listener, which asked for the next page once');
  // Again to the end: the failed page's footer can stand below where the first drag stopped.
  await tester.drag(list, toEnd);
  await _settle(tester);
  expect(nextReads(), 1, reason: 'the drag that brings the failure into view asks for nothing');
  expect(find.text(_retry), findsOneWidget, reason: 'the next page failed, and the list says so where it ends');

  final Offset back = Offset(-toEnd.dx.sign * 60, -toEnd.dy.sign * 60);
  for (int i = 0; i < 3; i++) {
    await tester.drag(list, back);
    await _settle(tester);
    await tester.drag(list, -back);
    await _settle(tester);
  }
  expect(nextReads(), 1, reason: 'a failed page waits for «إعادة المحاولة»: a scroll frame near the end asks for nothing more');

  await tester.ensureVisible(find.text(_retry));
  await _settle(tester);
  expect(nextReads(), 1, reason: 'bringing the button into view asks for nothing either');
  await tester.tap(find.text(_retry));
  await _settle(tester);
  expect(nextReads(), 2, reason: 'the button asks again, once');

  await tester.drag(list, toEnd);
  await _settle(tester);
  expect(<int>[nextReads(), find.text(_retry).evaluate().length], <int>[2, 0],
      reason: 'the next page answered with the end: nothing is asked after it');
}

// ---------------------------------------------------------------------------------------------- the chats

/// The block list's mirror: the app filters by its own copy.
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

/// J1's first page is twelve conversations and a cursor; the next is refused [fails] times, then answers two and
/// the end. A room's window is thirty messages; its older page is refused [fails] times, then answers two and
/// the start. Each next page asked is counted.
class _Store implements ChatStore {
  int fails = 1;
  int nextThreads = 0, older = 0;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    if (cursor == null) {
      return ChatPage<ChatThreadModel>(
          items: <ChatThreadModel>[for (int i = 0; i < 12; i++) _thread(i)], cursor: const PageCursor('next'), hasMore: true);
    }
    nextThreads++;
    if (fails > 0) {
      fails--;
      throw _down;
    }
    return ChatPage<ChatThreadModel>(items: <ChatThreadModel>[_thread(12), _thread(13)], cursor: null, hasMore: false);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => null;

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(<ChatMessageModel>[for (int i = 59; i >= 30; i--) _message(i)]);

  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) async => PageCursor(messageId);

  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages(
      {required String chatId, required PageCursor before, required String myPhone}) async {
    older++;
    if (fails > 0) {
      fails--;
      throw _down;
    }
    return ChatPage<ChatMessageModel>(items: <ChatMessageModel>[_message(29), _message(28)], cursor: null, hasMore: false);
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ChatThreadModel _thread(int i) => ChatThreadModel(
      id: 'c$i', participants: <String>[_me, _other], participantNames: <String, String>{_other: 'الطرف $i'},
      lastMessageText: 'رسالة $i', lastMessageAt: DateTime.utc(2026, 10, 29, 10, 59 - i), lastMessageSender: _other,
      unread: <String, int>{_me: 0},
    );

ChatMessageModel _message(int i) =>
    ChatMessageModel(id: 'm$i', senderPhone: i.isEven ? _me : _other, text: 'رسالة رقم $i', sentAt: DateTime.utc(2026, 10, 29, 9, i));

Future<ChatCubit> _chats(WidgetTester tester, _Store store, Widget page) async {
  _phone(tester);
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(home: Scaffold(body: page)),
    ),
  ));
  await _settle(tester);
  return chat;
}

// ---------------------------------------------------------------------------------------------- the inbox

/// K1's first page is twenty-five rows and a cursor; the next is refused [fails] times, then answers two and the end.
class _Inbox implements NotificationsInbox {
  int fails = 1;
  int next = 0;

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    if (startAfter == null) {
      return NotificationsPageResult(
          notifications: <NotificationModel>[for (int i = 0; i < 25; i++) _note(i)], cursor: const PageCursor('next'), completed: false);
    }
    next++;
    if (fails > 0) {
      fails--;
      throw _down;
    }
    return NotificationsPageResult(notifications: <NotificationModel>[_note(25), _note(26)], cursor: null, completed: true);
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) => const Stream<UnreadSnapshot>.empty();
  @override
  void recount() {}
  @override
  Set<NotificationType> muted = <NotificationType>{};
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

NotificationModel _note(int i) => NotificationModel(
    id: 'n$i', type: NotificationType.system, title: 'تنبيه $i', body: 'نص التنبيه', read: true,
    createdAt: DateTime.utc(2026, 10, 27, 12, 59 - i), targetType: '', targetId: '');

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

  testWidgets('«المحادثات»: a failed next page is asked for again by «إعادة المحاولة», never by a scroll frame',
      (WidgetTester tester) async {
    final _Store store = _Store();
    final ChatCubit chat = await _chats(tester, store, const ChatsPage(myPhone: _me, asTab: true));
    await _walk(tester, row: 'رسالة 0', nextReads: () => store.nextThreads, toEnd: const Offset(0, -6000));
    expect(chat.threadsFailed, isFalse);
  });

  testWidgets('a room\'s older messages: a failed page is asked for again by «إعادة المحاولة» at the oldest end, '
      'never by a scroll frame, and its sentence is said once', (WidgetTester tester) async {
    final _Store store = _Store();
    final ChatCubit chat = await _chats(tester, store,
        const ChatRoomPage(chatId: _chat, myPhone: _me, otherPhone: _other, otherName: 'الطرف'));
    expect(find.text('رسالة رقم 59'), findsOneWidget, reason: 'the room draws its window, or this proves nothing');
    // Reversed: the oldest end is reached by dragging down.
    await _walk(tester, row: 'رسالة رقم 59', nextReads: () => store.older, toEnd: const Offset(0, 6000));
    expect(<Object>[chat.olderFailed, find.text('رسالة رقم 28').evaluate().length], <Object>[false, 1]);
  });

  testWidgets('«الإشعارات»: a failed next page is asked for again by «إعادة المحاولة», never by a scroll frame',
      (WidgetTester tester) async {
    final _Inbox inbox = _Inbox();
    final NotificationsCubit notifications = NotificationsCubit(inbox: inbox)..phone = _me;
    addTearDown(notifications.close);
    _phone(tester);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<NotificationsCubit>.value(
          value: notifications,
          child: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()),
        ),
      ),
    ));
    await _settle(tester);
    expect(find.text('تنبيه 0'), findsOneWidget, reason: 'the inbox draws its first page, or this proves nothing');
    await _walk(tester, row: 'تنبيه 0', nextReads: () => inbox.next, toEnd: const Offset(0, -9000));
    expect(notifications.pageFailed, isFalse);
  });

  test('a room left for another forgets the failure: the next room starts with its older page askable', () async {
    final _Store store = _Store();
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    chat.watchRoom(_chat, myPhone: _me);
    await Future<void>.delayed(Duration.zero);
    await chat.loadOlder();
    expect(<Object>[chat.olderFailed, store.older], <Object>[true, 1]);
    chat.watchRoom('966552160053_966552160054', myPhone: _me);
    expect(chat.olderFailed, isFalse);
  });
}
