// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 6 Nov 2026: "notifcation all of them should work even if the app is on and in the
// forgruoud". A push tap, from the tray or from the in-app banner while the app is open, must do something.
//
// The owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation ,
// fo example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so
// on», then «every notifcation should redirect to the exact location»; and, asked about the push in the phone's top bar,
// «Exact place: a push tap opens the chat, project or property straight away; the notifications page sits behind it, so Back
// goes there». It replaces the 10 Nov answer, «Notifications page only». So a tapped NOTICE opens the notifications page and
// its own place on top of it, read through the list's own resolver; a chat MESSAGE, which has no row, opens its room alone,
// as before; a push that names nothing stays on the list, and one whose place is gone or reads as nothing says so there.
// A message and a notice are told apart by the type as sent, never by the target: a deal's notice names its conversation
// too. Every arm goes through PushService's navigator and its tap, as the app does; what opened is what the navigator saw.
import 'dart:async';
import 'dart:io';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart' show notificationsRouteName;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _chat2 = '01a0c1d2-0000-7000-8000-0000000000c2';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _property = '01a0c1d2-0000-7000-8000-0000000000e1';

/// The row's own words, written out here so a reworded constant fails this file instead of agreeing with itself.
const String _gone = 'لم يعد هذا العنصر متاحا';

/// The inbox as a push meets it: each arrival it is told of counted; nothing goes to a server.
class _Inbox extends NotificationsCubit {
  int heard = 0;
  @override
  void heardOfArrival() => heard++;
  @override
  Future<void> loadFirstPage({bool force = false}) async {}
  @override
  Future<void> refresh() async {}
}

/// J3, for the conversations a test names: the thread, or nothing; every read recorded; [down] fails them; a read in [held]
/// waits until the test lets it go (once, for its first read).
class _Chats implements ChatStore {
  final List<String> read = <String>[];
  final Map<String, ChatThreadModel> threads = <String, ChatThreadModel>{};
  final Map<String, Completer<ChatThreadModel?>> held = <String, Completer<ChatThreadModel?>>{};
  bool down = false;

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    read.add(chatId);
    if (down) throw Exception('offline');
    final Completer<ChatThreadModel?>? hold = held.remove(chatId);
    if (hold != null) return hold.future;
    return threads[chatId];
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  bool canOpen(ChatParty other) => true;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ChatThreadModel _thread(String id, String name) => ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: <String, String>{_other: name},
      lastMessageText: 'مرحبا',
      lastMessageAt: DateTime.utc(2026, 11, 14, 9),
      lastMessageSender: _other,
      unread: const <String, int>{},
    );

final Property _advert = Property(
  id: _property, title: 'شقة للبيع في النرجس', ownerPhone: _me, ownerName: 'معلن', date: '2026-11-01 10:00:00.000000',
  propertyType: 'apartment', city: 'الرياض', area: 150, price: 900000, status: PropertyStatus.approved,
);

class _NoWrites implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NoOwner implements PropertiesOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The property's reads, recorded: the reader's own first, as every notice about one is to its owner.
class _Properties extends PropertiesCubit {
  _Properties() : super(propertiesWrites: _NoWrites(), propertiesOwner: _NoOwner());
  final List<String> asked = <String>[];
  Property? readersOwn;

  @override
  Future<Property?> mineDetail(String id) async {
    asked.add('my property $id');
    return readersOwn;
  }

  @override
  Future<Property?> loadById(String id) async {
    asked.add('property $id');
    return null;
  }

  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<bool> ownsOnServer(String id) async => false;
  @override
  Future<void> registerPropertyView(Property property) async {}
}

/// Every route that was pushed, by name: what a tap opened, as the navigator saw it. A page a notice opens has none.
class _Pushes extends NavigatorObserver {
  final List<String?> names = <String?>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) => names.add(route.settings.name);
}

RemoteMessage _notice(String type, String targetType, String targetId) => RemoteMessage(
      data: <String, dynamic>{'type': type, 'targetType': targetType, 'targetId': targetId},
      notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
    );

/// A chat message's push as the new backend sends it: the conversation, and the type `newMessage` (push-sender.ts).
RemoteMessage _message(String chatId) => RemoteMessage(
      data: <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': chatId},
      notification: const RemoteNotification(title: 'مقاول التجربة', body: 'مرحبا'),
    );

