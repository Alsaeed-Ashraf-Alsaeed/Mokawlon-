// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation»,
// and «every notifcation should redirect to the exact location». A pressed notification is a notification read: a tap on its
// row has always marked it read, and now a tap on its push does too. The server sends the notice's own id with its push,
// `notificationId`; the tap marks that notice read through the inbox (POST /notifications/:id/read), so its row is drawn
// read and the bell counts it no more, and a page of the inbox read while the mark was out — the push's own arrival asks for
// one — cannot draw it unread again. In the background: the place opens as before, at once, whether the mark lands or not,
// and a mark that fails is logged, never thrown and never said. A push with no id (a chat message, which has no row; a
// server from before the id), an empty one or one that is not the API's marks nothing; nor does a push heard in the
// foreground, which nobody tapped, nor a tap below the version wall. Everything goes through PushService's own tap and
// navigator and the real inbox cubit, over a server that serves a page as its rows stand when the page is ASKED and takes a
// mark when the mark ANSWERS, so a page can be served before a mark and land after it.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart' show OfferFilter, OfferSort;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';

/// Notices, by the API's ids.
const String _n1 = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _n2 = '01a0c1d2-0000-7000-8000-0000000000e2';
const String _n3 = '01a0c1d2-0000-7000-8000-0000000000e3';

/// The words a failure of the inbox is said in (arabicNotificationsError), written out: a mark that fails says none of them.
const List<String> _failureWords = <String>[
  'تعذر الاتصال بالإنترنت، حاول مرة أخرى', 'لا تملك صلاحية عرض الإشعارات', 'الخدمة مشغولة حاليا، حاول بعد قليل', 'حدث خطأ، حاول مرة أخرى',
];

NotificationModel _notice(String id, String title, String targetType) => NotificationModel(
      id: id, type: NotificationType.requestUpdate, title: title, body: 'تفاصيل الإشعار', read: false,
      createdAt: DateTime.utc(2026, 11, 14, 9), targetType: targetType);

/// «أُغلق مشروع قدّمت عليه عرضا», naming «عروضي»; another notice, about an advert, beside it; and «عادت الطلبات», for a page
/// of its own.
final NotificationModel _offers = _notice(_n1, 'أُغلق مشروع قدّمت عليه عرضا', 'myOffers');
final NotificationModel _advert = _notice(_n2, 'تمت الموافقة على إعلانك', 'myAds');
final NotificationModel _back = _notice(_n3, 'عادت الطلبات', 'myOffers');

/// The inbox's server. A page is served as its rows stand when it is ASKED — page one [rows], with a cursor to page two
/// [nextRows] when there is one — then held on [pageGate] if one is set, so it can land after a mark it was served before. A
/// mark is taken when it ANSWERS, after [markGate], and fails when [markDown]. The badge counts what is unread when it is
/// asked. Every call recorded in [asked]; each page's unread rows, as served, in [served].
class _Server implements NotificationsInbox {
  _Server(this.rows, this.unread, {this.nextRows = const <NotificationModel>[]});
  final List<NotificationModel> rows;
  final List<NotificationModel> nextRows;
  final Set<String> unread;
  final List<String> asked = <String>[];
  final List<Set<String>> served = <Set<String>>[];
  Completer<void>? pageGate;
  Completer<void>? markGate;
  bool markDown = false;
  StreamController<UnreadSnapshot>? _badge;

  /// The notices asked to be marked read, in order.
  List<String> get marks => <String>[for (final String a in asked) if (a.startsWith('read ')) a.substring(5)];

