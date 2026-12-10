// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' verification queue on an API build (V3): P4's requests, oldest first, a page at a
// time; P5's verdict naming the submission read, each refusal in its words (gone, replaced — read
// again —, party — his own request, the row says so —, the step-up lapsed — the gate again; a tie
// refuses nothing since 0524, so the old `routed` is a failure like any other); the document opened by
// a tap through P6, never with the row, since every look is recorded. And the hub draws every queue,
// each a door.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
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
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _a1 = '01a0c1d2-0000-7000-8000-00000000cd01';
const String _a2 = '01a0c1d2-0000-7000-8000-00000000cd02';
const String _a3 = '01a0c1d2-0000-7000-8000-00000000cd03';

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

Map<String, dynamic> _row(String id, {String name = 'مقاول التجربة', String accountName = 'حساب', bool wellFormed = true, int? ordinal = 1,
        bool scanned = false, bool? matches, String scanNote = 'لم يُفحص المستند بعد', int submissions = 1, Object? own, Object? another,
        String status = 'pending', Object? decidedAt, Object? lastRemoval}) =>
    <String, dynamic>{
      'accountId': id, 'contractorName': name, 'accountName': accountName, 'contractorPhone': '+966552160050',
      'document': 'commercialRegistration', 'documentNumber': '1010101010', 'numberWellFormed': wellFormed, 'submissions': submissions,
      'status': status, 'note': '', 'submittedAt': '2026-11-01T10:00:00.000Z', 'decidedAt': decidedAt, 'decidedBy': null,
      'documentOrdinal': ordinal, 'documentScanned': scanned, 'documentMatches': matches, 'documentScanNote': scanNote,
      if (own != null) 'own': own,
      if (another != null) 'anotherModerator': another,
      if (lastRemoval != null) 'lastRemoval': lastRemoval,
    };

class _Server {
  _Server(this.pages, {this.verifiedPages = const <FutureOr<http.Response> Function()>[]});

  /// P4's answers in order; the last repeats. One may wait.
  final List<FutureOr<http.Response> Function()> pages;

  /// The same for `status=verified` (0531): a read of the badges that stand is answered from here, in order, the last repeating.
  final List<FutureOr<http.Response> Function()> verifiedPages;
  int _page = 0;
  int _verifiedPage = 0;
  FutureOr<http.Response> Function() decision = () => http.Response(jsonEncode(_row(_a1)), 200, headers: _json);

