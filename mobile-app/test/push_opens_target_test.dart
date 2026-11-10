// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 6 Nov 2026: "notifcation all of them should work even if the app is on and in the
// forgruoud". A push tap, from the tray or from the in-app banner while the app is open, opens the
// page its target names, through the inbox's own resolver.
//
// The owner, 10 Nov 2026: a notification pressed "should open the notifications page", and each one there
// redirects to its linked page. So the notifications page is ALWAYS opened, and the linked page goes on top of
// it: a tap lands on what the notice is about, and Back is the list. A push with no target, a target that is
// gone and a read that fails stop at the list.
import 'dart:io';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000a1';

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

class _Target extends StatelessWidget {
  const _Target(this.label);
  final String label;
  @override
  Widget build(BuildContext context) => Scaffold(body: Text(label));
}

RemoteMessage _push(String targetType, String targetId) => RemoteMessage(
      data: <String, dynamic>{'type': 'system', 'targetType': targetType, 'targetId': targetId},
      notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
    );

Future<void> _pump(WidgetTester tester) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<NotificationsCubit>(
      create: (_) => _Inbox(),
      child: MaterialApp(navigatorKey: PushService.instance.navigatorKey, home: const Scaffold(body: SizedBox())),
    ),
  ));
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final List<String> asked = <String>[];
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    asked.clear();
    PushService.instance.resolveTarget = (BuildContext context, String type, String id) async {
      asked.add('$type $id');
      if (type == 'broken') throw StateError('read failed');
      return type == 'gone' ? null : _Target('$type $id');
    };
  });
  tearDown(() => PushService.instance.resolveTarget = resolveNotificationTarget);

  for (final String type in <String>['property', 'listing', 'sponsoredAd', 'request', 'worker', 'good']) {
    testWidgets('a $type push lands on its own page, with the notifications page under it', (WidgetTester tester) async {
      await _pump(tester);
      PushService.instance.tapForTesting(_push(type, _id));
      await _settle(tester);
      expect(asked, <String>['$type $_id']);
      expect(find.text('$type $_id'), findsOneWidget, reason: 'the tap lands on the page the notice is about');
      expect(find.byType(NotificationsPage), findsNothing, reason: 'the list is not what is on screen');
      expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: 'but it is in the stack, once');
      // Back from the linked page is the list of notices, not the screen the user was on.
      tester.state<NavigatorState>(find.byType(Navigator)).pop();
      await _settle(tester);
      expect(find.byType(NotificationsPage), findsOneWidget);
      expect(find.text('$type $_id'), findsNothing);
    });
  }

  testWidgets('a push tapped while the notifications page is open adds no second copy of it', (WidgetTester tester) async {
    await _pump(tester);
    PushService.instance.tapForTesting(_push('', ''));
    await _settle(tester);
    PushService.instance.tapForTesting(_push('property', _id));
    await _settle(tester);
    expect(find.text('property $_id'), findsOneWidget);
    expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: 'the list was stacked twice');
  });

  testWidgets('a target that is gone, and a push with none, open the inbox', (WidgetTester tester) async {
    await _pump(tester);
    PushService.instance.tapForTesting(_push('gone', _id));
    await _settle(tester);
    expect(find.byType(NotificationsPage), findsOneWidget);
    expect(asked, <String>['gone $_id']);

    await _pump(tester);
    PushService.instance.tapForTesting(_push('', ''));
    await _settle(tester);
    expect(asked, hasLength(1), reason: 'no target: nothing to read');
  });

  testWidgets('a target whose read FAILS opens the inbox, not nothing', (WidgetTester tester) async {
    await _pump(tester);
    PushService.instance.tapForTesting(_push('broken', _id));
    await _settle(tester);
    expect(asked, <String>['broken $_id']);
    expect(find.byType(NotificationsPage), findsOneWidget);
  });

  test('the push and the inbox share one resolver', () {
    final String push = File('lib/logic/push/push_service.dart').readAsStringSync();
    expect(push, contains('resolveTarget =\n      resolveNotificationTarget;'));
    final String page = File('lib/ui/pages/notifications_page.dart').readAsStringSync();
    expect(page, contains('resolveNotificationTarget(context, notification.targetType, notification.targetId)'));
  });

  test('HOME ORDER (the owner, 6 Nov): the contractors\' ideas come below the projects', () {
    final String feed = File('lib/ui/widgets/home/home_feed.dart').readAsStringSync();
    expect(feed.indexOf("'المشاريع المعروضة'"), greaterThan(0));
    expect(feed.indexOf("'أفكار من أعمال المقاولين'"), greaterThan(feed.indexOf("'المشاريع المعروضة'")));
    expect(feed.indexOf('IdeasCarousel('), greaterThan(feed.indexOf('AskedServicesCarousel(')));
  });
}
