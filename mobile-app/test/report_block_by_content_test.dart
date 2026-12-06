// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// REPORT-BY-CONTENT, the app's half (the owner, 3 and 5 Nov 2026: a block from an advert is like any block; a
// request's customer the same; the row in «المحظورون» is the advert's title). A property's, a listing's, a sponsored
// advert's or a request's page names nobody — an owner's id is never on a card or a detail — so the report goes to
// O1b and the block to M2b by the content's id, and the server finds whom. M1 names a block made there by what it was
// made from (`via`), as the site's `blockedLabel` does.
import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_api.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:real_state/ui/pages/profile_page.dart' show kBlockedListPath;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _poster = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _second = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _advert = '01a0c1d2-0000-7000-8000-00000000ee01';
const String _title = 'شقة للبيع في حي النرجس';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Tokens _live() => Tokens(
    accountId: _mine, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref',
    refreshValidUntil: DateTime.utc(2099));

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// M1–M3 and M2b as the block list sees them: every call recorded; M2b names [poster], or throws [refuse].
class _Server implements BlockedRemote {
  final List<BlockedAccount> list = <BlockedAccount>[];
  final List<String> calls = <String>[];
  String poster = _poster;
  Object? refuse;
  Completer<void>? hold;

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    calls.add('GET');
    return List<BlockedAccount>.of(list);
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => calls.add('PUT $blockedId');

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    calls.add('DELETE $blockedId');
    list.removeWhere((BlockedAccount a) => a.id == blockedId);
  }

  @override
  Future<String> blockByContent(ContentRef content) async {
    calls.add('M2b ${jsonEncode(content.body)}');
    if (hold != null) await hold!.future;
    if (refuse != null) throw refuse!;
    if (!list.any((BlockedAccount a) => a.id == poster)) list.insert(0, BlockedAccount(poster));
    return poster;
  }
}

/// Where the sheet files: by account or by content, each recorded.
class _Filer implements ReportFiler {
  final List<String> filed = <String>[];
  ApiException? refuse;

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async {
    if (refuse != null) throw refuse!;
    filed.add('O1 $reportedId');
  }

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async {
    if (refuse != null) throw refuse!;
    filed.add('O1b ${jsonEncode(content.body)} ${reason.name} $details');
  }
}

