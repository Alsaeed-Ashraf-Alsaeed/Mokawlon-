// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE NAFATH INTRODUCTION OPENS OVER THE SHELL ONLY (general, 15 Nov 2026: on a cold start from a notification, the
// «قريبًا» sheet opened over the chat the tap had opened). The shell asks for the sheet once the profile has loaded; a
// page pushed over the shell in the meantime, as a launch tap pushes its page, keeps the sheet waiting until that page
// is closed, and the sheet then opens once ([NafathPromptWhenShown]). Held on the real HomePage, with the profile held
// back until the test lets it arrive.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart';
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
import 'package:real_state/ui/widgets/nafath/nafath_notice.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966500000003';

UserModel _unverified() => UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _phone, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
      nafathVerified: false,
    );

/// A customer's account that النفاذ has not verified, whose profile arrives only when [arrive] completes. The shell's
/// other reads answer nothing, so no read leaves the test.
class _Me extends UsersCubit {
  final Completer<void> arrive = Completer<void>();

  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async {
    await arrive.future;
    return currentUserModel = _unverified();
  }

  @override
  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
    int atLeast = 0,
  }) async {}

  @override
  Future paginateAllWorkersByRatings(bool? reset) async {}

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {}
}

/// Nafath in the app, offered by the server, with no live number: what `GET /nafath/mfa/current` answers on the shared
/// server today. No call leaves the test.
class _Offered extends NafathMfa {
  const _Offered();
  @override
  Future<NafathAttempt?> current() async => null;
  @override
  Future<NafathAttempt> start(String nationalId) => throw const NafathMfaFailure('error');
  @override
  Future<NafathAttempt> poll(String id) => throw const NafathMfaFailure('error');
}

/// The gate, answered here and not by a server: not open yet, as on the shared server today.
class _NotOpen implements NafathGateSource {
  @override
  Future<Map<String, dynamic>?> read() async => null;
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

NavigatorState get _navigator => PushService.instance.navigatorKey.currentState!;

/// A page pushed on the app's navigator over the shell, as a launch tap pushes the page it opens.
void _open(String text) =>
    unawaited(_navigator.push(MaterialPageRoute<void>(builder: (_) => Scaffold(body: Text(text)))));

final Finder _sheet = find.byType(NafathPromptSheet);

/// The run's cached gate, answered by [_NotOpen]. Made inside the test body, on its fake clock: a future made in
/// `setUp`, outside it, never completes for an await inside it, and the shell would wait on the gate forever.
Future<void> _gateNotOpen() async {
  NafathConfig.forget();
  expect(await NafathConfig.cached(source: _NotOpen()), NafathGate.off, reason: 'CONTROL: the gate the shell reads');
}

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    NafathMfa.debugOverride = const _Offered();
    NafathConfig.forget();
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _phone;
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    NafathConfig.forget();
    NafathMfa.debugOverride = null;
  });

  /// Draws the shell for [me] and runs [checks] in it (the harness of reads_again_shell_test.dart). The shell binds push
  /// on open, and Firebase is not started here: its refusal (core/no-app) is raised by a future nobody awaits. It is the
  /// one thing allowed to escape. A failed check is held and thrown after the zone.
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

  testWidgets(
      'A PAGE OPENED OVER THE SHELL BEFORE THE PROFILE ARRIVES (a notification\'s chat, on a cold start) is not covered: '
      'the introduction waits, opens on the shell when the page is closed, and opens once', (WidgetTester tester) async {
    await _gateNotOpen();
    final _Me me = _Me();
    await inShell(tester, me, () async {
      expect(_sheet, findsNothing, reason: 'CONTROL: no profile yet, no introduction');
      _open('محادثة من الإشعار');
      await _settle(tester);
      me.arrive.complete();
      await _settle(tester);
      expect(me.currentUserModel?.nafathVerified, isFalse, reason: 'CONTROL: the profile arrived, not verified');
      expect(find.text('محادثة من الإشعار'), findsOneWidget, reason: 'the tapped page is on screen');
      expect(_sheet, findsNothing, reason: 'the profile arrived under a page: the introduction waits, it covers nothing');

      _navigator.pop();
      await _settle(tester);
      expect(find.text('محادثة من الإشعار'), findsNothing, reason: 'CONTROL: the page is closed');
      expect(_sheet, findsOneWidget, reason: 'the shell is on top again: the introduction opens, over the shell');

      // Closed with a back press: nothing opens it again in this run (a cold start, or half an hour away, asks again).
      _navigator.pop();
      await _settle(tester);
      expect(_sheet, findsNothing, reason: 'CONTROL: closed');
      _open('صفحة أخرى');
      await _settle(tester);
      _navigator.pop();
      await _settle(tester);
      expect(_sheet, findsNothing, reason: 'once: a later return to the shell opens nothing');
    });
  });

  testWidgets(
      'A PAGE OPENED IN THE FRAME THE PROFILE ARRIVES is not covered either: the sheet is checked again just before it '
      'opens', (WidgetTester tester) async {
    await _gateNotOpen();
    final _Me me = _Me();
    await inShell(tester, me, () async {
      // Asked for first, so it runs first at the end of the next frame, before the shell's own callback opens the sheet.
      WidgetsBinding.instance.addPostFrameCallback((_) => _open('صفحة في الإطار نفسه'));
      me.arrive.complete();
      await _settle(tester);
      expect(me.currentUserModel?.nafathVerified, isFalse, reason: 'CONTROL: the profile arrived, not verified');
      expect(find.text('صفحة في الإطار نفسه'), findsOneWidget, reason: 'CONTROL: the page opened');
      expect(_sheet, findsNothing, reason: 'the page opened after the ask, before the sheet: it is not covered');

      _navigator.pop();
      await _settle(tester);
      expect(_sheet, findsOneWidget, reason: 'the page closed: the introduction opens, over the shell');
    });
  });

  testWidgets('CONTROL: with nothing over the shell, the introduction opens as soon as the profile arrives, as before',
      (WidgetTester tester) async {
    await _gateNotOpen();
    final _Me me = _Me();
    await inShell(tester, me, () async {
      expect(_sheet, findsNothing, reason: 'no profile yet, no introduction');
      me.arrive.complete();
      await _settle(tester);
      expect(_sheet, findsOneWidget, reason: 'the shell is on top: the introduction opens at once');
    });
  });
}
