// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «الفلاتر» on the board and the map says aloud how many filters are held, in counted words (pathwalk round 5, item 52,
// the owner's «a»): «فلتر واحد مفعّل», «فلتران مفعّلان», «3 فلاتر مفعّلة», «11 فلترًا مفعّلًا». It said «$n مفعّلة» for every n,
// and, its children merged, the phrase and then «الفلاتر» and the numeral again (review L1): it is now said once.
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/properties/board_filter_bar.dart';

Future<void> _pump(WidgetTester tester, int active) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: Center(child: BoardFiltersButton(active: active, onTap: () {}))),
      ),
    ),
  ));
  await tester.pumpAndSettle();
}

/// How many semantics nodes hang under [n]. The button's own label is complete, so a node under it can only say the same
/// words again, as a second stop for a screen reader (its InkWell's, with «الفلاتر» and the numeral): it must have none.
int _under(SemanticsNode n) {
  int c = 0;
  n.visitChildren((SemanticsNode k) {
    c += 1 + _under(k);
    return true;
  });
  return c;
}

void main() {
  testWidgets('the button is said ONCE, in counted words, for one, two, a few and many (review L1: exact labels)',
      (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    const Map<int, String> said = <int, String>{
      1: 'الفلاتر، فلتر واحد مفعّل',
      2: 'الفلاتر، فلتران مفعّلان',
      3: 'الفلاتر، 3 فلاتر مفعّلة',
      11: 'الفلاتر، 11 فلتر\u064bا مفعّل\u064bا',
    };
    for (final MapEntry<int, String> e in said.entries) {
      await _pump(tester, e.key);
      // EXACT: with the children merged the node read the phrase, then «الفلاتر», then the numeral.
      expect(find.bySemanticsLabel(e.value), findsOneWidget, reason: '${e.key}');
      expect(tester.getSemantics(find.byType(BoardFiltersButton)).label, e.value, reason: 'the node says only that: ${e.key}');
      expect(_under(tester.getSemantics(find.byType(BoardFiltersButton))), 0, reason: 'and nothing under it says it again: ${e.key}');
      expect(find.bySemanticsLabel(RegExp('الفلاتر')), findsOneWidget, reason: 'one node with the word, not two: ${e.key}');
      expect(find.text('${e.key}'), findsOneWidget, reason: 'the pill still draws the numeral');
    }
    semantics.dispose();
  });

  testWidgets('with no filter the button says «الفلاتر» alone, and draws no pill', (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    await _pump(tester, 0);
    expect(find.bySemanticsLabel('الفلاتر'), findsOneWidget);
    expect(tester.getSemantics(find.byType(BoardFiltersButton)).label, 'الفلاتر');
    expect(_under(tester.getSemantics(find.byType(BoardFiltersButton))), 0);
    expect(find.bySemanticsLabel(RegExp('الفلاتر')), findsOneWidget, reason: 'one node with the word, not two');
    expect(find.bySemanticsLabel(RegExp('مفعّل')), findsNothing);
    expect(find.text('0'), findsNothing);
    semantics.dispose();
  });

  testWidgets('the tap stays on the node although its children\'s semantics are excluded', (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    int taps = 0;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: Center(child: BoardFiltersButton(active: 2, onTap: () => taps++))),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    final SemanticsNode node = tester.getSemantics(find.byType(BoardFiltersButton));
    expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    tester.binding.renderViews.first.owner!.semanticsOwner!.performAction(node.id, SemanticsAction.tap);
    expect(taps, 1);
    semantics.dispose();
  });
}