/// The app as a tap meets it: the app-wide cubits above the navigator PushService owns.
class _World {
  final _Inbox inbox = _Inbox()..phone = _me;
  final _Chats chats = _Chats();
  late final ChatCubit chat = ChatCubit(store: chats);
  final _Properties properties = _Properties();
  final UsersCubit users = UsersCubit();
  final _Pushes seen = _Pushes();

  Future<void> pump(WidgetTester tester) async {
    addTearDown(chat.close);
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>.value(value: inbox),
          BlocProvider<ChatCubit>.value(value: chat),
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MaterialApp(
          navigatorKey: PushService.instance.navigatorKey,
          navigatorObservers: <NavigatorObserver>[seen],
          home: const Scaffold(body: Text('الرئيسية')),
        ),
      ),
    ));
  }
}

NavigatorState get _navigator => PushService.instance.navigatorKey.currentState!;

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

/// Back on the first screen, with what was pushed forgotten.
Future<void> _home(WidgetTester tester, _World w) async {
  _navigator.popUntil((Route<dynamic> r) => r.isFirst);
  await _settle(tester);
  w.seen.names.clear();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    PushService.instance.phoneForTesting = _me;
  });
  tearDown(() {
    PushService.instance.phoneForTesting = '';
    PushService.instance.launchMessageForTesting = null;
    AppVersionGate.current = AppVersionStatus.ok;
  });

  test('A MESSAGE OR A NOTICE is told by the type as sent: `newMessage`, or no type at all (a server before 0416), with a '
      'conversation named, is a message; every other word is a notice, whatever it names', () {
    for (final Map<String, dynamic> data in <Map<String, dynamic>>[
      <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': _chat},
      <String, dynamic>{'targetType': 'chat', 'targetId': _chat},
      <String, dynamic>{'type': '', 'targetType': 'chat', 'targetId': _chat},
      <String, dynamic>{'type': null, 'targetType': 'chat', 'targetId': _chat},
    ]) {
      expect(isChatMessagePush(data), isTrue, reason: '$data');
    }
    for (final Map<String, dynamic> data in <Map<String, dynamic>>[
      for (final String type in <String>[
        'dealProposed', 'dealConfirmed', 'dealDeclined', 'system', 'newComment', 'moderation',
        // A word no notice has, a near miss, a stray space, one this build has never heard of: notices, not messages.
        'chat', 'NewMessage', 'newMessage ', 'a type this build has never heard of',
      ])
        <String, dynamic>{'type': type, 'targetType': 'chat', 'targetId': _chat},
      <String, dynamic>{'type': 'newMessage', 'targetType': 'property', 'targetId': _property},
      <String, dynamic>{'type': 'newMessage', 'targetType': 'Chat', 'targetId': _chat},
      <String, dynamic>{'type': 'newMessage'},
      <String, dynamic>{},
    ]) {
      expect(isChatMessagePush(data), isFalse, reason: '$data');
    }
  });

  testWidgets('A DEAL DECLINED, naming its conversation, opens the notifications page and the room on top of it, on the '
      'account and the name its read gives; Back goes to the notifications page', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    final ChatRoomPage room = tester.widget(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.myPhone, room.otherPhone, room.otherName], <String>[_chat, _me, _other, 'مقاول التجربة']);
    expect(w.seen.names, <String?>['/', notificationsRouteName, null], reason: 'the list, then the room over it, and nothing else');
    expect(w.chats.read.first, _chat, reason: 'the conversation is read by its id');
    expect(w.inbox.heard, 1, reason: 'a notice has its row: the inbox is told');
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget);

    _navigator.pop();
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing);
    expect(find.byType(NotificationsPage), findsOneWidget, reason: 'Back goes to the notifications page');
  });

  testWidgets('EVERY NOTICE ABOUT A CONVERSATION opens its room over the list: a deal proposed, confirmed or declined, a '
      'proposal withdrawn or voided, a chat closed or opened again, a reply to a rating', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    w.seen.names.clear();
    for (final String type in <String>['dealProposed', 'dealConfirmed', 'dealDeclined', 'system', 'newComment']) {
      PushService.instance.tapForTesting(_notice(type, 'chat', _chat));
      await _settle(tester);
      expect(w.seen.names, <String?>[notificationsRouteName, null], reason: type);
      expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).chatId, _chat, reason: type);
      await _home(tester, w);
    }
  });

  testWidgets('A NOTICE ABOUT A PROPERTY opens the notifications page and the property on top of it, read as the reader\'s '
      'own first; Back goes to the notifications page', (WidgetTester tester) async {
    final _World w = _World()..properties.readersOwn = _advert;
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('moderation', 'property', _property));
    await _settle(tester);
    expect(tester.widget<PropertyPage>(find.byType(PropertyPage)).property, same(_advert));
    expect(w.seen.names, <String?>['/', notificationsRouteName, null]);
    expect(w.properties.asked, <String>['my property $_property']);
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget);

    _navigator.pop();
    await _settle(tester);
    expect(find.byType(PropertyPage), findsNothing);
    expect(find.byType(NotificationsPage), findsOneWidget, reason: 'Back goes to the notifications page');
  });

  testWidgets('A CHAT MESSAGE opens its room alone, as before: no list beneath it, and the inbox, which holds no row for it, '
      'is not told; a push of a server before 0416, with no type, the same', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    PushService.instance.tapForTesting(_message(_chat));
    await _settle(tester);
    expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).otherName, 'مقاول التجربة');
    expect(w.seen.names, <String?>['/', null], reason: 'the room, with no list beneath it');
    expect(w.inbox.heard, 0);
    await _home(tester, w);

    PushService.instance.tapForTesting(const RemoteMessage(data: <String, dynamic>{'targetType': 'chat', 'targetId': _chat}));
    await _settle(tester);
    expect(w.seen.names, <String?>[null]);
    expect(w.inbox.heard, 0);
  });

  testWidgets('A PUSH THAT NAMES NOTHING opens the notifications page alone and says nothing; a report doorbell the same',
      (WidgetTester tester) async {
    final _World w = _World();
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('system', '', ''));
    await _settle(tester);
    expect(w.seen.names, <String?>['/', notificationsRouteName]);
    expect(find.text(_gone), findsNothing);
    await _home(tester, w);

    PushService.instance.tapForTesting(_notice('system', 'report', _property));
    await _settle(tester);
    expect(w.seen.names, <String?>[notificationsRouteName]);
    expect(find.text(_gone), findsNothing);
    expect(w.chats.read, isEmpty);
  });

  testWidgets('A PLACE THAT OPENS NOTHING keeps the person on the notifications page, which says «لم يعد هذا العنصر متاحا»: a '
      'conversation that reads as nothing, one whose read fails, an id not the API\'s, a guest, a kind this build does not '
      'know, an item whose id is gone, and a read the resolver lets through', (WidgetTester tester) async {
    final _World w = _World();
    await w.pump(tester);
    w.seen.names.clear();
    for (final ({String why, RemoteMessage push, void Function() arrange}) arm in <({String why, RemoteMessage push, void Function() arrange})>[
      (why: 'a conversation that reads as nothing', push: _notice('dealDeclined', 'chat', _chat), arrange: () {}),
      (why: 'a read that fails', push: _notice('dealDeclined', 'chat', _chat), arrange: () => w.chats.down = true),
      (why: 'an id not the API\'s', push: _notice('dealDeclined', 'chat', 'c1'), arrange: () => w.chats.down = false),
      (why: 'a guest', push: _notice('dealDeclined', 'chat', _chat), arrange: () => w.inbox.phone = 'guest'),
      (why: 'a kind this build does not know', push: _notice('system', 'nonsense', _chat), arrange: () => w.inbox.phone = _me),
      (why: 'an item whose id is gone (G9)', push: _notice('moderation', 'property', ''), arrange: () {}),
      // No ListingsCubit above this navigator: the resolver throws, and the tap says so rather than dying.
      (why: 'a read the resolver lets through', push: _notice('moderation', 'listing', _property), arrange: () {}),
    ]) {
      arm.arrange();
      PushService.instance.tapForTesting(arm.push);
      await _settle(tester);
      expect(w.seen.names, <String?>[notificationsRouteName], reason: '${arm.why}: the list, and nothing over it');
      expect(find.byType(NotificationsPage), findsOneWidget, reason: arm.why);
      expect(find.text(_gone), findsOneWidget, reason: '${arm.why}: said on the list');
      await _toastGone(tester);
      await _home(tester, w);
    }
    expect(w.chats.read, <String>[_chat, _chat], reason: 'read only for an API id, and only for someone signed in');
    expect(w.properties.asked, isEmpty, reason: 'an item whose id is gone is not read');
  });

  testWidgets('A SECOND PUSH tapped while the notifications page is open adds no second copy of it: its place opens over the '
      'same list', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('system', '', ''));
    await _settle(tester);
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: 'the list was stacked twice');
    expect(w.seen.names, <String?>['/', notificationsRouteName, null]);
  });

  testWidgets('THE VERSION WALL: a build below the served minimum opens nothing for a tap, notice or message, and reads '
      'nothing', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    AppVersionGate.current = AppVersionStatus.outdated(
        currentBuild: 5, minimumBuild: 6, updateUrl: 'https://play.google.com/store/apps/details?id=com.mokawlon78.real_state');
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    PushService.instance.tapForTesting(_message(_chat));
    PushService.instance.tapForTesting(_notice('system', '', ''));
    await _settle(tester);
    expect(<Object>[w.seen.names, w.chats.read, w.inbox.heard], <Object>[<String?>['/'], isEmpty, 0]);

    // The control: the same tap on a supported build opens the list and the room.
    AppVersionGate.current = AppVersionStatus.ok;
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    expect(w.seen.names, <String?>['/', notificationsRouteName, null]);
  });

  testWidgets('THE LAUNCH TAP: a notice that launched the app opens the list, then its place over it, once the first screen '
      'is up; it is spent once; a launch with nobody signed in opens nothing', (WidgetTester tester) async {
    final _World w = _World()..chats.threads[_chat] = _thread(_chat, 'مقاول التجربة');
    await w.pump(tester);
    PushService.instance.phoneForTesting = '';
    PushService.instance.launchMessageForTesting = _notice('dealProposed', 'chat', _chat);
    PushService.instance.routeLaunchTap(phone: _me);
    await _settle(tester);
    expect(w.seen.names, <String?>['/', notificationsRouteName, null]);
    expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).chatId, _chat);
    PushService.instance.routeLaunchTap(phone: _me);
    await _settle(tester);
    expect(w.seen.names.length, 3, reason: 'a launch tap is spent once');

    await _home(tester, w);
    PushService.instance.launchMessageForTesting = _notice('dealProposed', 'chat', _chat);
    PushService.instance.routeLaunchTap();
    await _settle(tester);
    expect(w.seen.names, isEmpty);
  });

  testWidgets('A NEWER TAP WINS: a read that lands after a newer tap opens nothing, and the newer one opens over the list',
      (WidgetTester tester) async {
    final _World w = _World();
    final Completer<ChatThreadModel?> older = Completer<ChatThreadModel?>();
    final Completer<ChatThreadModel?> newer = Completer<ChatThreadModel?>();
    w.chats.held
      ..[_chat] = older
      ..[_chat2] = newer;
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    PushService.instance.tapForTesting(_notice('dealProposed', 'chat', _chat2));
    await _settle(tester);
    older.complete(_thread(_chat, 'الأقدم'));
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing, reason: 'the older read landed after a newer tap, on the list still on top');
    newer.complete(_thread(_chat2, 'الأحدث'));
    await _settle(tester);
    expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).otherName, 'الأحدث');
    expect(w.seen.names, <String?>['/', notificationsRouteName, null], reason: 'one list, then the newer place');
  });

  testWidgets('WHILE THE PLACE IS READ, the person moves on: the list closed (Back) opens nothing over the screen beneath, and '
      'a page opened from the list keeps its place', (WidgetTester tester) async {
    final _World w = _World();
    final Completer<ChatThreadModel?> backed = Completer<ChatThreadModel?>();
    w.chats.held[_chat] = backed;
    await w.pump(tester);
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    _navigator.pop();
    await _settle(tester);
    backed.complete(_thread(_chat, 'مقاول التجربة'));
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing);
    expect(find.text('الرئيسية'), findsOneWidget, reason: 'the screen the list was opened over');

    final Completer<ChatThreadModel?> covered = Completer<ChatThreadModel?>();
    w.chats.held[_chat] = covered;
    PushService.instance.tapForTesting(_notice('dealDeclined', 'chat', _chat));
    await _settle(tester);
    unawaited(_navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فتحها من القائمة')))));
    await _settle(tester);
    covered.complete(_thread(_chat, 'مقاول التجربة'));
    await _settle(tester);
    expect(find.byType(ChatRoomPage), findsNothing);
    expect(find.text('صفحة فتحها من القائمة'), findsOneWidget);

    // An item whose id is gone is said once the list is drawn: a newer tap before that frame — a message's room, opened at
    // once from the sender its push names — is not talked over.
    await _home(tester, w);
    PushService.instance.tapForTesting(_notice('moderation', 'property', ''));
    PushService.instance.tapForTesting(const RemoteMessage(data: <String, dynamic>{
      'type': 'newMessage', 'targetType': 'chat', 'targetId': _chat, 'senderPhone': _other, 'senderName': 'مقاول التجربة',
    }));
    await _settle(tester);
    expect(<int>[find.byType(ChatRoomPage).evaluate().length, find.text(_gone).evaluate().length], <int>[1, 0]);
    await _toastGone(tester);
  });

  testWidgets('A NOTICE ABOUT A CONVERSATION WHILE THE APP IS OPEN is a notice: the inbox is told and the page on screen reads '
      'again (a room\'s deal strip), and neither the conversation\'s nudge nor the chats\' count is asked; a message the other '
      'way round', (WidgetTester tester) async {
    final _World w = _World();
    await w.pump(tester);
    int counted = 0;
    ChatUnread.shared = ChatUnread(() async {
      counted++;
      return 0;
    });
    addTearDown(() => ChatUnread.shared = null);
    final List<String> nudged = <String>[];
    int pages = 0;
    final StreamSubscription<String> nudges = ChatNudge.stream.listen(nudged.add);
    final StreamSubscription<void> shown = ShownPageNudge.stream.listen((_) => pages++);
    addTearDown(nudges.cancel);
    addTearDown(shown.cancel);

    PushService.instance.foregroundForTesting(_notice('dealDeclined', 'chat', _chat));
    await tester.pump();
    expect(<Object>[w.inbox.heard, pages, nudged, counted], <Object>[1, 1, isEmpty, 0]);

    PushService.instance.foregroundForTesting(_message(_chat));
    await tester.pump();
    expect(<Object>[w.inbox.heard, pages, nudged, counted], <Object>[1, 1, <String>[_chat], 1]);
    // The in-app banners' own timers, run out.
    for (int i = 0; i < 12; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  });

  testWidgets('A MILESTONE\'S NOTICE WHILE THE APP IS OPEN is a notice AND a card in its chat (0481: each step of a request '
      'is a message there, with no push of its own): the inbox is told, the page on screen reads again, and its conversation '
      'is nudged and the chats\' count asked — once, and only for the chat it names', (WidgetTester tester) async {
    final _World w = _World();
    await w.pump(tester);
    int counted = 0;
    ChatUnread.shared = ChatUnread(() async {
      counted++;
      return 0;
    });
    addTearDown(() => ChatUnread.shared = null);
    final List<String> nudged = <String>[];
    int pages = 0;
    final StreamSubscription<String> nudges = ChatNudge.stream.listen(nudged.add);
    final StreamSubscription<void> shown = ShownPageNudge.stream.listen((_) => pages++);
    addTearDown(nudges.cancel);
    addTearDown(shown.cancel);

    PushService.instance.foregroundForTesting(_notice('projectMilestone', 'chat', _chat2));
    await tester.pump();
    expect(<Object>[w.inbox.heard, pages, nudged, counted], <Object>[1, 1, <String>[_chat2], 1]);

    // The same word naming its project instead (a hire with no chat of the pair keeps the project as its target, 0481): a
    // notice only, as before.
    PushService.instance.foregroundForTesting(_notice('projectMilestone', 'request', _property));
    await tester.pump();
    expect(<Object>[w.inbox.heard, pages, nudged, counted], <Object>[2, 2, <String>[_chat2], 1]);
    for (int i = 0; i < 12; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  });

  test('HOME ORDER (the owner, 6 Nov): the contractors\' ideas come below the projects', () {
    final String feed = File('lib/ui/widgets/home/home_feed.dart').readAsStringSync();
    expect(feed.indexOf("'المشاريع المعروضة'"), greaterThan(0));
    expect(feed.indexOf("'أفكار من أعمال المقاولين'"), greaterThan(feed.indexOf("'المشاريع المعروضة'")));
    expect(feed.indexOf('IdeasCarousel('), greaterThan(feed.indexOf('AskedServicesCarousel(')));
  });
}
