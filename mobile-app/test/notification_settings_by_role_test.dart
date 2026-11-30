// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إعدادات الإشعارات» BY ROLE (pathwalk r5, C1c, item 54). The owner, 27 Nov 2026: «a customer sees only the customer's notification
// settings, and «الدفعات» is removed», and, later the same day, «keep the notifcations as they are»: the switches stay on the device,
// as they were, and nothing is said under them.
//
// A customer cannot be told of a new project (only an account with a contractor profile is), so the page does not draw the switch for
// it: four rows. A contractor or a company draws five. An account on the moderators' list draws the list of its OWN role, as everyone
// does. The role comes from the account model (`wasCustomer`), which can arrive after the page is open: until it does the page draws
// the customer's list, which is also a guest's, and it draws again when a contractor loads.
//
// The words of «تحديثات أعمالك وعروضك» are COPY-FINAL's two sentences, word for word, by role, and neither says «الدفعات» (the app has
// no payments). `description` stays the CONTRACTOR's text: the site's test (notificationPrefsCopy.test.ts) parses that getter.
//
// What a stored mute means never depends on the role: since the owner's word of 30 Nov 2026 it means nothing at all. Nothing is muted,
// every row's switch is ON and disabled for a customer and for a contractor, and a customer whose storage already holds «مشاريع جديدة»
// muted (from before the row was hidden) breaks nothing.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/notification_settings_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// COPY-FINAL, 54: written out here, not read from the code under test.
const String _contractorWork = 'قبول عروضك أو رفضها، ودعوات تقديم العروض، وتحديثات المشاريع التي قدّمت لها عروضًا، وتحديثات إعلاناتك';
const String _customerWork = 'العروض الجديدة على مشاريعك، وتحديثات مشاريعك وإعلاناتك';

/// The four rows every role draws, with their words (the three that are not «تحديثات أعمالك وعروضك» are the app's, unchanged).
const String _newProjects = 'مشاريع جديدة';
const String _newProjectsLine = 'يصلك إشعار عند نشر أي مشروع جديد على المنصة';
const String _work = 'تحديثات أعمالك وعروضك';
const String _reputation = 'التقييمات والتعليقات والاهتمام';
const String _reputationLine = 'عند تقييمك أو التعليق على ملفك أو الاهتمام بمنتجاتك';
const String _messages = 'الرسائل';
const String _administration = 'قرارات الإدارة';

// Declared in backend/etl/fixtures/known-numbers.txt. The signed-in account whose old mute is planted below (offrw BL5 review, MEDIUM-1).
const String _phone = '+966552160053';

/// «مشاريع جديدة» muted in storage as an older build left it for a SIGNED-IN account: planted under BOTH keys that build used (the guest's
/// `mutedNotificationChannels`, and the account's own, suffixed with its phone, which is the one production loads), and read as the app reads
/// them at sign-in, `load(owner: <phone>)`. A fixture with the guest's key alone passes a regression that honours the account's key.
Future<void> _storedMuteOfNewProjects() async {
  SharedPreferences.setMockInitialValues(<String, Object>{
    'mutedNotificationChannels': <String>['matchingProjects'],
    'mutedNotificationChannels|$_phone': <String>['matchingProjects'],
  });
  await NotificationPrefs.instance.load(owner: _phone);
}

/// The account as B1 answers it, in the server's words.
Map<String, dynamic> _me(String role) => <String, dynamic>{
      'id': 'c-me', 'slug': 'حساب-الاختبار', 'phone': 'p-me', 'name': 'حساب الاختبار', 'role': role,
      'imageUrl': '', 'aboutMe': '', 'city': <String, dynamic>{'id': 10, 'name': 'الرياض'},
      'verificationStatus': 'unverified', 'verifiedAt': null, 'nafathVerified': false,
      'createdAt': '2026-01-01T00:00:00.000Z',
      if (role == 'contractor')
        'contractor': <String, dynamic>{
          'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
          'isAvailable': true,
          'hourlyRateText': null,
        },
    };

UserModel _customer() => userModelFromMe(_me('customer'));
UserModel _contractor() => userModelFromMe(_me('contractor'));

