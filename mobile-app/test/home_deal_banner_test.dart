// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEAL BANNER IN THE REAL SHELL (S-H; owner, 12 Nov 2026: "a banner on top that is always there, outside the chat too"). The banner's
// own states are drawn in deal_tasks_banner_test.dart; here it is the HOME SHELL that is looked at: that it opens with a read of what
// waits on the account, after emptying what the last account left; that a guest's shell reads nothing and shows nothing; that the app
// coming back to the front reads it again; and that what is drawn sits over the tabs, not in them.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/home_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'deal_tasks_support.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

/// The signed-in account the shell is drawn for, already loaded (so it neither waits on the network nor offers the Nafath introduction).
class _Me extends UsersCubit {
  _Me() : super() {
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _phone, stars: '0',
      wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[], nafathVerified: true,
    );
  }

  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async => currentUserModel;
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late FakeTaskReads reads;
  late DealTasks tasks;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    reads = FakeTaskReads();
    tasks = DealTasks(reads.read, FakeDealStore());
    DealTasks.shared = tasks;
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    DealTasks.shared = null;
  });

  /// Runs [body] over the shell of [guest] or the signed-in account. This build has no API address, so every feed under the bar logs its
  /// refusal; the shell binds push on open and Firebase is not started here, so its refusal is the one thing allowed to escape.
  Future<void> inShell(WidgetTester tester, {required bool guest, required Future<void> Function() body}) async {
    isGuestUser = guest;
    userPhone = guest ? null : _phone;
    final DebugPrintCallback wasDebugPrint = debugPrint;
    debugPrint = (String? message, {int? wrapWidth}) {};
    final List<Object> escaped = <Object>[];
    // A failed expectation inside the guarded zone is kept and thrown again OUTSIDE it: left to the zone it ends the body and the await
    // below never returns, so a broken shell would hang the suite until the framework's timeout instead of failing it.
    Object? failure;
    StackTrace? failureTrace;
    try {
      await runZonedGuarded<Future<void>>(() async {
        try {
          await tester.pumpWidget(ScreenUtilInit(
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => MultiBlocProvider(
              providers: <BlocProvider<dynamic>>[
                BlocProvider<UsersCubit>(create: (_) => _Me()),
                BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
                BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
                BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
                BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
                BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
              ],
              child: MaterialApp(
                navigatorKey: PushService.instance.navigatorKey,
                home: HomePage(phone: guest ? '' : _phone),
              ),
            ),
          ));
          await tester.pump(const Duration(milliseconds: 500));
          await body();
        } catch (e, s) {
          failure = e;
          failureTrace = s;
        }
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(milliseconds: 100));
      }, (Object e, StackTrace _) => escaped.add(e));
      if (failure != null) Error.throwWithStackTrace(failure!, failureTrace!);
      expect(escaped.every((Object e) => e is FirebaseException), isTrue, reason: 'only the push binding\'s refusal may escape: $escaped');
    } finally {
      debugPrint = wasDebugPrint;
    }
  }

  Finder banner() => find.byKey(const ValueKey<String>('dealTaskBanner'));

  testWidgets('A SIGNED-IN SHELL empties the last account\'s deals, reads this one\'s, and draws the question over the tabs', (WidgetTester tester) async {
    // The last account's list is still in the app when this shell opens.
    reads.next = dataOf(ask: <String>['stale']);
    await tester.runAsync(tasks.refresh);
    expect(tasks.data.toAnswer.single.dealId, 'stale');
    reads.asked = 0;
    reads.gated = true;

    await inShell(tester, guest: false, body: () async {
      expect(banner(), findsNothing, reason: 'the last account\'s question is not drawn while this one\'s read is out');
      expect(tasks.data.isEmpty, isTrue);
      expect(reads.asked, 1, reason: 'one read when the shell opens');
      reads.gates.single.complete(dataOf(ask: <String>['d-1']));
      await tester.runAsync(settle);
      await tester.pump();
      expect(banner(), findsOneWidget);
      expect(find.text('هل أخذت العقار «شقة للإيجار في حي الملقا»؟'), findsOneWidget);
      expect(tester.getTopLeft(find.byType(IndexedStack)).dy, greaterThanOrEqualTo(tester.getBottomLeft(banner()).dy),
          reason: 'over the tabs, not inside one of them');
      expect(tester.getTopLeft(banner()).dy, 0, reason: 'at the very top of the screen, under the status bar');
    });
  });

  testWidgets('A GUEST\'S SHELL reads nothing and shows nothing, whatever the last account left', (WidgetTester tester) async {
    reads.next = dataOf(ask: <String>['stale']);
    await tester.runAsync(tasks.refresh);
    reads.asked = 0;

    await inShell(tester, guest: true, body: () async {
      expect(banner(), findsNothing);
      expect(tasks.data.isEmpty, isTrue);
      expect(reads.asked, 0, reason: 'a guest has no deals to ask the server about');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      expect(reads.asked, 0, reason: 'nor when the app comes back');
    });
  });

  testWidgets('THE APP COMING BACK TO THE FRONT reads the list again; leaving it does not', (WidgetTester tester) async {
    reads.next = const DealTasksData();
    await inShell(tester, guest: false, body: () async {
      await tester.runAsync(settle);
      final int opened = reads.asked;
      expect(opened, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump();
      expect(reads.asked, opened, reason: 'going away asks nothing');
      reads.next = dataOf(rate: <String>['r-1']);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.runAsync(settle);
      await tester.pump();
      expect(reads.asked, opened + 1);
      expect(find.byKey(const ValueKey<String>('dealTaskRate')), findsOneWidget, reason: 'a rating that came due while the app was away is asked at once');
    });
  });
}
