// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A push that lands while the app is open, or one that is tapped, tells the inbox (P-32), so an API
// build's bell and list show what it announced without waiting for the next ask; a chat message and
// a moderator's report doorbell, which write no inbox row, tell it nothing; a tree without the
// inbox hears nothing and throws nothing. A chat message is told by its type, `newMessage`: since
// 14 Nov a notice about a conversation names it too, and has its row.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000d1';

class _Inbox extends NotificationsCubit {
  int heard = 0;
  @override
  void heardOfArrival() => heard++;
}

RemoteMessage _push(String targetType, {String type = 'applicationUpdate'}) => RemoteMessage(
      data: <String, dynamic>{'type': type, 'targetType': targetType, 'targetId': _id},
      notification: const RemoteNotification(title: 'تم قبول عرضك', body: 'وافق العميل على عرضك'),
    );

Future<void> _pump(WidgetTester tester, Widget app) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => app,
  ));
}

Widget _app(NotificationsCubit? inbox) {
  final Widget material = MaterialApp(
    navigatorKey: PushService.instance.navigatorKey,
    home: const Scaffold(body: SizedBox()),
  );
  return inbox == null ? material : BlocProvider<NotificationsCubit>.value(value: inbox, child: material);
}

/// The banner's own timer, run out so the test leaves nothing pending.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('A PUSH WHILE THE APP IS OPEN tells the inbox; a chat message and a report doorbell do not', (WidgetTester tester) async {
    final _Inbox inbox = _Inbox();
    addTearDown(inbox.close);
    await _pump(tester, _app(inbox));
    PushService.instance.foregroundForTesting(_push('request'));
    expect(inbox.heard, 1);
    PushService.instance.foregroundForTesting(_push('chat', type: 'newMessage'));
    PushService.instance.foregroundForTesting(_push('report'));
    expect(inbox.heard, 1, reason: 'a chat message or a report writes no inbox row: nothing to ask');
    PushService.instance.foregroundForTesting(_push('chat', type: 'dealDeclined'));
    expect(inbox.heard, 2, reason: 'a notice about a conversation has its row, though it names a chat');
    await _settle(tester);
  });

  testWidgets('A PUSH TAPPED tells the inbox before it opens it', (WidgetTester tester) async {
    final _Inbox inbox = _Inbox();
    addTearDown(inbox.close);
    // A tapped push opens the inbox and its place over it (the owner, 14 Nov); push_opens_target_test holds that. This tree
    // holds no account to read the project with, so the inbox stays on top and says the place is not available.
    await _pump(tester, _app(inbox));
    PushService.instance.tapForTesting(_push('request'));
    expect(inbox.heard, 1);
    await tester.pumpAndSettle();
    expect(find.byType(NotificationsPage), findsOneWidget);
    await _settle(tester);
  });

  testWidgets('A TREE WITHOUT THE INBOX hears nothing and throws nothing', (WidgetTester tester) async {
    await _pump(tester, _app(null));
    PushService.instance.foregroundForTesting(_push('request'));
    expect(tester.takeException(), isNull);
    await _settle(tester);
  });
}
