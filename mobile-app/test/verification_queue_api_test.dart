// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' verification queue on an API build (V3): P4's requests, oldest first, a page at a
// time; P5's verdict naming the submission read, each refusal in its words (gone, replaced — read
// again —, routed — the row stays —, the step-up lapsed — the gate again); the document opened by
// a tap through P6, never with the row, since every look is recorded. And the hub draws every queue,
// each a door.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/verification_queue_api.dart';
import 'package:real_state/data/images/private_image.dart';
import 'package:real_state/ui/pages/admin_hub_page.dart';
import 'package:real_state/ui/pages/verification_queue_api_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _a1 = '01a0c1d2-0000-7000-8000-00000000cd01';
const String _a2 = '01a0c1d2-0000-7000-8000-00000000cd02';
const String _a3 = '01a0c1d2-0000-7000-8000-00000000cd03';

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

Map<String, dynamic> _row(String id, {String name = 'مقاول التجربة', String accountName = 'حساب', bool wellFormed = true, int? ordinal = 1,
        bool scanned = false, bool? matches, String scanNote = 'لم يُفحص المستند بعد', int submissions = 1}) =>
    <String, dynamic>{
      'accountId': id, 'contractorName': name, 'accountName': accountName, 'contractorPhone': '+966552160050',
      'document': 'commercialRegistration', 'documentNumber': '1010101010', 'numberWellFormed': wellFormed, 'submissions': submissions,
      'status': 'pending', 'note': '', 'submittedAt': '2026-11-01T10:00:00.000Z', 'decidedAt': null, 'decidedBy': null,
      'documentOrdinal': ordinal, 'documentScanned': scanned, 'documentMatches': matches, 'documentScanNote': scanNote,
    };

class _Server {
  _Server(this.pages);

  /// P4's answers in order; the last repeats. One may wait.
  final List<FutureOr<http.Response> Function()> pages;
  int _page = 0;
  http.Response Function() decision = () => http.Response(jsonEncode(_row(_a1)), 200, headers: _json);
  Future<http.Response> Function() document = () async =>
      http.Response('', 302, headers: <String, String>{'location': 'https://store.test/private/verification/x.webp?sig=1'});
  final List<String> said = <String>[];
  final List<http.Request> requests = <http.Request>[];
  final List<String> store = <String>[];

  final MemoryTokenStore tokens = MemoryTokenStore(_mod());
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: tokens,
    client: MockClient((http.Request req) async {
      said.add('${req.method} ${req.url.path.replaceFirst('/api/v1', '')}${req.url.hasQuery ? '?${req.url.query}' : ''}');
      requests.add(req);
      if (req.url.path.contains('/document/')) return document();
      if (req.url.path.endsWith('/decision')) return decision();
      final FutureOr<http.Response> Function() answer = pages[_page < pages.length ? _page : pages.length - 1];
      _page++;
      return answer();
    }),
  );
  late final VerificationQueueApi api = VerificationQueueApi(client);
  late final SignedReads reads = SignedReads(client, keep: Duration.zero, store: MockClient((http.Request req) async {
    store.add(req.url.path);
    return http.Response.bytes(_png, 200);
  }));
}

Tokens _mod() => Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

http.Response Function() _page(List<Map<String, dynamic>> rows, [String? next]) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows, 'nextCursor': next}), 200, headers: _json);

