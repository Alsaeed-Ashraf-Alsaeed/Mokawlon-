// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOARD TAB'S NAME IN A CONTRACTOR'S BAR (the owner, 10 Nov 2026: "contractor app in the bottom bar
// instead of orders make it projects below the icon the label I mean"). One page, two readers: a customer's
// is their own requests («طلباتي»), a contractor's is the projects customers have posted («المشاريع», no
// longer «الطلبات»). Drawn, not read: the bar is built for each, and the label under the clipboard icon is
// what is looked at.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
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

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

/// The signed-in account the bar is drawn for: a customer or a contractor, already loaded (so the shell
/// neither waits on the network nor offers the Nafath introduction, which a verified account is not shown).
class _Me extends UsersCubit {
  _Me({required bool customer}) : super() {
    currentUserModel = UserModel(
      name: customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _phone, stars: '0',
      wasCustomer: customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[], nafathVerified: true,
    );
  }

  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async => currentUserModel;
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

  /// Draws the signed-in shell for [customer] and answers the label of the destination whose icon is the
  /// board tab's clipboard.
  Future<List<String>> barOf(WidgetTester tester, {required bool customer}) async {
    final DebugPrintCallback wasDebugPrint = debugPrint;
    // This build has no API address, so every feed under the bar logs its refusal with a stack trace.
    debugPrint = (String? message, {int? wrapWidth}) {};
    // The shell binds push on open, and Firebase is not started here: its refusal (core/no-app) is raised by a
    // future nobody awaits. It is the one thing allowed to escape, and nothing else is.
    final List<Object> escaped = <Object>[];
    // A failed check inside the guarded zone is kept and thrown again OUTSIDE it: left to the zone it ends the body
    // and the await below never returns, so a broken bar would hang the run instead of failing it (docs/LESSONS.md).
    Object? failure;
    StackTrace? failureTrace;
    try {
      final List<String>? words = await runZonedGuarded<Future<List<String>>>(() async {
      List<String> words = const <String>[];
      try {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<UsersCubit>(create: (_) => _Me(customer: customer)),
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
      await tester.pump(const Duration(milliseconds: 500));
      final Finder board = find.ancestor(of: find.byIcon(Icons.assignment_outlined), matching: find.byType(NavigationDestination));
      expect(board, findsOneWidget, reason: 'the signed-in bar has one board tab, and the control: the bar is drawn at all');
      words = <String>[
        for (final Element e in find.descendant(of: board, matching: find.byType(Text)).evaluate()) (e.widget as Text).data ?? '',
      ];
      } catch (e, s) {
        failure = e;
        failureTrace = s;
      }
      // Put the tree away before the timers it started are checked, and before the print is put back.
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 100));
      return words;
      }, (Object e, StackTrace _) => escaped.add(e));
      if (failure != null) Error.throwWithStackTrace(failure!, failureTrace!);
      expect(escaped.every((Object e) => e is FirebaseException), isTrue, reason: 'only the push binding\'s refusal may escape: $escaped');
      // A body that ended in an error leaves no words: say so, rather than fail on a null.
      expect(words, isNotNull, reason: 'the bar was never read; what escaped: $escaped');
      return words!;
    } finally {
      debugPrint = wasDebugPrint;
    }
  }

  testWidgets('A CONTRACTOR\'S board tab is «المشاريع» under its icon, not «الطلبات»', (WidgetTester tester) async {
    final List<String> words = await barOf(tester, customer: false);
    expect(words, <String>['المشاريع']);
  });

  testWidgets('A CUSTOMER\'S stays «طلباتي»: the same page, their own requests', (WidgetTester tester) async {
    final List<String> words = await barOf(tester, customer: true);
    expect(words, <String>['طلباتي']);
  });
}
