// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NOTIFY-ALL C (main2's 0377): a takedown hides the row, and a hidden row's own page answers nothing,
// so «تم إخفاء محتوى لك بعد مراجعة بلاغ» names the owner's own list, with no id. Each opens the
// reader's own screen, as «حسابي» opens it, for anyone signed in — and nothing for a guest or for an
// account not yet loaded.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart' show ProfileProjectsPage;
import 'package:shared_preferences/shared_preferences.dart';

/// The server's names (main2's NOTIFICATION_PLACES), written out here so a renamed constant fails.
const Map<String, Type> _lists = <String, Type>{
  'myProperties': MyPropertiesPage,
  'myListings': MyListingsPage,
  'myAds': MySponsoredAdsPage,
  'myRequests': MyRequestsPage,
  'myPortfolio': ProfileProjectsPage,
  'myChats': ChatsPage,
  // 0447 (owner, 13 Nov 2026): «تم إغلاق الإعلان» names the chats page's «مغلقة», with no id: the chats page, on «مغلقة» (B6).
  'myClosedChats': ChatsPage,
  // S-R (owner, 12 Nov 2026): the notice of a rating names the reader's own page of ratings, with no id.
  'ratings': RatingsPage,
  // 0451 (owner, 14 Nov 2026): a notice to a contractor about their offers names «عروضي», with no id.
  'myOffers': MyOffersPage,
};

const String _me = '+966552160052';

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

UserModel _user() => UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// The page a resolved widget stands for: the requests page arrives inside its own bar, «عروضي» under the account's cubit.
Type _pageOf(Widget w) => w is Builder
    ? MyRequestsPage
    : w is BlocProvider<UsersCubit>
        ? w.child.runtimeType
        : w.runtimeType;

