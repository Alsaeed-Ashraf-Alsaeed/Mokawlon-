// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Report and block on the API build: what O1 is sent (by whoever is signed in, or by nobody), and
// the menu naming the author by account — given, or looked up at the tap — for M2 and O1, never a
// phone or anything else the block list and O1 cannot take, and never the user's own.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';
const String _third = '+966552160051';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _mine = '01a0c1d2-0000-7000-8000-0000000000a9';
const String _quote = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _name = 'مقاول التجربة';

Tokens _live() => Tokens(
    accountId: _mine, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

ContentReport _report({String details = '', String contentId = '', String summary = ''}) => ContentReport(
      reporterPhone: '',
      reportedPhone: '',
      kind: ReportedContentKind.offer,
      reason: ReportReason.scam,
      details: details,
      contentId: contentId,
      contentSummary: summary,
      createdAt: DateTime.utc(2026, 10, 26),
    );

/// M2 and M3 as the block list sees them; every call recorded.
class _Server implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  final List<String> calls = <String>[];


  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => calls.add('PUT $blockedId');

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');
}

/// Where the sheet files: what it was given, or the refusal it is told to answer with.
class _Filer implements ReportFiler {
  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      throw UnimplementedError('this test reports by account only');

  final List<String> filed = <String>[];
  final List<String> summaries = <String>[];
  ApiException? refuse;

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async {
    if (refuse != null) throw refuse!;
    filed.add('${report.kind.name}|${report.reportedPhone}|$reportedId|${report.contentId}');
    summaries.add(report.contentSummary);
  }
}

/// A room with no Firestore behind it: the page watches and marks nothing.
class _Room extends ChatCubit {
  @override
  int watchRoom(String chatId, {required String myPhone}) => 0;
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
}

UsersCubit _signedIn({String apiId = _mine}) => UsersCubit()
  ..currentUserModel = UserModel(
    name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: apiId,
  );

Future<void> _menu(WidgetTester tester, {
  String authorPhone = '',
  String authorId = '',
  Future<String> Function()? lookUp,
  UsersCubit? cubit,
}) async {
  final UsersCubit users = cubit ?? _signedIn();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      key: UniqueKey(),
      home: BlocProvider<UsersCubit>.value(
        value: users,
        child: Scaffold(
          appBar: AppBar(actions: <Widget>[
            ModerationMenu(
              authorPhone: authorPhone,
              authorId: authorId,
              lookUpAuthorId: lookUp,
              authorName: _name,
              kind: ReportedContentKind.offer,
              contentId: _quote,
              contentSummary: 'عرض سعر',
            ),
          ]),
        ),
      ),
    ),
  ));
}

/// Opens the menu and takes [item] from it.
Future<void> _choose(WidgetTester tester, String item) async {
  await tester.tap(find.byIcon(Icons.more_vert));
  await tester.pumpAndSettle();
  await tester.tap(find.textContaining(item));
  await tester.pumpAndSettle();
}

/// Lets a toast run out, so a test ends with no timer pending.
Future<void> _settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

