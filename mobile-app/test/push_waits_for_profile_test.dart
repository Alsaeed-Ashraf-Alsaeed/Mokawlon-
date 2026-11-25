// e2e D1 (16 Nov 2026, the owner's «fully end to end notifications check»): a launch tap is routed 340 ms after the home
// shell starts the account's profile read (B1), and a place that reads through the profile — the reader's own project,
// an own list, ratings, a queue — said «لم يعد هذا العنصر متاحًا» when that read had not answered yet. The tap's place now
// waits for the read that is out; with none out it opens at once, as before.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart' show notificationsRouteName;
import 'package:shared_preferences/shared_preferences.dart';

const String _me = '+966552160053';
const String _project = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _gone = 'لم يعد هذا العنصر متاحًا';

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
  @override
  Future<void> loadFirstPage({bool force = false}) async {}
  @override
  Future<void> refresh() async {}
  @override
  Future<void> markReadById(String id) async {}
}

/// The account's cubit as the app's is at a cold start: no profile yet. Its own project is read the way the real one
/// reads it — nothing without a profile ([UsersCubit.mineDetailById]) — and recorded.
class _Account extends UsersCubit {
  final List<String> projectReads = <String>[];
  @override
  Future<AskedService?> mineDetailById(String id) async {
    projectReads.add(currentUserModel == null ? 'no profile' : 'profile');
    return currentUserModel == null ? null : _own();
  }
}

AskedService _own() => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerName': 'عميل', 'customerImageUrl': '', 'customerPhone': _me,
      'posterFirstName': 'عميل', 'serviceDetails': 'مشروعي كما قرئ', 'date': '2026-11-01T10:00:00.000Z',
      'location': 'الرياض', 'isOpen': true, 'status': 'open', 'services': <String>['سباكة'], 'photoCount': 0,
    });

class _Pushes extends NavigatorObserver {
  final List<String?> names = <String?>[];
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previous) => names.add(route.settings.name);
}

RemoteMessage _offer() => const RemoteMessage(
      data: <String, dynamic>{'type': 'serviceRequested', 'targetType': 'request', 'targetId': _project},
      notification: RemoteNotification(title: 'عرض جديد على طلبك', body: 'قدّم مقاول عرضا'),
    );

Future<_Pushes> _app(WidgetTester tester, _Account users) async {
  final _Inbox inbox = _Inbox()..phone = _me;
  final _Pushes seen = _Pushes();
  addTearDown(inbox.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>.value(value: inbox),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MaterialApp(
        navigatorKey: PushService.instance.navigatorKey,
        navigatorObservers: <NavigatorObserver>[seen],
        home: const Scaffold(body: Text('الرئيسية')),
      ),
    ),
  ));
  return seen;
}

