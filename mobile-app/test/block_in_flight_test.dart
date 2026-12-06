// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0, the review's L-1: the server is asked FIRST for a signed-in block (up to the client's timeout), and nothing on screen
// changed meanwhile, so a second «حظر» was natural: it sent a second request and told the host twice, and a page whose `onBlocked` pops lost the page
// under it too (the reviewer's probes P2 and P3, here as tests). Now:
//   * the ⋮ of a menu that names the account (or the content) shows the house's busy shape in place of the dots while its block is out, and the
//     answer, a refusal or a failure brings the dots back;
//   * a second block of the SAME account (or content) while one is out is ignored in one place for both doors: nothing sent, no `onBlocked`, no toast;
//     a block of ANOTHER account or content goes out as always, and a later press after the answer works;
//   * a guest's block is local and instant: never in the set, no progress.
// The progress carries no words. Every sentence expected is written out here, never read from the code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _adA = '01a0c1d2-0000-7000-8000-00000000ee01';
const String _adB = '01a0c1d2-0000-7000-8000-00000000ee02';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee75';

/// M2 and M2b as the menu sees them, every call recorded. [hold] holds the NEXT call open (the first press waiting on the server); [refuse] is
/// thrown by the next calls.
class _Server implements BlockedRemote {
  final List<String> calls = <String>[];
  Object? refuse;
  Completer<void>? hold;

