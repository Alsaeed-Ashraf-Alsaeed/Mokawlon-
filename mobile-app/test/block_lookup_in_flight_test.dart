// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0, the delta review's D-1. On the idea photo page the menu finds its account only by a LOOKUP when a block is pressed (a gallery
// photograph names only its maker's profile address), so it had no key to hold while the block was out: the ⋮ stayed pressable, a second confirmation
// could open, and when the first answer landed the page's `onBlocked` (`Navigator.of(context).maybePop()`, which pops the TOP route) closed THAT
// confirmation instead of the page, and the photo of the person just blocked stayed on screen, against the page's own rule («the photo the user just
// blocked cannot stay on screen»). The reviewer's probe P5 is the first test here, written as a test.
// A menu like that now takes `lookup:<kind>:<content>` when the block is confirmed and holds it through the lookup AND the server's answer, so its ⋮
// draws the same progress as every other menu's and nothing can open over it. The hosts' `onBlocked` is not changed. A guest is never tracked.
// The progress carries no words. Every sentence expected is written out here, never read from the code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee76';
const String _slug = 'مؤسسة-الاختبار';
const String _unavailable = 'تعذر الوصول إلى هذا الحساب الآن، برجاء المحاولة لاحقا';

class _Server implements BlockedRemote {
  final List<String> calls = <String>[];
  Object? refuse;
  Completer<void>? hold;

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    final Completer<void>? h = hold;
    hold = null;
    if (h != null) await h.future;
    if (refuse != null) throw refuse!;
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');

  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
}

UsersCubit _signedIn() => UsersCubit()
  ..currentUserModel = UserModel(
    name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: _mine,
  );

const BlockHired _hired = BlockHired(blockedId: _a, projectId: _project, label: 'ترميم', sentence: 'table');

