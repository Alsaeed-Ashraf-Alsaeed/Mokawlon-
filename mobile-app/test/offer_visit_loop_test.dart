// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The visit's loop, the block's lift and the hire's count, in the app (offrw B7; migration 0521; the owner: «make sure to handle all the cases around it and the loops»).
// Every word expected is written out here, never read from the page's code.
//
//   APP-VISIT-CARD     a proposer whose proposal waits sees NO door (the server answers `visit_waiting`); an expired proposal offers another; where the project takes no visit (closed, a block) the
//                      card says why and draws neither «يناسبني» nor a proposal, and KEEPS «لا يناسبني» (a decline always passes).
//   APP-VISIT-LOCK     which offers and projects take a visit: a pending offer of an open project, the hired offer of a project under way, no block, no takedown.
//   APP-VISIT-LINE     «بانتظار تأكيدك» / «بانتظار ردك» only where the answer can be given: not over a closed project or a blocked pair (the path's step, «عروضي»'s line, the header's rule).
//   APP-VISIT-ENDED    a booked visit a closing ended reads «أُلغيت المعاينة» on «عروضي» too, and a block ends one.
//   APP-VISIT-DOOR     the visit door's refusals through runOfferDoor: a 409 says its sentence and the page reads ONCE; a 429 says its sentence, reads NOTHING, and the send waits.
//   APP-HIRE-SEEN      the hire sends the number of steps the page read (`seenChanges`); a 409 offer_moved says the GENERIC sentence (the owner, 26 Nov 2026) and reads once.
//   APP-BLOCK-LIFT     the lift of a block refused (429 unblock_limit): the block is put back, the sentence is said, nothing is read again, nothing is kept to send again.
//   APP-MSG-B7         the five new sentences, in the table that says each.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_api.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/quotes/offer_updates.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// UTC, so the clock is the same on a phone in any zone.
final DateTime _now = DateTime.utc(2026, 11, 24, 12);

AskedService _project({String status = 'open', bool takenDown = false, bool blockedByMe = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _now.subtract(const Duration(days: 3)).toIso8601String(), 'isOpen': status == 'open',
      'status': status, 'services': <String>['سباك'], 'applicationsCount': 3, 'takenDown': takenDown, 'customerBlockedByCaller': blockedByMe,
    });

ServiceApplication _offer({String status = 'pending', String visit = 'none', bool byMe = true, Duration? at, List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[]}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorId': 'c1', 'contractorName': 'سعيد الغامدي', 'status': status, 'price': 42000, 'durationDays': 0,
      'message': 'رسالتي للعميل', 'date': _now.subtract(const Duration(days: 2)).toIso8601String(), 'warranty': '',
      'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'rounds': const <dynamic>[], 'changes': changes,
      if (at != null) 'visitAt': _now.add(at).toIso8601String(),
      'visitStatus': visit, 'visitProposedByMe': byMe,
    });

/// [width] is the child's; [viewWidth] and [viewHeight] are the PHONE's (logical pixels), which default to a tall view as wide as the child.
Future<void> _pump(WidgetTester tester, Widget child, {double width = 360, double scale = 1.0, double? viewWidth, double viewHeight = 3000}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size((viewWidth ?? width) * 3, viewHeight * 3);
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: SizedBox(width: width, child: child)))),
    ),
  ));
  await tester.pump();
}

class _Moves {
  final List<DateTime> proposed = <DateTime>[];
  final List<bool> answered = <bool>[];
}

Widget _card(ServiceApplication a, _Moves m, {String? shutLine}) => SiteVisitCard(
      application: a,
      myPhone: '',
      now: _now,
      shutLine: shutLine,
      onPropose: m.proposed.add,
      onRespond: m.answered.add,
    );

