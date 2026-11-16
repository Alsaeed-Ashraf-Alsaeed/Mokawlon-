// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation»,
// then «every notifcation should redirect to the exact location». A notice to a contractor about their offers rather than one
// project's page — a project they quoted on hidden, closed or deleted, «عادت الطلبات», the other party away or back — names
// the place `myOffers` (0451), with no id. Its row, tapped, opens «عروضي» over the list, and its push opens it with the
// notifications page behind it, so Back lands on the list; both on the account's own cubit, as «حسابي» opens it. A guest, or
// an account not yet loaded, gets no page, and is told so on the list. A place this build does not know, a near miss of this
// one among them, is no target: it opens nothing and says nothing, and nothing throws. The wire word is written out here, so
// a renamed constant fails this file instead of agreeing with itself. Rows are tapped as a finger taps them; a push goes
// through PushService's own tap and navigator, as the app's does.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart' show OfferFilter, OfferSort;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart' show notificationsRouteName;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

/// The server's word for the place (0451's notification_place), written out.
const String _place = 'myOffers';

/// The row's own words, written out here so a reworded constant fails this file instead of agreeing with itself.
const String _gone = 'لم يعد هذا العنصر متاحا';

/// «عروضي»'s reads: each first page asked for (a reset) counted; nothing goes to a server.
class _Offers extends UsersCubit {
  int firstPages = 0;

  @override
  Future<void> paginateMyOffers({OfferFilter? filter, OfferSort? sort, bool reset = false}) async {
    if (reset) firstPages++;
  }
}

/// The inbox: the rows a test hands it, each row marked read recorded, each arrival it is told of counted; nothing goes to a
/// server.
class _Inbox extends NotificationsCubit {
  _Inbox([this.rows = const <NotificationModel>[]]);
  final List<NotificationModel> rows;
  final List<String> marked = <String>[];
  int heard = 0;

  @override
  Future<void> loadFirstPage({bool force = false}) async {
    notifications = List<NotificationModel>.of(rows);
    emit(NotificationsLoadedState(notifications: notifications, completed: true));
  }

  @override
  Future<void> refresh() async {}

  @override
  void heardOfArrival() => heard++;

  @override
  Future<void> markAsRead(NotificationModel notification) async => marked.add(notification.id);
}

UserModel _user() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

NotificationModel _row(String targetType, {required String id, required String title}) => NotificationModel.fromJson(
      <String, dynamic>{
        'type': 'requestUpdate', 'title': title, 'body': 'تجد عروضك كلها في «عروضي»', 'read': false,
        'createdAt': '2026-11-14T09:00:00.000Z', 'targetType': targetType, 'targetId': null,
      },
      id: id,
    );

RemoteMessage _notice(String type, String targetType) => RemoteMessage(
      data: <String, dynamic>{'type': type, 'targetType': targetType, 'targetId': ''},
      notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
    );

/// Every route that was pushed, by name: what a tap opened, as the navigator saw it. A page a notice opens has none.
class _Pushes extends NavigatorObserver {
  final List<String?> names = <String?>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) => names.add(route.settings.name);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The toast's (or an in-app banner's) own seconds, run out, so a test leaves nothing pending.
