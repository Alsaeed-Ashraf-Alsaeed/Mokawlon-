// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The reports' queue on the API build (O2, O3): the client's requests and rows, and the page —
// what a row shows, the three tabs, the two verdicts, the refusals by code, the step-up's lapse,
// paging, a tab changed mid-read, and «عرض الحساب» by the account's id.
import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart' show AppChip;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/data/api/page.dart';
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _r1 = '01a0c1d2-0000-7000-8000-00000000e001';
const String _r2 = '01a0c1d2-0000-7000-8000-00000000e002';
const String _reported = '01a0c1d2-0000-7000-8000-00000000b050';

// Declared in backend/etl/fixtures/known-numbers.txt. O2 no longer sends a phone (pathwalk round 5, item 43), so these two are only what an OLDER
// server's row still carries: every row below keeps the two legacy keys, so each card test also proves the app draws none of it. `_reportedPhone`
// is also the profile's own address in the «عرض الحساب» test.
const String _reportedPhone = '+966552160050', _reporterPhone = '+966552160053';
// The two names differ, so a card that draws the wrong side's name is not the same text.
const String _reporterName = 'مبلّغ التجربة', _reportedName = 'مقاول التجربة';

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// O2's row (report-routes.ts's REPORT), every field it requires.
Map<String, dynamic> _row(String id,
        {String status = 'pending', String details = 'يطلب تحويل المبلغ خارج المنصة', int open = 1, String? reportedId = _reported,
        Object? reporterName = _reporterName, String reportedName = _reportedName, bool withLegacyPhones = true, String note = '', String filedAt = '2026-11-01T10:00:00.000Z',
        Object heldPhotos = const <String>[], bool routed = false, bool inConflict = false, bool decidedInConflict = false, bool party = false}) =>
    <String, dynamic>{
      'id': id, 'kind': 'chatMessage', 'kindLabel': 'محادثة', 'reason': 'scam', 'reasonLabel': 'محاولة نصب أو احتيال',
      'details': details, 'contentId': null, 'contentKey': 'm-1', 'contentSummary': 'حوّل العربون على هذا الحساب',
      'filedAt': filedAt, 'status': status, 'resolvedBy': status == 'pending' ? null : 'mod',
      'resolvedAt': status == 'pending' ? null : '2026-11-01T12:00:00.000Z', 'resolutionNote': note, 'tookDown': false,
      'tookDownAt': null, 'reporterId': reporterName == null ? null : '01a0c1d2-0000-7000-8000-00000000b053',
      'reporterName': reporterName, 'reportedId': reportedId,
      'reportedName': reportedId == null ? null : reportedName, 'openAgainstReported': open, 'takedownAvailable': false,
      // What an older server still sent: never read (the card tests below look for these digits on every card).
      if (withLegacyPhones) ...<String, dynamic>{'reporterPhone': _reporterPhone, 'reportedPhone': reportedId == null ? null : _reportedPhone},
      'heldPhotos': heldPhotos, 'routed': routed, 'inConflict': inConflict, 'decidedInConflict': decidedInConflict, 'party': party,
    };

class _Server {
  _Server(List<Map<String, dynamic>> rows) : rows = _items(rows);

  /// O2's answer to each read, by its request.
  FutureOr<http.Response> Function(http.Request) rows;
  FutureOr<http.Response> Function() decision = () => http.Response(jsonEncode(<String, dynamic>{'report': <String, dynamic>{}}), 200, headers: _json);
  final List<String> said = <String>[];
  final List<http.Request> requests = <http.Request>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      requests.add(req);
      if (path.endsWith('/resolve')) return decision();
      return rows(req);
    }),
  );
  late final ReportQueueApi api = ReportQueueApi(client);
}

FutureOr<http.Response> Function(http.Request) _items(List<Map<String, dynamic>> rows, {String? next}) =>
    (http.Request _) => http.Response(jsonEncode(<String, dynamic>{'items': rows, 'nextCursor': next}), 200, headers: _json);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// «صرف النظر» on [button], and the question it asks answered «تأكيد صرف النظر» (E3): the press then reaches the server, as one tap did
/// before. A press that asks nothing (a disabled button) is left as it is.
Future<void> _dismiss(WidgetTester tester, Finder button) async {
  await tester.tap(button);
  await _settle(tester);
  final Finder yes = find.text(kReportDismissYes);
  if (yes.evaluate().isNotEmpty) {
    await tester.tap(yes);
    await _settle(tester);
  }
}

const String _read = 'GET /admin/reports?status=pending&limit=20';

/// A review store that addresses nobody: these tests are about the queue.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The moderator, whose profile reads (C2) answer [profile] and are recorded by address.
class _Moderator extends UsersCubit {
  _Moderator() : super() {
    contractorReviews = _NoHire();
  }
  Future<UserModel?> Function(String address) profile = (String _) async => null;
  final List<String> asked = <String>[];
  @override
  Future<UserModel?> loadProfile(String address) {
    asked.add(address);
    return profile(address);
  }

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage.end;
}