void main() {
  setUpAll(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDownAll(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('APP-VISIT-CARD: the card draws only the doors the server will open', () {
    testWidgets('MY proposal waits: no «اقترح موعدًا آخر», no answers, the line says whose answer it waits on', (WidgetTester tester) async {
      final _Moves m = _Moves();
      await _pump(tester, _card(_offer(visit: 'proposed', byMe: true, at: const Duration(days: 2)), m));
      expect(find.text('بانتظار رد الطرف الآخر على الموعد المقترح.'), findsOneWidget);
      expect(find.text('اقترح موعدًا آخر'), findsNothing, reason: 'the server answers visit_waiting: no door is drawn');
      expect(find.text('يناسبني'), findsNothing);
      expect(find.text('لا يناسبني'), findsNothing);
      expect(find.byType(OutlinedButton), findsNothing);
    });

    testWidgets('the OTHER side\'s proposal: «يناسبني» and «لا يناسبني», each reaching its callback', (WidgetTester tester) async {
      final _Moves m = _Moves();
      await _pump(tester, _card(_offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), m));
      await tester.tap(find.text('يناسبني'));
      await tester.tap(find.text('لا يناسبني'));
      expect(m.answered, <bool>[true, false]);
    });

    testWidgets('an EXPIRED proposal of mine reads as expired and offers another (the server lets it: the proposal has expired)', (WidgetTester tester) async {
      final _Moves m = _Moves();
      await _pump(tester, _card(_offer(visit: 'proposed', byMe: true, at: const Duration(days: -1)), m));
      expect(find.text('انتهى الموعد المقترح. اقترح موعدًا آخر.'), findsOneWidget);
      expect(find.text('اقترح موعدًا آخر'), findsOneWidget);
    });

    testWidgets('SHUT (project closed or a block): the line says why; the other side\'s proposal keeps ONLY «لا يناسبني», and it reaches its callback; no confirmation, no proposal', (WidgetTester tester) async {
      for (final String line in <String>[kVisitClosedLine, kVisitBlockedLine, kVisitGoneLine]) {
        final _Moves m = _Moves();
        await _pump(tester, _card(_offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), m, shutLine: line));
        expect(find.byKey(const ValueKey<String>('visitShutLine')), findsOneWidget);
        expect(find.text(line), findsOneWidget);
        expect(find.text('يناسبني'), findsNothing, reason: 'a confirmation is refused over a shut project: not drawn');
        expect(find.text('اقترح موعدًا آخر'), findsNothing);
        expect(find.text('لا يناسبني'), findsOneWidget, reason: 'a decline always passes');
        await tester.tap(find.text('لا يناسبني'));
        expect(m.answered, <bool>[false]);
      }
    });

    testWidgets('SHUT: a visit of mine that waits, a confirmed one and a declined one draw the line and no door at all', (WidgetTester tester) async {
      for (final String state in <String>['proposed', 'confirmed', 'declined']) {
        final _Moves m = _Moves();
        await _pump(tester, _card(_offer(visit: state, byMe: true, at: const Duration(days: 2)), m, shutLine: kVisitClosedLine));
        expect(find.text(kVisitClosedLine), findsOneWidget, reason: state);
        expect(find.byType(OutlinedButton), findsNothing, reason: state);
        expect(find.byType(ElevatedButton), findsNothing, reason: state);
      }
    });

    // B7 review B, LOW-8: the view is a PHONE's (320 x 568), not a 3000-high strip, and the card is as wide as the path gives it (262), then drawn inside the path itself (QuoteJourney).
    final List<(String?, String, bool)> scaleCases = <(String?, String, bool)>[
      (kVisitClosedLine, 'proposed', false), (kVisitBlockedLine, 'proposed', false), (kVisitGoneLine, 'proposed', false),
      (kVisitClosedLine, 'confirmed', true), (null, 'proposed', true), (null, 'proposed', false),
    ];

    testWidgets('APP-SCALE: the card, 262 wide in a 320 x 568 phone at text x1.3, with each of its new lines and its doors, draws without an overflow (a Flutter overflow is an exception, and fails the test)',
        (WidgetTester tester) async {
      for (final (String? line, String visit, bool byMe) in scaleCases) {
        await _pump(tester, _card(_offer(visit: visit, byMe: byMe, at: const Duration(days: 2)), _Moves(), shutLine: line),
            width: 262, viewWidth: 320, viewHeight: 568, scale: 1.3);
        expect(find.byType(SiteVisitCard), findsOneWidget, reason: 'CONTROL: the card is drawn: $line / $visit / mine: $byMe');
        expect(tester.takeException(), isNull, reason: '$line / $visit / mine: $byMe');
      }
    });

    testWidgets('APP-SCALE: the same cards INSIDE the path (QuoteJourney, as the contractor\'s page draws them) in a 320 x 568 phone at text x1.3 draw without an overflow', (WidgetTester tester) async {
      for (final (String? line, String visit, bool byMe) in scaleCases) {
        final ServiceApplication offer = _offer(visit: visit, byMe: byMe, at: const Duration(days: 2));
        await _pump(tester, QuoteJourney(application: offer, project: _project(), myPhone: '', now: _now, visit: _card(offer, _Moves(), shutLine: line)),
            width: 320, viewHeight: 568, scale: 1.3);
        expect(find.byType(SiteVisitCard), findsOneWidget, reason: 'CONTROL: the card is drawn inside the path: $line / $visit / mine: $byMe');
        expect(tester.takeException(), isNull, reason: '$line / $visit / mine: $byMe');
      }
    });

    testWidgets('NOT shut: a confirmed visit offers «تغيير الموعد» and a declined one «اقترح موعدًا جديدًا» as before (the loop did not take the doors that stay)', (WidgetTester tester) async {
      final _Moves m = _Moves();
      await _pump(tester, _card(_offer(visit: 'confirmed', byMe: true, at: const Duration(days: 2)), m));
      expect(find.text('تغيير الموعد'), findsOneWidget);
      await _pump(tester, _card(_offer(visit: 'declined', byMe: true, at: const Duration(days: 2)), m));
      expect(find.text('اقترح موعدًا آخر'), findsOneWidget);
    });
  });

  group('APP-VISIT-LOCK: a visit is arranged where the server arranges one', () {
    test('a pending offer of an OPEN project, and the hired offer of a project UNDER WAY; nothing else', () {
      expect(visitArrangeLock(_offer(), _project()), isNull);
      expect(visitArrangeLock(_offer(status: 'approved'), _project(status: 'inProgress')), isNull);
      expect(visitArrangeLock(_offer(), _project(status: 'closed')), kVisitClosedLine);
      expect(visitArrangeLock(_offer(), _project(status: 'inProgress')), kVisitClosedLine, reason: 'a pending offer on a project under way is a hire\'s rival: closed');
      expect(visitArrangeLock(_offer(status: 'approved'), _project(status: 'completed')), kVisitClosedLine);
      expect(visitArrangeLock(_offer(status: 'approved'), _project(status: 'closed')), kVisitClosedLine, reason: 'a cancelled project');
      expect(visitArrangeLock(_offer(), _project(takenDown: true)), 'لا يمكن ترتيب معاينة الآن لأن المشروع غير متاح');
      expect(visitArrangeLock(_offer(), _project(), pairBlocked: true), 'لا يمكن ترتيب معاينة لأنك حظرت هذا الحساب. يمكنك إلغاء الحظر من «الحسابات المحظورة»');
      expect(visitArrangeLock(_offer(), _project(blockedByMe: true)), 'لا يمكن ترتيب معاينة لأنك حظرت هذا الحساب. يمكنك إلغاء الحظر من «الحسابات المحظورة»', reason: 'the contractor\'s own block of the customer');
    });
  });

  group('APP-VISIT-LINE: «بانتظار تأكيدك» is said only where it can be answered', () {
    // [shut] is what the production callers pass: `visitArrangeLock(offer, project, pairBlocked) != null`; left null it is «the project is closed or the pair is blocked».
    OfferPathItem step(ServiceApplication q, {required bool customer, bool closed = false, bool blocked = false, bool? shut, Widget? card}) => offerPathItems(q,
            viewerIsCustomer: customer, now: _now, projectClosed: closed, pairBlocked: blocked, visitShut: shut ?? (closed || blocked), visit: card ?? const SizedBox())
        .singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);

    test('the other side\'s proposal, over an OPEN project: «بانتظار تأكيدك» and the step is the one that waits on the viewer', () {
      final OfferPathItem i = step(_offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), customer: true);
      expect(i.sub, '26 نوفمبر — بانتظار تأكيدك');
      expect(i.now, isTrue);
    });

    test('the same proposal over a CLOSED project, or a BLOCKED pair: the date alone, the step waits on nobody, the card (with its decline) stays', () {
      for (final bool closed in <bool>[true, false]) {
        final OfferPathItem i = step(_offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), customer: false, closed: closed, blocked: !closed);
        expect(i.sub, '26 نوفمبر', reason: 'closed: $closed');
        expect(i.now, isFalse, reason: 'closed: $closed');
        expect(i.child, isNotNull, reason: 'the card stays, for its decline');
      }
    });

    test('MY proposal that waits keeps «بانتظار رد X» (it asks nothing of the viewer); an expired one over a shut project does not offer another', () {
      expect(step(_offer(visit: 'proposed', byMe: true, at: const Duration(days: 2)), customer: false, closed: true).sub, '26 نوفمبر — بانتظار رد العميل');
      expect(step(_offer(visit: 'proposed', byMe: true, at: const Duration(days: -1)), customer: false).sub, '23 نوفمبر — اقترح موعدًا آخر');
      expect(step(_offer(visit: 'proposed', byMe: true, at: const Duration(days: -1)), customer: false, closed: true).sub, '23 نوفمبر',
          reason: 'no «اقترح موعدًا آخر» where the server will not take one');
    });

    test('B7 MEDIUM-3: the HIRED offer of a project UNDER WAY is not shut: the path says «بانتظار تأكيدك» and waits on the viewer, an expired one offers another; «عروضي» keeps «بانتظار ردك»', () {
      // `projectClosed` is `!project.isOpen`, TRUE for a project under way: the rule is the card's (visitArrangeLock), which the callers pass as `visitShut`.
      final ServiceApplication hired = _offer(status: 'approved', visit: 'proposed', byMe: false, at: const Duration(days: 2));
      final AskedService underWay = _project(status: 'inProgress');
      expect(underWay.isOpen, isFalse);
      expect(visitArrangeLock(hired, underWay), isNull, reason: 'the card draws its doors there');
      final OfferPathItem i = step(hired, customer: false, closed: !underWay.isOpen, shut: visitArrangeLock(hired, underWay) != null);
      expect(i.sub, '26 نوفمبر — بانتظار تأكيدك');
      expect(i.now, isTrue);
      final ServiceApplication expiredHired = _offer(status: 'approved', visit: 'proposed', byMe: true, at: const Duration(days: -1));
      expect(step(expiredHired, customer: false, closed: true, shut: visitArrangeLock(expiredHired, underWay) != null).sub, '23 نوفمبر — اقترح موعدًا آخر');
      // and the same offer once the project is finished: shut, as the card says
      final AskedService finished = _project(status: 'completed');
      expect(step(hired, customer: false, closed: true, shut: visitArrangeLock(hired, finished) != null).sub, '26 نوفمبر');
      // «عروضي»: the visit's own lock, not the price talk's (a hired offer's standing is never «نشط»)
      final OfferUpdate line = offerUpdatesFor(hired, locked: true, visitLocked: false).singleWhere((OfferUpdate u) => u.what == 'visit');
      expect(<Object>[line.tag, line.tone], <Object>['بانتظار ردك', OfferUpdateTone.owed]);
      expect(offerUpdatesFor(hired, locked: true).singleWhere((OfferUpdate u) => u.what == 'visit').tag, '', reason: 'left null it follows the price talk\'s lock (the old reading)');
    });

    test('«عروضي»: his answer is owed only where he can give it; over a closed project the line says the visit and asks nothing, and the card is not amber', () {
      final ServiceApplication q = _offer(visit: 'proposed', byMe: false, at: const Duration(days: 2));
      final OfferUpdate open = offerUpdatesFor(q).singleWhere((OfferUpdate u) => u.what == 'visit');
      expect(<Object>[open.title, open.tag, open.tone], <Object>['العميل طلب معاينة للموقع', 'بانتظار ردك', OfferUpdateTone.owed]);
      final OfferUpdate shut = offerUpdatesFor(q, locked: true).singleWhere((OfferUpdate u) => u.what == 'visit');
      expect(<Object>[shut.title, shut.tag, shut.tone], <Object>['العميل طلب معاينة للموقع', '', OfferUpdateTone.plain]);
      // and the customer's proposal that waits on him: unchanged either way
      final OfferUpdate mine = offerUpdatesFor(_offer(visit: 'proposed', byMe: true, at: const Duration(days: 2)), locked: true).singleWhere((OfferUpdate u) => u.what == 'visit');
      expect(mine.tag, 'بانتظار تأكيد العميل');
    });
  });

  group('B7 MEDIUM-4: a shut card tells nobody to do what its own line says cannot be done', () {
    testWidgets('the four states: expired, declined, no visit yet, and the other side\'s proposal, each with the line under it and NO invitation above it', (WidgetTester tester) async {
      const List<String> invitations = <String>['اقترح موعدًا آخر', 'اقترح موعدًا جديدًا', 'حدد موعدًا', 'هل يناسبك'];
      for (final (String what, ServiceApplication offer, String? detail, String? button) in <(String, ServiceApplication, String?, String?)>[
        ('expired', _offer(visit: 'proposed', byMe: true, at: const Duration(days: -1)), 'انتهى الموعد المقترح.', null),
        ('declined', _offer(visit: 'declined', byMe: true, at: const Duration(days: 2)), 'لم يناسب الموعد السابق.', null),
        ('no visit yet', _offer(visit: 'none'), null, null),
        ('the other side proposed', _offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), 'الطرف الآخر يقترح هذا الموعد.', 'لا يناسبني'),
      ]) {
        await _pump(tester, _card(offer, _Moves(), shutLine: kVisitClosedLine));
        expect(find.text(kVisitClosedLine), findsOneWidget, reason: what);
        if (detail != null) expect(find.text(detail), findsOneWidget, reason: '$what: what happened');
        for (final String invite in invitations) {
          expect(find.textContaining(invite), findsNothing, reason: '$what: no «$invite» above a line that says it cannot be done');
        }
        expect(button == null ? find.byType(OutlinedButton) : find.text(button), button == null ? findsNothing : findsOneWidget, reason: what);
      }
    });

    testWidgets('NOT shut, the four states keep their invitations (the control)', (WidgetTester tester) async {
      for (final (ServiceApplication offer, String line) in <(ServiceApplication, String)>[
        (_offer(visit: 'proposed', byMe: true, at: const Duration(days: -1)), 'انتهى الموعد المقترح. اقترح موعدًا آخر.'),
        (_offer(visit: 'declined', byMe: true, at: const Duration(days: 2)), 'لم يناسب الموعد السابق. اقترح موعدًا جديدًا.'),
        (_offer(visit: 'none'), 'معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا يبقى مكتوبًا عند الطرفين.'),
        (_offer(visit: 'proposed', byMe: false, at: const Duration(days: 2)), 'الطرف الآخر يقترح هذا الموعد — هل يناسبك؟'),
      ]) {
        await _pump(tester, _card(offer, _Moves()));
        expect(find.text(line), findsOneWidget, reason: line);
      }
    });
  });

  group('B7 MEDIUM-5: the contractor\'s own path (QuoteJourney, the production caller) knows of his block, and says no more than the server takes', () {
    Future<void> journey(WidgetTester tester, ServiceApplication offer, AskedService project) async {
      final Widget card = _card(offer, _Moves(), shutLine: visitArrangeLock(offer, project));
      await _pump(tester, QuoteJourney(application: offer, project: project, myPhone: '', now: _now, visit: card));
    }

    testWidgets('he blocked the customer: the visit the block ended reads «أُلغيت المعاينة», and the step invites no visit', (WidgetTester tester) async {
      await journey(tester, _offer(visit: 'none', at: const Duration(days: 2)), _project(blockedByMe: true));
      expect(find.text('أُلغيت المعاينة'), findsOneWidget);
      expect(find.text('اقترح موعدًا لترى الموقع قبل التنفيذ'), findsNothing);
    });

    testWidgets('no visit EVER (no moment at all) over a closed project, or over his own block of the customer: the step invites none (the default state of the path, shut)', (WidgetTester tester) async {
      for (final (AskedService project, String why) in <(AskedService, String)>[(_project(status: 'closed'), 'a closed project'), (_project(blockedByMe: true), 'his own block')]) {
        await journey(tester, _offer(visit: 'none'), project);
        expect(find.text('اقترح موعدًا لترى الموقع قبل التنفيذ'), findsNothing, reason: why);
      }
    });

    testWidgets('CONTROL: no block, an open project, no visit yet: the step invites one, and nothing is cancelled', (WidgetTester tester) async {
      await journey(tester, _offer(visit: 'none'), _project());
      expect(find.text('اقترح موعدًا لترى الموقع قبل التنفيذ'), findsOneWidget);
      expect(find.text('أُلغيت المعاينة'), findsNothing);
    });

    testWidgets('the hired offer of a project UNDER WAY, a visit proposed to him: «بانتظار تأكيدك»; once the project is finished, the date alone', (WidgetTester tester) async {
      final ServiceApplication hired = _offer(status: 'approved', visit: 'proposed', byMe: false, at: const Duration(days: 2));
      await journey(tester, hired, _project(status: 'inProgress'));
      expect(find.textContaining('بانتظار تأكيدك'), findsOneWidget);
      await journey(tester, hired, _project(status: 'completed'));
      expect(find.textContaining('بانتظار تأكيدك'), findsNothing);
    });
  });

  group('APP-VISIT-ENDED: a booked visit a closing ended, said on the card as well', () {
    test('«عروضي»: status none with its moment kept, on a refused or withdrawn offer, or over a closed project: «أُلغيت المعاينة» with the moment', () {
      for (final String offer in <String>['rejected', 'withdrawn']) {
        final List<OfferUpdate> u = offerUpdatesFor(_offer(status: offer, visit: 'none', at: const Duration(days: 2)));
        expect(u.map((OfferUpdate x) => '${x.what}|${x.title}|${x.detail}|${x.tag}'), <String>['visit|أُلغيت المعاينة|الخميس 26 نوفمبر، 3:00 م|'], reason: offer);
      }
      final OfferUpdate closed = offerUpdatesFor(_offer(visit: 'none', at: const Duration(days: 2)), locked: true).singleWhere((OfferUpdate x) => x.what == 'visit');
      expect(closed.title, 'أُلغيت المعاينة');
      // A visit that never was says nothing, and a pending offer of an open project whose visit was declined says what it said.
      expect(offerUpdatesFor(_offer(visit: 'none')), isEmpty);
      expect(offerUpdatesFor(_offer(visit: 'none', at: const Duration(days: 2))), isEmpty, reason: 'a moment with no closing is a declined-and-cleared leftover, not a cancellation');
    });

    test('the path: a block ends one too, for whichever side made the block (the viewer, customer or contractor, is the one who pressed it), with no card', () {
      final ServiceApplication q = _offer(visit: 'none', at: const Duration(days: 2));
      for (final bool customer in <bool>[true, false]) {
        final OfferPathItem ended = offerPathItems(q, viewerIsCustomer: customer, now: _now, pairBlocked: true).singleWhere((OfferPathItem i) => i.kind == OfferPathKind.visit);
        expect(<Object?>[ended.title, ended.sub, ended.child], <Object?>['أُلغيت المعاينة', '26 نوفمبر', null], reason: 'customer: $customer');
      }
    });
  });

  group('APP-VISIT-DOOR: the new refusals through runOfferDoor', () {
    const String waiting = 'ما زال موعد المعاينة الذي اقترحته بانتظار رد الطرف الآخر. يمكنك اقتراح موعد آخر بعد رده أو بعد مرور الموعد';
    Future<(OfferDoorResult, int)> run(ApiException e) async {
      int reads = 0;
      final OfferDoorResult r = await runOfferDoor(
        door: () async => false,
        failure: () => QuoteFailure.of(e),
        readFresh: () async {
          reads++;
          return null;
        },
        sentEvidence: (ServiceApplication _) => false,
      );
      return (r, reads);
    }

    test('409 visit_waiting and visit_in_past: the sentence, the sheet closes, the page reads ONCE (its own read; none here)', () async {
      for (final (String reason, String sentence) in <(String, String)>[
        ('visit_waiting', waiting),
        ('visit_in_past', 'انتهى الموعد المقترح. اقترح موعدًا آخر'),
        // `offer_moved` has no sentence of its own: the owner's rule of 26 Nov 2026 (the hire over an offer that moved says the generic sentence), so it reads as an unknown 409 does.
        ('offer_moved', 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى'),
        ('contractor_away', 'المقاول غير متاح حاليًا'),
        ('not_open', 'لم يعد هذا الطلب يستقبل عروضًا'),
        ('blocked', 'لا يمكن التواصل مع هذا الحساب'),
        ('quote_refused', 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع'),
        ('quote_withdrawn', 'سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى'),
        ('not_picked', 'اختار العميل عرضًا آخر، ولا يمكن تعديل هذا العرض'),
      ]) {
        final (OfferDoorResult r, int reads) = await run(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
        expect(<Object?>[r.outcome, r.sentence, r.closes, reads], <Object?>[OfferDoorOutcome.refusedReadAgain, sentence, true, 0], reason: reason);
      }
    });

    test('429 visit_limit: its sentence, the door stays, NO read, and the send waits', () async {
      final (OfferDoorResult r, int reads) = await run(const ApiException(429, 'visit_limit'));
      expect(<Object?>[r.outcome, r.sentence, r.wait, r.closes, reads], <Object?>[OfferDoorOutcome.refusedStay, 'اقترحت مواعيد معاينة كثيرة. حاول مرة أخرى لاحقًا', true, false, 0]);
      expect(kRefusalsFromOutsideTheOffer, containsAll(<String>['visit_limit', 'unblock_limit']), reason: 'a meter: time clears it, the stuck memory never holds it');
    });
  });

  group('APP-HIRE-SEEN: the hire sends the steps the page read', () {
    QuotesApi api(List<http.Request> sent) {
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
        client: MockClient((http.Request r) async {
          sent.add(r);
          return http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: const <String, String>{'content-type': 'application/json; charset=utf-8'});
        }),
      );
      return QuotesApi(client, PlacesApi(client));
    }
    Map<String, dynamic> change(int ordinal) => <String, dynamic>{
          'ordinal': ordinal, 'kind': 'priced', 'changed': <String>['price'], 'price': 90000, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null,
          'at': _now.toIso8601String(),
        };

    test('the number of rows the copy holds (none, one, two) is in the body beside the decision; a refusal sends none', () async {
      for (final int n in <int>[0, 1, 2]) {
        final List<http.Request> sent = <http.Request>[];
        await api(sent).approve(_project(), _offer(changes: <Map<String, dynamic>>[for (int i = 1; i <= n; i++) change(i)]), losers: const <ServiceApplication>[]);
        expect(sent.single.url.path, '/api/v1/requests/p1/applications/q1/decision');
        expect(jsonDecode(sent.single.body), <String, dynamic>{'decision': 'approved', 'seenChanges': n}, reason: '$n steps');
      }
      final List<http.Request> rejected = <http.Request>[];
      await api(rejected).reject(_project(), _offer(changes: <Map<String, dynamic>>[change(1)]));
      expect(jsonDecode(rejected.single.body), <String, dynamic>{'decision': 'rejected'});
    });
  });

  group('APP-BLOCK-LIFT: a lift the server refuses puts the block back and says why', () {
    const String a = '01a0c1d2-0000-7000-8000-0000000000a1';
    const String me = '+966552160053';
    setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

    test('BlockedApi: 429 unblock_limit is an UnblockLimited with the sentence; any other 429, and the network, stay the store\'s to send again', () async {
      BlockedApi api(http.Response Function(http.Request) answer) => BlockedApi(ApiClient(
            baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
            tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
            client: MockClient((http.Request r) async => answer(r)),
          ));
      http.Response refusal(int status, String code) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status,
          headers: const <String, String>{'content-type': 'application/json; charset=utf-8'});
      await expectLater(
          api((_) => refusal(429, 'unblock_limit')).unblock(ownerPhone: me, blockedId: a),
          throwsA(isA<UnblockLimited>().having((UnblockLimited e) => e.sentence, 'sentence', 'ألغيت الحظر وأعدته مرات كثيرة، فبقي الحساب محظورًا. حاول مرة أخرى لاحقًا')));
      await expectLater(api((_) => refusal(429, 'rate_limited')).unblock(ownerPhone: me, blockedId: a), throwsA(isA<ApiException>()));
      await expectLater(api((_) => refusal(500, 'internal')).unblock(ownerPhone: me, blockedId: a), throwsA(isA<ApiException>()));
    });

    test('the store: a refused lift is put back WITH its name, answers the sentence, keeps nothing to send again, and reads nothing; a lift that lands answers null', () async {
      final _Remote remote = _Remote(refuseLift: true);
      final BlockedUsers store = BlockedUsers.instance..remoteForTesting = remote;
      addTearDown(() => store.remoteForTesting = null);
      await store.load(owner: me);
      await store.block(a, ownerPhone: me, name: 'مقاول الاختبار');
      expect(store.all, <String>[a]);
      remote.calls.clear();
      final String? refused = await store.unblock(a, ownerPhone: me);
      expect(refused, 'ألغيت الحظر وأعدته مرات كثيرة، فبقي الحساب محظورًا. حاول مرة أخرى لاحقًا');
      expect(store.all, <String>[a], reason: 'the block stands on the server, and here');
      expect(store.nameOf(a), 'مقاول الاختبار');
      expect(remote.calls, <String>['DELETE $a'], reason: 'one send, no list read (a 429 reads nothing), nothing queued to send again');
      // a sync sends nothing still to send: the lift was not kept
      await store.syncFromServer(me, force: true);
      expect(remote.calls, <String>['DELETE $a', 'GET'], reason: 'only the sync\'s own read; the refused lift is not sent again');
      // the limit over, the same lift lands and answers null
      remote.refuseLift = false;
      expect(await store.unblock(a, ownerPhone: me), isNull);
      expect(store.all, isEmpty);
    });
  });

  group('B7 LOW-6: a lift refused on a LATER sync leaves no sentence behind', () {
    const String a = '01a0c1d2-0000-7000-8000-0000000000a1';
    const String me = '+966552160053';
    setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

    test('no network: the lift is kept; the sync sends it and gets the 429: the block comes back silently; the NEXT lift lands and answers null, not the old sentence', () async {
      final _Remote remote = _Remote();
      final BlockedUsers store = BlockedUsers.instance..remoteForTesting = remote;
      addTearDown(() => store.remoteForTesting = null);
      await store.load(owner: me);
      await store.block(a, ownerPhone: me, name: 'مقاول الاختبار');
      remote.down = true;
      expect(await store.unblock(a, ownerPhone: me), isNull, reason: 'kept for the next sync: nothing is refused yet');
      expect(store.all, isEmpty);
      remote
        ..down = false
        ..refuseLift = true;
      await store.syncFromServer(me, force: true);
      expect(store.all, <String>[a], reason: 'the server refused the kept lift: the block is back');
      remote.refuseLift = false;
      expect(await store.unblock(a, ownerPhone: me), isNull, reason: 'this lift LANDS: the page says «تم إلغاء حظر», never the refusal of the lift before it');
      expect(store.all, isEmpty);
    });
  });

  group('APP-MSG-B7: the five sentences, each in its own table', () {
    test('conflicts: visit_waiting, visit_in_past; 429s: visit_limit, unblock_limit (APPROVED by the owner 27 Nov 2026, «1-yes», word for word); offer_moved has NONE (the owner, 26 Nov 2026: the generic sentence)', () {
      expect(kApiConflictMessages['visit_waiting'], 'ما زال موعد المعاينة الذي اقترحته بانتظار رد الطرف الآخر. يمكنك اقتراح موعد آخر بعد رده أو بعد مرور الموعد');
      expect(kApiConflictMessages['visit_in_past'], 'انتهى الموعد المقترح. اقترح موعدًا آخر');
      expect(kApiConflictMessages.containsKey('offer_moved'), isFalse, reason: 'a per-state line on «قبول العرض» is what the owner ruled out');
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'offer_moved'})), 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى',
          reason: 'the generic sentence, written out; and a 409 reads once (QuoteFailure.readsAgain)');
      expect(kApiMessages['visit_limit'], 'اقترحت مواعيد معاينة كثيرة. حاول مرة أخرى لاحقًا');
      expect(kApiMessages['unblock_limit'], 'ألغيت الحظر وأعدته مرات كثيرة، فبقي الحساب محظورًا. حاول مرة أخرى لاحقًا');
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'visit_waiting'})), kApiConflictMessages['visit_waiting']);
      expect(apiMessage(const ApiException(429, 'unblock_limit')), kApiMessages['unblock_limit']);
      // a conflict's reason is not a code and a code is not a reason: each lives in ITS table only
      for (final String r in <String>['visit_waiting', 'visit_in_past']) {
        expect(kApiMessages.containsKey(r), isFalse, reason: r);
      }
      for (final String c in <String>['visit_limit', 'unblock_limit']) {
        expect(kApiConflictMessages.containsKey(c), isFalse, reason: c);
      }
    });
  });
}

/// M1–M3 as the store sees them, recording every call; [refuseLift] answers the lift as the 429 `unblock_limit`.
class _Remote implements BlockedRemote {
  _Remote({this.refuseLift = false});

  bool refuseLift;
  bool down = false;
  final List<String> calls = <String>[];
  final List<String> list = <String>[];

  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    calls.add('GET');
    return <BlockedAccount>[for (final String id in list) BlockedAccount(id)];
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    if (!list.contains(blockedId)) list.add(blockedId);
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    calls.add('DELETE $blockedId');
    if (down) throw const ApiException(0, 'network');
    if (refuseLift) throw UnblockLimited(blockedId, apiMessage(const ApiException(429, 'unblock_limit')));
    list.remove(blockedId);
  }
}
