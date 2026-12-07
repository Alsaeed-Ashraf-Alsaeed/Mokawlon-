// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, ITEM 47's COMPLAINANT HALF (review B-47-2): the page that follows a complaint («متابعة شكوى») kept what its lookup
// drew. A moderator who asked for a clarification, or closed the case, changed nothing on it until the complainant pressed
// «عرض حالة الشكوى» again, though the notice had been pushed to the phone.
//
// It now reads the case again when a push is heard while it is shown and when it is shown again (ReadsAgainWhenShown), QUIETLY, under
// the phone the case was found under, keeping what the person has typed. But `/complaints/track` shares ONE per-address meter with
// this complainant's reply, appeal, withdrawal and attachments (60 an hour per address), and a push is heard for every notice, so the
// reads are spaced: at most one per 120 seconds (30 an hour, half of the meter), the ones that come inside the gap made once when it
// ends and only if the page is shown then, and never in the way of the person's own move.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

import 'complaints_page_support.dart';

/// One second past the page's gap, which is 120 seconds.
/// The pick as it is: a widget test has no platform plugin to re-encode with. The cleaning itself is held by
/// «THE CAMERA'S METADATA NEVER GOES» in complaints_intake_api_test.dart.
Future<Uint8List?> _asPicked(Uint8List bytes) async => bytes;

const Duration _justPast = Duration(seconds: 121);

/// The register as these tests move it: [status] is what the next lookup answers, [canRespond] whether the case still takes a reply.
class _Case {
  String status = 'inReview';
  bool canRespond = true;
  bool canAppeal = false;
  FutureOr<http.Response> Function(http.Request)? trackOverride;
  FutureOr<http.Response> Function(http.Request)? respondOverride;

  RegisterStub stub() => RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
        '/complaints/track': (http.Request r) => trackOverride != null
            ? trackOverride!(r)
            : okBody(<String, dynamic>{'complaint': trackedCase(status: status, canRespond: canRespond, canAppeal: canAppeal)}),
        '/complaints/respond': (http.Request r) =>
            respondOverride != null ? respondOverride!(r) : okBody(<String, dynamic>{'complaint': trackedCase(status: 'inReview')}),
      });
}

/// The page on «متابعة شكوى» with the case looked up once, at time zero.
Future<RegisterStub> _lookedUp(WidgetTester tester, _Case c, {double logicalHeight = 5000}) async {
  final RegisterStub s = c.stub();
  await pumpPage(tester, ComplaintsPage(phone: kPhone, track: true, api: s.client()), logicalHeight: logicalHeight);
  await tester.enterText(fieldUnder('رقم قيد الشكوى'), kCaseNumber);
  await tapIt(tester, find.text('عرض حالة الشكوى'));
  expect(s.paths, <String>['/complaints/track']);
  return s;
}

/// A push is heard and the page reads, if it is going to, before this returns.
Future<void> _push(WidgetTester tester) async {
  ShownPageNudge.pushHeard();
  await tester.pump();
  await tester.pump();
  await tester.pumpAndSettle();
}

String _statusChip(WidgetTester tester) => tester.widgetList<Text>(find.byType(Text)).map((Text t) => t.data ?? '').firstWhere(
    (String t) => t == 'قيد المعالجة' || t == 'بانتظار إيضاح منك' || t == 'تمت المعالجة' || t == 'مسحوبة بطلبك',
    orElse: () => '');

