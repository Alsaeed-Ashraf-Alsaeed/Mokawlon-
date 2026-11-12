// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROJECTS BOARD IS NOT A CUSTOMER'S (the owner, 12 Nov 2026, first-hand: «projects listing should not appear
// to the normal user», then «no keep it for the guest , no need for the server update»). A guest and a contractor
// see the projects customers have posted; a signed-in customer never does, and neither does a signed-in account
// whose profile has not arrived yet, so a customer's screen never flashes the board while it is read. Held where
// it is DRAWN (the home feed's «المشاريع المعروضة», the bar's «المشاريع») and where it is READ (the board's
// first page, at launch and on the feed's re-read): a customer's app neither shows it nor asks for it.
import 'dart:async';
import 'dart:io';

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
import 'package:real_state/logic/users_cubit/projects_board.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/widgets/home/home_feed.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

const String _section = 'المشاريع المعروضة';

UserModel _user({required bool customer}) => UserModel(
      name: customer ? 'عميل' : 'مقاول',
      location: 'الرياض',
      date: '2026-08-20 10:00:00.000',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: _phone,
      stars: '0',
      wasCustomer: customer,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
      nafathVerified: true,
    );

/// The account the shell is drawn for, and a count of the board's reads. The profile is [arrives]'s answer, which a
/// test may hold back to draw the moment before it lands. Every board read is counted and answers nothing, so no
/// read leaves the test; the top-rated row's reads are counted too, as the control that the feed did read.
class _Me extends UsersCubit {
  _Me(this.arrives);

  final Future<UserModel?> arrives;
  int boardReads = 0;
  int ratingReads = 0;

  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async {
    currentUserModel = await arrives;
    return currentUserModel;
  }

