// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HOME PAGE'S GOODS ROW READS AGAIN. The owner, 14 Nov 2026, first-hand: «goods section in the home page does not
// show the items at all even if there are a lot of goods». The row «سوق المواد والمعدات» was read once, when the shell
// opened, and never again: the feed's read again (a page above it closed, its tab chosen again, a push heard, the poll,
// the pull) read the paid ads, the properties, the contractors, the projects and the ideas, and not the goods. A phone
// whose app opened while the market was empty, or whose first read failed, said «لا توجد عروض في السوق حالياً» until
// the app was killed, however many goods were published since. Held on the real HomePage, a customer's, with a goods
// source that has nothing at the launch and one good afterwards.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/data/api/deal_tasks.dart';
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

/// What the empty row says (ListingsCarousel), and the good published after the launch.
const String _none = 'لا توجد عروض في السوق حالياً';
const String _steel = 'حديد تسليح سابك ١٢ مم';

UserModel _customer() => UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _phone, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
      nafathVerified: true,
    );

/// A customer's account; the feed's other rows answer nothing, so no read leaves the test.
class _Me extends UsersCubit {
  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async => currentUserModel = _customer();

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
}

Listing _good(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': '', 'title': _steel, 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-11-14 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// The market's strip (H2): nothing until [published], then one good. Counts every read.
class _Market implements ListingsReads {
  bool published = false;
  int stripReads = 0;

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async {
    stripReads++;
    return ListingsPage(listings: published ? <Listing>[_good('g1')] : const <Listing>[], cursor: null, exhausted: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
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

  /// Draws the shell over [market] and runs [checks] in it. The view is the phone's width and many screens tall, so the
  /// feed's lazy list builds the goods row; the app's sizes are told the phone's own screen (docs/LESSONS.md, 14 Nov: a
  /// taller view does not build more of a ScreenUtil page). The shell binds push on open and Firebase is not started
  /// here: its refusal (core/no-app) is the one thing allowed to escape, as in reads_again_shell_test.dart.
  Future<void> inShell(WidgetTester tester, _Market market, Future<void> Function() checks) async {
    tester.view
      ..physicalSize = const Size(1080, 24000)
      ..devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    ScreenUtil.configure(
      data: const MediaQueryData(size: Size(1080 / 2.625, 2400 / 2.625), devicePixelRatio: 2.625),
      designSize: const Size(400, 800),
      minTextAdapt: false,
      splitScreenMode: false,
      fontSizeResolver: FontSizeResolvers.width,
    );
    final _Me me = _Me();
    final DebugPrintCallback wasDebugPrint = debugPrint;
    debugPrint = (String? message, {int? wrapWidth}) {};
    final List<Object> escaped = <Object>[];
    bool ran = false;
    Object? failed;
    StackTrace? failedAt;
    try {
      await runZonedGuarded<Future<void>>(() async {
        await tester.pumpWidget(MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<UsersCubit>.value(value: me),
            BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
            BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
            BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
            BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
            BlocProvider<ListingsCubit>(create: (_) => ListingsCubit(listingsReads: market)),
          ],
          child: MaterialApp(
            navigatorKey: PushService.instance.navigatorKey,
            home: const HomePage(phone: _phone),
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

  testWidgets('A PAGE ABOVE THE HOME FEED CLOSED: the goods row is read again and draws the good published since the launch',
      (WidgetTester tester) async {
    final _Market market = _Market();
    await inShell(tester, market, () async {
      expect(market.stripReads, 1, reason: 'CONTROL: the launch read the strip once');
      expect(find.text(_none), findsOneWidget, reason: 'CONTROL: nothing on the market at the launch');
      market.published = true;
      unawaited(PushService.instance.navigatorKey.currentState!
          .push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوق الواجهة')))));
      await _settle(tester);
      expect(market.stripReads, 1, reason: 'covered, the feed reads nothing');
      PushService.instance.navigatorKey.currentState!.pop();
      await _settle(tester);
      expect(market.stripReads, 2, reason: 'shown again, the goods row is read again');
      expect(find.text(_steel), findsOneWidget);
      expect(find.text(_none), findsNothing);
    });
  });

  testWidgets('A PULL ON THE HOME FEED reads the goods row again too, not from the five-minute cache',
      (WidgetTester tester) async {
    final _Market market = _Market();
    await inShell(tester, market, () async {
      expect(find.text(_none), findsOneWidget, reason: 'CONTROL: nothing on the market at the launch');
      market.published = true;
      final RefreshIndicatorState pull = tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator).first);
      unawaited(pull.show());
      await _settle(tester);
      expect(market.stripReads, 2, reason: 'the pull read the strip again, a minute after the launch read it');
      expect(find.text(_steel), findsOneWidget);
      expect(find.text(_none), findsNothing);
    });
  });

  // The owner, 14 Nov 2026, first-hand: the deal banner's × «removes it and once the page reload you have to show it again».
  testWidgets('A PULL ON THE HOME FEED reads the deal banner\'s list again and shows a closed banner again; the minute poll does not',
      (WidgetTester tester) async {
    final FakeTaskReads reads = FakeTaskReads()..next = dataOf(ask: <String>['d-1']);
    DealTasks.shared = DealTasks(reads.read, FakeDealStore());
    addTearDown(() => DealTasks.shared = null);
    final _Market market = _Market();
    await inShell(tester, market, () async {
      final Finder banner = find.byKey(const ValueKey<String>('dealTaskBanner'));
      expect(reads.asked, 1, reason: 'CONTROL: the shell read the list when it opened');
      expect(banner, findsOneWidget, reason: 'CONTROL: the banner is drawn');
      await tester.tap(find.byKey(const ValueKey<String>('dealTaskDismiss')));
      await _settle(tester);
      expect(banner, findsNothing, reason: 'CONTROL: closed');

      final int strips = market.stripReads;
      await tester.pump(const Duration(minutes: 1, seconds: 1));
      await _settle(tester);
      expect(market.stripReads, greaterThan(strips), reason: 'CONTROL: the minute poll ran');
      expect(reads.asked, 1, reason: 'the poll does not read the banner\'s list');
      expect(banner, findsNothing, reason: 'so a closed banner stays closed between pulls');

      final RefreshIndicatorState pull = tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator).first);
      unawaited(pull.show());
      await _settle(tester);
      expect(reads.asked, 2, reason: 'the pull read the banner\'s list');
      expect(banner, findsOneWidget, reason: 'and the banner shows again');
    });
  });
}