Future<void> _pumpFor(WidgetTester tester, Duration d) async {
  final int steps = d.inMilliseconds ~/ 100;
  for (int i = 0; i < steps; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    PushService.instance.phoneForTesting = _me;
    isGuestUser = false;
  });
  tearDown(() {
    PushService.instance.phoneForTesting = '';
    PushService.instance.launchMessageForTesting = null;
    AppVersionGate.current = AppVersionStatus.ok;
  });

  testWidgets('A LAUNCH TAP BEFORE THE PROFILE: the own project waits for the profile read that is out, then opens over '
      'the list; nothing says it is gone', (WidgetTester tester) async {
    final _Account users = _Account();
    final _Pushes seen = await _app(tester, users);
    final Completer<UserModel?> profile = Completer<UserModel?>();
    users.profileReadOutForTesting = profile.future;
    PushService.instance.launchMessageForTesting = _offer();
    PushService.instance.routeLaunchTap(phone: _me);
    await _pumpFor(tester, const Duration(seconds: 2));
    expect(seen.names, <String?>['/', notificationsRouteName], reason: 'the list opens at once; the place waits');
    expect(users.projectReads, isEmpty, reason: 'nothing read before the profile is in');
    expect(find.text(_gone), findsNothing);

    users.currentUserModel = UserModel.fromJson(<String, dynamic>{'name': 'عميل', 'phone': _me, 'wasCustomer': true});
    profile.complete(users.currentUserModel);
    await _pumpFor(tester, const Duration(seconds: 1));
    expect(users.projectReads, <String>['profile']);
    expect(seen.names, <String?>['/', notificationsRouteName, null], reason: 'the project opened over the list');
    expect(find.text(_gone), findsNothing);
    PushService.instance.navigatorKey.currentState!.popUntil((Route<dynamic> r) => r.isFirst);
    await _pumpFor(tester, const Duration(seconds: 6));
  });

  // e2e D2 (16 Nov 2026): a tap while the splash is still up (the Android card drawn over it, a second tray tap) opened
  // over the splash, which then never left. It is parked now, the newest wins, and opens once the first screen is up.
  testWidgets('A TAP ON THE SPLASH opens nothing over it; the newest is parked and opens with the launch, once',
      (WidgetTester tester) async {
    final _Account users = _Account();
    users.currentUserModel = UserModel.fromJson(<String, dynamic>{'name': 'عميل', 'phone': _me, 'wasCustomer': true});
    final _Pushes seen = await _app(tester, users);
    PushService.instance.shellUpForTesting = false;
    addTearDown(() => PushService.instance.shellUpForTesting = true);
    PushService.instance.tapForTesting(const RemoteMessage(
      data: <String, dynamic>{'type': 'system', 'targetType': '', 'targetId': ''},
      notification: RemoteNotification(title: 'أقدم', body: 'نقرة أقدم'),
    ));
    PushService.instance.tapForTesting(_offer());
    await _pumpFor(tester, const Duration(seconds: 1));
    expect(seen.names, <String?>['/'], reason: 'nothing opens over the splash');
    expect(users.projectReads, isEmpty);

    PushService.instance.routeLaunchTap(phone: _me);
    await _pumpFor(tester, const Duration(seconds: 1));
    expect(seen.names, <String?>['/', notificationsRouteName, null], reason: 'the newest tap opened with the launch');
    expect(users.projectReads, <String>['profile']);
    PushService.instance.routeLaunchTap(phone: _me);
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(seen.names.length, 3, reason: 'spent once');

    // Up now: the next tap routes at once.
    PushService.instance.navigatorKey.currentState!.popUntil((Route<dynamic> r) => r.isFirst);
    await _pumpFor(tester, const Duration(milliseconds: 500));
    seen.names.clear();
    PushService.instance.tapForTesting(_offer());
    await _pumpFor(tester, const Duration(seconds: 1));
    expect(seen.names, <String?>[notificationsRouteName, null]);
    await _pumpFor(tester, const Duration(seconds: 6));
  });

  testWidgets('a profile read that never answers holds the place for eight seconds at most, then the tap says what it '
      'cannot open; with no read out the place is read at once', (WidgetTester tester) async {
    final _Account users = _Account();
    final _Pushes seen = await _app(tester, users);
    users.profileReadOutForTesting = Completer<UserModel?>().future;
    PushService.instance.tapForTesting(_offer());
    await _pumpFor(tester, const Duration(seconds: 7));
    expect(users.projectReads, isEmpty, reason: 'still waiting at seven seconds');
    await _pumpFor(tester, const Duration(seconds: 2));
    expect(users.projectReads, <String>['no profile'], reason: 'read without it after eight');
    expect(find.text(_gone), findsOneWidget);
    await _pumpFor(tester, const Duration(seconds: 6));

    PushService.instance.navigatorKey.currentState!.popUntil((Route<dynamic> r) => r.isFirst);
    await _pumpFor(tester, const Duration(milliseconds: 500));
    seen.names.clear();
    users.profileReadOutForTesting = null;
    PushService.instance.tapForTesting(_offer());
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(users.projectReads, <String>['no profile', 'no profile'], reason: 'CONTROL: no read out, no wait');
    await _pumpFor(tester, const Duration(seconds: 6));
  });
}