void main() {
  group('O1 (ReportsApi)', () {
    final List<http.Request> sent = <http.Request>[];
    ReportsApi api({Tokens? tokens, http.Response Function(http.Request)? answer}) => ReportsApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(tokens),
          client: MockClient((http.Request r) async {
            sent.add(r);
            return answer?.call(r) ?? http.Response(jsonEncode(<String, dynamic>{'id': _quote}), 200, headers: _json);
          }),
        ));
    Map<String, dynamic> body() => jsonDecode(sent.single.body) as Map<String, dynamic>;
    setUp(sent.clear);

    test('signed in, the report goes under the bearer, against the account, with the kind and the reason as core spells them; a quote of the API\'s as its contentId', () async {
      await api(tokens: _live()).file(_report(details: 'سعر مبالغ', contentId: _quote, summary: 'عرض'), reportedId: _a);
      expect('${sent.single.method} ${sent.single.url.path}', 'POST /api/v1/reports');
      expect(sent.single.headers['authorization'], 'Bearer acc');
      expect(body(), <String, dynamic>{
        'reportedUserId': _a, 'kind': 'offer', 'reason': 'scam', 'details': 'سعر مبالغ',
        'contentId': _quote, 'contentKey': null, 'contentSummary': 'عرض',
      });
    });

    test('A GUEST files too, with no bearer: O1 takes a report from nobody', () async {
      await api().file(_report(), reportedId: _a);
      expect(sent.single.headers.containsKey('authorization'), isFalse);
      expect(body()['reportedUserId'], _a);
    });

    test('A SESSION THAT ENDS ON THE WAY fails the report, which says so — never asked again as a guest, which would file it as nobody (P22b-2)', () async {
      await expectLater(
          api(tokens: _live(), answer: (http.Request r) => http.Response(
              jsonEncode(<String, dynamic>{
                'error': <String, dynamic>{'code': r.url.path.endsWith('/auth/refresh') ? 'session_revoked' : 'token_expired'}
              }),
              401,
              headers: _json)).file(_report(), reportedId: _a),
          throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 401)));
      final List<http.Request> filed = sent.where((http.Request r) => r.url.path.endsWith('/reports')).toList();
      expect(filed, hasLength(1), reason: 'one attempt, signed; no second one without the bearer');
      expect(filed.single.headers['authorization'], 'Bearer acc');
    });

    test('A KEY OF ANY OTHER SHAPE IS SENT NOWHERE — the author\'s phone, the reporter\'s own, a third party\'s, in any spelling, two in a chat\'s id, a Firestore date or id: the report keeps what it is sent', () async {
      for (final String key in <String>[
        _other, _me, _third, '0552160051', '552160051', '٠٥٥٢١٦٠٠٥١', '+966 55 216 0051', '${_me}_$_other',
        '2026-08-20 10:00:00.000', 'Xk3bQ9pL2mZ7aT1cR8vY', 'contractor-slug',
      ]) {
        sent.clear();
        await api().file(_report(contentId: key, summary: 'عرض'), reportedId: _a);
        expect(body()['contentId'], isNull, reason: key);
        expect(body()['contentKey'], isNull, reason: key);
        expect(jsonEncode(body()), isNot(contains(key)), reason: 'nowhere in the body: $key');
      }
    });

    test('each text cut to O1\'s cap between characters (CODE POINTS: the 500th and the 1000th is a letter with its fatha, two of them, so it does not fit and is left out whole)', () async {
      await api().file(_report(details: '${'ب' * 499}بَ', summary: '${'س' * 999}سَ'), reportedId: _a);
      expect(body()['details'], 'ب' * 499);
      expect(body()['contentSummary'], 'س' * 999);
    });

    test('NOBODY TO FILE AGAINST — a phone, a slug, nothing: refused here, nothing sent', () async {
      for (final String who in <String>[_other, 'contractor-slug', '']) {
        await expectLater(api().file(_report(), reportedId: who), throwsArgumentError, reason: who);
      }
      expect(sent, isEmpty);
    });

    test('O1\'s refusals reach the sheet as the API said them', () async {
      for (final (int status, String code, String? reason) in <(int, String, String?)>[
        (404, 'not_found', null), (409, 'conflict', 'self'), (429, 'rate_limited', null),
      ]) {
        final ReportsApi refusing = api(answer: (_) => http.Response(
            jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
            headers: _json));
        await expectLater(refusing.file(_report(), reportedId: _a),
            throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', status)));
      }
    });
  });

  group('THE MENU where the server holds the list', () {
    late _Server server;
    late _Filer filer;
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      server = _Server();
      filer = _Filer();
      BlockedUsers.instance.remoteForTesting = server;
      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load(owner: _me);
      debugReportFiler = filer;
      userPhone = _me;
    });
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      debugReportFiler = null;
      userPhone = null;
    });

    testWidgets('A BLOCK names the account: M2 for it, and «المحظورون» shows the name', (WidgetTester tester) async {
      await _menu(tester, authorId: _a);
      await _choose(tester, 'حظر هذا الحساب');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_a']);
      expect(BlockedUsers.instance.all, <String>[_a]);
      expect(BlockedUsers.instance.nameOf(_a), _name);
      await _settle(tester);
    });

    testWidgets('A REPORT is filed against the account (O1), with the quote as its content; the block then offered names it too', (WidgetTester tester) async {
      await _menu(tester, authorId: _a);
      await _choose(tester, 'الإبلاغ عن');
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.filed, <String>['offer||$_a|$_quote']);
      expect(find.text('حظر \u2068$_name\u2069'), findsOneWidget, reason: 'blocking is offered after a report, never forced');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_a']);
      await _settle(tester);
    });

    testWidgets('A SCREEN THAT HOLDS ONLY AN ADDRESS looks the account up at the tap, once, and names it', (WidgetTester tester) async {
      int asked = 0;
      await _menu(tester, lookUp: () async {
        asked++;
        return _a;
      });
      expect(asked, 0, reason: 'a photograph opened is not a contractor read');
      await _choose(tester, 'حظر هذا الحساب');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(asked, 1);
      expect(server.calls, <String>['PUT $_a']);
      await _choose(tester, 'الإبلاغ عن');
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(asked, 2);
      expect(filer.filed, <String>['offer||$_a|$_quote']);
      await _settle(tester);
    });

    testWidgets('A LOOKUP THAT NAMES NOBODY the list or O1 takes — nothing, a slug, a phone, a failure — is said, and nothing is filed or blocked', (WidgetTester tester) async {
      for (final Future<String> Function() lookUp in <Future<String> Function()>[
        () async => '',
        () async => 'contractor-slug',
        () async => _other,
        () async => throw StateError('C2 failed'),
      ]) {
        await _menu(tester, lookUp: lookUp);
        await _choose(tester, 'حظر هذا الحساب');
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(find.text('تعذر الوصول إلى هذا الحساب الآن، برجاء المحاولة لاحقا'), findsOneWidget);
        await _settle(tester);
        await _choose(tester, 'الإبلاغ عن');
        expect(find.text('إرسال البلاغ'), findsNothing, reason: 'a sheet that would file against nobody');
        await _settle(tester);
      }
      expect(server.calls, isEmpty);
      expect(BlockedUsers.instance.all, isEmpty, reason: 'a block the list refuses, announced «تم حظر»');
      expect(filer.filed, isEmpty);
    });

    testWidgets("THE USER'S OWN ACCOUNT: no menu where the screen names it; looked up, it is said and nothing is filed", (WidgetTester tester) async {
      await _menu(tester, authorId: _mine);
      expect(find.byIcon(Icons.more_vert), findsNothing);
      await _menu(tester, lookUp: () async => _mine);
      await _choose(tester, 'الإبلاغ عن');
      expect(find.text('لا يمكنك التعامل مع حسابك'), findsOneWidget);
      expect(find.text('إرسال البلاغ'), findsNothing);
      await _settle(tester);
      expect(filer.filed, isEmpty);
    });

    testWidgets('A GUEST is offered the report and no block — not in the menu, not after the report: the list is an account\'s, and a guest\'s block would be sent as whoever signs in next (P22b-1)', (WidgetTester tester) async {
      userPhone = null;
      await _menu(tester, authorId: _a, cubit: UsersCubit());
      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      expect(find.textContaining('الإبلاغ عن'), findsOneWidget);
      expect(find.text('حظر هذا الحساب'), findsNothing);
      await tester.tap(find.textContaining('الإبلاغ عن'));
      await tester.pumpAndSettle();
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.filed, <String>['offer||$_a|$_quote']);
      expect(find.text('حظر \u2068$_name\u2069'), findsNothing, reason: 'no block offered after a guest\'s report');
      expect(server.calls, isEmpty);
      await _settle(tester);
    });

    testWidgets('A REPORT O1 REFUSES keeps the sheet open, saying why', (WidgetTester tester) async {
      filer.refuse = const ApiException(429, 'rate_limited');
      await _menu(tester, authorId: _a);
      await _choose(tester, 'الإبلاغ عن');
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(find.text(kApiMessages['rate_limited']!), findsOneWidget);
      expect(find.text('إرسال البلاغ'), findsOneWidget, reason: 'a report that says «تم الإرسال» while nothing was filed');
      expect(find.text('حظر \u2068$_name\u2069'), findsNothing);
    });

    testWidgets("THE CHAT's report names the other party by account, the room as its content, as the site's does — and no phone", (WidgetTester tester) async {
      final _Room room = _Room();
      addTearDown(room.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: BlocProvider<UsersCubit>.value(
            value: _signedIn(),
            child: BlocProvider<ChatCubit>.value(
              value: room,
              child: const ChatRoomPage(chatId: '${_me}_$_a', myPhone: _me, otherPhone: _a, otherName: _name),
            ),
          ),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));
      await _choose(tester, 'الإبلاغ عن');
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.filed, <String>['chatMessage||$_a|${_me}_$_a']);
      expect(filer.summaries, <String>['محادثة مع $_name']);
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      await _settle(tester);
    });
  });
}