  @override
  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
    int atLeast = 0,
  }) async {
    boardReads++;
  }

  @override
  Future paginateAllWorkersByRatings(bool? reset) async {
    ratingReads++;
  }

  /// The reader's own requests, which the tab shows a customer (and anybody not read yet): counted, answering nothing.
  int mineReads = 0;

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    mineReads++;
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

  group('WHO SEES THE BOARD', () {
    test('a guest and a contractor; never a customer, nor a signed-in account not read yet', () {
      expect(seesProjectsBoard(guest: true, user: null), isTrue, reason: 'a guest: «no keep it for the guest»');
      expect(seesProjectsBoard(guest: false, user: _user(customer: false)), isTrue, reason: 'a contractor');
      expect(seesProjectsBoard(guest: false, user: _user(customer: true)), isFalse, reason: 'a customer');
      expect(seesProjectsBoard(guest: false, user: null), isFalse, reason: 'signed in, the profile not read yet');
    });
  });

  /// Draws the shell for [me] and runs [checks] in it. The shell binds push on open, and Firebase is not started here:
  /// its refusal (core/no-app) is raised by a future nobody awaits. It is the one thing allowed to escape.
  Future<void> inShell(WidgetTester tester, _Me me, Future<void> Function() checks) async {
    final DebugPrintCallback wasDebugPrint = debugPrint;
    // This build has no API address, so every other feed under the bar logs its refusal with a stack trace.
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
              home: HomePage(phone: isGuestUser ? '' : _phone),
            ),
          ),
        ));
        await tester.pump(const Duration(milliseconds: 500));
        // A failed check is held and thrown below: thrown here, the zone would take it and this body would never end.
        try {
          await checks();
          ran = true;
        } catch (e, s) {
          failed = e;
          failedAt = s;
        }
        // Put the tree away before the timers it started are checked, and before the print is put back.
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

  /// The label under the bar's clipboard icon (drawn filled once its tab is chosen), or null when the bar has no such tab (a guest's).
  String? boardTabLabel(WidgetTester tester) {
    final Finder tab = find.ancestor(
        of: find.byWidgetPredicate(
            (Widget w) => w is Icon && (w.icon == Icons.assignment_outlined || w.icon == Icons.assignment)),
        matching: find.byType(NavigationDestination));
    if (tab.evaluate().isEmpty) return null;
    return <String>[
      for (final Element e in find.descendant(of: tab, matching: find.byType(Text)).evaluate())
        (e.widget as Text).data ?? '',
    ].join();
  }

  group('THE SHELL', () {
    testWidgets('A CUSTOMER\'S home has no projects board: not drawn, not read, and the tab is their own «طلباتي»',
        (WidgetTester tester) async {
      final _Me me = _Me(Future<UserModel?>.value(_user(customer: true)));
      await inShell(tester, me, () async {
        expect(find.text(_section), findsNothing);
        expect(find.text('المشاريع'), findsNothing, reason: 'nor the contractor\'s tab');
        expect(boardTabLabel(tester), 'طلباتي');
        expect(me.boardReads, 0, reason: 'the board is not asked for either');
        expect(me.ratingReads, greaterThan(0), reason: 'the control: the feed did read its other lists');
      });
    });

    testWidgets('A CONTRACTOR\'S home draws the board and reads it, and the tab is «المشاريع»',
        (WidgetTester tester) async {
      final _Me me = _Me(Future<UserModel?>.value(_user(customer: false)));
      await inShell(tester, me, () async {
        expect(find.text(_section), findsOneWidget);
        expect(boardTabLabel(tester), 'المشاريع');
        expect(me.boardReads, greaterThan(0));
      });
    });

    testWidgets('A GUEST\'S home keeps the board, drawn and read («no keep it for the guest»)',
        (WidgetTester tester) async {
      isGuestUser = true;
      final _Me me = _Me(Future<UserModel?>.value(null));
      await inShell(tester, me, () async {
        expect(find.text(_section), findsOneWidget);
        expect(boardTabLabel(tester), isNull, reason: 'a guest has no requests tab; the feed is where they see it');
        expect(me.boardReads, greaterThan(0));
      });
    });

    for (final bool customer in <bool>[false, true]) {
      for (final bool openTab in <bool>[false, true]) {
        final String who = customer ? 'a CUSTOMER' : 'a CONTRACTOR';
        final String tab = openTab ? ', the tab opened meanwhile' : '';
        testWidgets('BEFORE THE PROFILE ARRIVES nothing of the board shows or is read$tab; then it is $who\'s',
            (WidgetTester tester) async {
          final Completer<UserModel?> profile = Completer<UserModel?>();
          final _Me me = _Me(profile.future);
          await inShell(tester, me, () async {
            expect(find.text(_section), findsNothing,
                reason: 'a customer must never flash it while the profile is read');
            expect(boardTabLabel(tester), 'طلباتي');
            expect(me.boardReads, 0);
            expect(me.ratingReads, greaterThan(0), reason: 'the control: the feed is drawn and reading');
            if (openTab) {
              await tester.tap(find.byIcon(Icons.assignment_outlined));
              await tester.pump();
              await tester.pump(const Duration(milliseconds: 500));
              expect(me.boardReads, 0,
                  reason: 'the tab is the reader\'s own requests until the profile says otherwise');
              expect(me.mineReads, greaterThan(0), reason: 'the control: the tab was drawn and read its list');
            }

            profile.complete(_user(customer: customer));
            await tester.pump();
            await tester.pump(const Duration(milliseconds: 300));
            if (customer) {
              expect(find.text(_section), findsNothing);
              expect(boardTabLabel(tester), 'طلباتي');
              expect(me.boardReads, 0);
            } else {
              expect(find.text(_section), findsOneWidget, reason: 'drawn once the profile says contractor');
              expect(boardTabLabel(tester), 'المشاريع');
              expect(me.boardReads, greaterThan(0), reason: 'and read then, since the first frame could not know');
            }
          });
        });
      }
    }
  });

  group('THE FEED\'S RE-READ', () {
    /// The home feed alone for [me], re-reading itself every 200 ms; answers once four ticks have had their time.
    Future<void> feedOf(WidgetTester tester, _Me me) async {
      addTearDown(me.close);
      final SponsoredCubit sponsored = SponsoredCubit();
      final PropertiesCubit properties = PropertiesCubit();
      final ListingsCubit listings = ListingsCubit();
      for (final dynamic c in <dynamic>[sponsored, properties, listings]) {
        addTearDown(() => c.close());
      }
      final DebugPrintCallback wasDebugPrint = debugPrint;
      // Put back before the test ends, not in a tear-down: the binding checks it first.
      debugPrint = (String? message, {int? wrapWidth}) {};
      try {
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<UsersCubit>.value(value: me),
              BlocProvider<SponsoredCubit>.value(value: sponsored),
              BlocProvider<PropertiesCubit>.value(value: properties),
              BlocProvider<ListingsCubit>.value(value: listings),
            ],
            child: MaterialApp(
              home: Scaffold(
                body: HomeFeedView(
                  onOpenProfile: () {},
                  onRequestService: () {},
                  onBrowseServices: () {},
                  onBrowseRequests: () {},
                  pollEvery: const Duration(milliseconds: 200),
                ),
              ),
            ),
          ),
        ));
        for (int i = 0; i < 4; i++) {
          await tester.pump(const Duration(milliseconds: 200));
        }
        await tester.pumpWidget(const SizedBox());
      } finally {
        debugPrint = wasDebugPrint;
      }
    }

    testWidgets('a CUSTOMER\'S feed re-reads its lists and never the board; a contractor\'s re-reads the board too',
        (WidgetTester tester) async {
      final _Me customer = _Me(Future<UserModel?>.value(null))..currentUserModel = _user(customer: true);
      await feedOf(tester, customer);
      expect(customer.ratingReads, greaterThan(1), reason: 'the control: the re-read ran');
      expect(customer.boardReads, 0);

      final _Me contractor = _Me(Future<UserModel?>.value(null))..currentUserModel = _user(customer: false);
      await feedOf(tester, contractor);
      expect(contractor.ratingReads, greaterThan(1));
      expect(contractor.boardReads, greaterThan(1), reason: 'the same re-read, a contractor\'s');
    });
  });

  group('THE OTHER DOORS (at the source: the profile page needs the whole signed-in shell to pump)', () {
    // Code only: a line commented out must not satisfy a check that it is there.
    String code(String path) =>
        File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

    test('«الطلبات المحفوظة» on حسابي is a board reader\'s row only: a customer has none, saved or not', () {
      final String profile = code('lib/ui/pages/profile_page.dart');
      final int tile = profile.indexOf("title: 'الطلبات المحفوظة'");
      expect(tile, isNonNegative);
      final int builder = profile.lastIndexOf('AnimatedBuilder(', tile);
      expect(
          profile.substring(builder, tile),
          contains(
              'if (!seesProjectsBoard(guest: isGuestUser, user: _user)) {\n              return const SizedBox.shrink();'));
    });
  });
}