/// One transparent pixel.
final Uint8List _png = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('VerificationQueueApi', () {
    test('P4: signed, the pending requests a page at a time, oldest first as served; a row as the queue draws it', () async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[
          _row(_a1, name: '  '),
          _row(_a2, wellFormed: false, ordinal: null, scanned: true, matches: false, scanNote: 'الرقم لا يطابق الصورة'),
        ], 'next-1'),
      ]);
      final VerificationQueuePage page = await s.api.pending();
      expect(s.said.single, 'GET /admin/verification?status=pending&limit=20');
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      expect(page.nextCursor, 'next-1');
      final VerificationRow a = page.rows[0], b = page.rows[1];
      expect(<Object?>[a.name, a.numberMalformed, a.documentAddress, a.scanMismatch, a.submissions],
          <Object?>['حساب', false, '/api/v1/admin/verification/$_a1/document/1', false, 1],
          reason: 'a blank asked-for name is the account\'s');
      expect(<Object?>[b.name, b.numberMalformed, b.documentAddress, b.scanMismatch, b.scanNote],
          <Object?>['مقاول التجربة', true, null, true, 'الرقم لا يطابق الصورة']);
      await s.api.pending(cursor: 'next-1');
      expect(s.said.last, 'GET /admin/verification?status=pending&limit=20&cursor=next-1');
    });

    test('P5: the verdict on the submission read, the note trimmed and cut at 500 (UTF-16 units, as cutText counts — within the route\'s cap) between characters — none when empty', () async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])]);
      final VerificationRow row = VerificationRow.fromJson(_row(_a1, submissions: 3));
      // The family is one character of eight units: at 492 it fits, at 493 it is left out whole.
      const String family = '👨‍👩‍👧';
      expect(family.length, 8);
      await s.api.decide(row, approve: true);
      await s.api.decide(row, approve: false, note: '  ${'ب' * 492}$family  ');
      await s.api.decide(row, approve: false, note: '${'ب' * 493}$family');
      await s.api.decide(row, approve: false, note: '   ');
      expect(s.said, List<String>.filled(4, 'POST /admin/verification/$_a1/decision'));
      List<Object?> body(int i) {
        final Map<String, dynamic> b = jsonDecode(s.requests[i].body) as Map<String, dynamic>;
        return <Object?>[b['status'], b['submissions'], b['note']];
      }
      expect(body(0), <Object?>['verified', 3, null]);
      expect(body(1), <Object?>['rejected', 3, '${'ب' * 492}$family']);
      expect(body(2), <Object?>['rejected', 3, 'ب' * 493]);
      expect(body(3), <Object?>['rejected', 3, null]);
    });
  });

  group('the page', () {
    Future<void> pump(WidgetTester tester, _Server s) async {
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          // A fresh navigator for each pump: a page left open by an arm is not the next arm's.
          key: UniqueKey(),
          home: Builder(
            builder: (BuildContext context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                      builder: (_) => VerificationQueueApiPage(queue: s.api, reads: s.reads))),
                  child: const Text('افتح القائمة'),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
    }

    testWidgets('A ROW: the contractor, the number, a malformed number and the scan in their words — and NO DOCUMENT IS ASKED FOR until the tap; then P6, through the moderator\'s session', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1, wellFormed: false, scanned: true, matches: false, scanNote: 'الرقم لا يطابق الصورة')]),
      ]);
      await pump(tester, s);
      expect(find.text('مقاول التجربة'), findsOneWidget);
      expect(find.text(kQueueMalformed), findsOneWidget);
      expect(find.text('الرقم لا يطابق الصورة'), findsOneWidget);
      expect(s.said, <String>['GET /admin/verification?status=pending&limit=20']);
      await tester.tap(find.text('عرض صورة الوثيقة'));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/verification/$_a1/document/1');
      expect(s.requests.last.headers['authorization'], 'Bearer acc');
      expect(s.store, <String>['/private/verification/x.webp']);
      expect(find.text('عرض صورة الوثيقة'), findsNothing);
    });

    testWidgets('A SECOND LOOK ASKS AGAIN (R22-V-2): a document opened, the page left and opened again, or the list read again, goes through P6 each time — none is drawn from the image cache, and none stays in it once the page closes', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])]);
      const String doc = 'GET /admin/verification/$_a1/document/1';
      const PrivateImageKey cached = PrivateImageKey('mod', '/api/v1/admin/verification/$_a1/document/1');
      Future<void> look() async {
        await tester.tap(find.text('عرض صورة الوثيقة'));
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
        await _settle(tester);
      }

      await pump(tester, s);
      await look();
      expect(s.said.where((String l) => l == doc).length, 1);
      // Left, and opened again.
      Navigator.of(tester.element(find.byType(VerificationQueueApiPage))).pop();
      await _settle(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      expect(imageCache.containsKey(cached), isFalse, reason: 'the document stayed in memory after the page closed');
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
      await look();
      expect(s.said.where((String l) => l == doc).length, 2, reason: 'the second look was drawn from memory, with no row');
      // The list read again (a pull), and opened again.
      await tester.fling(find.text('مقاول التجربة'), const Offset(0, 400), 1200);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await _settle(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      expect(s.said.where((String l) => l.startsWith('GET /admin/verification?')).length, 3, reason: 'the pull did not read the list');
      await look();
      expect(s.said.where((String l) => l == doc).length, 3);
      expect(s.store, List<String>.filled(3, '/private/verification/x.webp'));
    });

    testWidgets('A SECOND LOOK AFTER THE SESSION ENDED ASKS AGAIN (R22-V-2b): the session ends as the app ends it — signed out first, then the whole tree replaced — and the same moderator, signed in again, looks again through P6; the document left memory under the account that drew it', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])]);
      const String doc = 'GET /admin/verification/$_a1/document/1';
      const PrivateImageKey cached = PrivateImageKey('mod', '/api/v1/admin/verification/$_a1/document/1');
      Future<void> look() async {
        await tester.tap(find.text('عرض صورة الوثيقة'));
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
        await _settle(tester);
      }

      await pump(tester, s);
      await look();
      expect(s.said.where((String l) => l == doc).length, 1);
      expect(imageCache.containsKey(cached), isTrue, reason: 'the control: the look was drawn and cached under the moderator');
      // onSessionEnded: signOutLocally clears the tokens, THEN backToGuest restarts the tree (Phoenix keeps the process).
      await s.tokens.clear();
      await tester.pumpWidget(const SizedBox());
      await _settle(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      expect(imageCache.containsKey(cached), isFalse, reason: 'the document stayed in memory under the moderator after the session ended');
      // The same moderator signs in again, in the same process, and looks again.
      await s.tokens.write(_mod());
      await pump(tester, s);
      await look();
      expect(s.said.where((String l) => l == doc).length, 2, reason: 'the second look was drawn from memory, with no P6 and no row');
      expect(s.store, List<String>.filled(2, '/private/verification/x.webp'));
    });

    testWidgets('THE STEP-UP LAPSED while opening a document (R22-V-3): P6\'s 403 is the gate, as a verdict\'s is', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])]);
      s.document = () async => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('عرض صورة الوثيقة'));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/verification/$_a1/document/1');
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(VerificationQueueApiPage).evaluate().length], <Object>[false, 0]);
      expect(find.text('افتح القائمة'), findsOneWidget, reason: 'the page left more than itself');
    });

    testWidgets('TWO DOCUMENTS REFUSED, the second while the page is leaving, leave it ONCE: the route under it (the hub, the gate) stays', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')])]);
      final List<Completer<void>> holds = <Completer<void>>[Completer<void>(), Completer<void>()];
      int asked = 0;
      s.document = () async {
        await holds[asked++].future;
        return _refusal(403, 'forbidden', 'not_elevated');
      };
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      // The tab, then the hub, then the queue: a second leave would take the hub with it.
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          key: UniqueKey(),
          home: Builder(
            builder: (BuildContext tab) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(tab).push(MaterialPageRoute<void>(
                    builder: (BuildContext hub) => Scaffold(
                      body: Center(
                        child: TextButton(
                          onPressed: () => Navigator.of(hub).push(MaterialPageRoute<void>(
                              builder: (_) => VerificationQueueApiPage(queue: s.api, reads: s.reads))),
                          child: const Text('افتح القائمة'),
                        ),
                      ),
                    ),
                  )),
                  child: const Text('الإدارة'),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('الإدارة'));
      await _settle(tester);
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
      await tester.tap(find.text('عرض صورة الوثيقة').first);
      await tester.pump();
      await tester.tap(find.text('عرض صورة الوثيقة').first);
      await tester.pump();
      expect(s.said.where((String l) => l.contains('/document/')).length, 2, reason: 'both documents were not asked for at once');
      // The first refusal: the page starts to leave. The second lands while it is still on screen, leaving.
      holds[0].complete();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(VerificationQueueApiPage), findsOneWidget, reason: 'the page was gone before the second refusal');
      holds[1].complete();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await _settle(tester);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(VerificationQueueApiPage).evaluate().length], <Object>[false, 0]);
      expect(find.text('افتح القائمة'), findsOneWidget, reason: 'the second refusal took the hub with the page');
    });

    testWidgets('VERIFIED, then REJECTED: P5 sent, the row leaves, and the toast says what was done and that the contractor was told (0351)', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')])]);
      await pump(tester, s);
      await tester.tap(find.text('توثيق الحساب').first);
      await _settle(tester);
      await tester.tap(find.text('نعم، وثّق الحساب'));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/verification/$_a1/decision');
      expect(find.text('مقاول التجربة'), findsNothing);
      expect(find.text('مقاول ثان'), findsOneWidget);
      expect(find.text('تم توثيق الحساب وإبلاغ صاحبه'), findsOneWidget, reason: 'the contractor is told (0351)');
      await _drainToasts(tester);
      await tester.tap(find.text('رفض').first);
      await _settle(tester);
      await tester.enterText(find.byType(TextField), 'الصورة غير واضحة');
      await tester.tap(find.text('رفض الطلب'));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/verification/$_a2/decision');
      expect(find.text('مقاول ثان'), findsNothing);
      expect(find.text('تم رفض الطلب وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone leaves the row; routed keeps it; replaced reads the queue again; anything else keeps it, said', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')])]);
      await pump(tester, s);
      Future<void> reject(String name) async {
        await tester.ensureVisible(find.text('رفض').first);
        await tester.tap(find.text('رفض').first);
        await _settle(tester);
        await tester.enterText(find.byType(TextField), 'الصورة غير واضحة');
        await tester.tap(find.text('رفض الطلب'));
        await _settle(tester);
      }

      s.decision = () => _refusal(409, 'conflict', 'routed');
      await reject('مقاول التجربة');
      expect(<int>[find.text(kQueueRouted).evaluate().length, find.text('مقاول التجربة').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);

      s.decision = () => _refusal(500, 'internal');
      await reject('مقاول التجربة');
      expect(<int>[find.text('تعذر حفظ القرار، حاول مرة أخرى').evaluate().length, find.text('مقاول التجربة').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);

      final int reads = s.said.where((String l) => l.startsWith('GET /admin/verification?')).length;
      s.decision = () => _refusal(409, 'conflict', 'replaced');
      await reject('مقاول التجربة');
      expect(find.text(kQueueReplaced), findsOneWidget);
      expect(s.said.where((String l) => l.startsWith('GET /admin/verification?')).length, reads + 1, reason: 'the queue read again');
      await _drainToasts(tester);

      s.decision = () => _refusal(404, 'not_found');
      await reject('مقاول التجربة');
      expect(<int>[find.text(kQueueGone).evaluate().length, find.text('مقاول التجربة').evaluate().length, find.text('مقاول ثان').evaluate().length],
          <int>[1, 0, 1]);
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])]);
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('توثيق الحساب').first);
      await _settle(tester);
      await tester.tap(find.text('نعم، وثّق الحساب'));
      await _settle(tester);
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(VerificationQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the page\'s', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, _Server(<http.Response Function()>[() => _refusal(403, 'forbidden', 'not_elevated')]));
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(VerificationQueueApiPage).evaluate().length], <Object>[false, 0]);
      await pump(tester, _Server(<http.Response Function()>[() => throw http.ClientException('offline')]));
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      await pump(tester, _Server(<http.Response Function()>[() => _refusal(500, 'internal')]));
      expect(find.text('تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف'), findsOneWidget);
    });

    testWidgets('THE NEXT PAGE is read when the list\'s end is drawn, with the cursor, and joins the list', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1)], 'next-1'),
        _page(<Map<String, dynamic>>[_row(_a1), _row(_a3, name: 'مقاول ثالث')]),
      ]);
      await pump(tester, s);
      expect(s.said, <String>['GET /admin/verification?status=pending&limit=20', 'GET /admin/verification?status=pending&limit=20&cursor=next-1']);
      expect(<int>[find.text('مقاول التجربة').evaluate().length, find.text('مقاول ثالث').evaluate().length], <int>[1, 1],
          reason: 'a row already shown is not drawn twice');
    });

    testWidgets('A NEXT PAGE THAT FAILED stops the asking and offers its retry at the end; the retry asks the same cursor (rev22, F-1\'s sibling)', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1)], 'next-1'),
        () => _refusal(500, 'internal'),
        _page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول ثالث')]),
      ]);
      await pump(tester, s);
      expect(s.said, <String>['GET /admin/verification?status=pending&limit=20', 'GET /admin/verification?status=pending&limit=20&cursor=next-1']);
      expect(<int>[find.text('إعادة المحاولة').evaluate().length, find.byType(CircularProgressIndicator).evaluate().length], <int>[1, 0],
          reason: 'the end looked like the queue\'s end: no retry was offered');
      await _drainToasts(tester);
      await tester.drag(find.byType(Scrollable).last, const Offset(0, -3000));
      await _settle(tester);
      expect(s.said.length, 2, reason: 'a failed page was asked again on its own');
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/verification?status=pending&limit=20&cursor=next-1');
      expect(<int>[find.text('مقاول ثالث').evaluate().length, find.text('إعادة المحاولة').evaluate().length], <int>[1, 0]);
    });

    for (final bool fails in <bool>[false, true]) {
      testWidgets('DECISIONS THAT EMPTY THE LIST while its next page is on the way say no empty queue: it waits for the page${fails ? ', and a page that fails is the queue\'s failure, with its retry' : ''} (rev22, F-1\'s sibling)', (WidgetTester tester) async {
        final Completer<http.Response> next = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1)], 'next-1'),
          () => next.future,
        ]);
        await pump(tester, s);
        expect(s.said.last, 'GET /admin/verification?status=pending&limit=20&cursor=next-1', reason: 'CONTROL: the next page is asked');
        await tester.tap(find.text('توثيق الحساب').first);
        await _settle(tester);
        await tester.tap(find.text('نعم، وثّق الحساب'));
        await _settle(tester);
        expect(<int>[find.text('مقاول التجربة').evaluate().length, find.text('لا توجد طلبات توثيق بانتظار المراجعة').evaluate().length], <int>[0, 0],
            reason: 'the queue said nothing waits while the server held another');
        next.complete(fails ? _refusal(500, 'internal') : _page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول ثالث')])());
        await _settle(tester);
        expect(<int>[find.text('مقاول ثالث').evaluate().length, find.text('إعادة المحاولة').evaluate().length, find.text('لا توجد طلبات توثيق بانتظار المراجعة').evaluate().length],
            fails ? <int>[0, 1, 0] : <int>[1, 0, 0]);
        // Said once, as the page's failure: no toast over it.
        expect(find.text(apiMessage(const ApiException(500, 'internal'))).evaluate().length, fails ? 1 : 0);
        await _drainToasts(tester);
      });
    }

    testWidgets('A FAILED NEXT PAGE, THEN THE LIST EMPTIED BY A DECISION, is the queue\'s failure with its retry — never «لا توجد طلبات توثيق بانتظار المراجعة» (rev22, R22-C2)', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1)], 'next-1'),
        () => _refusal(500, 'internal'),
        _page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول ثالث')], 'next-2'),
        _page(<Map<String, dynamic>>[_row(_a2, name: 'مقاول ثان')]),
      ]);
      await pump(tester, s);
      expect(find.text('إعادة المحاولة'), findsOneWidget, reason: 'CONTROL: the next page failed with a row still drawn');
      await _drainToasts(tester);
      await tester.tap(find.text('توثيق الحساب').first);
      await _settle(tester);
      await tester.tap(find.text('نعم، وثّق الحساب'));
      await _settle(tester);
      expect(<int>[find.text('مقاول التجربة').evaluate().length, find.text('لا توجد طلبات توثيق بانتظار المراجعة').evaluate().length,
          find.text('إعادة المحاولة').evaluate().length], <int>[0, 0, 1], reason: 'the queue said nothing waits while the server held another');
      // The retry reads the queue again from its first page.
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      // A fresh read is a fresh list: its end asks its own next page, with no retry left over.
      expect(s.said.where((String l) => l.startsWith('GET')).toList(), <String>[
        'GET /admin/verification?status=pending&limit=20', 'GET /admin/verification?status=pending&limit=20&cursor=next-1',
        'GET /admin/verification?status=pending&limit=20', 'GET /admin/verification?status=pending&limit=20&cursor=next-2',
      ]);
      expect(<int>[find.text('مقاول ثالث').evaluate().length, find.text('مقاول ثان').evaluate().length, find.text('إعادة المحاولة').evaluate().length],
          <int>[1, 1, 0]);
      await _drainToasts(tester);
    });

    // Owner, 12 Nov 2026: every push refreshes the page it is heard on. Nothing opens above this page but a dialog, so a push
    // is how it is shown again.
    group('read again on a push', () {
      int listReads(_Server s) => s.said.where((String l) => l.startsWith('GET /admin/verification?')).length;
      Future<void> heard(WidgetTester tester) async {
        ShownPageNudge.pushHeard();
        await _settle(tester);
      }

      testWidgets('quietly: the rows stay drawn with no spinner while the read is out, and the new ones are swapped in', (WidgetTester tester) async {
        final Completer<http.Response> again = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1)]),
          () => again.future,
        ]);
        await pump(tester, s);
        await heard(tester);
        expect(listReads(s), 2);
        expect(find.text('مقاول التجربة'), findsOneWidget);
        expect(find.byType(CircularProgressIndicator), findsNothing);
        again.complete(_page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')])());
        await _settle(tester);
        expect(find.text('مقاول ثان'), findsOneWidget);
      });

      testWidgets('a quiet read that fails keeps the rows and says nothing; one refused for a lapsed step-up still leaves', (WidgetTester tester) async {
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1)]),
          () => _refusal(500, 'internal'),
        ]);
        await pump(tester, s);
        await heard(tester);
        expect(listReads(s), 2);
        expect(find.text('مقاول التجربة'), findsOneWidget);
        expect(find.textContaining('تعذر'), findsNothing);
        expect(find.text('إعادة المحاولة'), findsNothing);
        s.pages.add(() => _refusal(403, 'forbidden'));
        await heard(tester);
        expect(listReads(s), 3);
        expect(find.byType(VerificationQueueApiPage), findsNothing);
        expect(find.text('افتح القائمة'), findsOneWidget);
      });

      testWidgets('a document left open stays open when its row comes back with the same document, looked at once; one whose row left, or '
          'whose document changed, is closed and let go of, and the new one is not looked at until tapped', (WidgetTester tester) async {
        imageCache
          ..clear()
          ..clearLiveImages();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان'), _row(_a3, name: 'مقاول ثالث')]),
          _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان', ordinal: 2)]),
        ]);
        int looks(String id, int ordinal) => s.said.where((String l) => l == 'GET /admin/verification/$id/document/$ordinal').length;
        PrivateImageKey key(String id, int ordinal) => PrivateImageKey('mod', '/api/v1/admin/verification/$id/document/$ordinal');
        await pump(tester, s);
        for (int i = 0; i < 3; i++) {
          // Pressed as a tap presses it; the cards under two open documents reach past the test's screen, where a tap lands short.
          final Finder button = find.ancestor(of: find.text('عرض صورة الوثيقة').first, matching: find.byWidgetPredicate((Widget w) => w is ButtonStyleButton));
          await tester.ensureVisible(button);
          tester.widget<ButtonStyleButton>(button).onPressed!();
          await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
          await _settle(tester);
        }
        expect(find.text('عرض صورة الوثيقة', skipOffstage: false), findsNothing, reason: 'three documents open');
        expect(<int>[looks(_a1, 1), looks(_a2, 1), looks(_a3, 1)], <int>[1, 1, 1]);
        expect(<bool>[imageCache.containsKey(key(_a1, 1)), imageCache.containsKey(key(_a2, 1)), imageCache.containsKey(key(_a3, 1))],
            <bool>[true, true, true], reason: 'all three drawn, or the letting go below proves nothing');

        await heard(tester);
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
        await _settle(tester);
        expect(listReads(s), 2);
        expect(find.text('مقاول ثالث', skipOffstage: false), findsNothing);
        expect(find.text('عرض صورة الوثيقة', skipOffstage: false), findsOneWidget, reason: 'the changed document waits for a tap');
        expect(<int>[looks(_a1, 1), looks(_a2, 1), looks(_a3, 1), looks(_a2, 2)], <int>[1, 1, 1, 0],
            reason: 'no document looked at again, and the new one not looked at');
        expect(<bool>[imageCache.containsKey(key(_a1, 1)), imageCache.containsKey(key(_a2, 1)), imageCache.containsKey(key(_a3, 1))],
            <bool>[true, false, false], reason: 'only the one still open stays in memory');
      });

      testWidgets('a row decided while the quiet read is out stays out when the read lands', (WidgetTester tester) async {
        final Completer<http.Response> again = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')]),
          () => again.future,
        ]);
        await pump(tester, s);
        await heard(tester);
        expect(listReads(s), 2);
        await tester.tap(find.text('توثيق الحساب').first);
        await _settle(tester);
        await tester.tap(find.text('نعم، وثّق الحساب'));
        await _settle(tester);
        expect(s.said.last, 'POST /admin/verification/$_a1/decision');
        again.complete(_page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')])());
        await _settle(tester);
        expect(find.text('مقاول التجربة'), findsNothing);
        expect(find.text('مقاول ثان'), findsOneWidget);
        await _drainToasts(tester);
      });

      testWidgets('a quiet read overtaken by a pull is dropped when it lands last: the pull\'s rows stay', (WidgetTester tester) async {
        final Completer<http.Response> slow = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1)]),
          () => slow.future,
          _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')]),
        ]);
        await pump(tester, s);
        await heard(tester);
        expect(listReads(s), 2, reason: 'the quiet read is out');
        await tester.fling(find.text('مقاول التجربة'), const Offset(0, 400), 1200);
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        await _settle(tester);
        expect(listReads(s), 3, reason: 'the pull read the list');
        expect(find.text('مقاول ثان'), findsOneWidget);
        slow.complete(_page(<Map<String, dynamic>>[_row(_a1)])());
        await _settle(tester);
        expect(find.text('مقاول ثان'), findsOneWidget, reason: 'the older answer does not undo the newer one');
      });

      testWidgets('nothing is read again before the first read answers', (WidgetTester tester) async {
        final Completer<http.Response> first = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          () => first.future,
          _page(<Map<String, dynamic>>[_row(_a1)]),
        ]);
        await pump(tester, s);
        await heard(tester);
        expect(listReads(s), 1);
        first.complete(_page(<Map<String, dynamic>>[_row(_a1)])());
        await _settle(tester);
        expect(find.text('مقاول التجربة'), findsOneWidget);
      });

      testWidgets('a next page asked of the list before it was read again is dropped: its cursor belongs to the old walk', (WidgetTester tester) async {
        final Completer<http.Response> more = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[
          _page(<Map<String, dynamic>>[_row(_a1)], 'next-1'),
          () => more.future,
          _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')]),
        ]);
        await pump(tester, s);
        expect(s.said.where((String l) => l.contains('cursor=next-1')).length, 1, reason: 'the next page is out');
        await heard(tester);
        expect(find.text('مقاول ثان'), findsOneWidget);
        more.complete(_page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول ثالث')])());
        await _settle(tester);
        expect(find.text('مقاول ثالث'), findsNothing);
        expect(find.text('مقاول ثان'), findsOneWidget);
      });
    });
  });

  group('the hub', () {
    Future<void> pump(WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => const MaterialApp(home: AdminHubPage()),
      ));
      await tester.pumpAndSettle();
    }

    const List<String> doors = <String>['الإعلانات الممولة', 'العقارات', 'المشاريع', 'سوق المواد والمعدات', 'الشكاوى', 'البلاغات', 'طلبات التوثيق'];

    testWidgets('ON THE API BUILD every queue reaches the API, and each is a door: the sponsored adverts (I10), the properties (G13), the projects (D20), the marketplace (H10), the complaints (Q7), the reports (O2) and verification', (WidgetTester tester) async {
      await pump(tester);
      expect(<String>[for (final String d in doors) if (find.text(d).evaluate().isNotEmpty) d], doors);
    });
  });
}
