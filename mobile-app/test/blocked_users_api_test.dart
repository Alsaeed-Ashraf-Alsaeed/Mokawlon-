// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The block list where the server holds it (an API build's M1–M3): what M1–M3 are sent and how
// their answers read; a block or an unblock kept until the server takes it and sent again, in
// order; the server's list taken at a sync with what is still to send, or was changed while it was
// read, laid over it; nothing sent or taken across a change of account; and «المحظورون» reading
// the list and showing a name.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_api.dart';
import 'package:real_state/data/api/api_messages.dart' show apiMessage;
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _c = '01a0c1d2-0000-7000-8000-0000000000a3';

/// M1–M3 as the store sees them: [list] is the server's, every call is recorded, and a call can be
/// held open ([hold]; M1 alone, [holdReads]) or failed ([down]) or refused for good ([refused]). M1
/// answers the list as it stood when the read began, as a database does.
class _Server implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  final List<BlockedAccount> list = <BlockedAccount>[];
  final List<String> calls = <String>[];
  final Set<String> refused = <String>{};

  /// 0521: the server refuses every LIFT with a 429 `unblock_limit` (four an hour of one pair): the block stands.
  bool refuseLift = false;
  bool down = false;
  Completer<void>? hold;
  Completer<void>? holdReads;


  Future<void> _turn(String call) async {
    calls.add(call);
    if (hold != null) await hold!.future;
    if (down) throw const ApiException(0, 'network');
  }

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    final List<BlockedAccount> read = List<BlockedAccount>.of(list);
    if (holdReads != null) await holdReads!.future;
    await _turn('GET');
    return read;
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    await _turn('PUT $blockedId');
    if (refused.contains(blockedId)) throw BlockRefused(blockedId);
    if (!list.any((BlockedAccount a) => a.id == blockedId)) list.insert(0, BlockedAccount(blockedId));
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    await _turn('DELETE $blockedId');
    if (refuseLift) throw UnblockLimited(blockedId, apiMessage(const ApiException(429, 'unblock_limit')));
    list.removeWhere((BlockedAccount a) => a.id == blockedId);
  }
}

