// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOARD TAB'S NAME IN A CONTRACTOR'S BAR (the owner, 10 Nov 2026: "contractor app in the bottom bar
// instead of orders make it projects below the icon the label I mean"): the projects customers have posted
// («المشاريع», no longer «الطلبات»). And A CUSTOMER'S BAR WITHOUT ITS «طلباتي», which shared that place (the owner,
// 16 Nov 2026, first-hand: «remove it no need for it , there is a listile in the profile page for the user
// projetcs»): a customer's projects are «مشاريعي» on حسابي. Drawn, not read: the bar is built for each, and what
// is under its icons is what is looked at.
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

  /// Draws the signed-in shell for [customer] and answers what its bar shows ([_Bar]).
  Future<_Bar> barOf(WidgetTester tester, {required bool customer}) async {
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
      final _Bar? bar = await runZonedGuarded<Future<_Bar?>>(() async {
      _Bar? bar;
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
      final Finder destinations = find.byType(NavigationDestination);
      expect(destinations, findsWidgets, reason: 'the control: the bar is drawn at all');
      String wordsOf(Finder destination) => <String>[
            for (final Element e in find.descendant(of: destination, matching: find.byType(Text)).evaluate())
              (e.widget as Text).data ?? '',
          ].join();
      final Finder board = find.ancestor(of: find.byIcon(Icons.assignment_outlined), matching: find.byType(NavigationDestination));
      expect(board.evaluate().length, lessThan(2), reason: 'a bar never has two board tabs');
      bar = _Bar(
        <String>[for (int i = 0; i < destinations.evaluate().length; i++) wordsOf(destinations.at(i))],
        board.evaluate().isEmpty ? null : wordsOf(board),
      );
      } catch (e, s) {
        failure = e;
        failureTrace = s;
      }
      // Put the tree away before the timers it started are checked, and before the print is put back.
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 100));
      return bar;
      }, (Object e, StackTrace _) => escaped.add(e));
      if (failure != null) Error.throwWithStackTrace(failure!, failureTrace!);
      expect(escaped.every((Object e) => e is FirebaseException), isTrue, reason: 'only the push binding\'s refusal may escape: $escaped');
      // A body that ended in an error leaves no bar: say so, rather than fail on a null.
      expect(bar, isNotNull, reason: 'the bar was never read; what escaped: $escaped');
      return bar!;
    } finally {
      debugPrint = wasDebugPrint;
    }
  }

  testWidgets('A CONTRACTOR\'S board tab is «المشاريع» under its icon, not «الطلبات»', (WidgetTester tester) async {
    final _Bar bar = await barOf(tester, customer: false);
    expect(bar.board, 'المشاريع');
  });

  testWidgets('A CUSTOMER\'S bar has no «طلباتي» any more (the owner, 16 Nov 2026: «remove it no need for it»), and '
      'keeps «حسابي», where «مشاريعي» opens the same list', (WidgetTester tester) async {
    final _Bar bar = await barOf(tester, customer: true);
    expect(bar.board, isNull, reason: 'no clipboard tab in a customer\'s bar');
    expect(bar.labels, isNot(contains('طلباتي')));
    expect(bar.labels, isNot(contains('المشاريع')), reason: 'nor the contractor\'s board, which a customer never sees');
    expect(bar.labels, isNot(contains('أضف مشروع')), reason: 'nor the centre «أضف مشروع»: «مشاريعي»\'s button now (the owner, 16 Nov 2026)');
    expect(bar.labels, isNot(contains('دخول')), reason: 'no centre button of any kind: «دخول» is a guest\'s');
    expect(bar.labels, contains('حسابي'), reason: 'the control: the bar was read, and the tab holding «مشاريعي» is in it');
  });
}

/// What a bar shows: every destination's label, in order, and the label under the board tab's clipboard icon (null
/// when the bar has no such tab).
class _Bar {
  const _Bar(this.labels, this.board);

  final List<String> labels;
  final String? board;
}
