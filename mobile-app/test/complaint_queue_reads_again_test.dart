// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «الشكاوى» READS AGAIN WHEN SHOWN AGAIN (the owner, 12 Nov 2026, first-hand: «update any page you navigate to it»,
// «every push FCM notification should refresh its relevant page»). The page of the party complained about («ضد»), or a
// PDF, closed above the register, or a push heard while it is shown, reads the half shown again from its first page,
// QUIETLY: the rows stay while the read runs (no spinner), and a failure keeps them and says nothing.
//
// What the moderator changed here while that read was out is laid over its answer: a case closed here stays out, and a
// case moved shows the door's row. A file left open stays open only where its case came back with the same counts; any
// other closes, and its pictures are let go of. No next page is asked while the read is out: its cursor belongs to the
// old walk, and the page it brought would land under the new first page.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/complaint_queue_api.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/signed_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/images/private_image.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/complaint_queue_api_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _c1 = 'MK-2026-000101';
const String _c2 = 'MK-2026-000102';
const String _c3 = 'MK-2026-000103';
const String _against = '01a0c1d2-0000-7000-8000-00000000b050';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _againstPhone = '+966552160050', _complainantPhone = '+966552160053';

const String _open = 'GET /admin/complaints?open=true&limit=20';
const String _closed = 'GET /admin/complaints?open=false&limit=20';
const String _offline = 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// Q7's row, every field it requires. It counts what [_case]'s file holds, as Q7 counts it (0360): two stages, and two
/// completed files (the third never finished uploading).
Map<String, dynamic> _row(String caseNumber,
        {String status = 'received', bool open = true, String subject = 'إعلان بسعر غير صحيح', String action = 'none',
        int stages = 2, int evidence = 2, bool routed = false}) =>
    <String, dynamic>{
      'caseNumber': caseNumber, 'status': status, 'statusLabel': 'x', 'isOpen': open, 'category': 'ad', 'categoryLabel': 'x',
      'subject': subject, 'complainantName': 'مشتكي التجربة', 'complainantPhone': _complainantPhone, 'againstPhone': _againstPhone,
      'againstId': _against, 'registeredAt': '2026-11-01T10:05:00.000Z', 'dueAt': '2026-11-08T10:05:00.000Z',
      'closedAt': open ? null : '2026-11-02T09:30:00.000Z', 'elapsedLabel': 'يومان', 'overdue': false, 'paused': false,
      'metSla': open ? null : true, 'lastAction': action, 'actionLabel': 'x', 'appealCount': 0, 'evidenceCount': evidence,
      'stageCount': stages, 'stuck': false, 'routed': routed,
    };

/// Q8's case: the row, and its file, its text naming the case.
Map<String, dynamic> _case(String caseNumber, {String status = 'received', bool open = true, String action = 'none', String note = ''}) =>
    <String, dynamic>{
      ..._row(caseNumber, status: status, open: open, action: action),
      'details': 'نص الشكوى $caseNumber', 'reference': 'P-1001', 'complainantEmail': 'a@mokawlon.test', 'source': 'app',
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

/// Q9's answer: the case as the door now holds it.
http.Response _decided(String caseNumber, Map<String, dynamic> body) => http.Response(
    jsonEncode(<String, dynamic>{
      'complaint': _case(caseNumber, status: body['status'] as String, open: body['status'] != 'resolved' && body['status'] != 'rejected',
          action: body['action'] as String, note: (body['note'] as String?) ?? ''),
    }),
    200,
    headers: _json);

/// One of Q7's answers.
FutureOr<http.Response> Function() _page(List<Object> rows, [String? next]) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows, 'nextCursor': next}), 200, headers: _json);

/// One transparent pixel.
final Uint8List _png = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');

class _Server {
  _Server(this.firsts);

  /// Q7's first pages, one per read in the order asked; past the end, the last again.
  final List<FutureOr<http.Response> Function()> firsts;
  int _firsts = 0;

  /// Q7's next pages, by cursor, each answered once in the order given.
  final Map<String, List<FutureOr<http.Response> Function()>> nexts = <String, List<FutureOr<http.Response> Function()>>{};

  FutureOr<http.Response> Function(String caseNumber, Map<String, dynamic> body) decision = _decided;

