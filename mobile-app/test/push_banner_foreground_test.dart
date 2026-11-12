// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BANNER OF A PUSH HEARD WHILE THE APP IS ON SCREEN, ON THE APP'S OWN WIRING (owner, 12 Nov 2026: notifications «should always
// work», with the app open too). The first real push of the shared server reached the owner's Pixel — its log has our process
// receiving it two seconds after the send — and nothing was drawn: the context the banner was handed is the NAVIGATOR's own
// (PushService.navigatorKey, which main.dart gives MaterialApp), and an Overlay looked up from it searches the navigator's
// ANCESTORS, while the navigator's overlay is its DESCENDANT. So these tests build MaterialApp with that key, as main.dart does,
// and send the push through the door FirebaseMessaging.onMessage uses.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/widgets/notifications/push_banner.dart';

void main() {
  Future<void> pumpApp(WidgetTester tester) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext _, Widget? __) => MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        home: const Scaffold(body: Text('home')),
      ),
    ));
  }

  RemoteMessage chatPush(String body) => RemoteMessage(
        notification: RemoteNotification(title: 'elsaid contractor', body: body),
        data: const <String, dynamic>{'targetType': 'chat', 'targetId': '01a1cf1f-65aa-73af-96c5-d533f060a4b7'},
      );

  Future<void> letItGo(WidgetTester tester) async {
    await tester.pump(PushBanner.dwell + const Duration(seconds: 1));
    await tester.pumpAndSettle();
  }

  testWidgets('a push heard while the app is on screen draws its banner over the screen, from the navigator the app really has',
      (WidgetTester tester) async {
    await pumpApp(tester);
    PushService.instance.foregroundForTesting(chatPush('push test'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('push test'), findsOneWidget, reason: 'the banner says what came');
    expect(find.text('elsaid contractor'), findsOneWidget, reason: 'and who sent it');
    expect(find.text('home'), findsOneWidget, reason: 'over the screen, not instead of it');
    await letItGo(tester);
    expect(find.text('push test'), findsNothing, reason: 'and it goes away on its own');
  });

  testWidgets('on a page pushed over the first one (the owner was on an admin page when it came), too', (WidgetTester tester) async {
    await pumpApp(tester);
    PushService.instance.navigatorKey.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('admin'))));
    await tester.pumpAndSettle();
    PushService.instance.foregroundForTesting(chatPush('push test 2'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('push test 2'), findsOneWidget);
    expect(find.text('admin'), findsOneWidget);
    await letItGo(tester);
  });
}