UsersCubit _signedIn() => UsersCubit()
  ..currentUserModel = UserModel(
    name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: _mine,
  );

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('ContentRef and the row it leaves (content_ref.dart)', () {
    test("each kind's body is one field, J2 BY ADVERT's name for it — never two, never the kind itself", () {
      expect(<Map<String, String>>[for (final ContentRefKind k in ContentRefKind.values) ContentRef(k, _advert).body],
          <Map<String, String>>[
            <String, String>{'propertyId': _advert},
            <String, String>{'listingId': _advert},
            <String, String>{'sponsoredAdId': _advert},
            <String, String>{'requestId': _advert},
          ]);
      expect(<String>[for (final ContentRefKind k in ContentRefKind.values) ContentRef(k, _advert).viaKind],
          <String>['property', 'listing', 'sponsoredAd', 'request'], reason: "M1's via.kind, as core spells it");
    });

    test('only an id of the API\'s is content: a phone, a Firestore id, a date, a slug or nothing gives no menu to send', () {
      expect(contentRefOf(ContentRefKind.property, _advert)?.id, _advert);
      for (final String id in <String>[_other, '0552160054', 'Xk3bQ9pL2mZ7aT1cR8vY', '2026-08-20 10:00:00.000', 'contractor-slug', '']) {
        expect(contentRefOf(ContentRefKind.listing, id), isNull, reason: id);
      }
    });

    test("blockedLabel is the site's: the name the caller may read; else «صاحب طلب» or «معلن» and the title; else nothing («حساب»)", () {
      expect(blockedLabel('مؤسسة الاختبار', viaKind: 'property', viaTitle: _title), 'مؤسسة الاختبار');
      expect(blockedLabel('', viaKind: 'request', viaTitle: 'ترميم مطبخ'), 'صاحب طلب: ترميم مطبخ');
      for (final String kind in <String>['property', 'listing', 'sponsoredAd']) {
        expect(blockedLabel('', viaKind: kind, viaTitle: _title), 'معلن: $_title', reason: kind);
      }
      expect(blockedLabel(''), '');
      expect(blockedLabel('', viaKind: 'property'), '', reason: 'a via with no title names nothing');
    });
  });

  group('O1b (ReportsApi.fileByContent)', () {
    final List<http.Request> sent = <http.Request>[];
    ReportsApi api({Tokens? tokens, http.Response Function(http.Request)? answer}) => ReportsApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(tokens),
          client: MockClient((http.Request r) async {
            sent.add(r);
            return answer?.call(r) ?? http.Response(jsonEncode(<String, dynamic>{'id': _second}), 200, headers: _json);
          }),
        ));
    setUp(sent.clear);

    test('signed in: POST /reports/by-content under the bearer, the one field, the reason and the words — no account, no summary', () async {
      await api(tokens: _live()).fileByContent(const ContentRef(ContentRefKind.listing, _advert),
          reason: ReportReason.scam, details: '  سعر وهمي  ');
      expect('${sent.single.method} ${sent.single.url.path}', 'POST /api/v1/reports/by-content');
      expect(sent.single.headers['authorization'], 'Bearer acc');
      expect(jsonDecode(sent.single.body), <String, dynamic>{'listingId': _advert, 'reason': 'scam', 'details': 'سعر وهمي'});
    });

    test('A GUEST files too, unsigned (O1b takes a report from nobody, as O1 does); the words cut to 500 CODE POINTS between characters (the 500th is a letter with its fatha: two, so it is left out whole)', () async {
      await api().fileByContent(const ContentRef(ContentRefKind.request, _advert),
          reason: ReportReason.other, details: '${'ب' * 499}بَ');
      expect(sent.single.headers.containsKey('authorization'), isFalse);
      expect(jsonDecode(sent.single.body), <String, dynamic>{'requestId': _advert, 'reason': 'other', 'details': 'ب' * 499});
    });

    test('content the API does not name is sent nowhere', () async {
      await expectLater(api().fileByContent(const ContentRef(ContentRefKind.property, _other), reason: ReportReason.spam, details: ''),
          throwsArgumentError);
      expect(sent, isEmpty);
    });

    test("O1b's refusals reach the sheet as the API said them: gone or hidden 404, one's own 409 self, the meter 429", () async {
      for (final (int status, String code, String? reason) in <(int, String, String?)>[
        (404, 'not_found', null), (409, 'conflict', 'self'), (429, 'rate_limited', null),
      ]) {
        await expectLater(
            api(answer: (_) => _refusal(status, code, reason))
                .fileByContent(const ContentRef(ContentRefKind.sponsoredAd, _advert), reason: ReportReason.spam, details: ''),
            throwsA(isA<ApiException>()
                .having((ApiException e) => e.status, 'status', status)
                .having((ApiException e) => e.reason, 'reason', reason)));
      }
    });
  });

  group('M2b and M1 (BlockedApi)', () {
    final List<http.Request> sent = <http.Request>[];
    BlockedApi api(http.Response Function(http.Request) answer) => BlockedApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
          client: MockClient((http.Request r) async {
            sent.add(r);
            return answer(r);
          }),
        ));
    setUp(sent.clear);

    test('M2b: POST /me/blocked/by-content under the bearer with the one field; its answer is the account blocked', () async {
      final String id = await api((_) => http.Response(jsonEncode(<String, dynamic>{'id': _poster}), 200, headers: _json))
          .blockByContent(const ContentRef(ContentRefKind.sponsoredAd, _advert));
      expect(id, _poster);
      expect('${sent.single.method} ${sent.single.url.path}', 'POST /api/v1/me/blocked/by-content');
      expect(sent.single.headers['authorization'], 'Bearer acc');
      expect(jsonDecode(sent.single.body), <String, dynamic>{'sponsoredAdId': _advert});
    });

    test("M2b's refusals are thrown as the API said them — never taken for a block", () async {
      for (final (int status, String code, String? reason) in <(int, String, String?)>[
        (404, 'not_found', null), (409, 'conflict', 'self'), (429, 'rate_limited', null), (500, 'internal', null),
      ]) {
        await expectLater(api((_) => _refusal(status, code, reason)).blockByContent(const ContentRef(ContentRefKind.property, _advert)),
            throwsA(isA<ApiException>()
                .having((ApiException e) => e.status, 'status', status)
                .having((ApiException e) => e.reason, 'reason', reason)));
      }
    });

    test('an answer that names no account of the API\'s is no block; content the API does not name is sent nowhere', () async {
      for (final Map<String, dynamic> answer in <Map<String, dynamic>>[<String, dynamic>{}, <String, dynamic>{'id': _other}, <String, dynamic>{'id': 7}]) {
        await expectLater(
            api((_) => http.Response(jsonEncode(answer), 200, headers: _json)).blockByContent(const ContentRef(ContentRefKind.listing, _advert)),
            throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'malformed')),
            reason: jsonEncode(answer));
      }
      sent.clear();
      await expectLater(api((_) => http.Response('{}', 200, headers: _json)).blockByContent(const ContentRef(ContentRefKind.listing, 'slug')),
          throwsA(isA<ApiException>()));
      expect(sent, isEmpty);
    });

    test("M1 names each row as the site does: the name, else what the block was made from, else nothing («حساب»)", () async {
      final List<BlockedAccount> got = await api((_) => http.Response.bytes(
          utf8.encode(jsonEncode(<String, dynamic>{
            'items': <Map<String, dynamic>>[
              <String, dynamic>{'id': _poster, 'name': null, 'at': '2026-11-05T09:00:00.000Z', 'via': <String, dynamic>{'kind': 'request', 'title': 'ترميم مطبخ'}},
              <String, dynamic>{'id': _second, 'name': '', 'at': '2026-11-05T08:00:00.000Z', 'via': <String, dynamic>{'kind': 'listing', 'title': _title}},
              <String, dynamic>{'id': _mine, 'name': 'مؤسسة الاختبار', 'at': '2026-11-04T08:00:00.000Z', 'via': <String, dynamic>{'kind': 'property', 'title': _title}},
              <String, dynamic>{'id': '01a0c1d2-0000-7000-8000-0000000000a4', 'name': null, 'at': '2026-11-03T08:00:00.000Z', 'via': null},
              <String, dynamic>{'id': '01a0c1d2-0000-7000-8000-0000000000a5', 'name': null, 'at': '2026-11-03T07:00:00.000Z', 'via': 'property'},
            ],
          })),
          200,
          headers: _json)).fetchBlocked(_me);
      expect(got.map((BlockedAccount a) => a.name), <String>['صاحب طلب: ترميم مطبخ', 'معلن: $_title', 'مؤسسة الاختبار', '', '']);
    });
  });

  group('THE BLOCK LIST (BlockedUsers.blockByContent)', () {
    late _Server server;
    late BlockedUsers store;
    setUp(() async {
      server = _Server();
      store = BlockedUsers(remote: server);
      await store.load(owner: _me);
    });

    test('the server first; then the account it named is held, by the label, with nothing left to send, and the lists are read again', () async {
      final int before = store.serverListChanged.value;
      final String id = await store.blockByContent(const ContentRef(ContentRefKind.property, _advert),
          ownerPhone: _me, label: 'معلن: $_title');
      expect(id, _poster);
      expect(server.calls, <String>['M2b {"propertyId":"$_advert"}']);
      expect(store.all, <String>[_poster]);
      expect(store.nameOf(_poster), 'معلن: $_title');
      expect(store.serverListChanged.value, before + 1, reason: 'the boards read before the block still hold the poster');

      // Kept across a restart, and nothing is sent again: the server took it.
      final BlockedUsers restarted = BlockedUsers(remote: server);
      await restarted.load(owner: _me);
      expect(restarted.all, <String>[_poster]);
      server.calls.clear();
      await restarted.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'no M2 resend of a block M2b made');
      expect(restarted.all, <String>[_poster]);
    });

    test('A REFUSAL holds nothing: no row, nothing to send, no list read again — and it is thrown for the menu to say', () async {
      for (final Object refusal in <Object>[
        const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'self'}),
        const ApiException(404, 'not_found'),
        const ApiException(0, 'network'),
      ]) {
        server.refuse = refusal;
        final int before = store.serverListChanged.value;
        await expectLater(store.blockByContent(const ContentRef(ContentRefKind.listing, _advert), ownerPhone: _me, label: 'معلن: x'),
            throwsA(same(refusal)));
        expect(store.all, isEmpty, reason: '$refusal');
        expect(store.serverListChanged.value, before);
      }
      server.calls.clear();
      server.refuse = null;
      await store.syncFromServer(_me, force: true);
      expect(server.calls, <String>['GET'], reason: 'nothing was queued to send');
    });

    test('AN ACCOUNT ALREADY BLOCKED keeps its name, and the lists are not read again for nothing', () async {
      await store.block(_poster, ownerPhone: _me, name: 'مؤسسة الاختبار');
      final int before = store.serverListChanged.value;
      await store.blockByContent(const ContentRef(ContentRefKind.request, _advert), ownerPhone: _me, label: 'صاحب طلب: x');
      expect(store.all, <String>[_poster]);
      expect(store.nameOf(_poster), 'مؤسسة الاختبار');
      expect(store.serverListChanged.value, before);
    });

    test("ANOTHER ACCOUNT'S LIST loaded while M2b was on its way: the answer is not held in it", () async {
      server.hold = Completer<void>();
      final Future<String> made = store.blockByContent(const ContentRef(ContentRefKind.property, _advert), ownerPhone: _me);
      await store.load(owner: _other);
      server.hold!.complete();
      expect(await made, _poster);
      expect(store.all, isEmpty);
    });
  });

  group('THE MENU on a page that names nobody', () {
    late _Server server;
    late _Filer filer;
    late int blockedCalls;
    late int ownCalls;
    setUp(() async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      server = _Server();
      filer = _Filer();
      blockedCalls = 0;
      ownCalls = 0;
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

    Future<void> menu(WidgetTester tester, {UsersCubit? cubit, ContentRef? content, String authorName = '', String summary = _title}) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          key: UniqueKey(),
          home: BlocProvider<UsersCubit>.value(
            value: cubit ?? _signedIn(),
            child: Scaffold(
              appBar: AppBar(actions: <Widget>[
                ModerationMenu(
                  authorPhone: '',
                  authorName: authorName,
                  kind: ReportedContentKind.property,
                  contentId: _advert,
                  contentSummary: summary,
                  content: content,
                  onBlocked: () => blockedCalls++,
                  onOwnContent: () => ownCalls++,
                ),
              ]),
            ),
          ),
        ),
      ));
    }

    Future<void> choose(WidgetTester tester, String item) async {
      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining(item));
      await tester.pumpAndSettle();
    }

    Future<void> settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

    testWidgets('NO CONTENT AND NO ACCOUNT: no menu (the control: the content alone is what draws it)', (WidgetTester tester) async {
      await menu(tester);
      expect(find.byIcon(Icons.more_vert), findsNothing);
      await menu(tester, content: const ContentRef(ContentRefKind.property, _advert));
      expect(find.byIcon(Icons.more_vert), findsOneWidget);
    });

    testWidgets('A BLOCK goes to M2b by the content, under «حظر هذا الحساب» where the page has no name; the row is the title; the host is told', (WidgetTester tester) async {
      await menu(tester, content: const ContentRef(ContentRefKind.property, _advert));
      await choose(tester, 'حظر هذا الحساب');
      expect(find.widgetWithText(AlertDialog, 'حظر هذا الحساب'), findsOneWidget, reason: "«حظر » with no name was the title");
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['M2b {"propertyId":"$_advert"}'], reason: 'no M2: the page holds no account');
      expect(BlockedUsers.instance.all, <String>[_poster]);
      expect(BlockedUsers.instance.nameOf(_poster), 'معلن: $_title');
      expect(find.text('تم حظر هذا الحساب'), findsOneWidget);
      expect(blockedCalls, 1);
      await settle(tester);
    });

    testWidgets('THE BLOCK DIALOG says where the list is by its true path, built from the one constant (pwR5-A2, item 44)', (WidgetTester tester) async {
      // The path is three real labels (حسابي → الإعدادات → الحسابات المحظورة): the old sentence sent people to a «صفحة» «داخل حسابي»
      // that is not on «حسابي», which was the wrong pick this test is written against.
      expect(kBlockedListPath, 'حسابي\u00A0← الإعدادات\u00A0← الحسابات المحظورة');
      await menu(tester, content: const ContentRef(ContentRefKind.property, _advert));
      await choose(tester, 'حظر هذا الحساب');
      final Finder sentence = find.descendant(of: find.byType(AlertDialog), matching: find.textContaining('يمكنك إلغاء الحظر'));
      expect(sentence, findsOneWidget);
      final String said = tester.widget<Text>(sentence).data!;
      expect(said, 'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من: $kBlockedListPath.',
          reason: 'the dialog is pinned to the constant');
      expect(said, endsWith('من: حسابي\u00A0← الإعدادات\u00A0← الحسابات المحظورة.'), reason: 'and the constant is the words the owner approved');
      expect(said, isNot(contains('صفحة')));
      expect(said, isNot(contains('داخل حسابي')));
      expect(said, isNot(contains('"')));
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      expect(server.calls.where((String c) => c.startsWith('M2')), isEmpty, reason: 'cancelled: nothing was blocked');
    });

    testWidgets("A REQUEST's block is «صاحب طلب», its words cut to 200 as the server cuts them", (WidgetTester tester) async {
      final String long = '${'ت' * 199}😀 بقية';
      await menu(tester, content: const ContentRef(ContentRefKind.request, _advert), summary: '  $long');
      await choose(tester, 'حظر هذا الحساب');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['M2b {"requestId":"$_advert"}']);
      expect(BlockedUsers.instance.nameOf(_poster), 'صاحب طلب: ${'ت' * 199}');
      await settle(tester);
    });

    testWidgets('A PAGE THAT HAS A NAME keeps it: «حظر الاسم» and «تم حظر الاسم»', (WidgetTester tester) async {
      await menu(tester, content: const ContentRef(ContentRefKind.listing, _advert), authorName: 'مورد');
      await choose(tester, 'حظر هذا الحساب');
      expect(find.widgetWithText(AlertDialog, 'حظر \u2068مورد\u2069'), findsOneWidget);
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(find.text('تم حظر \u2068مورد\u2069'), findsOneWidget);
      await settle(tester);
    });

    testWidgets("A REFUSED BLOCK is said as the API said it, nothing is announced or held, and the host is not told it blocked; "
        "only one's own (409 self) tells the host the content is the viewer's", (WidgetTester tester) async {
      for (final (Object refusal, String said, int own) in <(Object, String, int)>[
        (const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'self'}), 'لا يمكنك التعامل مع حسابك', 1),
        // Another conflict is not one's own: the generic sentence, and the host is not told.
        (const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'other'}), 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى', 0),
        (const ApiException(404, 'not_found'), kApiMessages['not_found']!, 0),
        // M2b's meter is the account's, not the device's (rev22's NIT-1): the generic sentence.
        (const ApiException(429, 'rate_limited'), 'محاولات كثيرة، برجاء المحاولة لاحقا', 0),
        (const ApiException(0, 'network'), ModerationMenu.blockFailed, 0),
        (StateError('anything else'), ModerationMenu.blockFailed, 0),
      ]) {
        server.refuse = refusal;
        ownCalls = 0;
        await menu(tester, content: const ContentRef(ContentRefKind.sponsoredAd, _advert));
        await choose(tester, 'حظر هذا الحساب');
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(find.text(said), findsOneWidget, reason: '$refusal');
        expect(find.textContaining('تم حظر'), findsNothing, reason: '$refusal');
        expect(ownCalls, own, reason: '$refusal');
        await settle(tester);
      }
      expect(BlockedUsers.instance.all, isEmpty);
      expect(blockedCalls, 0);
    });

    test("M2b's 429 says the generic sentence, not the device's: its meter is the account's (rev22's NIT-1)", () {
      expect(ModerationMenu.byContentRefusal(const ApiException(429, 'rate_limited')), 'محاولات كثيرة، برجاء المحاولة لاحقا');
      expect(ModerationMenu.byContentRefusal(const ApiException(429, 'rate_limited')), isNot(kApiMessages['rate_limited']));
      expect(kApiMessages['rate_limited_generic'], 'محاولات كثيرة، برجاء المحاولة لاحقا');
    });

    testWidgets('A REPORT goes to O1b by the content, with nothing looked up; the block then offered goes to M2b', (WidgetTester tester) async {
      await menu(tester, content: const ContentRef(ContentRefKind.listing, _advert));
      await choose(tester, 'الإبلاغ عن');
      // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
      await tester.tap(find.text('محتوى مسيء أو غير لائق'));
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.filed, <String>['O1b {"listingId":"$_advert"} offensive ']);
      expect(find.widgetWithText(AlertDialog, 'حظر هذا الحساب'), findsOneWidget, reason: 'blocking offered after a report, never forced');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['M2b {"listingId":"$_advert"}']);
      expect(blockedCalls, 1);
      await settle(tester);
    });

    testWidgets("A REPORT O1b REFUSES keeps the sheet open, saying why; no block is offered; only one's own (409 self) tells the host "
        'the content is the viewer\'s', (WidgetTester tester) async {
      for (final (ApiException refusal, String said, int own) in <(ApiException, String, int)>[
        (const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'self'}), 'لا يمكنك التعامل مع حسابك', 1),
        (const ApiException(404, 'not_found'), kApiMessages['not_found']!, 0),
      ]) {
        filer.refuse = refusal;
        ownCalls = 0;
        await menu(tester, content: const ContentRef(ContentRefKind.property, _advert));
        await choose(tester, 'الإبلاغ عن');
        // No reason is chosen for the person: «إرسال البلاغ» sends nothing until one is tapped (pathwalk round 5, item 45).
        await tester.tap(find.text('محتوى مسيء أو غير لائق'));
        await tester.pump();
        await tester.tap(find.text('إرسال البلاغ'));
        await tester.pumpAndSettle();
        expect(find.text(said), findsOneWidget, reason: '$refusal');
        expect(find.text('إرسال البلاغ'), findsOneWidget, reason: '$refusal');
        expect(find.byType(AlertDialog), findsNothing, reason: '$refusal');
        expect(server.calls, isEmpty, reason: '$refusal');
        expect(ownCalls, own, reason: '$refusal');
      }
    });

    testWidgets('A GUEST is offered the report alone, filed by the content, and no block after it', (WidgetTester tester) async {
      userPhone = null;
      await menu(tester, cubit: UsersCubit(), content: const ContentRef(ContentRefKind.request, _advert));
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
      expect(filer.filed, <String>['O1b {"requestId":"$_advert"} offensive ']);
      expect(find.byType(AlertDialog), findsNothing);
      expect(server.calls, isEmpty);
      await settle(tester);
    });
  });

  group('«المحظورون» with a title for a name', () {
    late _Server server;
    tearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      userPhone = null;
    });

    // rev11's RBC-b on the site: a poster's own text, up to 200 characters, after «معلن: » — a link, an unbroken run.
    for (final (String what, String title) in <(String, String)>[
      ('spaced words', List<String>.filled(30, 'شقة واسعة').join(' ').substring(0, 200)),
      ('a link inside', 'للتواصل https://example.com/${'a' * 60} شقة'),
      ('an unbroken 183-letter run', 'ب' * 183),
    ]) {
      testWidgets('a 200-character title ($what) wraps inside its row: nothing overflows, «إلغاء الحظر» stays on screen', (WidgetTester tester) async {
        for (final double width in <double>[360, 411]) {
          tester.view.physicalSize = Size(width * 3, 2400);
          tester.view.devicePixelRatio = 3;
          addTearDown(tester.view.reset);
          server = _Server()..list.add(BlockedAccount(_poster, name: blockedLabel('', viaKind: 'listing', viaTitle: title)));
          BlockedUsers.instance.remoteForTesting = server;
          BlockedUsers.instance.clearInMemory();
          await BlockedUsers.instance.load(owner: _me);
          userPhone = _me;
          await tester.pumpWidget(ScreenUtilInit(
            key: UniqueKey(),
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => const MaterialApp(home: BlockedAccountsPage()),
          ));
          await tester.pump();
          await tester.pump(const Duration(seconds: 1));
          expect(tester.takeException(), isNull, reason: '$what at $width');
          final Finder label = find.text('معلن: $title');
          expect(label, findsOneWidget);
          final Rect row = tester.getRect(label);
          expect(row.left, greaterThanOrEqualTo(0), reason: '$what at $width');
          expect(row.right, lessThanOrEqualTo(width), reason: '$what at $width');
          expect(row.height, greaterThan(40), reason: 'wrapped onto lines, not cut to one: $what at $width');
          final Rect button = tester.getRect(find.text('إلغاء الحظر'));
          expect(button.left, greaterThanOrEqualTo(0));
          expect(button.right, lessThanOrEqualTo(width));
        }
      });
    }

    // rev22's NIT-3: at the largest text size a 200-character title made a row taller than the screen.
    testWidgets('AT THE LARGEST TEXT SIZE a 200-character title stops at four lines, its start still naming it; the row stays well inside the screen', (WidgetTester tester) async {
      final String title = List<String>.filled(30, 'شقة واسعة').join(' ').substring(0, 200);
      tester.view.physicalSize = const Size(360 * 3, 2400);
      tester.view.devicePixelRatio = 3;
      tester.platformDispatcher.textScaleFactorTestValue = 2.0;
      addTearDown(tester.view.reset);
      // The app's own Arabic font, as complaints_intake_api_test.dart loads it: the test font draws every
      // glyph a full square, so «إلغاء الحظر» alone was 280 of the row's 308 at this size, where Arabic fits.
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      server = _Server()..list.add(BlockedAccount(_poster, name: blockedLabel('', viaKind: 'listing', viaTitle: title)));
      BlockedUsers.instance.remoteForTesting = server;
      BlockedUsers.instance.clearInMemory();
      await BlockedUsers.instance.load(owner: _me);
      userPhone = _me;
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(home: BlockedAccountsPage()),
      ));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(tester.takeException(), isNull);
      final Finder label = find.text('معلن: $title');
      expect(label, findsOneWidget);
      final RenderParagraph text = tester.renderObject<RenderParagraph>(label);
      expect(text.didExceedMaxLines, isTrue, reason: 'cut, with an ellipsis, not drawn whole');
      expect(tester.widget<Text>(label).maxLines, 4);
      expect(tester.getRect(label).height, lessThan(800 / 2), reason: 'a row no taller than half the screen');
      final Rect button = tester.getRect(find.text('إلغاء الحظر'));
      expect(button.bottom, lessThanOrEqualTo(800));
      // The unblock's snackbar names the row the same way: two lines at most, so its «تراجع» stays in reach.
      await tester.tap(find.text('إلغاء الحظر'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 750));
      expect(tester.takeException(), isNull);
      final Finder said = find.text('تم إلغاء حظر معلن: $title');
      expect(said, findsOneWidget);
      final RenderParagraph snack = tester.renderObject<RenderParagraph>(said);
      expect(snack.didExceedMaxLines, isTrue, reason: 'the snackbar cut it, not drawn whole');
      // Its two lines, counted as drawn: an ellipsis with no line cap would cut it to one.
      final Set<double> drawn = snack
          .getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: snack.text.toPlainText().length))
          .map((TextBox b) => b.top.roundToDouble())
          .toSet();
      expect(drawn, hasLength(2), reason: 'two lines drawn, not one and not all');
      expect(tester.getRect(said).height, lessThan(800 / 4), reason: 'a snackbar no taller than a quarter of the screen');
      expect(find.text('تراجع'), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    });
  });
}
