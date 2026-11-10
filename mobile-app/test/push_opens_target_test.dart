// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 6 Nov 2026: "notifcation all of them should work even if the app is on and in the
// forgruoud". A push tap, from the tray or from the in-app banner while the app is open, must do something.
//
// The owner, 10 Nov 2026: a notification pressed "should open the notifications page", and each one there
// redirects to its linked page; and, asked where a tapped push should land, "Notifications page only". So a tap
// lands on the notifications page and on NOTHING else: the row there opens the linked page, through the list's own
// resolver. A push with no target, a target that is gone and a read that fails land the same way.
import 'dart:io';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart' show notificationsRouteName;
import 'package:shared_preferences/shared_preferences.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000a1';

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

/// Every route that was pushed, by name: what a tap opened, as the navigator saw it.
class _Pushes extends NavigatorObserver {
  final List<String?> names = <String?>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) => names.add(route.settings.name);
}

RemoteMessage _push(String targetType, String targetId) => RemoteMessage(
      data: <String, dynamic>{'type': 'system', 'targetType': targetType, 'targetId': targetId},
      notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
    );

Future<void> _pump(WidgetTester tester, _Pushes seen) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<NotificationsCubit>(
      create: (_) => _Inbox(),
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        navigatorObservers: <NavigatorObserver>[seen],
        home: const Scaffold(body: SizedBox()),
      ),
    ),
  ));
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  // Every kind of target the inbox opens, one that is gone, one that is broken, an account, an own list and none.
  for (final String type in <String>['property', 'listing', 'sponsoredAd', 'request', 'worker', 'good', 'account', 'gone', 'broken', '']) {
    testWidgets('a "$type" push lands on the notifications page and on nothing else', (WidgetTester tester) async {
      final _Pushes seen = _Pushes();
      await _pump(tester, seen);
      PushService.instance.tapForTesting(_push(type, type.isEmpty ? '' : _id));
      await _settle(tester);
      expect(find.byType(NotificationsPage), findsOneWidget, reason: 'the tap lands on the list');
      expect(seen.names, <String?>['/', notificationsRouteName], reason: 'one route was opened, and it is the list');
      // Back from the list is the screen the user was on.
      tester.state<NavigatorState>(find.byType(Navigator)).pop();
      await _settle(tester);
      expect(find.byType(NotificationsPage), findsNothing);
    });
  }

  testWidgets('a second push tapped while the notifications page is open adds no second copy of it', (WidgetTester tester) async {
    final _Pushes seen = _Pushes();
    await _pump(tester, seen);
    PushService.instance.tapForTesting(_push('', ''));
    await _settle(tester);
    PushService.instance.tapForTesting(_push('property', _id));
    await _settle(tester);
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: 'the list was stacked twice');
    expect(seen.names, <String?>['/', notificationsRouteName]);
  });

  test('HOME ORDER (the owner, 6 Nov): the contractors\' ideas come below the projects', () {
    final String feed = File('lib/ui/widgets/home/home_feed.dart').readAsStringSync();
    expect(feed.indexOf("'المشاريع المعروضة'"), greaterThan(0));
    expect(feed.indexOf("'أفكار من أعمال المقاولين'"), greaterThan(feed.indexOf("'المشاريع المعروضة'")));
    expect(feed.indexOf('IdeasCarousel('), greaterThan(feed.indexOf('AskedServicesCarousel(')));
  });
}