/// A profile that arrives while the page is open.
class _Users extends UsersCubit {
  void arrive(UserModel me) {
    currentUserModel = me;
    emit(UserDataStates(userModel: me));
  }
}

Future<_Users> _pumpSettings(WidgetTester tester, {UserModel? me}) async {
  tester.view.physicalSize = const Size(1200, 3000);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final _Users users = _Users()..currentUserModel = me;
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
      value: users,
      child: const MaterialApp(home: NotificationSettingsPage()),
    ),
  ));
  await tester.pumpAndSettle();
  return users;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await NotificationPrefs.instance.load();
    ModeratorSession.instance.forget();
  });
  tearDown(() => ModeratorSession.instance.forget());

  group('visibleFor: the rows a role draws', () {
    test('TABLE: a customer draws four, in the app\'s order, without «مشاريع جديدة»; a contractor or a company draws all five', () {
      expect(NotificationChannel.visibleFor(contractor: false), <NotificationChannel>[
        NotificationChannel.myWork, NotificationChannel.reputationAndLeads, NotificationChannel.messages, NotificationChannel.moderation,
      ]);
      expect(NotificationChannel.visibleFor(contractor: true), <NotificationChannel>[
        NotificationChannel.matchingProjects, NotificationChannel.myWork, NotificationChannel.reputationAndLeads,
        NotificationChannel.messages, NotificationChannel.moderation,
      ]);
      expect(NotificationChannel.visibleFor(contractor: true), NotificationChannel.values, reason: 'the contractor\'s is the whole list');
    });

    test('the two fixed rows are in both lists: no role is without «الرسائل» or «قرارات الإدارة»', () {
      for (final bool contractor in <bool>[false, true]) {
        final List<NotificationChannel> rows = NotificationChannel.visibleFor(contractor: contractor);
        expect(rows, contains(NotificationChannel.messages), reason: 'contractor: $contractor');
        expect(rows, contains(NotificationChannel.moderation), reason: 'contractor: $contractor');
      }
    });

    test('the only row a role changes is the one about new projects: nothing else moves between the two lists', () {
      final Set<NotificationChannel> onlyForContractors = NotificationChannel.visibleFor(contractor: true).toSet()
          .difference(NotificationChannel.visibleFor(contractor: false).toSet());
      expect(onlyForContractors, <NotificationChannel>{NotificationChannel.matchingProjects});
    });
  });

  group('the words of «تحديثات أعمالك وعروضك», by role', () {
    test('COPY-FINAL, word for word: the contractor\'s and the customer\'s; `description` stays the contractor\'s (the site\'s test parses it)', () {
      expect(NotificationChannel.myWork.descriptionFor(contractor: true), _contractorWork);
      expect(NotificationChannel.myWork.descriptionFor(contractor: false), _customerWork);
      expect(NotificationChannel.myWork.description, _contractorWork);
      expect(_contractorWork, isNot(_customerWork));
    });

    test('«الدفعات» is in no description, in either role (the app has no payments)', () {
      for (final NotificationChannel c in NotificationChannel.values) {
        for (final bool contractor in <bool>[false, true]) {
          expect(c.descriptionFor(contractor: contractor), isNot(contains('الدفع')), reason: '${c.name}, contractor: $contractor');
          expect(c.descriptionFor(contractor: contractor), isNot(contains('سداد')), reason: '${c.name}, contractor: $contractor');
        }
        expect(c.description, isNot(contains('الدفع')), reason: c.name);
      }
    });

    test('every other row says the same to both roles: only «تحديثات أعمالك وعروضك» is by role', () {
      for (final NotificationChannel c in NotificationChannel.values) {
        if (c == NotificationChannel.myWork) continue;
        expect(c.descriptionFor(contractor: false), c.description, reason: c.name);
        expect(c.descriptionFor(contractor: true), c.description, reason: c.name);
      }
    });

    test('«ومراحل التنفيذ» goes with «الدفعات»: neither sentence promises plan stages, which ride «الرسائل»', () {
      for (final bool contractor in <bool>[false, true]) {
        expect(NotificationChannel.myWork.descriptionFor(contractor: contractor), isNot(contains('مراحل')));
      }
    });
  });

  group('a stored mute does not depend on the role', () {
    test('a customer whose storage holds «مشاريع جديدة» muted: the mute is kept in storage and ignored, so the type is allowed and nothing is muted', () async {
      await _storedMuteOfNewProjects();
      expect(NotificationPrefs.instance.isMuted(NotificationChannel.matchingProjects), isFalse);
      expect(NotificationPrefs.instance.allows(NotificationType.matchingProject), isTrue);
      expect(NotificationPrefs.instance.allows(NotificationType.serviceRequested), isTrue, reason: 'and nothing else of the account is touched');
      expect(NotificationPrefs.instance.mutedCount, 0);
      final SharedPreferences stored = await SharedPreferences.getInstance();
      expect(stored.getStringList('mutedNotificationChannels'), <String>['matchingProjects'], reason: 'erase nothing: the guest\'s key');
      expect(stored.getStringList('mutedNotificationChannels|$_phone'), <String>['matchingProjects'], reason: 'erase nothing: the account\'s key');
    });
  });

  group('the page', () {
    testWidgets('a CUSTOMER: four rows and four switches, no «مشاريع جديدة», the customer\'s sentence', (WidgetTester tester) async {
      await _pumpSettings(tester, me: _customer());
      expect(find.byType(Switch), findsNWidgets(4));
      expect(find.text(_newProjects), findsNothing);
      expect(find.text(_newProjectsLine), findsNothing);
      for (final String label in <String>[_work, _reputation, _messages, _administration]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      expect(find.text(_customerWork), findsOneWidget);
      expect(find.text(_reputationLine), findsOneWidget, reason: 'the other rows say what they said');
      expect(find.text(_contractorWork), findsNothing, reason: 'a customer is not told of offers he filed');
      expect(find.textContaining('الدفع'), findsNothing);
    });

    testWidgets('a CONTRACTOR (and so a company): five rows and five switches, «مشاريع جديدة» first, the contractor\'s sentence', (WidgetTester tester) async {
      await _pumpSettings(tester, me: _contractor());
      expect(find.byType(Switch), findsNWidgets(5));
      for (final String label in <String>[_newProjects, _work, _reputation, _messages, _administration]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      expect(find.text(_newProjectsLine), findsOneWidget);
      expect(find.text(_reputationLine), findsOneWidget);
      expect(find.text(_contractorWork), findsOneWidget);
      expect(find.text(_customerWork), findsNothing);
      expect(find.textContaining('الدفع'), findsNothing);
      expect(tester.getTopLeft(find.text(_newProjects)).dy, lessThan(tester.getTopLeft(find.text(_work)).dy), reason: 'the loudest switch stays first');
    });

    testWidgets('a MODERATOR who is a customer sees the customer\'s four; one who is a contractor, the contractor\'s five (the list is the role\'s)', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await _pumpSettings(tester, me: _customer());
      expect(find.byType(Switch), findsNWidgets(4));
      expect(find.text(_newProjects), findsNothing);
      expect(find.text(_customerWork), findsOneWidget);

      await _pumpSettings(tester, me: _contractor());
      expect(find.byType(Switch), findsNWidgets(5));
      expect(find.text(_newProjects), findsOneWidget);
      expect(find.text(_contractorWork), findsOneWidget);
    });

    testWidgets('NO MODEL YET (loading, or a guest): the customer\'s list; then a contractor loads and the page draws five', (WidgetTester tester) async {
      final _Users users = await _pumpSettings(tester);
      expect(find.byType(Switch), findsNWidgets(4));
      expect(find.text(_newProjects), findsNothing);
      expect(find.text(_customerWork), findsOneWidget);

      users.arrive(_contractor());
      await tester.pumpAndSettle();
      expect(find.byType(Switch), findsNWidgets(5), reason: 'the profile arrived: the page draws again, without being reopened');
      expect(find.text(_newProjects), findsOneWidget);
      expect(find.text(_contractorWork), findsOneWidget);
      expect(find.text(_customerWork), findsNothing);
    });

    testWidgets('NO MODEL YET, then a customer loads: still four, and the sentence stays the customer\'s', (WidgetTester tester) async {
      final _Users users = await _pumpSettings(tester);
      users.arrive(_customer());
      await tester.pumpAndSettle();
      expect(find.byType(Switch), findsNWidgets(4));
      expect(find.text(_customerWork), findsOneWidget);
    });

    testWidgets('a CUSTOMER with «مشاريع جديدة» already muted in storage: the page opens, draws four switches, ALL on and ALL disabled, and a tap changes and stores nothing', (WidgetTester tester) async {
      await _storedMuteOfNewProjects();
      await _pumpSettings(tester, me: _customer());
      expect(find.byType(Switch), findsNWidgets(4));
      expect(tester.widgetList<Switch>(find.byType(Switch)).map((Switch s) => s.value), everyElement(isTrue));
      expect(tester.widgetList<Switch>(find.byType(Switch)).map((Switch s) => s.onChanged), everyElement(isNull), reason: 'every switch is disabled');
      // The first row is «تحديثات أعمالك وعروضك» now.
      await tester.tap(find.byType(Switch).first, warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(NotificationPrefs.instance.isMuted(NotificationChannel.myWork), isFalse);
      expect(NotificationPrefs.instance.isMuted(NotificationChannel.matchingProjects), isFalse, reason: 'the hidden mute is ignored');
      expect(tester.widgetList<Switch>(find.byType(Switch)).first.value, isTrue);
      final SharedPreferences stored = await SharedPreferences.getInstance();
      expect(stored.getStringList('mutedNotificationChannels'), <String>['matchingProjects'], reason: 'nothing was stored by the tap, and the guest\'s old key is as it was');
      expect(stored.getStringList('mutedNotificationChannels|$_phone'), <String>['matchingProjects'], reason: 'nor the account\'s old key');
      expect(stored.getKeys(), <String>{'mutedNotificationChannels', 'mutedNotificationChannels|$_phone'});
    });

    testWidgets('the same stored mute, a CONTRACTOR: the first row is drawn, ON (the stored mute does not turn it off) and disabled', (WidgetTester tester) async {
      await _storedMuteOfNewProjects();
      await _pumpSettings(tester, me: _contractor());
      expect(find.byType(Switch), findsNWidgets(5));
      final Switch first = tester.widgetList<Switch>(find.byType(Switch)).first;
      expect(first.value, isTrue);
      expect(first.onChanged, isNull);
      await tester.tap(find.byType(Switch).first, warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(tester.widgetList<Switch>(find.byType(Switch)).first.value, isTrue);
      final SharedPreferences stored = await SharedPreferences.getInstance();
      expect(stored.getStringList('mutedNotificationChannels'), <String>['matchingProjects']);
      expect(stored.getStringList('mutedNotificationChannels|$_phone'), <String>['matchingProjects']);
    });

    testWidgets('EVERY switch of EVERY role is ON and disabled; the rows with a reason (the messages, the administration) say it as before, and no other row says anything new', (WidgetTester tester) async {
      for (final UserModel me in <UserModel>[_customer(), _contractor()]) {
        await _pumpSettings(tester, me: me);
        final List<Switch> switches = tester.widgetList<Switch>(find.byType(Switch)).toList();
        final List<NotificationChannel> rows = NotificationChannel.visibleFor(contractor: !me.wasCustomer);
        expect(switches, hasLength(rows.length));
        for (int i = 0; i < rows.length; i++) {
          expect(switches[i].onChanged, isNull, reason: '${rows[i].name}, customer: ${me.wasCustomer}');
          expect(switches[i].value, isTrue, reason: '${rows[i].name}, customer: ${me.wasCustomer}');
        }
        expect(find.text('رسائل المحادثات المباشرة — لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك'), findsOneWidget);
        expect(find.textContaining('لا يمكن إيقافها'), findsNWidgets(2), reason: 'only the two rows that said it before say it; nothing was added for the others');
      }
    });
  });
}