  /// The note on record Q8's file carries: what the complainant is reading, the last move's words.
  String fileNote = '';
  final List<String> said = <String>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      if (path.contains('/evidence/')) {
        return http.Response('', 302, headers: <String, String>{'location': 'https://store.test/private/complaints/x.jpg?sig=1'});
      }
      if (path.endsWith('/decision')) return decision(Uri.decodeComponent(path.split('/')[3]), jsonDecode(req.body) as Map<String, dynamic>);
      if (path.startsWith('/admin/complaints/')) {
        return http.Response(jsonEncode(_case(Uri.decodeComponent(path.substring('/admin/complaints/'.length)), note: fileNote)), 200, headers: _json);
      }
      final String? cursor = req.url.queryParameters['cursor'];
      if (cursor != null) {
        final List<FutureOr<http.Response> Function()>? left = nexts[cursor];
        return left == null || left.isEmpty ? _refusal(500, 'internal') : left.removeAt(0)();
      }
      final int i = _firsts++;
      return firsts[i < firsts.length ? i : firsts.length - 1]();
    }),
  );
  late final ComplaintQueueApi api = ComplaintQueueApi(client);
  late final SignedReads reads =
      SignedReads(client, keep: Duration.zero, store: MockClient((http.Request req) async => http.Response.bytes(_png, 200)));

  int count(String request) => said.where((String l) => l == request).length;
}

/// A review store that addresses nobody: these tests are about the register.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The moderator, whose profile reads (C2) answer [profile].
class _Moderator extends UsersCubit {
  _Moderator() : super() {
    contractorReviews = _NoHire();
  }
  Future<UserModel?> Function(String address) profile = (String _) async => null;
  @override
  Future<UserModel?> loadProfile(String address) => profile(address);

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage.end;
}

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

/// Some spinners never stop, so no pumpAndSettle. A second covers a page's transition (300 ms) with room.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// The register opened over a first page, as the hub opens it, so it is a page that can be covered.
///
/// [size] is the face: the Small_Phone's by default. The note box draws a counter now (PWR5-CPM: «N / 1000», in code points), which makes each card one row taller, so a test that reaches for the
/// SECOND card's box, or for the end of the list under a card, asks for a taller face: what it tests is the drafts and the retry, not the layout.
Future<_Moderator> _openRegister(WidgetTester tester, _Server s, {Size size = const Size(1080, 2400)}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Moderator users = _Moderator();
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) =>
          MaterialApp(navigatorKey: _nav, home: const Scaffold(body: Text('لوحة الإشراف'))),
    ),
  ));
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(
      builder: (_) => BlocProvider<UsersCubit>.value(value: users, child: ComplaintQueueApiPage(queue: s.api, reads: s.reads)))));
  await _settle(tester);
  return users;
}

Future<void> _cover(WidgetTester tester) async {
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _settle(tester);
  expect(find.text('صفحة فوقها'), findsOneWidget, reason: 'the page above is drawn, or nothing was covered');
}

Future<void> _heard(WidgetTester tester) async {
  ShownPageNudge.pushHeard();
  await _settle(tester);
}

/// A field just typed in scrolls its caret on screen after the frame, and a list mid-animation takes no taps: settled
/// first, then the button scrolled to and pressed.
Future<void> _tapButton(WidgetTester tester, String label, {bool answersTheClose = true}) async {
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

/// The first [text] built, scrolled to and tapped: the list's end sits below the screen under a tall card, where a tap
/// lands on nothing.
Future<void> _tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text, skipOffstage: false).first);
  await tester.pump();
  await tester.tap(find.text(text).first);
  await _settle(tester);
}

/// The register's own list: a note box is a Scrollable too.
Finder _list() => find.descendant(of: find.byType(RefreshIndicator), matching: find.byType(Scrollable)).first;

/// The list put back at its top without a drag: a drag at the top is a pull, and reads the register.
Future<void> _toTop(WidgetTester tester) async {
  tester.state<ScrollableState>(_list()).position.jumpTo(0);
  await _settle(tester);
}

PrivateImageKey _picture(String caseNumber) => PrivateImageKey('mod', '/api/v1/admin/complaints/$caseNumber/evidence/1');

