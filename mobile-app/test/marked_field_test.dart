// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The two scrolls of `marked_field.dart` (goods plan §8.1 and §8.2), alone, on a plain list: a 400-high view over thirty rows of 100, so every offset is a number
// a reader can check by hand. The goods form's own tests walk them through the form.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/marked_field.dart';

void main() {
  const double rowHeight = 100;
  const double viewHeight = 400;
  // 12% of the view: where a scrolled-to row's top is brought to.
  const double near = viewHeight * kRevealAlignment;

  late ScrollController controller;
  late List<GlobalKey> rows;

  Future<void> openList(WidgetTester tester, {double offset = 0}) async {
    controller = ScrollController(initialScrollOffset: offset);
    addTearDown(controller.dispose);
    rows = <GlobalKey>[for (int i = 0; i < 30; i++) GlobalKey(debugLabel: 'row$i')];
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SizedBox(
          height: viewHeight,
          // A column in a scroll view: every row is built, so every key has a place. (The goods form's steps are lazy lists and build every field for the length of
          // a scroll; the request form's are columns. The two scrolls do not care which.)
          child: SingleChildScrollView(
            controller: controller,
            child: Column(
              children: <Widget>[for (int i = 0; i < 30; i++) SizedBox(key: rows[i], height: rowHeight, child: Text('row $i'))],
            ),
          ),
        ),
      ),
    ));
  }

  group('scrollToNewRow (§8.2: a pick opened a question)', () {
    testWidgets('a row whose top is BELOW the view is scrolled up until it stands near the top', (WidgetTester tester) async {
      await openList(tester);
      final Future<void> done = scrollToNewRow(rows[10]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 10 * rowHeight - near, reason: 'row 10 stood at 1000; its top is brought to 12% of the view');
    });

    testWidgets('a row whose top is already IN view does not move the list', (WidgetTester tester) async {
      await openList(tester);
      final Future<void> done = scrollToNewRow(rows[2]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 0);
    });

    testWidgets('a row drawn half at the foot (its top in view, its bottom not) is in view: the list does not move', (WidgetTester tester) async {
      await openList(tester);
      // Row 3 starts at 300 and ends at 400; a row 3.5 would be half out. Scroll to 50 so row 3 spans 250-350, then ask for row 4 (350-450, half out).
      controller.jumpTo(50);
      await tester.pump();
      final Future<void> done = scrollToNewRow(rows[4]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 50);
    });

    testWidgets('IN VIEW means the row\'s top is at least 48 px above the foot of the view (review NIT4): at exactly 48 the list does not move', (WidgetTester tester) async {
      await openList(tester);
      // Row 4 starts at 400; scrolled to 48 its top is at 352 of a 400 view: 48 above the foot.
      controller.jumpTo(48);
      await tester.pump();
      final Future<void> done = scrollToNewRow(rows[4]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 48);
    });

    testWidgets('A ROW CLOSER TO THE FOOT THAN 48 px is scrolled to: at 47 above the foot (its label is cut by the edge of the screen) the list goes down to it', (WidgetTester tester) async {
      await openList(tester);
      controller.jumpTo(47);
      await tester.pump();
      final Future<void> done = scrollToNewRow(rows[4]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 4 * rowHeight - near, reason: 'row 4 stood at 353 of a 400 view; its top is brought to 12% of the view');
    });

    testWidgets('a row one pixel inside the view\'s foot, and one just past it, are both scrolled to', (WidgetTester tester) async {
      await openList(tester);
      controller.jumpTo(1);
      await tester.pump();
      Future<void> done = scrollToNewRow(rows[4]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 4 * rowHeight - near, reason: 'row 4 at 399 of a 400 view');
      controller.jumpTo(0);
      await tester.pump();
      done = scrollToNewRow(rows[4]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 4 * rowHeight - near, reason: 'row 4 at 400, at the foot, which is below the view');
    });

    testWidgets('a row ABOVE the view is never scrolled to: the list never goes up', (WidgetTester tester) async {
      await openList(tester, offset: 2000);
      final Future<void> done = scrollToNewRow(rows[5]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 2000);
    });

    testWidgets('a row at the very end is brought as far as the list goes, and no further', (WidgetTester tester) async {
      await openList(tester);
      final Future<void> done = scrollToNewRow(rows[29]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, controller.position.maxScrollExtent);
    });

    testWidgets('a row that is not drawn is left alone, without an error', (WidgetTester tester) async {
      await openList(tester);
      final Future<void> done = scrollToNewRow(GlobalKey(debugLabel: 'nothing'));
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 0);
    });
  });

  group('revealInScroll (§8.1: a marked field)', () {
    testWidgets('a field below the view is brought to 12% from the top', (WidgetTester tester) async {
      await openList(tester);
      final Future<void> done = revealInScroll(rows[10]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 10 * rowHeight - near);
    });

    testWidgets('a field ABOVE the view is brought down to 12% from the top too (a marked field is found wherever it is)', (WidgetTester tester) async {
      await openList(tester, offset: 2000);
      final Future<void> done = revealInScroll(rows[5]);
      await tester.pumpAndSettle();
      await done;
      expect(controller.offset, 5 * rowHeight - near);
    });
  });
}