Future<BuildContext> _pump(WidgetTester tester, {required String phone, UserModel? user}) async {
  late BuildContext ctx;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: [
        BlocProvider<NotificationsCubit>.value(value: _Inbox()..phone = phone),
        BlocProvider<UsersCubit>.value(value: UsersCubit()..currentUserModel = user),
      ],
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        home: Builder(builder: (BuildContext c) {
          ctx = c;
          return const Scaffold(body: SizedBox());
        }),
      ),
    ),
  ));
  return ctx;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('each own list opens with no id, and is no moderator\'s queue', () {
    expect(NotificationTarget.mine, _lists.keys.toSet());
    for (final String type in _lists.keys) {
      expect(NotificationTarget.opens(type, null), isTrue, reason: type);
      expect(NotificationTarget.opens(type, ''), isTrue, reason: type);
      expect(NotificationTarget.queues, isNot(contains(type)), reason: type);
    }
  });

  test('each names its own screen, and nothing else is an own list', () {
    final UsersCubit users = UsersCubit()..currentUserModel = _user();
    _lists.forEach((String type, Type page) {
      expect(_pageOf(ownListFor(type, _user(), users, _me)!), page, reason: type);
    });
    for (final String type in <String>['account', 'propertyQueue', 'property', 'complaint', 'nonsense']) {
      expect(ownListFor(type, _user(), users, _me), isNull, reason: type);
    }
  });

  testWidgets('a notice of ONE rating opens the ratings page on it (0458); with no id, or one that is not the API\'s, the page alone',
      (WidgetTester tester) async {
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    const String id = '01a1e09d-f496-7cb7-93c2-b057858deac9';
    final Widget? named = await resolveNotificationTarget(ctx, 'ratings', id);
    expect(named, isA<RatingsPage>());
    expect((named! as RatingsPage).focusId, id);
    for (final String? none in <String?>[null, '', 'not-an-id', 'owner/2026-01-01']) {
      final Widget? page = await resolveNotificationTarget(ctx, 'ratings', none);
      expect(page, isA<RatingsPage>(), reason: '$none');
      expect((page! as RatingsPage).focusId, isNull, reason: 'the page alone for «$none»');
    }
    // No other own list reads an id it is handed.
    final UsersCubit users = UsersCubit()..currentUserModel = _user();
    for (final String type in _lists.keys.where((String t) => t != 'ratings')) {
      expect(_pageOf(ownListFor(type, _user(), users, _me, targetId: id)!), _lists[type], reason: type);
    }
  });

  testWidgets('a signed-in reader\'s tap opens their own list', (WidgetTester tester) async {
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    for (final MapEntry<String, Type> e in _lists.entries) {
      final Widget? page = await resolveNotificationTarget(ctx, e.key, null);
      expect(page, isNotNull, reason: e.key);
      expect(_pageOf(page!), e.value, reason: e.key);
    }
    final Widget chats = (await resolveNotificationTarget(ctx, 'myChats', null))!;
    expect((chats as ChatsPage).myPhone, _me);
    expect(chats.asTab, isFalse);
    expect(chats.initialState, ChatTabState.open, reason: 'a chat\'s notice opens the open chats');
    final Widget closed = (await resolveNotificationTarget(ctx, 'myClosedChats', null))!;
    expect(<Object>[(closed as ChatsPage).myPhone, closed.asTab, closed.initialState], <Object>[_me, false, ChatTabState.closed],
        reason: '«تم إغلاق الإعلان» opens the chats page on «مغلقة»');
  });

  testWidgets('the requests list, pushed, has a bar with a way back', (WidgetTester tester) async {
    final BuildContext ctx = await _pump(tester, phone: _me, user: _user());
    final Widget page = (await resolveNotificationTarget(ctx, 'myRequests', null))!;
    Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => page));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byType(MyRequestsPage), findsOneWidget);
    expect(find.text('مشاريعي'), findsOneWidget, reason: 'the page is titled as «حسابي»\'s row (design D, 16 Nov 2026)');
    expect(find.byIcon(Icons.arrow_back), findsOneWidget);
    expect(tester.widget<MyRequestsPage>(find.byType(MyRequestsPage)).onlyMine, isTrue);
  });

  testWidgets('a guest, or an account not yet loaded, opens nothing', (WidgetTester tester) async {
    for (final ({String phone, UserModel? user}) who in <({String phone, UserModel? user})>[
      (phone: 'guest', user: _user()),
      (phone: '', user: _user()),
      (phone: _me, user: null),
    ]) {
      final BuildContext ctx = await _pump(tester, phone: who.phone, user: who.user);
      for (final String type in _lists.keys) {
        expect(await resolveNotificationTarget(ctx, type, null), isNull, reason: '$type ${who.phone} ${who.user}');
      }
    }
  });

  // The owner, 14 Nov: a tapped push opens its exact place, the notifications page behind it, through the list's own resolver
  // (the tests above). The requests list stands for the nine: the one this tree can draw («عروضي»'s own push:
  // notification_opens_my_offers_test.dart).
  RemoteMessage push(String type) => RemoteMessage(
        data: <String, dynamic>{'type': 'system', 'targetType': type, 'targetId': ''},
        notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
      );
  Future<void> settle(WidgetTester tester) async {
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('a push naming an own list opens it over the notifications page; Back goes to the list', (WidgetTester tester) async {
    await _pump(tester, phone: _me, user: _user());
    PushService.instance.tapForTesting(push('myRequests'));
    await settle(tester);
    expect(find.byType(MyRequestsPage), findsOneWidget);
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: 'the list sits behind it');
    PushService.instance.navigatorKey.currentState!.pop();
    await settle(tester);
    expect(<int>[find.byType(MyRequestsPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
  });

  testWidgets('a guest\'s push naming an own list opens nothing over the notifications page, which says so', (WidgetTester tester) async {
    await _pump(tester, phone: 'guest', user: _user());
    PushService.instance.tapForTesting(push('myRequests'));
    await settle(tester);
    expect(<int>[find.byType(MyRequestsPage).evaluate().length, find.byType(NotificationsPage).evaluate().length], <int>[0, 1]);
    expect(find.text('لم يعد هذا العنصر متاحا'), findsOneWidget);
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  });
}
