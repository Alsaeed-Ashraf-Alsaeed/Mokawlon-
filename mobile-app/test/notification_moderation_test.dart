// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ADMINISTRATION'S NOTICES ALWAYS SHOW (owner, 11 Nov 2026: a moderator's notices "always show"), on the two screens a person
// meets them on: the settings page (a fixed row with its OWN reason, beside the messages' fixed row, whose sentence did not move; since
// the owner's word of 30 Nov 2026 every row's switch is ON and disabled, these two included)
// and the inbox tile's icon and colour (the type draws as itself, not as a generic notice). The channel table is
// prefs_and_profile_test.dart's; the badge's muted list and the wire name are notifications_inbox_api_test.dart's.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/notification_settings_page.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The page for an account that is a [role] (`customer` or `contractor`): the rows it draws are the role's (item 54), so a test that
/// counts rows says whose. The role-by-role table is notification_settings_by_role_test.dart's.
Future<void> _pumpSettings(WidgetTester tester, {String role = 'contractor'}) async {
  tester.view.physicalSize = const Size(1200, 3000);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final UsersCubit users = UsersCubit()
    ..currentUserModel = userModelFromMe(<String, dynamic>{
      'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': 'p-me', 'name': 'حساب الاختبار', 'role': role,
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false, 'createdAt': '2026-01-01T00:00:00.000Z',
      if (role == 'contractor')
        'contractor': <String, dynamic>{
          'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
          'isAvailable': true,
          'hourlyRateText': null,
        },
    });
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
      value: users,
      child: const MaterialApp(home: NotificationSettingsPage()),
    ),
  ));
  await tester.pumpAndSettle();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await NotificationPrefs.instance.load();
  });

  group('the settings page', () {
    testWidgets('a CONTRACTOR: five rows, five disabled switches, two rows with a reason — the messages\' sentence word for word, the administration\'s its own', (WidgetTester tester) async {
      await _pumpSettings(tester);
      for (final NotificationChannel c in NotificationChannel.values) {
        expect(find.text(c.label), findsOneWidget, reason: c.name);
      }
      expect(find.byType(Switch), findsNWidgets(NotificationChannel.values.length));
      // The messages' row: the sentence it had before this channel existed, unchanged.
      expect(find.text('رسائل المحادثات المباشرة — لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك'), findsOneWidget);
      // The administration's row: its own reason — a person waiting for your answer is untrue of a decision.
      expect(find.text('${NotificationChannel.moderation.description} — لا يمكن إيقافها، فهي تخص حسابك ومحتواك'), findsOneWidget);
      expect(find.textContaining('فقد ينتظر الطرف الآخر ردك'), findsOneWidget, reason: 'one row speaks of a person waiting, and it is the messages\'');
      // The three that used to move say nothing of being fixed (no word was added for them: the owner, 30 Nov 2026).
      for (final NotificationChannel c in <NotificationChannel>[
        NotificationChannel.matchingProjects, NotificationChannel.myWork, NotificationChannel.reputationAndLeads,
      ]) {
        expect(find.text(c.description), findsOneWidget, reason: c.name);
      }
    });

    testWidgets('a CUSTOMER: four rows, one switch fewer — the two fixed rows are all there, with the same reasons', (WidgetTester tester) async {
      await _pumpSettings(tester, role: 'customer');
      final List<NotificationChannel> rows = NotificationChannel.visibleFor(contractor: false);
      expect(rows, hasLength(NotificationChannel.values.length - 1));
      for (final NotificationChannel c in NotificationChannel.values) {
        expect(find.text(c.label), rows.contains(c) ? findsOneWidget : findsNothing, reason: c.name);
      }
      expect(find.byType(Switch), findsNWidgets(rows.length));
      expect(find.text('رسائل المحادثات المباشرة — لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك'), findsOneWidget);
      expect(find.text('${NotificationChannel.moderation.description} — لا يمكن إيقافها، فهي تخص حسابك ومحتواك'), findsOneWidget);
    });

    testWidgets('EVERY switch is ON and disabled, the administration\'s with the rest; a tap on any of them changes nothing and stores nothing', (WidgetTester tester) async {
      await _pumpSettings(tester);
      final List<NotificationChannel> order = NotificationChannel.visibleFor(contractor: true);
      final List<Switch> switches = tester.widgetList<Switch>(find.byType(Switch)).toList();
      expect(switches, hasLength(order.length));
      for (int i = 0; i < order.length; i++) {
        expect(switches[i].value, isTrue, reason: '${order[i].name} is on');
        expect(switches[i].onChanged, isNull, reason: '${order[i].name}: every switch is dead, the ones that used to move too');
      }
      for (int i = 0; i < order.length; i++) {
        await tester.tap(find.byType(Switch).at(i), warnIfMissed: false);
        await tester.pumpAndSettle();
        expect(tester.widgetList<Switch>(find.byType(Switch)).toList()[i].value, isTrue, reason: '${order[i].name} is still on after a tap');
        expect(NotificationPrefs.instance.isMuted(order[i]), isFalse, reason: order[i].name);
      }
      expect(NotificationPrefs.instance.allows(NotificationType.moderation), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.newMessage), isTrue);
      expect((await SharedPreferences.getInstance()).getKeys(), isEmpty, reason: 'nothing was stored by any tap');
    });
  });

  group('the inbox tile', () {
    test('the administration draws as itself: its own icon and colour, not a welcome note\'s and not an advert decision\'s', () {
      final IconData icon = notificationTypeIcon(NotificationType.moderation);
      expect(icon, isNot(notificationTypeIcon(NotificationType.system)), reason: 'a decision about your content is not a generic notice');
      for (final NotificationType t in <NotificationType>[
        NotificationType.sponsoredAdUpdate, NotificationType.propertyUpdate, NotificationType.listingUpdate,
      ]) {
        expect(icon, isNot(notificationTypeIcon(t)), reason: '$t is a decision it takes over: the row must read as the administration\'s');
      }
      final Color colour = notificationTypeColor(NotificationType.moderation);
      for (final NotificationType t in NotificationType.values) {
        if (t == NotificationType.moderation) continue;
        expect(colour, isNot(notificationTypeColor(t)), reason: 'no other type wears the administration\'s colour: $t');
      }
    });
  });
}