Tokens _live() => Tokens(
    accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('M1–M3 (BlockedApi)', () {
    final List<http.Request> sent = <http.Request>[];
    BlockedApi api(http.Response Function(http.Request) answer) => BlockedApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
          client: MockClient((http.Request r) async {
            sent.add(r);
            return answer(r);
          }),
        ));
    http.Response refusal(int status, String code, [String? reason]) => http.Response(
        jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
        headers: _json);
    setUp(sent.clear);

    test('M1 is read under the bearer; each row its id and the name it may show; a row of another shape is left out', () async {
      final List<BlockedAccount> got = await api((_) => http.Response.bytes(
          utf8.encode(jsonEncode(<String, dynamic>{
            'items': <Map<String, dynamic>>[
              <String, dynamic>{'id': _a, 'name': 'مؤسسة الاختبار', 'at': '2026-10-26T09:00:00.000Z'},
              <String, dynamic>{'id': _b, 'name': '', 'at': '2026-10-25T09:00:00.000Z'},
              <String, dynamic>{'id': _me, 'name': 'x', 'at': '2026-10-24T09:00:00.000Z'},
            ],
          })),
          200,
          headers: _json)).fetchBlocked(_me);
      expect(got.map((BlockedAccount a) => '${a.id}|${a.name}'), <String>['$_a|مؤسسة الاختبار', '$_b|']);
      expect('${sent.single.method} ${sent.single.url.path}', 'GET /api/v1/me/blocked');
      expect(sent.single.headers['authorization'], startsWith('Bearer '));
      expect(sent.single.url.toString(), isNot(contains('966')), reason: 'the owner is the bearer; no phone is sent');
    });

    test('M2 and M3 name the account in the path; an account not there or the caller itself is refused for good, anything else is not', () async {
      await api((_) => http.Response('', 204)).block(ownerPhone: _me, blockedId: _a);
      await api((_) => http.Response('', 204)).unblock(ownerPhone: _me, blockedId: _a);
      expect(sent.map((http.Request r) => '${r.method} ${r.url.path}'), <String>['PUT /api/v1/me/blocked/$_a', 'DELETE /api/v1/me/blocked/$_a']);

      await expectLater(api((_) => refusal(404, 'not_found')).block(ownerPhone: _me, blockedId: _a), throwsA(isA<BlockRefused>()));
      await expectLater(api((_) => refusal(409, 'conflict', 'self')).block(ownerPhone: _me, blockedId: _a), throwsA(isA<BlockRefused>()));
      for (final http.Response passing in <http.Response>[refusal(409, 'conflict'), refusal(500, 'internal'), refusal(429, 'rate_limited')]) {
        await expectLater(api((_) => passing).block(ownerPhone: _me, blockedId: _a),
            throwsA(isA<ApiException>()), reason: 'status ${passing.statusCode} is not a refusal for good');
      }

      sent.clear();
      await expectLater(api((_) => http.Response('', 204)).block(ownerPhone: _me, blockedId: _other), throwsA(isA<BlockRefused>()));
      await api((_) => http.Response('', 204)).unblock(ownerPhone: _me, blockedId: _other);
      expect(sent, isEmpty, reason: 'a phone names no account the API holds');
    });
  });

  group('THE LIST WHERE THE SERVER HOLDS IT', () {
    late _Server server;
    late BlockedUsers store;
    setUp(() async {
      server = _Server();
      store = BlockedUsers(remote: server);
      await store.load(owner: _me);
    });

    test('A BLOCK THE SERVER DID NOT TAKE is kept, across a restart, and sent again at the next sync — before the list is read', () async {
      server.down = true;
      await store.block(_a, ownerPhone: _me, name: 'مؤسسة الاختبار');
      expect(store.all, <String>[_a], reason: 'the block is made here first');
      expect(server.calls, <String>['PUT $_a']);

      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      server
        ..down = false
        ..calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['PUT $_a', 'GET']);
      expect(restarted.all, <String>[_a]);
      expect(restarted.nameOf(_a), 'مؤسسة الاختبار', reason: 'the name it was blocked with is kept until the server gives one');

      // Taken: nothing is sent again.
      server.calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET']);
    });

    test('INSIDE THE SYNC WINDOW, what is still to send is sent, and the list is not read', () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      server.down = true;
      await store.unblock(_a, ownerPhone: _me);
      await store.block(_b, ownerPhone: _me);
      server
        ..down = false
        ..calls.clear();
      await store.syncFromServer(_me);
      expect(server.calls, <String>['DELETE $_a', 'PUT $_b']);
      expect(server.list.map((BlockedAccount a) => a.id), <String>[_b]);
    });

    test("THE SERVER'S LIST IS THE LIST: a block lifted elsewhere goes, one made elsewhere comes with its name", () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      expect(store.all, <String>[_a]);

      server.list
        ..clear()
        ..add(const BlockedAccount(_b, name: 'مؤسسة ثانية'));
      await store.syncFromServer(_me, force: true);
      expect(store.all, <String>[_b], reason: 'a union would keep a block lifted on the site');
      expect(store.nameOf(_b), 'مؤسسة ثانية');
      expect(store.nameOf(_a), '');

      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      expect(restarted.all, <String>[_b]);
      expect(restarted.nameOf(_b), 'مؤسسة ثانية', reason: 'the names are kept with the list');
    });

    test('WHAT IS STILL TO SEND is laid over the list: an unblock not taken is not undone, nor a block', () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      server.down = true;
      await store.unblock(_a, ownerPhone: _me);
      await store.block(_b, ownerPhone: _me);
      // After a restart, against a server whose writes still fail and whose list still predates both.
      final BlockedUsers restarted = BlockedUsers(remote: _FailingWrites(<BlockedAccount>[const BlockedAccount(_a)]));
      await restarted.load(owner: _me);
      expect(restarted.all, <String>[_b], reason: 'the list and its marks, loaded');
      await restarted.syncFromServer(_me, force: true);
      expect(restarted.all, <String>[_b], reason: "the server's list undid the edits it has not taken");
    });

    test('A CHANGE MADE WHILE THE LIST IS READ stands, though the list read never had it — taken by the server or not', () async {
      server.holdReads = Completer<void>();
      final Future<void> sync = store.syncFromServer(_me, force: true);
      await pumpEventQueue();
      // Made, sent and taken while M1 is open: nothing marks it still to send by the time M1 answers.
      await store.block(_c, ownerPhone: _me);
      expect(server.calls, <String>['PUT $_c']);
      server.holdReads!.complete();
      server.holdReads = null;
      await sync;
      expect(server.calls, <String>['PUT $_c', 'GET']);
      expect(store.all, <String>[_c], reason: 'the list read before the block undid it');
    });

    test('ONE SEND AT A TIME: an unblock and its «تراجع» reach the server in the order they were made', () async {
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      server
        ..calls.clear()
        ..hold = Completer<void>();
      final Future<void> lifted = store.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      // «تراجع», tapped while the unblock is still on its way.
      final Future<void> undone = store.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['DELETE $_a'], reason: 'the re-block was sent while the unblock was still open');
      server.hold!.complete();
      server.hold = null;
      await lifted;
      await undone;
      expect(server.calls, <String>['DELETE $_a', 'PUT $_a']);
      expect(server.list.map((BlockedAccount a) => a.id), <String>[_a]);
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'both were taken: nothing is still to send');
      expect(store.all, <String>[_a]);
    });

    test('A BLOCK REFUSED FOR GOOD is not sent again, and the next read of the list leaves it out', () async {
      server.refused.add(_a);
      await store.block(_a, ownerPhone: _me);
      server.calls.clear();
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET']);
      expect(store.all, isEmpty);
    });

    test("ANOTHER ACCOUNT'S LIST: a send queued for one account is not sent, nor a read taken, once another's is loaded", () async {
      server.hold = Completer<void>();
      final Future<void> first = store.block(_a, ownerPhone: _me);
      final Future<void> second = store.block(_b, ownerPhone: _me);
      await pumpEventQueue();
      store.clearInMemory();
      await store.load(owner: _other);
      server.hold!.complete();
      server.hold = null;
      await first;
      await second;
      expect(server.calls, <String>['PUT $_a'], reason: "the second PUT would go under the next account's bearer");
      expect(store.all, isEmpty);

      server.hold = Completer<void>();
      server.calls.clear();
      server.list
        ..clear()
        ..add(const BlockedAccount(_c));
      final Future<void> sync = store.syncFromServer(_other, force: true);
      await pumpEventQueue();
      await store.load(owner: _me);
      server.hold!.complete();
      await sync;
      expect(store.all, isNot(contains(_c)), reason: "one account's list read into another's");
    });

    test("A GUEST'S BLOCK is kept to send, and the FIRST account to sign in on this device sends it — once, kept until it is taken", () async {
      final BlockedUsers device = BlockedUsers(remote: server);
      await device.load();
      await device.block(_a, ownerPhone: '');
      expect(server.calls, isEmpty, reason: 'a guest has no bearer');

      // The first account takes the guest's list and its marks; its first send fails, and the app restarts.
      await device.load(owner: _me);
      expect(device.all, <String>[_a], reason: 'an account inherits the device list once, as on Firebase');
      server.down = true;
      await device.syncFromServer(_me, force: true);
      server
        ..down = false
        ..calls.clear();
      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['PUT $_a', 'GET'], reason: 'the handover was lost with a failed first send');
      expect(restarted.all, <String>[_a], reason: "sent under the account, so the server's list holds it");

      // The next account on the handset inherits the ids, not the marks: the server is not told it blocked them too.
      server.calls.clear();
      restarted.clearInMemory();
      await restarted.load(owner: _other);
      await restarted.syncFromServer(_other, force: true);
      expect(server.calls, <String>['GET'], reason: "the guest's block was sent again under a second account");
    });

    test('A PHONE IS NOT TAKEN where the server holds the list: M2 cannot block it, and held here it would hide the person until the next read dropped it', () async {
      await store.block(_other, ownerPhone: _me);
      expect(store.all, isEmpty);
      expect(store.contains(_other), isFalse);
      expect(server.calls, isEmpty);
    });
  });

  group('THE MENU offers a block only where this build can keep one', () {
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      userPhone = null;
    });

    testWidgets('a phone alone shows no menu, nor an account the API does not name; an account of the API\'s is offered both', (WidgetTester tester) async {
      BlockedUsers.instance.remoteForTesting = _Server();
      userPhone = _me;
      await _openMenu(tester, authorPhone: _other);
      expect(find.byIcon(Icons.more_vert), findsNothing,
          reason: 'O1 cannot file against a phone, and the list cannot keep one: a block refused and announced «تم حظر»');
      await _openMenu(tester, authorPhone: _other, authorId: 'contractor-slug');
      expect(find.byIcon(Icons.more_vert), findsNothing, reason: 'an id of another shape names nobody M2 or O1 takes');
      await _openMenu(tester, authorPhone: _other, authorId: _a);
      expect(find.textContaining('الإبلاغ عن'), findsOneWidget);
      expect(find.text('حظر هذا الحساب'), findsOneWidget, reason: 'the control: an account of the API\'s');
    });
  });

  group('«المحظورون» where the server holds the list', () {
    late _Server server;
    setUp(() async {
      server = _Server()..list.addAll(const <BlockedAccount>[BlockedAccount(_a, name: 'مؤسسة الاختبار'), BlockedAccount(_b)]);
      BlockedUsers.instance.remoteForTesting = server;
      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load(owner: _me);
      userPhone = _me;
    });
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      userPhone = null;
    });

    Future<void> open(WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(home: BlockedAccountsPage()),
      ));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    testWidgets('reads the list when it opens, and shows each account by its name, «حساب» where it has none', (WidgetTester tester) async {
      await open(tester);
      expect(server.calls, <String>['GET'], reason: 'one M1 per opening');
      expect(find.text('مؤسسة الاختبار'), findsOneWidget);
      expect(find.text('حساب'), findsOneWidget);
      expect(find.textContaining('01a0c1d2'), findsNothing, reason: 'an account id is not a label');
    });

    testWidgets('shown again (a page above it closing, a push heard while it is shown) it reads the list again and draws what the server now holds; covered, a push heard waits',
        (WidgetTester tester) async {
      final GlobalKey<NavigatorState> navigator = GlobalKey<NavigatorState>();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(navigatorKey: navigator, home: const BlockedAccountsPage()),
      ));
      Future<void> settle() async {
        for (int i = 0; i < 8; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      await settle();
      expect(server.calls, <String>['GET'], reason: 'the opening read');
      expect(find.text('مؤسسة الاختبار'), findsOneWidget);

      unawaited(navigator.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة أخرى')))));
      await settle();
      // Lifted on the site, and another account blocked there, while a page covers the list.
      server.list
        ..removeWhere((BlockedAccount a) => a.id == _a)
        ..add(const BlockedAccount(_c, name: 'مؤسسة أخرى'));
      ShownPageNudge.pushHeard();
      await settle();
      expect(server.calls, <String>['GET'], reason: 'covered: a push heard waits for the list to be shown again');

      navigator.currentState!.pop();
      await settle();
      expect(server.calls, <String>['GET', 'GET'], reason: 'a page above it closing reads the list again: one M1');
      expect(find.text('مؤسسة أخرى'), findsOneWidget, reason: 'a block made elsewhere is drawn');
      expect(find.text('مؤسسة الاختبار'), findsNothing, reason: 'a block lifted elsewhere leaves the list');

      ShownPageNudge.pushHeard();
      await settle();
      expect(server.calls, <String>['GET', 'GET', 'GET'], reason: 'a push heard while the list is shown reads it again');
    });

    testWidgets('an unblock names the account in its snackbar, and «تراجع» blocks it again with its name', (WidgetTester tester) async {
      await open(tester);
      await tester.tap(find.text('إلغاء الحظر').first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('تم إلغاء حظر مؤسسة الاختبار'), findsOneWidget);
      expect(BlockedUsers.instance.all, <String>[_b]);
      // The snackbar slides in before its action takes a tap.
      await tester.pump(const Duration(seconds: 1));
      await tester.tap(find.text('تراجع'));
      await tester.pump();
      expect(BlockedUsers.instance.all, contains(_a));
      expect(BlockedUsers.instance.nameOf(_a), 'مؤسسة الاختبار');
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('B7 LOW-7: a lift the server refuses (429 unblock_limit) says why in its own snackbar, puts the row back, and offers NO «تراجع»', (WidgetTester tester) async {
      server.refuseLift = true;
      await open(tester);
      await tester.tap(find.text('إلغاء الحظر').first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.byKey(const ValueKey<String>('unblockRefused')), findsOneWidget);
      expect(find.text('ألغيت الحظر وأعدته مرات كثيرة، فبقي الحساب محظورًا. حاول مرة أخرى لاحقًا'), findsOneWidget);
      expect(find.text('تراجع'), findsNothing, reason: 'the lift did not happen: there is nothing to take back');
      expect(find.textContaining('تم إلغاء حظر'), findsNothing, reason: 'it must not say the block was lifted');
      expect(BlockedUsers.instance.all, containsAll(<String>[_a, _b]), reason: 'the block stands');
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('the unblock\'s snackbar closes after its five seconds: its «تراجع» is not left on screen to block again later (P-36)', (WidgetTester tester) async {
      await open(tester);
      await tester.tap(find.text('إلغاء الحظر').first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('تراجع'), findsOneWidget);
      // Frame by frame to 4.4 s, so a window cut short runs its closing animation and is seen.
      for (int i = 0; i < 39; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('تراجع'), findsOneWidget, reason: 'the way back stays for its five seconds');
      for (int i = 0; i < 16; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('تم إلغاء حظر مؤسسة الاختبار'), findsNothing);
      expect(find.text('تراجع'), findsNothing);
      expect(BlockedUsers.instance.all, <String>[_b], reason: 'the unblock stands');
    });
  });
}

/// The menu on a screen that holds [authorPhone] and [authorId]; opened when it shows.
/// Opened by a signed-in account (B1 named it): on an API build a block is offered to an account only.
Future<void> _openMenu(WidgetTester tester, {String authorPhone = '', String authorId = ''}) async {
  final UsersCubit users = UsersCubit()
    ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': _c, 'name': 'عميل', 'phone': _me, 'wasCustomer': true});
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    // A new app for each opening: the last one's menu would still be open over it.
    builder: (BuildContext context, Widget? _) => MaterialApp(
      key: ValueKey<String>('$authorPhone|$authorId'),
      home: BlocProvider<UsersCubit>.value(
        value: users,
        child: Scaffold(
          appBar: AppBar(actions: <Widget>[
            ModerationMenu(authorPhone: authorPhone, authorId: authorId, authorName: 'مقاول', kind: ReportedContentKind.profile),
          ]),
        ),
      ),
    ),
  ));
  if (find.byIcon(Icons.more_vert).evaluate().isEmpty) return;
  await tester.tap(find.byIcon(Icons.more_vert));
  await tester.pumpAndSettle();
}

/// A server whose writes all fail while its list reads: what is still to send must stand over it.
class _FailingWrites implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  _FailingWrites(this.list);

  final List<BlockedAccount> list;


  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => List<BlockedAccount>.of(list);

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => throw const ApiException(0, 'network');

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => throw const ApiException(0, 'network');
}
