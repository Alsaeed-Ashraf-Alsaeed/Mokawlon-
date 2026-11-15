// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «رد» ON A NOTICE OF ONE RATING (0458; the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a
// banner with reply to this notifcation and when reply push a notifcation to the one who got replied»). A notice that names one
// rating — the ratings place with the rating's id, the API's — offers «رد» on its inbox row and on the banner of its push, and both do
// what the tap does: the rating, with the box to answer it (ratings_page_test.dart holds the page's half). A ratings notice with no
// id, written before 0458, and every other notice keep «اضغط للعرض» and no «رد».
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:real_state/ui/widgets/notifications/push_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _rating = '01a1e09d-f496-7cb7-93c2-b057858deac9';
const Key _reply = ValueKey<String>('notice-reply');

NotificationModel _notice({required NotificationType type, String? targetType, String? targetId}) => NotificationModel(
      id: '01a1e09d-f496-7cb7-93c2-b057858dea01',
      type: type,
      title: 'تقييم جديد',
      body: 'ناصر قام بتقييمك بـ 4.5 من 5',
      read: false,
      createdAt: DateTime.now().subtract(const Duration(minutes: 3)),
      targetType: targetType,
      targetId: targetId,
    );

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('namesARating: the ratings place with an API id, and nothing else', () {
    expect(NotificationTarget.namesARating('ratings', _rating), isTrue);
    expect(NotificationTarget.namesARating('ratings', _rating.toUpperCase()), isTrue, reason: 'an id is a uuid, either case');
    for (final (String?, String?) no in <(String?, String?)>[
      ('ratings', null), ('ratings', ''), ('ratings', 'not-an-id'), ('ratings', 'owner/2026-01-01'),
      ('chat', _rating), ('complaint', _rating), ('worker', _rating), ('account', _rating), (null, _rating), ('', _rating),
    ]) {
      expect(NotificationTarget.namesARating(no.$1, no.$2), isFalse, reason: '$no');
    }
    // An old ratings notice still opens: the page alone.
    expect(NotificationTarget.opens('ratings', null), isTrue);
  });

  Future<void> pumpTile(WidgetTester tester, NotificationModel n, VoidCallback onTap, {bool busy = false}) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext _, Widget? __) => MaterialApp(
        home: Scaffold(body: Directionality(textDirection: TextDirection.rtl, child: NotificationTile(notification: n, onTap: onTap, busy: busy))),
      ),
    ));
  }

  testWidgets('the row of a notice of one rating offers «رد», which does what the tap does', (WidgetTester tester) async {
    for (final NotificationType type in <NotificationType>[NotificationType.newRating, NotificationType.propertyRated]) {
      int taps = 0;
      await pumpTile(tester, _notice(type: type, targetType: 'ratings', targetId: _rating), () => taps++);
      expect(find.byKey(_reply), findsOneWidget, reason: '$type');
      expect(find.text(kNoticeReply), findsOneWidget);
      expect(find.text('اضغط للعرض'), findsNothing, reason: '«رد» stands where «اضغط للعرض» stood');
      await tester.tap(find.byKey(_reply));
      expect(taps, 1, reason: 'the button is the tap');
      await tester.tap(find.text('تقييم جديد'));
      expect(taps, 2, reason: 'and the row still is');
    }
  });

  testWidgets('a row that is busy opening offers a «رد» that does nothing', (WidgetTester tester) async {
    int taps = 0;
    await pumpTile(tester, _notice(type: NotificationType.newRating, targetType: 'ratings', targetId: _rating), () => taps++, busy: true);
    expect(find.byKey(_reply), findsOneWidget);
    await tester.tap(find.byKey(_reply), warnIfMissed: false);
    expect(taps, 0);
  });

  testWidgets('an old ratings notice (no id) and every other notice: «اضغط للعرض», no «رد»', (WidgetTester tester) async {
    for (final NotificationModel n in <NotificationModel>[
      _notice(type: NotificationType.newRating, targetType: 'ratings'),
      _notice(type: NotificationType.newComment, targetType: 'chat', targetId: _rating),
      _notice(type: NotificationType.system, targetType: 'complaint', targetId: _rating),
    ]) {
      await pumpTile(tester, n, () {});
      expect(find.byKey(_reply), findsNothing, reason: '${n.targetType} ${n.targetId}');
      expect(find.text('اضغط للعرض'), findsOneWidget, reason: '${n.targetType} ${n.targetId}');
    }
  });

  group('the banner of a push heard while the app is on screen', () {
    Future<void> pumpApp(WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext _, Widget? __) => MaterialApp(
          navigatorKey: PushService.instance.navigatorKey,
          home: const Scaffold(body: Text('home')),
        ),
      ));
    }

    RemoteMessage push(Map<String, dynamic> data) => RemoteMessage(
          notification: const RemoteNotification(title: 'تقييم جديد', body: 'ناصر قام بتقييمك بـ 4.5 من 5'),
          data: data,
        );

    Future<void> letItGo(WidgetTester tester) async {
      await tester.pump(PushBanner.dwell + const Duration(seconds: 1));
      await tester.pumpAndSettle();
    }

    testWidgets('a notice of one rating: its banner offers «رد»', (WidgetTester tester) async {
      await pumpApp(tester);
      PushService.instance.foregroundForTesting(push(<String, dynamic>{'targetType': 'ratings', 'targetId': _rating, 'type': 'newRating'}));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.text('ناصر قام بتقييمك بـ 4.5 من 5'), findsOneWidget, reason: 'the banner');
      expect(find.byKey(_reply), findsOneWidget, reason: 'with «رد»');
      await letItGo(tester);
      expect(find.byKey(_reply), findsNothing, reason: 'and it goes with the banner');
    });

    testWidgets('an old ratings notice, and another notice with an id: no «رد»', (WidgetTester tester) async {
      await pumpApp(tester);
      for (final Map<String, dynamic> data in <Map<String, dynamic>>[
        <String, dynamic>{'targetType': 'ratings', 'type': 'newRating'},
        <String, dynamic>{'targetType': 'chat', 'targetId': _rating, 'type': 'newComment'},
      ]) {
        PushService.instance.foregroundForTesting(push(data));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.text('ناصر قام بتقييمك بـ 4.5 من 5'), findsOneWidget, reason: 'the banner, for $data');
        expect(find.byKey(_reply), findsNothing, reason: '$data');
        await letItGo(tester);
      }
    });
  });
}
