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
          // A column in a scroll view, as the form's steps are: every row is built, so every key has a place (a lazy ListView builds only what is near the
          // screen, and a row far below it could not be found).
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