/// One state of a report card's parties line (pathwalk round 5, item 43), and the line it must draw: empty when the card draws none.
class _CardState {
  const _CardState(this.label, this.row, this.line);
  final String label;
  final Map<String, dynamic> row;
  final List<String> line;
}

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('ReportQueueApi', () {
    test('O2: a tab of twenty as the moderator, newest first, each row by the labels O2 gives; the next page by its cursor', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => req.url.queryParameters['cursor'] == null
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r1, open: 3), _row(_r2, reportedId: null, reporterName: null, open: 0)], 'nextCursor': 'next-1'}), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'items': <Object>[], 'nextCursor': null}), 200, headers: _json);
      final ReportQueuePage page = await s.api.page(ReportStatus.pending);
      final ReportQueuePage last = await s.api.page(ReportStatus.pending, cursor: 'next-1');
      expect(s.said, <String>[_read, '$_read&cursor=next-1']);
      expect(s.requests.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
      expect(<Object?>[page.nextCursor, last.nextCursor, last.rows.length], <Object?>['next-1', null, 0]);
      final QueuedReport a = page.rows.first;
      expect(<Object>[a.id, a.kindLabel, a.reasonLabel, a.details, a.contentSummary, a.filedAt, a.status, a.reporterName!, a.reportedId, a.reportedName],
          <Object>[_r1, 'محادثة', 'محاولة نصب أو احتيال', 'يطلب تحويل المبلغ خارج المنصة', 'حوّل العربون على هذا الحساب',
            DateTime.utc(2026, 11, 1, 10), ReportStatus.pending, _reporterName, _reported, _reportedName]);
      final QueuedReport b = page.rows.last;
      expect(<Object?>[b.reportedId, b.reportedName, b.reporterName], <Object?>['', '', null],
          reason: 'a report against no account, filed by a guest, is no one on either side — not an error; a guest has NO name, which is not a blank one');
    });

    test('item 43: the reporter\'s name is read as a string, trimmed and kept when blank; a missing, null or wrong-typed one is NO name (a guest), which is not a blank one; an older server\'s phone keys are not read', () {
      QueuedReport read(Object? name, {bool has = true}) =>
          QueuedReport.fromJson(<String, dynamic>{..._row(_r1)..remove('reporterName'), if (has) 'reporterName': name});
      expect(read('  مبلّغ التجربة  ').reporterName, _reporterName, reason: 'trimmed');
      expect(read('').reporterName, '', reason: 'a blank name is a name: the card says «بدون اسم»');
      expect(read('   ').reporterName, '', reason: 'spaces only is blank');
      for (final Object? v in <Object?>[null, 7, true, <Object?>[], <String, Object?>{}]) {
        expect(read(v).reporterName, isNull, reason: '$v');
      }
      expect(read(null, has: false).reporterName, isNull, reason: 'a server that never sends the key (an older one) names no reporter');
      // The legacy keys are in every `_row`, and the row reads the same with and without them (the model has no field for a phone).
      final QueuedReport old = QueuedReport.fromJson(_row(_r1));
      final QueuedReport bare = QueuedReport.fromJson(_row(_r1, withLegacyPhones: false));
      expect(<Object?>[old.reporterName, old.reportedName, old.reportedId], <Object?>[_reporterName, _reportedName, _reported]);
      expect(<Object?>[bare.reporterName, bare.reportedName, bare.reportedId], <Object?>[_reporterName, _reportedName, _reported]);
    });

    test('O2: each tab by its status, and «others open» counts the OTHER pending reports — a pending row counts itself in O2\'s number, a closed one does not', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => http.Response(jsonEncode(<String, dynamic>{'items': <Object>[
            _row(_r1, status: req.url.queryParameters['status']!, open: 2), _row(_r2, status: req.url.queryParameters['status']!, open: 0),
          ]}), 200, headers: _json);
      final List<List<int>> others = <List<int>>[
        for (final ReportStatus tab in ReportStatus.values)
          <int>[for (final QueuedReport r in (await s.api.page(tab)).rows) r.othersOpen],
      ];
      expect(s.said, <String>[_read, 'GET /admin/reports?status=resolved&limit=20', 'GET /admin/reports?status=dismissed&limit=20']);
      expect(others, <List<int>>[<int>[1, 0], <int>[2, 0], <int>[2, 0]]);
    });

    test('REPORT-HOLD: O2\'s heldPhotos — the addresses in O2\'s order, the blank and the malformed left out, at most ten; none on a closed row even if a stale read carried some; a missing field is none; a count kept after a verdict keeps them', () {
      List<String> held(Map<String, dynamic> row) => QueuedReport.fromJson(row).heldPhotos;
      final List<String> eleven = <String>[for (int i = 0; i < 11; i++) 'https://img.mokawlon.test/p$i.webp'];
      expect(held(_row(_r1, heldPhotos: <Object?>['https://img.mokawlon.test/b.webp', '', '  ', null, 7, 'https://img.mokawlon.test/a.webp'])),
          <String>['https://img.mokawlon.test/b.webp', 'https://img.mokawlon.test/a.webp']);
      expect(held(_row(_r1, heldPhotos: eleven)), eleven.take(10).toList());
      for (final String closed in <String>['resolved', 'dismissed']) {
        expect(held(_row(_r1, status: closed, heldPhotos: eleven)), isEmpty, reason: closed);
      }
      expect(held(_row(_r1)..remove('heldPhotos')), isEmpty);
      expect(held(_row(_r1, heldPhotos: 'https://img.mokawlon.test/a.webp')), isEmpty);
      final QueuedReport kept = QueuedReport.fromJson(_row(_r1, open: 3, heldPhotos: eleven.take(2).toList())).oneFewerOpen();
      expect(<Object>[kept.othersOpen, kept.heldPhotos], <Object>[1, eleven.take(2).toList()]);
    });

    test('0399: routed is read as true only when it is true — a missing field (an older server), null, a string, a number and false are all false; kept when the count is lowered; marking a row routed changes nothing else', () async {
      final Map<String, dynamic> missing = _row(_r1)..remove('routed');
      expect(QueuedReport.fromJson(missing).routed, isFalse, reason: 'an older server never says it: the buttons stay');
      for (final Object? v in <Object?>[null, 'true', 1, 0, false, <Object?>[]]) {
        expect(QueuedReport.fromJson(<String, dynamic>{..._row(_r1), 'routed': v}).routed, isFalse, reason: '$v');
      }
      final QueuedReport routed = QueuedReport.fromJson(_row(_r1, routed: true, open: 3));
      expect(routed.routed, isTrue);
      expect(<Object>[routed.oneFewerOpen().routed, routed.oneFewerOpen().othersOpen], <Object>[true, 1],
          reason: 'lowering the count dropped the flag, or did not lower the count');
      final QueuedReport plain = QueuedReport.fromJson(_row(_r1, open: 3, heldPhotos: <String>['https://x/y.webp']));
      final QueuedReport marked = plain.asRouted();
      expect(marked.routed, isTrue);
      expect(<Object?>[marked.id, marked.othersOpen, marked.reportedId, marked.reportedName, marked.reporterName, marked.heldPhotos, marked.status, marked.details],
          <Object?>[plain.id, plain.othersOpen, plain.reportedId, plain.reportedName, plain.reporterName, plain.heldPhotos, plain.status, plain.details],
          reason: 'marking a row routed changed another field');
      expect(plain.routed, isFalse, reason: 'the original is not changed in place');
    });

    test('0399: the key the app reads is the one the server writes — core\'s QueuedReport and its row(), and the route\'s response schema, where a field must be REQUIRED or the route strips it', () {
      final String core = File('../backend/core/src/reports-admin.ts').readAsStringSync();
      final String route = File('../backend/api/src/report-routes.ts').readAsStringSync();
      expect(core, contains('routed: boolean;'));
      expect(core, contains('routed: routed.has(String(r.id)),'));
      expect(core, contains('reports_routed_away(\$1::uuid[])'));
      expect(route, contains("routed: { type: 'boolean' }"));
      expect(RegExp(r"required: \[[^\]]*'routed'[^\]]*\]").hasMatch(route), isTrue, reason: 'a response schema strips what it does not require');
      expect(File('lib/data/api/report_queue_api.dart').readAsStringSync(), contains("routed: j['routed'] == true || j['party'] == true,"));
    });

    test('0519: inConflict and decidedInConflict are true only when true (a missing field is an older server: false); routed AND inConflict is read as routed; a press refused as routed clears the warning and nothing else', () {
      for (final String key in <String>['inConflict', 'decidedInConflict']) {
        expect(QueuedReport.fromJson(_row(_r1)..remove(key)).inConflict, isFalse, reason: 'missing $key');
        expect(QueuedReport.fromJson(_row(_r1)..remove(key)).decidedInConflict, isFalse, reason: 'missing $key');
        for (final Object? v in <Object?>[null, 'true', 1, 0, false, <Object?>[]]) {
          final QueuedReport r = QueuedReport.fromJson(<String, dynamic>{..._row(_r1), key: v});
          expect(<bool>[r.inConflict, r.decidedInConflict], <bool>[false, false], reason: '$key: $v');
        }
      }
      final QueuedReport tied = QueuedReport.fromJson(_row(_r1, inConflict: true, decidedInConflict: true, open: 3));
      expect(<bool>[tied.inConflict, tied.decidedInConflict, tied.routed], <bool>[true, true, false]);
      expect(<bool>[tied.oneFewerOpen().inConflict, tied.oneFewerOpen().decidedInConflict], <bool>[true, true],
          reason: 'lowering the count dropped a flag');
      // Never both: a server that says routed and inConflict is read as routed, the card that offers no verdict.
      final QueuedReport both = QueuedReport.fromJson(_row(_r1, routed: true, inConflict: true));
      expect(<bool>[both.routed, both.inConflict], <bool>[true, false]);
      // A press refused as routed means a free moderator exists now: the warning that none did is gone, and the record stays as it was.
      final QueuedReport refused = tied.asRouted();
      expect(<Object>[refused.routed, refused.inConflict, refused.decidedInConflict, refused.id, refused.othersOpen],
          <Object>[true, false, true, tied.id, tied.othersOpen]);
      expect(tied.inConflict, isTrue, reason: 'the original is not changed in place');
    });

    test('0519: party is true only when true; it is always routed (the door refuses a party), never an in-conflict warning; a press refused as a party\'s turns a row into one, keeping the rest', () {
      expect(QueuedReport.fromJson(_row(_r1)..remove('party')).party, isFalse, reason: 'an older server never says it');
      for (final Object? v in <Object?>[null, 'true', 1, 0, false, <Object?>[]]) {
        expect(QueuedReport.fromJson(<String, dynamic>{..._row(_r1), 'party': v}).party, isFalse, reason: '$v');
      }
      final QueuedReport party = QueuedReport.fromJson(_row(_r1, party: true, routed: true, open: 3));
      expect(<bool>[party.party, party.routed, party.inConflict], <bool>[true, true, false]);
      expect(party.oneFewerOpen().party, isTrue, reason: 'lowering the count dropped the flag');
      // Never trust a server that says party without routed: the door refuses a party, so the card draws no verdicts.
      expect(QueuedReport.fromJson(_row(_r1, party: true)).routed, isTrue);
      // And a server that says in-conflict beside party is read as the party.
      expect(QueuedReport.fromJson(_row(_r1, party: true, routed: true, inConflict: true)).inConflict, isFalse);
      final QueuedReport plain = QueuedReport.fromJson(_row(_r1, open: 3, inConflict: true));
      final QueuedReport marked = plain.asParty();
      expect(<Object>[marked.party, marked.routed, marked.inConflict, marked.id, marked.othersOpen], <Object>[true, true, false, plain.id, plain.othersOpen]);
      expect(plain.party, isFalse, reason: 'the original is not changed in place');
    });

    test('0519: the keys the app reads are the ones the server writes — core\'s row(), its two reads, and the route\'s response schema, where a field must be REQUIRED or the route strips it', () {
      final String core = File('../backend/core/src/reports-admin.ts').readAsStringSync();
      final String route = File('../backend/api/src/report-routes.ts').readAsStringSync();
      final String app = File('lib/data/api/report_queue_api.dart').readAsStringSync();
      expect(core, contains('inConflict: boolean;'));
      expect(core, contains('decidedInConflict: boolean;'));
      expect(core, contains('party: boolean;'));
      expect(core, contains('party: party.has(String(r.id)),'));
      expect(core, contains('reports_party_to(\$1::uuid[])'));
      expect(core, contains('inConflict: despite.has(String(r.id)),'));
      expect(core, contains('decidedInConflict: r.decided_in_conflict === true,'));
      expect(core, contains('reports_decidable_despite_tie(\$1::uuid[])'));
      expect(route, contains("inConflict: { type: 'boolean' }, decidedInConflict: { type: 'boolean' }"));
      expect(route, contains("party: { type: 'boolean' },"));
      expect(route, contains("if (out.code === 'report_party') return fail(reply, 409, 'conflict', { reason: 'party' });"));
      for (final String key in <String>['inConflict', 'decidedInConflict', 'party']) {
        expect(RegExp("required: \\[[^\\]]*'$key'[^\\]]*\\]").hasMatch(route), isTrue, reason: 'a response schema strips what it does not require: $key');
      }
      expect(app, contains("j['inConflict'] == true && j['routed'] != true"));
      expect(app, contains("decidedInConflict: j['decidedInConflict'] == true,"));
    });

    test('item 43: the server writes the reporter\'s NAME and neither phone — core\'s row(), its COLUMNS and the route\'s schema (reporterName REQUIRED, or the route strips it) — and the app reads the name and no phone', () {
      final String core = File('../backend/core/src/reports-admin.ts').readAsStringSync();
      final String route = File('../backend/api/src/report-routes.ts').readAsStringSync();
      final String app = File('lib/data/api/report_queue_api.dart').readAsStringSync();
      final String page = File('lib/ui/pages/report_queue_api_page.dart').readAsStringSync();
      expect(core, contains('reporterName: string | null;'));
      expect(core, contains('reporterName: strOrNull(r.reporter_name)'));
      expect(core, contains('w.name AS reporter_name'));
      expect(core, contains('LEFT JOIN accounts w ON w.id = q.reporter_id'));
      expect(route, contains("reporterName: { type: ['string', 'null'] }"));
      expect(RegExp("required: \\[[^\\]]*'reporterName'[^\\]]*\\]").hasMatch(route), isTrue, reason: 'a response schema strips what it does not require');
      for (final MapEntry<String, String> file in <String, String>{'core': core, 'route': route, 'app client': app, 'app card': page}.entries) {
        expect(RegExp(r'reporterPhone|reportedPhone|reporter_phone|reported_phone').hasMatch(file.value), isFalse, reason: '${file.key} still names a phone of a party');
      }
      expect(app, contains("reporterName: j['reporterName'] is String ? (j['reporterName'] as String).trim() : null,"));
    });

    test('O3: the verdict and the note — trimmed, cut between characters within the route\'s 300 CODE POINTS, none when empty; no takedown is asked', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      await s.api.decide(_r1, resolved: true, seen: 'pending', note: '  تم حذف الرسالة  ');
      await s.api.decide(_r1, resolved: false, seen: 'pending');
      await s.api.decide(_r1, resolved: true, seen: 'pending', note: '😀' * 301);
      await s.api.decide(_r1, resolved: true, seen: 'pending', note: '   ');
      expect(s.said, List<String>.filled(4, 'POST /admin/reports/$_r1/resolve'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      // Q3: the report's status as the card drew it, and NO `takedown` beside it (the page asks none; the server's `same` counts it since 0536: Q3-a head review N-1).
      expect(bodies[0], <String, dynamic>{'status': 'resolved', 'note': 'تم حذف الرسالة', 'seenStatus': 'pending'});
      expect(bodies[1], <String, dynamic>{'status': 'dismissed', 'note': null, 'seenStatus': 'pending'});
      expect((bodies[2]! as Map<String, dynamic>)['note'], '😀' * 300, reason: 'each emoji is one code point, which is what the route counts: the 301st crosses 300, and the cut in UTF-16 units sent only 150');
      expect(bodies[3], <String, dynamic>{'status': 'resolved', 'note': null, 'seenStatus': 'pending'});
      expect(<bool>[for (final Object? b in bodies) (b! as Map<String, dynamic>).containsKey('takedown')], <bool>[false, false, false, false]);
      expect(s.requests.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
    });

    test('a refusal is the API\'s code, for the page to read: 404 not_found, 409 conflict routed, 403 forbidden', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.decision = () => _refusal(404, 'not_found');
      await expectLater(s.api.decide(_r1, resolved: true, seen: 'pending'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
      s.decision = () => _refusal(409, 'conflict', 'routed');
      await expectLater(s.api.decide(_r1, resolved: true, seen: 'pending'),
          throwsA(isA<ApiException>().having((ApiException e) => '${e.code} ${e.reason}', 'code', 'conflict routed')));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await expectLater(s.api.decide(_r1, resolved: true, seen: 'pending'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'forbidden')));
    });
  });

  group('the page', () {
    Future<_Moderator> pump(WidgetTester tester, _Server s) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final _Moderator users = _Moderator();
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            key: UniqueKey(),
            home: BlocProvider<UsersCubit>.value(
              value: users,
              child: Builder(
                builder: (BuildContext context) => Scaffold(
                  body: Center(
                    child: TextButton(
                      onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                          builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: ReportQueueApiPage(queue: s.api)))),
                      child: const Text('افتح القائمة'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
      return users;
    }

    testWidgets('A ROW: the kind and reason by O2\'s labels, the reporter\'s words, the reported words, both parties, the others open against the account, and the two verdicts; three tabs and no «الكل»', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, open: 3)]);
      await pump(tester, s);
      expect(s.said, <String>[_read]);
      expect(find.text('البلاغات'), findsOneWidget);
      for (final String text in <String>['محادثة', 'محاولة نصب أو احتيال', 'يطلب تحويل المبلغ خارج المنصة', 'حوّل العربون على هذا الحساب',
        'المُبلَّغ عنه: $_reportedName  ·  المُبلِّغ: $_reporterName', '$kReportQueueOthersOpen 2', 'عرض الحساب', 'صرف النظر']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      // «تمت المعالجة» is both the button and the closed tab.
      expect(find.widgetWithText(ElevatedButton, 'تمت المعالجة'), findsOneWidget);
      // The tabs scroll sideways: the last may be past the edge.
      expect(<String>[for (final ChoiceChip c in tester.widgetList<ChoiceChip>(find.byType(ChoiceChip, skipOffstage: false))) (c.label as Text).data!],
          <String>['بانتظار المراجعة', 'تمت المعالجة', 'لا يستدعي إجراء']);
      expect(find.text('الكل'), findsNothing, reason: 'O2 serves one status at a time');
      expect(find.widgetWithText(AppChip, 'بانتظار المراجعة'), findsNothing, reason: 'a waiting row names no verdict');
      expect(find.text('تحميل المزيد'), findsNothing, reason: 'O2 named no next page');
    });

    // Item 43: the card names each party by NAME; a phone is on no card. Every row carries the two legacy phone keys (an older server's), so each
    // state also proves they are not read; the two names differ, so a card that draws the wrong side's name is not the same text. One card to a
    // page: the list is lazy, and an absence read below its build line passes either way.
    const String parted = 'المُبلَّغ عنه: $_reportedName  ·  المُبلِّغ: $_reporterName';
    final List<_CardState> cardStates = <_CardState>[
      _CardState('both named', _row(_r1), <String>[parted]),
      _CardState('a reporter whose name is blank: «بدون اسم», never an empty label', _row(_r1, reporterName: ''),
          <String>['المُبلَّغ عنه: $_reportedName  ·  المُبلِّغ: $kReportQueueNoName']),
      _CardState('a reporter whose name is only spaces reads as blank', _row(_r1, reporterName: '   '),
          <String>['المُبلَّغ عنه: $_reportedName  ·  المُبلِّغ: $kReportQueueNoName']),
      _CardState('a guest reporter (no name at all): no reporter part', _row(_r1, reporterName: null), <String>['المُبلَّغ عنه: $_reportedName']),
      _CardState('a reporter\'s name of the wrong type is no name: no reporter part', _row(_r1, reporterName: 7), <String>['المُبلَّغ عنه: $_reportedName']),
      _CardState('a deleted reporter keeps the stored name, with no suffix (the wire is the same as any other account\'s)', _row(_r1, reporterName: 'مبلّغ سابق'),
          <String>['المُبلَّغ عنه: $_reportedName  ·  المُبلِّغ: مبلّغ سابق']),
      _CardState('a reported party whose name is blank: «بدون اسم»', _row(_r1, reportedName: ''),
          <String>['المُبلَّغ عنه: $kReportQueueNoName  ·  المُبلِّغ: $_reporterName']),
      _CardState('a report against no account: the reporter alone', _row(_r1, reportedId: null), <String>['المُبلِّغ: $_reporterName']),
      _CardState('a guest against no account: no parties line at all', _row(_r1, reportedId: null, reporterName: null), <String>[]),
    ];
    for (final String tab in <String>['pending', 'resolved']) {
      for (final _CardState state in cardStates) {
        testWidgets('item 43, ${tab == 'pending' ? 'waiting' : 'closed'} tab: ${state.label}', (WidgetTester tester) async {
          final Map<String, dynamic> row = <String, dynamic>{...state.row, 'status': tab, 'resolvedBy': tab == 'pending' ? null : 'mod',
            'resolvedAt': tab == 'pending' ? null : '2026-11-01T12:00:00.000Z'};
          await pump(tester, _Server(<Map<String, dynamic>>[row]));
          if (tab != 'pending') {
            await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
            await _settle(tester);
          }
          expect(find.byKey(const ValueKey<String>('report-card-$_r1')), findsOneWidget, reason: 'the card is drawn, so what is absent below is absent from a drawn card');
          final Finder inCard = find.descendant(of: find.byKey(const ValueKey<String>('report-card-$_r1')), matching: find.byType(Text));
          final List<String> line = <String>[
            for (final Text t in tester.widgetList<Text>(inCard))
              if (t.data != null && (t.data!.contains('المُبلَّغ عنه:') || t.data!.contains('المُبلِّغ:'))) t.data!,
          ];
          expect(line, state.line);
          // No phone, in any form, in any text on the page: a digit run, a «+», or the legacy keys' own digits.
          final List<String> every = <String>[for (final Text t in tester.widgetList<Text>(find.byType(Text, skipOffstage: false))) if (t.data != null) t.data!];
          for (final String text in every) {
            expect(RegExp(r'[0-9\u0660-\u0669]{7,}').hasMatch(text), isFalse, reason: 'a digit run on the card: $text');
            expect(text.contains('+966') || text.contains('552160050') || text.contains('552160053'), isFalse, reason: text);
          }
        });
      }
    }

    testWidgets('REPORT-HOLD: an open row\'s held pictures under the site\'s heading, one 96 thumbnail each, below the reported words and above «المُبلَّغ عنه:»; a row with none, and a closed row, draw no heading', (WidgetTester tester) async {
      const List<String> two = <String>['https://img.mokawlon.test/b.webp', 'https://img.mokawlon.test/a.webp'];
      await pump(tester, _Server(<Map<String, dynamic>>[
        _row(_r1, heldPhotos: two),
        _row(_r2, open: 0, heldPhotos: const <String>[]),
      ]));
      expect(find.text(kReportQueueHeldPhotos), findsOneWidget);
      final Finder strip = find.byKey(const ValueKey<String>('report-held-photos-$_r1'));
      expect(<String>[for (final RemoteImage i in tester.widgetList<RemoteImage>(find.descendant(of: strip, matching: find.byType(RemoteImage)))) i.url], two);
      expect(find.byKey(const ValueKey<String>('report-held-photos-$_r2')), findsNothing);
      expect(tester.getSize(find.descendant(of: strip, matching: find.byType(RemoteImage)).first).width,
          moreOrLessEquals(tester.getSize(strip).height));
      final double summary = tester.getTopLeft(find.text('حوّل العربون على هذا الحساب').first).dy;
      final double heading = tester.getTopLeft(find.text(kReportQueueHeldPhotos)).dy;
      final double parties = tester.getTopLeft(find.textContaining('المُبلَّغ عنه:').first).dy;
      expect(<bool>[summary < heading, heading < tester.getTopLeft(strip).dy, tester.getBottomLeft(strip).dy < parties], <bool>[true, true, true]);
    });

    testWidgets('REPORT-HOLD: a closed row draws no held pictures even if the read carried some', (WidgetTester tester) async {
      await pump(tester, _Server(<Map<String, dynamic>>[_row(_r1, status: 'resolved', heldPhotos: const <String>['https://img.mokawlon.test/a.webp'])]));
      expect(find.text('حوّل العربون على هذا الحساب'), findsOneWidget, reason: 'the row is drawn');
      expect(<int>[find.text(kReportQueueHeldPhotos).evaluate().length, find.byType(RemoteImage).evaluate().length], <int>[0, 0]);
    });

    testWidgets('A ROW with no other report open, against no account, by a guest, reopened with an old note: no count, no «عرض الحساب», no reporter, and no verdict', (WidgetTester tester) async {
      await pump(tester, _Server(<Map<String, dynamic>>[_row(_r1, open: 1, reportedId: null, reporterName: null, note: 'قرار سابق')]));
      expect(find.textContaining('القرار:'), findsNothing, reason: 'a waiting row shows no verdict');
      expect(<int>[
        find.textContaining(kReportQueueOthersOpen).evaluate().length,
        find.text('عرض الحساب').evaluate().length,
        find.textContaining('المُبلِّغ').evaluate().length,
      ], <int>[0, 0, 0]);
      expect(find.textContaining('المُبلَّغ عنه'), findsNothing, reason: 'a report against no account names no reported party (rev22, R-5)');
    });

    testWidgets('A CLOSED ROW\'S AGE at its longest, «منذ 11 يومًا» and «منذ 11 شهرًا», beside both chips stays inside the card: the age grows with the report, and from 3 Nov a row filed on 1 Nov pushed past the edge', (WidgetTester tester) async {
      for (final MapEntry<int, String> age in <int, String>{11: 'منذ 11 يومًا', 330: 'منذ 11 شهرًا'}.entries) {
        // Filed against the clock the page reads, so the age is the same on any day the suite runs.
        final String filed = DateTime.now().toUtc().subtract(Duration(days: age.key, hours: 1)).toIso8601String();
        final _Server s = _Server(<Map<String, dynamic>>[]);
        s.rows = (http.Request req) => http.Response(jsonEncode(<String, dynamic>{'items': <Object>[
              if (req.url.queryParameters['status'] == 'resolved') _row(_r1, status: 'resolved', filedAt: filed)]}), 200, headers: _json);
        await tester.pumpWidget(const SizedBox());
        await pump(tester, s);
        await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
        await _settle(tester);
        expect(find.widgetWithText(AppChip, 'تمت المعالجة'), findsOneWidget, reason: '${age.value}: the row has both chips');
        expect(find.text(age.value), findsOneWidget, reason: age.value);
        expect(tester.takeException(), isNull, reason: '${age.value}: the row overflowed');
      }
    });

    testWidgets('THE TABS: each reads its own status; a closed row shows its verdict and its note, and no buttons; and the empties\' words', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) {
        final String status = req.url.queryParameters['status']!;
        return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[if (status == 'resolved') _row(_r1, status: status, note: 'حُذفت الرسالة')]}), 200, headers: _json);
      };
      await pump(tester, s);
      expect(find.text('لا توجد بلاغات بانتظار المراجعة'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/reports?status=resolved&limit=20');
      expect(find.text('القرار: حُذفت الرسالة'), findsOneWidget);
      expect(<int>[find.widgetWithText(ElevatedButton, 'تمت المعالجة').evaluate().length, find.text('صرف النظر').evaluate().length], <int>[0, 0]);
      expect(find.widgetWithText(AppChip, 'تمت المعالجة'), findsOneWidget, reason: 'a closed row names its verdict');
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'لا يستدعي إجراء', skipOffstage: false));
      await _settle(tester);
      await tester.tap(find.widgetWithText(ChoiceChip, 'لا يستدعي إجراء'));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/reports?status=dismissed&limit=20');
      expect(find.text('لا توجد بلاغات هنا'), findsOneWidget);
    });

    testWidgets('A TAB CHANGED MID-READ: the old tab\'s answer, arriving last, is dropped', (WidgetTester tester) async {
      final Completer<http.Response> slow = Completer<http.Response>();
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => req.url.queryParameters['status'] == 'pending'
          ? slow.future
          : Future<http.Response>.value(
              http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r2, status: 'resolved', details: 'بلاغ مغلق')]}), 200, headers: _json));
      await pump(tester, s);
      await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
      await _settle(tester);
      slow.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r1, details: 'بلاغ معلق')]}), 200, headers: _json));
      await _settle(tester);
      expect(<int>[find.text('بلاغ مغلق').evaluate().length, find.text('بلاغ معلق').evaluate().length], <int>[1, 0]);
    });

    testWidgets('RESOLVED: the note is asked for; a cancelled dialog sends nothing; the note sent is the one typed; the row leaves; «تم إغلاق البلاغ»', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1), _row(_r2, details: 'بلاغ ثان')]);
      await pump(tester, s);
      await tester.tap(find.widgetWithText(ElevatedButton, 'تمت المعالجة').first);
      await _settle(tester);
      expect(find.text('ما الذي تم عمله؟'), findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled resolution sent a verdict');
      await tester.tap(find.widgetWithText(ElevatedButton, 'تمت المعالجة').first);
      await _settle(tester);
      await tester.enterText(find.byType(TextField), ' تم حذف الرسالة ');
      await tester.tap(find.text('إغلاق البلاغ'));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/reports/$_r1/resolve');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'resolved', 'note': 'تم حذف الرسالة', 'seenStatus': 'pending'});
      expect(<int>[find.text('يطلب تحويل المبلغ خارج المنصة').evaluate().length, find.text('بلاغ ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم إغلاق البلاغ'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('DISMISSED (E3): «صرف النظر» asks first and says what it does; «إلغاء» sends nothing; confirmed with no reason it sends none; the row leaves; «تم صرف البلاغ»', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1)]);
      await pump(tester, s);
      await tester.tap(find.text('صرف النظر'));
      await _settle(tester);
      expect(<int>[
        find.text('صرف النظر عن البلاغ؟').evaluate().length,
        find.text('سيُغلق البلاغ دون أي إجراء على المحتوى، ويُبلَّغ مقدمه بأن فريق مقاولون راجعه.').evaluate().length,
        find.text('السبب (اختياري)، يقرؤه المشرفون فقط').evaluate().length,
        find.text('تأكيد صرف النظر').evaluate().length,
        find.text('ما الذي تم عمله؟').evaluate().length,
      ], <int>[1, 1, 1, 1, 0], reason: 'the dismissal did not ask, or asked in the resolution\'s words');
      expect(s.said, <String>[_read], reason: 'one tap on «صرف النظر» sent a verdict before the question was answered');
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled dismissal sent a verdict');
      expect(find.text('يطلب تحويل المبلغ خارج المنصة'), findsOneWidget, reason: 'a cancelled dismissal took the row away');
      await _dismiss(tester, find.text('صرف النظر'));
      expect(s.said.last, 'POST /admin/reports/$_r1/resolve');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'dismissed', 'note': null, 'seenStatus': 'pending'});
      expect(find.text('يطلب تحويل المبلغ خارج المنصة'), findsNothing);
      expect(find.text('تم صرف البلاغ'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('DISMISSED WITH A REASON (E3): the reason typed is the note sent, trimmed', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1)]);
      await pump(tester, s);
      await tester.tap(find.text('صرف النظر'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), ' لا مخالفة في الرسالة ');
      await tester.tap(find.text('تأكيد صرف النظر'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'dismissed', 'note': 'لا مخالفة في الرسالة', 'seenStatus': 'pending'});
      expect(find.text('تم صرف البلاغ'), findsOneWidget);
      await _drainToasts(tester);
    });

    for (final bool gone in <bool>[false, true]) {
      testWidgets('A VERDICT ANSWERED AFTER THE TAB CHANGED${gone ? ' (gone, 404)' : ''}: «تمت المعالجة», read meanwhile, keeps the report it lists — only the pending tab loses a decided row (rev22, R-2)', (WidgetTester tester) async {
        final Completer<http.Response> held = Completer<http.Response>();
        final _Server s = _Server(<Map<String, dynamic>>[]);
        s.decision = () => held.future;
        s.rows = (http.Request req) => _items(<Map<String, dynamic>>[
              if (req.url.queryParameters['status'] == 'resolved') _row(_r1, status: 'resolved', note: 'تم الحذف') else _row(_r1),
            ])(req);
        await pump(tester, s);
        await tester.tap(find.widgetWithText(ElevatedButton, 'تمت المعالجة'));
        await _settle(tester);
        await tester.enterText(find.byType(TextField), 'تم الحذف');
        await tester.tap(find.text('إغلاق البلاغ'));
        await _settle(tester);
        await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
        await _settle(tester);
        expect(s.said, <String>[_read, 'POST /admin/reports/$_r1/resolve', 'GET /admin/reports?status=resolved&limit=20']);
        expect(find.text('القرار: تم الحذف'), findsOneWidget, reason: 'CONTROL: the closed tab lists the report before the answer');
        held.complete(gone ? _refusal(404, 'not_found') : http.Response(jsonEncode(<String, dynamic>{'report': <String, dynamic>{}}), 200, headers: _json));
        await _settle(tester);
        expect(find.text('القرار: تم الحذف'), findsOneWidget, reason: 'the answer took the report off the tab that lists it');
        await _drainToasts(tester);
      });
    }

    testWidgets('A PAGE EMPTIED BY THE MODERATOR\'S OWN VERDICTS says no empty queue while O2 named a next page: «تحميل المزيد» stays and reads it; emptied at the end, the queue is empty (rev22, R-1)', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => req.url.queryParameters['cursor'] == null
          ? _items(<Map<String, dynamic>>[_row(_r1)], next: 'cursor-2')(req)
          : _items(<Map<String, dynamic>>[_row(_r2, details: 'بلاغ ثان')])(req);
      await pump(tester, s);
      await _dismiss(tester, find.text('صرف النظر'));
      expect(<int>[
        find.text('يطلب تحويل المبلغ خارج المنصة').evaluate().length,
        find.text('تحميل المزيد').evaluate().length,
        find.text('لا توجد بلاغات بانتظار المراجعة').evaluate().length,
      ], <int>[0, 1, 0], reason: 'the queue said none pending while O2 held another page');
      await _drainToasts(tester);
      await tester.tap(find.text('تحميل المزيد'));
      await _settle(tester);
      expect(s.said.last, '$_read&cursor=cursor-2');
      expect(<int>[find.text('بلاغ ثان').evaluate().length, find.text('تحميل المزيد').evaluate().length], <int>[1, 0]);
      await _dismiss(tester, find.text('صرف النظر'));
      expect(find.text('لا توجد بلاغات بانتظار المراجعة'), findsOneWidget, reason: 'CONTROL: emptied with no next page, the queue is empty');
      await _drainToasts(tester);
    });

    testWidgets('THE OTHERS OPEN follow the moderator\'s verdicts: a report decided, or gone, is one fewer on each row against the same account, none on another\'s; a list read again meanwhile already counts without it (rev22, R-3)', (WidgetTester tester) async {
      const String r3 = '01a0c1d2-0000-7000-8000-00000000e003', r4 = '01a0c1d2-0000-7000-8000-00000000e004';
      const String other = '01a0c1d2-0000-7000-8000-00000000b051';
      // Three rows a time: a lazy list builds no row past its end, and a count not built is no count.
      final List<Map<String, dynamic>> three = <Map<String, dynamic>>[
        _row(r4, details: 'د', open: 2, reportedId: other), _row(_r1, details: 'أ', open: 3), _row(_r2, details: 'ب', open: 3),
      ];
      final _Server s = _Server(three);
      await pump(tester, s);
      List<String> counts() => <String>[
            for (final Text t in tester.widgetList<Text>(find.textContaining(kReportQueueOthersOpen, skipOffstage: false))) t.data!.split(' ').last,
          ];
      Future<void> readAgain() async {
        await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
        await _settle(tester);
        await tester.tap(find.widgetWithText(ChoiceChip, 'بانتظار المراجعة'));
        await _settle(tester);
      }

      expect(counts(), <String>['1', '2', '2'], reason: 'CONTROL');
      await _dismiss(tester, find.text('صرف النظر').at(1));
      expect(counts(), <String>['1', '1'], reason: 'decided: the one left against the account counts it no longer; the other account\'s is unmoved');
      await _drainToasts(tester);

      await readAgain();
      expect(counts(), <String>['1', '2', '2'], reason: 'CONTROL: read again');
      s.decision = () => _refusal(404, 'not_found');
      await _dismiss(tester, find.text('صرف النظر').at(1));
      expect(counts(), <String>['1', '1'], reason: 'gone: the same');
      await _drainToasts(tester);

      // A list read again while a verdict is on the way counts without it already: the answer lowers nothing.
      final Completer<http.Response> held = Completer<http.Response>();
      s.decision = () => held.future;
      s.rows = _items(<Map<String, dynamic>>[_row(_r1, details: 'أ', open: 3), _row(_r2, details: 'ب', open: 3), _row(r3, details: 'ج', open: 3)]);
      await readAgain();
      await _dismiss(tester, find.text('صرف النظر').first);
      s.rows = _items(<Map<String, dynamic>>[_row(_r2, details: 'ب', open: 2), _row(r3, details: 'ج', open: 2)]);
      await readAgain();
      expect(counts(), <String>['1', '1'], reason: 'CONTROL: the list read again without the report');
      held.complete(http.Response(jsonEncode(<String, dynamic>{'report': <String, dynamic>{}}), 200, headers: _json));
      await _settle(tester);
      expect(counts(), <String>['1', '1'], reason: 'the decided report was taken off twice');
      await _drainToasts(tester);
    });

    testWidgets('ROUTED UP FRONT (0399): a waiting row the moderator is tied to says so first, in the site\'s sentence and in its own box, and offers no verdict while «عرض الحساب» stays; the row beside it keeps both verdicts and says nothing', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, routed: true), _row(_r2, details: 'بلاغ آخر')]);
      await pump(tester, s);
      final Finder routedCard = find.byKey(const ValueKey<String>('report-card-$_r1'));
      final Finder plainCard = find.byKey(const ValueKey<String>('report-card-$_r2'));
      expect(<int>[routedCard.evaluate().length, plainCard.evaluate().length], <int>[1, 1], reason: 'both rows drawn: the controls');
      expect(find.descendant(of: routedCard, matching: find.text(kReportQueueRouted)), findsOneWidget);
      expect(find.descendant(of: plainCard, matching: find.text(kReportQueueRouted)), findsNothing);
      expect(find.text(kReportQueueRouted), findsOneWidget, reason: 'one sentence on the screen: the routed row\'s');
      expect(<int>[
        find.descendant(of: routedCard, matching: find.text('صرف النظر')).evaluate().length,
        find.descendant(of: routedCard, matching: find.widgetWithText(ElevatedButton, 'تمت المعالجة')).evaluate().length,
      ], <int>[0, 0], reason: 'a routed row offered a verdict it would be refused');
      expect(<int>[
        find.descendant(of: plainCard, matching: find.text('صرف النظر')).evaluate().length,
        find.descendant(of: plainCard, matching: find.widgetWithText(ElevatedButton, 'تمت المعالجة')).evaluate().length,
      ], <int>[1, 1], reason: 'the row beside it lost its verdicts');
      expect(find.descendant(of: routedCard, matching: find.text('عرض الحساب')), findsOneWidget, reason: 'looking at the account decides nothing');
      // Up front: above the reason the report was filed for, not under the account line.
      expect(tester.getTopLeft(find.descendant(of: routedCard, matching: find.text(kReportQueueRouted))).dy,
          lessThan(tester.getTopLeft(find.descendant(of: routedCard, matching: find.text('محاولة نصب أو احتيال'))).dy));
      expect(s.said, <String>[_read], reason: 'saying so asks the server nothing more');
    });

    testWidgets('ROUTED on a closed tab says nothing: a closed row never had the verdict buttons, so there is nothing to explain', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) {
        final String status = req.url.queryParameters['status']!;
        return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[if (status == 'resolved') _row(_r1, status: status, note: 'تم', routed: true)]}), 200, headers: _json);
      };
      await pump(tester, s);
      await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
      await _settle(tester);
      expect(find.text('القرار: تم'), findsOneWidget, reason: 'the closed row is drawn: the control');
      expect(find.text(kReportQueueRouted), findsNothing);
    });

    testWidgets('TIED AT DEADLOCK (0519): a waiting row the moderator is tied to and may decide anyway says so FIRST, in its own sentence, and KEEPS both verdicts; the row beside it, and a routed one, say nothing of the kind', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, inConflict: true), _row(_r2, details: 'بلاغ آخر')]);
      await pump(tester, s);
      final Finder tiedCard = find.byKey(const ValueKey<String>('report-card-$_r1'));
      final Finder plainCard = find.byKey(const ValueKey<String>('report-card-$_r2'));
      expect(<int>[tiedCard.evaluate().length, plainCard.evaluate().length], <int>[1, 1], reason: 'both rows drawn: the controls');
      expect(find.descendant(of: tiedCard, matching: find.text(kReportQueueTiedDeadlock)), findsOneWidget);
      expect(find.descendant(of: plainCard, matching: find.text(kReportQueueTiedDeadlock)), findsNothing);
      expect(find.text(kReportQueueTiedDeadlock), findsOneWidget, reason: 'one warning on the screen: the tied row\'s');
      expect(find.text(kReportQueueRouted), findsNothing, reason: 'a deadlocked row is not another moderator\'s: today\'s refusal is not said');
      // The sentence says the three things: the tie, that nobody else is free, and that the decision is recorded with that note.
      expect(kReportQueueTiedDeadlock, allOf(contains('لك صلة بأحد طرفي هذا البلاغ'), contains('لا يوجد مشرف آخر مؤهل'), contains('يُسجَّل قرارك مع ملاحظة')));
      expect(<int>[
        find.descendant(of: tiedCard, matching: find.text('صرف النظر')).evaluate().length,
        find.descendant(of: tiedCard, matching: find.widgetWithText(ElevatedButton, 'تمت المعالجة')).evaluate().length,
      ], <int>[1, 1], reason: 'the moderator may decide: the verdicts stay');
      // Up front: above the reason the report was filed for.
      expect(tester.getTopLeft(find.descendant(of: tiedCard, matching: find.text(kReportQueueTiedDeadlock))).dy,
          lessThan(tester.getTopLeft(find.descendant(of: tiedCard, matching: find.text('محاولة نصب أو احتيال'))).dy));
      expect(s.said, <String>[_read], reason: 'warning asks the server nothing more');
      // A press decides: the same request as any, and the row leaves.
      await _dismiss(tester, find.descendant(of: tiedCard, matching: find.text('صرف النظر')));
      expect(s.said.last, 'POST /admin/reports/$_r1/resolve');
      expect(find.byKey(const ValueKey<String>('report-card-$_r1')), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('TIED AT DEADLOCK: the server\'s word and nothing else draws the warning — a row that says routed draws today\'s refusal alone, a row that says neither draws neither', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[
        _row(_r1, routed: true, inConflict: true, details: 'كلاهما'), _row(_r2, details: 'لا شيء'),
      ]);
      await pump(tester, s);
      expect(find.text(kReportQueueRouted), findsOneWidget);
      expect(find.text(kReportQueueTiedDeadlock), findsNothing, reason: 'routed and in-conflict at once is read as routed');
      expect(find.byKey(const ValueKey<String>('report-tied-deadlock-$_r1')), findsNothing);
      expect(find.byKey(const ValueKey<String>('report-tied-deadlock-$_r2')), findsNothing);
    });

    testWidgets('TIED AT DEADLOCK: a press the server refuses as routed (a free moderator exists now) turns the warning into today\'s refusal, and the verdicts go', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, inConflict: true)]);
      s.decision = () => _refusal(409, 'conflict', 'routed');
      await pump(tester, s);
      expect(find.text(kReportQueueTiedDeadlock), findsOneWidget, reason: 'CONTROL: the warning before the press');
      await _dismiss(tester, find.text('صرف النظر'));
      expect(find.text(kReportQueueTiedDeadlock), findsNothing, reason: 'the warning that nobody else was free outlived the refusal that says somebody is');
      expect(find.text(kReportQueueRouted), findsNWidgets(2), reason: 'the toast, and the card that now says it');
      expect(find.text('صرف النظر'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('A PARTY (0519): a waiting row the moderator is himself the reported party or the reporter of says THAT, in its own sentence, first, and offers no verdict; it is neither today\'s refusal nor the deadlock warning', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, routed: true, party: true), _row(_r2, details: 'بلاغ آخر')]);
      await pump(tester, s);
      final Finder partyCard = find.byKey(const ValueKey<String>('report-card-$_r1'));
      final Finder plainCard = find.byKey(const ValueKey<String>('report-card-$_r2'));
      expect(<int>[partyCard.evaluate().length, plainCard.evaluate().length], <int>[1, 1], reason: 'both rows drawn: the controls');
      expect(find.descendant(of: partyCard, matching: find.text(kReportQueueParty)), findsOneWidget);
      expect(find.text(kReportQueueParty), findsOneWidget, reason: 'one sentence on the screen: the party row\'s');
      expect(find.text(kReportQueueRouted), findsNothing, reason: 'it does not promise that another moderator decides: there may be none');
      expect(find.text(kReportQueueTiedDeadlock), findsNothing);
      expect(kReportQueueParty, isNot(contains('مشرف آخر')), reason: 'the sentence promises nobody else');
      expect(<int>[
        find.descendant(of: partyCard, matching: find.text('صرف النظر')).evaluate().length,
        find.descendant(of: partyCard, matching: find.widgetWithText(ElevatedButton, 'تمت المعالجة')).evaluate().length,
      ], <int>[0, 0], reason: 'a party was offered a verdict the server refuses for ever');
      expect(find.descendant(of: plainCard, matching: find.text('صرف النظر')), findsOneWidget, reason: 'the row beside it keeps its verdicts');
      expect(find.descendant(of: partyCard, matching: find.text('عرض الحساب')), findsOneWidget, reason: 'looking at the account decides nothing');
      expect(tester.getTopLeft(find.descendant(of: partyCard, matching: find.text(kReportQueueParty))).dy,
          lessThan(tester.getTopLeft(find.descendant(of: partyCard, matching: find.text('محاولة نصب أو احتيال'))).dy));
    });

    testWidgets('A PARTY (0519): a press the server refuses as a party\'s (a row that said nothing, or that warned of the deadlock) turns into the party\'s sentence, and the verdicts go', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1, inConflict: true)]);
      s.decision = () => _refusal(409, 'conflict', 'party');
      await pump(tester, s);
      expect(find.text(kReportQueueTiedDeadlock), findsOneWidget, reason: 'CONTROL: the warning before the press');
      await _dismiss(tester, find.text('صرف النظر'));
      expect(find.text(kReportQueueTiedDeadlock), findsNothing);
      expect(find.text(kReportQueueParty), findsNWidgets(2), reason: 'the toast, and the card that now says it');
      expect(find.text(kReportQueueRouted), findsNothing);
      expect(find.text('صرف النظر'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('THE RECORD (0519): a CLOSED row decided while tied says so once, naming nobody; the same flag on a waiting row, and a closed row without it, say nothing; a closed row is never warned', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) {
        final String status = req.url.queryParameters['status']!;
        return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[
          if (status == 'resolved') _row(_r1, status: status, note: 'تم', decidedInConflict: true, inConflict: true),
          if (status == 'resolved') _row(_r2, status: status, note: 'تم أيضًا', details: 'بلاغ ثان'),
          if (status == 'pending') _row(_r1, decidedInConflict: true),
        ]}), 200, headers: _json);
      };
      await pump(tester, s);
      expect(find.text(kReportQueueDecidedTied), findsNothing, reason: 'a reopened row is waiting again: its history is not drawn as news');
      await tester.tap(find.widgetWithText(ChoiceChip, 'تمت المعالجة'));
      await _settle(tester);
      expect(find.text('القرار: تم'), findsOneWidget, reason: 'the closed rows are drawn: the control');
      expect(find.byKey(const ValueKey<String>('report-decided-tied-$_r1')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('report-decided-tied-$_r2')), findsNothing);
      expect(find.text(kReportQueueDecidedTied), findsOneWidget);
      expect(find.text(kReportQueueTiedDeadlock), findsNothing, reason: 'a closed row has nothing left to warn about');
    });

    testWidgets('REFUSED VERDICTS: routed (409) keeps the row, said in the site\'s words, and turns its card into the routed one with no verdict; anything else keeps the other row and its buttons, in the app\'s own words; gone (404) leaves it, in the site\'s', (WidgetTester tester) async {
      // Two rows: the first is refused as routed and stops offering a verdict, the second takes the other two refusals.
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1), _row(_r2, details: 'بلاغ آخر')]);
      s.decision = () => _refusal(409, 'conflict', 'routed');
      await pump(tester, s);
      expect(find.text(kReportQueueRouted), findsNothing, reason: 'nothing is routed before a press says so');
      await _dismiss(tester, find.text('صرف النظر').first);
      final Finder routedCard = find.byKey(const ValueKey<String>('report-card-$_r1'));
      expect(find.text('يطلب تحويل المبلغ خارج المنصة'), findsOneWidget, reason: 'the refused row stays');
      expect(find.text(kReportQueueRouted), findsNWidgets(2), reason: 'the toast, and the card that now says it');
      expect(find.descendant(of: routedCard, matching: find.text('صرف النظر')), findsNothing, reason: 'the same two buttons were offered again');
      expect(find.text('صرف النظر'), findsOneWidget, reason: 'the other row keeps its verdicts');
      await _drainToasts(tester);
      expect(find.text(kReportQueueRouted), findsOneWidget, reason: 'the card keeps saying it once the toast has gone');
      s.decision = () => _refusal(500, 'internal');
      await _dismiss(tester, find.text('صرف النظر'));
      expect(<int>[find.text('بلاغ آخر').evaluate().length, find.text('تعذر حفظ القرار، حاول مرة أخرى').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      expect(tester.widget<OutlinedButton>(find.widgetWithText(OutlinedButton, 'صرف النظر')).onPressed, isNotNull,
          reason: 'a failed verdict left its row\'s buttons disabled');
      s.decision = () => _refusal(404, 'not_found');
      await _dismiss(tester, find.text('صرف النظر'));
      expect(<int>[find.text('بلاغ آخر').evaluate().length, find.text(kReportQueueGone).evaluate().length], <int>[0, 1]);
      expect(find.text('يطلب تحويل المبلغ خارج المنصة'), findsOneWidget, reason: 'the routed row is another moderator\'s and stays');
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b). A colleague decided the item between this screen's read and the press: the door refuses 409 `state_changed` (the item is
    // held as `approved` now, the screen drew `pending`) and writes nothing. The fake server is the OPT-IN door: a press that names no `seenStatus`
    // would be answered 200, so a client that forgot the field meets no refusal and this test is red.
    testWidgets('Q3: A LATE PRESS (409 state_changed): the report leaves, the owner\'s sentence is said, no done toast, the tab is read again, the other row stays', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      bool movedOn = false;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) => http.Response(
          jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[if (!movedOn) _row(_r1), _row(_r2, details: 'بلاغ آخر')], 'nextCursor': null}), 200,
          headers: _json);
      s.decision = () {
        final http.Response r = stalePress(s.requests.last, held: 'dismissed', ok: () => http.Response(jsonEncode(<String, dynamic>{'report': <String, dynamic>{}}), 200, headers: _json));
        if (r.statusCode == 409) movedOn = true;
        return r;
      };
      await pump(tester, s);
      await _dismiss(tester, find.text('صرف النظر').first);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(posts.single.url.path, endsWith('/admin/reports/$_r1/resolve'));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'dismissed', 'note': null, 'seenStatus': 'pending'},
          reason: 'no `takedown` beside `seenStatus`: the server\'s `same` answer ignores it');
      expect(find.text('بُتّ في هذا البلاغ قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('يطلب تحويل المبلغ خارج المنصة').evaluate().length, find.text('بلاغ آخر').evaluate().length], <int>[0, 1]);
      expect(find.text('تم صرف البلاغ'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر حفظ القرار، حاول مرة أخرى'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l == _read).length, 2, reason: 'the tab was read again');
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1)]);
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await _dismiss(tester, find.text('صرف النظر'));
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(ReportQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server refused = _Server(<Map<String, dynamic>>[]);
      refused.rows = (http.Request _) => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, refused);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ReportQueueApiPage).evaluate().length], <Object>[false, 0]);
      final _Server offline = _Server(<Map<String, dynamic>>[]);
      offline.rows = (http.Request _) => throw http.ClientException('offline');
      await pump(tester, offline);
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) => _refusal(500, 'internal');
      await pump(tester, s);
      expect(find.text('تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_r1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text('يطلب تحويل المبلغ خارج المنصة').evaluate().length], <Object>[2, 1]);
    });

    testWidgets('PAGING: «تحميل المزيد» reads the next page by O2\'s cursor; a row already shown is not drawn twice; the last page offers no more', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => req.url.queryParameters['cursor'] == null
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r1, details: 'الأول')], 'nextCursor': 'next-1'}), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r1, details: 'الأول'), _row(_r2, details: 'الثاني')]}), 200, headers: _json);
      await pump(tester, s);
      await tester.tap(find.text('تحميل المزيد'));
      await _settle(tester);
      expect(s.said, <String>[_read, '$_read&cursor=next-1']);
      expect(<int>[find.text('الأول').evaluate().length, find.text('الثاني').evaluate().length], <int>[1, 1]);
      expect(find.text('تحميل المزيد'), findsNothing);
    });

    testWidgets('PAGING REFUSED: the lapse leaves; any other failure is said and the button stays for another try', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      int reads = 0;
      s.rows = (http.Request req) {
        if (req.url.queryParameters['cursor'] == null) {
          return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_r1)], 'nextCursor': 'next-1'}), 200, headers: _json);
        }
        return ++reads == 1 ? _refusal(500, 'internal') : _refusal(403, 'forbidden', 'not_elevated');
      };
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, s);
      await tester.tap(find.text('تحميل المزيد'));
      await _settle(tester);
      expect(find.text('تحميل المزيد'), findsOneWidget);
      await _drainToasts(tester);
      await tester.tap(find.text('تحميل المزيد'));
      await _settle(tester);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ReportQueueApiPage).evaluate().length], <Object>[false, 0]);
    });

    testWidgets('«عرض الحساب»: asked of C2 by the reported account\'s id; an account with no public page is said so, and nothing opens; one with a page opens it', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_r1)]);
      final _Moderator users = await pump(tester, s);
      await tester.tap(find.text('عرض الحساب'));
      await _settle(tester);
      expect(users.asked, <String>[_reported]);
      expect(<int>[find.text(kReportQueueNoPage).evaluate().length, find.byType(EachWorkerPage).evaluate().length], <int>[1, 0]);
      await _drainToasts(tester);
      users.profile = (String id) async => UserModel.fromJson(<String, dynamic>{
            'apiId': id, 'name': 'مقاول التجربة', 'phone': _reportedPhone, 'wasCustomer': false,
          });
      await tester.tap(find.text('عرض الحساب'));
      await _settle(tester);
      expect(users.asked.take(2), <String>[_reported, _reported]);
      expect(find.byType(EachWorkerPage), findsOneWidget);
    });

    // PWR5-CPM (CP-UNITS): the box counts and stops in CODE POINTS, as the route does.
    noteBoxTests('the report queue\'s closing box («ما الذي تم عمله؟»)', max: 300, open: (WidgetTester tester) async {
      await pump(tester, _Server(<Map<String, dynamic>>[_row(_r1)]));
      await tester.tap(find.widgetWithText(ElevatedButton, 'تمت المعالجة').first);
      await _settle(tester);
      return find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
    });
  });
}