  Future<void> _turn(String call) async {
    calls.add(call);
    final Completer<void>? h = hold;
    hold = null;
    if (h != null) await h.future;
    if (refuse != null) throw refuse!;
  }

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) => _turn('PUT $blockedId');

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');

  @override
  Future<String> blockByContent(ContentRef content) async {
    await _turn('M2b ${content.id}');
    return _a;
  }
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

  /// A menu on an account: named up front ([lookUp] false: its progress shows), or looked up when pressed ([lookUp] true: it names nobody until it has,
  /// and carries the content id the idea photo page always carries, which is its key while its block is out; without one a debug build refuses it, A-BL0 E-1).
  Widget account(String id, {String name = 'مقاول', bool lookUp = false, VoidCallback? onBlocked}) => ModerationMenu(
        authorPhone: '',
        authorId: lookUp ? '' : id,
        lookUpAuthorId: lookUp ? () async => id : null,
        authorName: name,
        kind: ReportedContentKind.profile,
        contentId: lookUp ? 'photo-$id' : '',
        onBlocked: onBlocked ?? () => told[id] = (told[id] ?? 0) + 1,
      );

  Widget contentMenu(String id) => ModerationMenu(
        authorPhone: '',
        authorName: '',
        kind: ReportedContentKind.property,
        contentId: id,
        content: ContentRef(ContentRefKind.property, id),
        onBlocked: () => told[id] = (told[id] ?? 0) + 1,
      );

  Future<void> show(WidgetTester tester, List<Widget> menus, {UsersCubit? cubit}) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        key: UniqueKey(),
        home: BlocProvider<UsersCubit>.value(value: cubit ?? _signedIn(), child: Scaffold(appBar: AppBar(actions: menus))),
      ),
    ));
  }

  /// «حظر هذا الحساب», confirmed, on the menu [at] (the only ⋮ by default).
  Future<void> press(WidgetTester tester, {Finder? at}) async {
    // Frame by frame, never `pumpAndSettle`: another menu's busy shape (a block out) turns for ever, and a settle would wait for it.
    Future<void> frames() async {
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await tester.tap(at ?? find.byIcon(Icons.more_vert));
    await frames();
    await tester.tap(find.textContaining('حظر هذا الحساب'));
    await frames();
    await tester.tap(find.text('حظر'));
    await frames();
  }

  Future<void> answer(WidgetTester tester, Completer<void> held) async {
    held.complete();
    await tester.pumpAndSettle();
  }

  Future<void> settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

  Finder busy() => find.byKey(const ValueKey<String>('blockBusy'));
  Finder dots() => find.byIcon(Icons.more_vert);

  group('THE PROGRESS', () {
    testWidgets('by account: the dots become the house\'s busy shape while the block is out, and the answer brings them back', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[account(_a)]);
      expect(dots(), findsOneWidget);
      expect(busy(), findsNothing, reason: 'CONTROL: nothing is out');
      await press(tester);
      expect(busy(), findsOneWidget);
      expect(find.descendant(of: busy(), matching: find.byType(CircularProgressIndicator)), findsOneWidget);
      expect(tester.widget<CircularProgressIndicator>(find.descendant(of: busy(), matching: find.byType(CircularProgressIndicator))).strokeWidth, 2,
          reason: 'the shape of «myProjectBusy» on «طلباتي»');
      expect(dots(), findsNothing, reason: 'nothing to press while the block is out');
      expect(find.byType(PopupMenuButton<Object>), findsNothing);
      expect(ModerationMenu.blocksOut.value, <String>{'account:$_a'});
      await answer(tester, out);
      expect(busy(), findsNothing, reason: 'the progress is dismissed by the answer');
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget);
      await settle(tester);
    });

    testWidgets('by content: the same, under the content\'s own key', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[contentMenu(_adA)]);
      await press(tester);
      expect(busy(), findsOneWidget);
      expect(dots(), findsNothing);
      expect(ModerationMenu.blocksOut.value, <String>{'content:property:$_adA'});
      await answer(tester, out);
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await settle(tester);
    });

    testWidgets('the progress is the menu\'s own colour (a menu over a photograph is white), and says no word', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[
        const ModerationMenu(authorPhone: '', authorId: _a, authorName: 'مقاول', kind: ReportedContentKind.profile, iconColor: Colors.white),
      ]);
      await press(tester);
      expect(tester.widget<CircularProgressIndicator>(find.descendant(of: busy(), matching: find.byType(CircularProgressIndicator))).color, Colors.white);
      expect(find.descendant(of: busy(), matching: find.byType(Text)), findsNothing);
      expect(tester.widget<CircularProgressIndicator>(find.descendant(of: busy(), matching: find.byType(CircularProgressIndicator))).semanticsLabel, isNull);
      await answer(tester, out);
      await settle(tester);
    });

    testWidgets('A REFUSAL brings the dots back too, and a later press goes to the server again (nothing is left held)', (WidgetTester tester) async {
      server.refuse = _hired;
      await show(tester, <Widget>[account(_a)]);
      await press(tester);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('blockRefusalDialog')), findsOneWidget);
      expect(busy(), findsNothing, reason: 'the dialog is not an out block: the progress is gone before it opens');
      await tester.tap(find.byKey(const ValueKey<String>('blockRefusalClose')));
      await tester.pumpAndSettle();
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      server.refuse = null;
      await press(tester);
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_a', 'PUT $_a'], reason: 'the second press works');
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget);
      await settle(tester);
    });

    testWidgets('A FAILURE (no connection) brings the dots back too; the block is kept to send, as before', (WidgetTester tester) async {
      server.refuse = const FormatException('network');
      await show(tester, <Widget>[account(_a)]);
      await press(tester);
      await tester.pumpAndSettle();
      expect(dots(), findsOneWidget);
      expect(busy(), findsNothing);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      expect(BlockedUsers.instance.all, <String>[_a]);
      await settle(tester);
    });

    testWidgets('a by-content failure and a by-content refusal bring the dots back too', (WidgetTester tester) async {
      server.refuse = _hired;
      await show(tester, <Widget>[contentMenu(_adA)]);
      await press(tester);
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('blockRefusalDialog')), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await tester.tap(find.byKey(const ValueKey<String>('blockRefusalClose')));
      await tester.pumpAndSettle();
      expect(dots(), findsOneWidget);
      server.refuse = const FormatException('network');
      await press(tester);
      await tester.pumpAndSettle();
      expect(dots(), findsOneWidget);
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await settle(tester);
    });

    testWidgets('A GUEST\'S BLOCK stays instant and local: it is never in the set and draws no progress', (WidgetTester tester) async {
      userPhone = '';
      final List<Set<String>> seen = <Set<String>>[];
      void watch() => seen.add(<String>{...ModerationMenu.blocksOut.value});
      ModerationMenu.blocksOut.addListener(watch);
      addTearDown(() => ModerationMenu.blocksOut.removeListener(watch));
      await show(tester, <Widget>[account(_a)]);
      await press(tester);
      expect(busy(), findsNothing);
      expect(seen, isEmpty, reason: 'the set never moved');
      expect(server.calls, isEmpty, reason: 'a guest has no server to ask');
      expect(BlockedUsers.instance.all, <String>[_a], reason: 'held here at once');
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget);
      expect(told[_a], 1);
      await settle(tester);
    });
  });

  group('A SECOND PRESS WHILE ONE IS OUT (the reviewer\'s P2)', () {
    testWidgets('by account: there is no menu to press again, so one PUT, the host told once, one «تم حظر»', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[account(_a)]);
      await press(tester);
      expect(dots(), findsNothing, reason: 'the natural second press has nothing to land on');
      await answer(tester, out);
      expect(server.calls, <String>['PUT $_a']);
      expect(told[_a], 1);
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget);
      await settle(tester);
    });

    testWidgets('from a menu that names the account only when pressed (the idea photo\'s): its content id is its key from the confirmation on, so the ⋮ shows '
        'progress and there is nothing to press twice — one PUT, the host told once, one toast (A-BL0 E-1; it was a second press IGNORED by the guard)',
        (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[account(_a, lookUp: true)]);
      expect(busy(), findsNothing, reason: 'CONTROL: nothing is out');
      await press(tester);
      expect(server.calls, <String>['PUT $_a'], reason: 'the first is out and held');
      expect(busy(), findsOneWidget, reason: 'the lookup key holds the ⋮ through the lookup and the block');
      expect(dots(), findsNothing, reason: 'the natural second press has nothing to land on');
      expect(ModerationMenu.blocksOut.value, <String>{'lookup:profile:photo-$_a', 'account:$_a'});
      out.complete();
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_a'], reason: 'nothing is sent twice');
      expect(told[_a], 1, reason: 'and the host is told once');
      expect(find.text('تم حظر \u2068مقاول\u2069'), findsOneWidget, reason: 'one toast');
      expect(busy(), findsNothing);
      expect(dots(), findsOneWidget, reason: 'the answer brings the dots back');
      expect(ModerationMenu.blocksOut.value, isEmpty);
      await settle(tester);
    });

    testWidgets('A DIFFERENT ACCOUNT while one is out goes out as always, once the first is answered (the sends are one at a time)',
        (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[account(_a), account(_b, name: 'مقاول ب')]);
      await press(tester, at: dots().first);
      expect(busy(), findsOneWidget, reason: 'only the first account\'s menu shows progress');
      expect(dots(), findsOneWidget, reason: 'the other account\'s menu is still there');
      await press(tester, at: dots());
      await answer(tester, out);
      expect(server.calls, <String>['PUT $_a', 'PUT $_b']);
      expect(told[_a], 1);
      expect(told[_b], 1);
      expect(find.text('تم حظر \u2068مقاول ب\u2069'), findsOneWidget, reason: 'the toast shows one at a time: the latest');
      await settle(tester);
    });

    testWidgets('A DIFFERENT CONTENT of the same kind while one is out goes out as always, too', (WidgetTester tester) async {
      final Completer<void> out = server.hold = Completer<void>();
      await show(tester, <Widget>[contentMenu(_adA), contentMenu(_adB)]);
      await press(tester, at: dots().first);
      expect(busy(), findsOneWidget);
      await press(tester, at: dots());
      await answer(tester, out);
      expect(server.calls, <String>['M2b $_adA', 'M2b $_adB']);
      expect(told[_adA], 1);
      expect(told[_adB], 1);
      await settle(tester);
    });
  });

  group('THE PAGE UNDER A POPPING PAGE SURVIVES A DOUBLE PRESS (the reviewer\'s P3)', () {
    Future<GlobalKey<NavigatorState>> pages(WidgetTester tester, {required bool lookUp}) async {
      final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
      final UsersCubit users = _signedIn();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
          value: users,
          child: MaterialApp(navigatorKey: nav, home: const Scaffold(body: Text('HOME'))),
        ),
      ));
      unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('MIDDLE (the chat list)')))));
      await tester.pumpAndSettle();
      unawaited(nav.currentState!.push(MaterialPageRoute<void>(
        builder: (BuildContext c) => Scaffold(
          appBar: AppBar(actions: <Widget>[
            Builder(
              builder: (BuildContext inner) => account(_a, lookUp: lookUp, onBlocked: () {
                told[_a] = (told[_a] ?? 0) + 1;
                Navigator.of(inner).maybePop();
              }),
            ),
          ]),
          body: const Text('THE PAGE (a chat room)'),
        ),
      )));
      await tester.pumpAndSettle();
      return nav;
    }

    for (final bool lookUp in <bool>[false, true]) {
      testWidgets('${lookUp ? 'a menu that names nobody up front but carries a content id (its lookup key holds the ⋮ too: the second press has nothing to land on)' : 'a menu that names the account (the second press has nothing to land on)'}: '
          'the host pops once, so the page below is still there', (WidgetTester tester) async {
        final Completer<void> out = server.hold = Completer<void>();
        await pages(tester, lookUp: lookUp);
        await press(tester);
        if (dots().evaluate().isNotEmpty) await press(tester);
        out.complete();
        await tester.pumpAndSettle();
        expect(server.calls, <String>['PUT $_a']);
        expect(told[_a], 1);
        expect(find.text('THE PAGE (a chat room)'), findsNothing, reason: 'popped once, by the host');
        expect(find.text('MIDDLE (the chat list)'), findsOneWidget, reason: 'the page below must survive one block');
        await settle(tester);
      });
    }
  });

  // A-BL0 D-2: «a second press reaches the account guard» was held only by the idea photo arm above, which E-1 turned into a ⋮ that cannot be pressed
  // twice. And the `finally` that frees the key was held by no test: neither door's `out` can throw, so clearing the key after `out()` instead (F2) was an
  // equivalent mutant. These tests hold the guard itself, through its seam.
  group('THE GUARD ITSELF (A-BL0 D-2)', () {
    const String key = 'account:x';
    final Set<String> none = <String>{};

    test('(a) an out that THROWS: the exception propagates, the key is freed, and a second call with the same key RUNS', () async {
      await expectLater(
        ModerationMenu.guardedForTesting(key, tracked: true, out: () async => throw StateError('the server fell over')),
        throwsA(isA<StateError>()),
      );
      expect(ModerationMenu.blocksOut.value, none, reason: 'freed in a finally, whatever the out ended in');
      int ran = 0;
      final bool again = await ModerationMenu.guardedForTesting(key, tracked: true, out: () async {
        ran++;
      });
      expect(<Object>[again, ran], <Object>[true, 1], reason: 'the key is not stuck: the next call runs');
      expect(ModerationMenu.blocksOut.value, none);
    });

    test('(b) the key is HELD while out is awaiting, and freed when it ends', () async {
      final Completer<void> gate = Completer<void>();
      final Future<bool> first = ModerationMenu.guardedForTesting(key, tracked: true, out: () => gate.future);
      await Future<void>.delayed(Duration.zero);
      expect(ModerationMenu.blocksOut.value, <String>{key}, reason: 'held through the wait');
      gate.complete();
      expect(await first, isTrue);
      expect(ModerationMenu.blocksOut.value, none);
    });

    test('(c) an untracked block (a guest\'s) or a null key holds nothing, and a throwing out still propagates', () async {
      final Completer<void> gate = Completer<void>();
      final Future<bool> guest = ModerationMenu.guardedForTesting(key, tracked: false, out: () => gate.future);
      await Future<void>.delayed(Duration.zero);
      expect(ModerationMenu.blocksOut.value, none, reason: 'tracked: false is never in the set');
      final Future<bool> noKey = ModerationMenu.guardedForTesting(null, tracked: true, out: () => gate.future);
      await Future<void>.delayed(Duration.zero);
      expect(ModerationMenu.blocksOut.value, none, reason: 'a null key is no guard either');
      gate.complete();
      expect(<bool>[await guest, await noKey], <bool>[true, true]);
      await expectLater(ModerationMenu.guardedForTesting(key, tracked: false, out: () async => throw StateError('x')), throwsA(isA<StateError>()));
      await expectLater(ModerationMenu.guardedForTesting(null, tracked: true, out: () async => throw StateError('y')), throwsA(isA<StateError>()));
      expect(ModerationMenu.blocksOut.value, none);
    });

    test('(d) a second call with the key while the first is out returns false and RUNS NOTHING; another key goes out as always', () async {
      final Completer<void> gate = Completer<void>();
      final List<String> ran = <String>[];
      final Future<bool> first = ModerationMenu.guardedForTesting(key, tracked: true, out: () async {
        ran.add('first');
        await gate.future;
      });
      await Future<void>.delayed(Duration.zero);
      final bool second = await ModerationMenu.guardedForTesting(key, tracked: true, out: () async => ran.add('second'));
      expect(second, isFalse, reason: 'the second press is ignored');
      expect(ran, <String>['first'], reason: 'and sends nothing');
      expect(ModerationMenu.blocksOut.value, <String>{key}, reason: 'the first still holds it');
      final bool other = await ModerationMenu.guardedForTesting('account:y', tracked: true, out: () async => ran.add('other'));
      expect(<Object>[other, ran], <Object>[true, <String>['first', 'other']], reason: 'CONTROL: another key is not held back');
      gate.complete();
      expect(await first, isTrue);
      expect(ModerationMenu.blocksOut.value, none);
    });
  });
}
