// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule talk's sheets keep their send above the keyboard (offrw B2c, push 4b; house rule LY9, the rule 4a's B-M-1 set for the price
// sheets). The proposal sheet (a contractor's, with milestones), the answer sheet (a contractor's «قبول» with the fit and the shift hint) and the
// hire sheet (a price AND a schedule waiting) are opened on a phone 360 wide, 740 and 640 high, text ×1.0 and ×1.3, a field is focused, a 300 px
// keyboard rises, and the button must lie wholly above the keyboard's top edge and be hit by a tap (`hitTestWarningShouldBeFatal` is on).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

import 'schedule_support.dart';

const double _keyboard = 300;

Future<void> _raiseKeyboard(WidgetTester tester) async {
  tester.view.viewInsets = const FakeViewPadding(bottom: _keyboard);
  addTearDown(tester.view.resetViewInsets);
  await schedFrames(tester, 8);
}

Future<void> _expectAboveKeyboard(WidgetTester tester, String sendKey, Size phone, String reason) async {
  final Finder send = key(sendKey);
  expect(send, findsOneWidget, reason: '$reason: the sheet is open');
  final Rect r = tester.getRect(send);
  expect(r.top, greaterThanOrEqualTo(0), reason: '$reason: $r');
  expect(r.bottom, lessThanOrEqualTo(phone.height - _keyboard), reason: '$reason: the button must end above the keyboard (y = ${phone.height - _keyboard}): $r');
  expect(tester.takeException(), isNull, reason: '$reason: no overflow');
  await tester.tap(send);
  await schedFrames(tester);
}

Map<String, dynamic> _theirs() => schedRow(1, 'proposed', 'contractor',
    start: '2026-12-05', end: '2026-12-25', note: 'نبدأ بعد الإجازة', stages: <List<String>>[<String>['k1', '2026-12-12'], <String>['k2', '2026-12-25']]);

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late DateTime Function() wasNow;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasNow = terms.quoteNow;
    isGuestUser = false;
    terms.quoteNow = () => schedNow;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    terms.quoteNow = wasNow;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  for (final Size phone in const <Size>[Size(360, 740), Size(360, 640)]) {
    for (final double text in <double>[1.0, 1.3]) {
      group('${phone.width.toInt()}x${phone.height.toInt()}, text ×$text, a 300 px keyboard', () {
        testWidgets('«موعد جديد» of a contractor with two milestones: «إرسال الموعد» is above the keyboard', (WidgetTester tester) async {
          userPhone = schedContractor;
          await schedPump(tester, schedPublicProject(), SchedCubit(SchedStore(schedOffer()), schedContractor), size: phone, scale: text);
          await schedTap(tester, key('scheduleNew'));
          await tester.enterText(key('priceSheetMessage'), 'مدة أقصر');
          await _raiseKeyboard(tester);
          await _expectAboveKeyboard(tester, 'scheduleSend', phone, 'proposal');
        });

        testWidgets('the contractor\'s «قبول» with the fit and the lapsed-start hint: «قبول الموعد» is above the keyboard', (WidgetTester tester) async {
          userPhone = schedContractor;
          final Map<String, dynamic> theirs = schedRow(1, 'proposed', 'customer', start: '2026-11-20', end: '2026-12-10', note: 'أبكر من فضلك');
          await schedPump(tester, schedPublicProject(), SchedCubit(SchedStore(schedOffer(talk: <Map<String, dynamic>>[theirs])), schedContractor), size: phone, scale: text);
          await schedTap(tester, key('scheduleAccept'));
          expect(find.byKey(const ValueKey<String>('scheduleShiftHint')), findsOneWidget);
          await tester.tap(key('priceSheetMessage'));
          await _raiseKeyboard(tester);
          await _expectAboveKeyboard(tester, 'scheduleAnswerSend', phone, 'answer');
        });

        testWidgets('the hire sheet with a price AND a schedule waiting: the hire button is above the keyboard (and the items scroll above it)', (WidgetTester tester) async {
          userPhone = schedCustomer;
          final SchedStore store = SchedStore(schedOffer(talk: <Map<String, dynamic>>[_theirs()], rounds: <Map<String, dynamic>>[
            <String, dynamic>{'by': 'contractor', 'kind': 'counter', 'price': 40000, 'note': 'بعد المعاينة', 'at': schedAgo(2)},
          ]));
          await schedPump(tester, schedOwnProject(), SchedCubit(store, schedCustomer), size: phone, scale: text);
          await schedTap(tester, key('offerAccept-api:q1'));
          expect(find.byKey(const ValueKey<String>('hireItemSchedule')), findsOneWidget);
          await _raiseKeyboard(tester);
          await _expectAboveKeyboard(tester, 'hireSheetButton', phone, 'hire sheet');
        });
      });
    }
  }
}