  /// The removal's answer (0531): the row as it reads after.
  FutureOr<http.Response> Function() removal = () => http.Response(jsonEncode(_row(_a1, status: 'rejected')), 200, headers: _json);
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
      if (req.url.path.endsWith('/removal')) return removal();
      if (req.method == 'GET' && req.url.queryParameters['status'] == 'verified' && verifiedPages.isNotEmpty) {
        final FutureOr<http.Response> Function() verified = verifiedPages[_verifiedPage < verifiedPages.length ? _verifiedPage : verifiedPages.length - 1];
        _verifiedPage++;
        return verified();
      }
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

Tokens _mod() => Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027));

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

    test('P5: the verdict on the submission read, the note trimmed and cut at 500 CODE POINTS (the route\'s unit: Ajv\'s maxLength) between characters — none when empty', () async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])]);
      final VerificationRow row = VerificationRow.fromJson(_row(_a1, submissions: 3));
      // The family is one character of five code points (eight UTF-16 units): at 495 letters it makes 500 and fits, at 496 it is left out whole.
      const String family = '👨‍👩‍👧';
      expect(<int>[family.runes.length, family.length], <int>[5, 8]);
      await s.api.decide(row, approve: true, seen: 'pending');
      await s.api.decide(row, approve: false, seen: 'pending', note: '  ${'ب' * 495}$family  ');
      await s.api.decide(row, approve: false, seen: 'pending', note: '${'ب' * 496}$family');
      await s.api.decide(row, approve: false, seen: 'pending', note: '   ');
      expect(s.said, List<String>.filled(4, 'POST /admin/verification/$_a1/decision'));
      // Q3: the WHOLE body, `seenStatus` with it (the status the screen drew the request in).
      Map<String, dynamic> body(int i) => jsonDecode(s.requests[i].body) as Map<String, dynamic>;
      expect(body(0), <String, dynamic>{'status': 'verified', 'submissions': 3, 'note': null, 'seenStatus': 'pending'});
      expect(body(1), <String, dynamic>{'status': 'rejected', 'submissions': 3, 'note': '${'ب' * 495}$family', 'seenStatus': 'pending'});
      expect(body(2), <String, dynamic>{'status': 'rejected', 'submissions': 3, 'note': 'ب' * 496, 'seenStatus': 'pending'});
      expect(body(3), <String, dynamic>{'status': 'rejected', 'submissions': 3, 'note': null, 'seenStatus': 'pending'});
    });

    test('0531 P4 by status: the verified list reads `status=verified&limit=20` (and a cursor), the waiting list is read exactly as it was; a row carries when it was decided, null where the server sent none, and asOwn keeps it', () async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])],
          verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1, status: 'verified', decidedAt: '2026-11-20T08:30:00.000Z'), _row(_a2, status: 'verified')], 'v-1')]);
      final VerificationQueuePage page = await s.api.page(VerificationTab.verified);
      expect(s.said.single, 'GET /admin/verification?status=verified&limit=20');
      expect(page.nextCursor, 'v-1');
      expect(page.rows[0].decidedAt, DateTime.utc(2026, 11, 20, 8, 30), reason: 'the moment the badge was given');
      expect(page.rows[1].decidedAt, isNull, reason: 'a server that sent none');
      expect(page.rows[0].asOwn().decidedAt, page.rows[0].decidedAt, reason: 'marking a row his own dropped when it was given');
      for (final Object? bad in <Object?>[7, true, 'not a time', '']) {
        expect(VerificationRow.fromJson(<String, dynamic>{..._row(_a1), 'decidedAt': bad}).decidedAt, isNull, reason: '$bad');
      }
      await s.api.page(VerificationTab.verified, cursor: 'v-1');
      expect(s.said.last, 'GET /admin/verification?status=verified&limit=20&cursor=v-1');
      await s.api.pending();
      expect(s.said.last, 'GET /admin/verification?status=pending&limit=20', reason: 'the waiting list is no longer read as it was');
      await s.api.pending(cursor: 'next-1');
      expect(s.said.last, 'GET /admin/verification?status=pending&limit=20&cursor=next-1');
      expect(VerificationTab.values.map((VerificationTab t) => t.wire), <String>['pending', 'verified']);
    });

    test('0531 the removal: POST /admin/verification/<id>/removal with the submission read and the trimmed note, and NOTHING else (no status); cut at 300 CODE POINTS (the route\'s unit, review LOW-1) between characters', () async {
      final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])]);
      final VerificationRow row = VerificationRow.fromJson(_row(_a1, submissions: 4, status: 'verified'));
      await s.api.remove(row, note: '  انتهت صلاحية الوثيقة  ');
      expect(s.said.single, 'POST /admin/verification/$_a1/removal');
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      expect(jsonDecode(s.requests.single.body), <String, dynamic>{'submissions': 4, 'note': 'انتهت صلاحية الوثيقة'});
      Future<String> sent(String note) async {
        await s.api.remove(row, note: note);
        return (jsonDecode(s.requests.last.body) as Map<String, dynamic>)['note'] as String;
      }
      // The family is ONE character of five code points (eight UTF-16 units): at 295 letters it makes 300 and fits, at 296 it is left out whole.
      const String family = '👨‍👩‍👧';
      expect(<int>[family.runes.length, family.length], <int>[5, 8]);
      expect(await sent('${'ب' * 295}$family'), '${'ب' * 295}$family', reason: 'the family is 300 code points with its letters: the route takes them, and the app cut them as 303 units');
      expect(await sent('${'ب' * 296}$family'), 'ب' * 296, reason: 'the family does not fit at 301: it is left out whole, never half');
      // 300 emoji are 300 code points (600 units): all of them go, and the 301st does not.
      final String emoji = List<String>.filled(300, '\u{1F4C4}').join();
      expect((await sent(emoji)).runes.length, 300, reason: '300 emoji are what the route takes, and the app sent 150');
      expect(await sent('$emoji\u{1F4C4}'), emoji);
      // A letter with its mark is two code points and one character: 150 of them are 300, and the cut never parts a letter from its mark.
      final String marked = List<String>.filled(150, 'بَ').join();
      expect(await sent(marked), marked);
      expect(await sent('$marked\u0628\u064E'), marked, reason: 'the 151st letter does not fit, and is left out with its mark');
      expect(VerificationQueueApi.removalNoteMax, 300, reason: 'the route\'s bound, the takedown\'s');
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
      // pathwalk NAME-ISO: the account's name in the confirmation is ONE isolate (spelled, never built with the helper).
      // Legal issue 17: no seal is shown to customers, so the dialog promises none.
      expect(find.text('سيُوثَّق حساب \u2068مقاول التجربة\u2069، وسيصله إشعار بذلك. هل راجعت الوثيقة؟'), findsOneWidget);
      await tester.tap(find.text('نعم، وثّق الحساب'));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/verification/$_a1/decision');
      // Q3: the pending tab's press says it saw the request WAITING, whole body.
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'verified', 'submissions': 1, 'note': null, 'seenStatus': 'pending'});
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
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'submissions': 1, 'note': 'الصورة غير واضحة', 'seenStatus': 'pending'});
      expect(s.requests.where((http.Request r) => r.url.path.endsWith('/decision')).length, 2, reason: 'one press, one call');
      expect(find.text('مقاول ثان'), findsNothing);
      expect(find.text('تم رفض الطلب وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone leaves the row; an old server\'s `routed` is a failure like any other (no tie refuses a verdict since 0524) and keeps the row with both verdicts; replaced reads the queue again; anything else keeps it, said', (WidgetTester tester) async {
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

      // An older server that still refuses a tie: the app no longer knows the sentence, and says what it says of any failure.
      s.decision = () => _refusal(409, 'conflict', 'routed');
      await reject('مقاول التجربة');
      expect(<int>[find.text('تعذر حفظ القرار، حاول مرة أخرى').evaluate().length, find.text('مقاول التجربة').evaluate().length], <int>[1, 1]);
      expect(find.text(kQueueOwn), findsNothing, reason: 'a tie\'s refusal was read as the moderator\'s own request');
      expect(<int>[find.text('رفض').evaluate().length, find.text('توثيق الحساب').evaluate().length], <int>[2, 2], reason: 'a row lost its verdicts to a refusal that is not the party\'s');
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

    testWidgets('HIS OWN REQUEST (0524, owner 1-a): the server\'s `own` draws the sentence first in its own box and NO verdict, the document stays openable; the row beside it, and a request he is tied to (the server says nothing of ties), keep both verdicts and say nothing', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1, name: 'مشرف مقاول', own: true, another: true), _row(_a2, name: 'مقاول ثان', own: false), _row(_a3, name: 'مقاول ثالث')]),
      ]);
      await pump(tester, s);
      final Finder own = find.byKey(const ValueKey<String>('verification-card-$_a1'));
      final Finder other = find.byKey(const ValueKey<String>('verification-card-$_a2'));
      final Finder silent = find.byKey(const ValueKey<String>('verification-card-$_a3'));
      expect(<int>[own.evaluate().length, other.evaluate().length, silent.evaluate().length], <int>[1, 1, 1], reason: 'the three rows are drawn: the controls');
      expect(find.byKey(const ValueKey<String>('verification-own-$_a1')), findsOneWidget);
      expect(find.descendant(of: own, matching: find.text(kQueueOwn)), findsOneWidget);
      expect(kQueueOwn, 'لا يمكنك البت في طلب توثيق حسابك — يبت فيه مشرف آخر', reason: 'the owner\'s words, as COPY-FINAL has them');
      expect(find.text(kQueueOwn), findsOneWidget, reason: 'one sentence on the screen: his own row\'s');
      expect(<int>[
        find.descendant(of: own, matching: find.text('رفض')).evaluate().length,
        find.descendant(of: own, matching: find.text('توثيق الحساب')).evaluate().length,
      ], <int>[0, 0], reason: 'his own request offered a verdict the door refuses');
      for (final Finder card in <Finder>[other, silent]) {
        expect(<int>[
          find.descendant(of: card, matching: find.text('رفض')).evaluate().length,
          find.descendant(of: card, matching: find.text('توثيق الحساب')).evaluate().length,
          find.descendant(of: card, matching: find.text(kQueueOwn)).evaluate().length,
          find.descendant(of: card, matching: find.text(kQueueOwnAlone)).evaluate().length,
        ], <int>[1, 1, 0, 0], reason: 'a request that is not his own lost its verdicts, or says it is');
      }
      expect(find.descendant(of: own, matching: find.text('عرض صورة الوثيقة')), findsOneWidget, reason: 'looking at the papers decides nothing');
      expect(tester.getTopLeft(find.descendant(of: own, matching: find.text(kQueueOwn))).dy,
          lessThan(tester.getTopLeft(find.descendant(of: own, matching: find.text('عرض صورة الوثيقة'))).dy), reason: 'the sentence is above the document');
      expect(s.said, <String>['GET /admin/verification?status=pending&limit=20'], reason: 'saying so asks the server nothing more');
    });

    testWidgets('HIS OWN REQUEST, ALONE (review L-2): the promise «another moderator decides it» is made only when the server says another live moderator exists; alone, and where the server says nothing, the card says the short form and promises nothing', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[
          _row(_a1, name: 'مشرف وحيد', own: true, another: false),
          _row(_a2, name: 'مشرف بلا قول', own: true),                    // an older server never said it
          _row(_a3, name: 'مشرف بقيمة غريبة', own: true, another: 'true'),
        ]),
      ]);
      await pump(tester, s);
      for (final String id in <String>[_a1, _a2, _a3]) {
        final Finder card = find.byKey(ValueKey<String>('verification-card-$id'));
        expect(find.descendant(of: card, matching: find.text(kQueueOwnAlone)), findsOneWidget, reason: id);
        expect(find.descendant(of: card, matching: find.text(kQueueOwn)), findsNothing, reason: 'WRONG PICK: the long form promised another moderator where none was said to exist ($id)');
      }
      expect(kQueueOwnAlone, 'لا يمكنك البت في طلب توثيق حسابك', reason: 'COPY-FINAL\'s short form');
      expect(find.text(kQueueOwn), findsNothing);
    });

    testWidgets('A VERDICT REFUSED AS `party` (a server that never said `own`): the row turns into his own, said in the short form (the refusal says nothing of the bench) and with no verdict; the row beside it is untouched; the next read, which says `own` and that another moderator exists, replaces the guess with the long form', (WidgetTester tester) async {
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')]),
        _page(<Map<String, dynamic>>[_row(_a1, own: true, another: true), _row(_a2, name: 'مقاول ثان')]),
      ]);
      await pump(tester, s);
      final Finder first = find.byKey(const ValueKey<String>('verification-card-$_a1'));
      expect(find.byKey(const ValueKey<String>('verification-own-$_a1')), findsNothing, reason: 'CONTROL: nothing is his own before the press');
      s.decision = () => _refusal(409, 'conflict', 'party');
      await tester.tap(find.descendant(of: first, matching: find.text('رفض')));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), 'الصورة غير واضحة');
      await tester.tap(find.text('رفض الطلب'));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/verification/$_a1/decision');
      expect(find.byKey(const ValueKey<String>('verification-own-$_a1')), findsOneWidget, reason: 'the row did not say it is his own');
      expect(find.text(kQueueOwnAlone), findsNWidgets(2), reason: 'the card\'s sentence and the toast, both the short form: the refusal says nothing of the bench');
      expect(find.text(kQueueOwn), findsNothing, reason: 'a promise made on a guess');
      expect(<int>[
        find.descendant(of: first, matching: find.text('رفض')).evaluate().length,
        find.descendant(of: first, matching: find.text('توثيق الحساب')).evaluate().length,
      ], <int>[0, 0], reason: 'the same two buttons were offered again');
      expect(find.text('مقاول التجربة'), findsOneWidget, reason: 'the row stays: another moderator decides it');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('verification-card-$_a2')), matching: find.text('توثيق الحساب')), findsOneWidget);
      await _drainToasts(tester);
      // The next read (a pull) is the server's word: his own, and another moderator exists, so the long form replaces the guess.
      await tester.fling(find.text('مقاول ثان'), const Offset(0, 400), 1200);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await _settle(tester);
      expect(s.said.where((String l) => l.startsWith('GET /admin/verification?')).length, 2, reason: 'the pull did not read the list');
      expect(find.byKey(const ValueKey<String>('verification-own-$_a1')), findsOneWidget);
      expect(<int>[find.text(kQueueOwn).evaluate().length, find.text(kQueueOwnAlone).evaluate().length], <int>[1, 0], reason: 'the read said another moderator exists');
    });

    test('`own` is read as true only when it is true: a missing field (an older server), null, a string and a number are all false; asOwn changes nothing but it', () {
      expect(VerificationRow.fromJson(_row(_a1)).own, isFalse);
      for (final Object? v in <Object?>[null, 'true', 1, 0, false]) {
        expect(VerificationRow.fromJson(<String, dynamic>{..._row(_a1), 'own': v}).own, isFalse, reason: '$v');
      }
      final VerificationRow mine = VerificationRow.fromJson(_row(_a1, own: true));
      expect(mine.own, isTrue);
      // `anotherModerator` too is true only when it is the literal true: missing (an older server), null, a string, a number and false are all «none».
      expect(mine.anotherModerator, isFalse);
      for (final Object? v in <Object?>[null, 'true', 1, 0, false]) {
        expect(VerificationRow.fromJson(<String, dynamic>{..._row(_a1, own: true), 'anotherModerator': v}).anotherModerator, isFalse, reason: '$v');
      }
      expect(VerificationRow.fromJson(_row(_a1, own: true, another: true)).anotherModerator, isTrue);
      expect(VerificationRow.fromJson(_row(_a1, own: true, another: true)).asOwn().anotherModerator, isFalse, reason: 'a refusal as party says nothing of the bench');
      final VerificationRow plain = VerificationRow.fromJson(_row(_a2, submissions: 4, wellFormed: false, scanned: true, matches: false, scanNote: 'الرقم لا يطابق الصورة'));
      final VerificationRow marked = plain.asOwn();
      expect(<Object?>[marked.own, marked.accountId, marked.submissions, marked.name, marked.phone, marked.document, marked.documentNumber, marked.numberMalformed, marked.documentOrdinal, marked.documentMatches, marked.scanMismatch, marked.scanNote],
          <Object?>[true, plain.accountId, plain.submissions, plain.name, plain.phone, plain.document, plain.documentNumber, plain.numberMalformed, plain.documentOrdinal, plain.documentMatches, plain.scanMismatch, plain.scanNote],
          reason: 'marking a row his own changed another field');
      expect(plain.own, isFalse, reason: 'the original is not changed in place');
    });

    test('the key the app reads is the one the server writes: core\'s QueuedVerification and row(), and the route\'s response schema, where a field must be REQUIRED or the route strips it; no `routed` anywhere', () {
      final String core = File('../backend/core/src/verification-admin.ts').readAsStringSync();
      final String route = File('../backend/api/src/verification-admin-routes.ts').readAsStringSync();
      expect(core, contains('own: boolean;'));
      expect(core, contains('(q.account_id = app_account_id()) AS own'));
      expect(core, contains('own: r.own === true,'));
      expect(route, contains("own: { type: 'boolean' }"));
      expect(RegExp(r"required: \[[^\]]*'own'[^\]]*\]").hasMatch(route), isTrue, reason: 'a response schema strips a field it does not DECLARE, and core always sends this one, so it is also required');
      expect(core, contains('anotherModerator: boolean | null;'));
      expect(core, contains('CASE WHEN q.account_id = app_account_id() THEN verification_another_moderator() END AS another_moderator'));
      expect(route, contains("anotherModerator: { type: ['boolean', 'null'] }"));
      expect(RegExp(r"required: \[[^\]]*'anotherModerator'[^\]]*\]").hasMatch(route), isTrue, reason: 'core always sends it, so the response requires it');
      expect(File('lib/data/api/verification_queue_api.dart').readAsStringSync(), contains("anotherModerator: m['anotherModerator'] == true,"));
      expect(route, contains("fail(reply, 409, 'conflict', { reason: 'party' })"));
      expect(<bool>[core.contains('verification_routed'), route.contains('verification_routed'), route.contains("reason: 'routed'")], <bool>[false, false, false]);
      expect(File('lib/data/api/verification_queue_api.dart').readAsStringSync(), contains("own: m['own'] == true,"));
    });

    // pwR5-A5c (the owner, 1 Dec 2026: «Yes»): a request sent again by an account whose badge was taken away (0531) says, on the waiting card, when
    // and why, so the moderator deciding it knows. Moderators only (the server reads it from a record only they may read).
    group('the earlier removal (pwR5-A5c)', () {
      Finder box(String id) => find.byKey(ValueKey<String>('verification-earlier-removal-$id'));
      Finder card(String id) => find.byKey(ValueKey<String>('verification-card-$id'));
      String ago(Duration d) => DateTime.now().toUtc().subtract(d).toIso8601String();

      test('read only beside a time: the time and the trimmed reason; a reason null or blank is none; a missing, null or malformed field is no removal; asOwn keeps both', () {
        VerificationRow read(Object? v) => VerificationRow.fromJson(<String, dynamic>{..._row(_a1), 'lastRemoval': v});
        final VerificationRow full = read(<String, dynamic>{'at': '2026-12-01T09:30:00.000Z', 'reason': '  انتهت صلاحية الوثيقة '});
        expect(<Object?>[full.lastRemovalAt, full.lastRemovalReason], <Object?>[DateTime.utc(2026, 12, 1, 9, 30), 'انتهت صلاحية الوثيقة']);
        for (final Object? none in <Object?>[null, '', '   ', 7]) {
          final VerificationRow r = read(<String, dynamic>{'at': '2026-12-01T09:30:00.000Z', 'reason': none});
          expect(<Object?>[r.lastRemovalAt, r.lastRemovalReason], <Object?>[DateTime.utc(2026, 12, 1, 9, 30), null], reason: 'reason $none');
        }
        for (final Object? bad in <Object?>[null, 'x', 5, true, <String, dynamic>{}, <String, dynamic>{'reason': 'سبب'}, <String, dynamic>{'at': null, 'reason': 'سبب'},
          <String, dynamic>{'at': 5, 'reason': 'سبب'}, <String, dynamic>{'at': 'ليس تاريخًا', 'reason': 'سبب'}]) {
          final VerificationRow r = read(bad);
          expect(<Object?>[r.lastRemovalAt, r.lastRemovalReason], <Object?>[null, null], reason: '$bad');
        }
        final VerificationRow older = VerificationRow.fromJson(_row(_a1));
        expect(<Object?>[older.lastRemovalAt, older.lastRemovalReason], <Object?>[null, null], reason: 'an older server sends no field');
        expect(<Object?>[full.asOwn().lastRemovalAt, full.asOwn().lastRemovalReason], <Object?>[full.lastRemovalAt, full.lastRemovalReason], reason: 'marking a row his own dropped it');
      });

      testWidgets('ON THE WAITING TAB: the card of a request sent again after a removal says when, the reason he wrote, and what to check; a removal with no reason says when; a row with none says nothing', (WidgetTester tester) async {
        final String at = ago(const Duration(days: 3, hours: 1));
        final _Server s = _Server(<http.Response Function()>[
          _page(<Map<String, dynamic>>[
            _row(_a1, name: 'مقاول أُزيل توثيقه', submissions: 2, lastRemoval: <String, dynamic>{'at': at, 'reason': 'انتهت صلاحية الوثيقة'}),
            _row(_a2, name: 'مقاول بلا سبب', submissions: 2, lastRemoval: <String, dynamic>{'at': at, 'reason': null}),
          ]),
        ]);
        await pump(tester, s);
        expect(find.descendant(of: card(_a1), matching: box(_a1)), findsOneWidget, reason: 'the box is not on its own card');
        expect(queueEarlierRemoval(DateTime.parse(at)), 'أُزيل توثيق هذا الحساب سابقًا (منذ 3 أيام)');
        expect(find.descendant(of: box(_a1), matching: find.text('أُزيل توثيق هذا الحساب سابقًا (منذ 3 أيام)')), findsOneWidget);
        expect(find.descendant(of: box(_a1), matching: find.text('سبب الإزالة: «انتهت صلاحية الوثيقة»')), findsOneWidget);
        expect(find.descendant(of: box(_a1), matching: find.text(kQueueEarlierRemovalHint)), findsOneWidget);
        expect(kQueueEarlierRemovalHint, 'تأكد أن سبب الإزالة لم يعد قائمًا قبل توثيق الحساب من جديد');
        await tester.ensureVisible(card(_a2));
        expect(find.descendant(of: card(_a2), matching: box(_a2)), findsOneWidget);
        expect(find.descendant(of: box(_a2), matching: find.text('أُزيل توثيق هذا الحساب سابقًا (منذ 3 أيام)')), findsOneWidget);
        expect(find.descendant(of: box(_a2), matching: find.textContaining('سبب الإزالة:')), findsNothing, reason: 'a removal with no reason drew a reason line');
        // The verdicts are still there: the box tells, it decides nothing.
        expect(find.descendant(of: card(_a1), matching: find.text('توثيق الحساب')), findsOneWidget);
      });

      testWidgets('A ROW WITH NO REMOVAL says nothing, its card drawn (so the absence is read on a card that exists)', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول جديد')])]);
        await pump(tester, s);
        expect(card(_a3), findsOneWidget);
        expect(box(_a3), findsNothing);
        expect(find.textContaining('أُزيل توثيق هذا الحساب'), findsNothing);
      });

      testWidgets('NOT ON THE VERIFIED TAB: a badge that stands draws no removal, even if a server sent one', (WidgetTester tester) async {
        final Map<String, dynamic> removal = <String, dynamic>{'at': ago(const Duration(days: 9)), 'reason': 'انتهت صلاحية الوثيقة'};
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])],
            verifiedPages: <http.Response Function()>[
              _page(<Map<String, dynamic>>[_row(_a2, name: 'مقاول موثق', status: 'verified', decidedAt: ago(const Duration(days: 2)), submissions: 3, lastRemoval: removal)]),
            ]);
        await pump(tester, s);
        await tester.tap(find.byKey(const ValueKey<String>('verification-tab-verified')));
        await _settle(tester);
        expect(card(_a2), findsOneWidget, reason: 'CONTROL: the verified row is drawn');
        expect(box(_a2), findsNothing);
        expect(find.textContaining('سبب الإزالة'), findsNothing);
      });

      test('the key the app reads is the one the server writes, and REQUIRED in the route\'s schema (which strips a field it does not declare)', () {
        final String core = File('../backend/core/src/verification-admin.ts').readAsStringSync();
        final String route = File('../backend/api/src/verification-admin-routes.ts').readAsStringSync();
        expect(core, contains('lastRemoval: { at: string; reason: string | null } | null;'));
        expect(core, contains('lastRemoval: lastRemoval(r.last_removal),'));
        expect(core, contains("CASE WHEN q.status = 'pending' THEN ("));
        expect(route, contains("lastRemoval: { type: ['object', 'null'], properties: { at: { type: 'string' }, reason: { type: ['string', 'null'] } }, required: ['at', 'reason'] }"));
        expect(RegExp(r"required: \[[^\]]*'lastRemoval'[^\]]*\]").hasMatch(route), isTrue);
        expect(File('lib/data/api/verification_queue_api.dart').readAsStringSync(), contains("final Object? removal = m['lastRemoval'];"));
      });
    });

    // Q3 (pwR5-Q3b). A colleague decided the item between this screen's read and the press: the door refuses 409 `state_changed` (the item is
    // held as `approved` now, the screen drew `pending`) and writes nothing. The fake server is the OPT-IN door: a press that names no `seenStatus`
    // would be answered 200, so a client that forgot the field meets no refusal and this test is red.
    testWidgets('Q3: A LATE PRESS (409 state_changed): the request leaves, the owner\'s sentence is said, no done toast, the list is read again, the other row stays', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      final _Server s = _Server(<http.Response Function()>[
        _page(<Map<String, dynamic>>[_row(_a1), _row(_a2, name: 'مقاول ثان')]),
        _page(<Map<String, dynamic>>[_row(_a2, name: 'مقاول ثان')]),
      ]);
      s.decision = () => stalePress(s.requests.last, held: 'rejected', ok: () => http.Response(jsonEncode(_row(_a1)), 200, headers: _json));
      await pump(tester, s);
      await tester.tap(find.text('توثيق الحساب').first);
      await _settle(tester);
      await tester.tap(find.text('نعم، وثّق الحساب'));
      await _settle(tester);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'verified', 'submissions': 1, 'note': null, 'seenStatus': 'pending'});
      expect(find.text('بُتّ في هذا الطلب قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('مقاول التجربة').evaluate().length, find.text('مقاول ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم توثيق الحساب وإبلاغ صاحبه'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر حفظ القرار، حاول مرة أخرى'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l.startsWith('GET /admin/verification?')).length, 2, reason: 'the list was read again');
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

    /// A push heard while the page is on screen (the page reads again quietly).
    Future<void> heardPush(WidgetTester tester) async {
      ShownPageNudge.pushHeard();
      await _settle(tester);
    }

    // ---------------------------------------------------------------------------------------------------------------------------------
    // 0531: «الموثّقون», the badges that stand, and «إزالة التوثيق».
    group('the verified tab (0531)', () {
      String ago(int days) => DateTime.now().toUtc().subtract(Duration(days: days, hours: 1)).toIso8601String();
      Map<String, dynamic> badge(String id, {String name = 'مقاول موثق', Object? own, Object? another, int days = 3}) =>
          _row(id, name: name, status: 'verified', decidedAt: ago(days), own: own, another: another, submissions: 2);
      final Finder verifiedTab = find.byKey(const ValueKey<String>('verification-tab-verified'));
      final Finder pendingTab = find.byKey(const ValueKey<String>('verification-tab-pending'));
      Finder remove(String id) => find.byKey(ValueKey<String>('verification-remove-$id'));
      int reads(_Server s, String status) => s.said.where((String l) => l.startsWith('GET /admin/verification?status=$status')).length;
      Future<void> openVerified(WidgetTester tester) async {
        await tester.tap(verifiedTab);
        await _settle(tester);
      }

      /// The dialog's red button, which is the one that sends.
      Finder confirm() => find.byKey(const ValueKey<String>('verification-removal-confirm'));
      bool confirmEnabled(WidgetTester tester) => tester.widget<ElevatedButton>(confirm()).onPressed != null;
      Future<void> press(WidgetTester tester, String id, {String reason = 'انتهت صلاحية الوثيقة'}) async {
        await tester.ensureVisible(remove(id));
        await tester.tap(remove(id));
        await _settle(tester);
        await tester.enterText(find.byKey(const ValueKey<String>('verification-removal-note')), reason);
        await tester.pump();
        await tester.tap(confirm());
        await _settle(tester);
      }

      testWidgets('THE TWO CHIPS: «بانتظار المراجعة» and «الموثّقون»; the first read is the waiting list EXACTLY as before; choosing the second reads `status=verified&limit=20`, and going back reads the waiting list again', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])],
            verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')])]);
        await pump(tester, s);
        expect(s.said, <String>['GET /admin/verification?status=pending&limit=20'], reason: 'the first read is the waiting list, as it always was');
        expect(<String>[kQueueTabPending, kQueueTabVerified], <String>['بانتظار المراجعة', 'الموثّقون']);
        expect(find.descendant(of: pendingTab, matching: find.text('بانتظار المراجعة')), findsOneWidget);
        expect(find.descendant(of: verifiedTab, matching: find.text('الموثّقون')), findsOneWidget);
        expect(tester.widget<ChoiceChip>(pendingTab).selected, isTrue);
        expect(find.text('مقاول التجربة'), findsOneWidget);
        await openVerified(tester);
        expect(s.said.last, 'GET /admin/verification?status=verified&limit=20');
        expect(tester.widget<ChoiceChip>(verifiedTab).selected, isTrue);
        expect(find.text('مقاول ثان'), findsOneWidget);
        expect(find.text('مقاول التجربة'), findsNothing, reason: 'a waiting request is drawn on the verified tab');
        await tester.tap(pendingTab);
        await _settle(tester);
        expect(s.said.last, 'GET /admin/verification?status=pending&limit=20');
        expect(<int>[find.text('مقاول التجربة').evaluate().length, find.text('مقاول ثان').evaluate().length], <int>[1, 0]);
        // Choosing the tab already shown reads nothing.
        final int before = s.said.length;
        await tester.tap(pendingTab);
        await _settle(tester);
        expect(s.said.length, before);
      });

      testWidgets('THE VERIFIED LIST pages by its cursor when its end is drawn, like the waiting one; empty and failed first reads say their own sentences, never the waiting list\'s', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])],
            verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')], 'v-1'), _page(<Map<String, dynamic>>[badge(_a3, name: 'مقاول ثالث')])]);
        await pump(tester, s);
        await openVerified(tester);
        expect(s.said.sublist(1), <String>['GET /admin/verification?status=verified&limit=20', 'GET /admin/verification?status=verified&limit=20&cursor=v-1']);
        expect(<int>[find.text('مقاول ثان').evaluate().length, find.text('مقاول ثالث').evaluate().length], <int>[1, 1]);

        final _Server empty = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[])]);
        await pump(tester, empty);
        await openVerified(tester);
        expect(find.text('لا توجد حسابات موثّقة حتى الآن'), findsOneWidget);
        expect(find.text('لا توجد طلبات توثيق بانتظار المراجعة'), findsNothing);

        final _Server failed = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])], verifiedPages: <http.Response Function()>[() => _refusal(500, 'internal')]);
        await pump(tester, failed);
        await openVerified(tester);
        expect(find.text('تعذر تحميل الحسابات الموثّقة — تأكد أنك مسجل بحساب مشرف'), findsOneWidget);
        expect(find.text('تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف'), findsNothing);
        expect(find.text('الموثّقون'), findsOneWidget, reason: 'the tabs stay: a failed read is no dead end');
        // And the waiting list's own empty and failed sentences are as they were.
        final _Server none = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])]);
        await pump(tester, none);
        expect(find.text('لا توجد طلبات توثيق بانتظار المراجعة'), findsOneWidget);
        expect(find.text('لا توجد حسابات موثّقة حتى الآن'), findsNothing);
      });

      testWidgets('A BADGE\'S ROW: the name, the phone, the document and «تم التوثيق منذ 3 أيام», and «إزالة التوثيق» — NOT the two verdicts; a waiting row keeps its two verdicts and has no removal', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')])]);
        await pump(tester, s);
        expect(<int>[find.text('رفض').evaluate().length, find.text('توثيق الحساب').evaluate().length, remove(_a1).evaluate().length, find.text('إزالة التوثيق').evaluate().length],
            <int>[1, 1, 0, 0], reason: 'a waiting row lost a verdict, or got the removal');
        await openVerified(tester);
        final Finder card = find.byKey(const ValueKey<String>('verification-card-$_a2'));
        expect(find.descendant(of: card, matching: find.text('مقاول ثان')), findsOneWidget);
        expect(find.descendant(of: card, matching: find.textContaining('+966552160050')), findsOneWidget);
        expect(find.descendant(of: card, matching: find.textContaining('رقم الوثيقة: 1010101010')), findsOneWidget);
        expect(find.descendant(of: card, matching: find.text('تم التوثيق منذ 3 أيام')), findsOneWidget, reason: 'the badge is dated in the app\'s «منذ» words');
        expect(find.descendant(of: card, matching: find.text('عرض صورة الوثيقة')), findsOneWidget);
        expect(find.descendant(of: card, matching: find.text('إزالة التوثيق')), findsOneWidget);
        expect(<int>[find.descendant(of: card, matching: find.text('رفض')).evaluate().length, find.descendant(of: card, matching: find.text('توثيق الحساب')).evaluate().length], <int>[0, 0],
            reason: 'a badge that stands was offered the verdicts of a request');
        expect(queueVerifiedAgo(DateTime.utc(2026, 11, 1), now: DateTime.utc(2026, 11, 4, 1)), 'تم التوثيق منذ 3 أيام');
        expect(queueVerifiedAgo(DateTime.utc(2026, 11, 3, 23), now: DateTime.utc(2026, 11, 4)), 'تم التوثيق منذ ساعة');
        expect(queueVerifiedAgo(DateTime.utc(2026, 11, 4), now: DateTime.utc(2026, 11, 4)), 'تم التوثيق الآن', reason: 'a badge given this minute');
        expect(queueVerifiedAgo(DateTime.utc(2026, 11, 4, 0, 5), now: DateTime.utc(2026, 11, 4)), 'تم التوثيق الآن', reason: 'a phone clock behind the server\'s is never a negative age');
        // A server that sent no date draws no line, and the removal is still there.
        final _Server old = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a3, status: 'verified')])]);
        await pump(tester, old);
        await openVerified(tester);
        expect(find.byKey(const ValueKey<String>('verification-ago-$_a3')), findsNothing);
        expect(remove(_a3), findsOneWidget);
      });

      testWidgets('THE DIALOG: the title, the line naming the account, the reason\'s label; the red button waits for three characters; cancel sends nothing', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مؤسسة البناء')])]);
        await pump(tester, s);
        await openVerified(tester);
        await tester.tap(remove(_a1));
        await _settle(tester);
        expect(find.descendant(of: find.byType(AlertDialog), matching: find.text('إزالة التوثيق')), findsNWidgets(2), reason: 'the dialog\'s title and its red button');
        expect(find.text('سيُزال توثيق حساب \u2068مؤسسة البناء\u2069، وسيصله إشعار بالإزالة وسببها.'), findsOneWidget);
        expect(queueRemoveMessage('X'), 'سيُزال توثيق حساب \u2068X\u2069، وسيصله إشعار بالإزالة وسببها.');
        expect(find.text('سبب الإزالة (يصل لصاحب الحساب)'), findsOneWidget);
        expect(find.descendant(of: find.byType(AlertDialog), matching: find.text('إلغاء')), findsOneWidget);
        expect(confirmEnabled(tester), isFalse, reason: 'a removal without a reason');
        final Finder note = find.byKey(const ValueKey<String>('verification-removal-note'));
        await tester.enterText(note, 'ab');
        await tester.pump();
        expect(confirmEnabled(tester), isFalse, reason: 'two characters');
        await tester.enterText(note, '   ab   ');
        await tester.pump();
        expect(confirmEnabled(tester), isFalse, reason: 'two characters between spaces');
        await tester.enterText(note, 'abc');
        await tester.pump();
        expect(confirmEnabled(tester), isTrue, reason: 'three characters');
        await tester.tap(find.text('إلغاء'));
        await _settle(tester);
        expect(find.byType(AlertDialog), findsNothing);
        expect(s.said.where((String l) => l.startsWith('POST')), isEmpty, reason: 'cancel sent something');
        expect(find.text('مؤسسة البناء'), findsOneWidget, reason: 'cancel took the row away');
      });

      // The reason's 300 is the route's, counted in CODE POINTS (Ajv's `maxLength`), the unit of every other field of this app that meets a server's bound. A text field's
      // own `maxLength` counts what a reader sees as one letter, so 200 letters each with a mark (400 code points) passed it, showed «200/300», and lost their last 50 letters
      // without a word when the note was sent (review LOW-1).
      group('THE REASON IS COUNTED IN CODE POINTS (review LOW-1)', () {
        final Finder noteField = find.byKey(const ValueKey<String>('verification-removal-note'));
        final Finder counter = find.byKey(const ValueKey<String>('verification-removal-counter'));
        String held(WidgetTester tester) => tester.widget<TextField>(noteField).controller!.text;
        String counted(WidgetTester tester) => tester.widget<Text>(counter).data!;
        Future<_Server> open(WidgetTester tester) async {
          final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
          await pump(tester, s);
          await openVerified(tester);
          await tester.tap(remove(_a1));
          await _settle(tester);
          return s;
        }
        Future<void> type(WidgetTester tester, String text) async {
          await tester.enterText(noteField, text);
          await tester.pump();
        }
        String sentNote(_Server s) => (jsonDecode(s.requests.last.body) as Map<String, dynamic>)['note'] as String;

        testWidgets('the counter counts code points, «N / 300»: a letter with its mark is two, an emoji is one', (WidgetTester tester) async {
          await open(tester);
          expect(counted(tester), '0 / 300');
          await type(tester, 'بَبَ');
          expect(held(tester).runes.length, 4);
          expect(counted(tester), '4 / 300', reason: 'two letters, each with a mark: the route counts four');
          await type(tester, '\u{1F4C4}\u{1F4C4}\u{1F4C4}');
          expect(counted(tester), '3 / 300', reason: 'three emoji of two UTF-16 units each');
          await type(tester, '  abc  ');
          expect(counted(tester), '7 / 300', reason: 'what is typed, as it is typed (the field\'s stop counts the same text); the trim is the sender\'s');
          await type(tester, List<String>.filled(200, 'بَ').join());
          expect(counted(tester), '300 / 300', reason: 'the counter said 200 / 300 for a text the route cuts at 300 code points');
        });

        testWidgets('the field stops at 300 code points, between characters: 300 emoji are held whole and the 301st is not; 200 marked letters are held as 150 and the counter says 300 / 300; a family that would part is left out whole', (WidgetTester tester) async {
          await open(tester);
          final String emoji = List<String>.filled(300, '\u{1F4C4}').join();
          await type(tester, '$emoji\u{1F4C4}');
          expect(held(tester), emoji, reason: 'the field held 301 emoji, or fewer than 300');
          final String marked = List<String>.filled(150, 'بَ').join();
          await type(tester, '');                                            // a FULL field refuses what would grow it (delta LOW-2, below): each text is typed into an empty one
          await type(tester, List<String>.filled(200, 'بَ').join());
          expect(held(tester), marked, reason: 'the field held 400 code points that the route refuses (the review\'s probe: 200 letters, «200/300», and the last 50 cut in silence)');
          expect(held(tester).runes.last, 0x64E, reason: 'a letter was parted from its mark');
          await type(tester, '');
          await type(tester, '${'ب' * 298}👨‍👩‍👧');
          expect(held(tester), 'ب' * 298, reason: 'the family is five code points: it does not fit at 303, and is left out whole, not as a man and a joiner');
        });

        testWidgets('what the field holds is what is sent: 300 emoji go out as 300 code points, and 200 marked letters (the field kept 150) go out whole, ending on a mark', (WidgetTester tester) async {
          final String emoji = List<String>.filled(300, '\u{1F4C4}').join();
          _Server s = await open(tester);
          await type(tester, emoji);
          await tester.tap(find.byKey(const ValueKey<String>('verification-removal-confirm')));
          await _settle(tester);
          expect(s.said.last, 'POST /admin/verification/$_a1/removal');
          expect(sentNote(s).runes.length, 300, reason: 'the route takes 300 emoji and the app sent 150');
          expect(sentNote(s), emoji);
          await _drainToasts(tester);

          s = await open(tester);
          await type(tester, List<String>.filled(200, 'بَ').join());
          final String shown = held(tester);
          await tester.tap(find.byKey(const ValueKey<String>('verification-removal-confirm')));
          await _settle(tester);
          expect(sentNote(s), shown, reason: 'the note sent is not what the person read in the field');
          expect(<int>[sentNote(s).runes.length, sentNote(s).runes.last], <int>[300, 0x64E], reason: 'whole letters, each with its mark, and exactly 300 code points');
          await _drainToasts(tester);
        });

        // A FULL reason REFUSES a letter, as a field with a `maxLength` does and as the offer's message does (delta LOW-2). The first stop cut the NEW text to its first 300 code
        // points whatever was typed where, so a letter typed at the start of a full reason pushed its last letter out without a word, and a moderator correcting a word lost the end.
        Future<void> typeAt(WidgetTester tester, String text, int at, String letter) async {
          tester.testTextInput.updateEditingValue(TextEditingValue(
            text: text.substring(0, at) + letter + text.substring(at),
            selection: TextSelection.collapsed(offset: at + letter.length),
          ));
          await tester.pump();
        }

        testWidgets('a FULL reason refuses a typed letter and keeps all 300: typed at the start, in the middle and at the end the field holds what it held (the letter is not taken and nothing is pushed out), and the counter says 300 / 300', (WidgetTester tester) async {
          await open(tester);
          final String full = '${'ب' * 150}ا${'ب' * 149}';
          await type(tester, full);
          expect(held(tester), full, reason: 'CONTROL: the field holds the 300 it was given');
          for (final int at in <int>[0, 150, 300]) {
            await typeAt(tester, held(tester), at, 'ت');
            expect(held(tester), full, reason: 'a letter typed at $at into a full reason went in and pushed the last letter out (or was cut off the end)');
            expect(counted(tester), '300 / 300');
          }
          // A letter with a mark is two code points: refused whole, never half.
          await typeAt(tester, held(tester), 0, 'بَ');
          expect(held(tester), full, reason: 'half of a marked letter went in');
        });

        testWidgets('a full reason still takes what does not make it longer, and the room that is left is filled between characters: a letter replaced, a letter deleted and typed again, a paste past the room cut at 300 with a family left whole', (WidgetTester tester) async {
          await open(tester);
          final String full = 'ب' * 300;
          await type(tester, full);
          await typeAt(tester, held(tester).substring(1), 0, 'ا');          // the first letter is replaced by another: 300 stay 300
          expect(held(tester), 'ا${'ب' * 299}', reason: 'a replacement that leaves the length alone was refused');
          tester.testTextInput.updateEditingValue(TextEditingValue(text: 'ب' * 299, selection: const TextSelection.collapsed(offset: 299)));
          await tester.pump();
          expect(held(tester), 'ب' * 299, reason: 'a delete was refused');
          await typeAt(tester, held(tester), 299, 'ت');
          expect(held(tester), '${'ب' * 299}ت', reason: 'with room for one the letter was refused');
          await type(tester, 'ب' * 295);
          await type(tester, '${'ب' * 295}👨‍👩‍👧ب');
          expect(held(tester), '${'ب' * 295}👨‍👩‍👧', reason: 'a paste past the room is cut at 300 code points: the family (five) fits whole and the letter after it is left out');
          expect(counted(tester), '300 / 300');
          // A paste that would make a FULL field longer is refused whole, as a field with a `maxLength` refuses it (and as the offer's message does): nothing already written is pushed out.
          // The paste is one at the caret in the middle (the keyboard's own edit), which is what a paste is; the shared `CodePointLimit` has no room to give it.
          final String before = held(tester);
          await typeAt(tester, before, 150, 'ت' * 20);
          expect(held(tester), before, reason: 'a longer text pasted into a full reason took its end off');
          // A text typed OVER the whole field (select all, then paste) replaces what was there, so the shared stop gives that room back and keeps the first 300 code points of the new text
          // (the private stop this replaced refused it and left the old text: that case is one of the two where they differ here, and it is not a letter pushed out of a reason being edited; the other, a paste at the caret into a reason
          // with room, which the old stop cut at the tail, is pinned by the removal box's «(paste)» test).
          await type(tester, 'ت' * 320);
          expect(held(tester), 'ت' * 300, reason: 'a text pasted over the whole reason is cut at 300 code points');
        });
      });

      // PWR5-CPM (CP-UNITS): A5's removal reason stops in CODE POINTS with the SHARED `CodePointLimit` (its private `_ReasonLimit` is gone); its counter is its own, proved above.
      noteBoxTests('the removal reason box («سبب الإزالة»)', max: 300, counter: false, open: (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
        await pump(tester, s);
        await openVerified(tester);
        await tester.tap(remove(_a1));
        await _settle(tester);
        return find.byKey(const ValueKey<String>('verification-removal-note'));
      });

      testWidgets('THE REMOVAL: one POST to /removal with the submission read and the trimmed note and nothing else; the row leaves, the toast says the person was told, and a read that was started BEFORE the press and answers AFTER it does not bring the row back', (WidgetTester tester) async {
        final Completer<http.Response> late = Completer<http.Response>();
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])],
            verifiedPages: <FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول'), badge(_a2, name: 'مقاول ثان')]), () => late.future]);
        await pump(tester, s);
        await openVerified(tester);
        await heardPush(tester);                                    // a quiet read of the verified list, left waiting
        expect(reads(s, 'verified'), 2, reason: 'CONTROL: the read is out');
        await press(tester, _a1, reason: '  انتهت صلاحية الوثيقة  ');
        final http.Request post = s.requests.last;
        expect(<Object?>[post.method, post.url.path.replaceFirst('/api/v1', '')], <Object?>['POST', '/admin/verification/$_a1/removal']);
        expect(jsonDecode(post.body), <String, dynamic>{'submissions': 2, 'note': 'انتهت صلاحية الوثيقة'});
        expect(find.text('مقاول أول'), findsNothing);
        expect(find.text('مقاول ثان'), findsOneWidget);
        expect(find.text('تمت إزالة التوثيق وإبلاغ صاحب الحساب'), findsOneWidget);
        expect(kQueueRemoved, 'تمت إزالة التوثيق وإبلاغ صاحب الحساب');
        // The read that began before the press answers with the row still in it.
        late.complete(_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول'), badge(_a2, name: 'مقاول ثان')])());
        await _settle(tester);
        expect(find.text('مقاول أول'), findsNothing, reason: 'a read started before the press brought the removed row back');
        expect(find.text('مقاول ثان'), findsOneWidget);
        await _drainToasts(tester);
      });

      testWidgets('REFUSED REMOVALS: `not_verified` and 404 take the row away and read the list again, in the new sentence; `replaced` says so and reads again; `party` turns the row into his own; anything else keeps the row, said; a lapsed step-up leaves', (WidgetTester tester) async {
        Future<_Server> start(List<Map<String, dynamic>> rows, [List<Map<String, dynamic>>? again]) async {
          final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])],
              verifiedPages: <http.Response Function()>[_page(rows), if (again != null) _page(again)]);
          await pump(tester, s);
          await openVerified(tester);
          return s;
        }

        // not_verified: gone from the list, the sentence, and the list is asked again; the list that answers says what stands.
        var s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول'), badge(_a2, name: 'مقاول ثان')], <Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')]);
        s.removal = () => _refusal(409, 'conflict', 'not_verified');
        await press(tester, _a1);
        expect(find.text('لم يعد هذا الحساب موثّقًا — أُعيد تحميل القائمة'), findsOneWidget);
        expect(kQueueNotVerified, 'لم يعد هذا الحساب موثّقًا — أُعيد تحميل القائمة');
        expect(find.text('مقاول أول'), findsNothing);
        expect(reads(s, 'verified'), 2, reason: 'the list was not read again');
        expect(s.said.where((String l) => l.endsWith('/removal')).length, 1);
        await _drainToasts(tester);
        // 404: the same.
        s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')], <Map<String, dynamic>>[]);
        s.removal = () => _refusal(404, 'not_found');
        await press(tester, _a1);
        expect(find.text(kQueueNotVerified), findsOneWidget);
        expect(find.text('مقاول أول'), findsNothing);
        expect(reads(s, 'verified'), 2);
        await _drainToasts(tester);
        // replaced: kQueueReplaced, the list read again (not quietly: the row is what he must read again).
        s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')], <Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')]);
        s.removal = () => _refusal(409, 'conflict', 'replaced');
        await press(tester, _a1);
        expect(find.text(kQueueReplaced), findsOneWidget);
        expect(reads(s, 'verified'), 2);
        expect(find.text('مقاول أول'), findsOneWidget);
        await _drainToasts(tester);
        // party: the row stays and turns into his own, in the short form, with no removal.
        s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول'), badge(_a2, name: 'مقاول ثان')]);
        s.removal = () => _refusal(409, 'conflict', 'party');
        await press(tester, _a1);
        expect(find.byKey(const ValueKey<String>('verification-own-$_a1')), findsOneWidget);
        expect(find.text('لا يمكنك إزالة توثيق حسابك'), findsNWidgets(2), reason: 'the card\'s sentence and the toast, both the short form');
        expect(find.text(kQueueOwnRemove), findsNothing, reason: 'a promise made on a guess');
        expect(remove(_a1), findsNothing);
        expect(remove(_a2), findsOneWidget);
        await _drainToasts(tester);
        // anything else: the row stays and the removal is still offered.
        s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')]);
        s.removal = () => _refusal(500, 'internal');
        await press(tester, _a1);
        expect(find.text('تعذرت إزالة التوثيق، حاول مرة أخرى'), findsOneWidget);
        expect(find.text('مقاول أول'), findsOneWidget);
        expect(remove(_a1), findsOneWidget);
        await _drainToasts(tester);
        // the step-up lapsed: forgotten, and the page leaves.
        ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
        s = await start(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')]);
        s.removal = () => _refusal(403, 'forbidden', 'not_elevated');
        await press(tester, _a1);
        expect(ModeratorSession.instance.isElevated, isFalse);
        expect(find.byType(VerificationQueueApiPage), findsNothing);
      });

      testWidgets('HIS OWN BADGE: the sentence in the box, the long form only when the server says another moderator exists, the short form alone; NO removal button; the document still opens; the row beside it has its button', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[])],
            verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مشرف مقاول', own: true, another: true), badge(_a2, name: 'مشرف وحيد', own: true, another: false), badge(_a3, name: 'مقاول ثالث')])]);
        await pump(tester, s);
        await openVerified(tester);
        final Finder withOthers = find.byKey(const ValueKey<String>('verification-card-$_a1'));
        final Finder alone = find.byKey(const ValueKey<String>('verification-card-$_a2'));
        expect(find.descendant(of: withOthers, matching: find.text('لا يمكنك إزالة توثيق حسابك — يزيله مشرف آخر')), findsOneWidget);
        expect(find.descendant(of: alone, matching: find.text('لا يمكنك إزالة توثيق حسابك')), findsOneWidget);
        expect(<String>[kQueueOwnRemove, kQueueOwnRemoveAlone], <String>['لا يمكنك إزالة توثيق حسابك — يزيله مشرف آخر', 'لا يمكنك إزالة توثيق حسابك']);
        expect(find.text(kQueueOwn), findsNothing, reason: 'the waiting list\'s sentence is drawn on the badges');
        expect(<int>[remove(_a1).evaluate().length, remove(_a2).evaluate().length, remove(_a3).evaluate().length], <int>[0, 0, 1],
            reason: 'his own badge was offered a removal the door refuses');
        for (final Finder card in <Finder>[withOthers, alone]) {
          expect(find.descendant(of: card, matching: find.text('عرض صورة الوثيقة')), findsOneWidget, reason: 'looking at the papers decides nothing');
        }
      });

      testWidgets('READ AGAIN: a push heard on the verified tab reads the VERIFIED list (not the waiting one), quietly, the rows staying; a tab chosen while a read is out drops the answer of the tab left', (WidgetTester tester) async {
        final Completer<http.Response> slow = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[_row(_a1)])],
            verifiedPages: <FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')]), () => slow.future, _page(<Map<String, dynamic>>[badge(_a3, name: 'مقاول ثالث')])]);
        await pump(tester, s);
        await openVerified(tester);
        final int waiting = reads(s, 'pending');
        await heardPush(tester);
        expect(<int>[reads(s, 'verified'), reads(s, 'pending')], <int>[2, waiting], reason: 'the push read the waiting list while the verified one was on screen');
        expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'a quiet read drew a spinner');
        expect(find.text('مقاول ثان'), findsOneWidget, reason: 'the rows left the screen while the read was out');
        // The tab is changed while that read is still out: its answer, when it lands, belongs to a tab that is gone.
        await tester.tap(pendingTab);
        await _settle(tester);
        expect(find.text('مقاول التجربة'), findsOneWidget);
        slow.complete(_page(<Map<String, dynamic>>[badge(_a3, name: 'مقاول ثالث')])());
        await _settle(tester);
        expect(find.text('مقاول ثالث'), findsNothing, reason: 'the answer of the tab left was drawn on the tab chosen');
        expect(find.text('مقاول التجربة'), findsOneWidget);
      });

      testWidgets('A NEXT PAGE of the tab left is dropped when it lands, and does not keep the tab chosen from asking for ITS next page (the guard that stopped one walk must not stall the other)', (WidgetTester tester) async {
        final Completer<http.Response> old = Completer<http.Response>();
        final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[_row(_a1)], 'p-1'), () => old.future],
            verifiedPages: <FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[badge(_a2, name: 'مقاول ثان')], 'v-1'), _page(<Map<String, dynamic>>[badge(_a3, name: 'مقاول ثالث')])]);
        await pump(tester, s);
        expect(s.said, <String>['GET /admin/verification?status=pending&limit=20', 'GET /admin/verification?status=pending&limit=20&cursor=p-1'], reason: 'CONTROL: the waiting list\'s next page is out');
        await openVerified(tester);
        expect(find.text('مقاول ثان'), findsOneWidget);
        // The next page of the tab left lands now, with a row of its own: it belongs to a walk that is over.
        old.complete(_page(<Map<String, dynamic>>[_row(_a3, name: 'مقاول متأخر')])());
        await _settle(tester);
        expect(find.text('مقاول متأخر'), findsNothing, reason: 'the next page of the tab left was drawn on the tab chosen');
        expect(s.said.last, 'GET /admin/verification?status=verified&limit=20&cursor=v-1', reason: 'the tab chosen never asked for its own next page');
        expect(find.text('مقاول ثالث'), findsOneWidget);
      });

      testWidgets('A DECISION ON ONE TAB keeps nothing out of the other: a badge given on the waiting tab is on the verified one, and one removed there is on the waiting one when its person asks again', (WidgetTester tester) async {
        final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول')])],
            verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
        await pump(tester, s);
        await tester.tap(find.text('توثيق الحساب').first);
        await _settle(tester);
        await tester.tap(find.text('نعم، وثّق الحساب'));
        await _settle(tester);
        expect(s.said.last, 'POST /admin/verification/$_a1/decision');
        expect(find.text('مقاول أول'), findsNothing);
        await _drainToasts(tester);
        await openVerified(tester);
        expect(find.text('مقاول أول'), findsOneWidget, reason: 'the badge just given was kept off the list of badges');
        await press(tester, _a1);
        expect(s.said.last, 'POST /admin/verification/$_a1/removal');
        expect(find.text('مقاول أول'), findsNothing);
        await _drainToasts(tester);
        // The person asks again: the waiting list holds him once more.
        await tester.tap(pendingTab);
        await _settle(tester);
        expect(find.text('مقاول أول'), findsOneWidget, reason: 'a request sent again after a removal was kept off the waiting list');
      });

      // A decision takes a row off ONE list: an approval or a refusal takes a request off the WAITING list, a removal takes a badge off the VERIFIED list
      // (review MEDIUM-1). A read of the OTHER list that is out while the verdict is out must keep the row it brings, and a verdict that answers after the
      // other list is drawn must not take the row off it. The first case is the review's probe: the badge just given is drawn, not «لا توجد حسابات موثّقة».
      group('A DECISION MOVES A ROW OFF ITS OWN LIST ONLY (review MEDIUM-1)', () {
        final Map<String, FutureOr<http.Response> Function()> approvals = <String, FutureOr<http.Response> Function()>{
          'approved': () => http.Response(jsonEncode(_row(_a1, status: 'verified')), 200, headers: _json),
          'refused as gone (404)': () => _refusal(404, 'not_found'),
        };
        final Map<String, FutureOr<http.Response> Function()> removals = <String, FutureOr<http.Response> Function()>{
          'removed': () => http.Response(jsonEncode(_row(_a1, status: 'rejected')), 200, headers: _json),
          'refused as not_verified (409)': () => _refusal(409, 'conflict', 'not_verified'),
          'refused as gone (404)': () => _refusal(404, 'not_found'),
        };

        Future<void> approve(WidgetTester tester) async {
          await tester.tap(find.text('توثيق الحساب').first);
          await _settle(tester);
          await tester.tap(find.text('نعم، وثّق الحساب'));
          await _settle(tester);
        }

        for (final MapEntry<String, FutureOr<http.Response> Function()> answer in approvals.entries) {
          testWidgets('a request ${answer.key} on the waiting tab, the verified tab opened while the verdict is out, the verdict answering FIRST: the badge the verified read brings is drawn, the empty sentence is not', (WidgetTester tester) async {
            final Completer<http.Response> verdict = Completer<http.Response>(), listing = Completer<http.Response>();
            final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول')])],
                verifiedPages: <FutureOr<http.Response> Function()>[() => listing.future]);
            s.decision = () => verdict.future;
            await pump(tester, s);
            await approve(tester);
            expect(s.said.last, 'POST /admin/verification/$_a1/decision', reason: 'CONTROL: the verdict is out');
            await openVerified(tester);
            expect(reads(s, 'verified'), 1, reason: 'CONTROL: the verified read is out');
            verdict.complete(answer.value());
            await _settle(tester);
            listing.complete(_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])());
            await _settle(tester);
            expect(find.text('مقاول أول'), findsOneWidget, reason: 'the badge the verified read brought was kept off it by a decision made on the other tab');
            expect(find.text(kQueueVerifiedEmpty), findsNothing, reason: 'the page said that no badge exists, with one in the list');
            await _drainToasts(tester);
          });

          testWidgets('a request ${answer.key} on the waiting tab, the verified tab opened and DRAWN while the verdict is out, the verdict answering after: the verified list keeps its badge', (WidgetTester tester) async {
            final Completer<http.Response> verdict = Completer<http.Response>();
            final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول')])],
                verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
            s.decision = () => verdict.future;
            await pump(tester, s);
            await approve(tester);
            await openVerified(tester);
            expect(find.text('مقاول أول'), findsOneWidget, reason: 'CONTROL: the verified list is drawn with the badge, the verdict still out');
            verdict.complete(answer.value());
            await _settle(tester);
            expect(find.text('مقاول أول'), findsOneWidget, reason: 'the verdict took the row off the list it was not on');
            await _drainToasts(tester);
          });
        }

        for (final MapEntry<String, FutureOr<http.Response> Function()> answer in removals.entries) {
          testWidgets('a badge ${answer.key} on the verified tab, the waiting tab chosen while the removal is out, the removal answering FIRST: the request the waiting read brings is drawn, the empty sentence is not', (WidgetTester tester) async {
            final Completer<http.Response> removing = Completer<http.Response>(), listing = Completer<http.Response>();
            final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[]), () => listing.future],
                verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
            s.removal = () => removing.future;
            await pump(tester, s);
            await openVerified(tester);
            await press(tester, _a1);
            expect(s.said.last, 'POST /admin/verification/$_a1/removal', reason: 'CONTROL: the removal is out');
            await tester.tap(pendingTab);
            await _settle(tester);
            expect(reads(s, 'pending'), 2, reason: 'CONTROL: the waiting read is out');
            removing.complete(answer.value());
            await _settle(tester);
            // The person asked again at once: his request waits.
            listing.complete(_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول')])());
            await _settle(tester);
            expect(find.text('مقاول أول'), findsOneWidget, reason: 'the request the waiting read brought was kept off it by a decision made on the other tab');
            expect(find.text('لا توجد طلبات توثيق بانتظار المراجعة'), findsNothing, reason: 'the page said that nothing waits, with one in the list');
            await _drainToasts(tester);
          });

          // A refusal reads the list again by itself (a stale row is replaced by what stands), so only the removal that succeeded is left to this arm.
          if (answer.key == 'removed') {
            testWidgets('a badge ${answer.key} on the verified tab, the waiting tab chosen and DRAWN while the removal is out, the removal answering after: the waiting list keeps its request', (WidgetTester tester) async {
              final Completer<http.Response> removing = Completer<http.Response>();
              final _Server s = _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[]), _page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول')])],
                  verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[badge(_a1, name: 'مقاول أول')])]);
              s.removal = () => removing.future;
              await pump(tester, s);
              await openVerified(tester);
              await press(tester, _a1);
              await tester.tap(pendingTab);
              await _settle(tester);
              expect(find.text('مقاول أول'), findsOneWidget, reason: 'CONTROL: the waiting list is drawn with the request, the removal still out');
              removing.complete(answer.value());
              await _settle(tester);
              expect(find.text('مقاول أول'), findsOneWidget, reason: 'the removal took the row off the list it was not on');
              await _drainToasts(tester);
            });
          }
        }

        // The window still holds on its own list: a read of the SAME list that began before the verdict does not bring the row back.
        testWidgets('a request refused as gone (404) while the waiting list\'s quiet read is out stays out when that read lands (the window of its own list)', (WidgetTester tester) async {
          final Completer<http.Response> again = Completer<http.Response>();
          final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')]), () => again.future]);
          s.decision = () => _refusal(404, 'not_found');
          await pump(tester, s);
          ShownPageNudge.pushHeard();
          await _settle(tester);
          expect(reads(s, 'pending'), 2, reason: 'CONTROL: the quiet read is out');
          await approve(tester);
          again.complete(_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')])());
          await _settle(tester);
          expect(find.text('مقاول أول'), findsNothing, reason: 'a read started before the refusal brought the row back');
          expect(find.text('مقاول ثان'), findsOneWidget);
          await _drainToasts(tester);
        });

        // Q3 (pwR5-Q3b): the same window for «decided first» (409 state_changed). The refusal reads the list again itself; the read that was out, which
        // listed the row, is dropped (the refusal's read is the newer), and what stands now does not list it.
        testWidgets('a request refused as «decided first» (409 state_changed) while the waiting list\'s quiet read is out stays out when that read lands, and the refusal reads the list again', (WidgetTester tester) async {
          final Completer<http.Response> again = Completer<http.Response>();
          final _Server s = _Server(<FutureOr<http.Response> Function()>[
            _page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')]),
            () => again.future,
            _page(<Map<String, dynamic>>[_row(_a2, name: 'مقاول ثان')]),
          ]);
          s.decision = () => _refusal(409, 'conflict', 'state_changed');
          await pump(tester, s);
          ShownPageNudge.pushHeard();
          await _settle(tester);
          expect(reads(s, 'pending'), 2, reason: 'CONTROL: the quiet read is out');
          await approve(tester);
          expect(find.text('بُتّ في هذا الطلب قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget);
          expect(reads(s, 'pending'), 3, reason: 'the refusal read the list again');
          again.complete(_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')])());
          await _settle(tester);
          expect(find.text('مقاول أول'), findsNothing, reason: 'a read started before the refusal brought the row back');
          expect(find.text('مقاول ثان'), findsOneWidget);
          await _drainToasts(tester);
        });

        // Q3 (pwR5-Q3b), the mutant D3: the row leaves AT ONCE, not when the refusal's own read comes back; and when that read cannot be asked (one is
        // already out) it still stays out of the read that is.
        testWidgets('a request refused as «decided first» (409 state_changed) leaves at once: while the refusal\'s own read is still out, the other request is drawn and this one is not', (WidgetTester tester) async {
          final Completer<http.Response> again = Completer<http.Response>();
          final _Server s = _Server(<FutureOr<http.Response> Function()>[
            _page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')]),
            () => again.future,
          ]);
          s.decision = () => _refusal(409, 'conflict', 'state_changed');
          await pump(tester, s);
          await approve(tester);
          expect(reads(s, 'pending'), 2, reason: 'CONTROL: the refusal read the list again and that read is still out');
          expect(find.text('بُتّ في هذا الطلب قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget);
          expect(find.text('مقاول أول'), findsNothing, reason: 'the refused request stayed drawn until the read came back');
          expect(find.text('مقاول ثان'), findsOneWidget);
          again.complete(_page(<Map<String, dynamic>>[_row(_a2, name: 'مقاول ثان')])());
          await _settle(tester);
          expect(find.text('مقاول أول'), findsNothing);
          expect(find.text('مقاول ثان'), findsOneWidget);
          await _drainToasts(tester);
        });

        testWidgets('a request refused as «decided first» (409 state_changed) while the waiting list is being read afresh (the other tab and back, the verdict out meanwhile): the refusal asks for no read, and the read that is out, which began before it and lists the request, does not bring it back', (WidgetTester tester) async {
          final Completer<http.Response> verdict = Completer<http.Response>(), afresh = Completer<http.Response>();
          final _Server s = _Server(<FutureOr<http.Response> Function()>[
            _page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')]),
            () => afresh.future,
          ], verifiedPages: <http.Response Function()>[_page(<Map<String, dynamic>>[])]);
          s.decision = () => verdict.future;
          await pump(tester, s);
          await approve(tester);
          expect(s.said.last, 'POST /admin/verification/$_a1/decision', reason: 'CONTROL: the verdict is out');
          await tester.tap(verifiedTab);
          await _settle(tester);
          await tester.tap(pendingTab);
          await _settle(tester);
          expect(reads(s, 'pending'), 2, reason: 'CONTROL: the waiting list is being read afresh, the verdict still out');
          verdict.complete(_refusal(409, 'conflict', 'state_changed'));
          await _settle(tester);
          expect(reads(s, 'pending'), 2, reason: 'a read is out, so the refusal asks for none');
          afresh.complete(_page(<Map<String, dynamic>>[_row(_a1, name: 'مقاول أول'), _row(_a2, name: 'مقاول ثان')])());
          await _settle(tester);
          expect(find.text('مقاول أول'), findsNothing, reason: 'a read that began before the refusal brought the refused request back');
          expect(find.text('مقاول ثان'), findsOneWidget);
          await _drainToasts(tester);
        });
      });

      test('the sentences are the owner\'s, whole: a button, a dialog, a toast, a refusal, a tab', () {
        expect(<String>[kQueueTabPending, kQueueTabVerified, kQueueVerifiedEmpty, kQueueVerifiedLoadFailed, kQueueRemove, kQueueRemoveReason, kQueueRemoved, kQueueRemoveFailed, kQueueNotVerified,
          kQueueOwnRemove, kQueueOwnRemoveAlone], <String>[
          'بانتظار المراجعة', 'الموثّقون', 'لا توجد حسابات موثّقة حتى الآن', 'تعذر تحميل الحسابات الموثّقة — تأكد أنك مسجل بحساب مشرف', 'إزالة التوثيق',
          'سبب الإزالة (يصل لصاحب الحساب)', 'تمت إزالة التوثيق وإبلاغ صاحب الحساب', 'تعذرت إزالة التوثيق، حاول مرة أخرى', 'لم يعد هذا الحساب موثّقًا — أُعيد تحميل القائمة',
          'لا يمكنك إزالة توثيق حسابك — يزيله مشرف آخر', 'لا يمكنك إزالة توثيق حسابك']);
      });

      test('the server\'s half exists under the names the app calls: the route, its 300, the three 409 reasons, and the verified read\'s filter on the account', () {
        final String route = File('../backend/api/src/verification-admin-routes.ts').readAsStringSync();
        final String core = File('../backend/core/src/verification-admin.ts').readAsStringSync();
        expect(route, contains("app.post('/api/v1/admin/verification/:accountId/removal'"));
        expect(route, contains("note: { type: ['string', 'null'], maxLength: 300 }"));
        for (final String reason in <String>['party', 'replaced', 'not_verified']) {
          expect(route, contains("fail(reply, 409, 'conflict', { reason: '$reason' })"), reason: reason);
        }
        expect(core, contains("v.verification_status = 'verified' AND v.deleted_at IS NULL"));
        expect(File('lib/data/api/verification_queue_api.dart').readAsStringSync(), contains("'/admin/verification/\${row.accountId}/removal'"));
      });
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

    // PWR5-CPM (CP-UNITS): the refusal box counts and stops in CODE POINTS, as the route does (`note` maxLength 500, `verification-admin-routes.ts`: its literal 300 is the client's `noteMax`).
    noteBoxTests('the verification queue\'s refusal box («سبب الرفض»)', max: 500, open: (WidgetTester tester) async {
      await pump(tester, _Server(<http.Response Function()>[_page(<Map<String, dynamic>>[_row(_a1)])]));
      await tester.tap(find.text('رفض').first);
      await _settle(tester);
      return find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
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
