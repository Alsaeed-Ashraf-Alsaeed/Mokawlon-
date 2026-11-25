// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer sheets' send stays above the keyboard (offrw B2 review, B-M-1; house rule LY9). The four sheets built on `offerSheetFrame`
// — «سعر جديد», the contractor's acceptance with a re-split, the re-split of an agreed offer and «تحديث التفاصيل» — kept their button
// at the END of the scroll: on a 360x740 phone with a 300 px keyboard it sat 530 px under it (the reviewer drew it). Each is opened here
// on that phone, a field is focused, the keyboard rises, and the button must lie wholly above the keyboard's top edge (y = 440) and be
// hit by a tap (`hitTestWarningShouldBeFatal` is on: a tap that lands on nothing fails the test). Text ×1.0 and ×1.3.
import 'package:flutter/material.dart';
import 'package:flutter/widgets.dart' show FakeViewPadding;
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';

import 'offer_edits_support.dart';

const Size _phone = Size(360, 740);
const double _keyboard = 300;
const double _keyboardTop = 740 - _keyboard;

/// The sheet's send button must lie wholly above the keyboard and inside the screen, and a tap must land on it.
Future<void> _expectSendAboveKeyboard(WidgetTester tester, String sendKey, String reason) async {
  final Finder send = keyed(sendKey);
  expect(send, findsOneWidget, reason: '$reason: the sheet is open');
  final Rect r = tester.getRect(send);
  expect(r.top, greaterThanOrEqualTo(0), reason: '$reason: $r');
  expect(r.bottom, lessThanOrEqualTo(_keyboardTop), reason: '$reason: the button must end above the keyboard (y = $_keyboardTop): $r');
  await tester.tap(send);
  await frames(tester);
}

Future<void> _raiseKeyboard(WidgetTester tester) async {
  tester.view.viewInsets = const FakeViewPadding(bottom: _keyboard);
  addTearDown(tester.view.resetViewInsets);
  await frames(tester, 8);
}

void main() {
  offerTestHooks();

  for (final double text in <double>[1.0, 1.3]) {
    group('text ×$text, 360x740, a 300 px keyboard', () {
      Future<void> page(WidgetTester tester, ServiceApplication offer) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = offer, OfferTestEdits(), size: _phone, dpr: 1, textScale: text);
      }

      testWidgets('«سعر جديد» with milestones and parts: the field is focused, the keyboard rises, «إرسال السعر» is above it',
          (WidgetTester tester) async {
        await page(
            tester,
            offerTestOffer(
              price: 1250000,
              mode: 'parts',
              stages: <Map<String, dynamic>>[
                ...offerTestStages(amounts: <num>[600000, 400000]),
                <String, dynamic>{'id': 'k3', 'title': 'أعمال الكهرباء', 'amount': 250000, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-20'},
              ],
              lines: offerTestLines(amounts: <num>[750000, 500000]),
            ));
        await tapSettled(tester, keyed('priceNewAfterDecline'));
        await tester.enterText(keyed('priceSheetPrice'), '1300000');
        await _raiseKeyboard(tester);
        await _expectSendAboveKeyboard(tester, 'priceSheetSend', '«سعر جديد»');
      });

      testWidgets('the contractor\'s «قبول السعر» with a re-split: «حفظ وقبول السعر» is above the keyboard', (WidgetTester tester) async {
        await page(
            tester,
            offerTestOffer(
              price: 40000,
              stages: offerTestStages(amounts: <num>[20000, 20000]),
              rounds: <Map<String, dynamic>>[
                <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'note': 'أقل قليلًا', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
              ],
            ));
        await tapSettled(tester, keyed('priceAccept'));
        await tester.enterText(keyed('priceSheetMessage'), 'موافق بعد التعديل');
        await _raiseKeyboard(tester);
        await _expectSendAboveKeyboard(tester, 'priceSheetSend', 'the acceptance with a re-split');
      });

      testWidgets('the re-split of an agreed offer: «حفظ التوزيع» is above the keyboard', (WidgetTester tester) async {
        await page(
            tester,
            offerTestOffer(
              price: 40000,
              stages: offerTestStages(amounts: <num>[25000, 10000]),
              rounds: offerTestAgreedRounds(),
            ));
        final Finder door = keyed('quoteResplitButton');
        await tester.scrollUntilVisible(door, 200);
        await tester.tap(door);
        await frames(tester, 8);
        await tester.tap(keyed('priceSheetStage-k1'));
        await _raiseKeyboard(tester);
        await _expectSendAboveKeyboard(tester, 'priceSheetSend', 'the re-split');
      });

      testWidgets('«تحديث التفاصيل»: «حفظ» is above the keyboard', (WidgetTester tester) async {
        await page(
            tester,
            offerTestOffer(
              warranty: 'سنتان على العزل وسنة على السباكة',
              mode: 'parts',
              stages: offerTestStages(),
              lines: offerTestLines(),
            ));
        await tapSettled(tester, keyed('quoteUpdateDetails'));
        await tester.enterText(keyed('detailsSheetMessage'), 'عرض تفصيلي للمشروع بكامل التفاصيل مع موعد التسليم');
        await _raiseKeyboard(tester);
        await _expectSendAboveKeyboard(tester, 'detailsSheetSend', '«تحديث التفاصيل»');
      });
    });
  }
}