void main() {
  // A tap that lands on nothing fails the test: one that missed let a test pass that never pressed the button it names.
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    ModeratorSession.instance.forget();
  });

  testWidgets('THE PARTY\'S PAGE («ضد») CLOSED above the register reads the half shown again from its first page, quietly: '
      'the rows stay, with no spinner, while the read is out, and its answer is drawn', (WidgetTester tester) async {
    final Completer<http.Response> again = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Object>[_row(_c1)]), () => again.future]);
    final _Moderator users = await _openRegister(tester, s);
    users.profile = (String id) async => UserModel.fromJson(<String, dynamic>{
          'apiId': id, 'name': 'مقاول التجربة', 'phone': _againstPhone, 'wasCustomer': false, 'publicProfile': true,
        });
    await tester.ensureVisible(find.text(_againstPhone));
    await tester.pump();
    await tester.tap(find.text(_againstPhone));
    await _settle(tester);
    expect(find.byType(EachWorkerPage), findsOneWidget);
    expect(s.count(_open), 1, reason: 'covered, the register reads nothing');
    _nav.currentState!.pop();
    await _settle(tester);
    expect(s.count(_open), 2, reason: 'shown again: the register read again');
    expect(<int>[find.text(_c1).evaluate().length, find.byType(CircularProgressIndicator).evaluate().length], <int>[1, 0],
        reason: 'the rows stay, and no spinner, while the read is out');
    again.complete(_page(<Object>[_row(_c1), _row(_c2, subject: 'شكوى جديدة')])());
    await _settle(tester);
    expect(find.text('شكوى جديدة', skipOffstage: false), findsOneWidget);
  });

  testWidgets('A PUSH HEARD while the register is shown reads it again; heard while a page covers it, it reads nothing until '
      'shown again, and then once', (WidgetTester tester) async {
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Object>[_row(_c1)])]);
    await _openRegister(tester, s);
    await _heard(tester);
    expect(s.count(_open), 2);
    await _cover(tester);
    await _heard(tester);
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'a covered register reads nothing');
    _nav.currentState!.pop();
    await _settle(tester);
    expect(s.count(_open), 3, reason: 'shown again: one read');
  });

  testWidgets('A QUIET READ THAT FAILS keeps the rows and says nothing; one refused for a lapsed step-up still leaves, once',
      (WidgetTester tester) async {
    ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1)]),
      () => _refusal(500, 'internal'),
      () => throw http.ClientException('offline'),
      () => _refusal(403, 'forbidden', 'not_elevated'),
      _page(<Object>[_row(_c1)]),
    ]);
    await _openRegister(tester, s);
    await _heard(tester);
    await _heard(tester);
    expect(s.count(_open), 3);
    expect(<int>[
      find.text(_c1).evaluate().length,
      find.textContaining('تعذر').evaluate().length,
      find.text(_offline).evaluate().length,
      find.text('إعادة المحاولة').evaluate().length,
    ], <int>[1, 0, 0, 0], reason: 'a quiet read that failed said so, or took the rows');
    // Refused: the page leaves; a push heard while it leaves reads nothing more.
    ShownPageNudge.pushHeard();
    for (int i = 0; i < 3; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(s.count(_open), 4, reason: 'the refused read');
    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(<Object>[
      s.count(_open),
      ModeratorSession.instance.isElevated,
      find.byType(ComplaintQueueApiPage).evaluate().length,
      find.text('لوحة الإشراف').evaluate().length,
    ], <Object>[4, false, 0, 1]);
  });

  for (final String how in <String>['closed here', 'closed since the page was read (409)', 'no longer there (404)']) {
    testWidgets('A CASE THAT LEFT THE OPEN HALF while the quiet read was out — $how — stays out when the read lands; the other '
        'case stays', (WidgetTester tester) async {
      final Completer<http.Response> again = Completer<http.Response>();
      final List<Object> rows = <Object>[_row(_c1, action: 'adRemoved'), _row(_c2, subject: 'الثانية')];
      final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(rows), () => again.future]);
      if (how.contains('409')) s.decision = (String n, Map<String, dynamic> body) => _refusal(409, 'conflict', 'closed');
      if (how.contains('404')) s.decision = (String n, Map<String, dynamic> body) => _refusal(404, 'not_found');
      await _openRegister(tester, s);
      await _heard(tester);
      expect(s.count(_open), 2, reason: 'the quiet read is out');
      await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
      await _tapButton(tester, 'تمت المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
      expect(find.text(_c1, skipOffstage: false), findsNothing, reason: 'the case left at once');
      again.complete(_page(rows)());
      await _settle(tester);
      expect(<int>[find.text(_c1, skipOffstage: false).evaluate().length, find.text('الثانية', skipOffstage: false).evaluate().length],
          <int>[0, 1], reason: 'the read was asked before the case left: its answer brought it back');
      await _drainToasts(tester);
    });
  }

  testWidgets('A CASE MOVED while the quiet read was out shows the row the door answered the move with, not the read\'s older '
      'one; a move made before a read was asked is that read\'s to show', (WidgetTester tester) async {
    final Completer<http.Response> again = Completer<http.Response>();
    final Completer<http.Response> later = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1, action: 'adCorrected')]),
      () => again.future,
      () => later.future,
    ]);
    await _openRegister(tester, s);
    await _heard(tester);
    await _tapButton(tester, 'بدء المعالجة');
    expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
    expect(find.text('قيد المعالجة'), findsOneWidget, reason: 'the door\'s row, at once');
    again.complete(_page(<Object>[_row(_c1, action: 'adCorrected')])());
    await _settle(tester);
    expect(<int>[find.text('قيد المعالجة').evaluate().length, find.text('مقيّدة ومستلمة').evaluate().length], <int>[1, 0],
        reason: 'the read was asked before the move landed: the door\'s row stands');
    await _drainToasts(tester);
    // Another moderator has asked the complainant since. This read was asked after the move: its row is the newer.
    await _heard(tester);
    later.complete(_page(<Object>[_row(_c1, status: 'awaitingComplainant', action: 'clarificationRequested')])());
    await _settle(tester);
    expect(<int>[find.text('بانتظار إيضاح من مقدم الشكوى').evaluate().length, find.text('قيد المعالجة').evaluate().length], <int>[1, 0],
        reason: 'a move made before the read was asked was laid over its answer, undoing what changed since');
  });

  // pwR5-B4b (0529). A routed card is the server's word about THIS moderator; a read says it afresh, both ways.
  testWidgets('A ROUTED CARD IS A READ\'S WORD, both ways: the tie lifted brings the moves back with the words typed before, and a tie made since says it '
      'with no press', (WidgetTester tester) async {
    const String typed = 'يرجى توضيح تاريخ الواقعة';
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1, action: 'adCorrected')]),
      // Read again after the 409 below: the tie was lifted meanwhile (the other moderators were taken off the list).
      _page(<Object>[_row(_c1, action: 'adCorrected')]),
      // And once more: a tie made since, said by the server before any press.
      _page(<Object>[_row(_c1, action: 'adCorrected', routed: true)]),
    ]);
    s.decision = (String n, Map<String, dynamic> body) => _refusal(409, 'conflict', 'routed');
    await _openRegister(tester, s);
    await tester.enterText(find.byType(TextField), typed);
    await _tapButton(tester, 'بدء المعالجة');
    await _drainToasts(tester);
    expect(<int>[
      find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      find.byType(TextField, skipOffstage: false).evaluate().length,
      find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
    ], <int>[1, 0, 0], reason: 'the 409 flipped the card');
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'the push read the register again');
    expect(<int>[
      find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
    ], <int>[0, 1], reason: 'the tie was lifted: the moves are back');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, typed, reason: 'what was typed before the refusal was kept for the day the moves came back');
    await _heard(tester);
    expect(s.count(_open), 3);
    expect(<int>[
      find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
    ], <int>[1, 0], reason: 'a tie made since was said by the next read, with no press');
  });

  testWidgets('A FLIP MADE WHILE A QUIET READ WAS OUT stays when that read lands with the older, free row; a flip made before a read was asked is that read\'s '
      'to undo', (WidgetTester tester) async {
    final Completer<http.Response> again = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1, action: 'adCorrected')]),
      () => again.future,
      _page(<Object>[_row(_c1, action: 'adCorrected')]),
    ]);
    s.decision = (String n, Map<String, dynamic> body) => _refusal(409, 'conflict', 'routed');
    await _openRegister(tester, s);
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'the quiet read is out');
    await _tapButton(tester, 'بدء المعالجة');
    await _drainToasts(tester);
    expect(find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false), findsOneWidget, reason: 'flipped at once');
    again.complete(_page(<Object>[_row(_c1, action: 'adCorrected')])());
    await _settle(tester);
    expect(<int>[
      find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
    ], <int>[1, 0], reason: 'the read was asked before the flip: its older row brought the moves back to a case the door refuses');
    // A read asked AFTER the flip is newer than it: it says what is true now.
    await _heard(tester);
    expect(s.count(_open), 3);
    expect(<int>[
      find.byKey(const ValueKey<String>('complaint-routed-$_c1'), skipOffstage: false).evaluate().length,
      find.text('بدء المعالجة', skipOffstage: false).evaluate().length,
    ], <int>[0, 1], reason: 'a flip made before the read was asked was laid over its answer, undoing what changed since');
  });

  testWidgets('A PULL asked while a closing move was on its way does not bring the case back when it lands after the move',
      (WidgetTester tester) async {
    final Completer<http.Response> decided = Completer<http.Response>();
    final Completer<http.Response> pulled = Completer<http.Response>();
    final List<Object> rows = <Object>[_row(_c1, action: 'adRemoved'), _row(_c2, subject: 'الثانية')];
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(rows), () => pulled.future]);
    s.decision = (String n, Map<String, dynamic> body) => decided.future;
    await _openRegister(tester, s);
    await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
    await _tapButton(tester, 'تمت المعالجة');
    expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
    await _toTop(tester);
    await tester.fling(_list(), const Offset(0, 400), 1200);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(s.count(_open), 2, reason: 'the pull is out');
    decided.complete(_decided(_c1, <String, dynamic>{'status': 'resolved', 'action': 'adRemoved', 'note': 'حُذف الإعلان المخالف'}));
    await _settle(tester);
    pulled.complete(_page(rows)());
    await _settle(tester);
    expect(<int>[find.text(_c1, skipOffstage: false).evaluate().length, find.text('الثانية', skipOffstage: false).evaluate().length],
        <int>[0, 1], reason: 'the pull was asked before the move landed: its answer brought the closed case back');
    await _drainToasts(tester);
  });

  // pwR5-B4. The device walk: a moderator asked the complainant for a clarification and the door accepted; the complainant
  // replied, a push read the register again, the moderator opened «ملف الشكوى», and the box showed the request again. A
  // closing pressed then sent the request to the complainant as the closing words.
  testWidgets('A CLARIFICATION ASKED, THE COMPLAINANT\'S REPLY HEARD, AND THE FILE OPENED: the box is empty throughout, and a closing '
      'pressed on it is stopped by the rule for a closing without words, nothing sent', (WidgetTester tester) async {
    const String asked = 'يرجى توضيح تاريخ الواقعة';
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1, status: 'inReview', action: 'adCorrected')]),
      // The complainant replied: a stage more, and the case is in review again.
      _page(<Object>[_row(_c1, status: 'inReview', action: 'clarificationRequested', stages: 3)]),
    ]);
    await _openRegister(tester, s);
    await tester.enterText(find.byType(TextField), asked);
    // e2e E2: a request for a clarification records only that action.
    await tester.tap(find.byType(DropdownButton<ComplaintAction>));
    await _settle(tester);
    await tester.tap(find.text('طلب إيضاح من مقدم الشكوى').last);
    await _settle(tester);
    await _tapButton(tester, 'طلب إيضاح');
    expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
    await _drainToasts(tester);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '', reason: 'the move was accepted');

    s.fileNote = asked; // the door's record holds the request as the last note, as the complainant reads it
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'the push read the register again');
    await _tapText(tester, kComplaintQueueOpenFile);
    expect(s.said.last, 'GET /admin/complaints/$_c1', reason: 'the file was opened');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, '',
        reason: 'the file of the case brought the request back into the box');

    final int posts = s.said.where((String l) => l.startsWith('POST')).length;
    await _tapButton(tester, 'تمت المعالجة');
    expect(s.said.where((String l) => l.startsWith('POST')).length, posts, reason: 'the clarification request was sent as the closing words');
    expect(find.textContaining('اكتب سبب الإغلاق'), findsOneWidget);
  });

  // pwR5-B4, review S1. The box is read-only while its case's move is out: words typed meanwhile are no draft for the next move and the
  // accept empties the box (they were wiped without a sign). The site disables its box while busy (ComplaintQueueApi.tsx:285).
  testWidgets('THE BOX IS READ-ONLY WHILE ITS CASE\'S MOVE IS OUT, nothing typed then is lost to the accept, and after it the box is empty '
      'and takes words again', (WidgetTester tester) async {
    final Completer<http.Response> held = Completer<http.Response>();
    Map<String, dynamic>? sent;
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Object>[_row(_c1, action: 'adCorrected')])]);
    s.decision = (String n, Map<String, dynamic> body) {
      sent = body;
      return held.future;
    };
    await _openRegister(tester, s);
    expect(tester.widget<TextField>(find.byType(TextField)).readOnly, isFalse, reason: 'a box with no move out takes words');
    await tester.enterText(find.byType(TextField), 'بدأنا دراسة الشكوى');
    await _tapButton(tester, 'بدء المعالجة');
    expect(s.said.last, 'POST /admin/complaints/$_c1/decision', reason: 'the move is out');
    expect(tester.widget<TextField>(find.byType(TextField)).readOnly, isTrue, reason: 'the box took words while its case\'s move was out');
    held.complete(_decided(_c1, sent!));
    await _settle(tester);
    expect(sent!['note'], 'بدأنا دراسة الشكوى');
    expect(<Object>[tester.widget<TextField>(find.byType(TextField)).readOnly, tester.widget<TextField>(find.byType(TextField)).controller!.text],
        <Object>[false, ''], reason: 'accepted: the box is empty and editable again');
    await _drainToasts(tester);
    await tester.enterText(find.byType(TextField), 'ملاحظة التالية');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'ملاحظة التالية');
  });

  // pwR5-B4. A case that left the open half takes its draft with it: if it comes back (an appeal reopened it), the box is empty.
  for (final String how in <String>['closed here', 'closed since the page was read (409)', 'no longer there (404)']) {
    testWidgets('A CASE THAT LEFT THE OPEN HALF — $how — and came back with the next read shows an EMPTY box; the other case\'s '
        'draft is where it was', (WidgetTester tester) async {
      final List<Object> rows = <Object>[_row(_c1, action: 'adRemoved'), _row(_c2, subject: 'الثانية')];
      final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(rows)]);
      if (how.contains('409')) s.decision = (String n, Map<String, dynamic> body) => _refusal(409, 'conflict', 'closed');
      if (how.contains('404')) s.decision = (String n, Map<String, dynamic> body) => _refusal(404, 'not_found');
      await _openRegister(tester, s, size: const Size(1080, 2800));
      await tester.enterText(find.byType(TextField).first, 'حُذف الإعلان المخالف');
      await tester.enterText(find.byType(TextField, skipOffstage: false).at(1), 'مسودتي للثانية');
      await _tapButton(tester, 'تمت المعالجة');
      expect(s.said.last, 'POST /admin/complaints/$_c1/decision');
      expect(find.text(_c1, skipOffstage: false), findsNothing, reason: 'the case left at once');
      await _drainToasts(tester);
      await _heard(tester);
      expect(s.count(_open), 2, reason: 'the register was read again');
      expect(find.text(_c1, skipOffstage: false), findsOneWidget, reason: 'the case is back in the open half');
      expect(<String>[
        for (int i = 0; i < 2; i++) tester.widget<TextField>(find.byType(TextField, skipOffstage: false).at(i)).controller!.text,
      ], <String>['', 'مسودتي للثانية'], reason: 'the first case\'s box held what it held when it left');
    });
  }

  for (final String how in <String>['a stage added', 'a file completed', 'the case gone from the list']) {
    testWidgets('AN OPENED FILE stays open where its case came back with the same counts — not read again, its picture kept; '
        'one whose case came back with $how is closed, and its picture let go of', (WidgetTester tester) async {
      imageCache
        ..clear()
        ..clearLiveImages();
      final _Server s = _Server(<FutureOr<http.Response> Function()>[
        _page(<Object>[_row(_c1), _row(_c2)]),
        _page(<Object>[
          _row(_c1),
          if (how == 'a stage added') _row(_c2, stages: 3),
          if (how == 'a file completed') _row(_c2, evidence: 3),
        ]),
      ]);
      await _openRegister(tester, s);
      for (final String n in <String>[_c1, _c2]) {
        // The first file still closed: the first case's, then the second's.
        await tester.scrollUntilVisible(find.text(kComplaintQueueOpenFile).first, 200, scrollable: _list());
        await tester.pump();
        await tester.tap(find.text(kComplaintQueueOpenFile).first);
        await _settle(tester);
        expect(find.text('نص الشكوى $n'), findsOneWidget, reason: 'the file of $n is open');
        await tester.ensureVisible(find.text('صورة.jpg', skipOffstage: false).last);
        await tester.pump();
        await tester.tap(find.text('صورة.jpg').last);
        await _settle(tester);
        await tester.ensureVisible(find.byType(Image, skipOffstage: false).last);
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
        await _settle(tester);
      }
      expect(<bool>[imageCache.containsKey(_picture(_c1)), imageCache.containsKey(_picture(_c2))], <bool>[true, true],
          reason: 'both pictures drawn, or the letting go below proves nothing');
      final List<int> looked = <int>[
        s.count('GET /admin/complaints/$_c1'), s.count('GET /admin/complaints/$_c1/evidence/1'),
        s.count('GET /admin/complaints/$_c2'), s.count('GET /admin/complaints/$_c2/evidence/1'),
      ];
      expect(looked, <int>[1, 1, 1, 1]);

      await _heard(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await _settle(tester);
      expect(s.count(_open), 2);
      expect(<bool>[imageCache.containsKey(_picture(_c1)), imageCache.containsKey(_picture(_c2))], <bool>[true, false],
          reason: 'only the picture of the file still open stays in memory');
      await _toTop(tester);
      expect(find.text('نص الشكوى $_c1'), findsOneWidget, reason: 'the first case came back with the same counts: its file stays open');
      if (how == 'the case gone from the list') {
        // One case in the list and no next page: the list is built whole, so this absence is not a row past the build line.
        expect(find.text(_c2, skipOffstage: false), findsNothing);
      } else {
        await tester.scrollUntilVisible(find.text(_c2), 200, scrollable: _list());
        await _settle(tester);
        expect(find.text(how == 'a stage added' ? '3 مراحل · مرفقان' : 'مرحلتان · 3 مرفقات', skipOffstage: false), findsOneWidget,
            reason: 'the row as Q7 now counts it');
        expect(find.text('نص الشكوى $_c2', skipOffstage: false), findsNothing, reason: 'its file is closed');
        // Opened again by hand: read again, and its picture waits for a tap.
        await tester.scrollUntilVisible(find.text(kComplaintQueueOpenFile).first, 200, scrollable: _list());
        await tester.pump();
        await tester.tap(find.text(kComplaintQueueOpenFile).first);
        await _settle(tester);
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await _settle(tester);
        expect(<int>[s.count('GET /admin/complaints/$_c2'), s.count('GET /admin/complaints/$_c2/evidence/1')], <int>[2, 1],
            reason: 'a picture let go of was looked at again without a tap');
      }
      expect(<int>[s.count('GET /admin/complaints/$_c1'), s.count('GET /admin/complaints/$_c1/evidence/1')], <int>[1, 1],
          reason: 'the file kept open was read again, or its picture looked at again');
    });
  }

  testWidgets('THE LIST\'S END asks no next page while a quiet read is out — its cursor belongs to the old walk; once the read '
      'lands, the end asks with the cursor it brought', (WidgetTester tester) async {
    final Completer<http.Response> again = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Object>[_row(_c1)], 'n1'), () => again.future]);
    s.nexts['n1'] = <FutureOr<http.Response> Function()>[() => _refusal(500, 'internal')];
    s.nexts['n2'] = <FutureOr<http.Response> Function()>[_page(<Object>[_row(_c2, subject: 'الثانية')])];
    await _openRegister(tester, s, size: const Size(1080, 2800));
    expect(<int>[s.count('$_open&cursor=n1'), find.text('إعادة المحاولة').evaluate().length], <int>[1, 1],
        reason: 'the next page failed, and its end offers the retry');
    await _drainToasts(tester);
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'the quiet read is out');
    await _tapText(tester, 'إعادة المحاولة');
    expect(s.count('$_open&cursor=n1'), 1, reason: 'a next page asked while the read is out lands under its first page');
    again.complete(_page(<Object>[_row(_c1)], 'n2')());
    await _settle(tester);
    expect(<int>[s.count('$_open&cursor=n1'), s.count('$_open&cursor=n2')], <int>[1, 1]);
    expect(find.text('الثانية', skipOffstage: false), findsOneWidget);
  });

  testWidgets('A QUIET READ THAT FAILS while the list\'s end waited on it: the end asks again, with the cursor it had',
      (WidgetTester tester) async {
    final Completer<http.Response> again = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[_page(<Object>[_row(_c1)], 'n1'), () => again.future]);
    s.nexts['n1'] = <FutureOr<http.Response> Function()>[() => _refusal(500, 'internal'), _page(<Object>[_row(_c2, subject: 'الثانية')])];
    await _openRegister(tester, s);
    await _drainToasts(tester);
    await _heard(tester);
    await _tapText(tester, 'إعادة المحاولة');
    expect(s.count('$_open&cursor=n1'), 1);
    again.complete(_refusal(500, 'internal'));
    await _settle(tester);
    expect(s.count('$_open&cursor=n1'), 2, reason: 'the end drawn while the read was out asked nothing, and nothing drew it again');
    expect(find.text('الثانية', skipOffstage: false), findsOneWidget);
  });

  testWidgets('NOTHING IS READ AGAIN before the first read answers, nor while a next page is out; that page joins the list',
      (WidgetTester tester) async {
    final Completer<http.Response> first = Completer<http.Response>();
    final Completer<http.Response> more = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[() => first.future, _page(<Object>[_row(_c1)])]);
    s.nexts['n1'] = <FutureOr<http.Response> Function()>[() => more.future];
    await _openRegister(tester, s);
    await _heard(tester);
    expect(s.count(_open), 1, reason: 'the first read is out');
    first.complete(_page(<Object>[_row(_c1)], 'n1')());
    await _settle(tester);
    expect(s.count('$_open&cursor=n1'), 1, reason: 'the next page is out');
    await _heard(tester);
    expect(s.count(_open), 1, reason: 'a read from the top would drop the page on its way');
    more.complete(_page(<Object>[_row(_c2, subject: 'الثانية')])());
    await _settle(tester);
    expect(find.text('الثانية', skipOffstage: false), findsOneWidget);
    await _heard(tester);
    expect(s.count(_open), 2, reason: 'nothing out: the push reads');
  });

  testWidgets('THE CLOSED HALF reads itself again', (WidgetTester tester) async {
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1)]),
      _page(<Object>[_row(_c2, status: 'resolved', open: false, action: 'adRemoved')]),
    ]);
    await _openRegister(tester, s);
    await tester.tap(find.text('المغلقة'));
    await _settle(tester);
    await _heard(tester);
    expect(s.said, <String>[_open, _closed, _closed]);
  });

  testWidgets('A QUIET READ OVERTAKEN by a change of half is dropped when it lands, and the half shown asks its own next page',
      (WidgetTester tester) async {
    final Completer<http.Response> slow = Completer<http.Response>();
    final _Server s = _Server(<FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c1)]),
      () => slow.future,
      _page(<Object>[_row(_c2, status: 'resolved', open: false, action: 'adRemoved', subject: 'المغلقة الأولى')], 'k1'),
    ]);
    s.nexts['k1'] = <FutureOr<http.Response> Function()>[
      _page(<Object>[_row(_c3, status: 'resolved', open: false, action: 'adRemoved', subject: 'المغلقة الثانية')]),
    ];
    await _openRegister(tester, s);
    await _heard(tester);
    await tester.tap(find.text('المغلقة'));
    await _settle(tester);
    expect(s.said, <String>[_open, _open, _closed, '$_closed&cursor=k1'],
        reason: 'the closed half\'s end asks its next page while the open half\'s quiet read is still out');
    slow.complete(_page(<Object>[_row(_c1)])());
    await _settle(tester);
    expect(<int>[
      find.text('المغلقة الأولى', skipOffstage: false).evaluate().length,
      find.text('المغلقة الثانية', skipOffstage: false).evaluate().length,
      find.text(_c1, skipOffstage: false).evaluate().length,
    ], <int>[1, 1, 0]);
  });
}
