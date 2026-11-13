// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// An undo snackbar closes after its own duration (P-36). Since Flutter 3.47 a SnackBar with an action stays until it is
// dismissed by hand (`persist` defaults to true when there is an action), and its `duration` closes nothing — measured
// on the device: a notification swiped away was deleted on the server (K6, or Firestore's) only when the snackbar was
// swiped down, eighty seconds later, and an unblock's «تراجع» stayed across every page after it, still able to block
// again. The inbox's delete goes out when its four seconds end un-actioned and not before; «تراجع» inside them keeps the
// row and sends nothing. And every snackbar with an action in lib/ says `persist: false`, so the next one cannot
// forget.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/ui/pages/notifications_page.dart';

/// The inbox's cubit as the page sees it: what the page asked of it, in order.
class _Inbox extends NotificationsCubit {
  final List<String> calls = <String>[];

  @override
  Future<void> loadFirstPage({bool force = false}) async {}

  @override
  int removeLocally(NotificationModel notification) {
    calls.add('removed ${notification.id}');
    return 0;
  }

  @override
  void restoreLocally(int index, NotificationModel notification) => calls.add('restored ${notification.id}');

  @override
  Future<void> deleteFromServer(NotificationModel notification, {required int restoreIndex}) async =>
      calls.add('deleted ${notification.id}');
}

NotificationModel _row(String id) => NotificationModel(
    id: id, type: NotificationType.system, title: 'أهلًا بك', body: 'نص', read: true, createdAt: DateTime.utc(2026, 10, 28));

Future<dynamic> _pump(WidgetTester tester, _Inbox inbox) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: BlocProvider<NotificationsCubit>.value(
        value: inbox,
        child: const Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()),
      ),
    ),
  ));
  await tester.pump();
  return tester.state(find.byType(NotificationsPage));
}

void main() {
  testWidgets('A ROW SWIPED AWAY is deleted when the snackbar\'s four seconds end un-actioned — not before, and not only when someone dismisses it', (WidgetTester tester) async {
    final _Inbox inbox = _Inbox();
    final dynamic page = await _pump(tester, inbox);
    page.onDismissed(_row('n1'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('تم حذف الإشعار'), findsOneWidget);
    // Frame by frame to 3.9 s: one long pump fires the snackbar's timer but never runs its closing animation, so a
    // window cut short would go unseen.
    for (int i = 0; i < 34; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(inbox.calls, <String>['removed n1'], reason: 'inside the undo window nothing is sent');
    await tester.pump(const Duration(seconds: 2));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('تم حذف الإشعار'), findsNothing, reason: 'the snackbar closed by itself');
    expect(inbox.calls, <String>['removed n1', 'deleted n1']);
  });

  testWidgets('«تراجع» inside the window keeps the row and sends nothing', (WidgetTester tester) async {
    final _Inbox inbox = _Inbox();
    final dynamic page = await _pump(tester, inbox);
    page.onDismissed(_row('n1'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('تراجع'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 6));
    expect(inbox.calls, <String>['removed n1', 'restored n1']);
  });

  test('EVERY snackbar with an action in lib/ closes after its duration: one `persist: false` for each `SnackBarAction(`', () {
    final Map<String, List<int>> counts = <String, List<int>>{};
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final String s = f.readAsStringSync();
      final int actions = 'SnackBarAction('.allMatches(s).length;
      if (actions == 0) continue;
      counts[f.path] = <int>[actions, 'persist: false'.allMatches(s).length];
    }
    // The chat room joined with B4 (13 Nov 2026): a message refused because the advert closed offers «نسخ الرسالة», and the bar
    // goes by itself, uncovering the notice where the composer was.
    expect(counts.keys.toSet(), <String>{'lib/ui/pages/notifications_page.dart', 'lib/ui/pages/blocked_accounts_page.dart',
          'lib/ui/pages/chat_room_page.dart'},
        reason: 'the set this test was written against; a new one joins it with its own `persist: false`');
    for (final MapEntry<String, List<int>> e in counts.entries) {
      expect(e.value[1], e.value[0], reason: '${e.key}: ${e.value[0]} snackbar action(s), ${e.value[1]} `persist: false`');
    }
  });
}
