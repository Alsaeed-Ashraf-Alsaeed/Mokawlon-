// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A DAILY BUDGET FOR THE TRACKED COMPLAINT'S QUIET READS (pathwalk, 28 Nov 2026, Q2 item 5; the B2 review's N-5). Quiet reads are
// spaced 120 seconds apart, which bounds them by the hour (30) and not by the day: `/complaints/track` shares ONE meter per address with
// the person's own reply, appeal, withdrawal and attachments (60 an hour, 200 a day), and about 6.7 hours of screen-on pushes spent the
// day's 200 on quiet reads, after which the person's own reply was refused. So the quiet reads (a push heard, the page shown again, the
// read owed to a gap) are 60 per RIYADH day, counted across the whole app (leaving and reopening the page does not reset it), after which
// only the person's own presses read: the lookup, a move, an upload.
//
// The day is Riyadh's (riyadh_time.dart), never the machine's: the tests run on a machine in another zone, with a fake clock, and the
// boundaries are placed where Riyadh's midnight (21:00 UTC) and UTC's (00:00) differ.
import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

import 'complaints_page_support.dart';

/// One second past the page's gap, which is 120 seconds.
const Duration _justPast = Duration(seconds: 121);

/// What the page's clock says now: the test moves it.
DateTime _now = DateTime.utc(2026, 11, 28, 10);

RegisterStub _register() => RegisterStub(<String, FutureOr<http.Response> Function(http.Request)>{
      '/complaints/track': (http.Request r) => okBody(<String, dynamic>{'complaint': trackedCase()}),
      '/complaints/respond': (http.Request r) => okBody(<String, dynamic>{'complaint': trackedCase()}),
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
              'evidence': <Map<String, dynamic>>[<String, dynamic>{'name': 'عقد.jpg', 'at': kRegistered}],
              'slotsLeft': 4,
            },
          }),
    });

/// A small JPEG the upload's picker hands back.
/// The pick as it is: a widget test has no platform plugin to re-encode with, and what these tests hold is what
/// happens to the bytes the cleaner answers. The cleaning itself is held by «THE CAMERA'S METADATA NEVER GOES».
Future<Uint8List?> _asPicked(Uint8List bytes) async => bytes;

final Uint8List _jpeg = Uint8List.fromList(<int>[0xFF, 0xD8, 0xFF, 0xE1, ...List<int>.filled(60, 7)]);

/// The page on «متابعة شكوى» with the case looked up once (a press, which no budget counts).
Future<RegisterStub> _lookedUp(WidgetTester tester) async {
  final RegisterStub s = _register();
  await _pump(tester, s);
  return s;
}

Future<void> _pump(WidgetTester tester, RegisterStub s) async {
  await pumpPage(
    tester,
    ComplaintsPage(phone: kPhone, track: true, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_jpeg, path: '/picked/عقد.jpg')),
  );
  await tester.enterText(fieldUnder('رقم قيد الشكوى'), kCaseNumber);
  await tapIt(tester, find.text('عرض حالة الشكوى'));
}

Future<void> _push(WidgetTester tester) async {
  ShownPageNudge.pushHeard();
  await tester.pump();
  await tester.pump();
  await tester.pumpAndSettle();
}

/// [attempts] quiet reads, one signal each, alternating the two ways a quiet read is made: a push heard once the gap is over (read at
/// once), and a push heard INSIDE the gap (owed, read when the gap ends). Returns how many of them the register heard.
Future<int> _quiet(WidgetTester tester, RegisterStub s, int attempts) async {
  final int before = s.count('/complaints/track');
  for (int i = 0; i < attempts; i++) {
    if (i.isEven) {
      await tester.pump(_justPast);
      await _push(tester);
    } else {
      await tester.pump(const Duration(seconds: 5));
      await _push(tester);
      await tester.pump(_justPast);
      await tester.pumpAndSettle();
    }
  }
  return s.count('/complaints/track') - before;
}