void main() {
  late _Server server;
  late bool wasGuest;
  late String? wasPhone;
  final Map<String, int> told = <String, int>{};

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    server = _Server();
    told.clear();
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    ModerationMenu.forgetBlocksOut();
    BlockedUsers.instance.remoteForTesting = server;
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    userPhone = _me;
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    ModerationMenu.forgetBlocksOut();
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  /// A menu that names its account only by a lookup, as the idea photo page's does: the lookup answers [id] when [gate] (if any) opens; [content] is
  /// what the screen names (the photograph's id).
  Widget lookupMenu(String id, {String content = 'photo-1', Completer<void>? gate, Object? lookupFails, String name = 'مقاول', VoidCallback? onBlocked}) {
    return ModerationMenu(
      authorPhone: '',
      authorId: '',
      lookUpAuthorId: () async {
        if (gate != null) await gate.future;
        if (lookupFails != null) throw lookupFails;
        return id;
      },
      authorName: name,
      kind: ReportedContentKind.ideaPhoto,
      contentId: content,
      onBlocked: onBlocked ?? () => told[content] = (told[content] ?? 0) + 1,
    );
  }

  Future<void> frames(WidgetTester tester, [int n = 6]) async {
    // Frame by frame, never `pumpAndSettle`: a block out draws a spinner that turns for ever.
    for (int i = 0; i < n; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Finder dots() => find.byIcon(Icons.more_vert);
  Finder busy() => find.byKey(const ValueKey<String>('blockBusy'));

  /// «حظر هذا الحساب»; confirmed unless [confirm] is false.
  Future<void> press(WidgetTester tester, {Finder? at, bool confirm = true}) async {
    await tester.tap(at ?? dots());
    await frames(tester);
    await tester.tap(find.textContaining('حظر هذا الحساب'));
    await frames(tester);
    if (confirm) {
      await tester.tap(find.text('حظر'));
      await frames(tester);
    }
  }

  /// HOME, a MIDDLE page, and over it [top]: the host's pops are seen on the page below.
  Future<GlobalKey<NavigatorState>> stack(WidgetTester tester, Widget Function(BuildContext) top) async {
    final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
    final UsersCubit users = _signedIn();
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
        value: users,
        child: MaterialApp(navigatorKey: nav, home: const Scaffold(body: Text('HOME'))),
      ),
    ));
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('MIDDLE')))));
    await tester.pumpAndSettle();
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: top)));
    await tester.pumpAndSettle();
    return nav;
  }

  Future<void> show(WidgetTester tester, List<Widget> menus) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        key: UniqueKey(),
        home: BlocProvider<UsersCubit>.value(value: _signedIn(), child: Scaffold(appBar: AppBar(actions: menus))),
      ),
    ));
  }

  Future<void> settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

  group('THE REVIEWER\'S P5, as a test', () {
    testWidgets('a lookup menu on a page whose host pops ITS OWN route: the first answer closes the page, not a second confirmation; the photo does not stay',
        (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await stack(
        tester,
        (BuildContext c) => Scaffold(
          appBar: AppBar(actions: <Widget>[
            Builder(
              builder: (BuildContext inner) => lookupMenu(_a, onBlocked: () {
                told['photo-1'] = (told['photo-1'] ?? 0) + 1;
                Navigator.of(inner).maybePop();
              }),
            ),
          ]),
          body: const Text('PAGE (the blocked person\'s photo)'),
        ),
      );
      await press(tester);
      expect(server.calls, <String>['PUT $_a'], reason: 'the first is out and held');
      // The natural second press: if the dots are still there it opens a second confirmation over the page, which the first answer would then close.
      if (dots().evaluate().isNotEmpty) await press(tester, confirm: false);
      expect(find.text('حظر'), findsNothing, reason: 'no second confirmation can be open while the first block is out');
      out.complete();
      await frames(tester, 10);
      expect(find.text('PAGE (the blocked person\'s photo)'), findsNothing, reason: 'the page of the person just blocked is closed');
      expect(find.text('MIDDLE'), findsOneWidget, reason: 'and only that page');
      expect(told['photo-1'], 1);
      expect(server.calls, <String>['PUT $_a']);
      await settle(tester);
    });
  });

  group('THE KEY: taken when the block is confirmed, held through the lookup and the block', () {
    testWidgets('while the LOOKUP is out the dots are already the progress; while the block is out it is still; then both go', (WidgetTester tester) async {
      final Completer<void> gate = Completer<void>();
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[lookupMenu(_a, gate: gate)]);
      expect(dots(), findsOneWidget);
      expect(busy(), findsNothing, reason: 'CONTROL: nothing is out');
      await press(tester);
      expect(busy(), findsOneWidget, reason: 'the lookup is out');
      expect(dots(), findsNothing, reason: 'nothing to open over it');
      expect(ModerationMenu.blocksOut.value, <String>{'lookup:ideaPhoto:photo-1'});
      expect(server.calls, isEmpty, reason: 'the account is not known yet: nothing is sent');
      gate.complete();
      await frames(tester);
      expect(server.calls, <String>['PUT $_a'], reason: 'the block is out');
      expect(busy(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, <String>{'lookup:ideaPhoto:photo-1', 'account:$_a'}, reason: 'held through the lookup AND the block');
      out.complete();
      await frames(tester, 10);
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(told['photo-1'], 1);
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget);
      await settle(tester);
    });

    testWidgets('the key is the menu\'s own: a lookup menu of ANOTHER photograph is not stopped by it', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[lookupMenu(_a), lookupMenu(_b, content: 'photo-2', name: 'مقاول ب')]);
      await press(tester, at: dots().first);
      expect(busy(), findsOneWidget, reason: 'only the first photograph\'s menu shows progress');
      expect(dots(), findsOneWidget);
      await press(tester, at: dots());
      out.complete();
      await frames(tester, 12);
      expect(server.calls, <String>['PUT $_a', 'PUT $_b']);
      expect(told['photo-1'], 1);
      expect(told['photo-2'], 1);
      await settle(tester);
    });

    testWidgets('a GUEST\'S block through a lookup menu is never tracked: the set never moves and no progress is drawn', (WidgetTester tester) async {
      userPhone = '';
      final List<Set<String>> seen = <Set<String>>[];
      void watch() => seen.add(<String>{...ModerationMenu.blocksOut.value});
      ModerationMenu.blocksOut.addListener(watch);
      addTearDown(() => ModerationMenu.blocksOut.removeListener(watch));
      await show(tester, <Widget>[lookupMenu(_a)]);
      await press(tester);
      expect(busy(), findsNothing);
      expect(seen, isEmpty);
      expect(server.calls, isEmpty, reason: 'a guest has no server to ask');
      expect(BlockedUsers.instance.all, <String>[_a], reason: 'held here at once');
      expect(told['photo-1'], 1);
      await settle(tester);
    });

    testWidgets('a menu that ALREADY names its account (a notebook copy: the account\'s id and a lookup function both) keeps ONLY the account key, as before',
        (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[
        ModerationMenu(
          authorPhone: '',
          authorId: _a,
          lookUpAuthorId: () async => _a,
          authorName: 'مقاول',
          kind: ReportedContentKind.ideaPhoto,
          contentId: 'photo-1',
          onBlocked: () => told['photo-1'] = (told['photo-1'] ?? 0) + 1,
        ),
      ]);
      await press(tester);
      expect(ModerationMenu.blocksOut.value, <String>{'account:$_a'}, reason: 'no lookup key: its account is named up front');
      expect(busy(), findsOneWidget);
      out.complete();
      await frames(tester, 10);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await settle(tester);
    });

    testWidgets('a lookup menu whose screen names no content is REFUSED in debug (A-BL0 E-1): with no content id nothing would tell its ⋮ from another\'s '
        'while its block is out, which is the D-1 defect again',
        (WidgetTester tester) async {
      // Not in an app bar's actions (where `show` puts it): the error box the framework draws in the menu's place overflows an app bar's slot, and the
      // test would then hold two exceptions, not the one it is about.
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          key: UniqueKey(),
          home: BlocProvider<UsersCubit>.value(value: _signedIn(), child: Scaffold(body: Center(child: lookupMenu(_a, content: '')))),
        ),
      ));
      final Object? failure = tester.takeException();
      expect(failure, isA<AssertionError>());
      expect((failure! as AssertionError).message, contains('contentId'), reason: 'the assert says what the host must carry');
      expect(ModerationMenu.blocksOut.value, isEmpty, reason: 'nothing was pressed, nothing is out');
      // CONTROL: the same menu with a content id (the idea photo page always carries one) builds, and draws its ⋮.
      await show(tester, <Widget>[lookupMenu(_a)]);
      expect(tester.takeException(), isNull);
      expect(dots(), findsOneWidget);
    });
  });

  group('THE KEY IS FREED, whatever the block ends in, and a later press works', () {
    testWidgets('a LOOKUP THAT FAILS (the profile read throws): said as before, the dots are back, nothing is sent', (WidgetTester tester) async {
      await show(tester, <Widget>[lookupMenu(_a, lookupFails: StateError('network'))]);
      await press(tester);
      expect(find.text(_unavailable), findsOneWidget);
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(server.calls, isEmpty);
      await settle(tester);
    });

    testWidgets('a LOOKUP THAT FINDS NOBODY (an account that is not there): the same', (WidgetTester tester) async {
      await show(tester, <Widget>[lookupMenu('')]);
      await press(tester);
      expect(find.text(_unavailable), findsOneWidget);
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(server.calls, isEmpty);
      await settle(tester);
    });

    testWidgets('A REFUSAL: the dialog opens over the DOTS (the progress is gone before it), and the next press goes to the server again',
        (WidgetTester tester) async {
      server.refuse = _hired;
      await show(tester, <Widget>[lookupMenu(_a)]);
      await press(tester);
      expect(find.byKey(const ValueKey<String>('blockRefusalDialog')), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty, reason: 'freed before the dialog');
      expect(told['photo-1'], isNull, reason: 'a refusal does not tell the host');
      await tester.tap(find.byKey(const ValueKey<String>('blockRefusalClose')));
      await frames(tester);
      expect(dots(), findsOneWidget);
      server.refuse = null;
      await press(tester);
      expect(server.calls, <String>['PUT $_a', 'PUT $_a'], reason: 'a later press works');
      expect(told['photo-1'], 1);
      await settle(tester);
    });

    testWidgets('A NETWORK FAILURE: the block is kept to send, as before; the dots are back and the key is freed', (WidgetTester tester) async {
      server.refuse = const FormatException('network');
      await show(tester, <Widget>[lookupMenu(_a)]);
      await press(tester);
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(BlockedUsers.instance.all, <String>[_a]);
      await settle(tester);
    });
  });

  group('THE IDEA PHOTO PAGE ITSELF (the real page, its real host callback)', () {
    UserModel profile() => UserModel.fromJson(<String, dynamic>{'apiId': _a, 'slug': _slug, 'name': 'مقاول الاختبار', 'wasCustomer': false, 'publicProfile': true});

    Future<GlobalKey<NavigatorState>> openPage(WidgetTester tester, _Reads reads) async {
      final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
      final UsersCubit users = UsersCubit()
        ..currentUserModel = _signedIn().currentUserModel
        ..contractorsReads = reads
        ..contractorReviews = _NoStanding();
      addTearDown(users.close);
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
            value: users,
            child: MaterialApp(navigatorKey: nav, home: const Scaffold(body: Text('GALLERY'))),
          ),
        ),
      ));
      unawaited(nav.currentState!.push(MaterialPageRoute<void>(
        builder: (_) => const Directionality(
          textDirection: TextDirection.rtl,
          child: IdeaPhotoPage(
            photo: IdeaPhoto(
              imageUrl: 'https://files.example.invalid/ideas/1.webp', title: 'مجلس', note: '', contractorPhone: '', contractorName: 'مقاول الاختبار',
              contractorImageUrl: '', contractorLocation: 'الخرج', contractorSlug: _slug,
            ),
          ),
        ),
      )));
      await frames(tester, 8);
      return nav;
    }

    testWidgets('the gallery photograph\'s ⋮ draws the progress while its maker is looked up and the block is out, and the first answer closes the page',
        (WidgetTester tester) async {
      final _Reads reads = _Reads(profile())..gate = Completer<void>();
      final Completer<void> out = server.hold = Completer<void>();
      await openPage(tester, reads);
      expect(find.byType(IdeaPhotoPage), findsOneWidget);
      expect(dots(), findsOneWidget);
      expect(busy(), findsNothing);
      await press(tester);
      expect(busy(), findsOneWidget, reason: 'the maker is being looked up');
      expect(dots(), findsNothing);
      reads.gate!.complete();
      await frames(tester);
      expect(server.calls, <String>['PUT $_a']);
      expect(busy(), findsOneWidget, reason: 'and the block is out');
      expect(dots(), findsNothing, reason: 'no second confirmation or popup can open over the photograph');
      out.complete();
      await frames(tester, 12);
      expect(find.byType(IdeaPhotoPage), findsNothing, reason: 'the photo the user just blocked does not stay on screen');
      expect(find.text('GALLERY'), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await settle(tester);
    });
  });
}

class _NoStanding implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) => throw UnimplementedError();
  @override
  Future<void> replyTo(String reviewId, String reply) => throw UnimplementedError();
}

/// The profile store, by whatever address it is handed; the next profile read waits on [gate] when one is set.
class _Reads implements ContractorsReads {
  _Reads(this.profile);
  final UserModel profile;
  Completer<void>? gate;

  @override
  Future<UserModel?> fetchProfile(String address) async {
    final Completer<void>? g = gate;
    if (g != null) await g.future;
    return profile;
  }

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async =>
      QueryPage.end;
}
