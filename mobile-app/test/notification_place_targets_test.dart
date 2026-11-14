// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAP GAP (the owner, 7 Nov 2026: "pressing any notification on the bell inside the app should
// redirect the user to the linked page"). A moderator's digest, «بلاغ جديد» and the welcome name a
// place, not an item, so their target carries no id: each queue opens for a listed moderator behind
// the second factor, the welcome opens the reader's own account, and anyone else is told the item
// is not available — never a row that does nothing.
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/pages/complaint_queue_api_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart';
import 'package:real_state/ui/pages/request_queue_api_page.dart';
import 'package:real_state/ui/pages/verification_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderator_elevation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The server's names, written out here rather than read from [NotificationTarget], so a renamed
/// constant fails this file instead of agreeing with itself.
const Map<String, Type> _queues = <String, Type>{
  'propertyQueue': PropertyQueueApiPage,
  'listingQueue': ListingQueueApiPage,
  'adQueue': AdQueueApiPage,
  'reportQueue': ReportQueueApiPage,
  'projectQueue': RequestQueueApiPage,
  'verificationQueue': VerificationQueueApiPage,
  'complaintQueue': ComplaintQueueApiPage,
};

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

NotificationModel _row(String? type, String? id) => NotificationModel.fromJson(
      <String, dynamic>{'type': 'system', 'title': 't', 'body': 'b', 'read': false, 'targetType': type, 'targetId': id},
      id: 'n1',
    );

/// Pumps an app with the cubits the resolver reads, and hands back a context under them.
Future<BuildContext> _pump(WidgetTester tester, _Inbox inbox) async {
  late BuildContext ctx;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: [
        BlocProvider<NotificationsCubit>.value(value: inbox),
        BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
        BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
        BlocProvider<UsersCubit>(create: (_) => UsersCubit()),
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
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    ModeratorSession.instance.forget();
  });
  tearDown(() => ModeratorSession.instance.forget());

  test('a place target opens with no id; an item target still needs one', () {
    for (final String type in <String>[..._queues.keys, 'account']) {
      expect(_row(type, null).hasTarget, isTrue, reason: type);
      expect(_row(type, '').hasTarget, isTrue, reason: type);
    }
    for (final String type in <String>['property', 'listing', 'sponsoredAd', 'request', 'worker', 'good']) {
      expect(_row(type, null).hasTarget, isFalse, reason: type);
      expect(_row(type, 'x').hasTarget, isTrue, reason: type);
    }
    expect(_row('nonsense', null).hasTarget, isFalse);
    expect(_row(null, null).hasTarget, isFalse);
    expect(_row('', null).hasTarget, isFalse);
  });

  test('each queue target names its own hub screen, and nothing else is a queue', () {
    _queues.forEach((String type, Type page) {
      expect(moderatorQueueFor(type).runtimeType, page, reason: type);
    });
    expect(NotificationTarget.queues, _queues.keys.toSet());
    for (final String type in <String>['account', 'property', 'request', 'nonsense']) {
      expect(moderatorQueueFor(type), isNull, reason: type);
    }
  });

  testWidgets('a queue opens for a listed moderator, behind the second factor, with a way back',
      (WidgetTester tester) async {
    final BuildContext ctx = await _pump(tester, _Inbox());
    ModeratorSession.instance.standing(listed: true, elevated: false);
    for (final String type in _queues.keys) {
      final Widget? page = await resolveNotificationTarget(ctx, type, null);
      expect(page, isNotNull, reason: type);
      Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => page!));
      await tester.pumpAndSettle();
      expect(find.byType(ModeratorGate), findsOneWidget, reason: type);
      expect(find.text('التحقق بخطوتين'), findsOneWidget, reason: type);
      expect(find.byIcon(Icons.arrow_back), findsOneWidget, reason: type);
      Navigator.of(ctx).pop();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('a queue opens nothing for anyone not on the moderators\' list', (WidgetTester tester) async {
    final BuildContext ctx = await _pump(tester, _Inbox());
    ModeratorSession.instance.standing(listed: false, elevated: true);
    for (final String type in _queues.keys) {
      expect(await resolveNotificationTarget(ctx, type, null), isNull, reason: type);
    }
  });

  testWidgets('the welcome opens the reader\'s own account; a guest\'s opens nothing', (WidgetTester tester) async {
    final _Inbox inbox = _Inbox()..phone = '+966552160052';
    final BuildContext ctx = await _pump(tester, inbox);
    final Widget? page = await resolveNotificationTarget(ctx, 'account', null);
    expect(page, isA<Scaffold>());
    final Widget body = (page! as Scaffold).body!;
    expect(body, isA<ProfilePage>());
    expect((body as ProfilePage).phone, '+966552160052');

    inbox.phone = 'guest';
    expect(await resolveNotificationTarget(ctx, 'account', null), isNull);
    inbox.phone = '';
    expect(await resolveNotificationTarget(ctx, 'account', null), isNull);
  });

  testWidgets('a push naming a place with no id opens it over the notifications page: a queue, for a listed moderator, behind '
      'the second factor; for anyone else the list stays on top and says the place is not available', (WidgetTester tester) async {
    await _pump(tester, _Inbox());
    final NavigatorState nav = PushService.instance.navigatorKey.currentState!;
    Future<void> settle() async {
      for (int i = 0; i < 10; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    RemoteMessage push(String type) => RemoteMessage(
          data: <String, dynamic>{'type': 'system', 'targetType': type, 'targetId': ''},
          notification: const RemoteNotification(title: 'مقاولون', body: 'إشعار'),
        );
    // The owner, 14 Nov: a tapped push opens its exact place, the notifications page behind it, through the list's own
    // resolver (the tests above).
    ModeratorSession.instance.standing(listed: true, elevated: false);
    for (final String type in _queues.keys) {
      PushService.instance.tapForTesting(push(type));
      await settle();
      expect(find.byType(ModeratorGate), findsOneWidget, reason: type);
      expect(find.byType(NotificationsPage, skipOffstage: false), findsOneWidget, reason: '$type: the list sits behind it');
      nav.pop();
      await settle();
      expect(find.byType(NotificationsPage), findsOneWidget, reason: '$type: Back goes to the list');
      nav.popUntil((Route<dynamic> r) => r.isFirst);
      await tester.pump();
    }

    ModeratorSession.instance.standing(listed: false, elevated: true);
    PushService.instance.tapForTesting(push('reportQueue'));
    await settle();
    expect(find.byType(ModeratorGate), findsNothing);
    expect(find.byType(NotificationsPage), findsOneWidget);
    expect(find.text('لم يعد هذا العنصر متاحا'), findsOneWidget);
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  });
}
