// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// HOW A NUMBER BOX PICKS ITS DIGITS' SIZE (goods E13, DECISIONS R97). A box scrolls and never overflows, so a number wider than its box is cut without a
// sign, and a cut number reads as another number. `fitNumberBoxSize` picks the size from the box's WIDEST LEGAL text: the design size while it fits,
// the floor when not even that fits, and between them the largest size that fits, by halving (a phone's text scale may grow a large size by less than a
// small one, so no ratio and no straight line). `widestLegalNumberText` writes that text. Every expectation is a literal or a fake measure written here.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/number_box_fit.dart';

void main() {
  group('fitNumberBoxSize', () {
    test('A PHONE AT TEXT ×1.0 IS NOT MEASURED: the floor is the base, and the base comes back without one call', () {
      int calls = 0;
      final double size = fitNumberBoxSize(
          base: 17,
          floor: 17,
          room: 10,
          measure: (double s) {
            calls++;
            return 1000;
          });
      expect(size, 17);
      expect(calls, 0, reason: 'nothing to choose: the box draws what it always drew');
    });

    test('THE BASE WHILE THE WIDEST TEXT FITS AT IT: one measure, at the base', () {
      final List<double> asked = <double>[];
      final double size = fitNumberBoxSize(
          base: 17,
          floor: 8.5,
          room: 200,
          measure: (double s) {
            asked.add(s);
            return 10 * s;
          });
      expect(size, 17);
      expect(asked, <double>[17]);
    });

    test('A TEXT THAT FITS EXACTLY AT THE BASE keeps the base (fits is «not wider than the room»)', () {
      expect(fitNumberBoxSize(base: 17, floor: 8.5, room: 170, measure: (double s) => 10 * s), 17);
    });

    test('THE FLOOR WHEN NOT EVEN THE FLOOR FITS: the box then scrolls, as it always did', () {
      expect(fitNumberBoxSize(base: 17, floor: 8.5, room: 50, measure: (double s) => 10 * s), 8.5);
    });

    test(
        'BETWEEN THEM, THE LARGEST SIZE THAT FITS: a width growing in a straight line (10 px a size step and 5 px of spacing) in a room of 125 fits up to 12',
        () {
      double width(double s) => 10 * s + 5;
      final double size = fitNumberBoxSize(base: 17, floor: 8.5, room: 125, measure: width);
      expect(size, lessThanOrEqualTo(12));
      expect(size, greaterThan(11.98), reason: 'halving ten times from 8.5..17 lands within 0.01 of the edge');
      expect(width(size), lessThanOrEqualTo(125));
    });

    test(
        'A WIDTH THAT GROWS LESS AT LARGE SIZES (a non-linear scale): still the largest size that fits, where a line through the base and the floor would miss it',
        () {
      // Grows like a scale that flattens: 10 px a step up to 12, 4 px a step after it.
      double width(double s) => s <= 12 ? 10 * s : 120 + 4 * (s - 12);
      final double size = fitNumberBoxSize(base: 17, floor: 8.5, room: 132, measure: width);
      expect(size, lessThanOrEqualTo(15));
      expect(size, greaterThan(14.98));
      // The line through (8.5, 85) and (17, 140) would pick 15.7 for 132: wider than the room.
      expect(width(15.7), greaterThan(132), reason: 'control: the straight-line answer does not fit');
    });

    test('THE ANSWER ALWAYS FITS when the floor does, whatever the room (no rounding past the edge)', () {
      for (double room = 86; room < 170; room += 0.37) {
        final double size = fitNumberBoxSize(base: 17, floor: 8.5, room: room, measure: (double s) => 9.7 * s + 3.4);
        expect(9.7 * size + 3.4, lessThanOrEqualTo(room), reason: 'room $room');
        expect(size, inInclusiveRange(8.5, 17));
      }
    });
  });

  group('widestLegalNumberText', () {
    test('THE GOODS PRICE: the ceiling with both decimals written', () {
      expect(widestLegalNumberText(places: 2, max: 100000000000), '100,000,000,000.00');
    });

    test('A MEASURED QUANTITY: the ceiling with three decimals', () {
      expect(widestLegalNumberText(places: 3, max: 99999999999), '99,999,999,999.000');
    });

    test('A COUNTED QUANTITY, THE MARKET PRICE, THE PROJECT BUDGET: the ceiling, grouped, no point', () {
      expect(widestLegalNumberText(places: 0, max: 99999999999), '99,999,999,999');
      expect(widestLegalNumberText(places: 0, max: 100000000000), '100,000,000,000');
      expect(widestLegalNumberText(places: 0, max: 100000000), '100,000,000');
    });

    test('GROUPING AT EVERY LENGTH: no mark before three digits, one before each further three', () {
      expect(widestLegalNumberText(places: 0, max: 7), '7');
      expect(widestLegalNumberText(places: 0, max: 999), '999');
      expect(widestLegalNumberText(places: 0, max: 1000), '1,000');
      expect(widestLegalNumberText(places: 0, max: 10000), '10,000');
      expect(widestLegalNumberText(places: 1, max: 100000), '100,000.0');
      expect(widestLegalNumberText(places: 0, max: 1000000), '1,000,000');
    });
  });

  // e2e E1 (12 Dec 2026): an `AlertDialog` measures its content before laying it out on every phone wider than 360 dp, and a box built in a
  // `LayoutBuilder` could not be measured, so the seller's partial-sale dialog froze white on the Pixel 6. The box answers the question now.
  group('a box a parent measures first', () {
    Widget box() => NumberBoxFit(
          key: const ValueKey<String>('box'),
          wholeText: '100,000',
          base: 17,
          reserved: (BuildContext context) => 30,
          builder: (BuildContext context, double fontSize) => TextField(style: TextStyle(fontSize: fontSize)),
        );

    testWidgets('inside IntrinsicWidth: no error, and as wide as its reserved room and its widest text at the design size',
        (WidgetTester tester) async {
      late BuildContext inner;
      await tester.pumpWidget(MaterialApp(
        home: Scaffold(
          body: Center(
            child: IntrinsicWidth(
              child: Builder(builder: (BuildContext context) {
                inner = context;
                return box();
              }),
            ),
          ),
        ),
      ));
      expect(tester.takeException(), isNull);
      final double text =
          numberBoxTextWidth(inner, widestOfItsShape(inner, '100,000', numberBoxInputStyle(inner, 17)), numberBoxInputStyle(inner, 17));
      expect(text, greaterThan(0));
      expect(tester.getSize(find.byKey(const ValueKey<String>('box'))).width, moreOrLessEquals(30 + text));
    });

    testWidgets('inside an AlertDialog at 411 dp (the Pixel 6), where the dialog measures: drawn, and it takes typing', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester
          .pumpWidget(MaterialApp(home: Scaffold(body: AlertDialog(content: Column(mainAxisSize: MainAxisSize.min, children: <Widget>[box()])))));
      expect(tester.takeException(), isNull);
      await tester.enterText(find.byType(TextField), '2500');
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(find.text('2500'), findsOneWidget);
    });
  });
}