void main() {
  // The day's budget of quiet reads belongs to the whole app ([ComplaintQuietReads]), so it would carry from one test of this file into the
  // next: each starts with the day's count at zero (its own file, complaints_quiet_budget_test.dart, tests the budget).
  setUp(ComplaintQuietReads.forget);

  testWidgets(
      'A PUSH HEARD while the case is on screen reads it again, once the gap is past: the new status is drawn with no second press, '
      'and the register is asked under the number and phone it was found under', (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    expect(_statusChip(tester), 'قيد المعالجة');

    c.status = 'awaitingComplainant';
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.paths, <String>['/complaints/track', '/complaints/track']);
    expect(s.body(1), <String, dynamic>{'caseNumber': kCaseNumber, 'phone': kPhone});
    expect(_statusChip(tester), 'بانتظار إيضاح منك', reason: 'the moderator asked for a clarification while the page was open');
    expect(fieldUnder('ردك أو الإيضاح المطلوب'), findsOneWidget,
        reason: 'the case just became ours to answer: the box is open, as a lookup opens it');
    await toastsOut(tester);
  });

  testWidgets('THE PHONE FIELD EDITED after the lookup is not what the read asks under: the phone the case was found under is',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    await tester.enterText(fieldUnder('رقم الجوال'), kOtherPhone);
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2);
    expect(s.lastBody('/complaints/track')['phone'], kPhone, reason: 'the typed phone would have answered «لا توجد شكوى»');
  });

  testWidgets(
      'WHAT THE PERSON HAS TYPED SURVIVES a read: the reply they are writing and the box they opened stay, the case behind them moves',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي الذي أكتبه الآن');

    c.status = 'awaitingComplainant';
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2);
    expect(_statusChip(tester), 'بانتظار إيضاح منك');
    expect(textOf(tester, fieldUnder('ردك أو الإيضاح المطلوب')), 'هذا ردي الذي أكتبه الآن',
        reason: 'a read that replaced the state cleared it');
    await toastsOut(tester);
  });

  testWidgets(
      'AN ACTION THE CASE NO LONGER OFFERS is put away and sends nothing, and the TEXT stays: a case that closed under a long '
      'clarification does not erase it, and the box they open next (the appeal) shows it, as a hand switch does (review S-4)',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'رد طويل على شكوى أُغلقت قبل أن أُرسله');

    c.status = 'resolved';
    c.canRespond = false;
    c.canAppeal = true;
    await tester.pump(_justPast);
    await _push(tester);
    expect(_statusChip(tester), 'تمت المعالجة');
    expect(find.text('ردك أو الإيضاح المطلوب'), findsNothing);
    expect(find.text('إرسال'), findsNothing, reason: 'the box is put away: nothing can be sent from it');
    expect(s.count('/complaints/respond'), 0);

    await tapIt(tester, find.text('تقديم تظلم'));
    expect(textOf(tester, fieldUnder('سبب التظلم')), 'رد طويل على شكوى أُغلقت قبل أن أُرسله', reason: 'the text was kept');
    await toastsOut(tester);
  });

  testWidgets('THE PAGE IS SHOWN AGAIN (a page above it closed): the case is read again, as for a push', (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    final NavigatorState navigator = tester.state<NavigatorState>(find.byType(Navigator));
    unawaited(navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), 1, reason: 'covered: nothing is read for a page nobody sees');

    c.status = 'awaitingComplainant';
    await tester.pump(_justPast);
    navigator.pop();
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), 2);
    expect(_statusChip(tester), 'بانتظار إيضاح منك');
    await toastsOut(tester);
  });

  group('nothing is read when there is nothing to read', () {
    testWidgets('a page that looked nothing up, and a page on the filing half, read nothing', (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub empty = c.stub();
      await pumpPage(tester, ComplaintsPage(phone: kPhone, track: true, api: empty.client()));
      await tester.pump(_justPast);
      await _push(tester);
      expect(empty.api, isEmpty);

      final RegisterStub s = await _lookedUp(tester, c);
      await tapIt(tester, find.text('تقديم شكوى'));
      await tester.pump(_justPast);
      await _push(tester);
      expect(s.count('/complaints/track'), 1, reason: 'the case is not on screen');
    });

    testWidgets('while the complainant\'s own move is out, a push reads nothing: the move\'s answer is the newer',
        (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      final Completer<http.Response> held = Completer<http.Response>();
      c.respondOverride = (_) => held.future;
      await tester.pump(_justPast);
      await tapIt(tester, find.text('إضافة إيضاح'));
      await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
      await tester.ensureVisible(find.text('إرسال'));
      await tester.pump();
      await tester.tap(find.text('إرسال'));
      await tester.pump();
      expect(s.count('/complaints/respond'), 1, reason: 'the reply is out and waits');

      await _push(tester);
      expect(s.count('/complaints/track'), 1, reason: 'no read while the move is out');

      held.complete(okBody(<String, dynamic>{'complaint': trackedCase(status: 'inReview')}));
      await tester.pumpAndSettle();
      await tester.pump(_justPast);
      await _push(tester);
      expect(s.count('/complaints/track'), 2, reason: 'and the page reads again once the move is done');
      await toastsOut(tester);
    });
  });

  testWidgets(
      'A BURST OF FIVE PUSHES makes ONE call, and the reply sent right after still goes through: the reads do not spend the '
      'meter the person\'s own move needs', (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    await tester.pump(_justPast);
    for (int i = 0; i < 5; i++) {
      await _push(tester);
      await tester.pump(const Duration(seconds: 2));
    }
    expect(s.paths, <String>['/complaints/track', '/complaints/track'], reason: 'the lookup, and ONE read for the five pushes');

    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    expect(s.paths, <String>['/complaints/track', '/complaints/track', '/complaints/respond']);
    expect(s.lastBody('/complaints/respond'), <String, dynamic>{
      'caseNumber': kCaseNumber,
      'phone': kPhone,
      'message': 'هذا ردي على طلب الإيضاح',
    });
    expect(find.text('وصلنا ردك وسُجل في سجل الشكوى.'), findsOneWidget, reason: 'it went through');
    await toastsOut(tester);
  });

  testWidgets('PUSHES INSIDE THE GAP are not lost: none reads before it ends, and ONE does when it ends, not one per push',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    c.status = 'awaitingComplainant';
    for (int i = 0; i < 4; i++) {
      await tester.pump(const Duration(seconds: 25));
      await _push(tester);
    }
    expect(s.count('/complaints/track'), 1, reason: 'the lookup was 100 seconds ago: the gap is 120');
    expect(_statusChip(tester), 'قيد المعالجة');

    await tester.pump(const Duration(seconds: 21));
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), 2, reason: 'owed, and made once when the gap ended');
    expect(_statusChip(tester), 'بانتظار إيضاح منك');

    await tester.pump(_justPast);
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), 2, reason: 'nothing more was owed');
    await toastsOut(tester);
  });

  testWidgets(
      'A STEADY STREAM OF PUSHES for an hour (one every ten seconds) makes at most 30 quiet reads, half of the meter\'s 60 an '
      'hour, which the person\'s own reply shares (review S-2, P1)', (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    final int before = s.count('/complaints/track');
    for (int i = 0; i < 360; i++) {
      await tester.pump(const Duration(seconds: 10));
      await _push(tester);
    }
    final int quiet = s.count('/complaints/track') - before;
    expect(quiet, lessThanOrEqualTo(30), reason: 'a gap of 30 seconds made 120');
    expect(quiet, greaterThanOrEqualTo(29), reason: 'and it still reads: once per gap');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
      'A PUSH IN THE GAP, THEN THE PERSON\'S OWN REPLY: the reply answered the case, so no read is made when the gap ends '
      '(review S-2, P2)', (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    await tester.pump(const Duration(seconds: 5));
    await _push(tester);
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    expect(s.paths, <String>['/complaints/track', '/complaints/respond']);
    await tester.pump(_justPast);
    await tester.pumpAndSettle();
    expect(s.paths, <String>['/complaints/track', '/complaints/respond'], reason: 'the owed read was cleared by the reply\'s answer');
    await toastsOut(tester);
  });

  testWidgets('A REPLY THE REGISTER REFUSES answers no case, so what was owed to the gap is still owed and is made when it ends',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    c.respondOverride = (_) => refusedBody(429, 'rate_limited');
    await tester.pump(const Duration(seconds: 5));
    await _push(tester);
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    await tester.pump(_justPast);
    await tester.pumpAndSettle();
    expect(s.paths, <String>['/complaints/track', '/complaints/respond', '/complaints/track']);
    await toastsOut(tester);
  });

  testWidgets('AN UPLOAD THAT ANSWERS THE CASE clears an owed read too', (WidgetTester tester) async {
    final RegisterStub s = RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
      '/complaints/track': (http.Request r) => okBody(<String, dynamic>{'complaint': trackedCase()}),
      '/complaints/evidence': (_) => okBody(<String, dynamic>{
            'ordinal': 1,
            'upload': <String, dynamic>{
              'url': 'https://store.test/complaints/$kCaseNumber/1.jpg?sig=abc',
              'headers': <String, String>{'Content-Type': 'image/jpeg'},
              'expiresInSeconds': 300,
            },
          }),
      '/complaints/evidence/complete': (_) => okBody(<String, dynamic>{
            'complaint': <String, dynamic>{
              ...trackedCase(),
              'evidence': <Map<String, dynamic>>[
                <String, dynamic>{'name': 'عقد.jpg', 'at': kRegistered}
              ],
              'slotsLeft': 4,
            },
          }),
    });
    final Uint8List jpeg = Uint8List.fromList(<int>[0xFF, 0xD8, 0xFF, 0xE1, ...List<int>.filled(60, 7)]);
    await pumpPage(
        tester,
        ComplaintsPage(
            phone: kPhone,
            track: true,
            api: s.client(),
            cleanImage: _asPicked,
            pickImage: () async => XFile.fromData(jpeg, path: '/picked/عقد.jpg')));
    await tester.enterText(fieldUnder('رقم قيد الشكوى'), kCaseNumber);
    await tapIt(tester, find.text('عرض حالة الشكوى'));
    await tester.pump(const Duration(seconds: 5));
    await _push(tester);
    await tapIt(tester, find.text('إرفاق صورة مستند'));
    expect(find.text('عقد.jpg'), findsOneWidget);
    final int afterUpload = s.count('/complaints/track');
    await tester.pump(_justPast);
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), afterUpload, reason: 'the upload\'s answer was the case; nothing was owed after it');
    await toastsOut(tester);
  });

  group('a page nobody is looking at reads nothing', () {
    testWidgets(
        'AN OWED READ WHILE ANOTHER PAGE COVERS THIS ONE is not made then: it waits until the page is shown again, and that read '
        'starts the next gap (review S-2, P3)', (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      await tester.pump(const Duration(seconds: 5));
      await _push(tester);
      final NavigatorState navigator = tester.state<NavigatorState>(find.byType(Navigator));
      unawaited(navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await tester.pumpAndSettle();
      await tester.pump(_justPast);
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 1, reason: 'the gap ended under a covered page: nobody saw a read');

      c.status = 'awaitingComplainant';
      navigator.pop();
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2, reason: 'shown again: the owed read is made at once');
      expect(_statusChip(tester), 'بانتظار إيضاح منك');
      await tester.pump(const Duration(seconds: 30));
      await _push(tester);
      expect(s.count('/complaints/track'), 2, reason: 'and that read started the next gap: a push inside it is owed, not made');
      await tester.pump(_justPast);
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 3, reason: 'made once, when that gap ends');
      await toastsOut(tester);
    });

    testWidgets('A READ OWED WHILE COVERED is made once, when the page is shown, and is not owed AGAIN when the gap it started ends',
        (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      await tester.pump(const Duration(seconds: 5));
      await _push(tester);
      final NavigatorState navigator = tester.state<NavigatorState>(find.byType(Navigator));
      unawaited(navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await tester.pumpAndSettle();
      await tester.pump(_justPast);
      navigator.pop();
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2);
      await tester.pump(_justPast);
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2, reason: 'the owed read was the one made on the return: a stale flag made a third');
      await toastsOut(tester);
    });

    testWidgets('A PAGE SHOWN AGAIN BEFORE THE GAP ENDS reads when it ends, not before', (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      final NavigatorState navigator = tester.state<NavigatorState>(find.byType(Navigator));
      unawaited(navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 60));
      navigator.pop();
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 1, reason: 'shown again, but the lookup was 60 seconds ago');
      await tester.pump(const Duration(seconds: 61));
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2, reason: 'the gap ended with the page shown: the return was owed');
      await toastsOut(tester);
    });

    testWidgets('AN OWED READ WHILE THE APP IS IN THE BACKGROUND is not made: it waits for the app to come back, which reads',
        (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      await tester.pump(const Duration(seconds: 5));
      await _push(tester);
      for (final AppLifecycleState state in <AppLifecycleState>[
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pump(_justPast);
      await tester.pump();
      expect(s.count('/complaints/track'), 1, reason: 'the gap ended while the app was away');

      for (final AppLifecycleState state in <AppLifecycleState>[
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2, reason: 'back in front: the page reads, as for a push');
      await toastsOut(tester);
    });

    // The review of B2, N-4 (its probe R2, mutant MUT-I): `inactive` is the app still in front of the person, with a system sheet over it (a
    // permission dialog, the notification shade, an incoming call's banner), and it counts as looked at. Excluded, the owed read was not
    // delayed but LOST: nothing read it at the gap's end, and nothing at the return to `resumed` either, since a return from `inactive` is
    // no signal. Nothing pinned the choice (MUT-I left the whole suite green).
    testWidgets(
        'AN OWED READ WHILE THE APP IS INACTIVE (a system sheet over it) IS made when the gap ends, and the return to resumed makes no second one',
        (WidgetTester tester) async {
      final _Case c = _Case();
      final RegisterStub s = await _lookedUp(tester, c);
      await tester.pump(const Duration(seconds: 5));
      await _push(tester);
      expect(s.count('/complaints/track'), 1, reason: 'CONTROL: the push was inside the gap, so it is owed and not made');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump(_justPast);
      await tester.pump();
      expect(s.count('/complaints/track'), 2,
          reason: 'the gap ended with the app inactive, and the owed read was made (the app is still in front)');

      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(s.count('/complaints/track'), 2, reason: 'the return to resumed is no signal, and nothing is owed: no second read');
      await toastsOut(tester);
    });
  });

  testWidgets(
      'A READ OF A CASE THAT WAITS ON THE PERSON does not open a reply box they closed: the box opens when the case BECOMES '
      'theirs to answer, once (review N-1, P6)', (WidgetTester tester) async {
    final _Case c = _Case()..status = 'awaitingComplainant';
    final RegisterStub s = await _lookedUp(tester, c);
    expect(find.text('ردك أو الإيضاح المطلوب'), findsOneWidget, reason: 'the lookup opened it');
    await tapIt(tester, find.text('الرد على طلب الإيضاح'));
    expect(find.text('ردك أو الإيضاح المطلوب'), findsNothing, reason: 'the person closed it');

    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2);
    expect(find.text('ردك أو الإيضاح المطلوب'), findsNothing, reason: 'a read reopened a box the person closed');
    await toastsOut(tester);
  });

  testWidgets('A READ THAT FAILS says nothing and keeps the case: the register\'s meter (429), the network, and an answer with no case',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    final List<http.Response Function(http.Request)> answers = <http.Response Function(http.Request)>[
      (_) => refusedBody(429, 'rate_limited'),
      (_) => throw http.ClientException('offline'),
      (_) => okBody(<String, dynamic>{}),
      (_) => refusedBody(404, 'not_found'),
    ];
    for (final http.Response Function(http.Request) answer in answers) {
      c.trackOverride = answer;
      await tester.pump(_justPast);
      await _push(tester);
      expect(_statusChip(tester), 'قيد المعالجة', reason: 'the case stays');
      expect(find.byWidgetPredicate((Widget w) => w is Text && (w.style?.color == Colors.red.shade700)), findsNothing,
          reason: 'a quiet read has no error to show');
    }
    expect(s.count('/complaints/track'), 1 + answers.length);
    await toastsOut(tester);
  });

  testWidgets('A READ OUT WHEN THE PERSON\'S OWN MOVE BEGINS is dropped: its older answer does not lay itself over the move\'s',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final RegisterStub s = await _lookedUp(tester, c);
    final Completer<http.Response> oldRead = Completer<http.Response>();
    c.trackOverride = (_) => oldRead.future;
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2, reason: 'the quiet read is out');

    // While it is out, the person replies, and the register answers the reply with the case as it now stands.
    c.respondOverride = (_) => okBody(<String, dynamic>{'complaint': trackedCase(status: 'resolved', canRespond: false)});
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    expect(_statusChip(tester), 'تمت المعالجة');

    // The older read lands last, with the case as it stood before.
    oldRead.complete(okBody(<String, dynamic>{'complaint': trackedCase(status: 'inReview')}));
    await tester.pumpAndSettle();
    expect(_statusChip(tester), 'تمت المعالجة', reason: 'the older answer was laid over the newer');
    await toastsOut(tester);
  });

  testWidgets(
      'A READ OUT WHEN THE PERSON PRESSES «عرض حالة الشكوى» AGAIN is dropped too: the lookup\'s answer is the newer, and a read the '
      'lookup just made owes nothing more when the gap ends', (WidgetTester tester) async {
    final _Case c = _Case();
    final Completer<http.Response> oldRead = Completer<http.Response>();
    final RegisterStub s = await _lookedUp(tester, c);
    c.trackOverride = (_) => oldRead.future;
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2, reason: 'the quiet read is out');

    c.trackOverride = (_) => okBody(<String, dynamic>{'complaint': trackedCase(status: 'resolved', canRespond: false)});
    await tapIt(tester, find.text('عرض حالة الشكوى'));
    expect(s.count('/complaints/track'), 3);
    expect(_statusChip(tester), 'تمت المعالجة');

    oldRead.complete(okBody(<String, dynamic>{'complaint': trackedCase(status: 'inReview')}));
    await tester.pumpAndSettle();
    expect(_statusChip(tester), 'تمت المعالجة', reason: 'the older read was laid over the lookup');

    // A push heard inside the new gap is owed, then the lookup itself is made again: nothing is owed after it.
    await tester.pump(const Duration(seconds: 5));
    await _push(tester);
    await tapIt(tester, find.text('عرض حالة الشكوى'));
    expect(s.count('/complaints/track'), 4);
    await tester.pump(_justPast);
    await tester.pumpAndSettle();
    expect(s.count('/complaints/track'), 4, reason: 'the lookup was the read the push was owed');
    await toastsOut(tester);
  });

  testWidgets(
      'A READ OUT WHEN AN UPLOAD BEGINS is dropped: the case the upload answers (its document listed) is not covered by an older one',
      (WidgetTester tester) async {
    final _Case c = _Case();
    final Completer<http.Response> oldRead = Completer<http.Response>();
    final RegisterStub s = RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
      '/complaints/track': (http.Request r) =>
          c.trackOverride != null ? c.trackOverride!(r) : okBody(<String, dynamic>{'complaint': trackedCase()}),
      '/complaints/evidence': (_) => okBody(<String, dynamic>{
            'ordinal': 1,
            'upload': <String, dynamic>{
              'url': 'https://store.test/complaints/$kCaseNumber/1.jpg?sig=abc',
              'headers': <String, String>{'Content-Type': 'image/jpeg'},
              'expiresInSeconds': 300,
            },
          }),
      '/complaints/evidence/complete': (_) => okBody(<String, dynamic>{
            'complaint': <String, dynamic>{
              ...trackedCase(),
              'evidence': <Map<String, dynamic>>[
                <String, dynamic>{'name': 'عقد.jpg', 'at': kRegistered}
              ],
              'slotsLeft': 4,
            },
          }),
    });
    final Uint8List jpeg = Uint8List.fromList(<int>[0xFF, 0xD8, 0xFF, 0xE1, ...List<int>.filled(60, 7)]);
    await pumpPage(
        tester,
        ComplaintsPage(
            phone: kPhone,
            track: true,
            api: s.client(),
            cleanImage: _asPicked,
            pickImage: () async => XFile.fromData(jpeg, path: '/picked/عقد.jpg')));
    await tester.enterText(fieldUnder('رقم قيد الشكوى'), kCaseNumber);
    await tapIt(tester, find.text('عرض حالة الشكوى'));
    expect(find.text('عقد.jpg'), findsNothing);

    c.trackOverride = (_) => oldRead.future;
    await tester.pump(_justPast);
    await _push(tester);
    expect(s.count('/complaints/track'), 2, reason: 'the quiet read is out, and knows no document');

    await tapIt(tester, find.text('إرفاق صورة مستند'));
    expect(find.text('عقد.jpg'), findsOneWidget, reason: 'the upload\'s answer lists the document');
    oldRead.complete(okBody(<String, dynamic>{'complaint': trackedCase()}));
    await tester.pumpAndSettle();
    expect(find.text('عقد.jpg'), findsOneWidget, reason: 'the older read took the document off the page');
    await toastsOut(tester);
  });

  testWidgets(
      'CLOSING THE PAGE INSIDE THE GAP leaves no timer behind: the framework\'s own check at the end of the test finds none pending',
      (WidgetTester tester) async {
    final _Case c = _Case();
    await _lookedUp(tester, c);
    // Not pumped past the gap: a timer left behind would fire harmlessly then, and only the end-of-test check sees it.
    await tester.pumpWidget(const SizedBox());
  });
}
