// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Two cosmetic faults of the schedule PROPOSAL sheet (offrw B6b; 4b's review NIT 4, b2cfix «Left» 4):
//   * «المدة: 31 يومًا» under the length field said what the field above it says («المدة بالأيام» 31 «يوم»): gone;
//   * the field's floating label rose half its height above the field and sat on the date row's lower edge: it has room now, at the normal
//     text size and at ×1.3 (the label grows with the text, so does the room), on a 360-wide and a 320-wide phone.
// Drawn in the test font, which is not the phone's: what is held is the GAP between the date row and the label, and that the label is not
// over the row.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

Future<void> _open(WidgetTester tester, {required bool contractor, Size size = const Size(360, 740), double scale = 1.0}) async {
  final SheetStore store = SheetStore(schedOffer());
  final SchedCubit cubit = SchedCubit(store, contractor ? schedContractor : schedCustomer);
  final ServiceApplication offer = contractor ? asContractorOffer(store.offer) : asCustomerOffer(store.offer);
  await mountSheetHost(
    tester,
    cubit,
    (BuildContext context) =>
        showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(contractor), application: offer, asContractor: contractor),
    size: size,
    scale: scale,
  );
  await openHostSheet(tester);
  expect(_k('scheduleLength'), findsOneWidget, reason: 'CONTROL: the proposal sheet is open');
}

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  for (final bool contractor in <bool>[true, false]) {
    testWidgets('${contractor ? 'the contractor\'s' : 'the customer\'s'} sheet says the length once: the field holds 31, and no «المدة: 31 يومًا» line', (WidgetTester tester) async {
      await _open(tester, contractor: contractor);
      expect(tester.widget<TextField>(_k('scheduleLength')).controller!.text, '31');
      expect(_k('schedulePeriodDays'), findsNothing);
      expect(find.textContaining('المدة:'), findsNothing, reason: 'nowhere on the sheet');
      expect(find.text(kScheduleLengthField), findsOneWidget, reason: 'CONTROL: the field and its label are there');
    });
  }

  for (final Size size in <Size>[const Size(360, 740), const Size(320, 568)]) {
    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('the length field\'s label has room under the date row at ${size.width.toInt()}x${size.height.toInt()}, text x$scale', (WidgetTester tester) async {
        await _open(tester, contractor: false, size: size, scale: scale);
        final Rect row = tester.getRect(_k('scheduleStartsOn'));
        final Rect label = tester.getRect(find.text(kScheduleLengthField));
        final double gap = label.top - row.bottom;
        // ignore: avoid_print
        print('GAP ${size.width.toInt()}x${size.height.toInt()} x$scale: label top - date row bottom = ${gap.toStringAsFixed(2)}');
        expect(gap, greaterThanOrEqualTo(6), reason: 'the label sits at least 6 logical px under the date row, not on its edge');
        expect(tester.takeException(), isNull);
      });

      testWidgets('… and the message field\'s label, once a message is typed, has room under the length field (the removed line used to give it) at ${size.width.toInt()}x${size.height.toInt()}, text x$scale', (WidgetTester tester) async {
        await _open(tester, contractor: false, size: size, scale: scale);
        await typeInto(tester, 'priceSheetMessage', 'أقترح هذا الموعد');
        await schedFrames(tester, 6); // the floating label rises over 167 ms
        final Rect length = tester.getRect(_k('scheduleLength'));
        final Rect label = tester.getRect(find.text(kScheduleMessageField));
        final double gap = label.top - length.bottom;
        // ignore: avoid_print
        print('GAP message label ${size.width.toInt()}x${size.height.toInt()} x$scale: label top - length field bottom = ${gap.toStringAsFixed(2)}');
        expect(gap, greaterThanOrEqualTo(6), reason: 'the message label is not on the length field\'s lower edge');
        expect(tester.takeException(), isNull);
      });
    }
  }
}