  @override
  Set<NotificationType> muted = const <NotificationType>{};

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    final bool next = startAfter != null;
    asked.add(next ? 'more' : 'page');
    final List<NotificationModel> page = <NotificationModel>[
      for (final NotificationModel r in next ? nextRows : rows) r.copyWith(read: !unread.contains(r.id)),
    ];
    served.add(<String>{for (final NotificationModel r in page) if (!r.read) r.id});
    final Completer<void>? gate = pageGate;
    if (gate != null) await gate.future;
    final bool more = !next && nextRows.isNotEmpty;
    return NotificationsPageResult(notifications: page, cursor: more ? const PageCursor('page-two') : null, completed: !more);
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) {
    final StreamController<UnreadSnapshot> badge = StreamController<UnreadSnapshot>();
    _badge = badge;
    badge.onListen = recount;
    return badge.stream;
  }

  @override
  void recount() {
    asked.add('recount');
    _badge?.add(UnreadSnapshot.counted(count: unread.length, capped: false));
  }

  @override
  Future<void> markAsRead({required String phone, required String id}) async {
    asked.add('read $id');
    final Completer<void>? gate = markGate;
    if (gate != null) await gate.future;
    if (markDown) throw const ApiException(0, 'network');
    unread.remove(id);
  }

  @override
  Future<int> markAllAsRead(String phone) async => throw UnimplementedError('not asked here');

  @override
  Future<void> delete({required String phone, required String id}) async => throw UnimplementedError('not asked here');
}

/// «عروضي»'s reads: each first page counted; nothing goes to a server.
class _Offers extends UsersCubit {
  int firstPages = 0;
  @override
  Future<void> paginateMyOffers({OfferFilter? filter, OfferSort? sort, bool reset = false}) async {
    if (reset) firstPages++;
  }
}

UserModel _user() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// J3 for the one conversation a chat message names.
class _Chats implements ChatStore {
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => ChatThreadModel(
        id: chatId,
        participants: const <String>[_me, _other],
        participantNames: const <String, String>{_other: 'مقاول التجربة'},
        lastMessageText: 'مرحبا',
        lastMessageAt: DateTime.utc(2026, 11, 14, 9),
        lastMessageSender: _other,
        unread: const <String, int>{},
      );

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

/// Every route that was pushed, by name: what a tap opened, as the navigator saw it. A page a notice opens has none.
class _Pushes extends NavigatorObserver {
  final List<String?> names = <String?>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) => names.add(route.settings.name);
}

/// A notice's push as the server sends it: its type, its place («عروضي», or none), and — from the server that sends one —
/// its notice's id.
RemoteMessage _push({Object? id = _n1, bool withId = true, String place = 'myOffers'}) => RemoteMessage(
      data: <String, dynamic>{
        'type': 'requestUpdate', 'targetType': place, 'targetId': '',
        if (withId) 'notificationId': id,
      },
      notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
    );

