// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HOME SHELL'S HALF OF «update any page you navigate to it» (the owner, 12 Nov 2026, first-hand). The shell keeps
// every tab it has opened built, in an IndexedStack, which does not turn off a hidden tab's TickerMode by itself; the
// shell does, so a tab chosen again reads again ([ReadsAgainWhenShown]) and a hidden tab stays quiet when a page
// above the shell pops. Held on the real HomePage: the home feed's re-read is counted by its top-rated row, a tab's by
// a contractor's «المشاريع», whose read again is the board's own. A customer's «طلباتي» held it until that tab left the
// bar (the owner, 16 Nov 2026). The signal itself is held in reads_again_when_shown_test.dart.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/posted_since.dart';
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

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

UserModel _account({required bool customer}) => UserModel(
      name: customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _phone, stars: '0', wasCustomer: customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], nafathVerified: true,
    );

/// A customer's account, or a contractor's, with the reads this file counts: the feed's top-rated row (read on every
/// feed re-read) and a contractor's «المشاريع» tab, the board. The tab's opening read is the only board read in the
/// shell that passes the tab's trades (the shell's and the feed's pass none), and its read again is
/// [UsersCubit.readAskedServicesAgain], which only the tab makes. All answer nothing, so no read leaves the test.
class _Me extends UsersCubit {
  _Me({this.contractor = false});

  final bool contractor;
  int ratingReads = 0;
  int boardTabOpens = 0;
  int boardTabAgain = 0;

  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async => currentUserModel = _account(customer: !contractor);

  @override
  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
    int atLeast = 0,
  }) async {
    if (trades != null) boardTabOpens++;
  }

  @override
  Future<void> readAskedServicesAgain({AskedServiceFilter? filter, List<String>? trades, PostedSince? since}) async {
    boardTabAgain++;
  }

  @override
  Future paginateAllWorkersByRatings(bool? reset) async {
    ratingReads++;
  }

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {}
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tab(WidgetTester tester, IconData icon) async {
  await tester.tap(find.byIcon(icon));
  await _settle(tester);
}

/// An opaque page over the shell, and its pop.
Future<void> _coverAndUncover(WidgetTester tester) async {
  unawaited(PushService.instance.navigatorKey.currentState!
      .push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوق الواجهة')))));
  await _settle(tester);
  expect(find.text('صفحة فوق الواجهة'), findsOneWidget, reason: 'the page above is drawn, or nothing was covered');
  PushService.instance.navigatorKey.currentState!.pop();
  await _settle(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _phone;
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  /// Draws the shell for [me] and runs [checks] in it. The shell binds push on open, and Firebase is not started here:
  /// its refusal (core/no-app) is raised by a future nobody awaits. It is the one thing allowed to escape. A failed
  /// check is held and thrown after the zone (thrown inside it, the zone would take it and the test would hang).
  Future<void> inShell(WidgetTester tester, _Me me, Future<void> Function() checks) async {
    final DebugPrintCallback wasDebugPrint = debugPrint;
    debugPrint = (String? message, {int? wrapWidth}) {};
    final List<Object> escaped = <Object>[];
    bool ran = false;
    Object? failed;
    StackTrace? failedAt;
    try {
      await runZonedGuarded<Future<void>>(() async {
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<UsersCubit>.value(value: me),
              BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
              BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
              BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
              BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
              BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
            ],
            child: MaterialApp(
              navigatorKey: PushService.instance.navigatorKey,
              home: const HomePage(phone: _phone),
            ),
          ),
        ));
        await _settle(tester);
        try {
          await checks();
          ran = true;
        } catch (e, s) {
          failed = e;
          failedAt = s;
        }
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(milliseconds: 100));
      }, (Object e, StackTrace _) => escaped.add(e));
      if (failed != null) Error.throwWithStackTrace(failed!, failedAt!);
      expect(escaped.every((Object e) => e is FirebaseException), isTrue,
          reason: 'only the push binding\'s refusal may escape: $escaped');
      expect(ran, isTrue, reason: 'the checks never finished; what escaped: $escaped');
    } finally {
      debugPrint = wasDebugPrint;
      await me.close();
    }
  }

  testWidgets('THE HOME FEED reads again when a page above the shell pops, and not while it is covered',
      (WidgetTester tester) async {
    final _Me me = _Me();
    await inShell(tester, me, () async {
      final int opened = me.ratingReads;
      expect(opened, greaterThan(0), reason: 'CONTROL: the feed\'s opening read is counted here');
      unawaited(PushService.instance.navigatorKey.currentState!
          .push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوق الواجهة')))));
      await _settle(tester);
      expect(me.ratingReads, opened, reason: 'covered, the feed reads nothing');
      PushService.instance.navigatorKey.currentState!.pop();
      await _settle(tester);
      expect(me.ratingReads, opened + 1, reason: 'the page above popped: the feed read again, once');
    });
  });

  testWidgets('A TAB CHOSEN AGAIN reads again; a hidden tab stays quiet when a page above the shell pops',
      (WidgetTester tester) async {
    // A contractor's «المشاريع»: the same page, and the same mixin, as the customer's «طلباتي» this held before that
    // tab left the bar (the owner, 16 Nov 2026).
    final _Me me = _Me(contractor: true);
    await inShell(tester, me, () async {
      expect(me.boardTabOpens, 0, reason: '«المشاريع» is not built until it is opened');
      await _tab(tester, Icons.assignment_outlined);
      expect(me.boardTabOpens, greaterThan(0), reason: 'CONTROL: «المشاريع» opened, and read its first page');
      expect(me.boardTabAgain, 0, reason: 'its opening read is not a read again');
      final int feed = me.ratingReads;

      await _tab(tester, Icons.home_outlined);
      expect(<int>[me.ratingReads, me.boardTabAgain], <int>[feed + 1, 0],
          reason: 'the home tab chosen again reads again; «المشاريع», now hidden, does not');

      await _tab(tester, Icons.assignment_outlined);
      expect(<int>[me.ratingReads, me.boardTabAgain], <int>[feed + 1, 1], reason: '«المشاريع» chosen again reads again');

      await _tab(tester, Icons.home_outlined);
      expect(me.ratingReads, feed + 2);
      await _coverAndUncover(tester);
      expect(<int>[me.ratingReads, me.boardTabAgain], <int>[feed + 3, 1],
          reason: 'a pop over the shell reads the tab shown, never the hidden one');
    });
  });
}
