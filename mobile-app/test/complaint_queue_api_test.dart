// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The complaints register on the API build (Q7–Q9): the client's requests, rows and files, the
// three rules that stop a move, and the page — what a row shows, the two halves, a case's file
// read on demand, the four moves and what each answer means, the step-up's lapse, paging, a tab
// changed mid-read, the party complained about, and a case's files.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/complaint_queue_api.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/images/private_image.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/complaint_queue_api_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart' show kReportQueueNoPage;
import 'package:real_state/data/api/page.dart';
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _c1 = 'MK-2026-000101';
const String _c2 = 'MK-2026-000102';
const String _against = '01a0c1d2-0000-7000-8000-00000000b050';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _againstPhone = '+966552160050', _complainantPhone = '+966552160053';

const String _needsNote = 'اكتب سبب الإغلاق في خانة «ما يُسجَّل في السجل» أعلاه — لا تُغلق شكوى دون تسجيل النتيجة.';
const String _needsAction =
    'اختر «الإجراء المتخذ» من القائمة أعلاه أولًا. اللائحة تلزم السجل بتسجيل الإجراء الذي تم بشأن الشكوى، والحالة وحدها ليست إجراءً.';
const String _needsAsk = 'اكتب ما تطلبه من مقدم الشكوى في الخانة أعلاه — يصله النص كما هو.';
/// e2e E2: a closure «دون إجراء» names why nothing was done, written here by hand.
String _unfitClose(String action) => '«$action» لا يناسب «إغلاق دون إجراء». اختر من «الإجراء المتخذ» أعلاه ما يناسبه: '
    '«لم يثبت وجود مخالفة»، أو «خارج نطاق اختصاص المنصة»، أو «شكوى مكررة».';
const String _failed = 'تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.';
const String _offline = 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// Q7's row (complaint-admin-routes.ts's QUEUED), every field it requires.
Map<String, dynamic> _row(String caseNumber,
        {String status = 'received', bool open = true, String subject = 'إعلان بسعر غير صحيح', String? againstId = _against,
        String againstPhone = _againstPhone, String clock = 'يومان', bool overdue = false, bool paused = false, String action = 'none',
        int appeals = 0, int evidence = 2, int stages = 1, bool stuck = false, Object? routed = false}) =>
    <String, dynamic>{
      'caseNumber': caseNumber, 'status': status, 'statusLabel': 'x', 'isOpen': open, 'category': 'ad', 'categoryLabel': 'x',
      'subject': subject, 'complainantName': 'مشتكي التجربة', 'complainantPhone': _complainantPhone, 'againstPhone': againstPhone,
      'againstId': againstId, 'registeredAt': '2026-11-01T10:05:00.000Z', 'dueAt': '2026-11-08T10:05:00.000Z',
      'closedAt': open ? null : '2026-11-02T09:30:00.000Z', 'elapsedLabel': clock, 'overdue': overdue, 'paused': paused,
      'metSla': open ? null : true, 'lastAction': action, 'actionLabel': 'x', 'appealCount': appeals, 'evidenceCount': evidence,
      'stageCount': stages, 'stuck': stuck, 'routed': routed,
    };

/// Q8's case (CASE_VIEW): the row, and its file.
Map<String, dynamic> _case(String caseNumber,
        {String status = 'received', bool open = true, String action = 'none', String note = 'نراجع الإعلان', String email = 'a@mokawlon.test'}) =>
    <String, dynamic>{
      ..._row(caseNumber, status: status, open: open, action: action),
      'details': 'السعر في الإعلان أقل من السعر الحقيقي', 'reference': 'P-1001', 'complainantEmail': email, 'source': 'app',
      'resolutionNote': note, 'resolvedAt': null, 'resolvedBy': null,
      'timeline': <Object>[
        <String, dynamic>{'ordinal': 1, 'status': 'received', 'statusLabel': 'مقيّدة ومستلمة', 'action': 'none', 'actionLabel': 'لا يوجد إجراء',
          'actor': 'system', 'at': '2026-11-01T10:05:00.000Z', 'note': '', 'public': true, 'byId': null},
        <String, dynamic>{'ordinal': 2, 'status': 'inReview', 'statusLabel': 'قيد المعالجة', 'action': 'underStudy', 'actionLabel': 'بدء دراسة الشكوى',
          'actor': 'moderator', 'at': '2026-11-01T12:00:00.000Z', 'note': 'ملاحظة داخلية', 'public': false, 'byId': 'mod'},
      ],
      'evidence': <Object>[
        <String, dynamic>{'ordinal': 1, 'name': 'صورة.jpg', 'contentType': 'image/jpeg', 'bytes': 1000, 'at': '2026-11-01T10:05:00.000Z', 'completed': true},
        <String, dynamic>{'ordinal': 2, 'name': 'عقد.pdf', 'contentType': 'application/pdf', 'bytes': 9000, 'at': '2026-11-01T10:05:00.000Z', 'completed': true},
        <String, dynamic>{'ordinal': 3, 'name': 'ناقص.png', 'contentType': 'image/png', 'bytes': 10, 'at': '2026-11-01T10:05:00.000Z', 'completed': false},
      ],
    };

class _Server {
  _Server(List<Map<String, dynamic>> rows) : rows = _items(rows);

  /// Q7's answer to each read, by its request.
  FutureOr<http.Response> Function(http.Request) rows;
  FutureOr<http.Response> Function(String caseNumber) file = (String n) => http.Response(jsonEncode(_case(n)), 200, headers: _json);
  FutureOr<http.Response> Function(Map<String, dynamic> body) decision = (Map<String, dynamic> body) => http.Response(
      jsonEncode(<String, dynamic>{'complaint': _case(_c1, status: body['status'] as String, open: body['status'] != 'resolved' && body['status'] != 'rejected',
          action: body['action'] as String, note: (body['note'] as String?) ?? '')}),
      200,
      headers: _json);
  http.Response Function() evidence = () =>
      http.Response('', 302, headers: <String, String>{'location': 'https://store.test/private/complaints/x.jpg?sig=1'});
  final List<String> said = <String>[];
  final List<http.Request> requests = <http.Request>[];
  final List<String> store = <String>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      requests.add(req);
      if (path.contains('/evidence/')) return evidence();
      if (path.endsWith('/decision')) return decision(jsonDecode(req.body) as Map<String, dynamic>);
      if (path.startsWith('/admin/complaints/')) return file(Uri.decodeComponent(path.substring('/admin/complaints/'.length)));
      return rows(req);
    }),
  );
  /// Assignable, so a test can hand the page a queue of its own ([_BothFlags]).
  late ComplaintQueueApi api = ComplaintQueueApi(client);
  late final SignedReads reads = SignedReads(client, keep: Duration.zero, store: MockClient((http.Request req) async {
    store.add(req.url.path);
    return http.Response.bytes(_png, 200);
  }));
}

FutureOr<http.Response> Function(http.Request) _items(List<Map<String, dynamic>> rows, {String? next}) =>
    (http.Request _) => http.Response(jsonEncode(<String, dynamic>{'items': rows, 'nextCursor': next}), 200, headers: _json);

/// One transparent pixel.
final Uint8List _png = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

const String _open = 'GET /admin/complaints?open=true&limit=20';
const String _closed = 'GET /admin/complaints?open=false&limit=20';

/// A queue whose page hands the card a row the JSON model never builds: [QueuedComplaint.fromJson] clears `stuck` when the server says
/// `routed` too, so the two flags reach the page together only through the constructor. The card's own either-or is pinned here.
class _BothFlags extends ComplaintQueueApi {
  _BothFlags(super.client, this.rows);
  final List<QueuedComplaint> rows;
  @override
  Future<ComplaintQueuePage> page({required bool open, String? cursor}) async => ComplaintQueuePage(rows, null);
}

QueuedComplaint _flagged(String caseNumber, {required bool stuck, required bool routed}) => QueuedComplaint(
      caseNumber: caseNumber,
      status: ComplaintStatus.received,
      isOpen: true,
      category: ComplaintCategory.ad,
      subject: 'شكوى بعلامتين',
      complainantName: 'مشتكي التجربة',
      complainantPhone: _complainantPhone,
      againstPhone: _againstPhone,
      againstId: _against,
      registeredAt: DateTime.utc(2026, 11, 1, 10, 5),
      dueAt: DateTime.utc(2026, 11, 8, 10, 5),
      closedAt: null,
      clock: 'يومان',
      overdue: false,
      paused: false,
      lastAction: ComplaintAction.none,
      appealCount: 0,
      evidenceCount: 0,
      stageCount: 1,
      stuck: stuck,
      routed: routed,
    );

/// Every field of a queue row but its two flags, in the order of the class. A test that holds a copy to the original compares this list, so a
/// field the copy forgets is a difference and not a field nobody looked at.
List<Object?> _allButTheFlags(QueuedComplaint q) => <Object?>[
      q.caseNumber, q.status, q.isOpen, q.category, q.subject, q.complainantName, q.complainantPhone, q.againstPhone, q.againstId,
      q.registeredAt, q.dueAt, q.closedAt, q.clock, q.overdue, q.paused, q.lastAction, q.appealCount, q.evidenceCount, q.stageCount,
    ];