Future<void> _timersGone(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

NavigatorState get _navigator => PushService.instance.navigatorKey.currentState!;

/// The app as a tap meets it: the app-wide cubits above the navigator PushService owns, [home] its first screen. A fresh
/// tree each time: a navigator kept from an earlier pump would keep its first route, and the home it was built with.
Future<void> _pump(WidgetTester tester, _Inbox inbox, UsersCubit users, {_Pushes? seen, Widget? home}) async {
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>.value(value: inbox),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        navigatorObservers: <NavigatorObserver>[if (seen != null) seen],
        home: home ?? const Scaffold(body: Text('الرئيسية')),
      ),
    ),
  ));
  await _settle(tester);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // A tap that lands on nothing fails the test: one that missed would let a test pass that never pressed the row it names.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  test('THE PLACE is the word `myOffers`, the reader\'s own, opened with no id; a row naming it opens and is never «gone»', () {
    expect(NotificationTarget.myOffers, _place);
    expect(<bool>[
      NotificationTarget.mine.contains(_place),
      NotificationTarget.withoutId.contains(_place),
      NotificationTarget.queues.contains(_place),
      NotificationTarget.content.contains(_place),
    ], <bool>[true, true, false, false]);
    for (final String? none in <String?>[null, '']) {
      final NotificationModel row = NotificationModel.fromJson(
          <String, dynamic>{'type': 'requestUpdate', 'title': 't', 'body': 'b', 'read': false, 'targetType': _place, 'targetId': none},
          id: 'n1');
      expect(<Object?>[row.targetType, row.targetId, row.hasTarget, row.isGone], <Object?>[_place, null, true, false],
          reason: '$none');
    }
  });

  testWidgets('ITS ROW, TAPPED, is marked read and opens «عروضي» over the list, on the account\'s own cubit, which reads its '
      'first page; Back goes to the list', (WidgetTester tester) async {
    final _Offers users = _Offers()..currentUserModel = _user();
    final _Inbox inbox = _Inbox(<NotificationModel>[_row(_place, id: 'n1', title: 'أُغلق مشروع قدّمت عليه عرضا')])..phone = _me;
    await _pump(tester, inbox, users, home: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()));
    expect(find.text('اضغط للعرض'), findsOneWidget, reason: 'the row says it opens something');

    await tester.tap(find.text('أُغلق مشروع قدّمت عليه عرضا'));
    await _settle(tester);
    expect(find.byType(MyOffersPage), findsOneWidget);
    expect(BlocProvider.of<UsersCubit>(tester.element(find.byType(MyOffersPage))), same(users),
        reason: 'the account\'s own cubit, as «حسابي» hands it');
    expect(<Object>[inbox.marked, users.firstPages, find.text(_gone).evaluate().length], <Object>[<String>['n1'], 1, 0]);

    _navigator.pop();
    await _settle(tester);
    expect(<int>[find.byType(MyOffersPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
  });

  testWidgets('ITS PUSH, TAPPED, opens «عروضي» with the notifications page behind it; a push heard while it is on screen reads '
      'it again; Back lands on the list', (WidgetTester tester) async {
    for (final String type in <String>['requestUpdate', 'moderation', 'system']) {
      final _Offers users = _Offers()..currentUserModel = _user();
      final _Inbox inbox = _Inbox()..phone = _me;
      final _Pushes seen = _Pushes();
      await _pump(tester, inbox, users, seen: seen);
      seen.names.clear();

      PushService.instance.tapForTesting(_notice(type, _place));
      await _settle(tester);
      expect(seen.names, <String?>[notificationsRouteName, null], reason: '$type: the list, then «عروضي» over it, and nothing else');
      expect(find.byType(MyOffersPage), findsOneWidget, reason: type);
      expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: '$type: the list sits behind it');
      expect(BlocProvider.of<UsersCubit>(tester.element(find.byType(MyOffersPage))), same(users), reason: type);
      expect(<int>[users.firstPages, inbox.heard], <int>[1, 1], reason: '$type: its first page read; the inbox told of the notice');

      // The owner, 12 Nov 2026: «every push FCM notification should refresh its relevant page» — the page on screen reads again.
      PushService.instance.foregroundForTesting(_notice(type, _place));
      await _settle(tester);
      expect(users.firstPages, 2, reason: '$type: a push heard reads «عروضي» on screen again');
      await _timersGone(tester);

      _navigator.pop();
      await _settle(tester);
      expect(<int>[find.byType(MyOffersPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1],
          reason: '$type: Back lands on the list');
      _navigator.popUntil((Route<dynamic> r) => r.isFirst);
      await _settle(tester);
    }
  });

  testWidgets('A GUEST, OR AN ACCOUNT NOT YET LOADED, gets no page: the resolver opens nothing, the push keeps the list on top '
      'and says «لم يعد هذا العنصر متاحا», the row says it too, and «عروضي» reads nothing', (WidgetTester tester) async {
    for (final ({String phone, UserModel? user}) who in <({String phone, UserModel? user})>[
      (phone: 'guest', user: _user()),
      (phone: '', user: _user()),
      (phone: _me, user: null),
    ]) {
      final _Offers users = _Offers()..currentUserModel = who.user;
      final _Inbox inbox = _Inbox()..phone = who.phone;
      final _Pushes seen = _Pushes();
      await _pump(tester, inbox, users, seen: seen);
      seen.names.clear();
      final String why = '«${who.phone}» ${who.user == null ? 'not loaded' : 'loaded'}';
      expect(await resolveNotificationTarget(tester.element(find.text('الرئيسية')), _place, null), isNull, reason: why);

      PushService.instance.tapForTesting(_notice('requestUpdate', _place));
      await _settle(tester);
      expect(seen.names, <String?>[notificationsRouteName], reason: '$why: the list, and nothing over it');
      expect(<int>[find.byType(MyOffersPage).evaluate().length, find.text(_gone).evaluate().length], <int>[0, 1], reason: why);
      expect(users.firstPages, 0, reason: why);
      await _timersGone(tester);
      _navigator.popUntil((Route<dynamic> r) => r.isFirst);
      await _settle(tester);
    }

    // The row, for a guest: marked read as every row's tap marks it, then said, and nothing opened.
    final _Offers users = _Offers()..currentUserModel = _user();
    final _Inbox inbox = _Inbox(<NotificationModel>[_row(_place, id: 'n2', title: 'عادت الطلبات')])..phone = 'guest';
    await _pump(tester, inbox, users, home: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()));
    await tester.tap(find.text('عادت الطلبات'));
    await _settle(tester);
    expect(<Object>[find.byType(MyOffersPage).evaluate().length, find.text(_gone).evaluate().length, inbox.marked, users.firstPages],
        <Object>[0, 1, <String>['n2'], 0]);
    await _timersGone(tester);

    // The control: the same row and resolver, for the account signed in and loaded, opens «عروضي».
    inbox.phone = _me;
    expect(await resolveNotificationTarget(tester.element(find.byType(NotificationsPage)), _place, null), isA<BlocProvider<UsersCubit>>());
  });

  testWidgets('A PLACE THIS BUILD DOES NOT KNOW — a near miss of this one among them — parses to no target: its row opens '
      'nothing and says nothing, its push opens the list alone and says nothing, and nothing throws', (WidgetTester tester) async {
    const List<String> strangers = <String>[
      'myOffer', 'MyOffers', 'myoffers', 'myOffers ', ' myOffers', 'my_offers', 'myOffersQueue', 'a place this build has never heard of',
    ];
    for (final String place in strangers) {
      final NotificationModel row = _row(place, id: 'x', title: 't');
      expect(<Object?>[row.targetType, row.hasTarget, row.isGone], <Object?>[place, false, false], reason: '«$place»');
    }

    final _Offers users = _Offers()..currentUserModel = _user();
    final _Inbox inbox = _Inbox()..phone = _me;
    final _Pushes seen = _Pushes();
    await _pump(tester, inbox, users, seen: seen);
    expect(await resolveNotificationTarget(tester.element(find.text('الرئيسية')), 'myOffer', null), isNull);
    for (final String place in strangers) {
      seen.names.clear();
      PushService.instance.tapForTesting(_notice('requestUpdate', place));
      await _settle(tester);
      expect(tester.takeException(), isNull, reason: '«$place»');
      expect(seen.names, <String?>[notificationsRouteName], reason: '«$place»: the list alone');
      expect(<int>[find.byType(MyOffersPage).evaluate().length, find.text(_gone).evaluate().length], <int>[0, 0], reason: '«$place»');
      _navigator.popUntil((Route<dynamic> r) => r.isFirst);
      await _settle(tester);
    }
    expect(users.firstPages, 0);

    // Its row, tapped: marked read, as every row's tap marks it, and nothing more.
    final _Inbox rows = _Inbox(<NotificationModel>[_row('myOffer', id: 'n3', title: 'عرض قديم')])..phone = _me;
    await _pump(tester, rows, _Offers()..currentUserModel = _user(),
        home: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()));
    expect(find.text('اضغط للعرض'), findsNothing, reason: 'a row naming nothing this build knows does not offer to open');
    await tester.tap(find.text('عرض قديم'));
    await _settle(tester);
    expect(<Object?>[tester.takeException(), find.byType(MyOffersPage).evaluate().length, find.text(_gone).evaluate().length, rows.marked],
        <Object?>[null, 0, 0, <String>['n3']]);
  });
}