/// A chat message's push: the conversation and the type `newMessage`; [id] as a server that wrongly sent one would.
RemoteMessage _message({String? id}) => RemoteMessage(
      data: <String, dynamic>{'type': 'newMessage', 'targetType': 'chat', 'targetId': _chat, if (id != null) 'notificationId': id},
      notification: const RemoteNotification(title: 'مقاول التجربة', body: 'مرحبا'),
    );

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The toasts' and the in-app banners' own seconds, run out, so a test leaves nothing pending.
Future<void> _timersGone(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

NavigatorState get _navigator => PushService.instance.navigatorKey.currentState!;

/// Whether the row of notice [id] is drawn read, on the list on screen.
bool _drawnRead(WidgetTester tester, String id) => tester
    .widgetList<NotificationTile>(find.byType(NotificationTile))
    .singleWhere((NotificationTile t) => t.notification.id == id)
    .notification
    .read;

/// Whether the row of notice [id] is held read: what the list draws from, while a place covers it (a list covered is not
/// laid out, so its rows are not drawn again until it is shown).
bool _heldRead(_World w, String id) => w.inbox.notifications.singleWhere((NotificationModel n) => n.id == id).read;

/// What the bell on the first screen says, as a screen reader hears it: «الإشعارات، N غير مقروء», or «الإشعارات» at none.
String _bell(WidgetTester tester) => tester
    .widget<Semantics>(find
        .descendant(of: find.byType(NotificationsBell, skipOffstage: false), matching: find.byType(Semantics, skipOffstage: false))
        .first)
    .properties
    .label!;

/// The app as a tap meets it: the real inbox cubit over [server], the account's cubit and the chats' above the navigator
/// PushService owns; the first screen carries the bell.
class _World {
  _World(List<NotificationModel> rows, Set<String> unread) : server = _Server(rows, unread);
  final _Server server;
  late final NotificationsCubit inbox = NotificationsCubit(inbox: server);
  final _Offers users = _Offers()..currentUserModel = _user();
  late final ChatCubit chat = ChatCubit(store: _Chats());
  final _Pushes seen = _Pushes();

  Future<void> pump(WidgetTester tester) async {
    addTearDown(inbox.close);
    addTearDown(users.close);
    addTearDown(chat.close);
    inbox.start(_me);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>.value(value: inbox),
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: MaterialApp(
          navigatorKey: PushService.instance.navigatorKey,
          navigatorObservers: <NavigatorObserver>[seen],
          home: const Scaffold(body: Column(children: <Widget>[Text('الرئيسية'), NotificationsBell()])),
        ),
      ),
    ));
    await _settle(tester);
  }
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

  group('A TAPPED PUSH', () {
    testWidgets('CARRYING ITS NOTICE\'S ID marks that notice read, once, by that id: its row is drawn read, the other stays '
        'unread, and the bell counts one less; the place opens over the list as before', (WidgetTester tester) async {
      final _World w = _World(<NotificationModel>[_offers, _advert], <String>{_n1, _n2});
      await w.pump(tester);
      expect(_bell(tester), 'الإشعارات، 2 غير مقروء');
      w.seen.names.clear();

      PushService.instance.tapForTesting(_push());
      await _settle(tester);
      expect(w.seen.names, <String?>[notificationsRouteName, null], reason: 'the list, then «عروضي» over it');
      expect(find.byType(MyOffersPage), findsOneWidget);
      expect(w.server.marks, <String>[_n1], reason: 'one mark, of the notice the push named');
      expect(<bool>[_heldRead(w, _n1), _heldRead(w, _n2)], <bool>[true, false], reason: 'the list under the place');
      expect(_bell(tester), 'الإشعارات، 1 غير مقروء');

      _navigator.pop();
      await _settle(tester);
      expect(find.byType(NotificationsPage), findsOneWidget, reason: 'Back lands on the list');
      expect(<bool>[_drawnRead(tester, _n1), _drawnRead(tester, _n2)], <bool>[true, false], reason: 'and the list, read again');
      expect(w.server.marks, <String>[_n1], reason: 'nothing marked twice');
    });

    for (final bool markFirst in <bool>[true, false]) {
      testWidgets('A RELOAD RACING THE MARK does not bring the unread back to the list on screen: a page served before the '
          'server took the mark, landing ${markFirst ? 'after' : 'before'} the mark lands', (WidgetTester tester) async {
        final _World w = _World(<NotificationModel>[_offers], <String>{_n1});
        await w.pump(tester);
        // The notice came while the app was open, and the list was read: its row held, unread.
        await w.inbox.loadFirstPage();
        await tester.pump();
        expect(_bell(tester), 'الإشعارات، 1 غير مقروء');
        final Completer<void> page = Completer<void>();
        final Completer<void> mark = Completer<void>();
        w.server
          ..pageGate = page
          ..markGate = mark;
        w.seen.names.clear();

        // A notice naming no place: the list alone is opened, on screen, while the page and the mark race.
        PushService.instance.tapForTesting(_push(place: ''));
        await _settle(tester);
        expect(w.seen.names, <String?>[notificationsRouteName]);
        expect(w.server.marks, <String>[_n1], reason: 'the mark is out');
        expect(w.server.served.last, <String>{_n1}, reason: 'the racing page was served with the row unread, or this proves nothing');
        expect(_drawnRead(tester, _n1), isTrue, reason: 'drawn read at once, while the mark is out');

        for (final Completer<void> answer in markFirst ? <Completer<void>>[mark, page] : <Completer<void>>[page, mark]) {
          answer.complete();
          await _settle(tester);
          expect(_drawnRead(tester, _n1), isTrue, reason: '${identical(answer, page) ? 'the stale page' : 'the mark'} landed');
        }
        expect(_bell(tester), 'الإشعارات', reason: 'the bell, asked again once the mark landed, counts none');
      });
    }

    testWidgets('WITH NO ID, A NULL ONE, AN EMPTY ONE, ONE OF SPACES, ONE NOT THE API\'S OR ONE THAT IS NOT A STRING, nothing '
        'is marked, and the tap does what it did: the list, and the place over it', (WidgetTester tester) async {
      final _World w = _World(<NotificationModel>[_offers], <String>{_n1});
      await w.pump(tester);
      for (final ({String why, RemoteMessage push}) arm in <({String why, RemoteMessage push})>[
        (why: 'no id: a server before the id', push: _push(withId: false)),
        (why: 'a null id', push: _push(id: null)),
        (why: 'an empty id', push: _push(id: '')),
        (why: 'an id of spaces', push: _push(id: '   ')),
        (why: 'a Firestore document\'s id', push: _push(id: 'k3VdQ9xLm2Rt7YpZ1aBc')),
        (why: 'an API id with a space after it', push: _push(id: '$_n1 ')),
        (why: 'a number', push: _push(id: 7)),
      ]) {
        w.seen.names.clear();
        PushService.instance.tapForTesting(arm.push);
        await _settle(tester);
        expect(w.seen.names, <String?>[notificationsRouteName, null], reason: '${arm.why}: as before');
        expect(w.server.marks, isEmpty, reason: arm.why);
        expect(_heldRead(w, _n1), isFalse, reason: arm.why);
        _navigator.popUntil((Route<dynamic> r) => r.isFirst);
        await _settle(tester);
      }
      // The control: the same tap with the notice's id marks it.
      PushService.instance.tapForTesting(_push());
      await _settle(tester);
      expect(w.server.marks, <String>[_n1]);
    });

    testWidgets('A CHAT MESSAGE marks nothing, one that carried an id as well; nor does a push heard in the foreground, which '
        'nobody tapped; nor a tap below the version wall', (WidgetTester tester) async {
      final _World w = _World(<NotificationModel>[_offers], <String>{_n1});
      await w.pump(tester);
      for (final String? id in <String?>[null, _n1]) {
        w.seen.names.clear();
        PushService.instance.tapForTesting(_message(id: id));
        await _settle(tester);
        expect(w.seen.names, <String?>[null], reason: 'its room, alone, as before');
        expect(find.byType(ChatRoomPage), findsOneWidget);
        expect(w.server.marks, isEmpty, reason: 'a chat message with ${id == null ? 'no id' : 'an id'}');
        _navigator.popUntil((Route<dynamic> r) => r.isFirst);
        await _settle(tester);
      }

      PushService.instance.foregroundForTesting(_push());
      await _settle(tester);
      expect(w.server.marks, isEmpty, reason: 'heard, not tapped');
      await _timersGone(tester);

      AppVersionGate.current = AppVersionStatus.outdated(
          currentBuild: 5, minimumBuild: 6, updateUrl: 'https://play.google.com/store/apps/details?id=com.mokawlon78.real_state');
      PushService.instance.tapForTesting(_push());
      await _settle(tester);
      expect(w.server.marks, isEmpty, reason: 'below the wall a tap does nothing');
      // The control: the same tap on a supported build marks it.
      AppVersionGate.current = AppVersionStatus.ok;
      PushService.instance.tapForTesting(_push());
      await _settle(tester);
      expect(w.server.marks, <String>[_n1]);
    });

    testWidgets('A MARK THAT FAILS still lets the place open, at once; it is logged, never thrown and never said, and the row is '
        'drawn unread again, as the server holds it', (WidgetTester tester) async {
      final _World w = _World(<NotificationModel>[_offers], <String>{_n1});
      await w.pump(tester);
      await w.inbox.loadFirstPage();
      await tester.pump();
      final Completer<void> mark = Completer<void>();
      w.server
        ..markDown = true
        ..markGate = mark;
      w.seen.names.clear();

      PushService.instance.tapForTesting(_push());
      await _settle(tester);
      expect(<Object>[w.seen.names, find.byType(MyOffersPage).evaluate().length], <Object>[<String?>[notificationsRouteName, null], 1],
          reason: 'the place does not wait for the mark');
      expect(_heldRead(w, _n1), isTrue, reason: 'read while the mark is out');

      mark.complete();
      await _settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(MyOffersPage), findsOneWidget, reason: 'the place stays');
      for (final String words in _failureWords) {
        expect(find.text(words, skipOffstage: false), findsNothing, reason: 'a failed mark says nothing: «$words»');
      }
      expect(_heldRead(w, _n1), isFalse, reason: 'unread again, as the server holds it');
      expect(_bell(tester), 'الإشعارات، 1 غير مقروء');
      _navigator.pop();
      await _settle(tester);
      expect(_drawnRead(tester, _n1), isFalse, reason: 'and drawn so, on the list Back lands on');
      await _timersGone(tester);
    });

    testWidgets('THE LAUNCH TAP marks its notice read too, once: a launch tap is spent once', (WidgetTester tester) async {
      final _World w = _World(<NotificationModel>[_offers], <String>{_n1});
      await w.pump(tester);
      PushService.instance.phoneForTesting = '';
      PushService.instance.launchMessageForTesting = _push();
      w.seen.names.clear();
      PushService.instance.routeLaunchTap(phone: _me);
      await _settle(tester);
      expect(w.seen.names, <String?>[notificationsRouteName, null], reason: 'the list, then the place over it');
      expect(w.server.marks, <String>[_n1]);
      expect(_heldRead(w, _n1), isTrue);
      PushService.instance.routeLaunchTap(phone: _me);
      await _settle(tester);
      expect(w.server.marks, <String>[_n1], reason: 'spent once');
    });
  });

  group('THE INBOX\'S MARK BY ID', () {
    Future<NotificationsCubit> started(_Server server) async {
      final NotificationsCubit cubit = NotificationsCubit(inbox: server)..start(_me);
      addTearDown(cubit.close);
      await pumpEventQueue();
      return cubit;
    }

    bool readIn(NotificationsCubit cubit, String id) => cubit.notifications.firstWhere((NotificationModel n) => n.id == id).read;

    test('a row held and unread is drawn read at once and marked once, and the bell is asked again only once the mark lands; '
        'a row held and read is not written again; a notice not held is marked all the same', () async {
      final _Server server = _Server(<NotificationModel>[_offers, _advert], <String>{_n1});
      final NotificationsCubit cubit = await started(server);
      await cubit.loadFirstPage();
      server.asked.clear();
      final Completer<void> gate = Completer<void>();
      server.markGate = gate;

      final Future<void> marking = cubit.markReadById(_n1);
      expect(readIn(cubit, _n1), isTrue, reason: 'at once');
      await pumpEventQueue();
      expect(server.asked, <String>['read $_n1'], reason: 'the bell is not asked before the server took the mark');
      gate.complete();
      await marking;
      await pumpEventQueue();
      expect(server.asked, <String>['read $_n1', 'recount']);
      expect(cubit.unreadCount, 0);

      server.markGate = null;
      await cubit.markReadById(_n2);
      expect(server.marks, <String>[_n1], reason: 'a row held and read: a write that changes nothing');
      await cubit.markReadById(_n3);
      expect(server.marks, <String>[_n1, _n3], reason: 'a notice the list does not hold is marked on the server');
    });

    test('nothing for nobody signed in, and nothing for no id', () async {
      final _Server server = _Server(<NotificationModel>[_offers], <String>{_n1});
      final NotificationsCubit idle = NotificationsCubit(inbox: server);
      addTearDown(idle.close);
      await idle.markReadById(_n1);
      final NotificationsCubit cubit = await started(server);
      await cubit.markReadById('');
      expect(server.marks, isEmpty);
      // The control: signed in, with the id.
      await cubit.markReadById(_n1);
      expect(server.marks, <String>[_n1]);
    });

    for (final bool markFirst in <bool>[true, false]) {
      test('A FIRST PAGE READ WHILE THE MARK IS OUT, served before the server took it and landing ${markFirst ? 'after' : 'before'} '
          'the mark, draws the row read', () async {
        final _Server server = _Server(<NotificationModel>[_offers], <String>{_n1});
        final NotificationsCubit cubit = await started(server);
        final Completer<void> page = Completer<void>();
        final Completer<void> mark = Completer<void>();
        server
          ..pageGate = page
          ..markGate = mark;
        final Future<void> reading = cubit.loadFirstPage(force: true);
        final Future<void> marking = cubit.markReadById(_n1);
        await pumpEventQueue();
        expect(server.served.single, <String>{_n1}, reason: 'served before the mark: the row unread, or this proves nothing');
        for (final Completer<void> answer in markFirst ? <Completer<void>>[mark, page] : <Completer<void>>[page, mark]) {
          answer.complete();
          await pumpEventQueue();
        }
        await Future.wait(<Future<void>>[reading, marking]);
        expect(readIn(cubit, _n1), isTrue);
      });

      test('A NEXT PAGE READ WHILE THE MARK IS OUT, served before the server took it and landing ${markFirst ? 'after' : 'before'} '
          'the mark, draws the row read', () async {
        final _Server server = _Server(<NotificationModel>[_advert], <String>{_n2, _n3}, nextRows: <NotificationModel>[_back]);
        final NotificationsCubit cubit = await started(server);
        await cubit.loadFirstPage();
        final Completer<void> page = Completer<void>();
        final Completer<void> mark = Completer<void>();
        server
          ..pageGate = page
          ..markGate = mark;
        final Future<void> reading = cubit.loadMore();
        final Future<void> marking = cubit.markReadById(_n3);
        await pumpEventQueue();
        expect(<Object>[server.asked.where((String a) => a == 'more').length, server.served.last], <Object>[1, <String>{_n3}],
            reason: 'the next page served before the mark, or this proves nothing');
        for (final Completer<void> answer in markFirst ? <Completer<void>>[mark, page] : <Completer<void>>[page, mark]) {
          answer.complete();
          await pumpEventQueue();
        }
        await Future.wait(<Future<void>>[reading, marking]);
        expect(<bool>[readIn(cubit, _n2), readIn(cubit, _n3)], <bool>[false, true]);
      });
    }

    test('A MARK THAT FAILS is quiet: it throws nothing and says nothing; the row held is unread again; the next page draws it '
        'as the server holds it; the row\'s own tap still says its failure (the control)', () async {
      final _Server server = _Server(<NotificationModel>[_offers, _advert], <String>{_n1, _n2})..markDown = true;
      final NotificationsCubit cubit = await started(server);
      await cubit.loadFirstPage();
      final List<NotificationsStates> states = <NotificationsStates>[];
      final StreamSubscription<NotificationsStates> sub = cubit.stream.listen(states.add);
      addTearDown(sub.cancel);

      await cubit.markReadById(_n1);
      await pumpEventQueue();
      expect(states.whereType<NotificationsActionFailureState>(), isEmpty, reason: 'nothing said');
      expect(readIn(cubit, _n1), isFalse, reason: 'unread again');
      await cubit.loadFirstPage(force: true);
      expect(readIn(cubit, _n1), isFalse, reason: 'the mark let go: the page draws what the server holds');

      await cubit.markAsRead(cubit.notifications.firstWhere((NotificationModel n) => n.id == _n2));
      await pumpEventQueue();
      expect(states.whereType<NotificationsActionFailureState>().map((NotificationsActionFailureState s) => s.operation),
          <String>['markAsRead'], reason: 'the row\'s tap says it, as it always did');
      expect(readIn(cubit, _n2), isFalse);
    });

    test('THE ROW\'S OWN TAP holds its mark against a page read meanwhile too: one rule for both doors', () async {
      final _Server server = _Server(<NotificationModel>[_offers], <String>{_n1});
      final NotificationsCubit cubit = await started(server);
      await cubit.loadFirstPage();
      final Completer<void> page = Completer<void>();
      final Completer<void> mark = Completer<void>();
      server
        ..pageGate = page
        ..markGate = mark;
      final Future<void> marking = cubit.markAsRead(cubit.notifications.single);
      final Future<void> reading = cubit.loadFirstPage(force: true);
      await pumpEventQueue();
      expect(server.served.last, <String>{_n1}, reason: 'served before the mark, or this proves nothing');
      mark.complete();
      await pumpEventQueue();
      page.complete();
      await Future.wait(<Future<void>>[marking, reading]);
      expect(cubit.notifications.single.read, isTrue);
    });
  });
}