/// A review store that addresses nobody: these tests are about the register.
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

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('ComplaintQueueApi', () {
    test('Q7: a half of twenty as the moderator, newest first, each row in the app\'s own vocabularies; the next page by its cursor', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => req.url.queryParameters['cursor'] == null
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Object>[
              _row(_c1, status: 'awaitingComplainant', action: 'clarificationRequested', appeals: 1, paused: true, stuck: true),
              _row(_c2, againstId: null, againstPhone: '  ', overdue: true),
            ], 'nextCursor': 'next-1'}), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'items': <Object>[], 'nextCursor': ''}), 200, headers: _json);
      final ComplaintQueuePage page = await s.api.page(open: true);
      final ComplaintQueuePage last = await s.api.page(open: false, cursor: 'next-1');
      expect(s.said, <String>[_open, '$_closed&cursor=next-1']);
      expect(s.requests.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
      expect(<Object?>[page.nextCursor, last.nextCursor, last.rows.length], <Object?>['next-1', null, 0],
          reason: 'an empty cursor is no cursor: the list ends, where it would ask for a page with none');
      final QueuedComplaint a = page.rows.first;
      expect(<Object?>[a.caseNumber, a.status, a.isOpen, a.category, a.subject, a.complainantName, a.complainantPhone, a.againstPhone, a.againstId,
        a.registeredAt, a.dueAt, a.closedAt, a.clock, a.overdue, a.paused, a.lastAction, a.appealCount, a.evidenceCount, a.stageCount, a.stuck],
          <Object?>[_c1, ComplaintStatus.awaitingComplainant, true, ComplaintCategory.ad, 'إعلان بسعر غير صحيح', 'مشتكي التجربة', _complainantPhone,
            _againstPhone, _against, DateTime.utc(2026, 11, 1, 10, 5), DateTime.utc(2026, 11, 8, 10, 5), null, 'يومان', false, true,
            ComplaintAction.clarificationRequested, 1, 2, 1, true]);
      final QueuedComplaint b = page.rows.last;
      expect(<Object?>[b.againstId, b.againstPhone, b.overdue, b.stuck], <Object?>[null, '', true, false],
          reason: 'a case against nobody with an account, and a blank phone, is no one — not an error');
    });

    test('0529: routed is only a literal true and never beside stuck; an older server that sends none reads as not routed; asRouted() is the same row, routed, with the deadlock warning gone', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      final Map<String, dynamic> noKey = _row('MK-2026-000107')..remove('routed');
      s.rows = _items(<Map<String, dynamic>>[
        _row(_c1, routed: true),
        _row(_c2, routed: 'true'),
        _row('MK-2026-000103', routed: 1),
        _row('MK-2026-000104', routed: null),
        _row('MK-2026-000105', routed: true, stuck: true),
        _row('MK-2026-000106', stuck: true, subject: 'عالقة'),
        noKey,
      ]);
      final List<QueuedComplaint> rows = (await s.api.page(open: true)).rows;
      expect(<bool>[for (final QueuedComplaint r in rows) r.routed], <bool>[true, false, false, false, true, false, false],
          reason: 'a string, a number, null and no key at all are not «routed»');
      expect(<bool>[for (final QueuedComplaint r in rows) r.stuck], <bool>[false, false, false, false, false, true, false],
          reason: 'a server that says both is read as routed, the safer card');
      // Review LOW-1 (pwR5-B4b): EVERY field of the flipped row is the original's, and only `routed` and `stuck` differ. The row has no field
      // at its default (overdue and paused true, appeals, files and stages counted, a closed-at date, a category and a clock that are not
      // the helper's), so a copy that drops or defaults any one of them — `overdue: false` is the reviewer's — is a different row here.
      s.rows = _items(<Map<String, dynamic>>[
        _row('MK-2026-000108', status: 'awaitingComplainant', subject: 'عالقة بكل حقولها', clock: 'ثلاثة أيام', overdue: true, paused: true,
            action: 'clarificationRequested', appeals: 3, evidence: 5, stages: 4, stuck: true)
          ..['category'] = 'payment'
          ..['closedAt'] = '2026-11-03T08:00:00.000Z',
      ]);
      final QueuedComplaint was = (await s.api.page(open: true)).rows.single;
      expect(<Object?>[..._allButTheFlags(was), was.routed, was.stuck], <Object?>[
        'MK-2026-000108', ComplaintStatus.awaitingComplainant, true, ComplaintCategory.payment, 'عالقة بكل حقولها', 'مشتكي التجربة', _complainantPhone,
        _againstPhone, _against, DateTime.utc(2026, 11, 1, 10, 5), DateTime.utc(2026, 11, 8, 10, 5), DateTime.utc(2026, 11, 3, 8), 'ثلاثة أيام', true, true,
        ComplaintAction.clarificationRequested, 3, 5, 4, false, true,
      ], reason: 'the fixture itself: every field set, none at its default, so «the same» below proves a copy and not two empty rows');
      final QueuedComplaint now = was.asRouted();
      expect(<Object?>[..._allButTheFlags(now), now.routed, now.stuck], <Object?>[..._allButTheFlags(was), true, false],
          reason: 'one copy: every field of the row but the two flags is the original\'s');
      expect(<Object?>[was.routed, was.stuck], <Object?>[false, true], reason: 'the row it was flipped from is not changed');
    });

    test('N-1: a stage whose server words address the complainant («منك», «بطلبك») is said in the moderator\'s; every other stage keeps the server\'s words', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      Map<String, dynamic> stage(int i, String status, String label) => <String, dynamic>{'ordinal': i, 'status': status, 'statusLabel': label,
          'action': 'none', 'actionLabel': 'لا يوجد إجراء', 'actor': 'system', 'at': '2026-11-01T10:05:00.000Z', 'note': '', 'public': true, 'byId': null};
      s.file = (String n) => http.Response(jsonEncode(<String, dynamic>{
            ..._case(n),
            'timeline': <Object>[stage(1, 'received', 'كلمات الخادم'), stage(2, 'awaitingComplainant', 'بانتظار إيضاح منك'),
              stage(3, 'withdrawn', 'مسحوبة بطلبك'), stage(4, 'resolved', 'تمت المعالجة'), stage(5, 'someNewStatus', 'حالة جديدة')],
          }), 200, headers: _json);
      final ComplaintCase got = await s.api.file(_c1);
      expect(got.file.timeline.map((ComplaintFileStage t) => t.statusLabel).toList(),
          <String>['كلمات الخادم', 'بانتظار إيضاح من مقدم الشكوى', 'سحبها مقدم الشكوى', 'تمت المعالجة', 'حالة جديدة']);
    });

    test('N-2: «السجل» counts in Arabic — one and two by their own words, three to ten with the plural, eleven up with the singular', () {
      expect(<String>[for (final (int, int) c in <(int, int)>[(1, 0), (2, 1), (3, 2), (10, 5), (11, 11), (25, 3)]) complaintRecord(c.$1, c.$2)], <String>[
        'مرحلة واحدة', 'مرحلتان · مرفق واحد', '3 مراحل · مرفقان', '10 مراحل · 5 مرفقات', '11 مرحلة · 11 مرفقًا', '25 مرحلة · 3 مرفقات',
      ]);
    });

    test('Q8: the case\'s file — its text, how to reach the complainant, the source, the note, every stage with the internal ones marked, and each file by Q8\'s file door', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.file = (String n) => http.Response(jsonEncode(_case(n, email: ' a@mokawlon.test\n')), 200, headers: _json);
      final ComplaintCase got = await s.api.file(_c1);
      expect(s.said, <String>['GET /admin/complaints/$_c1']);
      final ComplaintFile f = got.file;
      expect(<Object>[got.row.caseNumber, f.details, f.email, f.reference, f.fromApp, f.resolutionNote],
          <Object>[_c1, 'السعر في الإعلان أقل من السعر الحقيقي', 'a@mokawlon.test', 'P-1001', true, 'نراجع الإعلان']);
      expect(<List<Object?>>[for (final ComplaintFileStage t in f.timeline) <Object?>[t.at, t.statusLabel, t.actionLabel, t.note, t.internal]],
          <List<Object?>>[
            <Object?>[DateTime.utc(2026, 11, 1, 10, 5), 'مقيّدة ومستلمة', 'لا يوجد إجراء', '', false],
            <Object?>[DateTime.utc(2026, 11, 1, 12), 'قيد المعالجة', 'بدء دراسة الشكوى', 'ملاحظة داخلية', true],
          ]);
      expect(<List<Object>>[for (final ComplaintEvidence e in f.evidence) <Object>[e.address, e.name, e.isPicture, e.completed]], <List<Object>>[
        <Object>['/api/v1/admin/complaints/$_c1/evidence/1', 'صورة.jpg', true, true],
        <Object>['/api/v1/admin/complaints/$_c1/evidence/2', 'عقد.pdf', false, true],
        <Object>['/api/v1/admin/complaints/$_c1/evidence/3', 'ناقص.png', true, false],
      ]);
      expect(f.evidence.every((ComplaintEvidence e) => SignedReads.isPrivate(e.address)), isTrue,
          reason: 'each file\'s address is one the client will sign for');
    });

    test('Q9: the move by the vocabularies\' keys, the note trimmed, cut between characters within 1000 CODE POINTS, none when empty; the case as the door answers it', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      final ComplaintCase got =
          await s.api.decide(_c1, status: ComplaintStatus.awaitingComplainant, action: ComplaintAction.clarificationRequested, seen: 'received', note: '  أرسل صورة الإعلان  ');
      await s.api.decide(_c1, status: ComplaintStatus.inReview, action: ComplaintAction.underStudy, seen: 'awaitingComplainant');
      await s.api.decide(_c1, status: ComplaintStatus.resolved, action: ComplaintAction.adRemoved, seen: 'inReview', note: '😀' * 1001);
      // Q3: a move sends the status the row was DRAWN in, each of the four open ones.
      await s.api.decide(_c1, status: ComplaintStatus.inReview, action: ComplaintAction.underStudy, seen: ComplaintStatus.appealed.key);
      expect(s.said, List<String>.filled(4, 'POST /admin/complaints/$_c1/decision'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      expect(bodies[0], <String, dynamic>{'status': 'awaitingComplainant', 'action': 'clarificationRequested', 'note': 'أرسل صورة الإعلان', 'seenStatus': 'received'});
      expect(bodies[1], <String, dynamic>{'status': 'inReview', 'action': 'underStudy', 'note': null, 'seenStatus': 'awaitingComplainant'});
      expect((bodies[2]! as Map<String, dynamic>)['seenStatus'], 'inReview');
      expect(bodies[3], <String, dynamic>{'status': 'inReview', 'action': 'underStudy', 'note': null, 'seenStatus': 'appealed'});
      expect((bodies[2]! as Map<String, dynamic>)['note'], '😀' * 1000, reason: 'each emoji is one code point, which is what the route counts: the 1001st crosses 1000, and the cut in UTF-16 units sent only 500');
      expect(<Object>[got.row.status, got.row.lastAction, got.file.resolutionNote],
          <Object>[ComplaintStatus.awaitingComplainant, ComplaintAction.clarificationRequested, 'أرسل صورة الإعلان']);
    });

    test('a refusal is the API\'s code, for the page to read: 404 not_found, 409 conflict routed, 409 conflict closed, 403 forbidden', () async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      Future<ComplaintCase> move() => s.api.decide(_c1, status: ComplaintStatus.inReview, action: ComplaintAction.underStudy, seen: 'received');
      s.decision = (_) => _refusal(404, 'not_found');
      await expectLater(move(), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
      s.decision = (_) => _refusal(409, 'conflict', 'routed');
      await expectLater(move(), throwsA(isA<ApiException>().having((ApiException e) => '${e.code} ${e.reason}', 'code', 'conflict routed')));
      s.decision = (_) => _refusal(409, 'conflict', 'closed');
      await expectLater(move(), throwsA(isA<ApiException>().having((ApiException e) => '${e.code} ${e.reason}', 'code', 'conflict closed')));
      s.decision = (_) => _refusal(403, 'forbidden', 'not_elevated');
      await expectLater(move(), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'forbidden')));
      s.file = (_) => _refusal(404, 'not_found');
      await expectLater(s.api.file(_c1), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
    });

    test('THE THREE RULES, before anything is sent: a closure records its outcome, every move names its action, a request to the complainant says what is asked', () {
      const ComplaintAction acted = ComplaintAction.adRemoved;
      expect(<String?>[
        complaintMoveRefused(ComplaintStatus.resolved, acted, '  '),
        complaintMoveRefused(ComplaintStatus.rejected, acted, ''),
        complaintMoveRefused(ComplaintStatus.inReview, ComplaintAction.none, 'نص'),
        complaintMoveRefused(ComplaintStatus.resolved, ComplaintAction.none, 'نص'),
        complaintMoveRefused(ComplaintStatus.awaitingComplainant, ComplaintAction.clarificationRequested, ' '),
        complaintMoveRefused(ComplaintStatus.inReview, ComplaintAction.underStudy, ''),
        complaintMoveRefused(ComplaintStatus.resolved, acted, 'حُذف الإعلان'),
        complaintMoveRefused(ComplaintStatus.awaitingComplainant, ComplaintAction.clarificationRequested, 'أرسل الصورة'),
      ], <String?>[_needsNote, _needsNote, _needsAction, _needsAction, _needsAsk, null, null, null]);
    });
  });

  // e2e E2 (12 Dec 2026): the register printed «أُغلقت الشكوى دون إجراء» above «الإجراء المتخذ: بدء دراسة الشكوى». Each move records only an
  // action that fits it; every set is written here by hand, as the server's 0581 holds it.
  group('which action fits which move', () {
    test('a closure «دون إجراء» names why nothing was done; «تمت المعالجة» what was done; a request for a clarification only itself; '
        'a case taken up anything but those', () {
      const Set<ComplaintAction> taken = <ComplaintAction>{
        ComplaintAction.adCorrected, ComplaintAction.adRemoved, ComplaintAction.advertiserWarned, ComplaintAction.advertiserSuspended,
        ComplaintAction.listingLicenceChecked, ComplaintAction.refunded, ComplaintAction.platformFixed, ComplaintAction.referredToAuthority,
      };
      expect(complaintActionsFitting(ComplaintStatus.rejected),
          <ComplaintAction>{ComplaintAction.noViolationFound, ComplaintAction.outOfScope, ComplaintAction.duplicate});
      expect(complaintActionsFitting(ComplaintStatus.resolved), taken);
      expect(complaintActionsFitting(ComplaintStatus.awaitingComplainant), <ComplaintAction>{ComplaintAction.clarificationRequested});
      expect(complaintActionsFitting(ComplaintStatus.inReview), <ComplaintAction>{ComplaintAction.underStudy, ...taken});
      expect(complaintActionsFitting(ComplaintStatus.inReview).contains(ComplaintAction.none), isFalse);
    });

    test('an action that does not fit is refused before anything is sent, naming what fits', () {
      expect(complaintMoveRefused(ComplaintStatus.rejected, ComplaintAction.underStudy, 'لم يثبت شيء'), _unfitClose('بدء دراسة الشكوى'));
      expect(complaintMoveRefused(ComplaintStatus.awaitingComplainant, ComplaintAction.adCorrected, 'أرسل الصورة'),
          '«تصحيح بيانات الإعلان» لا يناسب «طلب إيضاح». اختر من «الإجراء المتخذ» أعلاه «طلب إيضاح من مقدم الشكوى».');
      expect(complaintMoveRefused(ComplaintStatus.resolved, ComplaintAction.duplicate, 'مكررة'),
          '«شكوى مكررة» لا يناسب «تمت المعالجة». اختر من «الإجراء المتخذ» أعلاه ما يناسبه: «تصحيح بيانات الإعلان»، أو «إزالة الإعلان من المنصة»، '
          'أو «تنبيه المعلن»، أو «إيقاف حساب المعلن»، أو «التحقق من ترخيص الإعلان»، أو «رد المبالغ المستحقة»، أو «تصحيح خطأ في المنصة»، أو '
          '«إحالة إلى الجهة المختصة».');
      expect(complaintMoveRefused(ComplaintStatus.inReview, ComplaintAction.noViolationFound, ''),
          startsWith('«لم يثبت وجود مخالفة» لا يناسب «بدء المعالجة».'));
      // The three rules keep their order: a closure without words, then no action at all, come first.
      expect(complaintMoveRefused(ComplaintStatus.rejected, ComplaintAction.underStudy, ' '), _needsNote);
      expect(complaintMoveRefused(ComplaintStatus.rejected, ComplaintAction.none, 'نص'), _needsAction);
    });
  });

  group('the page', () {
    /// [hub]: the page is opened from a screen of its own, as the hub opens it, so a page that
    /// left twice would take that screen with it.
    ///
    /// [size] is the face: the Small_Phone's by default. The note box draws a counter now (PWR5-CPM: «N / 1000», in code points), which makes each card one row taller, so a test that
    /// reaches for the SECOND card's box, or for the end of the list under a card, asks for a taller face: what it tests is the drafts and the retry, not the layout.
    Future<_Moderator> pump(WidgetTester tester, _Server s, {bool hub = false, Widget Function(Uint8List, String)? pdfView, Size size = const Size(1080, 2400)}) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final _Moderator users = _Moderator();
      Widget opener(BuildContext context) => TextButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: ComplaintQueueApiPage(queue: s.api, reads: s.reads, pdfView: pdfView)))),
            child: const Text('افتح القائمة'),
          );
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
                    child: hub
                        ? TextButton(
                            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
                                builder: (BuildContext context) =>
                                    Scaffold(body: Center(child: Column(children: <Widget>[const Text('لوحة الإشراف'), opener(context)]))))),
                            child: const Text('الأبواب'),
                          )
                        : opener(context),
                  ),
                ),
              ),
            ),
          ),
        ),
      ));
      if (hub) {
        await tester.tap(find.text('الأبواب'));
        await _settle(tester);
      }
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
      return users;
    }

    Future<void> openFile(WidgetTester tester) async {
      await tester.ensureVisible(find.text(kComplaintQueueOpenFile).first);
      await tester.tap(find.text(kComplaintQueueOpenFile).first);
      await _settle(tester);
    }

    // A field just typed in scrolls its caret on screen in an animation after the frame, and a list
    // mid-animation takes no taps: settled first. ensureVisible scrolls and lays out nothing: pumped,
    // the tap lands where the button now is. A row scrolled past is offstage to a finder, so it is
    // found with the offstage.
    Future<void> tapButton(WidgetTester tester, String label, {bool answersTheClose = true}) async {
      await _settle(tester);
      final Finder button = find
          .ancestor(of: find.text(label, skipOffstage: false), matching: find.byWidgetPredicate((Widget w) => w is ButtonStyleButton))
          .first;
      await tester.ensureVisible(button);
      await tester.pump();
      await tester.tap(button);
      await _settle(tester);
      // A closing move asks first (e2e E2): the move is the moderator's, so the question is answered «yes» unless the test is about it.
      if (answersTheClose && find.text(kComplaintCloseYes).evaluate().isNotEmpty) {
        await tester.tap(find.text(kComplaintCloseYes));
        await _settle(tester);
      }
    }

    /// The action named in the first case's picker (e2e E2: a move records only an action that fits it).
    Future<void> pickAction(WidgetTester tester, String label) async {
      await tester.tap(find.byType(DropdownButton<ComplaintAction>).first);
      await _settle(tester);
      await tester.tap(find.text(label).last);
      await _settle(tester);
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await tester.ensureVisible(find.text(text, skipOffstage: false));
      await tester.pump();
      await tester.tap(find.text(text));
      await _settle(tester);
    }

    String boxOf(WidgetTester tester, int i) =>
        tester.widget<TextField>(find.byType(TextField, skipOffstage: false).at(i)).controller!.text;

    testWidgets('A ROW: the case, its category, status, appeals and the door\'s clock, overdue; registered and due in Riyadh\'s time; the parties; the record\'s size; no file read until asked; the action, the note and the moves an open case offers', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, appeals: 2, overdue: true)]);
      await pump(tester, s);
      expect(s.said, <String>[_open]);
      for (final String text in <String>[
        'الشكاوى', 'المفتوحة', 'المغلقة', _c1, 'إعلان عقاري', 'مقيّدة ومستلمة', 'تظلم ×2', 'مدة المعالجة يومان$kComplaintQueueOverdue',
        'قُيدت 2026-11-01 13:05 · الموعد 2026-11-08', 'إعلان بسعر غير صحيح', 'مشتكي التجربة', _complainantPhone, _againstPhone,
        'مرحلة واحدة · مرفقان', kComplaintQueueOpenFile, 'الإجراء المتخذ *', 'ما يُسجَّل في السجل ويصل لمقدم الشكوى', 'لا يوجد إجراء',
        'بدء المعالجة', 'طلب إيضاح', 'تمت المعالجة', 'إغلاق دون إجراء',
      ]) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      expect(find.text(kComplaintQueueStuck), findsNothing);
      expect(find.text('المدة متوقفة — بانتظار مقدم الشكوى'), findsNothing);
    });

    testWidgets('A ROW waiting on the complainant, stuck, in review: the clock is stopped, the deadlock is said, and a move already made is not offered again', (WidgetTester tester) async {
      // Each row on a register of its own: a lazy list builds no row past its end, so an absence
      // counted over two rows could be a row not yet built.
      await pump(tester, _Server(<Map<String, dynamic>>[
        _row(_c1, status: 'awaitingComplainant', paused: true, overdue: true, stuck: true, action: 'clarificationRequested'),
      ]));
      expect(<int>[find.text('بانتظار إيضاح من مقدم الشكوى').evaluate().length, find.text('بانتظار إيضاح منك').evaluate().length], <int>[1, 0],
          reason: 'the moderator\'s chip addressed the moderator as the complainant (rev22, N-1)');
      expect(<int>[
        find.text('المدة متوقفة — بانتظار مقدم الشكوى').evaluate().length,
        find.textContaining(kComplaintQueueOverdue, skipOffstage: false).evaluate().length,
        find.text(kComplaintQueueStuck).evaluate().length,
        find.text('طلب إيضاح', skipOffstage: false).evaluate().length,
        find.text('بدء المعالجة').evaluate().length,
        find.text(kComplaintQueueRouted).evaluate().length,
      ], <int>[1, 0, 1, 0, 1, 0], reason: 'waiting on the complainant: the clock stopped and not overdue, the deadlock said, no second ask, and never «another decides» beside it');
      // The ask is what the case WAS moved by, not what the next move does (found 1): the picker starts empty.
      expect(<int>[find.text('طلب إيضاح من مقدم الشكوى').evaluate().length, find.text(kComplaintQueuePickAction).evaluate().length], <int>[0, 1],
          reason: 'a request for a clarification is not taken over as the action of the next move');
      await pump(tester, _Server(<Map<String, dynamic>>[_row(_c2, status: 'inReview', evidence: 0, stages: 3, action: 'underStudy')]));
      expect(<int>[
        find.text('3 مراحل').evaluate().length,
        find.text('مدة المعالجة يومان').evaluate().length,
        find.text(kComplaintQueueStuck, skipOffstage: false).evaluate().length,
        find.text('طلب إيضاح').evaluate().length,
        find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
      ], <int>[1, 1, 0, 1, 0], reason: 'in review: no files counted, the clock running, no deadlock, no second start');
    });

    testWidgets('A ROUTED ROW (0529): another moderator decides it, said once and before anything else — no action picker, no note box, no move — while the file is still opened and read; the deadlock warning never beside it', (WidgetTester tester) async {
      // The server says BOTH, which it never does (they are disjoint): the model reads it as routed alone, the safer card. The card's own
      // either-or is pinned by the test below, which hands the page both flags through the constructor.
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, routed: true, stuck: true, action: 'adCorrected')]);
      await pump(tester, s);
      expect(<int>[
        find.text(kComplaintQueueRouted).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c1')).evaluate().length,
        find.text(kComplaintQueueStuck, skipOffstage: false).evaluate().length,
      ], <int>[1, 1, 0]);
      for (final String gone in <String>[
        'الإجراء المتخذ *', 'ما يُسجَّل في السجل ويصل لمقدم الشكوى', 'بدء المعالجة', 'طلب إيضاح', 'تمت المعالجة', 'إغلاق دون إجراء', kComplaintQueuePickAction,
      ]) {
        expect(find.text(gone, skipOffstage: false), findsNothing, reason: gone);
      }
      expect(find.byType(TextField, skipOffstage: false), findsNothing, reason: 'a note box on a case he may not decide');
      expect(
          find.descendant(of: find.byType(ComplaintQueueApiPage), matching: find.byWidgetPredicate((Widget w) => w is TextButton || w is OutlinedButton || w is ElevatedButton || w is FilledButton), skipOffstage: false),
          findsOneWidget,
          reason: 'only «ملف الشكوى» is a button on this card');
      expect(find.descendant(of: find.byType(ComplaintQueueApiPage), matching: find.text(kComplaintQueueOpenFile)), findsOneWidget);
      // The file stays readable: W routes the decision, it hides nothing.
      await openFile(tester);
      expect(s.said, <String>[_open, 'GET /admin/complaints/$_c1']);
      expect(find.text('السعر في الإعلان أقل من السعر الحقيقي'), findsOneWidget);
      expect(<int>[find.byType(TextField, skipOffstage: false).evaluate().length, find.text(kComplaintQueueRouted).evaluate().length], <int>[0, 1],
          reason: 'opening the file brought the note box back, or said the sentence twice');
    });

    testWidgets('A ROUTED ROW and a free one on one page: the sentence is on the first and only the first; the second keeps its picker, note box and moves', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, routed: true), _row(_c2, subject: 'الثانية')]);
      await pump(tester, s);
      expect(<int>[
        find.text(kComplaintQueueRouted).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c1')).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c2'), skipOffstage: false).evaluate().length,
        find.byType(TextField, skipOffstage: false).evaluate().length,
        find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
      ], <int>[1, 1, 0, 1, 1]);
    });

    testWidgets('A ROW HANDED BOTH FLAGS (routed and stuck, which the server never sends together and the model never builds) draws the routed sentence ONLY; the deadlock row beside it keeps its warning and its moves', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.api = _BothFlags(s.client, <QueuedComplaint>[_flagged(_c1, stuck: true, routed: true), _flagged(_c2, stuck: true, routed: false)]);
      await pump(tester, s);
      expect(<int>[
        find.text(kComplaintQueueRouted, skipOffstage: false).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c2'), skipOffstage: false).evaluate().length,
        // The amber warning is the SECOND card's alone: a card that drew both would make it two.
        find.text(kComplaintQueueStuck, skipOffstage: false).evaluate().length,
        // The second card keeps its picker, its box and its moves; the first draws none of them.
        find.byType(TextField, skipOffstage: false).evaluate().length,
        find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
      ], <int>[1, 1, 0, 1, 1, 1]);
      // The amber warning sits in the second card, not the first.
      final Finder first = find.ancestor(of: find.byKey(const ValueKey<String>('complaint-routed-$_c1')), matching: find.byType(Column)).first;
      expect(find.descendant(of: first, matching: find.text(kComplaintQueueStuck, skipOffstage: false)), findsNothing,
          reason: 'the routed card said the deadlock warning beside the routed sentence');
    });

    testWidgets('A CLOSED ROW never says «another moderator decides», whatever was sent: it never had a move to refuse', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      s.rows = _items(<Map<String, dynamic>>[_row(_c1, status: 'resolved', open: false, routed: true)]);
      await tapText(tester, 'المغلقة');
      expect(s.said.last, _closed);
      expect(<int>[
        find.text(_c1).evaluate().length,
        find.text(kComplaintQueueRouted, skipOffstage: false).evaluate().length,
        find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      ], <int>[1, 0, 0]);
    });

    testWidgets('A PRESS ANSWERED 409 «routed» (a tie made since the read, or a server that never sent the flag) FLIPS that row: the sentence up front, no more moves — and another case\'s draft is untouched', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected'), _row(_c2, subject: 'الثانية', action: 'adCorrected')]);
      await pump(tester, s, size: const Size(1080, 2800));
      await tester.enterText(find.byType(TextField).first, 'يرجى توضيح تاريخ الواقعة');
      await tester.enterText(find.byType(TextField, skipOffstage: false).at(1), 'مسودة الثانية');
      expect(<int>[find.text(kComplaintQueueRouted).evaluate().length, find.text('بدء المعالجة', skipOffstage: false).evaluate().length], <int>[0, 2],
          reason: 'before the press both cases offer their moves');
      s.decision = (_) => _refusal(409, 'conflict', 'routed');
      await tapButton(tester, 'بدء المعالجة');
      await _drainToasts(tester);
      expect(s.said.where((String l) => l.startsWith('POST')).length, 1, reason: 'one press, one request');
      expect(<int>[
        find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
        find.text(kComplaintQueueRouted, skipOffstage: false).evaluate().length,
        find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
        find.byType(TextField, skipOffstage: false).evaluate().length,
        find.text(_failed).evaluate().length,
      ], <int>[1, 1, 1, 1, 0], reason: 'the flipped case says it once and draws no move or box; the other keeps its own');
      expect(boxOf(tester, 0), 'مسودة الثانية', reason: 'the first remaining box is the SECOND case\'s, with its draft');
      // The press is not repeated: pressing the one move left is the second case's, and the first stays flipped.
      s.decision = (Map<String, dynamic> body) => http.Response(
          jsonEncode(<String, dynamic>{'complaint': _case(_c2, status: 'inReview', action: body['action'] as String)}), 200, headers: _json);
      await tapButton(tester, 'بدء المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c2/decision');
      expect(find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false), findsOneWidget);
      await _drainToasts(tester);
    });

    // Review NIT-2 (pwR5-B4b). The card's box says the sentence, and the page ALSO toasts it, as the report queue does on its own 409: a user
    // looking at the top of the screen, not at the card he pressed, is told. The card's sentence and the toast's are the same words, so the
    // toast is the SECOND copy: two while it is up, one once it has gone. Written as a literal, so a changed constant is seen here too.
    testWidgets('A PRESS ANSWERED 409 «routed» TOASTS the sentence (in the words of the card, up for four seconds), as well as flipping the card', (WidgetTester tester) async {
      const String sentence = 'لا يمكنك البت في هذه الشكوى لصلتك بأحد طرفيها — يبت فيها مشرف آخر';
      expect(kComplaintQueueRouted, sentence, reason: 'the toast\'s words are the site\'s: do not reword them here without the site');
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected')]);
      await pump(tester, s);
      expect(find.text(sentence, skipOffstage: false).evaluate().length, 0, reason: 'before the press the case offers its moves and says nothing of the kind');
      s.decision = (_) => _refusal(409, 'conflict', 'routed');
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(sentence, skipOffstage: false).evaluate().length, 2,
          reason: 'one in the flipped card and one in the toast: a page that flips the card and says nothing at the top left the user to find it');
      await _drainToasts(tester);
      expect(find.text(sentence, skipOffstage: false).evaluate().length, 1, reason: 'the toast went; the card still says it');
    });

    testWidgets('THE FILE: one Q8 read on the tap — the text, the email, the advert, the source, the timeline with its internal stage marked, the files; the box stays empty, for the note on record is the last move\'s words and not the next move\'s (pwR5-B4)', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await openFile(tester);
      expect(s.said, <String>[_open, 'GET /admin/complaints/$_c1']);
      for (final String text in <String>[
        'السعر في الإعلان أقل من السعر الحقيقي', 'a@mokawlon.test', 'P-1001', 'التطبيق',
        '2026-11-01 13:05 · مقيّدة ومستلمة · لا يوجد إجراء', '2026-11-01 15:00 · قيد المعالجة · بدء دراسة الشكوى', kComplaintQueueInternal,
        'ملاحظة داخلية', 'صورة.jpg', 'عقد.pdf', 'ناقص.png ($kComplaintQueueUnfinished)',
      ]) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      expect(find.text(kComplaintQueueOpenFile), findsNothing);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '',
          reason: 'the file\'s note on record (نراجع الإعلان) filled the next move\'s box, and a closing pressed beside it sent the last move\'s words');
      expect(find.byType(Image), findsNothing, reason: 'no picture is fetched until it is asked for');
      expect(s.said.any((String l) => l.contains('/evidence/')), isFalse);
    });

    testWidgets('THE FILE after the moderator typed: the typed note stays; and a site case with no email or advert shows neither', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      s.file = (String n) => http.Response(jsonEncode(<String, dynamic>{..._case(n, email: '  '), 'reference': '', 'source': 'web'}), 200, headers: _json);
      await pump(tester, s);
      await tester.enterText(find.byType(TextField), 'ما كتبه المشرف');
      await openFile(tester);
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'ما كتبه المشرف');
      expect(<int>[find.text('بريده').evaluate().length, find.text('مرجع الإعلان').evaluate().length, find.text('الموقع').evaluate().length],
          <int>[0, 0, 1]);
    });

    testWidgets('THE FILE REFUSED: no network in the network\'s words and any other failure in the file\'s, beside the case; a case no longer there leaves; the lapse leaves the page', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1), _row(_c2, subject: 'الثانية')]);
      s.file = (_) => throw http.ClientException('offline');
      await pump(tester, s);
      await openFile(tester);
      expect(find.text(_offline), findsOneWidget);
      s.file = (_) => _refusal(500, 'internal');
      await openFile(tester);
      expect(<int>[find.text(_offline).evaluate().length, find.text(kComplaintQueueFileFailed).evaluate().length], <int>[0, 1]);
      s.file = (_) => _refusal(404, 'not_found');
      await openFile(tester);
      expect(<int>[find.text(_c1).evaluate().length, find.text(_c2).evaluate().length, find.text(kComplaintQueueGone).evaluate().length], <int>[0, 1, 1]);
      await _drainToasts(tester);
      s.file = (_) => _refusal(403, 'forbidden', 'not_elevated');
      await openFile(tester);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ComplaintQueueApiPage).evaluate().length], <Object>[false, 0]);
    });

    testWidgets('A CLOSING MOVE ASKS FIRST (e2e E2): the case, its outcome and its action in the question; «رجوع» sends nothing and keeps the '
        'words; «نعم، أغلق الشكوى» sends the move', (WidgetTester tester) async {
      for (final (String, String, String, String) close in <(String, String, String, String)>[
        ('إغلاق دون إجراء', 'مغلقة دون إجراء', 'لم يثبت وجود مخالفة', 'rejected'),
        ('تمت المعالجة', 'تمت المعالجة', 'تنبيه المعلن', 'resolved'),
      ]) {
        final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
        await pump(tester, s);
        await tester.enterText(find.byType(TextField), 'السبب المسجل');
        await pickAction(tester, close.$3);
        await tapButton(tester, close.$1, answersTheClose: false);
        expect(find.text('إغلاق الشكوى'), findsOneWidget, reason: close.$1);
        expect(find.text('ستُغلق الشكوى \u2066$_c1\u2069 بحالة «${close.$2}» والإجراء «${close.$3}»، ويصل ذلك لمقدم الشكوى مع ما كتبته. '
            'لا يُعاد فتحها بعد الإغلاق إلا بتظلم من مقدمها.'), findsOneWidget);
        await tester.tap(find.text('رجوع'));
        await _settle(tester);
        expect(s.said, <String>[_open], reason: '«رجوع» sent nothing');
        expect(boxOf(tester, 0), 'السبب المسجل', reason: 'the words stay for the next press');
        await tapButton(tester, close.$1, answersTheClose: false);
        await tester.tap(find.text('نعم، أغلق الشكوى'));
        await _settle(tester);
        expect(jsonDecode(s.requests.last.body),
            <String, dynamic>{'status': close.$4, 'action': ComplaintAction.values.firstWhere((ComplaintAction a) => a.label == close.$3).key,
              'note': 'السبب المسجل', 'seenStatus': 'received'});
        await _drainToasts(tester);
      }
    });

    testWidgets('A MOVE THAT KEEPS THE CASE OPEN asks nothing (e2e E2): «بدء المعالجة» is sent on its press', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await pickAction(tester, 'بدء دراسة الشكوى');
      await tapButton(tester, 'بدء المعالجة', answersTheClose: false);
      expect(find.text('نعم، أغلق الشكوى'), findsNothing);
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
      await _drainToasts(tester);
    });

    testWidgets('THE REFUSAL IS UNDER THE BUTTONS (e2e E2): when it goes, no button moves, so a press lands where it was aimed', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(_needsAction), findsOneWidget);
      final Offset start = tester.getTopLeft(find.text('بدء المعالجة'));
      final Offset close = tester.getTopLeft(find.text('إغلاق دون إجراء'));
      expect(tester.getTopLeft(find.text(_needsAction)).dy, greaterThan(tester.getBottomLeft(find.text('إغلاق دون إجراء')).dy),
          reason: 'the red box is drawn under the last button');
      await pickAction(tester, 'بدء دراسة الشكوى');
      expect(find.text(_needsAction), findsNothing, reason: 'a pick clears the refusal');
      expect(<Offset>[tester.getTopLeft(find.text('بدء المعالجة')), tester.getTopLeft(find.text('إغلاق دون إجراء'))], <Offset>[start, close]);
      expect(s.said, <String>[_open]);
    });

    testWidgets('THE THREE RULES on the page: each stops its move beside the case, and nothing is sent', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await tapButton(tester, 'تمت المعالجة');
      expect(find.text(_needsNote), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'حُذف الإعلان');
      await tapButton(tester, 'إغلاق دون إجراء');
      expect(find.text(_needsAction), findsOneWidget);
      await tester.enterText(find.byType(TextField), '   ');
      await tester.tap(find.text('لا يوجد إجراء'));
      await _settle(tester);
      await tester.tap(find.text('طلب إيضاح من مقدم الشكوى').last);
      await _settle(tester);
      await tapButton(tester, 'طلب إيضاح');
      expect(find.text(_needsAsk), findsOneWidget);
      expect(s.said, <String>[_open], reason: 'a refused move sends nothing');
    });

    for (final String last in <String>['clarificationRequested', 'underStudy']) {
      testWidgets('A CASE WHOSE LAST ACTION IS «$last»: the picker starts empty with «اختر الإجراء», and a close pressed without a pick '
          'sends nothing and says the sentence for no action (found 1)', (WidgetTester tester) async {
        final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, status: 'inReview', action: last)]);
        await pump(tester, s);
        expect(<int>[
          find.text(kComplaintQueuePickAction).evaluate().length,
          find.text(ComplaintAction.fromKey(last).label).evaluate().length,
        ], <int>[1, 0], reason: 'the picker shows nothing chosen, not the move that brought the case here');

        await tester.enterText(find.byType(TextField), 'حُذف الإعلان المخالف');
        await tapButton(tester, 'تمت المعالجة');
        expect(find.text(_needsAction), findsOneWidget);
        await tapButton(tester, 'إغلاق دون إجراء');
        expect(s.said, <String>[_open], reason: 'the old page recorded «${ComplaintAction.fromKey(last).label}» as the action of the closure');

        // The moderator names the action of the closure: that is what is sent.
        await tester.tap(find.byType(DropdownButton<ComplaintAction>));
        await _settle(tester);
        await tester.tap(find.text('إزالة الإعلان من المنصة').last);
        await _settle(tester);
        expect(find.text(kComplaintQueuePickAction), findsNothing);
        await tapButton(tester, 'تمت المعالجة');
        expect(s.said, <String>[_open, 'POST /admin/complaints/$_c1/decision']);
        expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'resolved', 'action': 'adRemoved', 'note': 'حُذف الإعلان المخالف', 'seenStatus': 'inReview'});
        await _drainToasts(tester);
      });
    }

    testWidgets('EVERY OTHER LAST ACTION keeps today\'s: the picker shows it and a move sends it untouched; so does a case with no action yet, '
        'which still says the sentence for none', (WidgetTester tester) async {
      for (final ComplaintAction last in ComplaintAction.values) {
        expect(complaintActionNeedsFreshPick(last),
            last == ComplaintAction.clarificationRequested || last == ComplaintAction.underStudy, reason: last.name);
      }
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adRemoved')]);
      await pump(tester, s);
      expect(<int>[find.text('إزالة الإعلان من المنصة').evaluate().length, find.text(kComplaintQueuePickAction).evaluate().length], <int>[1, 0]);
      await tester.enterText(find.byType(TextField), 'حُذف الإعلان المخالف');
      // e2e E2: a closure «دون إجراء» does not record an action taken; it is refused, nothing sent, and the closure that fits goes.
      await tapButton(tester, 'إغلاق دون إجراء');
      expect(find.text(_unfitClose('إزالة الإعلان من المنصة')), findsOneWidget);
      expect(s.said, <String>[_open]);
      await tapButton(tester, 'تمت المعالجة');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'resolved', 'action': 'adRemoved', 'note': 'حُذف الإعلان المخالف', 'seenStatus': 'received'});
      await _drainToasts(tester);

      final _Server fresh = _Server(<Map<String, dynamic>>[_row(_c2)]);
      await pump(tester, fresh);
      expect(<int>[find.text('لا يوجد إجراء').evaluate().length, find.text(kComplaintQueuePickAction).evaluate().length], <int>[1, 0]);
      await tester.enterText(find.byType(TextField), 'حُذف الإعلان');
      await tapButton(tester, 'إغلاق دون إجراء');
      expect(find.text(_needsAction), findsOneWidget);
    });

    testWidgets('A MOVE THAT IS NOT A CLOSING ONE names its own action too: the picker is empty, so what is sent is what it shows (nothing), and a '
        'move made and answered leaves the picker empty again for the next', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, status: 'inReview', action: 'underStudy')]);
      await pump(tester, s);
      await tapButton(tester, 'طلب إيضاح');
      expect(find.text(_needsAction), findsOneWidget, reason: 'the old page asked for a clarification under the action «بدء دراسة الشكوى»');
      expect(s.said, <String>[_open]);

      await tester.enterText(find.byType(TextField), 'أرسل صورة الإعلان');
      await tester.tap(find.byType(DropdownButton<ComplaintAction>));
      await _settle(tester);
      await tester.tap(find.text('طلب إيضاح من مقدم الشكوى').last);
      await _settle(tester);
      await tapButton(tester, 'طلب إيضاح');
      expect(jsonDecode(s.requests.last.body),
          <String, dynamic>{'status': 'awaitingComplainant', 'action': 'clarificationRequested', 'note': 'أرسل صورة الإعلان', 'seenStatus': 'inReview'});
      expect(find.text(kComplaintQueuePickAction), findsOneWidget, reason: 'the case now stands on the ask: the next move picks again');
      await _drainToasts(tester);
    });

    testWidgets('A MOVE that keeps the case open: Q9 with the picked action and the note, the row as the door answers it, its file with it, and its toast', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await tester.tap(find.text('لا يوجد إجراء'));
      await _settle(tester);
      await tester.tap(find.text('بدء دراسة الشكوى').last);
      await _settle(tester);
      await tapButton(tester, 'بدء المعالجة');
      expect(s.said, <String>[_open, 'POST /admin/complaints/$_c1/decision']);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'inReview', 'action': 'underStudy', 'note': null, 'seenStatus': 'received'});
      expect(<int>[
        find.text('قيد المعالجة').evaluate().length,
        find.text('2026-11-01 15:00 · قيد المعالجة · بدء دراسة الشكوى', skipOffstage: false).evaluate().length,
        find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
        find.text('تم حفظ القرار').evaluate().length,
        find.text('السعر في الإعلان أقل من السعر الحقيقي').evaluate().length,
      ], <int>[1, 1, 0, 1, 1], reason: 'the status chip and the stage; no second start; the file came with the answer');
      await _drainToasts(tester);
    });

    testWidgets('A CLOSING MOVE leaves the open half at once', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adRemoved'), _row(_c2, subject: 'الثانية')]);
      await pump(tester, s);
      await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
      await tapButton(tester, 'تمت المعالجة');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'resolved', 'action': 'adRemoved', 'note': 'حُذف الإعلان المخالف', 'seenStatus': 'received'});
      expect(<int>[find.text(_c1).evaluate().length, find.text(_c2).evaluate().length, find.text('تم حفظ القرار').evaluate().length], <int>[0, 1, 1]);
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b). `seenStatus` is the status the CARD drew, whatever it is: an appealed case is open and has its moves, and what is
    // sent is `appealed`, not the `received` of the helper's default or a literal the page keeps.
    testWidgets('AN APPEALED CASE: the move sends the status the card drew, «appealed»', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, status: 'appealed', action: 'adCorrected', appeals: 1)]);
      await pump(tester, s);
      await tester.enterText(find.byType(TextField).first, 'عُدّل الإعلان بعد التظلم');
      await tapButton(tester, 'تمت المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
      expect(jsonDecode(s.requests.last.body),
          <String, dynamic>{'status': 'resolved', 'action': 'adCorrected', 'note': 'عُدّل الإعلان بعد التظلم', 'seenStatus': 'appealed'});
      await _drainToasts(tester);
    });

    // pwR5-B4. A moderator asked the complainant for a clarification, the door accepted, and the box still held the request:
    // the next move (a closing, or a second ask) sent it to the complainant as its own words. A move the door ACCEPTED spends
    // its note; one it refused keeps it, for the moderator to correct and send again.
    // Each move with an action that fits it (e2e E2); null keeps the case's own, «تصحيح بيانات الإعلان».
    for (final (String, String, bool, String?) move in <(String, String, bool, String?)>[
      ('start', 'بدء المعالجة', false, null),
      ('clarification', 'طلب إيضاح', false, 'طلب إيضاح من مقدم الشكوى'),
      ('resolve', 'تمت المعالجة', true, null),
      ('close without action', 'إغلاق دون إجراء', true, 'لم يثبت وجود مخالفة'),
    ]) {
      testWidgets('AN ACCEPTED MOVE (${move.$1}) EMPTIES THE CASE\'S NOTE: the words typed were sent, the box is empty after, and the '
          'case coming back to the open half never shows them again', (WidgetTester tester) async {
        final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected')]);
        await pump(tester, s);
        final TextEditingController before = tester.widget<TextField>(find.byType(TextField)).controller!;
        await tester.enterText(find.byType(TextField), 'يرجى توضيح تاريخ الواقعة');
        if (move.$4 != null) await pickAction(tester, move.$4!);
        await tapButton(tester, move.$2);
        expect(s.said.last, 'POST /admin/complaints/$_c1/decision', reason: 'the move went through');
        expect((jsonDecode(s.requests.last.body) as Map<String, dynamic>)['note'], 'يرجى توضيح تاريخ الواقعة');
        await _drainToasts(tester);
        if (move.$3) {
          // A closing move takes the case out of the open half: it is read again as an appeal reopened it.
          expect(find.text(_c1), findsNothing, reason: 'the closing move left the open half');
          s.rows = _items(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected')]);
          await tapText(tester, 'المغلقة');
          await tapText(tester, 'المفتوحة');
          expect(find.text(_c1), findsOneWidget, reason: 'the case is back in the open half');
        }
        expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '',
            reason: 'the note of the move the door accepted stayed in the box, to be sent with the next');
        expect(identical(tester.widget<TextField>(find.byType(TextField)).controller, before), isTrue,
            reason: 'the box was emptied by dropping its controller: the field drawn took another, and the page\'s dispose no longer reaches the old one');
      });
    }

    testWidgets('A REFUSED MOVE KEEPS THE NOTE, whatever the refusal — the page\'s rule, no network, any other failure (routed has its own test: it '
        'flips the card) — and the move sent again with it goes through and then empties the box', (WidgetTester tester) async {
      const String typed = 'يرجى توضيح تاريخ الواقعة';
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await tester.enterText(find.byType(TextField), typed);
      // The page's own rule (no action named) refuses before anything is sent.
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(_needsAction), findsOneWidget);
      expect(boxOf(tester, 0), typed, reason: 'a rule refusal');
      expect(s.said, <String>[_open], reason: 'a refused move sends nothing');
      await tester.tap(find.text('لا يوجد إجراء'));
      await _settle(tester);
      await tester.tap(find.text('بدء دراسة الشكوى').last);
      await _settle(tester);
      s.decision = (_) => throw http.ClientException('offline');
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(_offline), findsOneWidget);
      expect(boxOf(tester, 0), typed, reason: 'no network');
      s.decision = (_) => _refusal(500, 'internal');
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(_failed), findsOneWidget);
      expect(boxOf(tester, 0), typed, reason: 'any other failure');
      final int sent = s.said.where((String l) => l.startsWith('POST')).length;

      s.decision = (Map<String, dynamic> body) => http.Response(
          jsonEncode(<String, dynamic>{'complaint': _case(_c1, status: 'inReview', action: body['action'] as String, note: (body['note'] as String?) ?? '')}),
          200,
          headers: _json);
      await tapButton(tester, 'بدء المعالجة');
      expect(s.said.where((String l) => l.startsWith('POST')).length, sent + 1);
      expect((jsonDecode(s.requests.last.body) as Map<String, dynamic>)['note'], typed, reason: 'the words kept were the words sent again');
      expect(boxOf(tester, 0), '', reason: 'accepted at last: the box is empty');
      await _drainToasts(tester);
    });

    testWidgets('ANOTHER CASE\'S UNSENT DRAFT SURVIVES a move made on this one — one that keeps the case open and one that closes it — '
        'and so does its keyboard focus', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected'), _row(_c2, subject: 'الثانية')]);
      await pump(tester, s, size: const Size(1080, 2800));
      await tester.enterText(find.byType(TextField).first, 'يرجى توضيح تاريخ الواقعة');
      await tester.enterText(find.byType(TextField, skipOffstage: false).at(1), 'مسودة الثانية');
      EditableText second() => tester.widget<EditableText>(find.byType(EditableText, skipOffstage: false).at(1));
      expect(second().focusNode.hasFocus, isTrue, reason: 'the draft being typed holds the keyboard');
      await tapButton(tester, 'بدء المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
      expect(<String>[boxOf(tester, 0), boxOf(tester, 1)], <String>['', 'مسودة الثانية'], reason: 'the move was on the first case');
      expect(second().focusNode.hasFocus, isTrue, reason: 'emptying one case\'s box took the keyboard from another\'s');
      await _drainToasts(tester);

      await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
      await tester.enterText(find.byType(TextField, skipOffstage: false).at(1), 'مسودة الثانية بعد التعديل');
      await tapButton(tester, 'تمت المعالجة');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'resolved', 'action': 'adCorrected', 'note': 'حُذف الإعلان المخالف', 'seenStatus': 'inReview'});
      expect(<int>[find.text(_c1).evaluate().length, find.text(_c2).evaluate().length], <int>[0, 1], reason: 'the first case left');
      expect(boxOf(tester, 0), 'مسودة الثانية بعد التعديل', reason: 'the closing of the first took the second\'s draft');
      await _drainToasts(tester);
    });

    testWidgets('REFUSED MOVES: no network and any other failure are said, and the buttons come back; gone leaves (routed flips the card: its own test)', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected')]);
      await pump(tester, s);
      s.decision = (_) => throw http.ClientException('offline');
      await tapButton(tester, 'بدء المعالجة');
      expect(<int>[find.text(_c1).evaluate().length, find.text(kComplaintQueueRouted).evaluate().length, find.text(_offline).evaluate().length], <int>[1, 0, 1]);
      // L3: too many tries and a refused field say so, not «sign in as a moderator»; the buttons come back after each.
      s.decision = (_) => _refusal(429, 'rate_limited');
      await tapButton(tester, 'بدء المعالجة');
      expect(<int>[find.text(kApiMessages['rate_limited']!).evaluate().length, find.text(_failed).evaluate().length], <int>[1, 0]);
      s.decision = (_) => _refusal(400, 'validation_failed');
      await tapButton(tester, 'بدء المعالجة');
      expect(<int>[find.text(kApiMessages['validation_failed']!).evaluate().length, find.text(_failed).evaluate().length], <int>[1, 0]);
      s.decision = (_) => _refusal(500, 'internal');
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(_failed), findsOneWidget);
      expect(tester.widget<OutlinedButton>(find.widgetWithText(OutlinedButton, 'بدء المعالجة')).onPressed, isNotNull,
          reason: 'a failed move left its row\'s buttons disabled');
      s.decision = (_) => _refusal(404, 'not_found');
      await tapButton(tester, 'بدء المعالجة');
      expect(<int>[find.text(_c1).evaluate().length, find.text(kComplaintQueueGone).evaluate().length], <int>[0, 1]);
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b, SF-5). A colleague moved the case (or the complainant answered) between this screen's read and the press: the door refuses 409
    // `state_changed` and writes nothing. The case is still OPEN, so unlike a closed or a vanished one it STAYS, with the words typed; the register
    // is read again and the row comes back with the status it holds now. The fake is the OPT-IN door: a body that names no `seenStatus` is answered
    // 200, so a client that forgot the field meets no refusal and these are red.
    http.Response okMove(Map<String, dynamic> body) => http.Response(
        jsonEncode(<String, dynamic>{'complaint': _case(_c1, status: body['status'] as String, open: body['status'] != 'resolved' && body['status'] != 'rejected',
            action: body['action'] as String, note: (body['note'] as String?) ?? '')}),
        200,
        headers: _json);

    testWidgets('Q3: A LATE PRESS (409 state_changed) on an OPEN case: the case STAYS with the words typed, the owner\'s sentence is said, the register is read again and the row comes back as it stands now; nothing is spent, and the next press sends the new status', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      bool moved = false;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) => http.Response(
          jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[moved ? _row(_c1, status: 'inReview', action: 'adCorrected') : _row(_c1, action: 'adCorrected')], 'nextCursor': null}),
          200,
          headers: _json);
      s.decision = (Map<String, dynamic> body) {
        final http.Response r = stalePress(s.requests.last, held: 'inReview', ok: () => okMove(body));
        if (r.statusCode == 409) moved = true;
        return r;
      };
      await pump(tester, s);
      await tester.enterText(find.byType(TextField).first, 'يرجى توضيح تاريخ الواقعة');
      await tapButton(tester, 'بدء المعالجة');
      List<http.Request> posts() => <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts(), hasLength(1));
      expect(jsonDecode(posts().single.body), <String, dynamic>{'status': 'inReview', 'action': 'adCorrected', 'note': 'يرجى توضيح تاريخ الواقعة', 'seenStatus': 'received'});
      expect(find.text('تغيّرت حالة هذه الشكوى قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل السجل'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(find.text(_c1), findsOneWidget, reason: 'the case is still open: it STAYS');
      expect(boxOf(tester, 0), 'يرجى توضيح تاريخ الواقعة', reason: 'nothing was sent, so nothing is spent: the words typed stay');
      expect(s.said.where((String l) => l == _open).length, 2, reason: 'the register was read again');
      expect(find.text('بدء المعالجة'), findsNothing, reason: 'the row came back InReview: it no longer offers the move it already is');
      expect(find.text('تم حفظ القرار'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text(kComplaintQueueClosed), findsNothing, reason: 'the case is not closed');
      expect(find.text(_failed), findsNothing, reason: 'a refusal the page understands is not «failed»');
      await _drainToasts(tester);
      // The moderator corrects and presses again: what is sent is what the card draws now (a request for a clarification records only
      // itself, e2e E2).
      await pickAction(tester, 'طلب إيضاح من مقدم الشكوى');
      await tapButton(tester, 'طلب إيضاح');
      expect(posts(), hasLength(2));
      expect(jsonDecode(posts().last.body),
          <String, dynamic>{'status': 'awaitingComplainant', 'action': 'clarificationRequested', 'note': 'يرجى توضيح تاريخ الواقعة', 'seenStatus': 'inReview'});
      await _drainToasts(tester);
    });

    testWidgets('Q3: A LATE PRESS on a case whose FILE is open: the file stays open while the case still counts the same stages and files, and closes when it moved (a stage was added)', (WidgetTester tester) async {
      for (final bool added in <bool>[false, true]) {
        bool moved = false;
        final _Server s = _Server(<Map<String, dynamic>>[]);
        // The file `_case` holds two stages and two completed files.
        s.rows = (http.Request _) => http.Response(
            jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, status: moved ? 'inReview' : 'received', action: 'adCorrected', stages: moved && added ? 3 : 2, evidence: 2)], 'nextCursor': null}),
            200,
            headers: _json);
        s.decision = (Map<String, dynamic> body) {
          final http.Response r = stalePress(s.requests.last, held: 'inReview', ok: () => okMove(body));
          if (r.statusCode == 409) moved = true;
          return r;
        };
        await pump(tester, s);
        await openFile(tester);
        expect(find.text('السعر في الإعلان أقل من السعر الحقيقي'), findsOneWidget, reason: 'CONTROL: the file is open (added: $added)');
        await tester.enterText(find.byType(TextField).first, 'ملاحظة');
        await pickAction(tester, 'طلب إيضاح من مقدم الشكوى');
        await tapButton(tester, 'طلب إيضاح');
        expect(find.text('تغيّرت حالة هذه الشكوى قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل السجل'), findsOneWidget, reason: 'added: $added');
        expect(find.text('السعر في الإعلان أقل من السعر الحقيقي'), added ? findsNothing : findsOneWidget,
            reason: added ? 'a stage was added since: the file on screen is out of date, and is closed' : 'the case counts the same: the file stays open');
        await _drainToasts(tester);
        await tester.pumpWidget(const SizedBox.shrink());
        ModeratorSession.instance.forget();
      }
    });

    testWidgets('Q3: the server answers state_changed BEFORE routed for an open case: the owner\'s sentence is the toast, and the card that comes back routed says its own sentence once', (WidgetTester tester) async {
      bool moved = false;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) => http.Response(
          jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[moved ? _row(_c1, status: 'inReview', routed: true) : _row(_c1, action: 'adCorrected')], 'nextCursor': null}),
          200,
          headers: _json);
      s.decision = (Map<String, dynamic> body) {
        moved = true;
        return stateChanged();
      };
      await pump(tester, s);
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text('تغيّرت حالة هذه الشكوى قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل السجل'), findsOneWidget, reason: 'the case moved: that is what the toast says');
      expect(find.text(kComplaintQueueRouted), findsOneWidget, reason: 'the card says «routed» once (the row as read); a routed TOAST would make it two');
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b), the mutants S3 and S2: what a refusal on an OPEN case does while its quiet read is out, and what it lays over a read that began earlier.
    testWidgets('Q3: while the register is read again after a LATE PRESS, the case is still drawn with the words typed: the refusal takes nothing off the page, the read that comes back replaces it', (WidgetTester tester) async {
      final Completer<http.Response> again = Completer<http.Response>();
      int reads = 0;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) async => ++reads == 1
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, action: 'adCorrected')], 'nextCursor': null}), 200, headers: _json)
          : await again.future;
      s.decision = (Map<String, dynamic> body) => stateChanged();
      await pump(tester, s);
      await tester.enterText(find.byType(TextField).first, 'يرجى توضيح تاريخ الواقعة');
      await tapButton(tester, 'بدء المعالجة');
      expect(reads, 2, reason: 'CONTROL: the register is being read again, and that read is still out');
      expect(find.text('تغيّرت حالة هذه الشكوى قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل السجل'), findsOneWidget);
      expect(find.text(_c1), findsOneWidget, reason: 'the refusal took the case off the page before the read came back (a closed case leaves, a moved one does not)');
      expect(boxOf(tester, 0), 'يرجى توضيح تاريخ الواقعة', reason: 'the words typed went with it');
      again.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, status: 'inReview', action: 'adCorrected')], 'nextCursor': null}), 200, headers: _json));
      await _settle(tester);
      expect(find.text(_c1), findsOneWidget);
      expect(find.text('بدء المعالجة'), findsNothing, reason: 'the row that came back is the one drawn: it holds the status the case has now');
      await _drainToasts(tester);
    });

    testWidgets('Q3: a LATE PRESS refused while the open half is being read afresh (the moderator went to the closed half and back while the press was out): no change is laid over that read, so the row it brings, the status the case holds now, is the one drawn', (WidgetTester tester) async {
      final Completer<http.Response> verdict = Completer<http.Response>(), afresh = Completer<http.Response>();
      int opens = 0;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) async {
        if (req.url.queryParameters['open'] == 'false') return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[], 'nextCursor': null}), 200, headers: _json);
        return ++opens == 1
            ? http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, action: 'adCorrected')], 'nextCursor': null}), 200, headers: _json)
            : await afresh.future;
      };
      s.decision = (Map<String, dynamic> body) => verdict.future;
      await pump(tester, s);
      await tapButton(tester, 'بدء المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision', reason: 'CONTROL: the press is out');
      await tapText(tester, 'المغلقة');
      await tapText(tester, 'المفتوحة');
      expect(opens, 2, reason: 'CONTROL: the open half is being read afresh, the press still out');
      verdict.complete(stateChanged());
      await _settle(tester);
      expect(opens, 2, reason: 'a read is out, so the refusal asks for none: the one out is let finish');
      afresh.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, status: 'inReview', action: 'adCorrected')], 'nextCursor': null}), 200, headers: _json));
      await _settle(tester);
      expect(find.text(_c1), findsOneWidget);
      expect(find.text('بدء المعالجة'), findsNothing, reason: 'the refusal laid the row it was pressed on over the read that came back: the case shows the status it had');
      await _drainToasts(tester);
    });
    testWidgets('Q3: a LATE PRESS refused while the register\'s NEXT page is out (review SF-1): the refusal still reads the register again, so the row comes back with the status the case holds now and the stale move is no longer offered; the words typed stay', (WidgetTester tester) async {
      final Completer<http.Response> next = Completer<http.Response>();
      int tops = 0;
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) async {
        if (req.url.queryParameters['cursor'] != null) return await next.future;
        return ++tops == 1
            ? http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, action: 'adCorrected')], 'nextCursor': 'next-1'}), 200, headers: _json)
            : http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_c1, status: 'inReview', action: 'adCorrected')], 'nextCursor': null}), 200, headers: _json);
      };
      s.decision = (Map<String, dynamic> body) => stateChanged();
      await pump(tester, s);
      expect(s.said.last, '$_open&cursor=next-1', reason: 'CONTROL: the list end is drawn and its next page is out');
      await tester.enterText(find.byType(TextField).first, 'ملاحظة المشرف');
      await tapButton(tester, 'بدء المعالجة');
      expect(find.text(kComplaintQueueChanged), findsOneWidget, reason: 'CONTROL: the refusal was understood');
      expect(s.said.where((String l) => l == _open).length, 2, reason: 'the sentence says the register was read again: the next page under way must not swallow that read');
      next.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c2, subject: 'الثانية')], 'nextCursor': null}), 200, headers: _json));
      await _settle(tester);
      expect(find.text('بدء المعالجة'), findsNothing, reason: 'the row holds the status the case has now (inReview), not the one the stale page drew');
      expect(boxOf(tester, 0), 'ملاحظة المشرف', reason: 'nothing was sent, so the words typed are not spent');
      await _drainToasts(tester);
    });

    testWidgets('A CASE CLOSED SINCE THE PAGE WAS READ (Q9 409 closed: withdrawn, or closed by another moderator) leaves the open half, said in the site\'s words — never the sign-in sentence; the other case stays', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected'), _row(_c2, subject: 'الثانية')]);
      await pump(tester, s);
      s.decision = (_) => _refusal(409, 'conflict', 'closed');
      await tapButton(tester, 'بدء المعالجة');
      expect(<int>[
        find.text(_c1).evaluate().length,
        find.text(_c2).evaluate().length,
        find.text('أُغلقت هذه الشكوى قبل قرارك — لا يُتخذ قرار في شكوى مغلقة').evaluate().length,
        find.text(_failed).evaluate().length,
      ], <int>[0, 1, 1, 0]);
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a move (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, action: 'adCorrected')]);
      s.decision = (_) => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tapButton(tester, 'بدء المعالجة');
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ComplaintQueueApiPage).evaluate().length], <Object>[false, 0]);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('TWO READS REFUSED (403) a moment apart: the page leaves once, to the screen that opened it, and not past it', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1), _row(_c2)]);
      final Map<String, Completer<http.Response>> held = <String, Completer<http.Response>>{};
      s.file = (String n) => (held[n] = Completer<http.Response>()).future;
      await pump(tester, s, hub: true);
      for (final int i in <int>[0, 1]) {
        final Finder button = find.text(kComplaintQueueOpenFile, skipOffstage: false).at(i);
        await tester.ensureVisible(button);
        await tester.pump();
        await tester.tap(button);
        await tester.pump();
      }
      expect(held.keys.toList(), <String>[_c1, _c2]);
      held[_c1]!.complete(_refusal(403, 'forbidden', 'not_elevated'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(ComplaintQueueApiPage), findsOneWidget, reason: 'the page is on its way out, and still mounted');
      held[_c2]!.complete(_refusal(403, 'forbidden', 'not_elevated'));
      await _settle(tester);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ComplaintQueueApiPage).evaluate().length, find.text('لوحة الإشراف').evaluate().length],
          <Object>[false, 0, 1]);
    });

    testWidgets('THE REGISTER REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server refused = _Server(<Map<String, dynamic>>[]);
      refused.rows = (http.Request _) => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, refused);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ComplaintQueueApiPage).evaluate().length], <Object>[false, 0]);
      final _Server offline = _Server(<Map<String, dynamic>>[]);
      offline.rows = (http.Request _) => throw http.ClientException('offline');
      await pump(tester, offline);
      expect(find.text(_offline), findsOneWidget);
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request _) => _refusal(500, 'internal');
      await pump(tester, s);
      expect(find.text('تعذر تحميل الشكاوى — تأكد أنك مسجل بحساب مشرف'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_c1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text(_c1).evaluate().length], <Object>[2, 1]);
    });

    testWidgets('THE CLOSED HALF: read by Q7\'s open=false; a closed case is its record — closed when, how long, the action — with the note once its file is read, and no moves; and the empties\' words', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => http.Response(jsonEncode(<String, dynamic>{'items': <Object>[
            if (req.url.queryParameters['open'] == 'false') _row(_c1, status: 'resolved', open: false, action: 'adRemoved', clock: '3 أيام'),
          ]}), 200, headers: _json);
      s.file = (String n) => http.Response(jsonEncode(_case(n, status: 'resolved', open: false, action: 'adRemoved', note: 'حُذف الإعلان')), 200, headers: _json);
      await pump(tester, s);
      expect(find.text('لا توجد شكاوى مفتوحة'), findsOneWidget);
      await tester.tap(find.text('المغلقة'));
      await _settle(tester);
      expect(s.said, <String>[_open, _closed]);
      for (final String text in <String>['تمت المعالجة', 'مدة المعالجة 3 أيام', 'أُغلقت', '2026-11-02 12:30', '3 أيام', 'إزالة الإعلان من المنصة']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      expect(<int>[find.byType(TextField).evaluate().length, find.text('بدء المعالجة').evaluate().length, find.text('إغلاق دون إجراء').evaluate().length],
          <int>[0, 0, 0]);
      expect(find.text('حُذف الإعلان'), findsNothing);
      await openFile(tester);
      expect(find.text('حُذف الإعلان'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[]);
      await tester.fling(find.text(_c1), const Offset(0, 400), 1200);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await _settle(tester);
      expect(find.text('لم تُغلق أي شكوى بعد'), findsOneWidget);
    });

    testWidgets('A HALF CHANGED MID-READ: the old half\'s late answer is dropped', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      final Completer<http.Response> slow = Completer<http.Response>();
      s.rows = (http.Request req) => req.url.queryParameters['open'] == 'true'
          ? slow.future
          : Future<http.Response>.value(http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c2, status: 'rejected', open: false)]}), 200, headers: _json));
      await pump(tester, s);
      await tester.tap(find.text('المغلقة'));
      await _settle(tester);
      slow.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c1)]}), 200, headers: _json));
      await _settle(tester);
      expect(<int>[find.text(_c1).evaluate().length, find.text(_c2).evaluate().length], <int>[0, 1]);
    });

    testWidgets('PAGING: the list\'s end reads the next page by Q7\'s cursor; a case already shown is not drawn twice; a failed page is said once, stops the asking, and offers its retry at the end', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      int more = 0;
      s.rows = (http.Request req) {
        if (req.url.queryParameters['cursor'] == null) {
          return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c1, subject: 'الأولى')], 'nextCursor': 'next-1'}), 200, headers: _json);
        }
        return switch (++more) {
          1 => http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c1, subject: 'الأولى'), _row(_c2, subject: 'الثانية')], 'nextCursor': 'next-2'}), 200, headers: _json),
          2 => _refusal(500, 'internal'),
          _ => http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row('MK-2026-000103', subject: 'الثالثة')], 'nextCursor': null}), 200, headers: _json),
        };
      };
      await pump(tester, s);
      await tester.scrollUntilVisible(find.text('الثانية'), 300, scrollable: find.byType(Scrollable).last);
      await _settle(tester);
      expect(s.said.take(2), <String>[_open, '$_open&cursor=next-1']);
      expect(<int>[find.text('الأولى', skipOffstage: false).evaluate().length, find.text('الثانية').evaluate().length], <int>[1, 1]);
      // The list's end is built before it is scrolled to (a lazy list builds past its edge), so the
      // third page may already have been asked: the end is reached however far it is.
      await tester.drag(find.byType(Scrollable).last, const Offset(0, -3000));
      await _settle(tester);
      expect(s.said, <String>[_open, '$_open&cursor=next-1', '$_open&cursor=next-2']);
      expect(find.text('تعذر تحميل المزيد'), findsOneWidget);
      expect(find.byType(CircularProgressIndicator, skipOffstage: false), findsNothing, reason: 'the list ends at the page that failed');
      expect(find.text('إعادة المحاولة'), findsOneWidget, reason: 'the end looked like Q7\'s end: no retry was offered');
      await _drainToasts(tester);
      await tester.drag(find.byType(Scrollable).last, const Offset(0, -3000));
      await _settle(tester);
      expect(s.said.length, 3, reason: 'a failed page was asked again, and again');
      // Asked again by hand: the same cursor, and the register's end is its own.
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(s.said, <String>[_open, '$_open&cursor=next-1', '$_open&cursor=next-2', '$_open&cursor=next-2']);
      expect(<int>[find.text('الثالثة').evaluate().length, find.text('إعادة المحاولة').evaluate().length], <int>[1, 0]);
    });

    testWidgets('A FAILED NEXT PAGE, THEN THE ROWS EMPTIED BY THE MODERATOR\'S OWN CLOSURE, is the page\'s failure with its retry — never «لا توجد شكاوى مفتوحة» (rev22, F-1)', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[]);
      s.rows = (http.Request req) => Future<http.Response>.value(req.url.queryParameters['cursor'] == null
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c1, action: 'adRemoved')], 'nextCursor': 'next-1'}), 200, headers: _json)
          : _refusal(500, 'internal'));
      await pump(tester, s, size: const Size(1080, 2800));
      expect(s.said, <String>[_open, '$_open&cursor=next-1'], reason: 'CONTROL: the list\'s end is drawn, and its next page asked and failed');
      expect(find.text('إعادة المحاولة'), findsOneWidget);
      await _drainToasts(tester);
      await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
      await tapButton(tester, 'تمت المعالجة');
      await _settle(tester);
      expect(<int>[find.text(_c1).evaluate().length, find.text('لا توجد شكاوى مفتوحة').evaluate().length, find.text('تعذر تحميل المزيد').evaluate().length,
          find.text('إعادة المحاولة').evaluate().length], <int>[0, 0, 1, 1], reason: 'the register said that no case was open while the server held another');
      // The retry reads the register again from its first page.
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(s.said.where((String l) => l.startsWith('GET')).toList(), <String>[_open, '$_open&cursor=next-1', _open, '$_open&cursor=next-1']);
      await _drainToasts(tester);
    });

    for (final bool fails in <bool>[false, true]) {
      testWidgets('AN OPEN HALF EMPTIED BY THE MODERATOR\'S OWN CLOSURE while its next page is on the way says no empty register: it waits for the page${fails ? ', and a page that fails is the register\'s failure, with its retry' : ''} (rev22\'s lesson on the queues, Q-2)', (WidgetTester tester) async {
        final _Server s = _Server(<Map<String, dynamic>>[]);
        final Completer<http.Response> next = Completer<http.Response>();
        s.rows = (http.Request req) async => req.url.queryParameters['cursor'] == null
            ? http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c1, action: 'adRemoved')], 'nextCursor': 'next-1'}), 200, headers: _json)
            : await next.future;
        await pump(tester, s);
        expect(s.said.last, '$_open&cursor=next-1', reason: 'CONTROL: the list\'s end is drawn, and its next page asked');
        await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
        await tapButton(tester, 'تمت المعالجة');
        expect(<int>[find.text(_c1).evaluate().length, find.text('لا توجد شكاوى مفتوحة').evaluate().length], <int>[0, 0],
            reason: 'the register said that no case was open while the server held another');
        next.complete(fails
            ? _refusal(500, 'internal')
            : http.Response(jsonEncode(<String, dynamic>{'items': <Object>[_row(_c2, subject: 'الثانية')], 'nextCursor': null}), 200, headers: _json));
        await _settle(tester);
        if (fails) {
          expect(<int>[find.text('تعذر تحميل المزيد').evaluate().length, find.text('إعادة المحاولة').evaluate().length, find.text('لا توجد شكاوى مفتوحة').evaluate().length],
              <int>[1, 1, 0]);
        } else {
          expect(<int>[find.text('الثانية').evaluate().length, find.text('لا توجد شكاوى مفتوحة').evaluate().length], <int>[1, 0]);
        }
        await _drainToasts(tester);
      });
    }

    testWidgets('«ضد»: asked of C2 by the account complained about; one with no public page is said so; one with a page opens; a party with no account is not a link', (WidgetTester tester) async {
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1), _row(_c2, againstId: null, againstPhone: '+966552160051')]);
      final _Moderator users = await pump(tester, s);
      TextDecoration? drawn(String phone) => tester.widget<Text>(find.text(phone, skipOffstage: false)).style?.decoration;
      expect(<TextDecoration?>[drawn('+966552160051'), drawn(_againstPhone)], <TextDecoration?>[null, TextDecoration.underline],
          reason: 'a party with no account is drawn as text, not as a link that does nothing');
      await tapText(tester, '+966552160051');
      expect(users.asked, isEmpty);
      await tapText(tester, _againstPhone);
      expect(users.asked, <String>[_against]);
      expect(<int>[find.text(kReportQueueNoPage).evaluate().length, find.byType(EachWorkerPage).evaluate().length], <int>[1, 0]);
      await _drainToasts(tester);
      // C2's detail, as ContractorsApi.fetchProfile builds it: the whole profile, so the page reads nothing more.
      users.profile = (String id) async => UserModel.fromJson(<String, dynamic>{
            'apiId': id, 'name': 'مقاول التجربة', 'phone': _againstPhone, 'wasCustomer': false, 'publicProfile': true,
          });
      await tapText(tester, _againstPhone);
      expect(users.asked, <String>[_against, _against]);
      expect(find.byType(EachWorkerPage), findsOneWidget);
    });

    testWidgets('A PICTURE among the files: drawn in the card on the tap, through Q8\'s file door with the moderator\'s session, fetched from the store with no bearer, and let go of when the page closes', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1)]);
      await pump(tester, s);
      await openFile(tester);
      await tester.ensureVisible(find.text('صورة.jpg'));
      await tester.tap(find.text('صورة.jpg'));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/complaints/$_c1/evidence/1');
      expect(s.requests.last.headers['authorization'], 'Bearer acc');
      expect(s.store, <String>['/private/complaints/x.jpg']);
      final Image image = tester.widget<Image>(find.byType(Image));
      expect((image.image as PrivateImage).address, '/api/v1/admin/complaints/$_c1/evidence/1');
      const PrivateImageKey cached = PrivateImageKey('mod', '/api/v1/admin/complaints/$_c1/evidence/1');
      Navigator.of(tester.element(find.byType(ComplaintQueueApiPage))).pop();
      await _settle(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      expect(imageCache.containsKey(cached), isFalse, reason: 'the picture stayed in memory after the page closed');
    });

    testWidgets('A PDF among the files: Q8\'s file door asked with the moderator\'s session, the file fetched into memory and drawn on a page of the app\'s own — never handed to the phone\'s viewer (rev22, F-2); a refusal is said beside the case, and the lapse leaves', (WidgetTester tester) async {
      final List<String> launched = <String>[];
      const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
        if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
        return true;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
      final List<(Uint8List, String)> drawn = <(Uint8List, String)>[];
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      // The row counts what its file holds (two stages, two completed files), as Q7 counts them: the register is read
      // again when the PDF's page closes, and a file whose case came back with other counts is closed.
      final _Server s = _Server(<Map<String, dynamic>>[_row(_c1, stages: 2)]);
      await pump(tester, s, pdfView: (Uint8List bytes, String source) {
        drawn.add((bytes, source));
        return const Text('عارض PDF');
      });
      await openFile(tester);
      await tester.ensureVisible(find.text('عقد.pdf'));
      await tester.tap(find.text('عقد.pdf'));
      await _settle(tester);
      // The store's answer is a stream read on the real event loop, as a picture's is.
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/complaints/$_c1/evidence/2');
      expect(s.requests.last.headers['authorization'], 'Bearer acc');
      expect(launched, isEmpty, reason: 'the signed address went to the phone\'s viewer, which saved the file to Downloads');
      expect(s.store, <String>['/private/complaints/x.jpg'], reason: 'the file is fetched by the app, once, with the store\'s client');
      expect(<Object>[drawn.length, drawn.single.$1, drawn.single.$2], <Object>[1, _png, '/api/v1/admin/complaints/$_c1/evidence/2'],
          reason: 'the bytes fetched are what is drawn, keyed by the API\'s own address');
      expect(<int>[find.text('عارض PDF').evaluate().length, find.text('عقد.pdf').evaluate().length], <int>[1, 1], reason: 'a page of its own, titled by the file');
      tester.state<NavigatorState>(find.byType(Navigator).last).pop();
      await _settle(tester);
      expect(<int>[find.text('عارض PDF').evaluate().length, find.text(_c1).evaluate().length], <int>[0, 1]);
      expect(s.said.where((String l) => l == _open).length, 2, reason: 'the PDF\'s page closed: the register is read again');
      s.evidence = () => _refusal(404, 'not_found');
      await tester.tap(find.text('عقد.pdf'));
      await _settle(tester);
      expect(<int>[find.text(kComplaintQueueFileFailed).evaluate().length, find.text(_c1).evaluate().length], <int>[1, 1],
          reason: 'a file not there is the file\'s sentence; the case stays');
      s.evidence = () => _refusal(403, 'forbidden', 'not_elevated');
      await tester.tap(find.text('عقد.pdf'));
      await _settle(tester);
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ComplaintQueueApiPage).evaluate().length, launched.length, drawn.length],
          <Object>[false, 0, 0, 1]);
    });

    // PWR5-CPM (CP-UNITS): the box counts and stops in CODE POINTS, as the route does.
    noteBoxTests('the complaint queue\'s note box (on the card, «ما يُسجَّل في السجل ويصل لمقدم الشكوى»)', max: 1000, open: (WidgetTester tester) async {
      await pump(tester, _Server(<Map<String, dynamic>>[_row(_c1)]));
      return find.byType(TextField);
    });
  });
}