void main() {
  setUp(() {
    ComplaintQuietReads.forget();
    _now = DateTime.utc(2026, 11, 28, 10);
    ComplaintQuietReads.clock = () => _now;
  });
  tearDown(() {
    ComplaintQuietReads.forget();
    ComplaintQuietReads.clock = DateTime.now;
  });

  testWidgets('THE 60TH QUIET READ IS MADE AND THE 61ST IS NOT, though the person pressed the lookup three times, replied and uploaded first '
      '(presses spend nothing), and a push heard inside a gap spends nothing until the read it owes is made', (WidgetTester tester) async {
    final RegisterStub s = await _lookedUp(tester);
    for (int i = 0; i < 2; i++) {
      await tester.pump(_justPast);
      await tapIt(tester, find.text('عرض حالة الشكوى'));
    }
    expect(s.count('/complaints/track'), 3, reason: 'CONTROL: three lookups by hand');
    // The person's own moves (the review of Q2, S-3, mutant R5-mine2): a reply and an upload are presses too, and no press spends the budget.
    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    expect(s.count('/complaints/respond'), 1, reason: 'CONTROL: a reply by hand');
    await tapIt(tester, find.text('إرفاق صورة مستند'));
    expect(s.count('/complaints/evidence/complete'), 1, reason: 'CONTROL: an upload by hand');
    expect(find.text('عقد.jpg'), findsOneWidget, reason: 'CONTROL: and it is on the case');
    expect(ComplaintQuietReads.spentToday, 0, reason: 'three lookups, a reply and an upload: no quiet read yet');

    expect(await _quiet(tester, s, 60), 60, reason: 'the first sixty are all made');
    expect(await _quiet(tester, s, 3), 0, reason: 'the 61st, and the ones after it, are not');
    expect(s.count('/complaints/track'), 63, reason: 'three lookups and sixty quiet reads');
    expect(ComplaintQuietReads.spentToday, 60, reason: 'the counter says the same');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('WHEN THE DAY\'S QUIET READS ARE SPENT the person\'s own presses still read: the lookup, a reply', (WidgetTester tester) async {
    final RegisterStub s = await _lookedUp(tester);
    expect(await _quiet(tester, s, 61), 60, reason: 'CONTROL: the budget is spent');
    final int tracks = s.count('/complaints/track');

    await tester.pump(_justPast);
    await tapIt(tester, find.text('عرض حالة الشكوى'));
    expect(s.count('/complaints/track'), tracks + 1, reason: 'the lookup is the person\'s own press');

    await tapIt(tester, find.text('إضافة إيضاح'));
    await tester.enterText(fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
    await tapIt(tester, find.text('إرسال'));
    expect(s.count('/complaints/respond'), 1, reason: 'a reply is the person\'s own press');

    expect(await _quiet(tester, s, 2), 0, reason: 'and the quiet ones are still not made');
    await toastsOut(tester);
  });

  // The review of Q2, N-4 (mutant R5-mine, `_cool()` before the budget): a quiet read the budget refuses asks the register nothing, so it starts no gap.
  // Seen where it costs something: a refusal is heard just before Riyadh's midnight, and a push heard a moment after it is read AT ONCE; had the refusal
  // started a gap, that push would be owed until the gap ended.
  testWidgets('A QUIET READ THE BUDGET REFUSES STARTS NO GAP: the first push of the next Riyadh day, seconds after the refused one, is read at once',
      (WidgetTester tester) async {
    final RegisterStub s = await _lookedUp(tester);
    expect(await _quiet(tester, s, 60), 60, reason: 'CONTROL: the day\'s sixty');
    await tester.pump(_justPast);
    final int reads = s.count('/complaints/track');

    _now = DateTime.utc(2026, 11, 28, 20, 59, 50);
    await _push(tester);
    expect(s.count('/complaints/track'), reads, reason: 'CONTROL: 23:59:50 in Riyadh, the day\'s budget is spent, and the push is refused');

    await tester.pump(const Duration(seconds: 20));
    _now = DateTime.utc(2026, 11, 28, 21, 0, 10);
    await _push(tester);
    expect(s.count('/complaints/track'), reads + 1, reason: '00:00:10 on the next Riyadh day: no gap is running, so the push reads at once');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('THE NEXT RIYADH DAY READS AGAIN, and its sixty are counted from zero (Riyadh\'s midnight is 21:00 UTC, not the machine\'s, not UTC\'s)',
      (WidgetTester tester) async {
    final RegisterStub s = await _lookedUp(tester);
    expect(await _quiet(tester, s, 60), 60, reason: 'CONTROL: the day\'s sixty, at 13:00 in Riyadh');
    expect(await _quiet(tester, s, 1), 0, reason: 'CONTROL: the 61st is refused');

    _now = DateTime.utc(2026, 11, 28, 20, 59);
    expect(await _quiet(tester, s, 1), 0, reason: '23:59 in Riyadh is still the same day');

    _now = DateTime.utc(2026, 11, 28, 21);
    expect(await _quiet(tester, s, 1), 1, reason: 'midnight in Riyadh: the next day reads again');
    expect(await _quiet(tester, s, 59), 59, reason: 'the day\'s sixty: that one and fifty-nine more');
    expect(await _quiet(tester, s, 1), 0, reason: 'and then the new day\'s 61st is refused');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('UTC\'S MIDNIGHT IS NOT RIYADH\'S: three in the morning in Riyadh, the day is still the one the budget was spent in',
      (WidgetTester tester) async {
    _now = DateTime.utc(2026, 11, 28, 23);
    final RegisterStub s = await _lookedUp(tester);
    expect(await _quiet(tester, s, 60), 60, reason: 'CONTROL: spent at 02:00 on the 29th, Riyadh time');

    _now = DateTime.utc(2026, 11, 29, 0, 30);
    expect(await _quiet(tester, s, 1), 0, reason: '03:30 on the 29th in Riyadh: the day has not changed, though UTC\'s has');
    _now = DateTime.utc(2026, 11, 29, 20, 59);
    expect(await _quiet(tester, s, 1), 0, reason: '23:59 on the 29th in Riyadh');
    _now = DateTime.utc(2026, 11, 29, 21);
    expect(await _quiet(tester, s, 1), 1, reason: 'midnight on the 30th in Riyadh');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('LEAVING THE PAGE AND OPENING IT AGAIN does not hand the budget back: it is the app\'s, not the page\'s',
      (WidgetTester tester) async {
    final RegisterStub s = await _lookedUp(tester);
    expect(await _quiet(tester, s, 60), 60, reason: 'CONTROL: spent on the first opening');
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();

    final RegisterStub again = _register();
    await _pump(tester, again);
    expect(again.count('/complaints/track'), 1, reason: 'CONTROL: the second opening looked the case up by hand');
    expect(await _quiet(tester, again, 2), 0, reason: 'a page opened again found the day\'s budget spent');
    await tester.pumpWidget(const SizedBox());
  });
}
